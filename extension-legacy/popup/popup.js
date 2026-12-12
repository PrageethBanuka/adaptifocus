/**
 * AdaptiFocus Popup — Google Sign-In, consent, session control and today's stats.
 * API_BASE, DASHBOARD_URL, IS_LOCAL_API and sanitizeUrl come from ../config.js.
 */

let token = null;
let user = null;

// ── Init ────────────────────────────────────────────────────────────────

document.addEventListener("DOMContentLoaded", async () => {
  const stored = await chrome.storage.local.get(["auth_token", "user_data"]);
  if (stored.auth_token) {
    token = stored.auth_token;
    user = stored.user_data;
    await checkAuth();
  } else {
    showView("login");
  }

  // Buttons
  document.getElementById("google-signin-btn").addEventListener("click", googleSignIn);
  document.getElementById("dev-login-btn").addEventListener("click", devLogin);
  document.getElementById("consent-btn").addEventListener("click", handleConsent);
  document.getElementById("start-session").addEventListener("click", startSession);
  document.getElementById("stop-session").addEventListener("click", stopSession);
  document.getElementById("logout-btn").addEventListener("click", handleLogout);
  document.getElementById("delete-data").addEventListener("click", handleDeleteData);
  document.getElementById("open-dashboard").addEventListener("click", (e) => {
    e.preventDefault();
    // The fragment is never sent to a server or written to access logs.
    chrome.tabs.create({ url: token ? `${DASHBOARD_URL}#token=${token}` : DASHBOARD_URL });
  });

  // Passwordless dev login is only offered against a local backend.
  if (IS_LOCAL_API) document.getElementById("dev-login-btn").style.display = "block";
  document.getElementById("dev-submit-btn").addEventListener("click", devSubmit);
  document.getElementById("dev-signup-btn").addEventListener("click", devSignup);
});

function showView(name) {
  document.querySelectorAll(".view").forEach((v) => (v.style.display = "none"));
  document.getElementById(`${name}-view`).style.display = "block";
}

function showError(msg) {
  const el = document.getElementById("auth-error");
  el.textContent = msg;
  el.style.display = "block";
  setTimeout(() => (el.style.display = "none"), 5000);
}

// ── Google Sign-In ──────────────────────────────────────────────────────

async function googleSignIn() {
  try {
    // Use chrome.identity to get a Google auth token
    const authToken = await new Promise((resolve, reject) => {
      chrome.identity.getAuthToken({ interactive: true }, (token) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve(token);
        }
      });
    });

    // Send the token to our backend for verification
    const res = await fetch(`${API_BASE}/auth/google`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ access_token: authToken }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      return showError(err.detail || "Sign-in failed");
    }

    await handleLoginSuccess(await res.json());
  } catch (e) {
    showError(e.message || "Google Sign-In failed");
  }
}

async function devLogin() {
  // Show the name/email fields
  const fields = document.getElementById("dev-login-fields");
  fields.style.display = "block";
  document.getElementById("dev-name").focus();
}

function setLoadingState(btnId, isLoading, defaultText) {
  const btn = document.getElementById(btnId);
  if (!btn) return;
  if (isLoading) {
    btn.disabled = true;
    btn.textContent = "Connecting...";
    btn.style.opacity = "0.7";
    btn.style.cursor = "not-allowed";
  } else {
    btn.disabled = false;
    btn.textContent = defaultText;
    btn.style.opacity = "1";
    btn.style.cursor = "pointer";
  }
}

