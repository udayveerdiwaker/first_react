import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import {
  X,
  Mail,
  Lock,
  User,
  Eye,
  EyeOff,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowLeft,
} from "lucide-react";
import AntigravityLogo from "../AntigravityLogo";
import { useAuth } from "../../context/AuthContext";
import { getBackendUrl } from "../../utils/backendUrl";
import { authFetch } from "../../utils/csrf";
import { useModalA11y } from "../../hooks/useModalA11y";

interface AuthModalPagesProps {
  onSuccess?: () => void;
  requireGate?: boolean;
}

function extractErrorMessage(data: any, fallback: string): string {
  if (typeof data?.error === "string" && data.error.trim()) return data.error;
  if (typeof data?.error?.message === "string" && data.error.message.trim()) return data.error.message;
  if (typeof data?.message === "string" && data.message.trim()) return data.message;
  return fallback;
}

export default function AuthModalPages({ onSuccess, requireGate = false }: AuthModalPagesProps) {
  const {
    authModalView,
    setAuthModalView,
    urlToken,
    clearUrlToken,
    refreshSession,
  } = useAuth();

  const isOpen = authModalView !== null;
  useModalA11y(isOpen && !requireGate, () => setAuthModalView(null));

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // 2FA challenge state during login
  const [needs2fa, setNeeds2fa] = useState(false);
  const [totpCode, setTotpCode] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [useRecovery, setUseRecovery] = useState(false);

  // Token inputs for verify/reset
  const [tokenInput, setTokenInput] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(() => {
    try {
      return typeof window !== "undefined" ? sessionStorage.getItem("zyrochat-pending-verify-email") : null;
    } catch {
      return null;
    }
  });
  const [resendCooldown, setResendCooldown] = useState(0);
  const preserveNoticeRef = useRef(false);
  const autoVerifiedTokenRef = useRef<string | null>(null);

  const backendUrl = getBackendUrl();

  useEffect(() => {
    try {
      const pending = sessionStorage.getItem("zyrochat-pending-verify-email");
      if (pending && authModalView === null && requireGate) {
        setAuthModalView("verify");
      }
    } catch {
      // Ignore storage errors
    }
  }, [requireGate, authModalView, setAuthModalView]);

  useEffect(() => {
    if (preserveNoticeRef.current) {
      preserveNoticeRef.current = false;
    } else {
      setErrorMsg(null);
      setSuccessMsg(null);
    }
    setNeeds2fa(false);
    setTotpCode("");
    setRecoveryCode("");
    if (urlToken && (authModalView === "verify" || authModalView === "reset")) {
      setTokenInput(urlToken);
    }
  }, [authModalView, urlToken]);

  // Automatically verify ?verify_token=TOKEN once (immune to React StrictMode double-mount)
  useEffect(() => {
    if (authModalView !== "verify" || !urlToken) return;
    if (autoVerifiedTokenRef.current === urlToken) return;
    autoVerifiedTokenRef.current = urlToken;

    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg("Verifying your email link...");

    authFetch(`${backendUrl}/api/auth/verify-email`, {
      method: "POST",
      body: JSON.stringify({ token: urlToken }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        clearUrlToken();
        if (!res.ok) {
          setSuccessMsg(null);
          setErrorMsg(extractErrorMessage(data, "Verification link is invalid or expired."));
          return;
        }
        try {
          sessionStorage.removeItem("zyrochat-pending-verify-email");
        } catch {}
        preserveNoticeRef.current = true;
        setSuccessMsg(data?.message || "Email verified successfully! You can now sign in.");
        setAuthModalView("login");
      })
      .catch(() => {
        setSuccessMsg(null);
        setErrorMsg("Unable to reach the verification server. Please check your connection and try again.");
      })
      .finally(() => {
        setSubmitting(false);
      });
  }, [authModalView, urlToken, backendUrl, clearUrlToken, setAuthModalView]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setInterval(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearInterval(t);
  }, [resendCooldown]);

  if (!isOpen || typeof document === "undefined") return null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setUnverifiedEmail(null);
    setSubmitting(true);

    try {
      const payload: any = { email, password, rememberMe };
      if (needs2fa) {
        if (useRecovery) payload.recoveryCode = recoveryCode;
        else payload.totpCode = totpCode;
      }

      const res = await authFetch(`${backendUrl}/api/auth/login`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (!res.ok) {
        if (data?.code === "EMAIL_NOT_VERIFIED") {
          setUnverifiedEmail(email);
        }
        setErrorMsg(extractErrorMessage(data, "Unable to sign in."));
        return;
      }

      if (data?.requiresTwoFactor) {
        setNeeds2fa(true);
        setSuccessMsg("Enter the 6-digit code from your authenticator app.");
        return;
      }

      await refreshSession();
      setAuthModalView(null);
      onSuccess?.();
    } catch {
      setErrorMsg("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (password !== confirmPassword) {
      setErrorMsg("Passwords do not match.");
      return;
    }
    if (!acceptTerms) {
      setErrorMsg("You must accept the Terms and Conditions.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await authFetch(`${backendUrl}/api/auth/register`, {
        method: "POST",
        body: JSON.stringify({
          name,
          email,
          password,
          confirmPassword,
          acceptTerms,
          termsVersion: "2026-12-01",
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setErrorMsg(extractErrorMessage(data, "Registration failed."));
        return;
      }

      if (data?.requiresEmailVerification) {
        setUnverifiedEmail(email);
        try {
          sessionStorage.setItem("zyrochat-pending-verify-email", email);
        } catch {}
        preserveNoticeRef.current = true;
        if (data?.emailDelivered === false && data?.emailWarning) {
          setErrorMsg(data.emailWarning);
        } else {
          setSuccessMsg(data?.message || "Account created! Enter the 6-digit code sent to your email.");
        }
        setAuthModalView("verify");
      } else {
        preserveNoticeRef.current = true;
        setSuccessMsg(data?.message || "Account created!");
        setAuthModalView("login");
      }
    } catch {
      setErrorMsg("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    const targetEmail = unverifiedEmail || email;
    if (!targetEmail || resendCooldown > 0 || resending) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setResending(true);
    try {
      const res = await authFetch(`${backendUrl}/api/auth/resend-verification`, {
        method: "POST",
        body: JSON.stringify({ email: targetEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data?.retryAfterSeconds) {
          setResendCooldown(Number(data.retryAfterSeconds));
        }
        setErrorMsg(extractErrorMessage(data, "Unable to resend verification email."));
        return;
      }
      setResendCooldown(60);
      setSuccessMsg(data?.message || "Verification code sent.");
    } catch {
      setErrorMsg("Network error.");
    } finally {
      setResending(false);
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const cleaned = tokenInput.trim();
      const isSixDigitOtp = /^\d{6}$/.test(cleaned);
      const payload = isSixDigitOtp
        ? { email: unverifiedEmail || email, otp: cleaned }
        : { token: cleaned };
      const res = await authFetch(`${backendUrl}/api/auth/verify-email`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(extractErrorMessage(data, "Verification failed."));
        return;
      }
      clearUrlToken();
      try {
        sessionStorage.removeItem("zyrochat-pending-verify-email");
      } catch {}
      preserveNoticeRef.current = true;
      setSuccessMsg(data?.message || "Email verified! You can now sign in.");
      setAuthModalView("login");
    } catch {
      setErrorMsg("Network error.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const res = await authFetch(`${backendUrl}/api/auth/forgot-password`, {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(extractErrorMessage(data, "Unable to process request."));
        return;
      }
      setSuccessMsg(data?.message || "If an eligible account exists, a reset link was sent.");
    } catch {
      setErrorMsg("Network error.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (password !== confirmPassword) {
      setErrorMsg("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await authFetch(`${backendUrl}/api/auth/reset-password`, {
        method: "POST",
        body: JSON.stringify({
          token: tokenInput,
          newPassword: password,
          confirmPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(extractErrorMessage(data, "Password reset failed."));
        return;
      }
      clearUrlToken();
      setPassword("");
      setConfirmPassword("");
      preserveNoticeRef.current = true;
      setSuccessMsg(data?.message || "Password reset successful. Please sign in.");
      setAuthModalView("login");
    } catch {
      setErrorMsg("Network error.");
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-modal-backdrop flex items-center justify-center bg-slate-950/75 p-3 sm:p-4 backdrop-blur-md"
      onClick={() => {
        if (!requireGate) setAuthModalView(null);
      }}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="ZyroChat Authentication"
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        onClick={(e) => e.stopPropagation()}
        className="relative z-modal w-full max-w-[min(430px,calc(100vw-24px))] max-h-[92dvh] overflow-y-auto rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-2xl dark:border-slate-800 dark:bg-[#11141d]"
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <AntigravityLogo size={30} />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {authModalView === "register"
                  ? "Create ZyroChat Account"
                  : authModalView === "forgot"
                  ? "Forgot Password"
                  : authModalView === "reset"
                  ? "Set New Password"
                  : authModalView === "verify"
                  ? "Verify Email"
                  : needs2fa
                  ? "Two-Factor Verification"
                  : "Sign in to ZyroChat"}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                MySQL-backed secure AI workspace
              </p>
            </div>
          </div>
          {!requireGate && (
            <button
              type="button"
              onClick={() => setAuthModalView(null)}
              aria-label="Close authentication modal"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
            >
              <X size={18} />
            </button>
          )}
        </div>

        {/* Feedback Banners */}
        {errorMsg && (
          <div className="mb-3 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-600 dark:text-red-300">
            <AlertCircle size={14} className="shrink-0 mt-0.5" />
            <div className="flex-1">
              <span>{errorMsg}</span>
              {unverifiedEmail && (
                <button
                  type="button"
                  onClick={handleResendVerification}
                  disabled={resendCooldown > 0}
                  className="mt-1 block text-[11px] font-semibold underline hover:no-underline cursor-pointer disabled:opacity-50"
                >
                  {resendCooldown > 0
                    ? `Resend verification in ${resendCooldown}s`
                    : "Resend verification email"}
                </button>
              )}
            </div>
          </div>
        )}

        {successMsg && (
          <div className="mb-3 flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 size={14} className="shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* LOGIN VIEW */}
        {authModalView === "login" && (
          <form onSubmit={handleLogin} className="space-y-3">
            {!needs2fa ? (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0c0f17] dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <Lock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-9 py-2 text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0c0f17] dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="rounded border-slate-300 text-cyan-600 focus:ring-cyan-500"
                    />
                    <span>Remember me (30d)</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setAuthModalView("forgot")}
                    className="text-cyan-600 dark:text-cyan-400 hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
              </>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs text-cyan-600 dark:text-cyan-400">
                  <ShieldCheck size={16} />
                  <span>2FA Protection Active</span>
                </div>
                {!useRecovery ? (
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="6-digit authenticator code"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-center font-mono text-sm tracking-widest text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0c0f17] dark:text-white"
                  />
                ) : (
                  <input
                    type="text"
                    required
                    value={recoveryCode}
                    onChange={(e) => setRecoveryCode(e.target.value)}
                    placeholder="Recovery code (e.g. A1B2-C3D4)"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-center font-mono text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0c0f17] dark:text-white"
                  />
                )}
                <button
                  type="button"
                  onClick={() => setUseRecovery((r) => !r)}
                  className="text-[11px] text-cyan-600 dark:text-cyan-400 hover:underline cursor-pointer"
                >
                  {useRecovery ? "Use authenticator code instead" : "Use a recovery code"}
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-cyan-600 py-2.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50 transition cursor-pointer"
            >
              {submitting && <Loader2 size={14} className="animate-spin" />}
              <span>{needs2fa ? "Verify & Sign In" : "Sign In"}</span>
            </button>

            <p className="text-center text-xs text-slate-500 dark:text-slate-400 pt-1">
              Don&apos;t have an account?{" "}
              <button
                type="button"
                onClick={() => setAuthModalView("register")}
                className="font-semibold text-cyan-600 dark:text-cyan-400 hover:underline cursor-pointer"
              >
                Create account
              </button>
            </p>
          </form>
        )}

        {/* REGISTER VIEW */}
        {authModalView === "register" && (
          <form onSubmit={handleRegister} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Full Name
              </label>
              <div className="relative">
                <User size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Jane Doe"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0c0f17] dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Email Address
              </label>
              <div className="relative">
                <Mail size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0c0f17] dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Password
              </label>
              <div className="relative">
                <Lock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 8 chars, upper, lower, number, symbol"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-9 py-2 text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0c0f17] dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Confirm Password
              </label>
              <input
                type={showPassword ? "text" : "password"}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm your password"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0c0f17] dark:text-white"
              />
            </div>

            <label className="flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={acceptTerms}
                onChange={(e) => setAcceptTerms(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-cyan-600 focus:ring-cyan-500"
              />
              <span>
                I accept the{" "}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    window.history.pushState({}, "", "/terms");
                    window.dispatchEvent(new Event("zyrochat:navigate"));
                    setAuthModalView(null);
                  }}
                  className="text-cyan-400 underline hover:text-cyan-300 cursor-pointer"
                >
                  Terms and Conditions
                </button>{" "}
                and Privacy Policy
              </span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-cyan-600 py-2.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50 transition cursor-pointer"
            >
              {submitting && <Loader2 size={14} className="animate-spin" />}
              <span>Create Account</span>
            </button>

            <p className="text-center text-xs text-slate-500 dark:text-slate-400 pt-1">
              Already registered?{" "}
              <button
                type="button"
                onClick={() => setAuthModalView("login")}
                className="font-semibold text-cyan-600 dark:text-cyan-400 hover:underline cursor-pointer"
              >
                Sign in
              </button>
            </p>
          </form>
        )}

        {/* VERIFY EMAIL VIEW */}
        {authModalView === "verify" && (
          <form onSubmit={handleVerifyEmail} className="space-y-3">
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Enter the 6-digit verification code (or verification token) sent to your email address.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Email Address
              </label>
              <input
                type="email"
                required={/^\d{6}$/.test(tokenInput.trim())}
                value={unverifiedEmail || email}
                onChange={(e) => {
                  setUnverifiedEmail(e.target.value);
                  setEmail(e.target.value);
                }}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0c0f17] dark:text-white"
              />
            </div>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              onPaste={(e) => {
                const pasted = e.clipboardData.getData("text").trim();
                if (/^\d{6}$/.test(pasted)) {
                  e.preventDefault();
                  setTokenInput(pasted);
                }
              }}
              placeholder="6-digit code (e.g. 482910) or token"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs tracking-wider text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0c0f17] dark:text-white"
            />
            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-cyan-600 py-2.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50 transition cursor-pointer"
            >
              {submitting && <Loader2 size={14} className="animate-spin" />}
              <span>Verify Email</span>
            </button>
            <div className="flex items-center justify-between text-xs pt-1">
              <button
                type="button"
                onClick={() => {
                  try {
                    sessionStorage.removeItem("zyrochat-pending-verify-email");
                  } catch {}
                  setAuthModalView("login");
                }}
                className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
              >
                <ArrowLeft size={12} /> Back to Sign in
              </button>
              <button
                type="button"
                onClick={handleResendVerification}
                disabled={resendCooldown > 0 || resending}
                className="inline-flex items-center gap-1 text-cyan-600 dark:text-cyan-400 hover:underline disabled:opacity-50 cursor-pointer"
              >
                {resending && <Loader2 size={12} className="animate-spin" />}
                {resending
                  ? "Sending..."
                  : resendCooldown > 0
                  ? `Resend in ${resendCooldown}s`
                  : "Resend code"}
              </button>
            </div>
          </form>
        )}

        {/* FORGOT PASSWORD VIEW */}
        {authModalView === "forgot" && (
          <form onSubmit={handleForgotPassword} className="space-y-3">
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Enter your registered email address and we will send a single-use password reset link.
            </p>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0c0f17] dark:text-white"
            />
            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-cyan-600 py-2.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50 transition cursor-pointer"
            >
              {submitting && <Loader2 size={14} className="animate-spin" />}
              <span>Send Reset Link</span>
            </button>
            <button
              type="button"
              onClick={() => setAuthModalView("login")}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
            >
              <ArrowLeft size={12} /> Back to Sign in
            </button>
          </form>
        )}

        {/* RESET PASSWORD VIEW */}
        {authModalView === "reset" && (
          <form onSubmit={handleResetPassword} className="space-y-3">
            <input
              type="text"
              required
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="Reset token"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0c0f17] dark:text-white"
            />
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="New strong password"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0c0f17] dark:text-white"
            />
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm new password"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0c0f17] dark:text-white"
            />
            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-cyan-600 py-2.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50 transition cursor-pointer"
            >
              {submitting && <Loader2 size={14} className="animate-spin" />}
              <span>Reset Password</span>
            </button>
          </form>
        )}
      </motion.div>
    </div>,
    document.body
  );
}
