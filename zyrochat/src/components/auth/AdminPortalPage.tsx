import { useState, type FormEvent } from "react";
import { Shield, Eye, EyeOff, Loader2, AlertCircle, ArrowLeft, LogOut, Lock } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { getBackendUrl } from "../../utils/backendUrl";
import { authFetch } from "../../utils/csrf";
import AdminDashboardModal from "../AdminDashboardModal";
import AntigravityLogo from "../AntigravityLogo";

interface AdminPortalPageProps {
  onNavigate: (path: string) => void;
}

export default function AdminPortalPage({ onNavigate }: AdminPortalPageProps) {
  const { user, authLoading, isAuthenticated, isAdmin, refreshSession, logout } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [totpCode, setTotpCode] = useState("");
  const [requires2fa, setRequires2fa] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const backendUrl = getBackendUrl();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Please enter your administrator email and password.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await authFetch(`${backendUrl}/api/auth/login`, {
        method: "POST",
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
          rememberMe,
          adminOnly: true,
          ...(requires2fa && totpCode.trim() ? { totpCode: totpCode.trim() } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error?.message || data?.error || "Administrator sign-in failed.");
        return;
      }
      if (data?.requiresTwoFactor) {
        setRequires2fa(true);
        return;
      }
      await refreshSession();
      const loggedUser = data?.user;
      const hasAdminRole =
        loggedUser &&
        (loggedUser.role === "admin" ||
          loggedUser.role === "super_admin" ||
          (Array.isArray(loggedUser.roles) &&
            (loggedUser.roles.includes("admin") || loggedUser.roles.includes("super_admin"))));
      if (!hasAdminRole) {
        setError("Access denied: This account does not have administrator permissions.");
        return;
      }
      if (window.location.pathname !== "/admin" && window.location.pathname !== "/admin/dashboard") {
        onNavigate("/admin");
      }
    } catch {
      setError("Unable to reach the authentication server. Please verify the backend is running.");
    } finally {
      setSubmitting(false);
    }
  };

  if (authLoading) {
    return (
      <div className="flex min-h-screen min-h-[100dvh] w-full flex-col items-center justify-center bg-[#090d16] text-slate-200 p-4">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-500/30 bg-slate-900 shadow-lg">
          <AntigravityLogo size={28} />
        </div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-amber-400">
          ZyroChat Admin
        </p>
        <p className="mt-2 text-sm text-slate-400">Verifying administrator session...</p>
      </div>
    );
  }

  if (isAuthenticated && isAdmin) {
    return (
      <AdminDashboardModal
        isOpen
        variant="page"
        onClose={() => onNavigate("/")}
      />
    );
  }

  if (isAuthenticated && !isAdmin) {
    return (
      <div className="flex min-h-screen min-h-[100dvh] w-full items-center justify-center bg-[#090d16] text-slate-100 p-4">
        <div className="w-full max-w-md rounded-2xl border border-rose-500/30 bg-[#111624] p-6 sm:p-8 shadow-2xl space-y-5 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-400">
            <Lock size={22} />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-semibold text-white">Administrator Access Required</h1>
            <p className="text-xs text-slate-400">
              Signed in as <span className="font-mono text-slate-200">{user?.email}</span>, which has role{" "}
              <span className="font-mono text-amber-300">{user?.role || "user"}</span>. Only authorized administrators can open the Admin Panel.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => onNavigate("/")}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
            >
              <ArrowLeft size={14} />
              Return to ZyroChat
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-amber-500 cursor-pointer"
            >
              <LogOut size={14} />
              Sign Out & Switch
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen min-h-[100dvh] w-full items-center justify-center bg-[#090d16] text-slate-100 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#111624] p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
              <Shield size={20} />
            </div>
            <div>
              <h1 className="text-base font-semibold text-white">ZyroChat Admin Portal</h1>
              <p className="text-[11px] text-slate-400">Authorized Administrator Sign-In</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("/")}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            <ArrowLeft size={12} />
            Workspace
          </button>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
            <AlertCircle size={15} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300" htmlFor="admin-login-email">
              Administrator Email
            </label>
            <input
              id="admin-login-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@example.com"
              className="w-full rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300" htmlFor="admin-login-password">
              Password
            </label>
            <div className="relative">
              <input
                id="admin-login-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter administrator password"
                className="w-full rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 py-2.5 pr-10 text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {requires2fa && (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300" htmlFor="admin-login-2fa">
                Two-Factor Code
              </label>
              <input
                id="admin-login-2fa"
                type="text"
                inputMode="numeric"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="6-digit authenticator code"
                className="w-full rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
              />
            </div>
          )}

          <label className="flex items-center gap-2 text-xs text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="rounded border-slate-700 bg-slate-900 text-amber-500 focus:ring-amber-500"
            />
            Keep administrator session for 30 days
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-500 disabled:opacity-50 transition cursor-pointer"
          >
            {submitting ? <Loader2 size={16} className="animate-spin" /> : <Shield size={16} />}
            {submitting ? "Signing in..." : "Sign In to Admin Panel"}
          </button>
        </form>
      </div>
    </div>
  );
}
