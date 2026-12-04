import { useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import {
  X,
  User,
  Lock,
  ShieldCheck,
  Monitor,
  LogOut,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Copy,
  Download,
  RefreshCw,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { getBackendUrl } from "../../utils/backendUrl";
import { authFetch } from "../../utils/csrf";
import { useModalA11y } from "../../hooks/useModalA11y";
import { formatMessageTime, formatDateSeparator } from "../../utils/dateTime";

interface SecuritySettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: "profile" | "password" | "sessions" | "2fa";
}

interface SessionItem {
  id: string;
  ipAddress?: string;
  deviceName?: string;
  lastActivityAt?: number;
  createdAt?: number;
  isCurrent?: boolean;
}

export default function SecuritySettingsModal({
  isOpen,
  onClose,
  initialTab = "profile",
}: SecuritySettingsModalProps) {
  const { user, refreshSession, logoutAll } = useAuth();
  useModalA11y(isOpen, onClose);

  const [tab, setTab] = useState<"profile" | "password" | "sessions" | "2fa">(initialTab);

  useEffect(() => {
    if (isOpen && initialTab) {
      setTab(initialTab);
    }
  }, [isOpen, initialTab]);
  const [name, setName] = useState(user?.name || "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [setupPw, setSetupPw] = useState("");
  const [totpSecret, setTotpSecret] = useState<string | null>(null);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [disablePw, setDisablePw] = useState("");
  const [disableCode, setDisableCode] = useState("");
  const [regenPw, setRegenPw] = useState("");
  const [regenCode, setRegenCode] = useState("");
  const [busy2fa, setBusy2fa] = useState(false);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const backendUrl = getBackendUrl();

  useEffect(() => {
    if (user?.name) setName(user.name);
  }, [user?.name]);

  const fetchSessions = useCallback(async () => {
    try {
      const res = await authFetch(`${backendUrl}/api/auth/sessions`);
      if (res.ok) {
        const data = await res.json();
        setSessions(data.sessions || []);
      }
    } catch {
      // Ignore
    }
  }, [backendUrl]);

  useEffect(() => {
    if (isOpen && tab === "sessions") {
      fetchSessions();
    }
    setStatusMsg(null);
    setErrorMsg(null);
  }, [isOpen, tab, fetchSessions]);

  if (!isOpen || !user || typeof document === "undefined") return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    const res = await authFetch(`${backendUrl}/api/auth/profile`, {
      method: "PUT",
      body: JSON.stringify({ name }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErrorMsg(data?.error || "Failed to update profile.");
      return;
    }
    await refreshSession();
    setStatusMsg("Profile updated.");
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    const res = await authFetch(`${backendUrl}/api/auth/change-password`, {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErrorMsg(data?.error || "Password update failed.");
      return;
    }
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setStatusMsg(data?.message || "Password updated.");
  };

  const handleRevokeSession = async (id: string) => {
    const res = await authFetch(`${backendUrl}/api/auth/sessions/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      fetchSessions();
    }
  };

  const handleStart2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy2fa(true);
    try {
      const res = await authFetch(`${backendUrl}/api/auth/2fa/setup`, {
        method: "POST",
        body: JSON.stringify({ currentPassword: setupPw }),
      });
      const data = await res.json();
      if (res.ok) {
        setTotpSecret(data.secret);
        setQrCodeDataUrl(data.qrCodeDataUrl || null);
        setSetupPw("");
      } else {
        setErrorMsg(data?.error || "Failed to initialize 2FA.");
      }
    } finally {
      setBusy2fa(false);
    }
  };

  const handleVerify2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy2fa(true);
    try {
      const res = await authFetch(`${backendUrl}/api/auth/2fa/verify`, {
        method: "POST",
        body: JSON.stringify({ code: totpCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data?.error || "Invalid code.");
        return;
      }
      setRecoveryCodes(data.recoveryCodes || []);
      setTotpSecret(null);
      setQrCodeDataUrl(null);
      setTotpCode("");
      await refreshSession();
      setStatusMsg("Two-factor authentication enabled! Save your 10 recovery codes.");
    } finally {
      setBusy2fa(false);
    }
  };

  const handleRegenerateCodes = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy2fa(true);
    try {
      const res = await authFetch(`${backendUrl}/api/auth/2fa/recovery-codes/regenerate`, {
        method: "POST",
        body: JSON.stringify({ password: regenPw, code: regenCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data?.error || "Failed to regenerate recovery codes.");
        return;
      }
      setRecoveryCodes(data.recoveryCodes || []);
      setRegenPw("");
      setRegenCode("");
      setStatusMsg(data?.message || "Recovery codes regenerated.");
    } finally {
      setBusy2fa(false);
    }
  };

  const handleDownloadCodes = () => {
    const blob = new Blob(
      [`ZyroChat 2FA Single-Use Recovery Codes (${user.email})\n\n${recoveryCodes.join("\n")}\n`],
      { type: "text/plain" }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "zyrochat-recovery-codes.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDisable2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy2fa(true);
    try {
      const cleaned = disableCode.trim();
      const payload = /^\d{6}$/.test(cleaned)
        ? { password: disablePw, code: cleaned }
        : { password: disablePw, recoveryCode: cleaned };
      const res = await authFetch(`${backendUrl}/api/auth/2fa/disable`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data?.error || "Failed to disable 2FA.");
        return;
      }
      setDisablePw("");
      setDisableCode("");
      setRecoveryCodes([]);
      await refreshSession();
      setStatusMsg("Two-factor authentication disabled.");
    } finally {
      setBusy2fa(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-modal-backdrop flex items-center justify-center bg-slate-950/70 p-0 sm:p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Account & Security Settings"
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        onClick={(e) => e.stopPropagation()}
        className="relative z-modal flex flex-col w-full max-w-2xl h-[100dvh] sm:h-auto sm:max-h-[88dvh] rounded-none sm:rounded-2xl border-0 sm:border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11141d] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-sm sm:text-base font-semibold">Account & Security</h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close security settings"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6 gap-1 overflow-x-auto no-scrollbar shrink-0">
          {[
            { id: "profile", label: "Profile", Icon: User },
            { id: "password", label: "Password", Icon: Lock },
            { id: "sessions", label: "Sessions", Icon: Monitor },
            { id: "2fa", label: "2FA", Icon: ShieldCheck },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id as any)}
              className={`flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                tab === id
                  ? "border-cyan-500 text-cyan-600 dark:text-cyan-400"
                  : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              }`}
            >
              <Icon size={13} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {errorMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-500">
              <AlertCircle size={14} />
              <span>{errorMsg}</span>
            </div>
          )}
          {statusMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 size={14} />
              <span>{statusMsg}</span>
            </div>
          )}

          {tab === "profile" && (
            <form onSubmit={handleSaveProfile} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0c0f17] px-3 py-2 text-xs outline-none focus:border-cyan-500"
                />
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1">
                <p>Role: <strong className="capitalize text-slate-800 dark:text-slate-200">{user.role}</strong></p>
                <p>Status: <strong className="capitalize text-emerald-600 dark:text-emerald-400">{user.status}</strong></p>
              </div>
              <button
                type="submit"
                className="rounded-xl bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 cursor-pointer"
              >
                Save Profile
              </button>
            </form>
          )}

          {tab === "password" && (
            <form onSubmit={handleChangePassword} className="space-y-3">
              <input
                type="password"
                required
                placeholder="Current password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0c0f17] px-3 py-2 text-xs outline-none focus:border-cyan-500"
              />
              <input
                type="password"
                required
                minLength={8}
                placeholder="New strong password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0c0f17] px-3 py-2 text-xs outline-none focus:border-cyan-500"
              />
              <input
                type="password"
                required
                placeholder="Confirm new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0c0f17] px-3 py-2 text-xs outline-none focus:border-cyan-500"
              />
              <button
                type="submit"
                className="rounded-xl bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 cursor-pointer"
              >
                Update Password
              </button>
            </form>
          )}

          {tab === "sessions" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Active Sessions ({sessions.length})
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await logoutAll();
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-500 hover:bg-red-500/20 cursor-pointer"
                >
                  <LogOut size={12} />
                  <span>Logout all devices</span>
                </button>
              </div>
              <div className="space-y-2">
                {sessions.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold flex items-center gap-2">
                        <span>{s.deviceName || "Browser Session"}</span>
                        {s.isCurrent && (
                          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-500">
                            Current
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        IP: {s.ipAddress || "Unknown"} · Last active: {formatDateSeparator(s.lastActivityAt)} {formatMessageTime(s.lastActivityAt)}
                      </p>
                    </div>
                    {!s.isCurrent && (
                      <button
                        type="button"
                        onClick={() => handleRevokeSession(s.id)}
                        className="p-1.5 text-slate-400 hover:text-red-500 cursor-pointer"
                        title="Revoke session"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "2fa" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0c0f17] p-3 text-xs">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    Security Status:{" "}
                    <span className={user.twoFactorEnabled ? "text-emerald-500" : "text-amber-500"}>
                      {user.twoFactorEnabled ? "Protected (2FA Enabled)" : "Standard (2FA Disabled)"}
                    </span>
                  </div>
                  {user.twoFactorEnabled && user.twoFactorLastEnabledAt && (
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Last enabled: {new Date(user.twoFactorLastEnabledAt).toLocaleString()}
                    </div>
                  )}
                </div>
              </div>

              {user.twoFactorEnabled ? (
                <div className="space-y-4">
                  <form onSubmit={handleRegenerateCodes} className="space-y-2 rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      Regenerate Recovery Codes
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Invalidates old recovery codes and issues 10 new single-use codes.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="password"
                        required
                        placeholder="Current password"
                        value={regenPw}
                        onChange={(e) => setRegenPw(e.target.value)}
                        className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0c0f17] px-3 py-2 text-xs outline-none focus:border-cyan-500"
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        placeholder="6-digit 2FA code"
                        value={regenCode}
                        onChange={(e) => setRegenCode(e.target.value.replace(/\D/g, ""))}
                        className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0c0f17] px-3 py-2 font-mono text-xs outline-none focus:border-cyan-500"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy2fa}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-400 hover:bg-cyan-500/20 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw size={12} />
                      Regenerate Recovery Codes
                    </button>
                  </form>

                  <form onSubmit={handleDisable2fa} className="space-y-2.5 rounded-xl border border-rose-500/20 p-3">
                    <div className="text-xs font-semibold text-rose-400">Disable Two-Factor Authentication</div>
                    <input
                      type="password"
                      required
                      placeholder="Current password"
                      value={disablePw}
                      onChange={(e) => setDisablePw(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0c0f17] px-3 py-2 text-xs outline-none focus:border-cyan-500"
                    />
                    <input
                      type="text"
                      required
                      placeholder="6-digit authenticator code or recovery code"
                      value={disableCode}
                      onChange={(e) => setDisableCode(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0c0f17] px-3 py-2 font-mono text-xs outline-none focus:border-cyan-500"
                    />
                    <button
                      type="submit"
                      disabled={busy2fa}
                      className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50 cursor-pointer"
                    >
                      Disable 2FA
                    </button>
                  </form>
                </div>
              ) : totpSecret ? (
                <form onSubmit={handleVerify2fa} className="space-y-3">
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Scan this QR code with Google Authenticator, Microsoft Authenticator, or any TOTP app, or enter the secret key manually:
                  </p>
                  {qrCodeDataUrl && (
                    <div className="flex justify-center rounded-xl bg-white p-3 w-fit mx-auto">
                      <img src={qrCodeDataUrl} alt="2FA Authenticator QR Code" className="h-44 w-44" />
                    </div>
                  )}
                  <div className="flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-[#0c0f17] p-2.5 font-mono text-xs">
                    <span className="flex-1 break-all select-all">{totpSecret}</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(totpSecret);
                        setStatusMsg("Secret key copied.");
                      }}
                      className="p-1.5 rounded-lg border border-slate-700 text-slate-400 hover:text-white cursor-pointer"
                      title="Copy secret key"
                    >
                      <Copy size={13} />
                    </button>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    placeholder="Enter 6-digit code to verify & enable"
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0c0f17] px-3 py-2 font-mono text-xs outline-none focus:border-cyan-500"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={busy2fa}
                      className="rounded-xl bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50 cursor-pointer"
                    >
                      Verify & Enable 2FA
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTotpSecret(null);
                        setQrCodeDataUrl(null);
                      }}
                      className="rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-400 hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleStart2fa} className="space-y-3">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Verify your current password to generate a QR code and enable TOTP two-factor authentication.
                  </p>
                  <input
                    type="password"
                    required
                    placeholder="Enter current password"
                    value={setupPw}
                    onChange={(e) => setSetupPw(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0c0f17] px-3 py-2 text-xs outline-none focus:border-cyan-500"
                  />
                  <button
                    type="submit"
                    disabled={busy2fa}
                    className="rounded-xl bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50 cursor-pointer"
                  >
                    Set up Two-Factor Auth
                  </button>
                </form>
              )}

              {recoveryCodes.length > 0 && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-amber-600 dark:text-amber-300">
                      Single-Use Recovery Codes (shown once — save securely):
                    </p>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(recoveryCodes.join("\n"));
                          setStatusMsg("Recovery codes copied.");
                        }}
                        className="inline-flex items-center gap-1 rounded border border-amber-500/30 px-2 py-1 text-[10px] text-amber-300 hover:bg-amber-500/20 cursor-pointer"
                      >
                        <Copy size={11} /> Copy
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadCodes}
                        className="inline-flex items-center gap-1 rounded border border-amber-500/30 px-2 py-1 text-[10px] text-amber-300 hover:bg-amber-500/20 cursor-pointer"
                      >
                        <Download size={11} /> Download
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 font-mono text-xs">
                    {recoveryCodes.map((c) => (
                      <span key={c} className="rounded bg-black/20 px-2 py-1 text-center">
                        {c}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </motion.div>
    </div>,
    document.body
  );
}