async function devSubmit() {
  const name = document.getElementById("dev-name").value.trim();
  const email = document.getElementById("dev-email").value.trim();
  if (!name || !email) return showError("Please enter your name and email");

  setLoadingState("dev-submit-btn", true);
  try {
    const res = await fetch(`${API_BASE}/auth/dev-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email, username: name }),
    });
    
    if (!res.ok) {
      if (res.status === 404) return showError("Account not found. Please click Sign Up.");
      if (res.status === 429) return showError("Too many tries. Please wait a minute.");
      if (res.status === 502 || res.status === 503) return showError("Server is waking up (takes ~30s). Try again.");
      return showError(`Login failed (${res.status}). Server might be offline.`);
    }
    
    const data = await res.json();
    await handleLoginSuccess(data);
  } catch (e) {
    showError("Cannot connect to server. Try again in 30s (server may be waking up).");
  } finally {
    setLoadingState("dev-submit-btn", false, "Login");
  }
}

async function devSignup() {
  const name = document.getElementById("dev-name").value.trim();
  const email = document.getElementById("dev-email").value.trim();
  if (!name || !email) return showError("Please enter your name and email");

  setLoadingState("dev-signup-btn", true);
  try {
    const res = await fetch(`${API_BASE}/auth/dev-signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email, username: name }),
    });

    if (!res.ok) {
      if (res.status === 409) return showError("Account already exists. Please click Login.");
      if (res.status === 429) return showError("Too many tries. Please wait a minute.");
      if (res.status === 502 || res.status === 503) return showError("Server is waking up (takes ~30s). Try again.");
      return showError(`Signup failed (${res.status}). Server might be offline.`);
    }

    const data = await res.json();
    await handleLoginSuccess(data);
  } catch (e) {
    showError("Cannot connect to server. Try again in 30s (server may be waking up).");
  } finally {
    setLoadingState("dev-signup-btn", false, "Sign Up");
  }
}

async function handleLoginSuccess(data) {
  token = data.access_token;
  user = { id: data.user_id, username: data.username, email: data.email, group: data.experiment_group };
  await chrome.storage.local.set({ auth_token: token, user_data: user, consent_given: false });
  await checkAuth();
}

// ── Auth State ──────────────────────────────────────────────────────────

async function checkAuth() {
  // Cached consent lets the popup open instantly; otherwise wait for the server.
  const { consent_given } = await chrome.storage.local.get("consent_given");
  if (consent_given && user) showMain();

  try {
    const res = await fetch(`${API_BASE}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401) {
      await handleLogout();
      return;
    }
    if (!res.ok) {
      if (!consent_given) showError("Server unavailable. Try again in 30s.");
      return;
    }

    const profile = await res.json();
    await setConsent(Boolean(profile.consent_given));
    if (!profile.consent_given) {
      showConsent(profile);
      return;
    }
    if (!consent_given) showMain();
    if (profile.picture) {
      const avatar = document.getElementById("user-avatar");
      avatar.src = profile.picture;
      avatar.style.display = "block";
    }
  } catch (e) {
    // Network error (cold start) — keep a consented cached session, don't force login
    console.warn("[AdaptiFocus] Auth check failed (backend may be waking up):", e);
    if (!consent_given) showError("Cannot reach the server. Try again in 30s.");
  }
}

function showMain() {
  showView("main");
  document.getElementById("user-name").textContent = user?.username || "User";
  loadStats();
  loadCurrentTab();
}

function showConsent(profile) {
  showView("consent");
  const el = document.getElementById("consent-user");
  el.replaceChildren();
  const name = document.createElement("strong");
  name.textContent = profile.username;
  const email = document.createElement("span");
  email.style.color = "#888";
  email.textContent = profile.email;
  el.append(name, document.createElement("br"), email);
}

/** Store consent locally and tell the service worker, which sends nothing without it. */
async function setConsent(given) {
  await chrome.storage.local.set({ consent_given: given });
  chrome.runtime.sendMessage({ type: "AUTH_UPDATE", token, consentGiven: given });
}

async function handleConsent() {
  const res = await fetch(`${API_BASE}/auth/consent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ consent_given: true }),
  });
  if (!res.ok) return showError("Could not save consent. Please try again.");
  await setConsent(true);
  showMain();
}

async function handleLogout(e) {
  if (e) e.preventDefault();
  // Revoke Google token
  try {
    const gToken = await new Promise((resolve) => {
      chrome.identity.getAuthToken({ interactive: false }, resolve);
    });
    if (gToken) {
      chrome.identity.removeCachedAuthToken({ token: gToken });
    }
  } catch (e) { /* ignore */ }

  token = null; user = null;
  await chrome.storage.local.remove(["auth_token", "user_data", "consent_given"]);
  chrome.runtime.sendMessage({ type: "AUTH_UPDATE", token: null, consentGiven: false });
  showView("login");
}

