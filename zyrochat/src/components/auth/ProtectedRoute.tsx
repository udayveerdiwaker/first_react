import type { ReactNode } from "react";
import { useAuth } from "../../context/AuthContext";
import AuthModalPages from "./AuthModalPages";
import AntigravityLogo from "../AntigravityLogo";

interface ProtectedRouteProps {
  children: ReactNode;
  /** Force authentication gate regardless of VITE_REQUIRE_AUTH env flag. */
  requireGate?: boolean;
}

/**
 * Route/workspace guard that prevents private workspace content from flashing
 * while the session is restoring and optionally enforces login when
 * VITE_REQUIRE_AUTH=true.
 */
export default function ProtectedRoute({
  children,
  requireGate = false,
}: ProtectedRouteProps) {
  const { authLoading, isAuthenticated } = useAuth();
  const enforceAuth =
    requireGate || import.meta.env.VITE_REQUIRE_AUTH === "true";

  if (authLoading) {
    return (
      <div className="flex h-screen h-[100dvh] w-full flex-col items-center justify-center bg-[#090a0f] text-slate-200">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan-500/20 bg-slate-900/90 shadow-lg">
          <AntigravityLogo className="h-7 w-7 text-cyan-400" />
        </div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-cyan-400">
          ZyroChat
        </p>
        <p className="mt-2 text-sm text-slate-400">Verifying session...</p>
      </div>
    );
  }

  if (enforceAuth && !isAuthenticated) {
    return (
      <div className="min-h-screen min-h-[100dvh] w-full bg-[#090a0f] text-slate-100">
        <AuthModalPages requireGate />
      </div>
    );
  }

  return <>{children}</>;
}
