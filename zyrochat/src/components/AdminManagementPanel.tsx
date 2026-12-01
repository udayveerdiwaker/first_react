import { useState, useEffect, useCallback, type FormEvent } from "react";
import {
  UserPlus,
  Search,
  ShieldCheck,
  KeyRound,
  Edit3,
  Eye,
  Lock,
  Power,
  Trash2,
  LogOut,
  X,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Mail,
} from "lucide-react";
import { getBackendUrl } from "../utils/backendUrl";
import { authFetch } from "../utils/csrf";
import { useAuth } from "../context/AuthContext";
import { useNotification } from "../context/NotificationContext";
import DataPagination from "./common/DataPagination";

interface PermissionOption {
  id: string;
  key: string;
  description: string;
}

interface AdminAccount {
  id: string;
  name: string;
  email: string;
  role: string;
  roles?: string[];
  permissions: string[];
  status: string;
  emailVerifiedAt: number | null;
  lastLoginAt: number | null;
  lastSeenAt: number | null;
  isOnline?: boolean;
  activeSessions: number;
  createdAt: number | null;
}

const DEFAULT_ADMIN_PERMISSIONS = [
  "chat.read",
  "chat.create",
  "chat.delete",
  "files.upload",
  "files.read",
  "workspace.manage",
  "profile.update",
  "users.manage",
  "security.logs.read",
  "analytics.read",
  "system.health.read",
];