async function handleDeleteData(e) {
  e.preventDefault();
  if (!confirm("This will permanently delete ALL your data. Continue?")) return;
  const res = await fetch(`${API_BASE}/auth/data`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return showError("Could not delete your data. Please try again.");
  alert("All your data has been deleted.");
  await handleLogout();
}

// ── Stats ───────────────────────────────────────────────────────────────

async function loadStats() {
  const loader = document.getElementById("server-loading");
  const timeoutId = setTimeout(() => {
    if (loader) loader.style.display = "inline";
  }, 1000); // Show loading if backend takes > 1s (Render cold start)

  try {
    const res = await fetch(`${API_BASE}/analytics/focus-summary?days=1`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    
    clearTimeout(timeoutId);
    if (loader) loader.style.display = "none";

    if (!res.ok) return;
    const data = await res.json();
    document.getElementById("focus-score").textContent = `${data.focus_percentage || 0}%`;
    const mins = Math.round((data.focus_seconds || 0) / 60);
    document.getElementById("focus-time").textContent = mins > 60 ? `${Math.floor(mins/60)}h` : `${mins}m`;
    document.getElementById("distractions").textContent = data.distraction_events || "0";
    document.getElementById("interventions").textContent = data.interventions_today || "0";
  } catch (e) { 
    clearTimeout(timeoutId);
    if (loader) loader.style.display = "none";
  }
}

async function loadCurrentTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url) return;

    const domain = new URL(tab.url).hostname.replace(/^www\./, "");
    document.getElementById("current-domain").textContent = domain;

    // Always classify the CURRENT tab directly — never use stale storage
    const res = await fetch(`${API_BASE}/classify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        url: sanitizeUrl(tab.url),
        domain: domain,
        title: tab.title || "",
      }),
    });
    if (res.ok) {
      const result = await res.json();
      displayClassification(result);
    }
  } catch (e) { /* tab access or API failed */ }
}

function displayClassification(result) {
  const el = document.getElementById("classification");
  const cls = result.classification || "neutral";
  el.textContent = cls.charAt(0).toUpperCase() + cls.slice(1);
  el.className = "classification " + cls;
}

// ── Sessions ────────────────────────────────────────────────────────────

let sessionInterval = null, sessionStart = null;

// Restore active session on popup open
(async () => {
  const stored = await chrome.storage.local.get(["active_session_id", "session_start_time"]);
  if (stored.active_session_id) {
    sessionStart = stored.session_start_time || Date.now();
    document.getElementById("start-session").style.display = "none";
    document.getElementById("stop-session").style.display = "block";
    document.getElementById("session-timer").style.display = "block";
    sessionInterval = setInterval(updateTimer, 1000);
    updateTimer();
  }
})();

async function startSession() {
  const topic = document.getElementById("study-topic").value || "General Study";
  try {
    const res = await fetch(`${API_BASE}/sessions/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ study_topic: topic }),
    });
    if (res.ok) {
      const session = await res.json();
      // Tell background.js about the session
      chrome.runtime.sendMessage({ type: "SESSION_STARTED", sessionId: session.id });
      // Persist session state so it survives popup close
      sessionStart = Date.now();
      await chrome.storage.local.set({
        active_session_id: session.id,
        session_start_time: sessionStart,
      });
    }
  } catch (e) {
    console.warn("[AdaptiFocus] Session start failed:", e);
  }
  sessionStart = sessionStart || Date.now();
  document.getElementById("start-session").style.display = "none";
  document.getElementById("stop-session").style.display = "block";
  document.getElementById("session-timer").style.display = "block";
  sessionInterval = setInterval(updateTimer, 1000);
}

function updateTimer() {
  const s = Math.floor((Date.now() - sessionStart) / 1000);
  document.getElementById("timer-display").textContent =
    `${String(Math.floor(s/60)).padStart(2,"0")}:${String(s%60).padStart(2,"0")}`;
}

async function stopSession() {
  clearInterval(sessionInterval);
  try {
    const stored = await chrome.storage.local.get(["active_session_id"]);
    if (stored.active_session_id) {
      await fetch(`${API_BASE}/sessions/end`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ session_id: stored.active_session_id }),
      });
    }
  } catch (e) {
    console.warn("[AdaptiFocus] Session end failed:", e);
  }
  // Tell background.js session ended
  chrome.runtime.sendMessage({ type: "SESSION_ENDED" });
  await chrome.storage.local.remove(["active_session_id", "session_start_time"]);
  document.getElementById("start-session").style.display = "block";
  document.getElementById("stop-session").style.display = "none";
  document.getElementById("session-timer").style.display = "none";
  loadStats();
}

