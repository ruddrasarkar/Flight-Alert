// FlyAlert — Dashboard.jsx
import { useState, useEffect, useContext } from "react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { AuthContext } from "../context/AuthContext";
import api from "../api";

export default function Dashboard() {
  const { user, logout } = useContext(AuthContext);
  const [routes, setRoutes] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [history, setHistory] = useState([]);
  const [selectedRoute, setSelectedRoute] = useState(null);
  const [form, setForm] = useState({ from: "", to: "", departureDate: "" });
  const [acOrigin, setAcOrigin] = useState([]);
  const [acDest, setAcDest] = useState([]);
  const [prefs, setPrefs] = useState(user?.notificationPreferences || {});
  const [showForm, setShowForm] = useState(false);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    loadRoutes();
    loadAlerts();
  }, []);

  useEffect(() => {
    if (selectedRoute) loadHistory(selectedRoute._id);
  }, [selectedRoute]);

  const loadRoutes = async () => {
    const data = await api.get("/routes");
    setRoutes(data);
    if (data.length && !selectedRoute) setSelectedRoute(data[0]);
  };

  const loadAlerts = async () => {
    const data = await api.get("/alerts");
    setAlerts(data);
  };

  const loadHistory = async (id) => {
    const data = await api.get(`/routes/${id}/history`);
    setHistory(data.map((h, i) => ({ day: `D${i + 1}`, price: Math.round(h.price) })));
  };

  const searchAirports = async (q, field) => {
    if (q.length < 2) { field === "from" ? setAcOrigin([]) : setAcDest([]); return; }
    const data = await api.get(`/airports?q=${q}`);
    field === "from" ? setAcOrigin(data) : setAcDest(data);
  };

  const addRoute = async () => {
    if (!form.from || !form.to || !form.departureDate) return;
    try {
      await api.post("/routes", form);
      setShowForm(false);
      setForm({ from: "", to: "", departureDate: "" });
      loadRoutes();
      showToast("Route added", "success");
    } catch (e) {
      showToast(e.message || "Failed to add route", "error");
    }
  };

  const deleteRoute = async (id) => {
    await api.delete(`/routes/${id}`);
    loadRoutes();
  };

  const updatePrefs = async (key, val) => {
    const updated = { ...prefs, [key]: val };
    setPrefs(updated);
    await api.patch("/user/preferences", updated);
  };

  const showToast = (msg, type) => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  const getStatusColor = (status) => ({
    drop: "#1a8a57", rise: "#d93025", stable: "#888"
  }[status] || "#888");

  const totalSaved = alerts.filter(a => a.type === "drop").reduce((sum, a) => sum + Math.abs(a.delta || 0), 0);

  return (
    <div style={{ fontFamily: "system-ui, sans-serif", minHeight: "100vh", background: "#f9fafb" }}>
      {/* Topbar */}
      <header style={{ background: "#fff", borderBottom: "1px solid #e8eaed", padding: "14px 24px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 20 }}>✈️</span>
          <span style={{ fontWeight: 600, fontSize: 16 }}>FlyAlert</span>
          <span style={{ fontSize: 11, background: "#fef3c7", color: "#92400e", padding: "2px 8px", borderRadius: 20 }}>{user?.plan?.toUpperCase() || "FREE"}</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ fontSize: 13, color: "#666" }}>{user?.email}</span>
          <button onClick={logout} style={{ fontSize: 12, color: "#666", background: "none", border: "1px solid #ddd", borderRadius: 6, padding: "5px 12px", cursor: "pointer" }}>Logout</button>
        </div>
      </header>

      <main style={{ maxWidth: 1200, margin: "0 auto", padding: "24px 20px" }}>
        {/* Metrics */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginBottom: 24 }}>
          {[
            { label: "Tracked routes", val: routes.length, sub: `of ${user?.plan === "pro" ? 10 : 3} max` },
            { label: "Total saved", val: `₹${Math.round(totalSaved).toLocaleString("en-IN")}`, sub: "from all drops" },
            { label: "Alerts (30d)", val: alerts.length, sub: `${alerts.filter(a => a.type === "drop").length} drops` },
            { label: "Last check", val: "30m ago", sub: "auto-refreshing" },
          ].map(m => (
            <div key={m.label} style={{ background: "#f3f4f6", borderRadius: 10, padding: "14px 16px" }}>
              <div style={{ fontSize: 12, color: "#6b7280", marginBottom: 4 }}>{m.label}</div>
              <div style={{ fontSize: 22, fontWeight: 600 }}>{m.val}</div>
              <div style={{ fontSize: 11, color: "#9ca3af", marginTop: 2 }}>{m.sub}</div>
            </div>
          ))}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 320px", gap: 16 }}>
          <div>
            {/* Routes Panel */}
            <div style={{ background: "#fff", borderRadius: 12, border: "1px solid #e8eaed", padding: "20px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                <h2 style={{ fontSize: 15, fontWeight: 600 }}>Tracked routes</h2>
                <button onClick={() => setShowForm(!showForm)} style={{ fontSize: 12, background: showForm ? "#fee2e2" : "#e8f0fe", color: showForm ? "#991b1b" : "#1a56db", border: "none", borderRadius: 6, padding: "6px 14px", cursor: "pointer" }}>
                  {showForm ? "× Cancel" : "+ Add route"}
                </button>
              </div>

              {showForm && (
                <div style={{ background: "#f9fafb", borderRadius: 8, padding: 16, marginBottom: 16 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
                    <div style={{ position: "relative" }}>
                      <label style={{ fontSize: 11, color: "#6b7280", display: "block", marginBottom: 3 }}>From (IATA code)</label>
                      <input value={form.from} onChange={e => { setForm({ ...form, from: e.target.value }); searchAirports(e.target.value, "from"); }}
                        placeholder="AMD" style={{ width: "100%", border: "1px solid #ddd", borderRadius: 6, padding: "7px 10px", fontSize: 13 }} />
                      {acOrigin.length > 0 && (
                        <div style={{ position: "absolute", top: 58, left: 0, right: 0, zIndex: 10, background: "#fff", border: "1px solid #ddd", borderRadius: 6 }}>
                          {acOrigin.map(a => (
                            <div key={a.code} onClick={() => { setForm({ ...form, from: a.code }); setAcOrigin([]); }}
                              style={{ padding: "7px 12px", cursor: "pointer", fontSize: 12, display: "flex", justifyContent: "space-between" }}>
                              <span>{a.name}</span><span style={{ color: "#4285f4", fontFamily: "monospace" }}>{a.code}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <div style={{ position: "relative" }}>
                      <label style={{ fontSize: 11, color: "#6b7280", display: "block", marginBottom: 3 }}>To (IATA code)</label>
                      <input value={form.to} onChange={e => { setForm({ ...form, to: e.target.value }); searchAirports(e.target.value, "dest"); }}
                        placeholder="BKK" style={{ width: "100%", border: "1px solid #ddd", borderRadius: 6, padding: "7px 10px", fontSize: 13 }} />
                      {acDest.length > 0 && (
                        <div style={{ position: "absolute", top: 58, left: 0, right: 0, zIndex: 10, background: "#fff", border: "1px solid #ddd", borderRadius: 6 }}>
                          {acDest.map(a => (
                            <div key={a.code} onClick={() => { setForm({ ...form, to: a.code }); setAcDest([]); }}
                              style={{ padding: "7px 12px", cursor: "pointer", fontSize: 12, display: "flex", justifyContent: "space-between" }}>
                              <span>{a.name}</span><span style={{ color: "#4285f4", fontFamily: "monospace" }}>{a.code}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                  <label style={{ fontSize: 11, color: "#6b7280", display: "block", marginBottom: 3 }}>Departure date</label>
                  <input type="date" value={form.departureDate} onChange={e => setForm({ ...form, departureDate: e.target.value })}
                    style={{ border: "1px solid #ddd", borderRadius: 6, padding: "7px 10px", fontSize: 13, marginBottom: 10, width: "100%" }} />
                  <button onClick={addRoute} style={{ background: "#4285f4", color: "#fff", border: "none", borderRadius: 6, padding: "8px 20px", fontSize: 13, fontWeight: 500, cursor: "pointer" }}>
                    Track Flight
                  </button>
                </div>
              )}

              {routes.map(r => {
                const delta = r.lastPrice && r.prevPrice ? r.lastPrice - r.prevPrice : 0;
                return (
                  <div key={r._id} onClick={() => setSelectedRoute(r)}
                    style={{ border: `1px solid ${selectedRoute?._id === r._id ? "#4285f4" : "#e8eaed"}`, borderRadius: 8, padding: 14, marginBottom: 10, cursor: "pointer", background: selectedRoute?._id === r._id ? "#f0f4ff" : "#fff" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 14 }}>{r.from} → {r.to}</div>
                        <div style={{ fontSize: 12, color: "#888", marginTop: 2 }}>{r.fromName} → {r.toName} · {r.departureDate}</div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div style={{ fontSize: 16, fontWeight: 700 }}>{r.lastPrice ? `₹${Math.round(r.lastPrice).toLocaleString("en-IN")}` : "Fetching..."}</div>
                        {delta !== 0 && <div style={{ fontSize: 12, color: getStatusColor(delta < 0 ? "drop" : "rise") }}>{delta < 0 ? "↓" : "↑"} ₹{Math.abs(Math.round(delta)).toLocaleString("en-IN")}</div>}
                      </div>
                    </div>
                    {r.recommendation && (
                      <div style={{ marginTop: 8, fontSize: 12, background: r.recommendation === "book" ? "#fee2e2" : r.recommendation === "wait" ? "#dcfce7" : "#f3f4f6", color: r.recommendation === "book" ? "#991b1b" : r.recommendation === "wait" ? "#15803d" : "#666", padding: "4px 10px", borderRadius: 20, display: "inline-block" }}>
                        {r.recommendation === "book" ? "! Book now — price rising" : r.recommendation === "wait" ? "⟳ Wait — price falling" : "~ Stable"}
                      </div>
                    )}
                  </div>
                );
              })}
              {!routes.length && <div style={{ color: "#aaa", textAlign: "center", padding: 24, fontSize: 13 }}>No routes tracked yet. Add your first flight above.</div>}
            </div>

            {/* Price History Chart */}
            {selectedRoute && history.length > 0 && (
              <div style={{ background: "#fff", borderRadius: 12, border: "1px solid #e8eaed", padding: 20, marginTop: 16 }}>
                <h2 style={{ fontSize: 15, fontWeight: 600, marginBottom: 16 }}>Price history — {selectedRoute.from} → {selectedRoute.to}</h2>
                <ResponsiveContainer width="100%" height={180}>
                  <LineChart data={history}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                    <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={v => `₹${(v / 1000).toFixed(0)}k`} />
                    <Tooltip formatter={v => [`₹${v.toLocaleString("en-IN")}`, "Price"]} />
                    <Line type="monotone" dataKey="price" stroke="#4285f4" strokeWidth={2} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Right column */}
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {/* Alerts */}
            <div style={{ background: "#fff", borderRadius: 12, border: "1px solid #e8eaed", padding: 20 }}>
              <h2 style={{ fontSize: 15, fontWeight: 600, marginBottom: 12 }}>Recent alerts</h2>
              {alerts.slice(0, 6).map(a => (
                <div key={a._id} style={{ borderLeft: `3px solid ${getStatusColor(a.type)}`, padding: "8px 12px", marginBottom: 8, background: "#f9fafb", borderRadius: "0 6px 6px 0" }}>
                  <div style={{ fontSize: 13, fontWeight: 500 }}>{a.routeId?.from} → {a.routeId?.to}</div>
                  <div style={{ fontSize: 12, color: "#555", marginTop: 2 }}>{a.message}</div>
                  <div style={{ fontSize: 11, color: "#aaa", marginTop: 3 }}>{new Date(a.sentAt).toLocaleString()}</div>
                </div>
              ))}
              {!alerts.length && <div style={{ color: "#aaa", fontSize: 12, textAlign: "center", padding: "12px 0" }}>No alerts yet.</div>}
            </div>

            {/* Notification Preferences */}
            <div style={{ background: "#fff", borderRadius: 12, border: "1px solid #e8eaed", padding: 20 }}>
              <h2 style={{ fontSize: 15, fontWeight: 600, marginBottom: 12 }}>Alert settings</h2>
              {[
                { key: "browser", label: "Browser notifications" },
                { key: "sound", label: "Sound alerts" },
                { key: "email", label: "Email alerts" },
                { key: "whatsapp", label: "WhatsApp alerts", pro: true },
              ].map(({ key, label, pro }) => (
                <div key={key} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: "1px solid #f5f5f5" }}>
                  <span style={{ fontSize: 13 }}>
                    {label}
                    {pro && user?.plan !== "pro" && <span style={{ fontSize: 10, background: "#fef3c7", color: "#92400e", padding: "1px 6px", borderRadius: 10, marginLeft: 6 }}>Pro</span>}
                  </span>
                  <label style={{ position: "relative", width: 36, height: 20, display: "inline-block" }}>
                    <input type="checkbox" checked={!!prefs[key]} disabled={pro && user?.plan !== "pro"}
                      onChange={e => updatePrefs(key, e.target.checked)}
                      style={{ opacity: 0, width: 0, height: 0 }} />
                    <span onClick={() => !pro || user?.plan === "pro" ? updatePrefs(key, !prefs[key]) : null}
                      style={{ position: "absolute", inset: 0, borderRadius: 20, background: prefs[key] ? "#1a8a57" : "#ccc", cursor: pro && user?.plan !== "pro" ? "not-allowed" : "pointer", transition: "background .2s" }}>
                      <span style={{ position: "absolute", top: 3, left: prefs[key] ? 18 : 3, width: 14, height: 14, background: "#fff", borderRadius: "50%", transition: "left .2s" }} />
                    </span>
                  </label>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>

      {/* Toast */}
      {toast && (
        <div style={{ position: "fixed", bottom: 20, right: 20, background: "#fff", border: `1px solid ${toast.type === "error" ? "#f87171" : "#86efac"}`, borderLeft: `3px solid ${toast.type === "error" ? "#ef4444" : "#22c55e"}`, borderRadius: 8, padding: "12px 16px", fontSize: 13, zIndex: 9999 }}>
          {toast.msg}
        </div>
      )}
    </div>
  );
}
