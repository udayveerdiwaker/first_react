import { createContext, useContext, useState, useEffect, useCallback } from "react";
import type { ReactNode } from "react";
import { getBackendUrl } from "../utils/backendUrl";
import { authFetch } from "../utils/csrf";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: "user" | "admin" | string;
  roles: string[];
  permissions: string[];
  status: "pending_verification" | "active" | "suspended" | "disabled";
  emailVerifiedAt: number | null;
  twoFactorEnabled: boolean;
  twoFactorLastEnabledAt?: number | null;
  termsAcceptedVersion?: string | null;
  termsAcceptedAt?: number | null;
  createdAt?: number;
}

interface AuthContextValue {
  user: AuthUser | null;
  sessionId: string | null;
  authLoading: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  authModalView: "login" | "register" | "forgot" | "reset" | "verify" | null;
  setAuthModalView: (view: "login" | "register" | "forgot" | "reset" | "verify" | null) => void;
  urlToken: string | null;
  clearUrlToken: () => void;
  refreshSession: () => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authModalView, setAuthModalView] = useState<
    "login" | "register" | "forgot" | "reset" | "verify" | null
  >(null);
  const [urlToken, setUrlToken] = useState<string | null>(null);

  const backendUrl = getBackendUrl();

  const getCurrentScope = () =>
    typeof window !== "undefined" && window.location.pathname.startsWith("/admin") ? "admin" : "web";

  const refreshSession = useCallback(async () => {
    const scope = getCurrentScope();
    try {
      const res = await authFetch(`${backendUrl}/api/auth/me`, {
        headers: { "X-Auth-Scope": scope },
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.user) {
          setUser(data.user);
          setSessionId(data.sessionId || null);
          if (scope === "web" && typeof window !== "undefined") {
            try {
              localStorage.setItem("zyrochat-web-auth-active", "1");
            } catch {}
          }
          return;
        }
      }
      if (res.status === 401 || res.status === 403) {
        setUser(null);
        setSessionId(null);
        if (scope === "web" && typeof window !== "undefined") {
          try {
            const hadSession = localStorage.getItem("zyrochat-web-auth-active") === "1";
            localStorage.removeItem("zyrochat-web-auth-active");
            if (hadSession) {
              window.dispatchEvent(new CustomEvent("zyrochat:session-expired", { detail: { scope: "web" } }));
            }
          } catch {}
        }
      }
    } catch {
      // Do NOT clear authenticated state on temporary network failure / offline
    } finally {
      setAuthLoading(false);
    }
  }, [backendUrl]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onSessionExpired = () => {
      if (getCurrentScope() !== "web") return;
      try {
        localStorage.removeItem("zyrochat-web-auth-active");
      } catch {}
      setUser(null);
      setSessionId(null);
    };
    window.addEventListener("zyrochat:session-expired", onSessionExpired);
    return () => window.removeEventListener("zyrochat:session-expired", onSessionExpired);
  }, []);

  useEffect(() => {
    refreshSession();

    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const verifyToken = params.get("verify_token");
      const resetToken = params.get("reset_token");
      if (verifyToken) {
        setUrlToken(verifyToken);
        setAuthModalView("verify");
      } else if (resetToken) {
        setUrlToken(resetToken);
        setAuthModalView("reset");
      }
    }
  }, [refreshSession]);

  const clearUrlToken = useCallback(() => {
    setUrlToken(null);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.delete("verify_token");
      url.searchParams.delete("reset_token");
      window.history.replaceState({}, "", url.toString());
    }
  }, []);

  const logout = useCallback(async () => {
    const scope = getCurrentScope();
    try {
      await authFetch(`${backendUrl}/api/auth/logout`, {
        method: "POST",
        headers: { "X-Auth-Scope": scope },
        body: JSON.stringify({ scope }),
      });
    } finally {
      if (scope === "web" && typeof window !== "undefined") {
        try {
          localStorage.removeItem("zyrochat-web-auth-active");
        } catch {}
      }
      setUser(null);
      setSessionId(null);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("zyrochat:auth-logout", { detail: { scope } }));
      }
    }
  }, [backendUrl]);

  const logoutAll = useCallback(async () => {
    try {
      await authFetch(`${backendUrl}/api/auth/logout-all`, { method: "POST" });
    } finally {
      if (typeof window !== "undefined") {
        try {
          localStorage.removeItem("zyrochat-web-auth-active");
        } catch {}
      }
      setUser(null);
      setSessionId(null);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("zyrochat:auth-logout"));
      }
    }
  }, [backendUrl]);

  return (
    <AuthContext.Provider
      value={{
        user,
        sessionId,
        authLoading,
        isAuthenticated: Boolean(user),
        isAdmin: Boolean(
          user &&
            (user.role === "admin" ||
              user.role === "super_admin" ||
              user.roles?.includes("admin") ||
              user.roles?.includes("super_admin"))
        ),
        isSuperAdmin: Boolean(
          user && (user.role === "super_admin" || user.roles?.includes("super_admin"))
        ),
        authModalView,
        setAuthModalView,
        urlToken,
        clearUrlToken,
        refreshSession,
        logout,
        logoutAll,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
