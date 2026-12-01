import {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from "lucide-react";

export type NotificationType = "success" | "error" | "warning" | "info";

export interface NotifyOptions {
  type?: NotificationType;
  title?: string;
  message: string;
  durationMs?: number;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "warning" | "primary";
  requireReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
}

interface ToastItem {
  id: string;
  type: NotificationType;
  title?: string;
  message: string;
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (value: boolean | string | null) => void;
}

interface NotificationContextValue {
  notify: (opts: NotifyOptions) => void;
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
  confirmWithReason: (opts: ConfirmOptions) => Promise<string | null>;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

export function NotificationProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [reasonInput, setReasonInput] = useState("");
  const lastToastRef = useRef<{ key: string; ts: number }>({ key: "", ts: 0 });

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    ({ type = "info", title, message, durationMs = 4500 }: NotifyOptions) => {
      const key = `${type}:${title || ""}:${message}`;
      const now = Date.now();
      if (lastToastRef.current.key === key && now - lastToastRef.current.ts < 1500) {
        return;
      }
      lastToastRef.current = { key, ts: now };
      const id = `toast-${now}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-2), { id, type, title, message }]);
      if (durationMs > 0) {
        window.setTimeout(() => dismissToast(id), durationMs);
      }
    },
    [dismissToast]
  );

  const confirm = useCallback((opts: ConfirmOptions): Promise<boolean> => {
    return new Promise((resolve) => {
      setReasonInput("");
      setPendingConfirm({
        ...opts,
        requireReason: false,
        resolve: (v) => resolve(Boolean(v)),
      });
    });
  }, []);

  const confirmWithReason = useCallback((opts: ConfirmOptions): Promise<string | null> => {
    return new Promise((resolve) => {
      setReasonInput("");
      setPendingConfirm({
        ...opts,
        requireReason: true,
        resolve: (v) => resolve(typeof v === "string" ? v : null),
      });
    });
  }, []);

  useEffect(() => {
    if (!pendingConfirm) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        pendingConfirm.resolve(pendingConfirm.requireReason ? null : false);
        setPendingConfirm(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pendingConfirm]);

  const iconFor = (type: NotificationType) => {
    if (type === "success") return <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />;
    if (type === "error") return <AlertCircle size={16} className="text-rose-400 shrink-0" />;
    if (type === "warning") return <AlertTriangle size={16} className="text-amber-400 shrink-0" />;
    return <Info size={16} className="text-cyan-400 shrink-0" />;
  };

  const borderFor = (type: NotificationType) => {
    if (type === "success") return "border-emerald-500/40 bg-[#0f1c1a]/95";
    if (type === "error") return "border-rose-500/40 bg-[#1d1116]/95";
    if (type === "warning") return "border-amber-500/40 bg-[#1d1810]/95";
    return "border-cyan-500/40 bg-[#0f1726]/95";
  };

  return (
    <NotificationContext.Provider value={{ notify, confirm, confirmWithReason }}>
      {children}

      {typeof document !== "undefined" &&
        toasts.length > 0 &&
        createPortal(
          <div
            className="fixed top-4 right-4 z-[1200] flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
            aria-live="polite"
          >
            {toasts.map((t) => (
              <div
                key={t.id}
                role={t.type === "error" ? "alert" : "status"}
                className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs text-slate-100 shadow-2xl backdrop-blur-md ${borderFor(
                  t.type
                )}`}
              >
                <div className="mt-0.5">{iconFor(t.type)}</div>
                <div className="flex-1 min-w-0">
                  {t.title && <div className="font-semibold text-white mb-0.5">{t.title}</div>}
                  <div className="text-slate-200 leading-relaxed">{t.message}</div>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss notification"
                  onClick={() => dismissToast(t.id)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>,
          document.body
        )}

      {typeof document !== "undefined" &&
        pendingConfirm &&
        createPortal(
          <div
            className="fixed inset-0 z-[1300] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
            onClick={() => {
              pendingConfirm.resolve(pendingConfirm.requireReason ? null : false);
              setPendingConfirm(null);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="global-confirm-title"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#131826] p-5 space-y-4 shadow-2xl text-slate-100"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <AlertTriangle
                    size={18}
                    className={
                      pendingConfirm.variant === "danger"
                        ? "text-rose-400"
                        : pendingConfirm.variant === "warning"
                        ? "text-amber-400"
                        : "text-cyan-400"
                    }
                  />
                  <h3 id="global-confirm-title" className="text-sm font-semibold text-white">
                    {pendingConfirm.title}
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label="Close confirmation dialog"
                  onClick={() => {
                    pendingConfirm.resolve(pendingConfirm.requireReason ? null : false);
                    setPendingConfirm(null);
                  }}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">{pendingConfirm.message}</p>

              {pendingConfirm.requireReason && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    {pendingConfirm.reasonLabel || "Reason (optional)"}
                  </label>
                  <textarea
                    rows={2}
                    value={reasonInput}
                    onChange={(e) => setReasonInput(e.target.value)}
                    placeholder={pendingConfirm.reasonPlaceholder || "Enter reason..."}
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    pendingConfirm.resolve(pendingConfirm.requireReason ? null : false);
                    setPendingConfirm(null);
                  }}
                  className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  {pendingConfirm.cancelLabel || "Cancel"}
                </button>
                <button
                  type="button"
                  autoFocus
                  onClick={() => {
                    const res = pendingConfirm.requireReason ? reasonInput.trim() : true;
                    pendingConfirm.resolve(res);
                    setPendingConfirm(null);
                  }}
                  className={`rounded-lg px-4 py-2 text-xs font-semibold text-white cursor-pointer ${
                    pendingConfirm.variant === "danger"
                      ? "bg-rose-600 hover:bg-rose-500"
                      : pendingConfirm.variant === "warning"
                      ? "bg-amber-600 hover:bg-amber-500"
                      : "bg-cyan-600 hover:bg-cyan-500"
                  }`}
                >
                  {pendingConfirm.confirmLabel || "Confirm"}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </NotificationContext.Provider>
  );
}

export function useNotification(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error("useNotification must be used within a NotificationProvider");
  }
  return ctx;
}
