import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { Folder, ChevronDown, Check, FolderPlus, Trash2, X } from "lucide-react";
import {
  getProjects,
  saveProjects,
  getActiveProjectId,
  setActiveProjectId,
} from "../store/workspaceStore";
import type { Project } from "../agent/types";

export default function HeaderWorkspaceSelector() {
  const [open, setOpen] = useState(false);
  const [projects, setProjects] = useState<Project[]>(() => getProjects());
  const [activeProjId, setActiveProjId] = useState<string | null>(() => getActiveProjectId());
  const [isCreating, setIsCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number }>({
    top: 52,
    left: 12,
    width: 256,
  });

  const currentProject = useMemo(
    () => projects.find((p) => p.id === activeProjId) || null,
    [projects, activeProjId]
  );

  // Sync with Sidebar or other tabs via custom event
  useEffect(() => {
    const syncWorkspace = () => {
      setProjects(getProjects());
      setActiveProjId(getActiveProjectId());
    };
    window.addEventListener("zyrochat:workspace-changed", syncWorkspace);
    return () => window.removeEventListener("zyrochat:workspace-changed", syncWorkspace);
  }, []);

  const updatePosition = useCallback(() => {
    if (!triggerRef.current || typeof window === "undefined") return;
    const rect = triggerRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const menuWidth = Math.min(264, vw - 24);
    const left = Math.max(12, Math.min(rect.right - menuWidth, vw - menuWidth - 12));
    setCoords({
      top: rect.bottom + 8,
      left,
      width: menuWidth,
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
      setIsCreating(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        setIsCreating(false);
        triggerRef.current?.focus();
      }
    };

    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, updatePosition]);

  const handleSelectWorkspace = (id: string | null) => {
    setActiveProjId(id);
    setActiveProjectId(id);
    setOpen(false);
    setIsCreating(false);
    window.dispatchEvent(new CustomEvent("zyrochat:workspace-changed", { detail: { projectId: id } }));
  };

  const handleCreateWorkspace = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const newProj: Project = {
      id: "proj-" + Date.now(),
      name: newName.trim(),
      description: "",
      instructions: "",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const updated = [...projects, newProj];
    setProjects(updated);
    saveProjects(updated);
    setActiveProjId(newProj.id);
    setActiveProjectId(newProj.id);
    setNewName("");
    setIsCreating(false);
    setOpen(false);
    window.dispatchEvent(new CustomEvent("zyrochat:workspace-changed", { detail: { projectId: newProj.id } }));
  };

  const handleDeleteWorkspace = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = projects.filter((p) => p.id !== id);
    setProjects(updated);
    saveProjects(updated);
    if (activeProjId === id) {
      setActiveProjId(null);
      setActiveProjectId(null);
    }
    window.dispatchEvent(new CustomEvent("zyrochat:workspace-changed", { detail: { projectId: getActiveProjectId() } }));
  };

  return (
    <div className="relative inline-flex">
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className={`flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition cursor-pointer max-w-[140px] sm:max-w-[190px] ${
          open || currentProject
            ? "border-cyan-500/50 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300"
            : "border-slate-200/80 bg-white text-slate-600 shadow-sm hover:border-slate-300 dark:border-slate-800 dark:bg-[#12151e] dark:text-slate-300 dark:hover:border-slate-700"
        }`}
        title={currentProject ? `Workspace: ${currentProject.name}` : "Switch workspace"}
        aria-label="Select workspace"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Folder size={14} className="text-cyan-500 shrink-0" />
        <span className="truncate">
          {currentProject ? currentProject.name : "Workspace"}
        </span>
        <ChevronDown
          size={12}
          className={`text-slate-400 shrink-0 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
        />
      </button>

      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                ref={menuRef}
                initial={{ opacity: 0, scale: 0.96, y: -6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: -6 }}
                transition={{ duration: 0.12 }}
                role="menu"
                aria-label="Workspaces menu"
                style={{
                  position: "fixed",
                  top: coords.top,
                  left: coords.left,
                  width: coords.width,
                }}
                className="z-popover rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl backdrop-blur-md dark:border-slate-800 dark:bg-[#12151e] space-y-1.5"
              >
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 border-b border-slate-100 dark:border-slate-800/70">
                  Workspaces
                </div>

                <div className="max-h-56 overflow-y-auto space-y-0.5 pr-0.5 [scrollbar-width:thin]">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleSelectWorkspace(null)}
                    className={`flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-xs text-left transition cursor-pointer ${
                      activeProjId === null
                        ? "bg-cyan-500/10 text-cyan-700 font-semibold dark:text-cyan-300"
                        : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/[0.06]"
                    }`}
                  >
                    <span className="truncate">Default Workspace</span>
                    {activeProjId === null && <Check size={13} className="text-cyan-500 shrink-0" />}
                  </button>

                  {projects.length === 0 ? (
                    <p className="px-2.5 py-2 text-[11px] text-slate-400 dark:text-slate-500 italic">
                      No custom workspaces yet
                    </p>
                  ) : (
                    projects.map((p) => (
                      <div
                        key={p.id}
                        role="menuitem"
                        onClick={() => handleSelectWorkspace(p.id)}
                        className={`group flex items-center justify-between rounded-xl px-2.5 py-1.5 text-xs cursor-pointer transition ${
                          activeProjId === p.id
                            ? "bg-cyan-500/10 text-cyan-700 font-semibold dark:text-cyan-300"
                            : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/[0.06]"
                        }`}
                      >
                        <span className="truncate flex-1">{p.name}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          {activeProjId === p.id && <Check size={13} className="text-cyan-500" />}
                          <button
                            type="button"
                            onClick={(e) => handleDeleteWorkspace(p.id, e)}
                            className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-red-500 transition cursor-pointer"
                            title="Delete workspace"
                            aria-label={`Delete ${p.name}`}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <hr className="border-slate-100 dark:border-slate-800/80" />

                {isCreating ? (
                  <form onSubmit={handleCreateWorkspace} className="space-y-1.5 p-1">
                    <div className="flex items-center justify-between text-[11px] font-medium text-slate-700 dark:text-slate-200">
                      <span>New Workspace</span>
                      <button
                        type="button"
                        onClick={() => setIsCreating(false)}
                        className="text-slate-400 hover:text-slate-600 cursor-pointer"
                        aria-label="Cancel new workspace"
                      >
                        <X size={12} />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Workspace name..."
                      autoFocus
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-[#0d1018] dark:text-slate-200"
                    />
                    <button
                      type="submit"
                      disabled={!newName.trim()}
                      className="w-full rounded-lg bg-cyan-600 py-1 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50 cursor-pointer"
                    >
                      Create
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsCreating(true)}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-medium text-cyan-600 hover:bg-cyan-50 dark:text-cyan-400 dark:hover:bg-cyan-950/30 cursor-pointer"
                  >
                    <FolderPlus size={13} />
                    <span>New Workspace...</span>
                  </button>
                )}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}
