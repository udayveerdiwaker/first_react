import { useState, useEffect, type FormEvent } from "react";
import { ShieldCheck, Eye, EyeOff, Loader2, AlertCircle, CheckCircle2, ArrowLeft } from "lucide-react";
import { getBackendUrl } from "../../utils/backendUrl";
import { authFetch } from "../../utils/csrf";

interface AdminInviteAcceptPageProps {
  onNavigate: (path: string) => void;
}

export default function AdminInviteAcceptPage({ onNavigate }: AdminInviteAcceptPageProps) {
  const backendUrl = getBackendUrl();
  const [token] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    return new URLSearchParams(window.location.search).get("invite_token") || "";
  });

  const [validating, setValidating] = useState(true);
  const [inviteInfo, setInviteInfo] = useState<{
    email: string;
    name: string;
    roleName: string;
    expiresAt: number;
  } | null>(null);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setError("Missing invitation token. Please open the full link from your invitation email.");
      setValidating(false);
      return;
    }
    let active = true;
    fetch(`${backendUrl}/api/auth/admin-invite/validate?token=${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!active) return;
        if (!res.ok || !data?.invitation) {
          setError(data?.error || "This invitation link is invalid or expired.");
          return;
        }
        setInviteInfo(data.invitation);
        setName(data.invitation.name || "");
      })
      .catch(() => {
        if (active) setError("Unable to validate invitation. Please check your connection.");
      })
      .finally(() => {
        if (active) setValidating(false);
      });
    return () => {
      active = false;
    };
  }, [token, backendUrl]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await authFetch(`${backendUrl}/api/auth/admin-invite/accept`, {
        method: "POST",
        body: JSON.stringify({
          token,
          name: name.trim(),
          password,
          confirmPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "Failed to complete administrator registration.");
        return;
      }
      setSuccess(data?.message || "Administrator account activated! Redirecting to Admin Login...");
      setTimeout(() => onNavigate("/admin"), 1500);
    } catch {
      setError("Network error while activating account.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen min-h-[100dvh] w-full items-center justify-center bg-[#090d16] text-slate-100 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#111624] p-6 sm:p-8 shadow-2xl space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
              <ShieldCheck size={20} />
            </div>
            <div>
              <h1 className="text-base font-semibold text-white">Accept Admin Invitation</h1>
              <p className="text-[11px] text-slate-400">Complete your ZyroChat Admin registration</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("/admin")}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            <ArrowLeft size={12} />
            Admin Login
          </button>
        </div>

        {validating && (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-400">
            <Loader2 size={16} className="animate-spin text-amber-400" />
            Validating invitation token...
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
            <AlertCircle size={15} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300">
            <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        {!validating && inviteInfo && !success && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs space-y-1">
              <div>
                <span className="text-slate-500">Invited Email:</span>{" "}
                <span className="font-mono text-white">{inviteInfo.email}</span>
              </div>
              <div>
                <span className="text-slate-500">Assigned Role:</span>{" "}
                <span className="font-mono text-amber-300">{inviteInfo.roleName}</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Full Name</label>
              <input
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Password</label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 8 chars, upper, lower, digit, symbol"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 py-2.5 pr-10 text-sm text-white focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Confirm Password</label>
              <input
                type={showPassword ? "text" : "password"}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-500 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
              {submitting ? "Activating..." : "Complete Registration"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
