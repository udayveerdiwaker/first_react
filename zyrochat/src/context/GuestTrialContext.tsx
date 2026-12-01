import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  type ReactNode,
} from "react";
import { useAuth } from "./AuthContext";
import { getBackendUrl } from "../utils/backendUrl";
import { authFetch } from "../utils/csrf";

export interface GuestUsageStatus {
  guestId: string | null;
  chatUsed: number;
  chatLimit: number;
  chatRemaining: number;
  imageUsed: number;
  imageLimit: number;
  imageRemaining: number;
  trialDurationMinutes: number;
  firstInteractionAt: number | null;
  trialExpiresAt: number | null;
  trialExpired: boolean;
  chatLimitReached: boolean;
  imageLimitReached: boolean;
  limitReached: boolean;
}

export type LoginPromptReason = "timer" | "limit" | "expired" | null;

interface GuestTrialContextValue {
  guestUsage: GuestUsageStatus | null;
  guestLoading: boolean;
  refreshGuestUsage: () => Promise<void>;
  loginPromptOpen: boolean;
  loginPromptReason: LoginPromptReason;
  openLoginPrompt: (reason: "timer" | "limit" | "expired") => void;
  closeLoginPrompt: (dismissForSession?: boolean) => void;
  setActiveWorkflow: (active: boolean) => void;
}

const GuestTrialContext = createContext<GuestTrialContextValue | null>(null);

const SESSION_DISMISS_KEY = "zyrochat-login-popup-dismissed";

function isEligibleVisitorPath(pathname: string): boolean {
  if (!pathname) return true;
  if (pathname.startsWith("/admin")) return false;
  if (pathname === "/terms") return false;
  if (pathname.includes("login") || pathname.includes("register") || pathname.includes("reset") || pathname.includes("verify")) {
    return false;
  }
  return true;
}

export class GuestLimitError extends Error {
  code: string;
  limitType?: string;
  guestUsage?: GuestUsageStatus;
  constructor(message: string, code = "GUEST_LIMIT_REACHED", limitType?: string, guestUsage?: GuestUsageStatus) {
    super(message);
    this.name = "GuestLimitError";
    this.code = code;
    this.limitType = limitType;
    this.guestUsage = guestUsage;
  }
}

export function emitGuestLimitReached(payload?: {
  code?: string;
  limitType?: string;
  guestUsage?: GuestUsageStatus;
}) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("zyrochat:guest-limit-reached", { detail: payload || {} }));
}

export function GuestTrialProvider({
  children,
  currentPath,
}: {
  children: ReactNode;
  currentPath: string;
}) {
  const { isAuthenticated, authLoading, authModalView } = useAuth();
  const [guestUsage, setGuestUsage] = useState<GuestUsageStatus | null>(null);
  const [guestLoading, setGuestLoading] = useState<boolean>(true);
  const [loginPromptOpen, setLoginPromptOpen] = useState(false);
  const [loginPromptReason, setLoginPromptReason] = useState<LoginPromptReason>(null);
  const activeWorkflowRef = useRef(false);
  const backendUrl = getBackendUrl();

  const refreshGuestUsage = useCallback(async () => {
    if (isAuthenticated || authLoading) {
      setGuestUsage(null);
      setGuestLoading(false);
      return;
    }
    if (!isEligibleVisitorPath(currentPath)) {
      setGuestLoading(false);
      return;
    }
    setGuestLoading(true);
    try {
      const res = await authFetch(`${backendUrl}/api/guest/status`);
      if (!res.ok) return;
      const data = await res.json();
      if (data?.isGuest) {
        setGuestUsage(data as GuestUsageStatus);
      } else {
        setGuestUsage(null);
      }
    } catch {
      // ignore network failures
    } finally {
      setGuestLoading(false);
    }
  }, [authLoading, backendUrl, currentPath, isAuthenticated]);

  useEffect(() => {
    if (authLoading) return;
    if (isAuthenticated) {
      setGuestUsage(null);
      setGuestLoading(false);
      setLoginPromptOpen(false);
      setLoginPromptReason(null);
      return;
    }
    refreshGuestUsage();
  }, [authLoading, isAuthenticated, refreshGuestUsage]);

  const openLoginPrompt = useCallback(
    (reason: "timer" | "limit" | "expired") => {
      if (reason !== "expired" && isAuthenticated) return;
      if (authModalView !== null) return;
      setLoginPromptReason(reason);
      setLoginPromptOpen(true);
    },
    [authModalView, isAuthenticated]
  );

  const closeLoginPrompt = useCallback((dismissForSession = true) => {
    setLoginPromptOpen(false);
    if (dismissForSession && typeof window !== "undefined") {
      try {
        sessionStorage.setItem(SESSION_DISMISS_KEY, "1");
      } catch {
        // ignore
      }
    }
  }, []);

  const setActiveWorkflow = useCallback((active: boolean) => {
    activeWorkflowRef.current = active;
  }, []);

  // Listen for guest limit reached & web session expiry events
  useEffect(() => {
    const onLimit = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (detail?.guestUsage) {
        setGuestUsage(detail.guestUsage);
      } else {
        refreshGuestUsage();
      }
      openLoginPrompt("limit");
    };
    const onExpired = () => {
      if (!isEligibleVisitorPath(currentPath)) return;
      try {
        sessionStorage.removeItem(SESSION_DISMISS_KEY);
      } catch {}
      openLoginPrompt("expired");
    };
    window.addEventListener("zyrochat:guest-limit-reached", onLimit);
    window.addEventListener("zyrochat:session-expired", onExpired);
    return () => {
      window.removeEventListener("zyrochat:guest-limit-reached", onLimit);
      window.removeEventListener("zyrochat:session-expired", onExpired);
    };
  }, [currentPath, openLoginPrompt, refreshGuestUsage]);

  // 10-second initial visitor timer (only when eligible, not dismissed, and no active modal/workflow)
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (authLoading || isAuthenticated || authModalView !== null || loginPromptOpen) {
      return;
    }
    if (!isEligibleVisitorPath(currentPath)) {
      return;
    }
    try {
      if (sessionStorage.getItem(SESSION_DISMISS_KEY) === "1") {
        return;
      }
    } catch {
      // ignore
    }

    let retryTimer: number | null = null;
    const tryShowPopup = () => {
      const otherModalOpen = Boolean(document.querySelector('[role="dialog"][aria-modal="true"]'));
      if (otherModalOpen || activeWorkflowRef.current) {
        retryTimer = window.setTimeout(tryShowPopup, 2000);
        return;
      }
      openLoginPrompt("timer");
    };

    const timer = window.setTimeout(tryShowPopup, 10_000);
    return () => {
      window.clearTimeout(timer);
      if (retryTimer !== null) window.clearTimeout(retryTimer);
    };
  }, [authLoading, authModalView, currentPath, isAuthenticated, loginPromptOpen, openLoginPrompt]);

  return (
    <GuestTrialContext.Provider
      value={{
        guestUsage,
        guestLoading,
        refreshGuestUsage,
        loginPromptOpen,
        loginPromptReason,
        openLoginPrompt,
        closeLoginPrompt,
        setActiveWorkflow,
      }}
    >
      {children}
    </GuestTrialContext.Provider>
  );
}

export function useGuestTrial() {
  const ctx = useContext(GuestTrialContext);
  if (!ctx) {
    throw new Error("useGuestTrial must be used within GuestTrialProvider");
  }
  return ctx;
}
