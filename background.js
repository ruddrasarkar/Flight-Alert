// FlyAlert Chrome Extension — background.js (Service Worker)
// Runs periodic price checks and fires notifications + sound alerts.

const API_BASE = "https://api.flyalert.app"; // change to localhost:3001 for dev

// ─── Alarm Setup ──────────────────────────────────────────────────────────────
chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create("price-check", { periodInMinutes: 30 });
  console.log("[FlyAlert] Installed. Price check alarm set every 30 min.");
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === "price-check") {
    await runPriceCheck();
  }
});

// ─── Price Check Loop ─────────────────────────────────────────────────────────
async function runPriceCheck() {
  const { token, notificationPrefs } = await chrome.storage.local.get([
    "token",
    "notificationPrefs",
  ]);
  if (!token) return;

  try {
    const res = await fetch(`${API_BASE}/api/alerts?since=${getLastCheckTs()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return;
    const alerts = await res.json();

    const prefs = notificationPrefs || { browser: true, sound: true };

    for (const alert of alerts) {
      if (alert.type === "drop") {
        if (prefs.browser) fireNotification(alert);
        if (prefs.sound) await playSound();
      }
    }

    await chrome.storage.local.set({ lastCheck: Date.now() });
  } catch (e) {
    console.error("[FlyAlert] Price check failed:", e);
  }
}

function getLastCheckTs() {
  return new Date(Date.now() - 35 * 60 * 1000).toISOString();
}

// ─── Notification ─────────────────────────────────────────────────────────────
function fireNotification(alert) {
  const notifId = `flyalert-${alert._id}`;
  chrome.notifications.create(notifId, {
    type: "basic",
    iconUrl: "icons/icon48.png",
    title: "✈️ Price Dropped!",
    message: alert.message,
    priority: 2,
    requireInteraction: false,
  });

  // Store alert data for click handler
  chrome.storage.local.set({ [`notif-${notifId}`]: alert });
}

// When user clicks notification → open Google Flights
chrome.notifications.onClicked.addListener(async (notifId) => {
  chrome.notifications.clear(notifId);
  const data = await chrome.storage.local.get(`notif-${notifId}`);
  const alert = data[`notif-${notifId}`];
  if (alert?.routeId) {
    const route = alert.routeId;
    const url = `https://www.google.com/flights?q=${route.from}+to+${route.to}`;
    chrome.tabs.create({ url });
  }
});

// ─── Sound Playback ───────────────────────────────────────────────────────────
// Background service workers cannot play audio directly.
// We inject a content script into the active tab to play the sound.
async function playSound() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;

  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: playAlertSound,
      args: [chrome.runtime.getURL("alert.mp3")],
    });
  } catch (e) {
    console.warn("[FlyAlert] Could not play sound (no active tab):", e.message);
  }
}

// This function runs in the page context of the active tab
function playAlertSound(soundUrl) {
  const audio = new Audio(soundUrl);
  audio.volume = 0.7;
  audio.play().catch(() => {
    // Autoplay may be blocked — silently ignore
  });
}

// ─── Message Handler (from popup) ─────────────────────────────────────────────
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === "TRIGGER_CHECK") {
    runPriceCheck().then(() => sendResponse({ ok: true }));
    return true; // async response
  }
  if (msg.type === "TEST_NOTIFICATION") {
    fireNotification({
      _id: "test",
      message: "AMD → BKK now ₹8,500 (↓ ₹2,000)",
      routeId: { from: "AMD", to: "BKK" },
    });
    playSound();
    sendResponse({ ok: true });
  }
});
