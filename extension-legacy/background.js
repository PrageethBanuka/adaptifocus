/**
 * AdaptiFocus — Background Service Worker
 *
 * Tracks active tab changes, measures time on each page,
 * sends events to the backend, and checks for intervention decisions.
 */

importScripts("config.js"); // API_BASE, sanitizeUrl, extractDomain

// ── State ───────────────────────────────────────────────────────────────────

let currentTab = {
  url: null,
  domain: null,
  title: null,
  startTime: Date.now(),
  sessionId: null,
  classification: null,
};

let pendingEvents = [];
let authToken = null;
let consentGiven = false;

/** Nothing is recorded or sent until the user has signed in AND agreed to the disclosure. */
function canSend() {
  return Boolean(authToken && consentGiven);
}

function authHeaders() {
  return { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` };
}

// ── Restore state from storage on startup ───────────────────────────────────

const restored = chrome.storage.local
  .get(["auth_token", "consent_given", "active_session_id", "pending_events"])
  .then((result) => {
    authToken = result.auth_token || null;
    consentGiven = Boolean(result.consent_given);
    if (result.active_session_id) {
      currentTab.sessionId = result.active_session_id;
    }
    if (Array.isArray(result.pending_events)) {
      pendingEvents = result.pending_events;
    }
    if (canSend()) connectWebSocket();
  });

// ── Listen for auth updates from popup ──────────────────────────────────────

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "AUTH_UPDATE") {
    authToken = message.token || null;
    consentGiven = Boolean(message.consentGiven);
    if (canSend()) {
      connectWebSocket();
    } else {
      pendingEvents = [];
      chrome.storage.local.remove("pending_events");
      if (ws) ws.close();
    }
  }

  if (message.type === "SESSION_STARTED") {
    currentTab.sessionId = message.sessionId;
    chrome.storage.local.set({ active_session_id: message.sessionId });
    console.log("[AdaptiFocus] Session started:", message.sessionId);
  }

  if (message.type === "SESSION_ENDED") {
    currentTab.sessionId = null;
    chrome.storage.local.remove("active_session_id");
    console.log("[AdaptiFocus] Session ended");
  }

  if (message.type === "GET_STATUS") {
    const timeOnCurrent = Math.round(
      (Date.now() - currentTab.startTime) / 1000
    );
    sendResponse({
      currentDomain: currentTab.domain,
      timeOnCurrent,
      sessionActive: currentTab.sessionId !== null,
      sessionId: currentTab.sessionId,
    });
    return true;
  }
  if (message.type === "SUBMIT_FEEDBACK") {
    submitFeedback(message.url, message.domain, "distraction", "study");
  }
  if (message.type === "INTERVENTION_RESPONSE") {
    recordInterventionResponse(message.response);
  }
});

/** Remember which intervention is on screen so the user's response can be recorded. */
function rememberIntervention(id) {
  if (id) chrome.storage.session.set({ last_intervention_id: id });
}

async function recordInterventionResponse(response) {
  if (!canSend()) return;
  const { last_intervention_id: id } = await chrome.storage.session.get("last_intervention_id");
  if (!id) return;
  chrome.storage.session.remove("last_intervention_id");
  try {
    await fetch(`${API_BASE}/interventions/${id}/response?response=${encodeURIComponent(response)}`, {
      method: "POST",
      headers: authHeaders(),
    });
  } catch (e) {
    console.warn("[AdaptiFocus] Failed to record intervention response", e);
  }
}

async function submitFeedback(url, domain, prediction, actualCategory) {
  await restored;
  if (!canSend()) return;

  try {
    fetch(`${API_BASE}/ml/feedback`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        url: sanitizeUrl(url),
        domain: domain,
        prediction: prediction,
        actual_category: actualCategory,
        is_false_positive: true
      }),
    });
    console.log("[AdaptiFocus] ML Feedback submitted for", domain);
  } catch (e) {
    console.warn("[AdaptiFocus] Failed to submit feedback", e);
  }
}

// ── Tab tracking ────────────────────────────────────────────────────────────

async function classifyCurrentPage() {
  await restored;
  if (!currentTab.url || !currentTab.domain || !canSend()) {
    chrome.action.setBadgeText({ text: "" });
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/classify`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        url: sanitizeUrl(currentTab.url),
        domain: currentTab.domain,
        title: currentTab.title || "",
        session_active: currentTab.sessionId !== null,
      }),
    });
    if (res.ok) {
      const result = await res.json();
      currentTab.classification = result;
      chrome.storage.local.set({ current_classification: result });
      
      // Update extension icon badge
      if (result.classification === "study") {
        chrome.action.setBadgeText({ text: "FOCUS" });
        chrome.action.setBadgeBackgroundColor({ color: "#34A853" });
      } else if (result.classification === "distraction") {
        chrome.action.setBadgeText({ text: "⚠️" });
        chrome.action.setBadgeBackgroundColor({ color: "#EA4335" });
      } else {
        chrome.action.setBadgeText({ text: "" });
      }
    }
  } catch (e) {
    console.warn("[AdaptiFocus] Classification failed:", e);
    chrome.action.setBadgeText({ text: "" });
  }
}