export default function AdminManagementPanel() {
  const { user: currentUser } = useAuth();
  const { confirm } = useNotification();
  const BACKEND_URL = getBackendUrl();

  const [summary, setSummary] = useState({
    totalAdmins: 0,
    activeAdmins: 0,
    inactiveAdmins: 0,
    suspendedAdmins: 0,
    recentlyLoggedInAdmins: 0,
  });
  const [admins, setAdmins] = useState<AdminAccount[]>([]);
  const [allPermissions, setAllPermissions] = useState<PermissionOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<{ type: "error" | "success"; text: string } | null>(null);

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [adminPage, setAdminPage] = useState(1);
  const [adminPerPage, setAdminPerPage] = useState(10);
  const [adminTotal, setAdminTotal] = useState(0);
  const [adminTotalPages, setAdminTotalPages] = useState(1);

  // Create Admin Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newConfirmPassword, setNewConfirmPassword] = useState("");
  const [newRole, setNewRole] = useState<"admin" | "super_admin">("admin");
  const [newStatus, setNewStatus] = useState<"active" | "disabled" | "pending_verification">("active");
  const [newPermissions, setNewPermissions] = useState<string[]>(DEFAULT_ADMIN_PERMISSIONS);
  const [sendVerifyEmail, setSendVerifyEmail] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Action Modals
  const [viewAdmin, setViewAdmin] = useState<AdminAccount | null>(null);
  const [editAdmin, setEditAdmin] = useState<AdminAccount | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [permAdmin, setPermAdmin] = useState<AdminAccount | null>(null);
  const [permSelection, setPermSelection] = useState<string[]>([]);
  const [resetAdmin, setResetAdmin] = useState<AdminAccount | null>(null);
  const [resetPass, setResetPass] = useState("");
  const [resetConfirmPass, setResetConfirmPass] = useState("");

  // Invite Admin Modal & List
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invName, setInvName] = useState("");
  const [invEmail, setInvEmail] = useState("");
  const [invRole, setInvRole] = useState<"admin" | "super_admin">("admin");
  const [invPermissions, setInvPermissions] = useState<string[]>(DEFAULT_ADMIN_PERMISSIONS);
  const [invHours, setInvHours] = useState("48");
  const [invitations, setInvitations] = useState<any[]>([]);
  const [invPage, setInvPage] = useState(1);
  const [invPerPage, setInvPerPage] = useState(10);
  const [invTotal, setInvTotal] = useState(0);
  const [invTotalPages, setInvTotalPages] = useState(1);

  const loadAdmins = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        q: search,
        role: roleFilter,
        status: statusFilter,
        page: String(adminPage),
        limit: String(adminPerPage),
      });
      const invQs = new URLSearchParams({
        page: String(invPage),
        limit: String(invPerPage),
      });
      const [res, invRes] = await Promise.all([
        authFetch(`${BACKEND_URL}/api/admin/admins?${qs.toString()}`),
        authFetch(`${BACKEND_URL}/api/admin/invitations?${invQs.toString()}`),
      ]);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ type: "error", text: data?.error || "Failed to load admin accounts." });
        return;
      }
      setSummary(data.summary || summary);
      setAdmins(data.admins || []);
      setAdminTotal(Number(data.pagination?.totalRecords ?? data.total ?? 0));
      setAdminTotalPages(Number(data.pagination?.totalPages ?? 1));
      setAllPermissions(data.allPermissions || []);
      if (invRes.ok) {
        const invData = await invRes.json().catch(() => ({}));
        setInvitations(invData.invitations || []);
        setInvTotal(Number(invData.pagination?.totalRecords ?? (invData.invitations || []).length));
        setInvTotalPages(Number(invData.pagination?.totalPages ?? 1));
      }
    } catch {
      setBanner({ type: "error", text: "Network error loading admin accounts." });
    } finally {
      setLoading(false);
    }
  }, [BACKEND_URL, search, roleFilter, statusFilter, adminPage, adminPerPage, invPage, invPerPage]);

  useEffect(() => {
    void loadAdmins();
  }, [loadAdmins]);

  const handleCreateAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setBanner(null);
    if (newPassword !== newConfirmPassword) {
      setBanner({ type: "error", text: "Password and confirmation password do not match." });
      return;
    }
    setSubmitting(true);
    try {
      const res = await authFetch(`${BACKEND_URL}/api/admin/admins`, {
        method: "POST",
        body: JSON.stringify({
          name: newName.trim(),
          email: newEmail.trim(),
          password: newPassword,
          confirmPassword: newConfirmPassword,
          role: newRole,
          status: newStatus,
          permissions: newRole === "super_admin" ? [] : newPermissions,
          sendVerificationEmail: sendVerifyEmail,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ type: "error", text: data?.error || "Failed to create admin account." });
        return;
      }
      setBanner({ type: "success", text: `Created ${data.admin?.role} account for ${data.admin?.email}.` });
      setCreateOpen(false);
      setNewName("");
      setNewEmail("");
      setNewPassword("");
      setNewConfirmPassword("");
      setNewRole("admin");
      setNewStatus("active");
      setNewPermissions(DEFAULT_ADMIN_PERMISSIONS);
      setSendVerifyEmail(false);
      await loadAdmins();
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!editAdmin) return;
    setSubmitting(true);
    try {
      const res = await authFetch(`${BACKEND_URL}/api/admin/admins/${editAdmin.id}`, {
        method: "PUT",
        body: JSON.stringify({ name: editName.trim(), email: editEmail.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ type: "error", text: data?.error || "Failed to update admin profile." });
        return;
      }
      setBanner({ type: "success", text: `Updated profile for ${data.admin?.email}.` });
      setEditAdmin(null);
      await loadAdmins();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSavePermissions = async () => {
    if (!permAdmin) return;
    setSubmitting(true);
    try {
      const res = await authFetch(`${BACKEND_URL}/api/admin/admins/${permAdmin.id}/permissions`, {
        method: "PUT",
        body: JSON.stringify({ permissions: permSelection }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ type: "error", text: data?.error || "Failed to update permissions." });
        return;
      }
      setBanner({ type: "success", text: `Updated permissions for ${permAdmin.email}.` });
      setPermAdmin(null);
      await loadAdmins();
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetAdmin) return;
    if (resetPass !== resetConfirmPass) {
      setBanner({ type: "error", text: "Passwords do not match." });
      return;
    }
    setSubmitting(true);
    try {
      const res = await authFetch(`${BACKEND_URL}/api/admin/admins/${resetAdmin.id}/reset-password`, {
        method: "POST",
        body: JSON.stringify({ password: resetPass, confirmPassword: resetConfirmPass }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ type: "error", text: data?.error || "Failed to reset password." });
        return;
      }
      setBanner({ type: "success", text: `Password reset and sessions revoked for ${resetAdmin.email}.` });
      setResetAdmin(null);
      setResetPass("");
      setResetConfirmPass("");
      await loadAdmins();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendInvite = async (e: FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setSubmitting(true);
    try {
      const res = await authFetch(`${BACKEND_URL}/api/admin/invitations`, {
        method: "POST",
        body: JSON.stringify({
          name: invName.trim(),
          email: invEmail.trim(),
          role: invRole,
          permissions: invRole === "super_admin" ? [] : invPermissions,
          expiresHours: Number(invHours) || 48,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ type: "error", text: data?.error || "Failed to send invitation." });
        return;
      }
      setBanner({
        type: "success",
        text: data.emailDelivered
          ? `Invitation email sent to ${invEmail.trim()}.`
          : `Invitation created for ${invEmail.trim()} (SMTP delivery: ${data.emailMode || "check server email config"}).`,
      });
      setInviteOpen(false);
      setInvName("");
      setInvEmail("");
      setInvRole("admin");
      setInvPermissions(DEFAULT_ADMIN_PERMISSIONS);
      await loadAdmins();
    } finally {
      setSubmitting(false);
    }
  };

  const runQuickAction = async (url: string, method = "POST", body?: Record<string, any>, successMsg?: string) => {
    setBanner(null);
    const res = await authFetch(url, {
      method,
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBanner({ type: "error", text: data?.error || "Action failed." });
      return;
    }
    if (successMsg) setBanner({ type: "success", text: successMsg });
    await loadAdmins();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-white">Multi-Admin & Super Admin Management</h3>
          <p className="text-xs text-slate-400">
            Create administrator accounts, assign RBAC roles & granular permissions, and manage admin sessions.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setInviteOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/20 cursor-pointer"
          >
            <Mail size={14} />
            Invite Admin
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-500 cursor-pointer"
          >
            <UserPlus size={14} />
            Create Admin
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
            banner.type === "error"
              ? "border-rose-500/30 bg-rose-500/10 text-rose-300"
              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
          }`}
        >
          {banner.type === "error" ? <AlertCircle size={14} /> : <CheckCircle2 size={14} />}
          <span className="flex-1">{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="text-slate-400 hover:text-white cursor-pointer">
            <X size={13} />
          </button>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: "Total Admins", val: summary.totalAdmins, color: "text-white" },
          { label: "Active Admins", val: summary.activeAdmins, color: "text-emerald-400" },
          { label: "Inactive Admins", val: summary.inactiveAdmins, color: "text-amber-300" },
          { label: "Suspended Admins", val: summary.suspendedAdmins, color: "text-rose-400" },
          { label: "Logged In (24h)", val: summary.recentlyLoggedInAdmins, color: "text-cyan-400" },
        ].map((c, idx) => (
          <div key={idx} className="p-3.5 rounded-xl border border-slate-800 bg-[#111624]">
            <div className="text-[11px] text-slate-400">{c.label}</div>
            <div className={`text-lg font-bold font-mono mt-1 ${c.color}`}>{c.val}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            placeholder="Search admins by name or email..."
            value={search}
            onChange={(e) => {
              setAdminPage(1);
              setSearch(e.target.value);
            }}
            className="w-full rounded-lg border border-slate-700 bg-slate-900 pl-9 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => {
            setAdminPage(1);
            setRoleFilter(e.target.value);
          }}
          className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
        >
          <option value="all">All Admin Roles</option>
          <option value="super_admin">Super Admin</option>
          <option value="admin">Admin</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => {
            setAdminPage(1);
            setStatusFilter(e.target.value);
          }}
          className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="disabled">Inactive / Disabled</option>
          <option value="suspended">Suspended</option>
        </select>
        {loading && <Loader2 size={15} className="animate-spin text-amber-400" />}
      </div>

      {/* Admin Table */}
      <div className="rounded-xl border border-slate-800 bg-[#111624] overflow-x-auto text-xs">
        <table className="w-full text-left">
          <thead className="bg-slate-900/80 text-slate-400 border-b border-slate-800">
            <tr>
              <th className="p-3">ID</th>
              <th className="p-3">Full Name</th>
              <th className="p-3">Email</th>
              <th className="p-3">Role</th>
              <th className="p-3">Status</th>
              <th className="p-3">Last Login</th>
              <th className="p-3">Created</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {admins.map((a) => {
              const isSelf = String(a.id) === String(currentUser?.id);
              return (
                <tr key={a.id} className="hover:bg-slate-800/30">
                  <td className="p-3 font-mono text-cyan-300">#{a.id}</td>
                  <td className="p-3 font-medium text-white">
                    {a.name}
                    {isSelf && (
                      <span className="ml-1.5 rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] text-cyan-300">
                        You
                      </span>
                    )}
                  </td>
                  <td className="p-3 text-slate-300 font-mono text-[11px]">{a.email}</td>
                  <td className="p-3">
                    <select
                      value={a.role}
                      disabled={isSelf}
                      onChange={async (e) => {
                        const nextRole = e.target.value;
                        const ok = await confirm({
                          title: "Change Administrator Role",
                          message: `Change role for ${a.email} to '${nextRole}'?`,
                          confirmLabel: "Change Role",
                          variant: "warning",
                        });
                        if (ok) {
                          void runQuickAction(
                            `${BACKEND_URL}/api/admin/admins/${a.id}/role`,
                            "PUT",
                            { role: nextRole },
                            `Role updated to ${nextRole} for ${a.email}.`
                          );
                        }
                      }}
                      className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-mono text-amber-300 disabled:opacity-60"
                    >
                      <option value="super_admin">super_admin</option>
                      <option value="admin">admin</option>
                      <option value="user">user (demote)</option>
                    </select>
                  </td>
                  <td className="p-3">
                    <span
                      className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                        a.status === "active"
                          ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                          : a.status === "suspended"
                          ? "bg-rose-500/10 text-rose-400 border-rose-500/20"
                          : "bg-amber-500/10 text-amber-300 border-amber-500/20"
                      }`}
                    >
                      {a.status}
                    </span>
                  </td>
                  <td className="p-3 text-[11px] text-slate-400">
                    {a.lastLoginAt ? new Date(a.lastLoginAt).toLocaleString() : "Never"}
                  </td>
                  <td className="p-3 text-[11px] text-slate-400">
                    {a.createdAt ? new Date(a.createdAt).toLocaleDateString() : "—"}
                  </td>
                  <td className="p-3 text-right whitespace-nowrap space-x-1">
                    <button
                      type="button"
                      title="View details"
                      onClick={() => setViewAdmin(a)}
                      className="p-1.5 rounded border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                    >
                      <Eye size={12} />
                    </button>
                    <button
                      type="button"
                      title="Edit profile"
                      onClick={() => {
                        setEditAdmin(a);
                        setEditName(a.name);
                        setEditEmail(a.email);
                      }}
                      className="p-1.5 rounded border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                    >
                      <Edit3 size={12} />
                    </button>
                    {a.role !== "super_admin" && (
                      <button
                        type="button"
                        title="Manage permissions"
                        onClick={() => {
                          setPermAdmin(a);
                          setPermSelection(a.permissions || []);
                        }}
                        className="p-1.5 rounded border border-cyan-500/30 text-cyan-300 hover:bg-cyan-500/10 cursor-pointer"
                      >
                        <KeyRound size={12} />
                      </button>
                    )}
                    <button
                      type="button"
                      title="Reset password"
                      onClick={() => {
                        setResetAdmin(a);
                        setResetPass("");
                        setResetConfirmPass("");
                      }}
                      className="p-1.5 rounded border border-amber-500/30 text-amber-300 hover:bg-amber-500/10 cursor-pointer"
                    >
                      <Lock size={12} />
                    </button>
                    <button
                      type="button"
                      title="Revoke active sessions"
                      onClick={async () => {
                        const ok = await confirm({
                          title: "Revoke Active Sessions",
                          message: `Revoke all active sessions for ${a.email}?`,
                          confirmLabel: "Revoke Sessions",
                          variant: "warning",
                        });
                        if (ok) {
                          void runQuickAction(
                            `${BACKEND_URL}/api/admin/admins/${a.id}/revoke-sessions`,
                            "POST",
                            undefined,
                            `Revoked active sessions for ${a.email}.`
                          );
                        }
                      }}
                      className="p-1.5 rounded border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                    >
                      <LogOut size={12} />
                    </button>
                    {!isSelf && (
                      <>
                        <button
                          type="button"
                          title={a.status === "active" ? "Suspend / Deactivate" : "Activate"}
                          onClick={async () => {
                            const nextStatus = a.status === "active" ? "suspended" : "active";
                            const ok = await confirm({
                              title: nextStatus === "suspended" ? "Suspend Admin Account" : "Activate Admin Account",
                              message: `Set ${a.email} status to '${nextStatus}'?`,
                              confirmLabel: nextStatus === "suspended" ? "Suspend" : "Activate",
                              variant: nextStatus === "suspended" ? "danger" : "primary",
                            });
                            if (ok) {
                              void runQuickAction(
                                `${BACKEND_URL}/api/admin/admins/${a.id}/status`,
                                "POST",
                                { status: nextStatus },
                                `Status set to ${nextStatus} for ${a.email}.`
                              );
                            }
                          }}
                          className={`p-1.5 rounded border cursor-pointer ${
                            a.status === "active"
                              ? "border-rose-500/30 text-rose-300 hover:bg-rose-500/10"
                              : "border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/10"
                          }`}
                        >
                          <Power size={12} />
                        </button>
                        <button
                          type="button"
                          title="Archive / Delete admin"
                          onClick={async () => {
                            const ok = await confirm({
                              title: "Archive Administrator Account",
                              message: `Archive admin account ${a.email}? This revokes active sessions and disables login.`,
                              confirmLabel: "Archive Admin",
                              variant: "danger",
                            });
                            if (ok) {
                              void runQuickAction(
                                `${BACKEND_URL}/api/admin/admins/${a.id}`,
                                "DELETE",
                                undefined,
                                `Archived admin account ${a.email}.`
                              );
                            }
                          }}
                          className="p-1.5 rounded border border-rose-500/30 text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 size={12} />
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
            {admins.length === 0 && (
              <tr>
                <td colSpan={8} className="p-6 text-center text-slate-500">
                  No administrator accounts matched the current filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <DataPagination
        currentPage={adminPage}
        totalPages={adminTotalPages}
        totalRecords={adminTotal}
        perPage={adminPerPage}
        onPageChange={setAdminPage}
        onPerPageChange={(n) => {
          setAdminPerPage(n);
          setAdminPage(1);
        }}
        loading={loading}
        itemLabel="admins"
      />

      {/* Admin Invitations Table */}
      {invitations.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Admin Invitations ({invitations.length})
          </h4>
          <div className="rounded-xl border border-slate-800 bg-[#111624] overflow-x-auto text-xs">
            <table className="w-full text-left">
              <thead className="bg-slate-900/80 text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="p-3">Invitee</th>
                  <th className="p-3">Role</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Expires</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {invitations.map((inv) => (
                  <tr key={inv.id}>
                    <td className="p-3">
                      <div className="text-white font-medium">{inv.name}</div>
                      <div className="text-[11px] font-mono text-slate-400">{inv.email}</div>
                    </td>
                    <td className="p-3 font-mono text-[11px] text-amber-300">{inv.roleName}</td>
                    <td className="p-3">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          inv.status === "accepted"
                            ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                            : inv.status === "pending"
                            ? "bg-cyan-500/10 text-cyan-300 border-cyan-500/20"
                            : "bg-slate-800 text-slate-400 border-slate-700"
                        }`}
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td className="p-3 text-[11px] text-slate-400">
                      {inv.expiresAt ? new Date(inv.expiresAt).toLocaleString() : "—"}
                    </td>
                    <td className="p-3 text-right">
                      {inv.status === "pending" && (
                        <button
                          type="button"
                          onClick={() =>
                            void runQuickAction(
                              `${BACKEND_URL}/api/admin/invitations/${inv.id}/revoke`,
                              "POST",
                              undefined,
                              `Revoked invitation for ${inv.email}.`
                            )
                          }
                          className="rounded border border-rose-500/30 px-2.5 py-1 text-[11px] text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                        >
                          Revoke
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <DataPagination
            currentPage={invPage}
            totalPages={invTotalPages}
            totalRecords={invTotal}
            perPage={invPerPage}
            onPageChange={setInvPage}
            onPerPageChange={(n) => {
              setInvPerPage(n);
              setInvPage(1);
            }}
            loading={loading}
            itemLabel="invitations"
          />
        </div>
      )}

      {/* Invite Admin Modal */}
      {inviteOpen && (
        <div className="fixed inset-0 z-[999] flex items-center justify-center bg-black/75 p-4 overflow-y-auto">
          <form
            onSubmit={handleSendInvite}
            className="w-full max-w-lg rounded-2xl border border-slate-700 bg-[#131826] p-5 space-y-4 shadow-2xl my-auto text-xs"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Mail size={18} className="text-amber-400" />
                <h3 className="text-sm font-semibold text-white">Invite Administrator via Email</h3>
              </div>
              <button type="button" onClick={() => setInviteOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-300 mb-1">Full Name</label>
                <input type="text" required value={invName} onChange={(e) => setInvName(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white" />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Email Address</label>
                <input type="email" required value={invEmail} onChange={(e) => setInvEmail(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white" />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Admin Role</label>
                <select value={invRole} onChange={(e) => setInvRole(e.target.value as any)} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white">
                  <option value="admin">Admin</option>
                  <option value="super_admin">Super Admin</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Expires In (hours)</label>
                <input type="number" min={1} max={168} value={invHours} onChange={(e) => setInvHours(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white" />
              </div>
            </div>
            {invRole === "admin" && (
              <div className="space-y-1.5">
                <label className="block text-slate-300">Assigned Permissions</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 text-[11px]">
                  {allPermissions.map((p) => (
                    <label key={p.key} className="flex items-center gap-2 text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={invPermissions.includes(p.key)}
                        onChange={(e) => {
                          if (e.target.checked) setInvPermissions((prev) => [...prev, p.key]);
                          else setInvPermissions((prev) => prev.filter((k) => k !== p.key));
                        }}
                      />
                      <span className="font-mono">{p.key}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setInviteOpen(false)} className="rounded-lg border border-slate-700 px-3.5 py-2 text-slate-300 cursor-pointer">Cancel</button>
              <button type="submit" disabled={submitting} className="rounded-lg bg-amber-600 px-4 py-2 font-semibold text-white hover:bg-amber-500 disabled:opacity-50 cursor-pointer">
                {submitting ? "Sending..." : "Send Invitation"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create Admin Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-[999] flex items-center justify-center bg-black/75 p-4 overflow-y-auto">
          <form
            onSubmit={handleCreateAdmin}
            className="w-full max-w-lg rounded-2xl border border-slate-700 bg-[#131826] p-5 space-y-4 shadow-2xl my-auto"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck size={18} className="text-amber-400" />
                <h3 className="text-sm font-semibold text-white">Create Administrator Account</h3>
              </div>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-300 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Password</label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 8 chars, upper, lower, digit, symbol"
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Confirm Password</label>
                <input
                  type="password"
                  required
                  value={newConfirmPassword}
                  onChange={(e) => setNewConfirmPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Admin Role</label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as "admin" | "super_admin")}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                >
                  <option value="admin">Admin</option>
                  <option value="super_admin">Super Admin</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Account Status</label>
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as any)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                >
                  <option value="active">Active</option>
                  <option value="disabled">Inactive / Disabled</option>
                  <option value="pending_verification">Pending Verification</option>
                </select>
              </div>
            </div>

            {newRole === "admin" && (
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-300">Assigned Permissions</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 text-[11px]">
                  {allPermissions.map((p) => {
                    const checked = newPermissions.includes(p.key);
                    return (
                      <label key={p.key} className="flex items-center gap-2 text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) setNewPermissions((prev) => [...prev, p.key]);
                            else setNewPermissions((prev) => prev.filter((k) => k !== p.key));
                          }}
                        />
                        <span className="font-mono">{p.key}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={sendVerifyEmail}
                onChange={(e) => setSendVerifyEmail(e.target.checked)}
              />
              Send email verification link instead of activating immediately
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-50 cursor-pointer"
              >
                {submitting ? "Creating..." : "Create Admin Account"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* View Admin Modal */}
      {viewAdmin && (
        <div className="fixed inset-0 z-[999] flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#131826] p-5 space-y-3 shadow-2xl text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Admin Details (#{viewAdmin.id})</h3>
              <button type="button" onClick={() => setViewAdmin(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="space-y-1.5 text-slate-300">
              <div><span className="text-slate-500">Name:</span> {viewAdmin.name}</div>
              <div><span className="text-slate-500">Email:</span> <span className="font-mono">{viewAdmin.email}</span></div>
              <div><span className="text-slate-500">Role:</span> <span className="font-mono text-amber-300">{viewAdmin.role}</span></div>
              <div><span className="text-slate-500">Status:</span> {viewAdmin.status}</div>
              <div><span className="text-slate-500">Active Sessions:</span> {viewAdmin.activeSessions}</div>
              <div><span className="text-slate-500">Last Login:</span> {viewAdmin.lastLoginAt ? new Date(viewAdmin.lastLoginAt).toLocaleString() : "Never"}</div>
            </div>
            <div>
              <div className="text-slate-400 mb-1.5">Effective Permissions ({viewAdmin.permissions.length}):</div>
              <div className="flex flex-wrap gap-1">
                {viewAdmin.permissions.map((p) => (
                  <span key={p} className="rounded bg-slate-800 border border-slate-700 px-2 py-0.5 font-mono text-[10px] text-cyan-300">
                    {p}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Admin Modal */}
      {editAdmin && (
        <div className="fixed inset-0 z-[999] flex items-center justify-center bg-black/75 p-4">
          <form onSubmit={handleEditSave} className="w-full max-w-sm rounded-2xl border border-slate-700 bg-[#131826] p-5 space-y-4 shadow-2xl text-xs">
            <h3 className="text-sm font-semibold text-white">Edit Admin Profile (#{editAdmin.id})</h3>
            <div>
              <label className="block text-slate-300 mb-1">Full Name</label>
              <input type="text" required value={editName} onChange={(e) => setEditName(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white" />
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Email</label>
              <input type="email" required value={editEmail} onChange={(e) => setEditEmail(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditAdmin(null)} className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-300 cursor-pointer">Cancel</button>
              <button type="submit" disabled={submitting} className="rounded-lg bg-amber-600 px-3.5 py-1.5 font-semibold text-white cursor-pointer">Save</button>
            </div>
          </form>
        </div>
      )}

      {/* Manage Permissions Modal */}
      {permAdmin && (
        <div className="fixed inset-0 z-[999] flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#131826] p-5 space-y-4 shadow-2xl text-xs">
            <h3 className="text-sm font-semibold text-white">Manage Permissions: {permAdmin.email}</h3>
            <div className="space-y-1.5 max-h-60 overflow-y-auto rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              {allPermissions.map((p) => (
                <label key={p.key} className="flex items-start gap-2 text-slate-300 cursor-pointer py-0.5">
                  <input
                    type="checkbox"
                    checked={permSelection.includes(p.key)}
                    onChange={(e) => {
                      if (e.target.checked) setPermSelection((prev) => [...prev, p.key]);
                      else setPermSelection((prev) => prev.filter((k) => k !== p.key));
                    }}
                  />
                  <div>
                    <div className="font-mono text-white">{p.key}</div>
                    <div className="text-[10px] text-slate-500">{p.description}</div>
                  </div>
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPermAdmin(null)} className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-300 cursor-pointer">Cancel</button>
              <button type="button" disabled={submitting} onClick={handleSavePermissions} className="rounded-lg bg-amber-600 px-3.5 py-1.5 font-semibold text-white cursor-pointer">Save Permissions</button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetAdmin && (
        <div className="fixed inset-0 z-[999] flex items-center justify-center bg-black/75 p-4">
          <form onSubmit={handleResetPassword} className="w-full max-w-sm rounded-2xl border border-slate-700 bg-[#131826] p-5 space-y-4 shadow-2xl text-xs">
            <h3 className="text-sm font-semibold text-white">Reset Password: {resetAdmin.email}</h3>
            <div>
              <label className="block text-slate-300 mb-1">New Password</label>
              <input type="password" required value={resetPass} onChange={(e) => setResetPass(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white" />
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Confirm Password</label>
              <input type="password" required value={resetConfirmPass} onChange={(e) => setResetConfirmPass(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setResetAdmin(null)} className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-300 cursor-pointer">Cancel</button>
              <button type="submit" disabled={submitting} className="rounded-lg bg-amber-600 px-3.5 py-1.5 font-semibold text-white cursor-pointer">Reset Password</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
