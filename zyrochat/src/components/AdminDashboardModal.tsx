import { getBackendUrl } from "../utils/backendUrl";
import { authFetch } from "../utils/csrf";
import { useModalA11y } from "../hooks/useModalA11y";
import { useAuth } from "../context/AuthContext";
import { useNotification } from "../context/NotificationContext";
import AdminManagementPanel from "./AdminManagementPanel";
import DataPagination from "./common/DataPagination";
import { useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Shield,
  Users,
  MessageSquare,
  Sparkles,
  FileText,
  Search,
  AlertTriangle,
  CheckCircle2,
  Activity,
  UserCheck,
  Loader2,
  LogOut,
  RefreshCw,
  BarChart3,
  Radio,
  Cpu,
  Layers,
  HardDrive,
  Lock,
  KeyRound,
  Settings as SettingsIcon,
  Clock,
  Image as ImageIcon,
  FolderKanban,
  MailCheck,
  UserPlus,
  UserCog,
} from "lucide-react";
import { motion } from "framer-motion";

type AdminSection =
  | "overview"
  | "admins"
  | "users"
  | "user_activity"
  | "live_activity"
  | "ai_usage"
  | "image_generations"
  | "feature_analytics"
  | "conversations_meta"
  | "storage_stats"
  | "security_logins"
  | "roles"
  | "health"
  | "audit"
  | "settings";

interface AdminDashboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  variant?: "modal" | "page";
}

const NAV_ITEMS: Array<{
  id: AdminSection;
  label: string;
  icon: any;
  superAdminOnly?: boolean;
  permission?: string;
}> = [
  { id: "overview", label: "Overview", icon: BarChart3, permission: "analytics.read" },
  { id: "admins", label: "Admin Management", icon: UserCog, superAdminOnly: true },
  { id: "users", label: "Users", icon: Users, permission: "users.manage" },
  { id: "user_activity", label: "User Activity", icon: Clock, permission: "users.manage" },
  { id: "live_activity", label: "Live Activity", icon: Radio },
  { id: "ai_usage", label: "AI Usage", icon: Cpu, permission: "analytics.read" },
  { id: "image_generations", label: "Image Generations", icon: ImageIcon, permission: "analytics.read" },
  { id: "feature_analytics", label: "Feature Analytics", icon: Layers, permission: "analytics.read" },
  { id: "conversations_meta", label: "Conversations Meta", icon: MessageSquare, permission: "analytics.read" },
  { id: "storage_stats", label: "Files & Storage", icon: HardDrive, permission: "analytics.read" },
  { id: "security_logins", label: "Security & Logins", icon: Lock, permission: "security.logs.read" },
  { id: "roles", label: "Roles & Permissions", icon: KeyRound },
  { id: "health", label: "System Health", icon: Activity, permission: "system.health.read" },
  { id: "audit", label: "Audit Logs", icon: Shield, permission: "security.logs.read" },
  { id: "settings", label: "Settings", icon: SettingsIcon, permission: "settings.manage" },
];

