import { useState, useEffect } from "react";
import { Cookie, SlidersHorizontal, X, ShieldCheck } from "lucide-react";

const COOKIE_CONSENT_KEY = "zyrochat-cookie-consent-v1";
const COOKIE_POLICY_VERSION = "2026-12-01";

export interface CookieConsentState {
  version: string;
  essential: true;
  analytics: boolean;
  functional: boolean;
  updatedAt: number;
}

export function getSavedCookieConsent(): CookieConsentState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(COOKIE_CONSENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.version !== COOKIE_POLICY_VERSION) return null;
    return parsed;
  } catch {
    return null;
  }
}

export default function CookieConsentBanner({
  onOpenTerms,
}: {
  onOpenTerms: () => void;
}) {
  const [bannerOpen, setBannerOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [functional, setFunctional] = useState(false);

  useEffect(() => {
    const existing = getSavedCookieConsent();
    if (!existing) {
      setBannerOpen(true);
    } else {
      setAnalytics(Boolean(existing.analytics));
      setFunctional(Boolean(existing.functional));
    }

    const onOpenSettings = () => {
      const current = getSavedCookieConsent();
      setAnalytics(Boolean(current?.analytics));
      setFunctional(Boolean(current?.functional));
      setPrefsOpen(true);
    };
    window.addEventListener("zyrochat:open-cookie-settings", onOpenSettings);
    return () => window.removeEventListener("zyrochat:open-cookie-settings", onOpenSettings);
  }, []);

  const persistConsent = (nextAnalytics: boolean, nextFunctional: boolean) => {
    const state: CookieConsentState = {
      version: COOKIE_POLICY_VERSION,
      essential: true,
      analytics: nextAnalytics,
      functional: nextFunctional,
      updatedAt: Date.now(),
    };
    try {
      localStorage.setItem(COOKIE_CONSENT_KEY, JSON.stringify(state));
      window.dispatchEvent(new CustomEvent("zyrochat:cookie-consent-updated", { detail: state }));
    } catch {
      // ignore storage errors
    }
    setAnalytics(nextAnalytics);
    setFunctional(nextFunctional);
    setBannerOpen(false);
    setPrefsOpen(false);
  };

  if (!bannerOpen && !prefsOpen) return null;

  return (
    <>
      {bannerOpen && !prefsOpen && (
        <div
          role="region"
          aria-label="Cookie consent"
          className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:max-w-md z-[950] rounded-2xl border border-slate-700/80 bg-[#101522]/95 p-4 text-xs text-slate-200 shadow-2xl backdrop-blur-xl"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400 border border-cyan-500/25">
              <Cookie size={16} />
            </div>
            <div className="flex-1 space-y-2">
              <div className="font-semibold text-white">ZyroChat uses cookies</div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                We use essential cookies for secure authentication, CSRF protection, and session management. Optional functional and analytics preferences remain disabled unless you consent.{" "}
                <button
                  type="button"
                  onClick={onOpenTerms}
                  className="text-cyan-400 underline hover:text-cyan-300 cursor-pointer"
                >
                  Privacy & Terms
                </button>
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => persistConsent(true, true)}
                  className="rounded-lg bg-cyan-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-cyan-500 cursor-pointer"
                >
                  Accept All
                </button>
                <button
                  type="button"
                  onClick={() => persistConsent(false, false)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
                >
                  Reject Optional
                </button>
                <button
                  type="button"
                  onClick={() => setPrefsOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  <SlidersHorizontal size={12} />
                  Customize
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {prefsOpen && (
        <div
          className="fixed inset-0 z-[1050] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          onClick={() => setPrefsOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Cookie Preferences"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#111624] p-5 space-y-4 text-xs text-slate-200 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck size={17} className="text-cyan-400" />
                <h3 className="text-sm font-semibold text-white">Cookie Preferences</h3>
              </div>
              <button
                type="button"
                aria-label="Close cookie preferences"
                onClick={() => setPrefsOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <div className="space-y-3">
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 flex items-start justify-between gap-3">
                <div>
                  <div className="font-semibold text-white">Essential Cookies</div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Required for login sessions, CSRF security, and workspace access. Cannot be disabled.
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  Always Active
                </span>
              </div>

              <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 flex items-start justify-between gap-3 cursor-pointer">
                <div>
                  <div className="font-semibold text-white">Functional Cookies</div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Remembers UI preferences such as theme, density, and sidebar layout.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={functional}
                  onChange={(e) => setFunctional(e.target.checked)}
                  className="mt-1"
                />
              </label>

              <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 flex items-start justify-between gap-3 cursor-pointer">
                <div>
                  <div className="font-semibold text-white">Analytics Cookies</div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Optional product usage diagnostics to improve ZyroChat stability.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={analytics}
                  onChange={(e) => setAnalytics(e.target.checked)}
                  className="mt-1"
                />
              </label>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => persistConsent(false, false)}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Reject Optional
              </button>
              <button
                type="button"
                onClick={() => persistConsent(analytics, functional)}
                className="rounded-lg bg-cyan-600 px-3.5 py-1.5 font-semibold text-white hover:bg-cyan-500 cursor-pointer"
              >
                Save Preferences
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
