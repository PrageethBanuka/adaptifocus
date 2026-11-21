/**
 * AdaptiFocus — shared configuration and helpers.
 * Loaded by the service worker (importScripts) and the popup (<script>).
 */

const API_BASE = "https://adaptifocus.onrender.com";
const DASHBOARD_URL = "https://adaptifocus-dashboard.onrender.com";

// Passwordless dev login only makes sense against a local backend.
const IS_LOCAL_API = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(API_BASE);

/** Keep scheme, host and path; never send query strings or fragments. */
function sanitizeUrl(url) {
  try {
    const u = new URL(url);
    return `${u.origin}${u.pathname}`;
  } catch {
    return null;
  }
}

function extractDomain(url) {
  try {
    const hostname = new URL(url).hostname;
    return hostname.startsWith("www.") ? hostname.slice(4) : hostname;
  } catch {
    return null;
  }
}
