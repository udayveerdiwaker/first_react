import { useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  X,
  User,
  Sparkles,
  Brain,
  BarChart3,
  ShieldCheck,
  Sliders,
  FolderKanban,
  BookOpen,
  Database,
  Globe,
  Image as ImageIcon,
  LogOut,
  LogIn,
  HelpCircle,
  FileText,
  Cookie,
  CheckCircle2,
  AlertTriangle,
  Pencil,
  Check,
  Trash2,
  Plus,
  KeyRound,
  Smartphone,
  Lock,
  MessageSquare,
  Loader2,
  RotateCcw,
  Sun,
  Moon,
  Mic,
  LayoutDashboard,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useGuestTrial } from "../context/GuestTrialContext";
import { useNotification } from "../context/NotificationContext";
import { useModalA11y } from "../hooks/useModalA11y";
import { getBackendUrl } from "../utils/backendUrl";
import { authFetch } from "../utils/csrf";
import {
  getProjects,
  getActiveProjectId,
  setActiveProjectId,
  getMemories,
  saveMemories,
  fetchMemoriesFromServer,
  saveMemoryToServer,
  deleteMemoryFromServer,
  isMemoryEnabled,
  setMemoryEnabled,
  isSensitiveText,
  sanitizeText,
  saveUserPreferencesToServer,
} from "../store/workspaceStore";
import { fetchImageHistoryApi } from "../store/chatStore";
import type { MemoryItem, Project } from "../agent/types";
import { formatMessageTime, formatDateSeparator } from "../utils/dateTime";

type HubTab = "overview" | "identity" | "memory" | "usage" | "security" | "workspace";

interface SessionSummary {
  id: string;
  deviceName?: string;
  ipAddress?: string;
  lastActivityAt?: number;
  isCurrent?: boolean;
}

interface RecentChatSummary {
  id?: string;
  title?: string;
  updatedAt?: number;
  messageCount: number;
}

export interface ZyroPersonalHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  chats: Array<{ id?: string; title?: string; updatedAt?: number; messages?: unknown[] }>;
  onOpenSecurity: (tab?: "profile" | "password" | "sessions" | "2fa") => void;
  onOpenSettings: (
    tab?:
      | "general"
      | "personalization"
      | "chat"
      | "artifacts"
      | "memory"
      | "voice"
      | "data"
      | "privacy"
      | "about"
  ) => void;
  onOpenPrompts: () => void;
  onOpenKnowledge: () => void;
  onOpenResearch: () => void;
  onOpenImageStudio: () => void;
}

const MEMORY_CATEGORIES = [
  "Personal Preferences",
  "Learning & Skills",
  "Work & Projects",
  "Communication Style",
  "Other",
] as const;

const DEFAULT_AI_IDENTITY = {
  language: "English",
  tone: "Professional",
  responseStyle: "Professional",
  responseLength: "Balanced",
  expertise: "Advanced",
  codingStyle: "Production Architecture",
  codingLanguage: "Auto",
  stepByStep: true,
  learningStyle: "Practical Examples",
  personalInstructions: "",
};

const NAV_ITEMS: Array<{ id: HubTab; label: string; icon: typeof User }> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "identity", label: "My AI Identity", icon: Sparkles },
  { id: "memory", label: "Memory Center", icon: Brain },
  { id: "usage", label: "Usage & Insights", icon: BarChart3 },
  { id: "security", label: "Account Security", icon: ShieldCheck },
  { id: "workspace", label: "Workspace & Preferences", icon: Sliders },
];

