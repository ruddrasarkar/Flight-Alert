// FlyAlert Backend — Node.js + Express
// npm install express mongoose axios node-cron nodemailer dotenv cors bcryptjs jsonwebtoken

require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const cron = require("node-cron");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const axios = require("axios");
const nodemailer = require("nodemailer");

const app = express();
app.use(cors());
app.use(express.json());

// ─── DB Connection ────────────────────────────────────────────────────────────
mongoose.connect("mongodb+srv://ruddrasarkar1014_db_user:JhUXbjjQNDvzVwfF@flyalert.ujbbn3w.mongodb.net/?appName=flyalert");


// ─── Models ───────────────────────────────────────────────────────────────────
const UserSchema = new mongoose.Schema({
  email: { type: String, unique: true, required: true },
  password: { type: String, required: true },
  plan: { type: String, enum: ["free", "pro"], default: "free" },
  notificationPreferences: {
    browser: { type: Boolean, default: true },
    sound: { type: Boolean, default: true },
    email: { type: Boolean, default: true },
    whatsapp: { type: Boolean, default: false },
  },
  createdAt: { type: Date, default: Date.now },
});

const RouteSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  from: { type: String, required: true },         // IATA code e.g. "AMD"
  to: { type: String, required: true },           // IATA code e.g. "BKK"
  fromName: String,
  toName: String,
  departureDate: { type: String, required: true }, // "YYYY-MM-DD"
  lastPrice: { type: Number, default: null },
  threshold: { type: Number, default: 500 },       // alert if drop >= ₹500 or 5%
  thresholdPct: { type: Number, default: 5 },
  active: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now },
});

const PriceHistorySchema = new mongoose.Schema({
  routeId: { type: mongoose.Schema.Types.ObjectId, ref: "Route", required: true },
  price: { type: Number, required: true },
  currency: { type: String, default: "INR" },
  fetchedAt: { type: Date, default: Date.now },
});

const AlertSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  routeId: { type: mongoose.Schema.Types.ObjectId, ref: "Route" },
  type: { type: String, enum: ["drop", "rise", "stable"] },
  fromPrice: Number,
  toPrice: Number,
  delta: Number,
  deltaPct: Number,
  message: String,
  sentAt: { type: Date, default: Date.now },
});

const User = mongoose.model("User", UserSchema);
const Route = mongoose.model("Route", RouteSchema);
const PriceHistory = mongoose.model("PriceHistory", PriceHistorySchema);
const Alert = mongoose.model("Alert", AlertSchema);

// ─── Auth Middleware ──────────────────────────────────────────────────────────
const auth = async (req, res, next) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.status(401).json({ error: "Unauthorized" });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: "Invalid token" });
  }
};

// ─── Auth Routes ──────────────────────────────────────────────────────────────
app.post("/api/auth/register", async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: "Email and password required" });
  try {
    const hashed = await bcrypt.hash(password, 10);
    const user = await User.create({ email, password: hashed });
    const token = jwt.sign({ id: user._id, email }, process.env.JWT_SECRET, { expiresIn: "7d" });
    res.json({ token, user: { id: user._id, email, plan: user.plan } });
  } catch (e) {
    if (e.code === 11000) return res.status(400).json({ error: "Email already exists" });
    res.status(500).json({ error: "Registration failed" });
  }
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email });
  if (!user || !(await bcrypt.compare(password, user.password))) {
    return res.status(401).json({ error: "Invalid credentials" });
  }
  const token = jwt.sign({ id: user._id, email }, process.env.JWT_SECRET, { expiresIn: "7d" });
  res.json({ token, user: { id: user._id, email, plan: user.plan, notificationPreferences: user.notificationPreferences } });
});

// ─── Routes CRUD ──────────────────────────────────────────────────────────────
app.get("/api/routes", auth, async (req, res) => {
  const routes = await Route.find({ userId: req.user.id, active: true });
  res.json(routes);
});

app.post("/api/routes", auth, async (req, res) => {
  const user = await User.findById(req.user.id);
  const count = await Route.countDocuments({ userId: req.user.id, active: true });
  const limit = user.plan === "pro" ? 10 : 3;
  if (count >= limit) {
    return res.status(403).json({ error: `Free plan allows ${limit} routes. Upgrade to Pro.` });
  }
  const route = await Route.create({ ...req.body, userId: req.user.id });
  // fetch initial price immediately
  fetchAndStore(route, user);
  res.json(route);
});

app.delete("/api/routes/:id", auth, async (req, res) => {
  await Route.findOneAndUpdate({ _id: req.params.id, userId: req.user.id }, { active: false });
  res.json({ ok: true });
});

// ─── Price History ────────────────────────────────────────────────────────────
app.get("/api/routes/:id/history", auth, async (req, res) => {
  const history = await PriceHistory.find({ routeId: req.params.id }).sort({ fetchedAt: 1 }).limit(30);
  res.json(history);
});

// ─── Alerts ───────────────────────────────────────────────────────────────────
app.get("/api/alerts", auth, async (req, res) => {
  const alerts = await Alert.find({ userId: req.user.id }).sort({ sentAt: -1 }).limit(20).populate("routeId");
  res.json(alerts);
});