function switchTab(newUrl, newTitle) {
  const now = Date.now();
  let durationSeconds = 0;
  if (currentTab.startTime) {
    durationSeconds = Math.round((now - currentTab.startTime) / 1000);
  }

  // Record the previous tab as an event (only once the user has consented)
  if (canSend() && currentTab.url && durationSeconds > 0) {
    pendingEvents.push({
      url: sanitizeUrl(currentTab.url),
      domain: currentTab.domain,
      title: currentTab.title,
      duration_seconds: durationSeconds,
      session_id: currentTab.sessionId,
      timestamp: currentTab.startTime ? new Date(currentTab.startTime).toISOString() : new Date().toISOString(),
    });
    chrome.storage.local.set({ pending_events: pendingEvents });
  }

  // Update current tab
  currentTab = {
    url: newUrl,
    domain: extractDomain(newUrl),
    title: newTitle,
    startTime: now,
    sessionId: currentTab.sessionId,
    classification: null,
  };

  chrome.action.setBadgeText({ text: "..." });
  chrome.action.setBadgeBackgroundColor({ color: "#9AA0A6" });

  // Classify the new page
  classifyCurrentPage();
}

// Listen for tab switches
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  try {
    const tab = await chrome.tabs.get(activeInfo.tabId);
    if (tab.url) {
      switchTab(tab.url, tab.title || "");
    }
  } catch (e) {
    console.error("[AdaptiFocus] Tab activation error:", e);
  }
});

// Listen for URL changes within the same tab
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url) {
    switchTab(changeInfo.url, tab.title || "");
  }
});

// ── Event flushing ──────────────────────────────────────────────────────────

async function flushEvents() {
  await restored;
  if (pendingEvents.length === 0 || !canSend()) return;

  const batch = [...pendingEvents];
  pendingEvents = [];
  chrome.storage.local.set({ pending_events: pendingEvents });

  try {
    const res = await fetch(`${API_BASE}/events/batch`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify(batch),
    });
    
    if (!res.ok) {
      if (res.status === 429 || res.status === 502 || res.status === 503) {
        throw new Error(`Server temporarily unavailable (Status: ${res.status}). Retrying next cycle.`);
      }
      // If it's a 422 or 400 (bad schema) let it drop to avoid infinite retry loops of bad data.
      throw new Error(`HTTP error! status: ${res.status}`);
    }
  } catch (e) {
    if (e.message.includes("temporarily unavailable") || e.message.includes("Failed to fetch") || e.message.includes("NetworkError")) {
      console.warn("[AdaptiFocus] Server offline or busy, retaining events for next cycle:", batch.length);
      // Prepend the deeply failed batch back into pendingEvents so it tries again
      pendingEvents = [...batch, ...pendingEvents];
      chrome.storage.local.set({ pending_events: pendingEvents });
    } else {
      console.warn("[AdaptiFocus] Server firmly rejected event batch, discarding:", e);
    }
  }
}

// ── Intervention checking ───────────────────────────────────────────────────

