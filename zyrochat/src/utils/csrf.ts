/**
 * Cookie-based CSRF & Credentialed Fetch Helpers
 * Never reads or stores authentication tokens in localStorage or sessionStorage.
 */

export function getCsrfTokenFromCookie(scope: "web" | "admin" = "web"): string {
  if (typeof document === "undefined") return "";
  if (scope === "admin") {
    const adminMatch = document.cookie.match(/(?:^|;\s*)zyro_admin_csrf=([^;]+)/);
    if (adminMatch) return decodeURIComponent(adminMatch[1]);
  }
  const match = document.cookie.match(/(?:^|;\s*)zyro_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : "";
}

function resolveScope(url: string, headers: Headers): "web" | "admin" {
  const explicit = headers.get("X-Auth-Scope");
  if (explicit === "admin" || explicit === "web") return explicit;
  if (url.includes("/api/admin")) return "admin";
  if (typeof window !== "undefined" && window.location.pathname.startsWith("/admin")) {
    return "admin";
  }
  return "web";
}

export async function authFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const method = (options.method || "GET").toUpperCase();
  const headers = new Headers(options.headers || {});
  const scope = resolveScope(url, headers);
  if (!headers.has("X-Auth-Scope")) {
    headers.set("X-Auth-Scope", scope);
  }

  if (!headers.has("Content-Type") && options.body && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    const csrf = getCsrfTokenFromCookie(scope);
    if (csrf) {
      headers.set("X-CSRF-Token", csrf);
    }
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: "include",
  });

  if (
    res.status === 401 &&
    scope === "web" &&
    typeof window !== "undefined" &&
    !url.includes("/api/auth/login") &&
    !url.includes("/api/auth/register") &&
    !url.includes("/api/auth/logout") &&
    !url.includes("/api/guest/")
  ) {
    try {
      if (localStorage.getItem("zyrochat-web-auth-active") === "1") {
        window.dispatchEvent(
          new CustomEvent("zyrochat:session-expired", { detail: { scope: "web", url } })
        );
      }
    } catch {
      // ignore storage errors
    }
  }

  return res;
}