export default function ZyroPersonalHubModal({
  isOpen,
  onClose,
  chats,
  onOpenSecurity,
  onOpenSettings,
  onOpenPrompts,
  onOpenKnowledge,
  onOpenResearch,
  onOpenImageStudio,
}: ZyroPersonalHubModalProps) {
  const { user, isAuthenticated, isAdmin, isSuperAdmin, refreshSession, logout, setAuthModalView } =
    useAuth();
  const { guestUsage } = useGuestTrial();
  const { notify, confirm } = useNotification();
  useModalA11y(isOpen, onClose);

  const [tab, setTab] = useState<HubTab>("overview");

  // Profile editing
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(user?.name || "");
  const [savingName, setSavingName] = useState(false);

  // Lazy-loaded real stats & sessions
  const [statsLoading, setStatsLoading] = useState(false);
  const [imagesGeneratedCount, setImagesGeneratedCount] = useState<number | null>(null);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);

  // Workspace projects & theme
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setLocalActiveProjectId] = useState<string | null>(null);
  const [currentTheme, setCurrentTheme] = useState<"light" | "dark">(() =>
    document.documentElement.classList.contains("dark") ? "dark" : "light"
  );

  // My AI Identity
  const [language, setLanguage] = useState(
    () => localStorage.getItem("zyrochat-pref-language") || DEFAULT_AI_IDENTITY.language
  );
  const [tone, setTone] = useState(
    () => localStorage.getItem("zyrochat-pref-tone") || DEFAULT_AI_IDENTITY.tone
  );
  const [responseStyle, setResponseStyle] = useState(
    () => localStorage.getItem("zyrochat-pref-style") || DEFAULT_AI_IDENTITY.responseStyle
  );
  const [responseLength, setResponseLength] = useState(
    () => localStorage.getItem("zyrochat-pref-length") || DEFAULT_AI_IDENTITY.responseLength
  );
  const [expertise, setExpertise] = useState(
    () => localStorage.getItem("zyrochat-pref-expertise") || DEFAULT_AI_IDENTITY.expertise
  );
  const [codingStyle, setCodingStyle] = useState(
    () => localStorage.getItem("zyrochat-pref-coding-style") || DEFAULT_AI_IDENTITY.codingStyle
  );
  const [codingLanguage, setCodingLanguage] = useState(
    () => localStorage.getItem("zyrochat-pref-coding-lang") || DEFAULT_AI_IDENTITY.codingLanguage
  );
  const [stepByStep, setStepByStep] = useState(
    () => localStorage.getItem("zyrochat-pref-step-by-step") !== "false"
  );
  const [learningStyle, setLearningStyle] = useState(
    () => localStorage.getItem("zyrochat-pref-learning-style") || DEFAULT_AI_IDENTITY.learningStyle
  );
  const [personalInstructions, setPersonalInstructions] = useState(
    () => localStorage.getItem("zyrochat-pref-instructions") || ""
  );
  const [savingIdentity, setSavingIdentity] = useState(false);

  // Memory Center
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [memoriesLoading, setMemoriesLoading] = useState(false);
  const [memEnabled, setMemEnabled] = useState(() => isMemoryEnabled());
  const [newMemoryText, setNewMemoryText] = useState("");
  const [newMemoryCategory, setNewMemoryCategory] = useState<string>("Personal Preferences");
  const [editingMemId, setEditingMemId] = useState<string | null>(null);
  const [editingMemText, setEditingMemText] = useState("");
  const [memoryBusy, setMemoryBusy] = useState(false);

  const backendUrl = getBackendUrl();

  useEffect(() => {
    setNameInput(user?.name || "");
  }, [user?.name]);

  useEffect(() => {
    if (!isOpen) return;
    setProjects(getProjects());
    setLocalActiveProjectId(getActiveProjectId());
    setMemEnabled(isMemoryEnabled());
    setCurrentTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");

    let active = true;

    if (isAuthenticated) {
      setStatsLoading(true);
      fetchImageHistoryApi({ limit: 1 })
        .then((res) => {
          if (!active) return;
          const total = Number(res?.pagination?.totalRecords ?? res?.total ?? 0);
          setImagesGeneratedCount(Number.isFinite(total) ? total : 0);
        })
        .catch(() => {
          if (active) setImagesGeneratedCount(null);
        })
        .finally(() => {
          if (active) setStatsLoading(false);
        });

      setSessionsLoading(true);
      authFetch(`${backendUrl}/api/auth/sessions`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (active && Array.isArray(data?.sessions)) {
            setSessions(data.sessions);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (active) setSessionsLoading(false);
        });

      setMemoriesLoading(true);
      fetchMemoriesFromServer()
        .then((items) => {
          if (active) {
            setMemories(items);
            saveMemories(items);
          }
        })
        .catch(() => {
          if (active) setMemories(getMemories());
        })
        .finally(() => {
          if (active) setMemoriesLoading(false);
        });
    } else {
      setImagesGeneratedCount(guestUsage?.imageUsed ?? 0);
      setSessions([]);
      setMemories(getMemories());
    }

    return () => {
      active = false;
    };
  }, [backendUrl, guestUsage?.imageUsed, isAuthenticated, isOpen]);

  const handleSaveName = useCallback(async () => {
    const trimmed = nameInput.trim();
    if (trimmed.length < 2 || trimmed.length > 150) {
      notify({ type: "error", message: "Full name must be between 2 and 150 characters." });
      return;
    }
    if (savingName) return;
    setSavingName(true);
    try {
      const res = await authFetch(`${backendUrl}/api/auth/profile`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        notify({ type: "error", message: data?.error || "Failed to update profile name." });
        return;
      }
      await refreshSession();
      setEditingName(false);
      notify({ type: "success", message: "Profile updated." });
    } catch {
      notify({ type: "error", message: "Network error while updating profile." });
    } finally {
      setSavingName(false);
    }
  }, [backendUrl, nameInput, notify, refreshSession, savingName]);

  const persistIdentityValues = useCallback(
    async (vals: typeof DEFAULT_AI_IDENTITY) => {
      localStorage.setItem("zyrochat-pref-language", vals.language);
      localStorage.setItem("zyrochat-pref-tone", vals.tone);
      localStorage.setItem("zyrochat-pref-style", vals.responseStyle);
      localStorage.setItem("zyrochat-pref-length", vals.responseLength);
      localStorage.setItem("zyrochat-pref-expertise", vals.expertise);
      localStorage.setItem("zyrochat-pref-coding-style", vals.codingStyle);
      localStorage.setItem("zyrochat-pref-coding-lang", vals.codingLanguage);
      localStorage.setItem("zyrochat-pref-step-by-step", String(vals.stepByStep));
      localStorage.setItem("zyrochat-pref-learning-style", vals.learningStyle);
      localStorage.setItem("zyrochat-pref-instructions", vals.personalInstructions);

      if (isAuthenticated) {
        return await saveUserPreferencesToServer({ extra: vals });
      }
      return true;
    },
    [isAuthenticated]
  );

  const handleSaveIdentity = useCallback(async () => {
    if (savingIdentity) return;
    if (personalInstructions.trim() && isSensitiveText(personalInstructions)) {
      notify({
        type: "warning",
        message: "Sensitive tokens or passwords were redacted from personal instructions.",
      });
    }
    const cleanInstructions = sanitizeText(personalInstructions).slice(0, 500);
    setPersonalInstructions(cleanInstructions);

    setSavingIdentity(true);
    try {
      const ok = await persistIdentityValues({
        language,
        tone,
        responseStyle,
        responseLength,
        expertise,
        codingStyle,
        codingLanguage,
        stepByStep,
        learningStyle,
        personalInstructions: cleanInstructions,
      });
      if (!ok) {
        notify({ type: "error", message: "Saved locally, but failed to sync to server." });
        return;
      }
      notify({ type: "success", message: "My AI Identity preferences saved." });
    } finally {
      setSavingIdentity(false);
    }
  }, [
    codingLanguage,
    codingStyle,
    expertise,
    language,
    learningStyle,
    notify,
    persistIdentityValues,
    personalInstructions,
    responseLength,
    responseStyle,
    savingIdentity,
    stepByStep,
    tone,
  ]);

  const handleResetIdentity = useCallback(async () => {
    if (savingIdentity) return;
    setLanguage(DEFAULT_AI_IDENTITY.language);
    setTone(DEFAULT_AI_IDENTITY.tone);
    setResponseStyle(DEFAULT_AI_IDENTITY.responseStyle);
    setResponseLength(DEFAULT_AI_IDENTITY.responseLength);
    setExpertise(DEFAULT_AI_IDENTITY.expertise);
    setCodingStyle(DEFAULT_AI_IDENTITY.codingStyle);
    setCodingLanguage(DEFAULT_AI_IDENTITY.codingLanguage);
    setStepByStep(DEFAULT_AI_IDENTITY.stepByStep);
    setLearningStyle(DEFAULT_AI_IDENTITY.learningStyle);
    setPersonalInstructions(DEFAULT_AI_IDENTITY.personalInstructions);

    setSavingIdentity(true);
    try {
      await persistIdentityValues(DEFAULT_AI_IDENTITY);
      notify({ type: "info", message: "AI Identity preferences reset to defaults." });
    } finally {
      setSavingIdentity(false);
    }
  }, [notify, persistIdentityValues, savingIdentity]);

  const handleAddMemory = useCallback(async () => {
    const raw = newMemoryText.trim();
    if (!raw || memoryBusy) return;
    if (isSensitiveText(raw)) {
      notify({
        type: "warning",
        message: "Never store passwords, OTPs, tokens, or secrets in AI memory.",
      });
      return;
    }
    const clean = sanitizeText(raw).slice(0, 400);
    setMemoryBusy(true);
    try {
      if (isAuthenticated) {
        const saved = await saveMemoryToServer({
          key: newMemoryCategory,
          value: clean,
          content: clean,
          category: newMemoryCategory,
        });
        if (!saved) {
          notify({ type: "error", message: "Failed to save memory to server." });
          return;
        }
        const normalized: MemoryItem = {
          ...saved,
          key: saved.key || newMemoryCategory,
          value: saved.value || saved.content || clean,
          content: saved.content || saved.value || clean,
          category: saved.category || newMemoryCategory,
        };
        const next = [normalized, ...memories.filter((m) => m.id !== normalized.id)];
        setMemories(next);
        saveMemories(next);
      } else {
        const localItem: MemoryItem = {
          id: `mem-${Date.now()}`,
          key: newMemoryCategory,
          value: clean,
          content: clean,
          category: newMemoryCategory,
          createdAt: Date.now(),
        };
        const next = [localItem, ...memories];
        setMemories(next);
        saveMemories(next);
      }
      setNewMemoryText("");
      notify({ type: "success", message: "Memory added." });
    } finally {
      setMemoryBusy(false);
    }
  }, [isAuthenticated, memories, memoryBusy, newMemoryCategory, newMemoryText, notify]);

  const handleSaveEditedMemory = useCallback(
    async (item: MemoryItem) => {
      const raw = editingMemText.trim();
      if (!raw || memoryBusy) return;
      if (isSensitiveText(raw)) {
        notify({
          type: "warning",
          message: "Never store passwords, OTPs, tokens, or secrets in AI memory.",
        });
        return;
      }
      const clean = sanitizeText(raw).slice(0, 400);
      setMemoryBusy(true);
      try {
        if (isAuthenticated) {
          const saved = await saveMemoryToServer({
            id: item.id,
            key: item.key || item.category || "Other",
            value: clean,
            content: clean,
            category: item.category || "Other",
          });
          if (!saved) {
            notify({ type: "error", message: "Failed to update memory on server." });
            return;
          }
          const normalized: MemoryItem = {
            ...saved,
            key: saved.key || item.key || "Other",
            value: saved.value || saved.content || clean,
            content: saved.content || saved.value || clean,
            category: saved.category || item.category || "Other",
          };
          const next = memories.map((m) => (m.id === item.id ? normalized : m));
          setMemories(next);
          saveMemories(next);
        } else {
          const next = memories.map((m) =>
            m.id === item.id ? { ...m, value: clean, content: clean } : m
          );
          setMemories(next);
          saveMemories(next);
        }
        setEditingMemId(null);
        setEditingMemText("");
        notify({ type: "success", message: "Memory updated." });
      } finally {
        setMemoryBusy(false);
      }
    },
    [editingMemText, isAuthenticated, memories, memoryBusy, notify]
  );

  const handleDeleteMemory = useCallback(
    async (id: string) => {
      if (memoryBusy) return;
      setMemoryBusy(true);
      try {
        if (isAuthenticated) {
          const ok = await deleteMemoryFromServer(id);
          if (!ok) {
            notify({ type: "error", message: "Failed to delete memory from server." });
            return;
          }
        }
        const next = memories.filter((m) => m.id !== id);
        setMemories(next);
        saveMemories(next);
        notify({ type: "success", message: "Memory deleted." });
      } finally {
        setMemoryBusy(false);
      }
    },
    [isAuthenticated, memories, memoryBusy, notify]
  );

  const handleClearMemories = useCallback(async () => {
    if (memories.length === 0 || memoryBusy) return;
    const ok = await confirm({
      title: "Clear All Memories?",
      message: `This will permanently delete ${memories.length} saved memory item(s) from your account.`,
      confirmLabel: "Clear Memories",
      variant: "danger",
    });
    if (!ok) return;

    setMemoryBusy(true);
    try {
      if (isAuthenticated) {
        for (const item of memories) {
          const deleted = await deleteMemoryFromServer(item.id);
          if (!deleted) {
            notify({
              type: "error",
              message: "Failed to delete one or more memories from server.",
            });
            return;
          }
        }
      }
      setMemories([]);
      saveMemories([]);
      notify({ type: "success", message: "All memories cleared." });
    } finally {
      setMemoryBusy(false);
    }
  }, [confirm, isAuthenticated, memories, memoryBusy, notify]);

  const handleSwitchProject = (id: string | null) => {
    setActiveProjectId(id);
    setLocalActiveProjectId(id);
    window.dispatchEvent(new CustomEvent("zyrochat:workspace-changed", { detail: { projectId: id } }));
    const proj = projects.find((p) => p.id === id);
    notify({
      type: "info",
      message: `Workspace switched to ${proj ? proj.name : "Default Workspace"}.`,
    });
  };

  const handleToggleTheme = () => {
    const next = currentTheme === "dark" ? "light" : "dark";
    setCurrentTheme(next);
    document.documentElement.classList.toggle("dark", next === "dark");
    localStorage.setItem("zyrochat-theme", next);
    localStorage.setItem("app-theme", next);
    if (isAuthenticated) {
      void saveUserPreferencesToServer({ theme: next });
    }
  };

  const completionChecks = isAuthenticated
    ? [
        Boolean(user?.name && user.name.trim().length >= 2),
        Boolean(user?.emailVerifiedAt),
        Boolean(user?.twoFactorEnabled),
        Boolean(personalInstructions.trim() || localStorage.getItem("zyrochat-pref-style")),
      ]
    : [];
  const completionPct = isAuthenticated
    ? Math.round((completionChecks.filter(Boolean).length / completionChecks.length) * 100)
    : 0;

  const accountRoleLabel = !isAuthenticated
    ? "Guest Free Trial"
    : isSuperAdmin
    ? "Super Admin"
    : isAdmin
    ? "Admin"
    : "Standard Account";

  const recentChats: RecentChatSummary[] = (chats || [])
    .slice()
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .slice(0, 4)
    .map((c) => ({
      id: c.id,
      title: c.title || "New Chat",
      updatedAt: c.updatedAt,
      messageCount: Array.isArray(c.messages) ? c.messages.length : 0,
    }));

  const previewSample = `[${language} • ${tone} • ${expertise} • ${responseLength}] ${
    stepByStep ? "Step-by-step " : ""
  }${learningStyle.toLowerCase()} response${
    codingLanguage !== "Auto" ? ` using ${codingLanguage}` : ""
  } (${codingStyle}).${
    personalInstructions.trim() ? ` Custom note: "${personalInstructions.trim().slice(0, 90)}"` : ""
  }`;

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="zyro-personal-hub-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-[980] flex items-center justify-center bg-black/70 backdrop-blur-sm p-2 sm:p-6"
        >
          <motion.div
            key="zyro-personal-hub-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="zyro-hub-title"
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: "spring", stiffness: 360, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className="flex h-[92dvh] sm:h-[84vh] max-h-[820px] w-full max-w-[1100px] flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0b101b]/95 text-slate-200 shadow-2xl"
          >
            {/* Top Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 bg-[#0f1625]/90 px-4 sm:px-6 py-3.5">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-cyan-500 to-blue-600 text-base font-bold text-white shadow-lg shadow-cyan-500/20">
                  {isAuthenticated ? user?.name?.[0]?.toUpperCase() || "U" : "G"}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 id="zyro-hub-title" className="truncate text-base font-bold text-white">
                      {isAuthenticated ? user?.name : "Guest Visitor"}
                    </h2>
                    <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-cyan-300">
                      {accountRoleLabel}
                    </span>
                    {isAuthenticated && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          user?.emailVerifiedAt
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                            : "border-amber-500/30 bg-amber-500/10 text-amber-300"
                        }`}
                      >
                        {user?.emailVerifiedAt ? (
                          <CheckCircle2 size={10} />
                        ) : (
                          <AlertTriangle size={10} />
                        )}
                        {user?.emailVerifiedAt ? "Verified" : "Unverified"}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-xs text-slate-400">
                    Your Personal AI Space{" "}
                    {isAuthenticated && user?.email ? `• ${user.email}` : "• Free Guest Trial"}
                  </p>
                </div>
              </div>

              <button
                type="button"
                aria-label="Close Zyro Personal Hub"
                onClick={onClose}
                className="rounded-xl p-2 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Body: Internal Left Navigation (Desktop) + Responsive Tabs (Mobile) + Content */}
            <div className="flex flex-1 min-h-0 flex-col md:flex-row">
              {/* Mobile Tab Strip */}
              <div
                role="tablist"
                aria-label="Zyro Personal Hub sections"
                className="flex md:hidden gap-1.5 overflow-x-auto border-b border-slate-800/80 bg-[#090d16] px-3 py-2 text-xs shrink-0"
              >
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      role="tab"
                      aria-selected={active}
                      type="button"
                      onClick={() => setTab(item.id)}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium transition-colors cursor-pointer ${
                        active
                          ? "bg-cyan-500/15 text-cyan-300 border border-cyan-500/30"
                          : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200 border border-transparent"
                      }`}
                    >
                      <Icon size={13} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Desktop Left Sidebar Navigation */}
              <nav
                aria-label="Zyro Personal Hub navigation"
                className="hidden md:flex w-60 shrink-0 flex-col justify-between border-r border-slate-800/80 bg-[#090d16]/80 p-3"
              >
                <div className="space-y-1">
                  {NAV_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const active = tab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setTab(item.id)}
                        className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium transition-all cursor-pointer ${
                          active
                            ? "bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 shadow-sm"
                            : "text-slate-400 hover:bg-slate-800/50 hover:text-slate-100 border border-transparent"
                        }`}
                      >
                        <Icon size={15} className={active ? "text-cyan-400" : "text-slate-500"} />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-2 border-t border-slate-800/80 pt-3">
                  {isAuthenticated ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        void logout();
                      }}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                    >
                      <LogOut size={14} />
                      Sign Out
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        setAuthModalView("login");
                      }}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-600 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-500 cursor-pointer"
                    >
                      <LogIn size={14} />
                      Sign In / Register
                    </button>
                  )}
                </div>
              </nav>

              {/* Main Scrollable Section Area */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-6">
                <AnimatePresence mode="wait">
                  {/* 1. OVERVIEW */}
                  {tab === "overview" && (
                    <motion.div
                      key="tab-overview"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.15 }}
                      className="space-y-5"
                    >
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {/* Profile Card */}
                        <div className="rounded-2xl border border-slate-800 bg-[#111827]/90 p-4 space-y-3">
                          <div className="flex items-center justify-between">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                              Profile Information
                            </h3>
                            {isAuthenticated && !editingName && (
                              <button
                                type="button"
                                onClick={() => setEditingName(true)}
                                className="inline-flex items-center gap-1 text-[11px] text-cyan-400 hover:text-cyan-300 cursor-pointer"
                              >
                                <Pencil size={11} />
                                Edit Name
                              </button>
                            )}
                          </div>

                          {editingName ? (
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={nameInput}
                                onChange={(e) => setNameInput(e.target.value)}
                                maxLength={150}
                                aria-label="Full name"
                                className="flex-1 rounded-lg border border-cyan-500/50 bg-[#090d16] px-3 py-1.5 text-xs text-white focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={savingName}
                                onClick={handleSaveName}
                                className="rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500 cursor-pointer"
                              >
                                {savingName ? <Loader2 size={13} className="animate-spin" /> : "Save"}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingName(false);
                                  setNameInput(user?.name || "");
                                }}
                                className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="space-y-1 text-xs">
                              <div className="text-sm font-semibold text-white">
                                {isAuthenticated ? user?.name : "Guest Visitor"}
                              </div>
                              <div className="text-slate-400">
                                {isAuthenticated ? user?.email : "Unauthenticated session"}
                              </div>
                              <div className="text-[11px] text-cyan-300">
                                Active Workspace:{" "}
                                {projects.find((p) => p.id === activeProjectId)?.name ||
                                  "Default Workspace"}
                              </div>
                            </div>
                          )}

                          {isAuthenticated && (
                            <div className="space-y-1.5 pt-2 border-t border-slate-800/80">
                              <div className="flex justify-between text-[11px] text-slate-400">
                                <span>Profile & Security Completion</span>
                                <span className="font-semibold text-cyan-300">{completionPct}%</span>
                              </div>
                              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                                <div
                                  className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-blue-500"
                                  style={{ width: `${completionPct}%` }}
                                />
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Quick Stats Card */}
                        <div className="rounded-2xl border border-slate-800 bg-[#111827]/90 p-4 space-y-3">
                          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                            {isAuthenticated ? "Workspace Summary" : "Guest Free Trial Quota"}
                          </h3>
                          <div className="grid grid-cols-3 gap-2.5">
                            <div className="rounded-xl border border-slate-800 bg-[#090d16] p-3 text-center">
                              <MessageSquare size={15} className="mx-auto mb-1 text-cyan-400" />
                              <div className="text-base font-bold text-white">
                                {!isAuthenticated && guestUsage
                                  ? `${guestUsage.chatUsed}/${guestUsage.chatLimit}`
                                  : chats.length}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {!isAuthenticated ? "Free Chats" : "Conversations"}
                              </div>
                            </div>
                            <div className="rounded-xl border border-slate-800 bg-[#090d16] p-3 text-center">
                              <ImageIcon size={15} className="mx-auto mb-1 text-purple-400" />
                              <div className="text-base font-bold text-white">
                                {statsLoading ? (
                                  <span className="inline-block h-4 w-6 animate-pulse rounded bg-slate-700" />
                                ) : !isAuthenticated && guestUsage ? (
                                  `${guestUsage.imageUsed}/${guestUsage.imageLimit}`
                                ) : (
                                  imagesGeneratedCount ?? 0
                                )}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {!isAuthenticated ? "Free Images" : "Images"}
                              </div>
                            </div>
                            <div className="rounded-xl border border-slate-800 bg-[#090d16] p-3 text-center">
                              <FolderKanban size={15} className="mx-auto mb-1 text-emerald-400" />
                              <div className="text-base font-bold text-white">{projects.length}</div>
                              <div className="text-[10px] text-slate-400">Projects</div>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Recent Personal Activity */}
                      <div className="rounded-2xl border border-slate-800 bg-[#111827]/90 p-4 space-y-3">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Recent Personal Activity
                        </h3>
                        {recentChats.length === 0 ? (
                          <p className="text-xs text-slate-500">
                            No recent conversations yet. Start a chat to see your activity here.
                          </p>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {recentChats.map((c, idx) => (
                              <div
                                key={c.id || idx}
                                className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#090d16] px-3 py-2.5 text-xs"
                              >
                                <div className="min-w-0 pr-2">
                                  <div className="truncate font-medium text-slate-200">{c.title}</div>
                                  <div className="text-[10px] text-slate-500">
                                    {c.messageCount} message(s)
                                  </div>
                                </div>
                                <span className="shrink-0 text-[10px] text-slate-500">
                                  {c.updatedAt ? formatDateSeparator(c.updatedAt) : ""}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}

                  {/* 2. MY AI IDENTITY */}
                  {tab === "identity" && (
                    <motion.div
                      key="tab-identity"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.15 }}
                      className="space-y-4 text-xs"
                    >
                      <div className="rounded-2xl border border-cyan-500/25 bg-cyan-500/5 p-4">
                        <div className="flex items-center gap-2 text-sm font-bold text-cyan-300">
                          <Sparkles size={16} />
                          <span>My AI Identity</span>
                        </div>
                        <p className="mt-1 text-xs text-slate-400">
                          Shape how ZyroChat understands you and communicates with you.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {/* Communication Preferences */}
                        <div className="rounded-2xl border border-slate-800 bg-[#111827]/90 p-4 space-y-3">
                          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            Communication Preferences
                          </h4>
                          <div className="grid grid-cols-2 gap-3">
                            <label className="space-y-1">
                              <span className="text-[11px] text-slate-400">Preferred Language</span>
                              <select
                                value={language}
                                onChange={(e) => setLanguage(e.target.value)}
                                className="w-full rounded-lg border border-slate-700 bg-[#090d16] px-2.5 py-2 text-xs text-white"
                              >
                                {["English", "Hindi", "Hindi + English", "Spanish", "French", "German"].map(
                                  (v) => (
                                    <option key={v} value={v}>
                                      {v}
                                    </option>
                                  )
                                )}
                              </select>
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] text-slate-400">Response Tone</span>
                              <select
                                value={tone}
                                onChange={(e) => setTone(e.target.value)}
                                className="w-full rounded-lg border border-slate-700 bg-[#090d16] px-2.5 py-2 text-xs text-white"
                              >
                                {["Friendly", "Professional", "Casual", "Technical"].map((v) => (
                                  <option key={v} value={v}>
                                    {v}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] text-slate-400">Response Length</span>
                              <select
                                value={responseLength}
                                onChange={(e) => setResponseLength(e.target.value)}
                                className="w-full rounded-lg border border-slate-700 bg-[#090d16] px-2.5 py-2 text-xs text-white"
                              >
                                {["Short", "Balanced", "Detailed"].map((v) => (
                                  <option key={v} value={v}>
                                    {v}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] text-slate-400">Explanation Level</span>
                              <select
                                value={expertise}
                                onChange={(e) => setExpertise(e.target.value)}
                                className="w-full rounded-lg border border-slate-700 bg-[#090d16] px-2.5 py-2 text-xs text-white"
                              >
                                {["Beginner", "Intermediate", "Advanced"].map((v) => (
                                  <option key={v} value={v}>
                                    {v}
                                  </option>
                                ))}
                              </select>
                            </label>
                          </div>
                        </div>

                        {/* Learning & Coding Preferences */}
                        <div className="rounded-2xl border border-slate-800 bg-[#111827]/90 p-4 space-y-3">
                          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            Learning & Coding Preferences
                          </h4>
                          <div className="grid grid-cols-2 gap-3">
                            <label className="space-y-1">
                              <span className="text-[11px] text-slate-400">Programming Language</span>
                              <select
                                value={codingLanguage}
                                onChange={(e) => setCodingLanguage(e.target.value)}
                                className="w-full rounded-lg border border-slate-700 bg-[#090d16] px-2.5 py-2 text-xs text-white"
                              >
                                {["Auto", "TypeScript", "Python", "JavaScript", "Java", "Go", "C++"].map(
                                  (v) => (
                                    <option key={v} value={v}>
                                      {v}
                                    </option>
                                  )
                                )}
                              </select>
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] text-slate-400">Coding Style</span>
                              <select
                                value={codingStyle}
                                onChange={(e) => setCodingStyle(e.target.value)}
                                className="w-full rounded-lg border border-slate-700 bg-[#090d16] px-2.5 py-2 text-xs text-white"
                              >
                                {["Production Architecture", "Step-by-Step", "Concise Code"].map((v) => (
                                  <option key={v} value={v}>
                                    {v}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="space-y-1">
                              <span className="text-[11px] text-slate-400">Learning Style</span>
                              <select
                                value={learningStyle}
                                onChange={(e) => setLearningStyle(e.target.value)}
                                className="w-full rounded-lg border border-slate-700 bg-[#090d16] px-2.5 py-2 text-xs text-white"
                              >
                                {["Practical Examples", "Conceptual First", "Hands-on Exercises"].map(
                                  (v) => (
                                    <option key={v} value={v}>
                                      {v}
                                    </option>
                                  )
                                )}
                              </select>
                            </label>
                            <label className="flex items-center gap-2 pt-5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={stepByStep}
                                onChange={(e) => setStepByStep(e.target.checked)}
                                className="accent-cyan-500"
                              />
                              <span className="text-xs text-slate-300">Step-by-step guidance</span>
                            </label>
                          </div>
                        </div>
                      </div>

                      {/* Personal Instructions + Live Preview */}
                      <div className="rounded-2xl border border-slate-800 bg-[#111827]/90 p-4 space-y-3">
                        <label className="block space-y-1.5">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            Personal AI Instructions (non-overriding, max 500 chars)
                          </span>
                          <textarea
                            rows={2}
                            maxLength={500}
                            value={personalInstructions}
                            onChange={(e) => setPersonalInstructions(e.target.value)}
                            placeholder="e.g., Explain technical topics in simple language with practical examples..."
                            className="w-full rounded-xl border border-slate-700 bg-[#090d16] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                          />
                        </label>

                        <div className="rounded-xl border border-slate-800 bg-[#090d16] p-3">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-cyan-400">
                            Live AI Response Preview
                          </div>
                          <p className="mt-1 text-xs text-slate-300 leading-relaxed">{previewSample}</p>
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            disabled={savingIdentity}
                            onClick={handleResetIdentity}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
                          >
                            <RotateCcw size={13} />
                            Reset Preferences
                          </button>
                          <button
                            type="button"
                            disabled={savingIdentity}
                            onClick={handleSaveIdentity}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50 cursor-pointer"
                          >
                            {savingIdentity ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <Check size={13} />
                            )}
                            Save Changes
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {/* 3. MEMORY CENTER */}
                  {tab === "memory" && (
                    <motion.div
                      key="tab-memory"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.15 }}
                      className="space-y-4 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#111827]/90 p-4">
                        <div>
                          <div className="flex items-center gap-2 text-sm font-bold text-white">
                            <Brain size={16} className="text-cyan-400" />
                            <span>Memory Center — What Zyro Remembers</span>
                          </div>
                          <p className="mt-1 text-xs text-slate-400">
                            See what ZyroChat remembers and stay in control of your AI memory.
                          </p>
                          <p className="mt-1 text-[11px] text-cyan-300/90">
                            Your memories belong to you. You can review, edit, or delete them whenever you want.
                          </p>
                        </div>
                        <label className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-[#090d16] px-3 py-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={memEnabled}
                            onChange={(e) => {
                              setMemEnabled(e.target.checked);
                              setMemoryEnabled(e.target.checked);
                              notify({
                                type: "info",
                                message: e.target.checked ? "Zyro Memory enabled." : "Zyro Memory disabled.",
                              });
                            }}
                            className="accent-cyan-500"
                          />
                          <span className="font-medium text-slate-200">
                            {memEnabled ? "Memory Enabled" : "Memory Paused"}
                          </span>
                        </label>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={newMemoryText}
                          onChange={(e) => setNewMemoryText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleAddMemory();
                          }}
                          placeholder="Add a memory (e.g., I am building a TypeScript + MySQL SaaS)..."
                          className="flex-1 rounded-xl border border-slate-700 bg-[#090d16] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                        />
                        <select
                          aria-label="Memory category"
                          value={newMemoryCategory}
                          onChange={(e) => setNewMemoryCategory(e.target.value)}
                          className="rounded-xl border border-slate-700 bg-[#090d16] px-3 py-2 text-xs text-slate-200"
                        >
                          {MEMORY_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={memoryBusy || !newMemoryText.trim()}
                          onClick={handleAddMemory}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-cyan-600 px-4 py-2 font-semibold text-white hover:bg-cyan-500 disabled:opacity-40 cursor-pointer"
                        >
                          <Plus size={14} />
                          Add Memory
                        </button>
                      </div>

                      {memoriesLoading ? (
                        <div className="space-y-2">
                          <div className="h-14 animate-pulse rounded-xl bg-slate-800/70" />
                          <div className="h-14 animate-pulse rounded-xl bg-slate-800/70" />
                        </div>
                      ) : memories.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-slate-800 p-8 text-center text-slate-500">
                          No saved memories yet. Add a preference or context item above.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {memories.map((mem) => (
                            <div
                              key={mem.id}
                              className="flex items-start justify-between gap-3 rounded-xl border border-slate-800 bg-[#111827]/90 p-3.5"
                            >
                              {editingMemId === mem.id ? (
                                <div className="flex flex-1 items-center gap-2">
                                  <input
                                    type="text"
                                    value={editingMemText}
                                    onChange={(e) => setEditingMemText(e.target.value)}
                                    className="flex-1 rounded-lg border border-cyan-500/50 bg-[#090d16] px-2.5 py-1.5 text-xs text-white"
                                  />
                                  <button
                                    type="button"
                                    disabled={memoryBusy}
                                    onClick={() => handleSaveEditedMemory(mem)}
                                    className="rounded-lg bg-cyan-600 px-2.5 py-1.5 text-white cursor-pointer"
                                  >
                                    <Check size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingMemId(null)}
                                    className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-slate-400 cursor-pointer"
                                  >
                                    <X size={13} />
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="rounded-md bg-cyan-500/10 border border-cyan-500/25 px-2 py-0.5 text-[10px] font-medium text-cyan-300">
                                        {mem.category || mem.key || "Other"}
                                      </span>
                                      {mem.createdAt && (
                                        <span className="text-[10px] text-slate-500">
                                          {formatDateSeparator(mem.createdAt)}
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-xs text-slate-200 break-words">
                                      {mem.content || mem.value}
                                    </p>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingMemId(mem.id);
                                        setEditingMemText(mem.content || mem.value || "");
                                      }}
                                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-cyan-400 cursor-pointer"
                                      title="Edit memory"
                                    >
                                      <Pencil size={13} />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={memoryBusy}
                                      onClick={() => handleDeleteMemory(mem.id)}
                                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
                                      title="Delete memory"
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {memories.length > 0 && (
                        <div className="flex justify-end">
                          <button
                            type="button"
                            disabled={memoryBusy}
                            onClick={handleClearMemories}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                          >
                            <Trash2 size={13} />
                            Clear All Memories
                          </button>
                        </div>
                      )}
                    </motion.div>
                  )}

                  {/* 4. USAGE & INSIGHTS */}
                  {tab === "usage" && (
                    <motion.div
                      key="tab-usage"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.15 }}
                      className="space-y-4 text-xs"
                    >
                      <div className="rounded-2xl border border-slate-800 bg-[#111827]/90 p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-bold text-white">Usage & Personal Insights</h3>
                          <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-cyan-300">
                            {accountRoleLabel}
                          </span>
                        </div>

                        {!isAuthenticated && guestUsage ? (
                          <div className="space-y-3">
                            <div className="space-y-1.5">
                              <div className="flex justify-between">
                                <span className="text-slate-300">Guest AI Chat Quota</span>
                                <span className="font-semibold text-cyan-300">
                                  {guestUsage.chatUsed} / {guestUsage.chatLimit} messages
                                </span>
                              </div>
                              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                                <div
                                  className="h-full rounded-full bg-cyan-500"
                                  style={{
                                    width: `${Math.min(
                                      100,
                                      (guestUsage.chatUsed / Math.max(1, guestUsage.chatLimit)) * 100
                                    )}%`,
                                  }}
                                />
                              </div>
                            </div>
                            <div className="space-y-1.5">
                              <div className="flex justify-between">
                                <span className="text-slate-300">Guest Image Generation Quota</span>
                                <span className="font-semibold text-purple-300">
                                  {guestUsage.imageUsed} / {guestUsage.imageLimit} images
                                </span>
                              </div>
                              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                                <div
                                  className="h-full rounded-full bg-purple-500"
                                  style={{
                                    width: `${Math.min(
                                      100,
                                      (guestUsage.imageUsed / Math.max(1, guestUsage.imageLimit)) * 100
                                    )}%`,
                                  }}
                                />
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div className="rounded-xl border border-slate-800 bg-[#090d16] p-4">
                              <div className="text-[11px] text-slate-400">Total Conversations</div>
                              <div className="mt-1 text-2xl font-bold text-white">{chats.length}</div>
                            </div>
                            <div className="rounded-xl border border-slate-800 bg-[#090d16] p-4">
                              <div className="text-[11px] text-slate-400">Images Generated</div>
                              <div className="mt-1 text-2xl font-bold text-white">
                                {statsLoading ? "..." : imagesGeneratedCount ?? 0}
                              </div>
                            </div>
                            <div className="rounded-xl border border-slate-800 bg-[#090d16] p-4">
                              <div className="text-[11px] text-slate-400">Projects Created</div>
                              <div className="mt-1 text-2xl font-bold text-white">{projects.length}</div>
                            </div>
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}

                  {/* 5. ACCOUNT SECURITY */}
                  {tab === "security" && (
                    <motion.div
                      key="tab-security"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.15 }}
                      className="space-y-4 text-xs"
                    >
                      {!isAuthenticated ? (
                        <div className="rounded-2xl border border-slate-800 bg-[#111827]/90 p-6 text-center space-y-3">
                          <ShieldCheck size={28} className="mx-auto text-cyan-400" />
                          <div className="text-sm font-bold text-white">
                            Sign in to configure Account Security
                          </div>
                          <p className="text-slate-400">
                            Protect your workspace with email verification, Two-Factor Authentication,
                            and active session controls.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              setAuthModalView("login");
                            }}
                            className="inline-flex items-center gap-2 rounded-xl bg-cyan-600 px-4 py-2 font-semibold text-white hover:bg-cyan-500 cursor-pointer"
                          >
                            <LogIn size={14} />
                            Sign In / Create Account
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div className="rounded-xl border border-slate-800 bg-[#111827]/90 p-3.5 space-y-1">
                              <div className="text-[11px] text-slate-400">Email Verification</div>
                              <div
                                className={`font-semibold ${
                                  user?.emailVerifiedAt ? "text-emerald-400" : "text-amber-400"
                                }`}
                              >
                                {user?.emailVerifiedAt ? "Verified" : "Unverified"}
                              </div>
                            </div>
                            <div className="rounded-xl border border-slate-800 bg-[#111827]/90 p-3.5 space-y-1">
                              <div className="text-[11px] text-slate-400">Two-Factor Auth (2FA)</div>
                              <div
                                className={`font-semibold ${
                                  user?.twoFactorEnabled ? "text-emerald-400" : "text-slate-300"
                                }`}
                              >
                                {user?.twoFactorEnabled ? "Enabled" : "Disabled"}
                              </div>
                            </div>
                            <div className="rounded-xl border border-slate-800 bg-[#111827]/90 p-3.5 space-y-1">
                              <div className="text-[11px] text-slate-400">Active Web Sessions</div>
                              <div className="font-semibold text-cyan-300">
                                {sessionsLoading ? "..." : sessions.length}
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenSecurity("password");
                              }}
                              className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#111827]/90 p-3 text-slate-200 hover:border-cyan-500/40 cursor-pointer"
                            >
                              <KeyRound size={15} className="text-cyan-400" />
                              <span>Change Password</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenSecurity("2fa");
                              }}
                              className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#111827]/90 p-3 text-slate-200 hover:border-cyan-500/40 cursor-pointer"
                            >
                              <Lock size={15} className="text-emerald-400" />
                              <span>2FA & Recovery Codes</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenSecurity("sessions");
                              }}
                              className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#111827]/90 p-3 text-slate-200 hover:border-cyan-500/40 cursor-pointer"
                            >
                              <Smartphone size={15} className="text-purple-400" />
                              <span>Manage Sessions</span>
                            </button>
                          </div>

                          <div className="rounded-2xl border border-slate-800 bg-[#111827]/90 p-4 space-y-2">
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                              Recent Active Sessions
                            </div>
                            {sessionsLoading ? (
                              <div className="h-12 animate-pulse rounded-lg bg-slate-800/70" />
                            ) : sessions.length === 0 ? (
                              <p className="text-slate-500">No session details available.</p>
                            ) : (
                              <div className="space-y-1.5">
                                {sessions.slice(0, 5).map((s) => (
                                  <div
                                    key={s.id}
                                    className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#090d16] px-3 py-2 text-[11px]"
                                  >
                                    <span className="flex items-center gap-2 truncate">
                                      <Smartphone size={12} className="text-cyan-400 shrink-0" />
                                      <span className="truncate text-slate-200">
                                        {s.deviceName || "Browser Session"}
                                      </span>
                                      {s.isCurrent && (
                                        <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-[9px] text-cyan-300">
                                          Current
                                        </span>
                                      )}
                                    </span>
                                    <span className="text-slate-500 shrink-0">
                                      {s.lastActivityAt ? formatMessageTime(s.lastActivityAt) : ""}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </>
                      )}
                    </motion.div>
                  )}

                  {/* 6. WORKSPACE & PREFERENCES */}
                  {tab === "workspace" && (
                    <motion.div
                      key="tab-workspace"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.15 }}
                      className="space-y-4 text-xs"
                    >
                      <div className="rounded-2xl border border-slate-800 bg-[#111827]/90 p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            Active Workspace / Project
                          </span>
                          <button
                            type="button"
                            onClick={handleToggleTheme}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#090d16] px-2.5 py-1 text-[11px] text-slate-200 hover:border-cyan-500/40 cursor-pointer"
                          >
                            {currentTheme === "dark" ? <Sun size={12} /> : <Moon size={12} />}
                            {currentTheme === "dark" ? "Light Theme" : "Dark Theme"}
                          </button>
                        </div>

                        <select
                          aria-label="Switch active workspace project"
                          value={activeProjectId || ""}
                          onChange={(e) => handleSwitchProject(e.target.value || null)}
                          className="w-full rounded-xl border border-slate-700 bg-[#090d16] px-3 py-2 text-xs text-white"
                        >
                          <option value="">Default Workspace</option>
                          {projects.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenSettings("general");
                          }}
                          className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#111827]/90 p-3 text-slate-200 hover:border-cyan-500/40 cursor-pointer"
                        >
                          <Sliders size={14} className="text-cyan-400" />
                          <span>General Settings</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenSettings("voice");
                          }}
                          className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#111827]/90 p-3 text-slate-200 hover:border-cyan-500/40 cursor-pointer"
                        >
                          <Mic size={14} className="text-emerald-400" />
                          <span>Voice Preferences</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenPrompts();
                          }}
                          className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#111827]/90 p-3 text-slate-200 hover:border-cyan-500/40 cursor-pointer"
                        >
                          <BookOpen size={14} className="text-blue-400" />
                          <span>Saved Prompts</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenKnowledge();
                          }}
                          className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#111827]/90 p-3 text-slate-200 hover:border-cyan-500/40 cursor-pointer"
                        >
                          <Database size={14} className="text-emerald-400" />
                          <span>Knowledge Base</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenResearch();
                          }}
                          className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#111827]/90 p-3 text-slate-200 hover:border-cyan-500/40 cursor-pointer"
                        >
                          <Globe size={14} className="text-cyan-400" />
                          <span>Deep Research</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenImageStudio();
                          }}
                          className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#111827]/90 p-3 text-slate-200 hover:border-cyan-500/40 cursor-pointer"
                        >
                          <ImageIcon size={14} className="text-purple-400" />
                          <span>Image Studio</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenSettings("about");
                          }}
                          className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#111827]/90 p-3 text-slate-200 hover:border-cyan-500/40 cursor-pointer"
                        >
                          <HelpCircle size={14} className="text-slate-400" />
                          <span>Help & Support</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            window.history.pushState({}, "", "/terms");
                            window.dispatchEvent(new Event("zyrochat:navigate"));
                          }}
                          className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#111827]/90 p-3 text-slate-200 hover:border-cyan-500/40 cursor-pointer"
                        >
                          <FileText size={14} className="text-slate-400" />
                          <span>Terms & Conditions</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            window.dispatchEvent(new CustomEvent("zyrochat:open-cookie-settings"));
                          }}
                          className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#111827]/90 p-3 text-slate-200 hover:border-cyan-500/40 cursor-pointer"
                        >
                          <Cookie size={14} className="text-amber-400" />
                          <span>Cookie Settings</span>
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
