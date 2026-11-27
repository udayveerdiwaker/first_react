import {
  ArrowUp,
  ArrowDown,
  Mic,
  Square,
  Plus,
  FileText,
  X,
  Laptop,
  Code2,
  Camera,
  Image as ImageIcon,
  Globe,
  Sparkles,
  FolderOpen,
  Palette,
  SlidersHorizontal,
  Check,
} from "lucide-react";
import { useRef, useEffect, useState } from "react";
import type React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { processUploadedFile, FILE_QUICK_ACTIONS } from "../utils/fileExtractor";
import type { ProcessedFile } from "../utils/fileExtractor";
import VoiceInputPanel from "./VoiceInputPanel";
import ModeSelector from "./dropdown";
import type { AspectRatioOption } from "./ImageGenerationToggle";

interface ChatInputProps {
  input: string;
  setInput: (value: string) => void;
  onSend: (overrideInput?: string, overrideFiles?: any[], hour?: string | null, timezone?: string) => void;
  onStop?: () => void;
  loading: boolean;
  interactionLocked?: boolean;
  webSearchEnabled?: boolean;
  setWebSearchEnabled?: (enabled: boolean) => void;
  mode?: string;
  setMode?: (mode: string) => void;
  onSendImage?: (prompt: string, options?: { aspectRatio?: AspectRatioOption }) => void;
  externalPromptToEdit?: string | null;
  onClearExternalPrompt?: () => void;
  showScrollDown?: boolean;
  onScrollToBottom?: () => void;
  hasNewBelow?: boolean;
  onOpenStudio?: () => void;
  onOpenLibrary?: () => void;
  isNewChat?: boolean;
}

const IMAGE_STYLE_PRESETS = [
  { label: "Photorealistic", promptSuffix: "photorealistic, 8k resolution, ultra-detailed, cinematic lighting" },
  { label: "Cinematic 3D", promptSuffix: "cinematic 3D render, octane render, Unreal Engine 5, volumetric lighting" },
  { label: "Anime / Manga", promptSuffix: "anime style, Makoto Shinkai aesthetic, vibrant colors, detailed line art" },
  { label: "Cyberpunk", promptSuffix: "cyberpunk, neon glow, futuristic city, atmospheric fog" },
  { label: "Minimalist Vector", promptSuffix: "clean minimalist vector art, flat design, elegant modern graphic" },
  { label: "Fantasy Art", promptSuffix: "epic fantasy digital painting, intricate detail, magical atmosphere" },
];

const ASPECT_RATIO_OPTIONS: { value: AspectRatioOption; label: string }[] = [
  { value: "1:1", label: "1:1 Square" },
  { value: "16:9", label: "16:9 Wide" },
  { value: "9:16", label: "9:16 Portrait" },
  { value: "4:3", label: "4:3 Classic" },
  { value: "3:2", label: "3:2 Photo" },
];

