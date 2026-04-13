// FlyAlert — content.js
// Minimal content script. Sound is injected by background.js via scripting.executeScript.
// This file is here for future in-page overlay features.

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === "PLAY_SOUND") {
    const audio = new Audio(msg.url);
    audio.volume = 0.7;
    audio.play().catch(() => {});
  }
});
