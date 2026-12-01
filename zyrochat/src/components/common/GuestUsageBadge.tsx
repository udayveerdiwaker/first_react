import { MessageSquare, Image as ImageIcon, Sparkles } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useGuestTrial } from "../../context/GuestTrialContext";

export default function GuestUsageBadge() {
  const { isAuthenticated, setAuthModalView } = useAuth();
  const { guestUsage } = useGuestTrial();

  if (isAuthenticated || !guestUsage) return null;

  const chatPct = Math.min(100, Math.round((guestUsage.chatUsed / Math.max(1, guestUsage.chatLimit)) * 100));
  const imgPct = Math.min(100, Math.round((guestUsage.imageUsed / Math.max(1, guestUsage.imageLimit)) * 100));

  return (
    <button
      type="button"
      onClick={() => setAuthModalView("register")}
      title="Free Guest Usage — Create a free account to unlock unlimited workspace access"
      className="hidden md:flex items-center gap-3 rounded-xl border border-slate-200/80 dark:border-slate-700/70 bg-slate-100/80 dark:bg-[#141824]/90 px-2.5 py-1.5 text-[11px] text-slate-700 dark:text-slate-300 hover:border-cyan-500/40 transition-colors cursor-pointer"
    >
      <span className="inline-flex items-center gap-1 font-semibold text-cyan-600 dark:text-cyan-400">
        <Sparkles size={12} />
        Free Guest Usage
      </span>

      <span className="flex items-center gap-1.5">
        <MessageSquare size={11} className="text-slate-400" />
        <span>
          Chat: <strong>{guestUsage.chatUsed}</strong>/{guestUsage.chatLimit}
        </span>
        <span className="h-1.5 w-8 overflow-hidden rounded-full bg-slate-300 dark:bg-slate-700">
          <span
            className={`block h-full rounded-full ${
              guestUsage.chatLimitReached ? "bg-amber-500" : "bg-cyan-500"
            }`}
            style={{ width: `${chatPct}%` }}
          />
        </span>
      </span>

      <span className="flex items-center gap-1.5">
        <ImageIcon size={11} className="text-slate-400" />
        <span>
          Images: <strong>{guestUsage.imageUsed}</strong>/{guestUsage.imageLimit}
        </span>
        <span className="h-1.5 w-8 overflow-hidden rounded-full bg-slate-300 dark:bg-slate-700">
          <span
            className={`block h-full rounded-full ${
              guestUsage.imageLimitReached ? "bg-amber-500" : "bg-purple-500"
            }`}
            style={{ width: `${imgPct}%` }}
          />
        </span>
      </span>
    </button>
  );
}