export default function ChatInput({
  input,
  setInput,
  onSend,
  onStop,
  loading,
  interactionLocked = false,
  webSearchEnabled = false,
  setWebSearchEnabled,
  mode,
  setMode,
  onSendImage,
  externalPromptToEdit,
  onClearExternalPrompt,
  showScrollDown = false,
  onScrollToBottom,
  hasNewBelow = false,
  onOpenStudio,
  onOpenLibrary,
  isNewChat = false,
}: ChatInputProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const plusMenuRef = useRef<HTMLDivElement>(null);
  const imageOptionsRef = useRef<HTMLDivElement>(null);

  const [attachedFiles, setAttachedFiles] = useState<ProcessedFile[]>([]);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [imageOptionsOpen, setImageOptionsOpen] = useState(false);
  const [fileWarning, setFileWarning] = useState<string | null>(null);
  const [isProcessingFiles, setIsProcessingFiles] = useState(false);
  const [voicePanelOpen, setVoicePanelOpen] = useState(false);
  const [imageMode, setImageMode] = useState(mode === "image");
  const [imageAspectRatio, setImageAspectRatio] = useState<AspectRatioOption>("1:1");

  // Sync mode with imageMode
  useEffect(() => {
    if (mode === "image") {
      setImageMode(true);
    } else if (mode && mode !== "auto") {
      setImageMode(false);
    }
  }, [mode]);

  // Sync external prompt when user chooses to edit an image prompt
  useEffect(() => {
    if (externalPromptToEdit) {
      setInput(externalPromptToEdit);
      setImageMode(true);
      if (textareaRef.current) {
        textareaRef.current.focus();
      }
      onClearExternalPrompt?.();
    }
  }, [externalPromptToEdit, onClearExternalPrompt, setInput]);

  // Resize textarea dynamically with max-height internal scroll & cursor preservation
  useEffect(() => {
    if (!textareaRef.current) return;
    const start = textareaRef.current.selectionStart;
    const end = textareaRef.current.selectionEnd;

    textareaRef.current.style.height = "auto";
    const scrollHeight = textareaRef.current.scrollHeight;
    const maxHeight = 190;
    const minHeight = 44;
    const newHeight = Math.min(Math.max(scrollHeight, minHeight), maxHeight);

    textareaRef.current.style.height = `${newHeight}px`;
    textareaRef.current.style.overflowY = scrollHeight > maxHeight ? "auto" : "hidden";

    if (document.activeElement === textareaRef.current && start !== null && end !== null) {
      textareaRef.current.setSelectionRange(start, end);
    }
  }, [input]);

  // Close popups on outside click or Escape key
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (plusMenuRef.current && !plusMenuRef.current.contains(e.target as Node)) {
        setPlusMenuOpen(false);
      }
      if (imageOptionsRef.current && !imageOptionsRef.current.contains(e.target as Node)) {
        setImageOptionsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPlusMenuOpen(false);
        setImageOptionsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  // Smart autofocus when a new chat opens (only if no dialog/modal is active)
  useEffect(() => {
    if (!isNewChat || interactionLocked) return;
    if (typeof document === "undefined") return;
    const hasOpenDialog = Boolean(document.querySelector('[role="dialog"], [aria-modal="true"]'));
    if (!hasOpenDialog) {
      textareaRef.current?.focus();
    }
  }, [isNewChat, interactionLocked]);

  // Smart global typing capture: typing while main chat is active focuses the composer safely
  useEffect(() => {
    const handleGlobalTyping = (e: KeyboardEvent) => {
      if (interactionLocked || plusMenuOpen || imageOptionsOpen || voicePanelOpen) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.length !== 1) return; // Ignore Enter, Shift, Escape, Arrows, Tab, etc.

      const active = document.activeElement as HTMLElement | null;
      if (active) {
        const tag = active.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          tag === "BUTTON" ||
          tag === "A" ||
          active.isContentEditable ||
          active.closest('[role="dialog"], [aria-modal="true"], [role="listbox"], [role="menu"]')
        ) {
          return;
        }
      }

      if (document.querySelector('[role="dialog"], [aria-modal="true"]')) {
        return;
      }

      if (textareaRef.current && document.activeElement !== textareaRef.current) {
        textareaRef.current.focus();
      }
    };

    window.addEventListener("keydown", handleGlobalTyping);
    return () => window.removeEventListener("keydown", handleGlobalTyping);
  }, [interactionLocked, plusMenuOpen, imageOptionsOpen, voicePanelOpen]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setIsProcessingFiles(true);
      const filesArray = Array.from(e.target.files);

      const uniqueFiles: File[] = [];
      let duplicateCount = 0;
      for (const file of filesArray) {
        const isDuplicate = attachedFiles.some(
          (af) => af.name === file.name && af.size === file.size
        );
        if (isDuplicate) {
          duplicateCount++;
        } else {
          uniqueFiles.push(file);
        }
      }

      if (duplicateCount > 0) {
        setFileWarning(`${duplicateCount} duplicate file(s) omitted.`);
        setTimeout(() => setFileWarning(null), 4000);
      }

      const processed = await Promise.all(
        uniqueFiles.map((f) => processUploadedFile(f))
      );

      const errors = processed.filter((f) => f.status === "error");
      if (errors.length > 0) {
        setFileWarning(
          errors[0].errorMessage || "One or more files could not be processed."
        );
        setTimeout(() => setFileWarning(null), 5000);
      }

      const valid = processed.filter((f) => f.status !== "error");
      if (valid.length > 0) {
        setAttachedFiles((prev) => [...prev, ...valid]);
      }

      setIsProcessingFiles(false);
      setPlusMenuOpen(false);
      e.target.value = "";
    }
  };

  const removeFile = (index: number) => {
    setAttachedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = (customText?: string) => {
    if (loading || interactionLocked) return;

    const textToSend = typeof customText === "string" ? customText : input;
    if (!textToSend.trim() && attachedFiles.length === 0) return;

    if (voicePanelOpen) {
      setVoicePanelOpen(false);
    }

    if (imageMode && onSendImage) {
      onSendImage(textToSend, { aspectRatio: imageAspectRatio });
      setAttachedFiles([]);
      setInput("");
      setImageMode(false);
      setImageOptionsOpen(false);
      if (textareaRef.current) {
        textareaRef.current.style.height = "44px";
        textareaRef.current.style.overflowY = "hidden";
      }
      return;
    }

    onSend(textToSend, attachedFiles);
    setAttachedFiles([]);
    setInput("");

    if (textareaRef.current) {
      textareaRef.current.style.height = "44px";
      textareaRef.current.style.overflowY = "hidden";
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!loading) {
        handleSubmit();
      }
    }
  };

  const canSubmit = !interactionLocked && (Boolean(input.trim()) || attachedFiles.length > 0);

  return (
    <div className="sticky bottom-0 z-composer w-full px-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1 sm:px-6 sm:pb-3 pointer-events-none">
      <div className="mx-auto max-w-3xl xl:max-w-4xl pointer-events-auto relative">
        {/* Floating Jump to Latest Messages Button (No standalone Stop Generation button) */}
        <div className="absolute -top-11 right-0 flex items-center justify-end px-1 pointer-events-none z-floating-button">
          <div className="pointer-events-auto">
            <AnimatePresence>
              {showScrollDown && (
                <motion.button
                  type="button"
                  initial={{ opacity: 0, scale: 0.9, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.9, y: 8 }}
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={onScrollToBottom}
                  className="flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/95 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xl backdrop-blur-md transition hover:border-cyan-500/50 dark:border-slate-800/90 dark:bg-[#11141d]/95 dark:text-slate-200 cursor-pointer"
                  aria-label="Scroll to latest messages"
                >
                  <ArrowDown size={13} className="text-cyan-500" />
                  <span>{hasNewBelow ? "New messages" : "Latest messages"}</span>
                  {hasNewBelow && (
                    <span className="flex h-2 w-2 rounded-full bg-cyan-400 animate-ping ml-0.5" />
                  )}
                </motion.button>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Voice Input Panel */}
        <VoiceInputPanel
          isOpen={voicePanelOpen}
          onClose={() => setVoicePanelOpen(false)}
          onSend={(transcript) => {
            if (imageMode && onSendImage) {
              onSendImage(transcript, { aspectRatio: imageAspectRatio });
              setAttachedFiles([]);
              setInput("");
              setImageMode(false);
              setVoicePanelOpen(false);
              return;
            }
            onSend(transcript, attachedFiles);
            setAttachedFiles([]);
            setInput("");
            setVoicePanelOpen(false);
          }}
          onInsert={(transcript) => {
            setInput(input ? `${input.trim()} ${transcript}` : transcript);
            setVoicePanelOpen(false);
          }}
        />

        {/* Hidden File Inputs (always mounted) */}
        <input type="file" id="file-upload-doc" className="hidden" onChange={handleFileChange} multiple />
        <input type="file" id="file-upload-image" accept="image/*" className="hidden" onChange={handleFileChange} multiple />
        <input type="file" id="file-upload-code" accept=".js,.ts,.tsx,.jsx,.py,.html,.css,.json,.md,.sql,.sh,.c,.cpp" className="hidden" onChange={handleFileChange} multiple />
        <input type="file" id="file-upload-camera" accept="image/*" capture="environment" className="hidden" onChange={handleFileChange} />

        {/* Clean, ChatGPT-Inspired Composer Container */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmit();
          }}
          className="relative rounded-3xl border border-slate-200/90 bg-white/95 shadow-[0_6px_28px_rgb(0,0,0,0.06)] backdrop-blur-md transition-all focus-within:border-cyan-500/60 focus-within:ring-1 focus-within:ring-cyan-500/20 dark:border-slate-800/90 dark:bg-[#131722]/95 dark:shadow-[0_10px_36px_rgba(0,0,0,0.45)]"
        >
          {/* File Processing Indicator */}
          {isProcessingFiles && (
            <div className="flex items-center gap-2 border-b border-cyan-500/20 bg-cyan-500/10 px-4 py-1.5 text-xs text-cyan-600 dark:text-cyan-400 rounded-t-3xl">
              <span className="h-2 w-2 rounded-full bg-cyan-400 animate-ping" />
              <span>Processing and extracting file contents...</span>
            </div>
          )}

          {/* File Warning Banner */}
          {fileWarning && (
            <div className="flex items-center justify-between border-b border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-xs text-amber-600 dark:text-amber-400 rounded-t-3xl">
              <span>{fileWarning}</span>
              <button
                type="button"
                onClick={() => setFileWarning(null)}
                className="text-amber-500 hover:text-amber-700 ml-2 cursor-pointer"
              >
                <X size={13} />
              </button>
            </div>
          )}

          {/* File attachment preview chips */}
          {attachedFiles.length > 0 && (
            <div className="border-b border-slate-100 px-4 py-2.5 dark:border-slate-800/80 space-y-2">
              <div className="flex flex-wrap gap-2">
                {attachedFiles.map((file, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-[#171a25] dark:text-slate-300"
                  >
                    <FileText size={13} className="text-cyan-500 shrink-0" />
                    <div className="flex flex-col min-w-0">
                      <span className="truncate max-w-[140px] font-medium text-[11px]">
                        {file.name}
                      </span>
                      <span className="text-[9px] text-slate-400">
                        {(file.size / 1024).toFixed(1)} KB
                        {file.lineCount ? ` • ${file.lineCount} lines` : ""}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFile(i)}
                      className="ml-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      aria-label="Remove attachment"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>

              {/* Quick Prompt Pills for Files */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-[11px] [scrollbar-width:none]">
                <Sparkles size={12} className="text-amber-500 shrink-0" />
                <span className="text-slate-400 shrink-0">Ask:</span>
                {FILE_QUICK_ACTIONS.map((action, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSubmit(action.prompt)}
                    className="rounded-lg border border-slate-200/80 bg-white px-2 py-0.5 text-slate-600 hover:border-cyan-500/50 hover:bg-cyan-50/50 hover:text-cyan-600 dark:border-slate-800 dark:bg-[#131620] dark:text-slate-300 dark:hover:border-cyan-500/40 dark:hover:bg-cyan-950/30 dark:hover:text-cyan-300 shrink-0 transition cursor-pointer"
                  >
                    {action.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Spacious Main Typing Area */}
          <div className="px-4 pt-3.5 pb-1.5">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                imageMode
                  ? "Describe the image you want to create..."
                  : "Message ZyroChat..."
              }
              disabled={interactionLocked}
              rows={1}
              className="w-full resize-none bg-transparent text-sm text-slate-900 placeholder:text-slate-400 outline-none leading-relaxed dark:text-slate-100 dark:placeholder:text-slate-500 [scrollbar-width:thin] [scrollbar-color:rgba(156,163,175,0.4)_transparent]"
            />
          </div>

          {/* Minimal Bottom Toolbar: (+) Button & Active Mode Pills on Left | Voice & Theme Send Button on Right */}
          <div className="flex items-center justify-between px-3 pb-2.5 pt-1 gap-2">
            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
              {/* Plus (+) Button & Organized Tools Popup */}
              <div className="relative" ref={plusMenuRef}>
                <button
                  type="button"
                  onClick={() => !interactionLocked && setPlusMenuOpen((prev) => !prev)}
                  disabled={interactionLocked}
                  className={`flex h-8 w-8 items-center justify-center rounded-full border transition-colors cursor-pointer ${
                    plusMenuOpen
                      ? "border-cyan-500/50 bg-cyan-500/10 text-cyan-600 dark:text-cyan-400"
                      : "border-slate-200/80 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700/80 dark:bg-white/[0.05] dark:text-slate-300 dark:hover:bg-white/[0.1] dark:hover:text-white"
                  }`}
                  title="Add files & AI tools"
                  aria-label="Open tools menu"
                  aria-expanded={plusMenuOpen}
                >
                  <Plus size={16} className={`transition-transform duration-150 ${plusMenuOpen ? "rotate-45" : ""}`} />
                </button>

                <AnimatePresence>
                  {plusMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.96, y: 6 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.96, y: 6 }}
                      transition={{ duration: 0.12 }}
                      className="absolute bottom-full left-0 z-dropdown mb-2 w-64 max-w-[calc(100vw-24px)] max-h-[65vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl backdrop-blur-md dark:border-slate-800 dark:bg-[#141824] space-y-2"
                    >
                      {/* Group 1: Attachments */}
                      <div>
                        <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                          Attachments
                        </p>
                        <div className="space-y-0.5">
                          <button
                            type="button"
                            onClick={() => document.getElementById("file-upload-doc")?.click()}
                            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/[0.06] cursor-pointer"
                          >
                            <Laptop size={14} className="text-slate-400" />
                            <span>Upload files</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => document.getElementById("file-upload-image")?.click()}
                            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/[0.06] cursor-pointer"
                          >
                            <ImageIcon size={14} className="text-slate-400" />
                            <span>Upload images</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => document.getElementById("file-upload-code")?.click()}
                            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/[0.06] cursor-pointer"
                          >
                            <Code2 size={14} className="text-slate-400" />
                            <span>Attach code / documents</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => document.getElementById("file-upload-camera")?.click()}
                            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/[0.06] cursor-pointer"
                          >
                            <Camera size={14} className="text-slate-400" />
                            <span>Take photo</span>
                          </button>
                        </div>
                      </div>

                      <hr className="border-slate-100 dark:border-slate-800/80" />

                      {/* Group 2: AI Tools */}
                      <div>
                        <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                          AI Tools
                        </p>
                        <div className="space-y-0.5">
                          {onSendImage && (
                            <button
                              type="button"
                              onClick={() => {
                                const next = !imageMode;
                                setImageMode(next);
                                if (next) {
                                  setMode?.("image");
                                } else if (mode === "image") {
                                  setMode?.("auto");
                                }
                                setPlusMenuOpen(false);
                                textareaRef.current?.focus();
                              }}
                              className={`flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-xs font-medium transition cursor-pointer ${
                                imageMode
                                  ? "bg-purple-500/10 text-purple-600 dark:text-purple-300"
                                  : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/[0.06]"
                              }`}
                            >
                              <span className="flex items-center gap-2.5">
                                <Palette size={14} className="text-purple-500" />
                                <span>Image Generation</span>
                              </span>
                              {imageMode && <Check size={13} />}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              window.dispatchEvent(new CustomEvent("zyrochat:open-research"));
                              setPlusMenuOpen(false);
                            }}
                            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/[0.06] cursor-pointer"
                          >
                            <Sparkles size={14} className="text-cyan-500" />
                            <span>Deep Research</span>
                          </button>

                          {setWebSearchEnabled && (
                            <button
                              type="button"
                              onClick={() => {
                                setWebSearchEnabled(!webSearchEnabled);
                                setPlusMenuOpen(false);
                              }}
                              className={`flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-xs font-medium transition cursor-pointer ${
                                webSearchEnabled
                                  ? "bg-cyan-500/10 text-cyan-600 dark:text-cyan-300"
                                  : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/[0.06]"
                              }`}
                            >
                              <span className="flex items-center gap-2.5">
                                <Globe size={14} className="text-cyan-500" />
                                <span>Web Search</span>
                              </span>
                              {webSearchEnabled && <Check size={13} />}
                            </button>
                          )}
                        </div>
                      </div>

                      <hr className="border-slate-100 dark:border-slate-800/80" />

                      {/* Group 3: Additional Features */}
                      {(onOpenStudio || onOpenLibrary) && (
                        <div>
                          <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                            Additional Features
                          </p>
                          <div className="space-y-0.5">
                            {onOpenStudio && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPlusMenuOpen(false);
                                  onOpenStudio();
                                }}
                                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/[0.06] cursor-pointer"
                              >
                                <Sparkles size={14} className="text-purple-400" />
                                <span>AI Image Studio</span>
                              </button>
                            )}

                            {onOpenLibrary && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPlusMenuOpen(false);
                                  onOpenLibrary();
                                }}
                                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/[0.06] cursor-pointer"
                              >
                                <FolderOpen size={14} className="text-cyan-400" />
                                <span>Image Gallery</span>
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Portaled Auto / Mode Selector */}
              {mode && setMode && (
                <ModeSelector mode={mode} setMode={setMode} dropDirection="up" align="left" />
              )}

              {/* Compact Selected-Mode Indicators (Only shown when active) */}
              {imageMode && (
                <div className="relative flex items-center gap-1" ref={imageOptionsRef}>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-purple-500/30 bg-purple-500/10 px-2.5 py-1 text-[11px] font-medium text-purple-600 dark:text-purple-300">
                    <Palette size={12} />
                    <span>Image ({imageAspectRatio})</span>
                    <button
                      type="button"
                      onClick={() => setImageOptionsOpen((prev) => !prev)}
                      className="ml-0.5 rounded-full p-0.5 hover:bg-purple-500/20 transition cursor-pointer"
                      title="Image style & studio options"
                      aria-label="Image options"
                    >
                      <SlidersHorizontal size={11} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setImageMode(false);
                        setImageOptionsOpen(false);
                        if (mode === "image") setMode?.("auto");
                      }}
                      className="rounded-full p-0.5 hover:bg-purple-500/20 transition cursor-pointer"
                      title="Exit Image mode"
                      aria-label="Exit Image mode"
                    >
                      <X size={11} />
                    </button>
                  </span>

                  {/* Compact Expandable Image Settings Popup */}
                  <AnimatePresence>
                    {imageOptionsOpen && (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.96, y: 6 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.96, y: 6 }}
                        transition={{ duration: 0.12 }}
                        className="absolute bottom-full left-0 z-dropdown mb-2 w-72 max-w-[calc(100vw-24px)] rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl dark:border-slate-800 dark:bg-[#141824] space-y-2.5"
                      >
                        <div className="space-y-1">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            Aspect Ratio
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {ASPECT_RATIO_OPTIONS.map((opt) => (
                              <button
                                key={opt.value}
                                type="button"
                                onClick={() => setImageAspectRatio(opt.value)}
                                className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                                  imageAspectRatio === opt.value
                                    ? "border-purple-500 bg-purple-500/15 text-purple-600 dark:text-purple-300"
                                    : "border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5"
                                }`}
                              >
                                {opt.value}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-1">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            Style Presets
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {IMAGE_STYLE_PRESETS.map((preset) => (
                              <button
                                key={preset.label}
                                type="button"
                                onClick={() => {
                                  if (!input.trim()) {
                                    setInput(preset.promptSuffix);
                                  } else if (!input.toLowerCase().includes(preset.label.toLowerCase())) {
                                    setInput(`${input.trim()}, ${preset.promptSuffix}`);
                                  }
                                  setImageOptionsOpen(false);
                                  textareaRef.current?.focus();
                                }}
                                className="rounded-lg border border-purple-500/20 bg-purple-500/5 px-2 py-0.5 text-[10px] text-purple-700 dark:text-purple-300 hover:bg-purple-500/15 transition cursor-pointer"
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {(onOpenStudio || onOpenLibrary) && (
                          <div className="flex items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                            {onOpenStudio && (
                              <button
                                type="button"
                                onClick={() => {
                                  setImageOptionsOpen(false);
                                  onOpenStudio();
                                }}
                                className="flex-1 flex items-center justify-center gap-1 rounded-xl border border-purple-500/30 bg-purple-500/10 py-1.5 text-[11px] font-medium text-purple-600 dark:text-purple-300 hover:bg-purple-500/20 cursor-pointer"
                              >
                                <Sparkles size={11} />
                                <span>Studio</span>
                              </button>
                            )}
                            {onOpenLibrary && (
                              <button
                                type="button"
                                onClick={() => {
                                  setImageOptionsOpen(false);
                                  onOpenLibrary();
                                }}
                                className="flex-1 flex items-center justify-center gap-1 rounded-xl border border-cyan-500/30 bg-cyan-500/10 py-1.5 text-[11px] font-medium text-cyan-600 dark:text-cyan-300 hover:bg-cyan-500/20 cursor-pointer"
                              >
                                <FolderOpen size={11} />
                                <span>Library</span>
                              </button>
                            )}
                          </div>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}

              {webSearchEnabled && (
                <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-medium text-cyan-600 dark:text-cyan-300">
                  <Globe size={11} />
                  <span>Search</span>
                  {setWebSearchEnabled && (
                    <button
                      type="button"
                      onClick={() => setWebSearchEnabled(false)}
                      className="ml-0.5 rounded-full p-0.5 hover:bg-cyan-500/20 cursor-pointer"
                      aria-label="Disable web search"
                    >
                      <X size={10} />
                    </button>
                  )}
                </span>
              )}
            </div>

            {/* Right-aligned Voice & Theme-Matching Circular Send Button */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setVoicePanelOpen(true)}
                disabled={interactionLocked}
                className={`flex h-8 w-8 items-center justify-center rounded-full border transition-all cursor-pointer ${
                  voicePanelOpen
                    ? "border-cyan-500 bg-cyan-500/15 text-cyan-600 dark:text-cyan-400"
                    : "border-transparent text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/[0.08] dark:hover:text-white"
                }`}
                title="Voice input"
                aria-label="Voice input"
              >
                <Mic size={16} />
              </button>

              <button
                type={loading ? "button" : "submit"}
                onClick={() => {
                  if (loading) {
                    onStop?.();
                  }
                }}
                disabled={loading ? false : !canSubmit}
                className={`flex h-8 w-8 items-center justify-center rounded-full transition-all duration-200 active:scale-95 cursor-pointer ${
                  loading
                    ? "bg-slate-800 text-white hover:bg-slate-700 dark:bg-slate-200 dark:text-slate-900 dark:hover:bg-white shadow-sm"
                    : imageMode
                    ? "bg-purple-600 text-white hover:bg-purple-500 dark:bg-purple-500 dark:hover:bg-purple-400 shadow-sm disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-600 disabled:cursor-not-allowed"
                    : "bg-cyan-600 text-white hover:bg-cyan-500 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400 shadow-sm disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-600 disabled:cursor-not-allowed"
                }`}
                title={
                  loading
                    ? "Stop generating"
                    : imageMode
                    ? "Generate Image"
                    : "Send message (Enter)"
                }
                aria-label={
                  loading
                    ? "Stop generation"
                    : imageMode
                    ? "Generate Image"
                    : "Send message"
                }
              >
                {loading ? (
                  <Square size={12} fill="currentColor" />
                ) : (
                  <ArrowUp size={16} strokeWidth={2.5} />
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
