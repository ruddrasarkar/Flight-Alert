# FlyAlert — Setup & Deployment Guide
# ─────────────────────────────────────────

## .env (backend)
PORT=3001
MONGODB_URI=mongodb+srv://<user>:<pass>@cluster.mongodb.net/flyalert
JWT_SECRET=your_jwt_secret_here_min_32_chars
AMADEUS_API_KEY=your_amadeus_client_id
AMADEUS_API_SECRET=your_amadeus_client_secret
SMTP_HOST=smtp.sendgrid.net
SMTP_USER=apikey
SMTP_PASS=your_sendgrid_api_key

# ─── 1. PREREQUISITES ──────────────────────────────────────────────────────────
# Node.js >= 18
# MongoDB Atlas free tier: https://cloud.mongodb.com
# Amadeus API key (free): https://developers.amadeus.com
# SendGrid API key (free): https://sendgrid.com

# ─── 2. BACKEND SETUP ──────────────────────────────────────────────────────────
cd flyalert/backend
npm init -y
npm install express mongoose axios node-cron nodemailer dotenv cors bcryptjs jsonwebtoken
cp .env.example .env
# Edit .env with your keys
node server.js
# API now running at http://localhost:3001

# ─── 3. REACT DASHBOARD SETUP ──────────────────────────────────────────────────
cd flyalert/dashboard
npm create vite@latest . -- --template react
npm install axios recharts react-router-dom
# Create src/api.js:
#   import axios from 'axios';
#   const api = axios.create({ baseURL: import.meta.env.VITE_API_URL });
#   api.interceptors.request.use(cfg => {
#     const user = JSON.parse(localStorage.getItem('flyalert_user') || '{}');
#     if (user.token) cfg.headers.Authorization = `Bearer ${user.token}`;
#     return cfg;
#   });
#   export default { get: (url) => api.get(url).then(r => r.data), ... }
npm run dev
# Dashboard at http://localhost:5173

# ─── 4. CHROME EXTENSION SETUP ─────────────────────────────────────────────────
# 1. Open chrome://extensions/
# 2. Enable "Developer mode"
# 3. Click "Load unpacked"
# 4. Select the flyalert/extension/ directory
# The extension icon will appear in the Chrome toolbar.
#
# For the alert sound, add an alert.mp3 file to flyalert/extension/
# You can use any short notification sound (< 2 sec recommended)

# ─── 5. AMADEUS API SETUP ──────────────────────────────────────────────────────
# 1. Go to https://developers.amadeus.com
# 2. Create a free account
# 3. Create a new app
# 4. Copy Client ID → AMADEUS_API_KEY
# 5. Copy Client Secret → AMADEUS_API_SECRET
# Free tier: 2000 calls/month, 1 call/second
# For production use test environment first (api.amadeus.com/v1 stays the same)

# ─── 6. DEPLOYMENT ─────────────────────────────────────────────────────────────

## Backend → Render
# 1. Push backend to GitHub
# 2. Go to https://render.com → New Web Service
# 3. Connect GitHub repo
# 4. Build command: npm install
# 5. Start command: node server.js
# 6. Add all .env values in Environment Variables
# 7. Deploy → get URL like https://flyalert-api.onrender.com

## Dashboard → Vercel
# 1. Push dashboard to GitHub
# 2. Go to https://vercel.com → Import Project
# 3. Set VITE_API_URL=https://flyalert-api.onrender.com/api
# 4. Deploy → get URL like https://flyalert.vercel.app

## MongoDB Atlas
# 1. Create cluster at https://cloud.mongodb.com
# 2. Create database user
# 3. Whitelist 0.0.0.0/0 (or Render's IP)
# 4. Copy connection string → MONGODB_URI

# ─── 7. CHROME EXTENSION PUBLISHING ───────────────────────────────────────────
# 1. Zip the extension/ folder
# 2. Go to https://chrome.google.com/webstore/devconsole
# 3. Pay one-time $5 developer fee
# 4. Upload zip, fill in listing details
# 5. Submit for review (usually 1-3 days)

# ─── 8. MONETIZATION SETUP ─────────────────────────────────────────────────────
# Free plan: 3 routes, email alerts only
# Pro plan ($4.99/month): 10 routes + sound + WhatsApp + instant alerts
#
# Add Stripe payment:
# npm install stripe
# POST /api/billing/checkout → create Stripe checkout session
# Webhook: /api/billing/webhook → update user.plan on payment

# ─── 9. RATE LIMIT HANDLING ────────────────────────────────────────────────────
# Amadeus free tier = 2000 calls/month
# At 30-min intervals with 100 routes = 4800 calls/month → need paid tier
# Solution: 
#   - Free users: 6-hour checks
#   - Pro users: 30-min checks
#   - Cache airport search results in Redis/memory for 24h

# ─── 10. FUTURE ROADMAP ────────────────────────────────────────────────────────
# v1.1: WhatsApp alerts via Twilio
# v1.2: Multi-city trip tracking
# v1.3: AI price prediction ("book in next 3 days for best price")
# v1.4: Fare calendar view (cheapest date in a month)
# v1.5: Team/family plans
# v2.0: Mobile app (React Native)
# v2.1: Affiliate booking integration (Skyscanner, MakeMyTrip)
