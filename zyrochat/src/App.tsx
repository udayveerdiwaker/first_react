import Sidebar from "./components/Sidebar";
import ChatBox from "./components/ChatBox";
import AntigravityLogo from "./components/AntigravityLogo";
import AppErrorBoundary from "./components/AppErrorBoundary";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { GuestTrialProvider, useGuestTrial } from "./context/GuestTrialContext";
import { NotificationProvider, useNotification } from "./context/NotificationContext";
import { getBackendUrl } from "./utils/backendUrl";
import { authFetch } from "./utils/csrf";
import ProtectedRoute from "./components/auth/ProtectedRoute";
import AuthModalPages from "./components/auth/AuthModalPages";
import AdminPortalPage from "./components/auth/AdminPortalPage";
import AdminInviteAcceptPage from "./components/auth/AdminInviteAcceptPage";
import CookieConsentBanner from "./components/common/CookieConsentBanner";
import VisitorLoginPopup from "./components/auth/VisitorLoginPopup";
import TermsPage from "./components/legal/TermsPage";
import { useState, useEffect, useRef, useCallback } from "react";
import {
  getChats,
  saveChats,
  fetchConversationsFromServer,
  setActiveChatStorageScope,
  clearLegacySharedChatsKey,
  clearUserScopedStorage,
  clearGuestScopedStorage,
} from "./store/chatStore";
import {
  fetchProjectsFromServer,
  fetchMemoriesFromServer,
  fetchPromptsFromServer,
  fetchUserPreferencesFromServer,
} from "./store/workspaceStore";
import { motion, AnimatePresence } from "framer-motion";

/**
 * Inner workspace component.
 *
 * Manages:
 * 1. Global chat state (active messages, conversation history, selected chat index)
 * 2. App initialization and migration
 * 3. Responsive sidebar drawer state
 * 4. Interaction locking during AI response streaming
 */
