import { useEffect } from "react";
import { X, LogIn, UserPlus, Sparkles } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { useAuth } from "../../context/AuthContext";
import { useGuestTrial } from "../../context/GuestTrialContext";
import AntigravityLogo from "../AntigravityLogo";

export default function VisitorLoginPopup() {
  const { isAuthenticated, authModalView, setAuthModalView } = useAuth();
  const { loginPromptOpen, loginPromptReason, closeLoginPrompt } = useGuestTrial();

  const shouldRender =
    loginPromptOpen && !isAuthenticated && authModalView === null;

  useEffect(() => {
    if (!shouldRender) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeLoginPrompt(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [shouldRender, closeLoginPrompt]);

  const isLimitReached = loginPromptReason === "limit";
  const isExpired = loginPromptReason === "expired";

  return (
    <AnimatePresence>
      {shouldRender && (
        <motion.div
          key="visitor-login-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={() => closeLoginPrompt(true)}
          className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
        >
          <motion.div
            key="visitor-login-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="visitor-login-heading"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ type: "spring", stiffness: 360, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md rounded-2xl border border-slate-700/80 bg-[#0f1420] p-6 text-slate-200 shadow-2xl"
          >
            <button
              type="button"
              aria-label="Close login modal"
              onClick={() => closeLoginPrompt(true)}
              className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
            >
              <X size={17} />
            </button>

            <div className="flex flex-col items-center text-center pt-1">
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-cyan-500/25 bg-cyan-500/10 shadow-lg shadow-cyan-500/10">
                <AntigravityLogo size={34} glow />
              </div>

              {isLimitReached && (
                <span className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-0.5 text-[11px] font-semibold text-amber-300">
                  <Sparkles size={12} />
                  Free Guest Limit Reached
                </span>
              )}
              {isExpired && (
                <span className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-3 py-0.5 text-[11px] font-semibold text-rose-300">
                  <Sparkles size={12} />
                  Session Expired
                </span>
              )}

              <h2
                id="visitor-login-heading"
                className="text-xl font-bold tracking-tight text-white"
              >
                {isExpired ? "Your Session Has Expired" : "Unlock Your Full AI Experience"}
              </h2>

              <p className="mt-2.5 text-sm leading-relaxed text-slate-400">
                {isLimitReached
                  ? "You've reached your free guest limit. Create a free ZyroChat account to continue using AI Chat and Image Generation."
                  : isExpired
                  ? "You have been logged out because your session expired or was invalidated. Sign in again to access your saved conversations."
                  : "Create a free account to save your conversations, generate more images and access your personal AI workspace."}
              </p>
            </div>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => {
                  closeLoginPrompt(true);
                  setAuthModalView("register");
                }}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-cyan-500/20 hover:from-cyan-400 hover:to-blue-500 transition-all cursor-pointer"
              >
                <UserPlus size={16} />
                Create Free Account
              </button>

              <button
                type="button"
                onClick={() => {
                  closeLoginPrompt(true);
                  setAuthModalView("login");
                }}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900/80 px-4 py-2.5 text-sm font-semibold text-slate-100 hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <LogIn size={16} />
                Login
              </button>

              <button
                type="button"
                onClick={() => closeLoginPrompt(true)}
                className="mt-1 inline-flex w-full items-center justify-center rounded-xl px-4 py-2 text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
              >
                Maybe Later
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