/** Inject the overlay (if needed) into a tab and show an intervention from either delivery path. */
async function showIntervention(tabId, data) {
  rememberIntervention(data.intervention_id);
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
    await chrome.scripting.insertCSS({ target: { tabId }, files: ["intervention.css"] });
  } catch (e) {
    // Already injected, or a page we may not script (chrome://, the Web Store)
  }
  await new Promise((r) => setTimeout(r, 150));
  try {
    await chrome.tabs.sendMessage(tabId, {
      type: "INTERVENTION",
      level: data.level,
      message: data.message,
      urgency: data.urgency,
    });
  } catch (e) {
    console.warn("[AdaptiFocus] Failed to show intervention:", e);
  }
}

async function checkIntervention() {
  await restored;
  if (!canSend()) return;

  // Always ask Chrome for the active tab: MV3 may have restarted this worker.
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!activeTab?.url || !/^https?:/.test(activeTab.url)) return;

  const domain = extractDomain(activeTab.url);
  if (!domain) return;

  // Use in-memory time if tab matches, otherwise assume 30s (one alarm cycle)
  let timeOnCurrent = 30;
  if (currentTab.url === activeTab.url) {
    timeOnCurrent = Math.round((Date.now() - currentTab.startTime) / 1000);
  }

  let sessionId = currentTab.sessionId;
  if (!sessionId) {
    const stored = await chrome.storage.local.get(["active_session_id"]);
    sessionId = stored.active_session_id || null;
  }

  try {
    const response = await fetch(`${API_BASE}/interventions/check`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        current_url: sanitizeUrl(activeTab.url),
        current_domain: domain,
        current_title: activeTab.title || "",
        time_on_current_seconds: timeOnCurrent,
        session_id: sessionId,
      }),
    });
    if (!response.ok) return;

    const result = await response.json();
    if (result.should_intervene) await showIntervention(activeTab.id, result);
  } catch (e) {
    console.warn("[AdaptiFocus] Intervention check failed:", e);
  }
}

// ── WebSocket Real-Time Connection ──────────────────────────────────────────

const WS_URL = API_BASE.replace("https://", "wss://").replace("http://", "ws://") + "/ws";
const WS_AUTH_REJECTED = 4003;
let ws = null;
let wsReconnectTimer = null;
let wsConnected = false;

function connectWebSocket() {
  if (!canSend()) return;
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
  clearTimeout(wsReconnectTimer);

  try {
    ws = new WebSocket(WS_URL);

    // The token travels in the first message, never in the URL (URLs end up in logs).
    ws.onopen = () => ws.send(JSON.stringify({ type: "auth", token: authToken }));

    ws.onmessage = async (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === "auth_ok") {
          wsConnected = true;
        } else if (msg.type === "intervention" && msg.data) {
          const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
          if (activeTab?.id) await showIntervention(activeTab.id, msg.data);
        }
      } catch (e) {
        console.warn("[AdaptiFocus] WS message parse error:", e);
      }
    };

    ws.onclose = (event) => {
      wsConnected = false;
      ws = null;
      // A rejected token will not get better by retrying; the popup re-authenticates.
      if (event.code !== WS_AUTH_REJECTED && canSend()) {
        wsReconnectTimer = setTimeout(connectWebSocket, 5000);
      }
    };

    ws.onerror = () => ws?.close();
  } catch (e) {
    console.warn("[AdaptiFocus] WebSocket connection failed:", e);
    wsReconnectTimer = setTimeout(connectWebSocket, 10000);
  }
}

// Send heartbeat every 25s to keep connection alive
setInterval(() => {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: "ping" }));
  }
}, 25000);

// ── Alarms for periodic tasks ───────────────────────────────────────────────
// Chrome minimum alarm interval is 0.5 minutes (30 seconds)

chrome.alarms.create("flushEvents", {
  periodInMinutes: 0.5, // 30 seconds
});

chrome.alarms.create("checkIntervention", {
  periodInMinutes: 0.5, // 30 seconds (Chrome enforced minimum)
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "flushEvents") {
    flushEvents();
  } else if (alarm.name === "checkIntervention") {
    // Only poll via HTTP if WebSocket is not connected (fallback)
    if (!wsConnected) {
      checkIntervention();
    }
  }
});

console.log("[AdaptiFocus] Background service worker initialized");