function AppContent() {
  const [chat, setChat] = useState<any[]>([]);
  const [chats, setChats] = useState<any[]>([]);
  const [chatIndex, setChatIndex] = useState<number | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [chatsLoading, setChatsLoading] = useState(true);
  const [interactionLocked, setInteractionLocked] = useState(false);
  const { isAuthenticated, authLoading, user } = useAuth();
  const { guestUsage, guestLoading } = useGuestTrial();
  const { confirm, notify } = useNotification();
  const wasAuthenticatedRef = useRef(false);
  const lastUserIdRef = useRef<string | null>(null);
  const lastGuestIdRef = useRef<string | null>(null);
  const hydrationSeqRef = useRef(0);

  // Deterministic, race-free startup & identity-scoped chat hydration
  useEffect(() => {
    document.title = "ZyroChat - Professional AI Workspace";
    clearLegacySharedChatsKey();

    if (authLoading) return;
    setLoading(false);

    const seq = ++hydrationSeqRef.current;

    // 1. Authenticated user hydration
    if (isAuthenticated && user?.id) {
      const activeGuestId = lastGuestIdRef.current || guestUsage?.guestId || null;
      const guestChatsSnapshot = activeGuestId
        ? getChats({ type: "guest", guestId: activeGuestId }).filter(
            (c: any) => Array.isArray(c?.messages) && c.messages.some((m: any) => m?.text)
          )
        : [];

      wasAuthenticatedRef.current = true;
      lastUserIdRef.current = user.id;
      setActiveChatStorageScope({ type: "user", userId: user.id });
      setChatsLoading(true);
      setChats([]);
      setChat([]);
      setChatIndex(null);

      let active = true;
      (async () => {
        try {
          const results = await Promise.allSettled([
            fetchConversationsFromServer(),
            fetchProjectsFromServer(),
            fetchMemoriesFromServer(),
            fetchPromptsFromServer(),
            fetchUserPreferencesFromServer(),
          ]);
          if (!active || seq !== hydrationSeqRef.current) return;

          const chatsResult = results[0].status === "fulfilled" ? results[0].value : [];
          const prefsResult = results[4].status === "fulfilled" ? results[4].value : null;

          const safeChats = (Array.isArray(chatsResult) ? chatsResult : []).map((c: any) => ({
            ...c,
            title: c?.title || "New Chat",
            messages: Array.isArray(c?.messages) ? c.messages : [],
          }));
          setChats(safeChats);
          saveChats(safeChats, { type: "user", userId: user.id });
          if (safeChats.length > 0) {
            setChatIndex(0);
            setChat(safeChats[0].messages);
          } else {
            setChatIndex(null);
            setChat([]);
          }
          if (prefsResult?.theme) {
            localStorage.setItem("zyrochat-theme", prefsResult.theme);
            localStorage.setItem("app-theme", prefsResult.theme);
          }
          if (prefsResult?.extra && typeof prefsResult.extra === "object") {
            const ex = prefsResult.extra;
            if (ex.language) localStorage.setItem("zyrochat-pref-language", String(ex.language));
            if (ex.responseStyle) localStorage.setItem("zyrochat-pref-style", String(ex.responseStyle));
            if (ex.responseLength) localStorage.setItem("zyrochat-pref-length", String(ex.responseLength));
            if (ex.expertise) localStorage.setItem("zyrochat-pref-expertise", String(ex.expertise));
            if (ex.tone) localStorage.setItem("zyrochat-pref-tone", String(ex.tone));
            if (ex.codingStyle) localStorage.setItem("zyrochat-pref-coding-style", String(ex.codingStyle));
            if (ex.codingLanguage) localStorage.setItem("zyrochat-pref-coding-lang", String(ex.codingLanguage));
            if (typeof ex.stepByStep === "boolean") {
              localStorage.setItem("zyrochat-pref-step-by-step", String(ex.stepByStep));
            }
            if (ex.learningStyle) localStorage.setItem("zyrochat-pref-learning-style", String(ex.learningStyle));
            if (typeof ex.personalInstructions === "string") {
              localStorage.setItem("zyrochat-pref-instructions", ex.personalInstructions);
            }
          }

          if (guestChatsSnapshot.length > 0 && activeGuestId) {
            const shouldTransfer = await confirm({
              title: "Save Guest Conversations?",
              message: `You have ${guestChatsSnapshot.length} conversation(s) from your guest session. Would you like to add them to your account? Existing account conversations will not be overwritten.`,
              confirmLabel: "Save Conversations",
              cancelLabel: "Discard",
            });
            if (!active || seq !== hydrationSeqRef.current) return;
            if (shouldTransfer) {
              const res = await authFetch(`${getBackendUrl()}/api/guest/transfer-chats`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ conversations: guestChatsSnapshot }),
              });
              if (res.ok) {
                const refreshed = await fetchConversationsFromServer();
                if (active && seq === hydrationSeqRef.current && Array.isArray(refreshed)) {
                  setChats(refreshed);
                  saveChats(refreshed, { type: "user", userId: user.id });
                  if (refreshed.length > 0) {
                    setChatIndex(0);
                    setChat(refreshed[0].messages || []);
                  }
                }
                notify({ type: "success", message: "Guest conversations saved to your account." });
              }
            }
            clearGuestScopedStorage(activeGuestId);
          }
        } catch {
          // Non-fatal hydration warning
        } finally {
          if (active && seq === hydrationSeqRef.current) {
            setChatsLoading(false);
          }
        }
      })();
      return () => {
        active = false;
      };
    }

    // 2. Logged out / session expired cleanup: wipe authenticated state & caches immediately
    if (wasAuthenticatedRef.current) {
      wasAuthenticatedRef.current = false;
      clearUserScopedStorage(lastUserIdRef.current);
      lastUserIdRef.current = null;
      setActiveChatStorageScope(null);
      setChats([]);
      setChat([]);
      setChatIndex(null);
    }

    // 3. Guest session hydration (wait until guest session identity is confirmed)
    if (guestLoading) {
      setChatsLoading(true);
      return;
    }

    if (guestUsage?.guestId) {
      lastGuestIdRef.current = guestUsage.guestId;
      if (guestUsage.trialExpired) {
        clearGuestScopedStorage(guestUsage.guestId);
        setActiveChatStorageScope({ type: "guest", guestId: guestUsage.guestId });
        setChats([]);
        setChat([]);
        setChatIndex(null);
        setChatsLoading(false);
        return;
      }

      const scope = { type: "guest" as const, guestId: guestUsage.guestId };
      setActiveChatStorageScope(scope);
      const guestChats = getChats(scope);
      if (guestChats.length > 0) {
        const latestIndex = guestChats.reduce(
          (bestIndex: number, current: any, index: number) =>
            (current.updatedAt || 0) > (guestChats[bestIndex]?.updatedAt || 0)
              ? index
              : bestIndex,
          0
        );
        setChats(guestChats);
        setChat([...(guestChats[latestIndex]?.messages || [])]);
        setChatIndex(latestIndex);
      } else {
        setChats([]);
        setChat([]);
        setChatIndex(null);
      }
      setChatsLoading(false);
      return;
    }

    setActiveChatStorageScope(null);
    setChats([]);
    setChat([]);
    setChatIndex(null);
    setChatsLoading(false);
  }, [authLoading, confirm, guestLoading, guestUsage?.guestId, guestUsage?.trialExpired, isAuthenticated, notify, user?.id]);

  return (
    <AnimatePresence mode="wait">
      {loading ? (
        <motion.div
          key="loader"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
          className="relative flex h-screen items-center justify-center overflow-hidden bg-[#090a0f] text-white select-none"
        >
          <div className="absolute top-1/3 left-1/2 -translate-x-1/2 w-64 h-64 rounded-full bg-cyan-500/10 blur-3xl pointer-events-none" />
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            transition={{ type: "spring", stiffness: 350, damping: 28 }}
            className="flex flex-col items-center rounded-3xl border border-white/10 bg-[#11141d]/90 px-10 py-8 text-center shadow-2xl backdrop-blur-xl"
          >
            <div className="mb-4">
              <AntigravityLogo size={52} glow />
            </div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-cyan-400">
              ZyroChat
            </p>
            <h1 className="mt-2 text-base font-medium text-slate-300">
              Preparing your AI workspace
            </h1>
          </motion.div>
        </motion.div>
      ) : (
        <motion.div
          key="main-app"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.25 }}
          className="relative flex h-screen h-[100dvh] w-full max-w-full overflow-hidden bg-[#f8fafc] text-slate-900 dark:bg-[#090a0f] dark:text-slate-100 sm:flex-row"
        >
          {/* Subtle background surface grid */}
          <div className="pointer-events-none absolute inset-0 opacity-15 [background-image:linear-gradient(rgba(148,163,184,0.06)_1px,transparent_1px),linear-gradient(90deg,rgba(148,163,184,0.06)_1px,transparent_1px)] [background-size:48px_48px] dark:opacity-20 z-base" />

          {/* Sidebar - responsive drawer on mobile (<sm), static column on desktop (sm:) */}
          <Sidebar
            chats={chats}
            chatsLoading={chatsLoading}
            setChat={setChat}
            setChats={setChats}
            setChatIndex={setChatIndex}
            chatIndex={chatIndex}
            sidebarOpen={sidebarOpen}
            setSidebarOpen={setSidebarOpen}
            interactionLocked={interactionLocked}
          />

          {/* Main chat window */}
          <div className="relative flex-1 min-w-0 h-full overflow-hidden">
            <ChatBox
              chat={chat}
              setChat={setChat}
              chats={chats}
              setChats={setChats}
              chatIndex={chatIndex}
              setChatIndex={setChatIndex}
              setSidebarOpen={setSidebarOpen}
              setInteractionLocked={setInteractionLocked}
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function getNormalizedPathname(): string {
  if (typeof window === "undefined") return "/";
  return window.location.pathname.replace(/\/+$/, "") || "/";
}

/**
 * Root application component wrapped in AuthProvider and ProtectedRoute.
 */
export default function App() {
  const [pathname, setPathname] = useState<string>(() => getNormalizedPathname());

  useEffect(() => {
    const syncPath = () => setPathname(getNormalizedPathname());
    window.addEventListener("popstate", syncPath);
    window.addEventListener("zyrochat:navigate", syncPath);
    return () => {
      window.removeEventListener("popstate", syncPath);
      window.removeEventListener("zyrochat:navigate", syncPath);
    };
  }, []);

  const navigate = useCallback((to: string) => {
    if (typeof window === "undefined") return;
    const normalized = to.replace(/\/+$/, "") || "/";
    if (getNormalizedPathname() !== normalized) {
      window.history.pushState({}, "", to);
    }
    setPathname(normalized);
  }, []);

  const isTermsRoute = pathname === "/terms";
  const isInviteRoute = pathname === "/admin/accept-invite";
  const isAdminRoute =
    !isInviteRoute &&
    !isTermsRoute &&
    (pathname === "/admin" ||
      pathname === "/admin/dashboard" ||
      pathname.startsWith("/admin/"));

  return (
    <AppErrorBoundary>
      <NotificationProvider>
        <AuthProvider>
          <GuestTrialProvider currentPath={pathname}>
            {isTermsRoute ? (
              <TermsPage onBack={() => navigate("/")} />
            ) : isInviteRoute ? (
              <AdminInviteAcceptPage onNavigate={navigate} />
            ) : isAdminRoute ? (
              <AdminPortalPage onNavigate={navigate} />
            ) : (
              <>
                <ProtectedRoute>
                  <AppContent />
                </ProtectedRoute>
                <AuthModalPages />
                <VisitorLoginPopup />
              </>
            )}
            {!isAdminRoute && !isInviteRoute && (
              <CookieConsentBanner onOpenTerms={() => navigate("/terms")} />
            )}
          </GuestTrialProvider>
        </AuthProvider>
      </NotificationProvider>
    </AppErrorBoundary>
  );
}
