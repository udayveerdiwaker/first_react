/**
 * Dynamically resolves the backend base URL for API requests.
 * 
 * - When running in a browser:
 *   - If accessed via ngrok, public domain, or remote IP (not localhost), returns ""
 *     so that all `/api/*` calls use the current origin over HTTPS and are safely
 *     routed through Vite's reverse proxy without Mixed Content or cross-device issues.
 *   - If accessed via localhost, returns "" so requests route through Vite's proxy
 *     (or the configured VITE_BACKEND_URL if pointing to an external server).
 * - When running in Node.js (automated tests, SSR):
 *   - Falls back to VITE_BACKEND_URL or "http://localhost:5000".
 */
export function getBackendUrl(): string {
  if (typeof window !== "undefined") {
    const hostname = window.location.hostname;
    const isLocalhost = hostname === "localhost" || hostname === "127.0.0.1";

    // Remote access (ngrok tunnel, LAN IP, custom domain)
    if (!isLocalhost) {
      return "";
    }

    // Localhost development: use relative root if backend is on standard local port
    const envUrl = (typeof import.meta !== "undefined" && import.meta.env?.VITE_BACKEND_URL) || "";
    if (!envUrl || envUrl === "http://localhost:5000" || envUrl === "http://127.0.0.1:5000") {
      return "";
    }

    return envUrl.replace(/\/$/, "");
  }

  // Node.js test environment fallback
  return (
    (typeof process !== "undefined" && process.env?.VITE_BACKEND_URL) ||
    (typeof import.meta !== "undefined" && import.meta.env?.VITE_BACKEND_URL) ||
    "http://localhost:5000"
  ).replace(/\/$/, "");
}