// ─── Airport Autocomplete ─────────────────────────────────────────────────────
app.get("/api/airports", auth, async (req, res) => {
  const { q } = req.query;
  if (!q || q.length < 2) return res.json([]);
  try {
    const token = await getAmadeusToken();
    const { data } = await axios.get(
      `https://api.amadeus.com/v1/reference-data/locations`,
      {
        params: { subType: "AIRPORT", keyword: q, "page[limit]": 8 },
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    res.json(
      (data.data || []).map((loc) => ({
        code: loc.iataCode,
        name: loc.name,
        city: loc.address?.cityName,
        country: loc.address?.countryName,
      }))
    );
  } catch (e) {
    res.status(500).json({ error: "Airport search failed" });
  }
});

// ─── Notification Preferences ─────────────────────────────────────────────────
app.patch("/api/user/preferences", auth, async (req, res) => {
  const user = await User.findByIdAndUpdate(
    req.user.id,
    { notificationPreferences: req.body },
    { new: true }
  );
  res.json(user.notificationPreferences);
});

// ─── Amadeus API Helpers ──────────────────────────────────────────────────────
let amadeusTokenCache = null;
let amadeusTokenExpiry = 0;

async function getAmadeusToken() {
  if (amadeusTokenCache && Date.now() < amadeusTokenExpiry) return amadeusTokenCache;
  const { data } = await axios.post(
    "https://api.amadeus.com/v1/security/oauth2/token",
    new URLSearchParams({
      grant_type: "client_credentials",
      client_id: process.env.AMADEUS_API_KEY,
      client_secret: process.env.AMADEUS_API_SECRET,
    })
  );
  amadeusTokenCache = data.access_token;
  amadeusTokenExpiry = Date.now() + (data.expires_in - 60) * 1000;
  return amadeusTokenCache;
}

async function fetchFlightPrice(origin, destination, date) {
  const token = await getAmadeusToken();
  const { data } = await axios.get(
    "https://api.amadeus.com/v2/shopping/flight-offers",
    {
      params: {
        originLocationCode: origin,
        destinationLocationCode: destination,
        departureDate: date,
        adults: 1,
        max: 1,
        currencyCode: "INR",
      },
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!data.data?.length) return null;
  return parseFloat(data.data[0].price.total);
}

// ─── Price Drop Detection Engine ──────────────────────────────────────────────
async function fetchAndStore(route, user) {
  try {
    const price = await fetchFlightPrice(route.from, route.to, route.departureDate);
    if (!price) return;

    await PriceHistory.create({ routeId: route._id, price });

    const prev = route.lastPrice;
    const delta = prev ? price - prev : 0;
    const deltaPct = prev ? Math.abs(delta / prev) * 100 : 0;

    const type = !prev ? "stable" : delta < 0 ? "drop" : delta > 0 ? "rise" : "stable";

    // Only alert on significant changes
    if (prev && (Math.abs(delta) >= route.threshold || deltaPct >= route.thresholdPct)) {
      const alert = await Alert.create({
        userId: route.userId,
        routeId: route._id,
        type,
        fromPrice: prev,
        toPrice: price,
        delta,
        deltaPct: Math.round(deltaPct * 10) / 10,
        message: buildAlertMessage(route, price, delta),
      });

      if (type === "drop" && user?.notificationPreferences?.email) {
        await sendEmailAlert(user.email, route, price, delta);
      }
    }

    await Route.findByIdAndUpdate(route._id, { lastPrice: price });
  } catch (e) {
    console.error(`[Scheduler] Error fetching ${route.from}→${route.to}:`, e.message);
  }
}

function buildAlertMessage(route, price, delta) {
  const arrow = delta < 0 ? "↓" : "↑";
  const abs = Math.abs(Math.round(delta));
  return `${route.from} → ${route.to} now ₹${Math.round(price).toLocaleString("en-IN")} (${arrow} ₹${abs.toLocaleString("en-IN")})`;
}

// ─── Email Alert (SendGrid / Nodemailer) ──────────────────────────────────────
const mailer = nodemailer.createTransport({
  host: process.env.SMTP_HOST || "smtp.sendgrid.net",
  port: 587,
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
});

async function sendEmailAlert(email, route, price, delta) {
  const drop = delta < 0;
  await mailer.sendMail({
    from: '"FlyAlert" <alerts@flyalert.app>',
    to: email,
    subject: `${drop ? "✈️ Price Dropped!" : "⚠️ Price Rising"} — ${route.from} → ${route.to}`,
    html: `
      <div style="font-family:sans-serif;max-width:500px;margin:0 auto;">
        <h2>${drop ? "Price Dropped!" : "Price Rising"}</h2>
        <p><strong>${route.from} → ${route.to}</strong></p>
        <p>Current price: <strong>₹${Math.round(price).toLocaleString("en-IN")}</strong></p>
        <p>Change: <span style="color:${drop ? "green" : "red"};">${drop ? "↓" : "↑"} ₹${Math.abs(Math.round(delta)).toLocaleString("en-IN")}</span></p>
        <p>Departure: ${route.departureDate}</p>
        <a href="https://www.google.com/flights?q=${route.from}+to+${route.to}" 
           style="background:#0070f3;color:white;padding:10px 20px;text-decoration:none;border-radius:6px;display:inline-block;margin-top:16px;">
          ${drop ? "Book Now" : "Check Flights"}
        </a>
      </div>
    `,
  });
}

// ─── Scheduler (runs every 30 min) ───────────────────────────────────────────
cron.schedule("*/30 * * * *", async () => {
  console.log("[Scheduler] Running price checks...");
  const routes = await Route.find({ active: true });
  for (const route of routes) {
    const user = await User.findById(route.userId);
    await fetchAndStore(route, user);
    // Rate limit: 1 request per second to stay within Amadeus limits
    await new Promise((r) => setTimeout(r, 1000));
  }
  console.log(`[Scheduler] Checked ${routes.length} routes.`);
});

// ─── Health Check ─────────────────────────────────────────────────────────────
app.get("/api/health", (req, res) => res.json({ status: "ok", ts: new Date() }));

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`FlyAlert API running on :${PORT}`));