function MiniBarChart({
  title,
  data,
  labelKey,
  valueKey,
  accentClass = "bg-cyan-500",
}: {
  title: string;
  data: Array<Record<string, any>>;
  labelKey: string;
  valueKey: string;
  accentClass?: string;
}) {
  const maxVal = Math.max(1, ...data.map((d) => Number(d[valueKey] || 0)));
  return (
    <div className="p-4 rounded-xl border border-slate-800 bg-[#111624] space-y-3">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">{title}</h4>
      {data.length === 0 ? (
        <p className="text-xs text-slate-500 py-6 text-center">No data recorded in selected range.</p>
      ) : (
        <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
          {data.slice(-10).map((item, idx) => {
            const val = Number(item[valueKey] || 0);
            const pct = Math.max(4, Math.round((val / maxVal) * 100));
            return (
              <div key={idx} className="space-y-1 text-[11px]">
                <div className="flex justify-between text-slate-300">
                  <span className="truncate font-mono">{String(item[labelKey])}</span>
                  <span className="font-mono font-semibold text-white">{val}</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div className={`h-full rounded-full ${accentClass}`} style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function AdminDashboardModal({
  isOpen,
  onClose,
  variant = "modal",
}: AdminDashboardModalProps) {
  const { user, isAuthenticated, isAdmin, isSuperAdmin, logout } = useAuth();
  const { notify, confirmWithReason } = useNotification();
  const visibleNavItems = NAV_ITEMS.filter((item) => {
    if (isSuperAdmin) return true;
    if (item.superAdminOnly) return false;
    if (!item.permission) return true;
    return Array.isArray(user?.permissions) && user.permissions.includes(item.permission);
  });
  const [activeTab, setActiveTab] = useState<AdminSection>("overview");
  const [loading, setLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Overview state
  const [rangeDays, setRangeDays] = useState<number>(30);
  const [overview, setOverview] = useState<{ kpis: Record<string, number>; charts: any } | null>(null);

  // Users state
  const [users, setUsers] = useState<any[]>([]);
  const [usersTotal, setUsersTotal] = useState(0);
  const [usersPage, setUsersPage] = useState(1);
  const [usersPerPage, setUsersPerPage] = useState(10);
  const [usersTotalPages, setUsersTotalPages] = useState(1);
  const [userSearch, setUserSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [verifiedFilter, setVerifiedFilter] = useState("all");
  const [userDateFrom, setUserDateFrom] = useState("");
  const [userDateTo, setUserDateTo] = useState("");
  const [userSort, setUserSort] = useState<"latest_reg" | "last_activity">("latest_reg");

  // User detail / activity state
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [userDetail, setUserDetail] = useState<any>(null);
  const [userEventFilter, setUserEventFilter] = useState("all");
  const [userTimelinePage, setUserTimelinePage] = useState(1);
  const [userTimelinePerPage, setUserTimelinePerPage] = useState(10);

  // Live activity state
  const [liveEvents, setLiveEvents] = useState<any[]>([]);
  const [liveTotal, setLiveTotal] = useState(0);
  const [livePage, setLivePage] = useState(1);
  const [livePerPage, setLivePerPage] = useState(10);
  const [liveTotalPages, setLiveTotalPages] = useState(1);
  const [livePaused, setLivePaused] = useState(false);
  const [liveEventFilter, setLiveEventFilter] = useState("all");

  // Other sections
  const [aiUsage, setAiUsage] = useState<any>(null);
  const [imageGenerations, setImageGenerations] = useState<any>(null);
  const [imageStatusFilter, setImageStatusFilter] = useState("all");
  const [imagePage, setImagePage] = useState(1);
  const [imagePerPage, setImagePerPage] = useState(10);
  const [featureAnalytics, setFeatureAnalytics] = useState<any>(null);
  const [featurePage, setFeaturePage] = useState(1);
  const [featurePerPage, setFeaturePerPage] = useState(10);
  const [conversationsMeta, setConversationsMeta] = useState<any>({ conversations: [], total: 0, page: 1 });
  const [convPage, setConvPage] = useState(1);
  const [convPerPage, setConvPerPage] = useState(10);
  const [storageStats, setStorageStats] = useState<any>(null);
  const [storagePage, setStoragePage] = useState(1);
  const [storagePerPage, setStoragePerPage] = useState(10);
  const [loginHistory, setLoginHistory] = useState<any[]>([]);
  const [loginPage, setLoginPage] = useState(1);
  const [loginPerPage, setLoginPerPage] = useState(10);
  const [loginTotal, setLoginTotal] = useState(0);
  const [loginTotalPages, setLoginTotalPages] = useState(1);
  const [securityLogs, setSecurityLogs] = useState<any[]>([]);
  const [secPage, setSecPage] = useState(1);
  const [secPerPage, setSecPerPage] = useState(10);
  const [secTotal, setSecTotal] = useState(0);
  const [secTotalPages, setSecTotalPages] = useState(1);
  const [rolesData, setRolesData] = useState<any[]>([]);
  const [healthChecks, setHealthChecks] = useState<Record<string, any>>({});
  const [overallHealth, setOverallHealth] = useState<string>("Unknown");
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditPage, setAuditPage] = useState(1);
  const [auditPerPage, setAuditPerPage] = useState(10);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditTotalPages, setAuditTotalPages] = useState(1);
  const [adminSettings, setAdminSettings] = useState<Record<string, any>>({});
  const [retentionDaysInput, setRetentionDaysInput] = useState("90");
  const [onlineWindowInput, setOnlineWindowInput] = useState("300");

  // Confirmation modal for destructive admin actions
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const BACKEND_URL = getBackendUrl();
  useModalA11y(variant === "modal" && isOpen, onClose);

  const loadSectionData = useCallback(async () => {
    if (!isOpen || !isAuthenticated || !isAdmin) return;
    setLoading(true);
    setErrorBanner(null);
    try {
      if (activeTab === "overview") {
        const [ovRes, hRes] = await Promise.all([
          authFetch(`${BACKEND_URL}/api/admin/overview?days=${rangeDays}`),
          authFetch(`${BACKEND_URL}/api/admin/system-health`),
        ]);
        if (ovRes.ok) setOverview(await ovRes.json());
        if (hRes.ok) {
          const h = await hRes.json();
          setHealthChecks(h.checks || {});
          setOverallHealth(h.overall || "Unknown");
          setLastCheckedAt(h.timestamp || Date.now());
        }
      } else if (activeTab === "users") {
        const qs = new URLSearchParams({
          q: userSearch,
          status: statusFilter,
          role: roleFilter,
          verified: verifiedFilter,
          dateFrom: userDateFrom,
          dateTo: userDateTo,
          sort: userSort,
          page: String(usersPage),
          limit: String(usersPerPage),
        });
        const res = await authFetch(`${BACKEND_URL}/api/admin/users?${qs.toString()}`);
        if (res.ok) {
          const d = await res.json();
          setUsers(d.users || []);
          setUsersTotal(Number(d.pagination?.totalRecords ?? d.total ?? 0));
          setUsersTotalPages(Number(d.pagination?.totalPages ?? 1));
        }
      } else if (activeTab === "user_activity" && selectedUserId) {
        const res = await authFetch(
          `${BACKEND_URL}/api/admin/users/${encodeURIComponent(selectedUserId)}?eventType=${encodeURIComponent(userEventFilter)}&page=${userTimelinePage}&limit=${userTimelinePerPage}`
        );
        if (res.ok) setUserDetail(await res.json());
      } else if (activeTab === "live_activity") {
        const res = await authFetch(
          `${BACKEND_URL}/api/admin/live-activity?eventType=${encodeURIComponent(liveEventFilter)}&page=${livePage}&limit=${livePerPage}`
        );
        if (res.ok) {
          const d = await res.json();
          setLiveEvents(d.events || []);
          setLiveTotal(Number(d.pagination?.totalRecords ?? d.total ?? 0));
          setLiveTotalPages(Number(d.pagination?.totalPages ?? 1));
        }
      } else if (activeTab === "ai_usage") {
        const res = await authFetch(`${BACKEND_URL}/api/admin/ai-usage`);
        if (res.ok) setAiUsage(await res.json());
      } else if (activeTab === "image_generations") {
        const res = await authFetch(
          `${BACKEND_URL}/api/admin/image-generations?status=${encodeURIComponent(imageStatusFilter)}&page=${imagePage}&limit=${imagePerPage}`
        );
        if (res.ok) setImageGenerations(await res.json());
      } else if (activeTab === "feature_analytics") {
        const res = await authFetch(
          `${BACKEND_URL}/api/admin/feature-analytics?days=${rangeDays}&page=${featurePage}&limit=${featurePerPage}`
        );
        if (res.ok) setFeatureAnalytics(await res.json());
      } else if (activeTab === "conversations_meta") {
        const res = await authFetch(
          `${BACKEND_URL}/api/admin/conversations-meta?page=${convPage}&limit=${convPerPage}`
        );
        if (res.ok) setConversationsMeta(await res.json());
      } else if (activeTab === "storage_stats") {
        const res = await authFetch(
          `${BACKEND_URL}/api/admin/storage-stats?page=${storagePage}&limit=${storagePerPage}`
        );
        if (res.ok) setStorageStats(await res.json());
      } else if (activeTab === "security_logins") {
        const [lRes, sRes] = await Promise.all([
          authFetch(`${BACKEND_URL}/api/admin/login-history?page=${loginPage}&limit=${loginPerPage}`),
          authFetch(`${BACKEND_URL}/api/admin/security-logs?page=${secPage}&limit=${secPerPage}`),
        ]);
        if (lRes.ok) {
          const ld = await lRes.json();
          setLoginHistory(ld.loginHistory || []);
          setLoginTotal(Number(ld.pagination?.totalRecords ?? (ld.loginHistory || []).length));
          setLoginTotalPages(Number(ld.pagination?.totalPages ?? 1));
        }
        if (sRes.ok) {
          const sd = await sRes.json();
          setSecurityLogs(sd.securityLogs || []);
          setSecTotal(Number(sd.pagination?.totalRecords ?? (sd.securityLogs || []).length));
          setSecTotalPages(Number(sd.pagination?.totalPages ?? 1));
        }
      } else if (activeTab === "roles") {
        const res = await authFetch(`${BACKEND_URL}/api/admin/roles`);
        if (res.ok) setRolesData((await res.json()).roles || []);
      } else if (activeTab === "health") {
        const res = await authFetch(`${BACKEND_URL}/api/admin/system-health`);
        if (res.ok) {
          const h = await res.json();
          setHealthChecks(h.checks || {});
          setOverallHealth(h.overall || "Unknown");
          setLastCheckedAt(h.timestamp || Date.now());
        }
      } else if (activeTab === "audit") {
        const res = await authFetch(
          `${BACKEND_URL}/api/admin/audit-logs?page=${auditPage}&limit=${auditPerPage}`
        );
        if (res.ok) {
          const ad = await res.json();
          setAuditLogs(ad.auditLogs || []);
          setAuditTotal(Number(ad.pagination?.totalRecords ?? (ad.auditLogs || []).length));
          setAuditTotalPages(Number(ad.pagination?.totalPages ?? 1));
        }
      } else if (activeTab === "settings") {
        const res = await authFetch(`${BACKEND_URL}/api/admin/settings`);
        if (res.ok) {
          const s = (await res.json()).settings || {};
          setAdminSettings(s);
          if (s.activity_retention_days?.days) setRetentionDaysInput(String(s.activity_retention_days.days));
          if (s.online_window_seconds?.seconds) setOnlineWindowInput(String(s.online_window_seconds.seconds));
        }
      }
    } catch {
      setErrorBanner("Failed to load administrative data from backend.");
    } finally {
      setLoading(false);
    }
  }, [
    isOpen,
    isAuthenticated,
    isAdmin,
    activeTab,
    rangeDays,
    userSearch,
    statusFilter,
    roleFilter,
    verifiedFilter,
    userDateFrom,
    userDateTo,
    userSort,
    usersPage,
    usersPerPage,
    selectedUserId,
    userEventFilter,
    userTimelinePage,
    userTimelinePerPage,
    liveEventFilter,
    livePage,
    livePerPage,
    imageStatusFilter,
    imagePage,
    imagePerPage,
    featurePage,
    featurePerPage,
    convPage,
    convPerPage,
    storagePage,
    storagePerPage,
    loginPage,
    loginPerPage,
    secPage,
    secPerPage,
    auditPage,
    auditPerPage,
    BACKEND_URL,
  ]);

  useEffect(() => {
    void loadSectionData();
  }, [loadSectionData]);

  // Real-time SSE subscription for Live Activity tab
  useEffect(() => {
    if (!isOpen || !isAuthenticated || !isAdmin || activeTab !== "live_activity" || livePaused) return;
    if (typeof EventSource === "undefined") return;

    const es = new EventSource(`${BACKEND_URL}/api/admin/live-activity/stream`, {
      withCredentials: true,
    });
    es.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data);
        if (parsed?.type === "connected" || !parsed?.eventType) return;
        if (liveEventFilter !== "all" && parsed.eventType !== liveEventFilter) return;
        setLiveEvents((prev) => [parsed, ...prev].slice(0, 60));
      } catch {}
    };
    return () => {
      es.close();
    };
  }, [isOpen, isAuthenticated, isAdmin, activeTab, livePaused, liveEventFilter, BACKEND_URL]);

  if (!isOpen || !isAuthenticated || !isAdmin) return null;

  const getHealthColorClass = (status?: string) => {
    switch (status) {
      case "Healthy":
        return "text-emerald-400";
      case "Degraded":
      case "Warning":
        return "text-amber-400";
      case "Disconnected":
      case "Error":
      case "Unhealthy":
      case "Unavailable":
        return "text-red-400";
      default:
        return "text-slate-400";
    }
  };

  const renderHealthIcon = (status?: string) => {
    if (status === "Healthy") return <CheckCircle2 size={14} />;
    if (status === "Degraded" || status === "Warning" || status === "Disconnected" || status === "Error" || status === "Unhealthy" || status === "Unavailable") {
      return <AlertTriangle size={14} />;
    }
    return <Activity size={14} />;
  };

  const formatBytes = (bytes = 0) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const requestConfirm = (title: string, message: string, fn: () => Promise<void>) => {
    setConfirmAction({ title, message, onConfirm: fn });
  };

  const handleUserAction = async (url: string, body?: any) => {
    const res = await authFetch(url, {
      method: "POST",
      ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
    });
    if (res.ok) {
      await loadSectionData();
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await authFetch(`${BACKEND_URL}/api/admin/settings`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        activity_retention_days: { days: Math.max(7, Number(retentionDaysInput) || 90) },
        online_window_seconds: { seconds: Math.max(60, Number(onlineWindowInput) || 300) },
      }),
    });
    await loadSectionData();
  };

  const kpis = overview?.kpis || {};
  const charts = overview?.charts || {};

  const shellContent = (
    <div
      className={
        variant === "page"
          ? "flex flex-col w-full min-h-screen min-h-[100dvh] bg-[#0f131f] text-slate-100"
          : "relative z-modal flex flex-col w-full max-w-7xl h-[100dvh] sm:h-[92dvh] rounded-none sm:rounded-2xl border-0 sm:border border-slate-700/60 bg-[#0f131f] text-slate-100 shadow-2xl overflow-hidden"
      }
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 sm:px-6 py-3 border-b border-slate-800 bg-[#131826] shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400">
            <Shield size={18} />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold text-white flex items-center gap-2 truncate">
              Enterprise Admin & Governance Dashboard
              <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300 border border-amber-500/30">
                {isSuperAdmin ? "Super Admin" : "Authorized Admin"}
              </span>
            </h2>
            <p className="text-[11px] text-slate-400 truncate">
              {user?.email ? `${user.name} (${user.email}) • ` : ""}Real-time MySQL analytics, user management, live activity, AI usage, and security governance.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {loading && <Loader2 size={16} className="animate-spin text-amber-400" />}
          <button
            type="button"
            onClick={loadSectionData}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          {variant === "page" ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                <MessageSquare size={12} />
                <span className="hidden sm:inline">Workspace</span>
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300 hover:bg-rose-500/20 cursor-pointer"
              >
                <LogOut size={12} />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </>
          ) : (
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
              aria-label="Close Admin Dashboard"
            >
              <X size={18} />
            </button>
          )}
        </div>
      </div>

        {/* Main Shell: Sidebar Navigation + Content */}
        <div className="flex flex-1 min-h-0 flex-col md:flex-row">
          <nav className="flex md:flex-col gap-1 overflow-x-auto md:overflow-y-auto border-b md:border-b-0 md:border-r border-slate-800 bg-[#101522] p-2 md:w-56 shrink-0">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap transition cursor-pointer ${
                    active
                      ? "bg-amber-600/90 text-white shadow-sm"
                      : "text-slate-400 hover:bg-slate-800/70 hover:text-slate-100"
                  }`}
                >
                  <Icon size={14} className="shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Content Area */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-[#0c101a] space-y-5">
            {errorBanner && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
                {errorBanner}
              </div>
            )}

            {/* 1. OVERVIEW */}
            {activeTab === "overview" && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Platform KPIs (MySQL Live)
                  </h3>
                  <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-xs">
                    {[7, 30, 90].map((d) => (
                      <button
                        key={d}
                        onClick={() => setRangeDays(d)}
                        className={`px-2.5 py-1 rounded-md cursor-pointer ${
                          rangeDays === d ? "bg-amber-600 text-white" : "text-slate-400 hover:text-white"
                        }`}
                      >
                        {d}d
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  {[
                    { label: "Total Users", val: kpis.totalUsers ?? 0, icon: <Users size={15} className="text-cyan-400" /> },
                    { label: "Active Users", val: kpis.activeUsers ?? 0, icon: <UserCheck size={15} className="text-emerald-400" /> },
                    { label: "New Today", val: kpis.newUsersToday ?? 0, icon: <UserPlus size={15} className="text-sky-400" /> },
                    { label: "New This Week", val: kpis.newUsersWeek ?? 0, icon: <UserPlus size={15} className="text-indigo-400" /> },
                    { label: "New This Month", val: kpis.newUsersMonth ?? 0, icon: <UserPlus size={15} className="text-violet-400" /> },
                    { label: "Online Now (5m)", val: kpis.onlineUsers ?? 0, icon: <Radio size={15} className="text-emerald-400" /> },
                    { label: "Inactive Users", val: kpis.inactiveUsers ?? 0, icon: <Clock size={15} className="text-slate-400" /> },
                    { label: "Conversations", val: kpis.totalConversations ?? 0, icon: <MessageSquare size={15} className="text-cyan-400" /> },
                    { label: "Messages", val: kpis.totalMessages ?? 0, icon: <MessageSquare size={15} className="text-violet-400" /> },
                    { label: "AI Requests", val: kpis.totalAiRequests ?? 0, icon: <Sparkles size={15} className="text-amber-400" /> },
                    { label: "Image Gens", val: kpis.totalImageGenerations ?? 0, icon: <ImageIcon size={15} className="text-pink-400" /> },
                    { label: "Uploaded Files", val: kpis.totalUploadedFiles ?? 0, icon: <FileText size={15} className="text-blue-400" /> },
                    { label: "Projects", val: kpis.totalProjects ?? 0, icon: <FolderKanban size={15} className="text-teal-400" /> },
                    { label: "Est. AI Cost", val: `$${Number(kpis.totalEstimatedCost ?? 0).toFixed(4)}`, icon: <Cpu size={15} className="text-amber-300" /> },
                    { label: "Failed Requests", val: kpis.totalFailedRequests ?? 0, icon: <AlertTriangle size={15} className="text-rose-400" /> },
                    { label: "Email Verified", val: kpis.totalEmailVerifications ?? 0, icon: <MailCheck size={15} className="text-emerald-400" /> },
                  ].map((item, idx) => (
                    <div key={idx} className="p-3.5 rounded-xl border border-slate-800/90 bg-[#111624] space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span>{item.label}</span>
                        {item.icon}
                      </div>
                      <p className="text-lg font-bold text-white font-mono">{item.val}</p>
                    </div>
                  ))}
                </div>

                {/* Charts Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <MiniBarChart
                    title="User Registration Growth"
                    data={charts.registrationGrowth || []}
                    labelKey="day"
                    valueKey="count"
                    accentClass="bg-cyan-500"
                  />
                  <MiniBarChart
                    title="Daily Active Users"
                    data={charts.dailyActiveUsers || []}
                    labelKey="day"
                    valueKey="count"
                    accentClass="bg-emerald-500"
                  />
                  <MiniBarChart
                    title="Monthly Active Users"
                    data={charts.monthlyActiveUsers || []}
                    labelKey="month"
                    valueKey="count"
                    accentClass="bg-teal-500"
                  />
                  <MiniBarChart
                    title="AI Requests Over Time"
                    data={charts.aiRequestsOverTime || []}
                    labelKey="day"
                    valueKey="count"
                    accentClass="bg-amber-500"
                  />
                  <MiniBarChart
                    title="Chat Usage (Messages / Day)"
                    data={charts.chatUsageSeries || []}
                    labelKey="day"
                    valueKey="count"
                    accentClass="bg-sky-500"
                  />
                  <MiniBarChart
                    title="Image Generation Usage"
                    data={charts.imageUsageSeries || []}
                    labelKey="day"
                    valueKey="count"
                    accentClass="bg-pink-500"
                  />
                  <MiniBarChart
                    title="Feature Usage Comparison"
                    data={charts.featureUsageComparison || []}
                    labelKey="feature"
                    valueKey="totalCount"
                    accentClass="bg-violet-500"
                  />
                  <MiniBarChart
                    title="Model-Wise Usage"
                    data={charts.modelWiseUsage || []}
                    labelKey="model"
                    valueKey="count"
                    accentClass="bg-indigo-500"
                  />
                </div>

                {/* New vs Returning + Infrastructure Summary */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  <div className="p-4 rounded-xl border border-slate-800 bg-[#111624] space-y-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      New vs Returning Users (7d)
                    </h4>
                    <div className="flex items-center justify-between text-xs pt-2">
                      <span className="text-cyan-400">New Users</span>
                      <span className="font-mono font-bold text-white">{charts.newVsReturning?.newUsers ?? 0}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-emerald-400">Returning Users</span>
                      <span className="font-mono font-bold text-white">{charts.newVsReturning?.returningUsers ?? 0}</span>
                    </div>
                  </div>

                  <div className="lg:col-span-2 p-4 rounded-xl border border-slate-800 bg-[#111624] space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Infrastructure Health{" "}
                        <span className={`ml-1 ${getHealthColorClass(overallHealth)}`}>({overallHealth})</span>
                      </h4>
                      {lastCheckedAt && (
                        <span className="text-[11px] text-slate-500">
                          {new Date(lastCheckedAt).toLocaleTimeString()}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                      {Object.entries(healthChecks).map(([key, val]: any) => (
                        <div key={key} className="p-2.5 rounded-lg border border-slate-800 bg-slate-900/60 space-y-1">
                          <div className="flex items-center justify-between font-medium capitalize text-slate-300">
                            <span className="truncate">{key.replace(/([A-Z])/g, " $1")}</span>
                            <span className={`text-[11px] font-semibold ${getHealthColorClass(val.status)}`}>
                              {val.status || "Unknown"}
                            </span>
                          </div>
                          <p className="text-[10px] text-slate-500 line-clamp-2">{val.details}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 1b. ADMIN MANAGEMENT (SUPER ADMIN ONLY) */}
            {activeTab === "admins" && isSuperAdmin && <AdminManagementPanel />}

            {/* 2. USERS */}
            {activeTab === "users" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                    <input
                      type="text"
                      placeholder="Search by name, email, or user ID..."
                      value={userSearch}
                      onChange={(e) => {
                        setUsersPage(1);
                        setUserSearch(e.target.value);
                      }}
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 pl-9 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <select
                    value={statusFilter}
                    onChange={(e) => {
                      setUsersPage(1);
                      setStatusFilter(e.target.value);
                    }}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
                  >
                    <option value="all">All Statuses</option>
                    <option value="active">Active</option>
                    <option value="pending_verification">Pending Verification</option>
                    <option value="suspended">Suspended</option>
                  </select>
                  <select
                    value={roleFilter}
                    onChange={(e) => {
                      setUsersPage(1);
                      setRoleFilter(e.target.value);
                    }}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
                  >
                    <option value="all">All Roles</option>
                    <option value="user">user</option>
                    <option value="admin">admin</option>
                  </select>
                  <select
                    value={verifiedFilter}
                    onChange={(e) => {
                      setUsersPage(1);
                      setVerifiedFilter(e.target.value);
                    }}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
                  >
                    <option value="all">All Verification</option>
                    <option value="verified">Verified</option>
                    <option value="unverified">Unverified</option>
                  </select>
                  <select
                    value={userSort}
                    onChange={(e) => setUserSort(e.target.value as any)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
                  >
                    <option value="latest_reg">Latest Registered</option>
                    <option value="last_activity">Last Activity</option>
                  </select>
                  <input
                    type="date"
                    value={userDateFrom}
                    onChange={(e) => {
                      setUsersPage(1);
                      setUserDateFrom(e.target.value);
                    }}
                    title="Registered from date"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
                  />
                  <input
                    type="date"
                    value={userDateTo}
                    onChange={(e) => {
                      setUsersPage(1);
                      setUserDateTo(e.target.value);
                    }}
                    title="Registered to date"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
                  />
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#111624] overflow-x-auto text-xs">
                  <table className="w-full text-left">
                    <thead className="bg-slate-900/80 text-slate-400 border-b border-slate-800 font-semibold">
                      <tr>
                        <th className="p-3">User</th>
                        <th className="p-3">Status & Verified</th>
                        <th className="p-3">Role</th>
                        <th className="p-3">Presence</th>
                        <th className="p-3">Usage (C/M/AI/Img/File)</th>
                        <th className="p-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {users.map((u) => (
                        <tr key={u.id} className="hover:bg-slate-800/30">
                          <td className="p-3">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedUserId(u.id);
                                setActiveTab("user_activity");
                              }}
                              className="text-left group cursor-pointer"
                            >
                              <div className="font-medium text-white group-hover:text-cyan-400 transition">
                                #{u.id} • {u.name}
                              </div>
                              <div className="text-[11px] text-slate-400">{u.email}</div>
                              <div className="text-[10px] text-slate-500">
                                Joined {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : "—"}
                              </div>
                            </button>
                          </td>
                          <td className="p-3 space-y-1">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                u.status === "active"
                                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                                  : u.status === "pending_verification"
                                  ? "bg-amber-500/10 text-amber-400 border-amber-500/20"
                                  : "bg-red-500/10 text-red-400 border-red-500/20"
                              }`}
                            >
                              {u.status}
                            </span>
                            <div className="text-[10px] text-slate-400">
                              {u.emailVerifiedAt ? "Email Verified" : "Unverified"} •{" "}
                              <span className={u.twoFactorEnabled ? "text-emerald-400" : "text-slate-500"}>
                                {u.twoFactorEnabled ? "2FA On" : "2FA Off"}
                              </span>
                            </div>
                            {u.status === "suspended" && (u.suspensionReason || u.suspendedAt) && (
                              <div className="text-[10px] text-rose-300/90 max-w-[200px] truncate" title={u.suspensionReason || ""}>
                                {u.suspensionReason || "Suspended"}
                                {u.suspendedAt ? ` (${new Date(u.suspendedAt).toLocaleDateString()})` : ""}
                              </div>
                            )}
                          </td>
                          <td className="p-3">
                            <select
                              value={u.role === "admin" ? "admin" : "user"}
                              onChange={(e) => {
                                const nextRole = e.target.value;
                                requestConfirm(
                                  "Change User Role",
                                  `Change role for ${u.email} to '${nextRole}'?`,
                                  () => handleUserAction(`${BACKEND_URL}/api/admin/users/${u.id}/role`, { role: nextRole })
                                );
                              }}
                              className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-mono text-slate-200"
                            >
                              <option value="user">user</option>
                              <option value="admin">admin</option>
                            </select>
                          </td>
                          <td className="p-3 text-[11px]">
                            <span className={u.isOnline ? "text-emerald-400 font-semibold" : "text-slate-400"}>
                              {u.isOnline ? "Online" : "Offline"}
                            </span>
                            <div className="text-[10px] text-slate-500">
                              Seen: {u.lastSeenAt ? new Date(u.lastSeenAt).toLocaleString() : u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : "Never"}
                            </div>
                          </td>
                          <td className="p-3 font-mono text-[11px] text-cyan-300">
                            {u.totalConversations ?? 0} / {u.totalMessages ?? 0} / {u.totalAiRequests ?? 0} / {u.totalImages ?? 0} / {u.totalFiles ?? 0}
                          </td>
                          <td className="p-3 text-right space-x-1 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedUserId(u.id);
                                setActiveTab("user_activity");
                              }}
                              className="px-2 py-1 rounded-md text-[11px] border border-cyan-500/30 text-cyan-300 hover:bg-cyan-500/10 cursor-pointer"
                            >
                              Activity
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                requestConfirm(
                                  "Revoke Active Sessions",
                                  `Sign out all active sessions for ${u.email}?`,
                                  () => handleUserAction(`${BACKEND_URL}/api/admin/users/${u.id}/revoke-sessions`)
                                )
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                            >
                              <LogOut size={11} />
                              Revoke
                            </button>
                            {u.role !== "admin" && u.role !== "super_admin" && (
                              <button
                                type="button"
                                onClick={async () => {
                                  if (u.status === "active") {
                                    const reason = await confirmWithReason({
                                      title: "Suspend User Account",
                                      message: `Suspend ${u.email}? Their active sessions will be revoked and an automatic email notification will be sent.`,
                                      confirmLabel: "Suspend & Notify User",
                                      variant: "danger",
                                      reasonLabel: "Suspension Reason (included in email)",
                                      reasonPlaceholder: "e.g., Policy violation or suspicious activity",
                                    });
                                    if (reason === null) return;
                                    const res = await authFetch(`${BACKEND_URL}/api/admin/users/${u.id}/suspend`, {
                                      method: "POST",
                                      body: JSON.stringify({ reason }),
                                    });
                                    const d = await res.json().catch(() => ({}));
                                    if (!res.ok) {
                                      notify({ type: "error", message: d?.error || "Failed to suspend user." });
                                      return;
                                    }
                                    notify({
                                      type: d.emailDelivered ? "success" : "warning",
                                      message: d.emailDelivered
                                        ? `${u.email} suspended and notification email sent.`
                                        : `${u.email} suspended (email delivery: ${d.emailMode || "not delivered"}).`,
                                    });
                                    void loadSectionData();
                                  } else {
                                    requestConfirm(
                                      "Restore User Account",
                                      `Are you sure you want to restore ${u.email}?`,
                                      () => handleUserAction(`${BACKEND_URL}/api/admin/users/${u.id}/restore`)
                                    );
                                  }
                                }}
                                className={`px-2 py-1 rounded-md text-[11px] border cursor-pointer ${
                                  u.status === "active"
                                    ? "border-red-500/30 text-red-400 hover:bg-red-950/30"
                                    : "border-emerald-500/30 text-emerald-400 hover:bg-emerald-950/30"
                                }`}
                              >
                                {u.status === "active" ? "Suspend" : "Restore"}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                      {users.length === 0 && (
                        <tr>
                          <td colSpan={6} className="p-6 text-center text-slate-500">
                            No users match your filters.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <DataPagination
                  currentPage={usersPage}
                  totalPages={usersTotalPages}
                  totalRecords={usersTotal}
                  perPage={usersPerPage}
                  onPageChange={setUsersPage}
                  onPerPageChange={(n) => {
                    setUsersPerPage(n);
                    setUsersPage(1);
                  }}
                  loading={loading}
                  itemLabel="users"
                />
              </div>
            )}

            {/* 3. USER ACTIVITY */}
            {activeTab === "user_activity" && (
              <div className="space-y-4">
                {!selectedUserId ? (
                  <div className="p-8 text-center rounded-xl border border-slate-800 bg-[#111624] text-xs text-slate-400">
                    Select any user from the{" "}
                    <button
                      type="button"
                      onClick={() => setActiveTab("users")}
                      className="text-cyan-400 underline cursor-pointer"
                    >
                      Users
                    </button>{" "}
                    tab to inspect their individual profile, AI usage, and chronological activity timeline.
                  </div>
                ) : userDetail ? (
                  <div className="space-y-4">
                    <div className="p-4 rounded-xl border border-slate-800 bg-[#111624] flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-white">
                          {userDetail.user?.name} ({userDetail.user?.email})
                        </h3>
                        <p className="text-xs text-slate-400">
                          ID #{userDetail.user?.id} • Role: {userDetail.user?.role} • Status: {userDetail.user?.status} • Last seen:{" "}
                          {userDetail.user?.lastSeenAt ? new Date(userDetail.user.lastSeenAt).toLocaleString() : "—"}
                        </p>
                      </div>
                      <select
                        value={userEventFilter}
                        onChange={(e) => {
                          setUserTimelinePage(1);
                          setUserEventFilter(e.target.value);
                        }}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
                      >
                        <option value="all">All Event Types</option>
                        <option value="user_registered">Registered</option>
                        <option value="email_verified">Email Verified</option>
                        <option value="user_logged_in">Logged In</option>
                        <option value="user_logged_out">Logged Out</option>
                        <option value="conversation_created">Conversation Created</option>
                        <option value="message_sent">Message Sent</option>
                        <option value="image_generation_requested">Image Generation</option>
                        <option value="file_uploaded">File Uploaded</option>
                        <option value="project_created">Project Created</option>
                        <option value="research_used">Research Used</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div className="p-3 rounded-xl border border-slate-800 bg-[#111624]">
                        <div className="text-slate-400">Conversations / Messages</div>
                        <div className="text-base font-bold font-mono text-white mt-1">
                          {userDetail.analytics?.totalConversations} / {userDetail.analytics?.totalMessages}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl border border-slate-800 bg-[#111624]">
                        <div className="text-slate-400">AI Requests (Avg/Day)</div>
                        <div className="text-base font-bold font-mono text-amber-300 mt-1">
                          {userDetail.analytics?.totalAiRequests} ({userDetail.analytics?.avgRequestsPerDay})
                        </div>
                      </div>
                      <div className="p-3 rounded-xl border border-slate-800 bg-[#111624]">
                        <div className="text-slate-400">Images (OK / Fail)</div>
                        <div className="text-base font-bold font-mono text-pink-300 mt-1">
                          {userDetail.analytics?.totalImages} ({userDetail.analytics?.imageSuccess}/{userDetail.analytics?.imageFailed})
                        </div>
                      </div>
                      <div className="p-3 rounded-xl border border-slate-800 bg-[#111624]">
                        <div className="text-slate-400">Files / Projects</div>
                        <div className="text-base font-bold font-mono text-cyan-300 mt-1">
                          {userDetail.analytics?.totalFiles} / {userDetail.analytics?.totalProjects}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-800 bg-[#111624] overflow-x-auto text-xs">
                      <table className="w-full text-left">
                        <thead className="bg-slate-900/80 text-slate-400 border-b border-slate-800">
                          <tr>
                            <th className="p-3">Time</th>
                            <th className="p-3">Event</th>
                            <th className="p-3">Feature</th>
                            <th className="p-3">Resource</th>
                            <th className="p-3">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                          {(userDetail.timeline?.events || []).map((ev: any) => (
                            <tr key={ev.id}>
                              <td className="p-3 text-slate-400">{new Date(ev.createdAt).toLocaleString()}</td>
                              <td className="p-3 text-cyan-300">{ev.eventType}</td>
                              <td className="p-3 text-slate-300">{ev.featureName}</td>
                              <td className="p-3 text-slate-400">
                                {ev.resourceType ? `${ev.resourceType}: ${ev.resourceId || "—"}` : "—"}
                              </td>
                              <td className="p-3">
                                <span className={ev.status === "failed" ? "text-rose-400" : "text-emerald-400"}>
                                  {ev.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <DataPagination
                      currentPage={userTimelinePage}
                      totalPages={Number(userDetail.timeline?.pagination?.totalPages ?? 1)}
                      totalRecords={Number(userDetail.timeline?.pagination?.totalRecords ?? userDetail.timeline?.total ?? 0)}
                      perPage={userTimelinePerPage}
                      onPageChange={setUserTimelinePage}
                      onPerPageChange={(n) => {
                        setUserTimelinePerPage(n);
                        setUserTimelinePage(1);
                      }}
                      loading={loading}
                      itemLabel="events"
                    />
                  </div>
                ) : null}
              </div>
            )}

            {/* 4. LIVE ACTIVITY */}
            {activeTab === "live_activity" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${livePaused ? "bg-slate-500" : "bg-emerald-400 animate-pulse"}`} />
                    <span className="text-xs font-semibold text-white">
                      {livePaused ? "Stream Paused" : "Live Activity Stream (SSE)"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={liveEventFilter}
                      onChange={(e) => {
                        setLivePage(1);
                        setLiveEventFilter(e.target.value);
                      }}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200"
                    >
                      <option value="all">All Events</option>
                      <option value="user_logged_in">Logins</option>
                      <option value="conversation_created">Conversations</option>
                      <option value="message_sent">Messages</option>
                      <option value="image_generation_requested">Images</option>
                      <option value="file_uploaded">Files</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setLivePaused((p) => !p)}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs text-slate-200 hover:bg-slate-800 cursor-pointer"
                    >
                      {livePaused ? "Resume" : "Pause"}
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#111624] divide-y divide-slate-800/60 text-xs">
                  {liveEvents.map((ev, i) => (
                    <div key={ev.id || i} className="flex items-center justify-between p-3 hover:bg-slate-800/30">
                      <div className="min-w-0">
                        <span className="font-semibold text-white">{ev.userLabel || `User #${ev.userId}`}</span>{" "}
                        <span className="text-cyan-300 font-mono">{ev.eventType}</span>{" "}
                        <span className="text-slate-400">({ev.featureName})</span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 shrink-0 ml-3">
                        {ev.createdAt ? new Date(ev.createdAt).toLocaleTimeString() : "now"}
                      </div>
                    </div>
                  ))}
                  {liveEvents.length === 0 && (
                    <div className="p-6 text-center text-slate-500">Waiting for live user activity...</div>
                  )}
                </div>
                <DataPagination
                  currentPage={livePage}
                  totalPages={liveTotalPages}
                  totalRecords={liveTotal}
                  perPage={livePerPage}
                  onPageChange={setLivePage}
                  onPerPageChange={(n) => {
                    setLivePerPage(n);
                    setLivePage(1);
                  }}
                  loading={loading}
                  itemLabel="events"
                />
              </div>
            )}

            {/* 5. AI USAGE */}
            {activeTab === "ai_usage" && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-4 rounded-xl border border-slate-800 bg-[#111624]">
                    <div className="text-slate-400">Image Generations</div>
                    <div className="text-lg font-bold font-mono text-white mt-1">
                      {aiUsage?.imageStats?.total ?? 0} total ({aiUsage?.imageStats?.completed ?? 0} ok / {aiUsage?.imageStats?.failed ?? 0} fail)
                    </div>
                  </div>
                  <div className="p-4 rounded-xl border border-slate-800 bg-[#111624]">
                    <div className="text-slate-400">Provider-Reported Tokens</div>
                    <div className="text-lg font-bold font-mono text-cyan-300 mt-1">
                      {aiUsage?.tokenMetrics?.available ? aiUsage.tokenMetrics.totalTokens : "Not reported"}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl border border-slate-800 bg-[#111624]">
                    <div className="text-slate-400">Estimated Cost</div>
                    <div className="text-lg font-bold font-mono text-emerald-300 mt-1">
                      ${(aiUsage?.tokenMetrics?.estimatedCostUsd ?? 0).toFixed(4)}
                    </div>
                  </div>
                </div>
                <MiniBarChart
                  title="Model-Wise AI Requests"
                  data={aiUsage?.models || []}
                  labelKey="model"
                  valueKey="requests"
                  accentClass="bg-amber-500"
                />
              </div>
            )}

            {/* 5b. IMAGE GENERATIONS */}
            {activeTab === "image_generations" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 flex-1">
                    {[
                      { label: "Total Generations", val: imageGenerations?.summary?.total ?? 0, color: "text-white" },
                      { label: "Completed", val: imageGenerations?.summary?.completed ?? 0, color: "text-emerald-400" },
                      { label: "Failed", val: imageGenerations?.summary?.failed ?? 0, color: "text-rose-400" },
                      { label: "Pending", val: imageGenerations?.summary?.pending ?? 0, color: "text-amber-400" },
                    ].map((card, i) => (
                      <div key={i} className="p-3.5 rounded-xl border border-slate-800 bg-[#111624]">
                        <div className="text-[11px] text-slate-400">{card.label}</div>
                        <div className={`text-lg font-bold font-mono mt-1 ${card.color}`}>{card.val}</div>
                      </div>
                    ))}
                  </div>
                  <select
                    value={imageStatusFilter}
                    onChange={(e) => {
                      setImagePage(1);
                      setImageStatusFilter(e.target.value);
                    }}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
                  >
                    <option value="all">All Statuses</option>
                    <option value="completed">Completed</option>
                    <option value="failed">Failed</option>
                    <option value="pending">Pending</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <MiniBarChart
                    title="Generations by User"
                    data={imageGenerations?.byUser || []}
                    labelKey="userLabel"
                    valueKey="count"
                    accentClass="bg-pink-500"
                  />
                  <MiniBarChart
                    title="Generations by Model"
                    data={imageGenerations?.byModel || []}
                    labelKey="model"
                    valueKey="count"
                    accentClass="bg-violet-500"
                  />
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#111624] overflow-x-auto text-xs">
                  <table className="w-full text-left">
                    <thead className="bg-slate-900/80 text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="p-3">ID</th>
                        <th className="p-3">User</th>
                        <th className="p-3">Model</th>
                        <th className="p-3">Status</th>
                        <th className="p-3">Created At</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                      {(imageGenerations?.generations || []).map((g: any) => (
                        <tr key={g.id}>
                          <td className="p-3 text-cyan-300">#{g.id}</td>
                          <td className="p-3 text-slate-300">{g.ownerEmail}</td>
                          <td className="p-3 text-slate-400">{g.model}</td>
                          <td className="p-3">
                            <span className={g.status === "completed" ? "text-emerald-400" : g.status === "failed" ? "text-rose-400" : "text-amber-400"}>
                              {g.status}
                            </span>
                          </td>
                          <td className="p-3 text-slate-400">{g.createdAt ? new Date(g.createdAt).toLocaleString() : "—"}</td>
                        </tr>
                      ))}
                      {(imageGenerations?.generations || []).length === 0 && (
                        <tr>
                          <td colSpan={5} className="p-6 text-center text-slate-500">
                            No image generation records found.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <DataPagination
                  currentPage={imagePage}
                  totalPages={Number(imageGenerations?.pagination?.totalPages ?? 1)}
                  totalRecords={Number(imageGenerations?.pagination?.totalRecords ?? imageGenerations?.total ?? 0)}
                  perPage={imagePerPage}
                  onPageChange={setImagePage}
                  onPerPageChange={(n) => {
                    setImagePerPage(n);
                    setImagePage(1);
                  }}
                  loading={loading}
                  itemLabel="images"
                />
              </div>
            )}

            {/* 6. FEATURE ANALYTICS */}
            {activeTab === "feature_analytics" && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-4 rounded-xl border border-slate-800 bg-[#111624]">
                    <div className="text-slate-400">Most Popular Feature</div>
                    <div className="text-base font-bold text-emerald-400 mt-1">
                      {featureAnalytics?.mostPopular?.feature || "—"} ({featureAnalytics?.mostPopular?.totalUsage ?? 0})
                    </div>
                  </div>
                  <div className="p-4 rounded-xl border border-slate-800 bg-[#111624]">
                    <div className="text-slate-400">Least Used Feature</div>
                    <div className="text-base font-bold text-amber-400 mt-1">
                      {featureAnalytics?.leastUsed?.feature || "—"} ({featureAnalytics?.leastUsed?.totalUsage ?? 0})
                    </div>
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#111624] overflow-x-auto text-xs">
                  <table className="w-full text-left">
                    <thead className="bg-slate-900/80 text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="p-3">Feature</th>
                        <th className="p-3">Total Usage</th>
                        <th className="p-3">Unique Users</th>
                        <th className="p-3">Daily</th>
                        <th className="p-3">Monthly</th>
                        <th className="p-3">Failures</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                      {(featureAnalytics?.features || []).map((f: any) => (
                        <tr key={f.feature}>
                          <td className="p-3 text-white font-semibold">{f.feature}</td>
                          <td className="p-3 text-cyan-300">{f.totalUsage}</td>
                          <td className="p-3 text-emerald-300">{f.uniqueUsers}</td>
                          <td className="p-3 text-slate-300">{f.dailyUsage}</td>
                          <td className="p-3 text-slate-300">{f.monthlyUsage}</td>
                          <td className="p-3 text-rose-400">{f.failedCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <DataPagination
                  currentPage={featurePage}
                  totalPages={Number(featureAnalytics?.pagination?.totalPages ?? 1)}
                  totalRecords={Number(featureAnalytics?.pagination?.totalRecords ?? (featureAnalytics?.features || []).length)}
                  perPage={featurePerPage}
                  onPageChange={setFeaturePage}
                  onPerPageChange={(n) => {
                    setFeaturePerPage(n);
                    setFeaturePage(1);
                  }}
                  loading={loading}
                  itemLabel="features"
                />
              </div>
            )}

            {/* 7. CONVERSATIONS METADATA */}
            {activeTab === "conversations_meta" && (
              <div className="space-y-3">
                <p className="text-xs text-slate-400">
                  Privacy-minimized metadata view ({conversationsMeta.total} total conversations). Private message contents are not exposed.
                </p>
                <div className="rounded-xl border border-slate-800 bg-[#111624] overflow-x-auto text-xs">
                  <table className="w-full text-left">
                    <thead className="bg-slate-900/80 text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="p-3">Conversation ID</th>
                        <th className="p-3">Owner</th>
                        <th className="p-3">Messages</th>
                        <th className="p-3">Updated</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                      {(conversationsMeta.conversations || []).map((c: any) => (
                        <tr key={c.id}>
                          <td className="p-3 text-cyan-300">{c.id}</td>
                          <td className="p-3 text-slate-300">{c.ownerEmail}</td>
                          <td className="p-3 text-white">{c.messageCount}</td>
                          <td className="p-3 text-slate-400">{new Date(c.updatedAt).toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <DataPagination
                  currentPage={convPage}
                  totalPages={Number(conversationsMeta?.pagination?.totalPages ?? 1)}
                  totalRecords={Number(conversationsMeta?.pagination?.totalRecords ?? conversationsMeta?.total ?? 0)}
                  perPage={convPerPage}
                  onPageChange={setConvPage}
                  onPerPageChange={(n) => {
                    setConvPerPage(n);
                    setConvPage(1);
                  }}
                  loading={loading}
                  itemLabel="conversations"
                />
              </div>
            )}

            {/* 8. STORAGE STATS */}
            {activeTab === "storage_stats" && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-4 rounded-xl border border-slate-800 bg-[#111624]">
                    <div className="text-slate-400">Uploaded Files</div>
                    <div className="text-lg font-bold font-mono text-white mt-1">{storageStats?.files?.count ?? 0}</div>
                  </div>
                  <div className="p-4 rounded-xl border border-slate-800 bg-[#111624]">
                    <div className="text-slate-400">Total Uploaded Bytes</div>
                    <div className="text-lg font-bold font-mono text-cyan-300 mt-1">
                      {formatBytes(storageStats?.files?.totalBytes ?? 0)}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl border border-slate-800 bg-[#111624]">
                    <div className="text-slate-400">Generated Images</div>
                    <div className="text-lg font-bold font-mono text-pink-300 mt-1">{storageStats?.images?.count ?? 0}</div>
                  </div>
                </div>
                <MiniBarChart
                  title="Uploaded Files by MIME Type"
                  data={storageStats?.byMime || []}
                  labelKey="mimeType"
                  valueKey="count"
                  accentClass="bg-blue-500"
                />
                <div className="rounded-xl border border-slate-800 bg-[#111624] overflow-x-auto text-xs">
                  <table className="w-full text-left">
                    <thead className="bg-slate-900/80 text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="p-3">File Name</th>
                        <th className="p-3">Owner</th>
                        <th className="p-3">MIME Type</th>
                        <th className="p-3">Size</th>
                        <th className="p-3">Uploaded</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                      {(storageStats?.recentFiles || []).map((f: any) => (
                        <tr key={f.id}>
                          <td className="p-3 text-white">{f.fileName}</td>
                          <td className="p-3 text-slate-300">{f.ownerEmail}</td>
                          <td className="p-3 text-cyan-300">{f.mimeType}</td>
                          <td className="p-3 text-slate-300">{formatBytes(f.fileSize || 0)}</td>
                          <td className="p-3 text-slate-400">{f.createdAt ? new Date(f.createdAt).toLocaleString() : "—"}</td>
                        </tr>
                      ))}
                      {(storageStats?.recentFiles || []).length === 0 && (
                        <tr>
                          <td colSpan={5} className="p-6 text-center text-slate-500">No uploaded files found.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <DataPagination
                  currentPage={storagePage}
                  totalPages={Number(storageStats?.pagination?.totalPages ?? 1)}
                  totalRecords={Number(storageStats?.pagination?.totalRecords ?? storageStats?.files?.count ?? 0)}
                  perPage={storagePerPage}
                  onPageChange={setStoragePage}
                  onPerPageChange={(n) => {
                    setStoragePerPage(n);
                    setStoragePage(1);
                  }}
                  loading={loading}
                  itemLabel="files"
                />
              </div>
            )}

            {/* 9. SECURITY & LOGIN HISTORY */}
            {activeTab === "security_logins" && (
              <div className="space-y-5">
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Login History ({loginTotal})
                  </h3>
                  <div className="rounded-xl border border-slate-800 bg-[#111624] overflow-x-auto text-xs">
                    <table className="w-full text-left">
                      <thead className="bg-slate-900/80 text-slate-400 border-b border-slate-800">
                        <tr>
                          <th className="p-3">Time</th>
                          <th className="p-3">Email</th>
                          <th className="p-3">Outcome</th>
                          <th className="p-3">Reason</th>
                          <th className="p-3">IP</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                        {loginHistory.map((item, idx) => (
                          <tr key={item.id || idx}>
                            <td className="p-3 text-slate-400">{new Date(item.createdAt).toLocaleString()}</td>
                            <td className="p-3 text-white">{item.email}</td>
                            <td className="p-3">
                              <span className={item.success ? "text-emerald-400" : "text-rose-400"}>
                                {item.success ? "Success" : "Failed"}
                              </span>
                            </td>
                            <td className="p-3 text-slate-400">{item.failureReason || "—"}</td>
                            <td className="p-3 text-slate-500">{item.ipAddress || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <DataPagination
                    currentPage={loginPage}
                    totalPages={loginTotalPages}
                    totalRecords={loginTotal}
                    perPage={loginPerPage}
                    onPageChange={setLoginPage}
                    onPerPageChange={(n) => {
                      setLoginPerPage(n);
                      setLoginPage(1);
                    }}
                    loading={loading}
                    itemLabel="logins"
                  />
                </div>

                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Security Events ({secTotal})
                  </h3>
                  <div className="rounded-xl border border-slate-800 bg-[#111624] overflow-x-auto text-xs">
                    <table className="w-full text-left">
                      <thead className="bg-slate-900/80 text-slate-400 border-b border-slate-800">
                        <tr>
                          <th className="p-3">Time</th>
                          <th className="p-3">Event</th>
                          <th className="p-3">User ID</th>
                          <th className="p-3">IP</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                        {securityLogs.map((log, idx) => (
                          <tr key={log.id || idx}>
                            <td className="p-3 text-slate-400">{new Date(log.createdAt).toLocaleString()}</td>
                            <td className="p-3 text-amber-300 font-semibold">{log.action || log.eventType}</td>
                            <td className="p-3 text-slate-300">{log.actorUserId || log.userId || "—"}</td>
                            <td className="p-3 text-slate-500">{log.ipAddress || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <DataPagination
                    currentPage={secPage}
                    totalPages={secTotalPages}
                    totalRecords={secTotal}
                    perPage={secPerPage}
                    onPageChange={setSecPage}
                    onPerPageChange={(n) => {
                      setSecPerPage(n);
                      setSecPage(1);
                    }}
                    loading={loading}
                    itemLabel="security events"
                  />
                </div>
              </div>
            )}

            {/* 10. ROLES & PERMISSIONS */}
            {activeTab === "roles" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {rolesData.map((r) => (
                  <div key={r.id} className="p-4 rounded-xl border border-slate-800 bg-[#111624] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-white capitalize">{r.name}</span>
                      <span className="text-[11px] font-mono text-slate-400">{r.permissions.length} permissions</span>
                    </div>
                    <p className="text-xs text-slate-400">{r.description}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {r.permissions.map((p: string) => (
                        <span
                          key={p}
                          className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-cyan-300"
                        >
                          {p}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* 11. SYSTEM HEALTH */}
            {activeTab === "health" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Component Health & Diagnostic Probes{" "}
                    <span className={`ml-2 ${getHealthColorClass(overallHealth)}`}>• Overall: {overallHealth}</span>
                  </h3>
                  {lastCheckedAt && (
                    <span className="text-xs text-slate-400">
                      Last checked: {new Date(lastCheckedAt).toLocaleTimeString()}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {Object.entries(healthChecks).map(([key, val]: any) => (
                    <div key={key} className="p-4 rounded-xl border border-slate-800 bg-[#111624] space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-white capitalize">
                          {key.replace(/([A-Z])/g, " $1")}
                        </span>
                        <span className={`flex items-center gap-1.5 text-xs font-semibold ${getHealthColorClass(val.status)}`}>
                          {renderHealthIcon(val.status)}
                          {val.status || "Unknown"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400">{val.details}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 12. AUDIT LOGS */}
            {activeTab === "audit" && (
              <div className="space-y-3">
                <div className="rounded-xl border border-slate-800 bg-[#111624] overflow-x-auto text-xs">
                  <table className="w-full text-left">
                    <thead className="bg-slate-900/80 text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="p-3">Timestamp</th>
                        <th className="p-3">Action</th>
                        <th className="p-3">Target</th>
                        <th className="p-3">IP</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                      {auditLogs.map((log, idx) => (
                        <tr key={log.id || idx}>
                          <td className="p-3 text-slate-400">{new Date(log.timestamp).toLocaleString()}</td>
                          <td className="p-3 text-cyan-400 font-semibold">{log.action}</td>
                          <td className="p-3 text-slate-300">
                            {log.targetType}: {log.targetId}
                          </td>
                          <td className="p-3 text-slate-500">{log.ip}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <DataPagination
                  currentPage={auditPage}
                  totalPages={auditTotalPages}
                  totalRecords={auditTotal}
                  perPage={auditPerPage}
                  onPageChange={setAuditPage}
                  onPerPageChange={(n) => {
                    setAuditPerPage(n);
                    setAuditPage(1);
                  }}
                  loading={loading}
                  itemLabel="audit logs"
                />
              </div>
            )}

            {/* 13. SETTINGS & PRIVACY NOTICE */}
            {activeTab === "settings" && (
              <form onSubmit={handleSaveSettings} className="space-y-4 max-w-xl">
                <div className="p-4 rounded-xl border border-slate-800 bg-[#111624] space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Telemetry & Retention Configuration
                  </h3>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      Activity Log Retention (days, minimum 7)
                    </label>
                    <input
                      type="number"
                      min={7}
                      value={retentionDaysInput}
                      onChange={(e) => setRetentionDaysInput(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      Online Presence Window (seconds, minimum 60)
                    </label>
                    <input
                      type="number"
                      min={60}
                      value={onlineWindowInput}
                      onChange={(e) => setOnlineWindowInput(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
                    />
                  </div>
                  <button
                    type="submit"
                    className="rounded-lg bg-amber-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-amber-500 cursor-pointer"
                  >
                    Save Admin Settings
                  </button>
                </div>

                <div className="p-4 rounded-xl border border-slate-800 bg-[#111624] space-y-2 text-xs text-slate-400">
                  <h4 className="font-semibold text-white">Privacy & Data Minimization Notice</h4>
                  <p>
                    ZyroChat records operational events (registrations, logins, feature usage, resource counts, error categories) for security and platform analytics. Passwords, OTPs, session cookies, API keys, and private chat message contents are excluded from analytics telemetry.
                  </p>
                  <p className="text-[11px] font-mono text-slate-500">
                    Active config keys: {Object.keys(adminSettings).join(", ") || "defaults"}
                  </p>
                </div>
              </form>
            )}
          </div>
        </div>

        {/* Destructive Action Confirmation Dialog */}
        {confirmAction && (
          <div className="fixed inset-0 z-[999] flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-[#131826] p-5 space-y-4 shadow-2xl">
              <h3 className="text-sm font-semibold text-white">{confirmAction.title}</h3>
              <p className="text-xs text-slate-300">{confirmAction.message}</p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const fn = confirmAction.onConfirm;
                    setConfirmAction(null);
                    await fn();
                  }}
                  className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500 cursor-pointer"
                >
                  Confirm
                </button>
              </div>
            </div>
          </div>
        )}
    </div>
  );

  if (variant === "page") {
    return shellContent;
  }

  return createPortal(
    <div
      className="fixed inset-0 z-modal-backdrop flex items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-md"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.97 }}
        role="dialog"
        aria-modal="true"
        aria-label="Enterprise Admin Dashboard"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-7xl"
      >
        {shellContent}
      </motion.div>
    </div>,
    document.body
  );
}
