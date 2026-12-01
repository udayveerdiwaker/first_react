import React, { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  Sparkles,
  Wand2,
  X,
  RotateCcw,
  Download,
  Copy,
  Check,
  Trash2,
  Shuffle,
  Sliders,
  Image as ImageIcon,
  Eye,
  RefreshCw,
  FolderOpen,
  BookOpen,
  HelpCircle,
  Maximize2,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
  Info,
  ArrowUpRight,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import type { AspectRatioOption } from "./ImageGenerationToggle";
import type { ImageGenerationInfo, ImageStudioConfig } from "../agent/types";
import { useNotification } from "../context/NotificationContext";
import { useGuestTrial, GuestLimitError } from "../context/GuestTrialContext";
import {
  generateImageApi,
  fetchImageConfigApi,
  enhancePromptApi,
  createVariationApi,
  deleteImageApi,
  cancelImageApi,
} from "../store/chatStore";
import { getBackendUrl } from "../utils/backendUrl";
import ImageStudioGuideDrawer, { type GuideLanguage } from "./ImageStudioGuideDrawer";

interface ImageStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialPrompt?: string;
  initialAspectRatio?: AspectRatioOption;
  onOpenLibrary?: () => void;
  onInsertToChat?: (imageGen: ImageGenerationInfo) => void;
}

const DEFAULT_ASPECT_RATIOS: {
  id: AspectRatioOption;
  label: string;
  desc: string;
  iconW: number;
  iconH: number;
  resLabel: string;
}[] = [
  { id: "1:1", label: "Square", desc: "1:1 • Profile & Social", iconW: 16, iconH: 16, resLabel: "1024×1024" },
  { id: "16:9", label: "Landscape", desc: "16:9 • Desktop & Banner", iconW: 24, iconH: 13.5, resLabel: "1280×720" },
  { id: "9:16", label: "Portrait", desc: "9:16 • Mobile & Stories", iconW: 13.5, iconH: 24, resLabel: "720×1280" },
  { id: "4:3", label: "Standard", desc: "4:3 • Classic Art & Print", iconW: 20, iconH: 15, resLabel: "1024×768" },
  { id: "3:2", label: "Photography", desc: "3:2 • 35mm Film Still", iconW: 21, iconH: 14, resLabel: "1200×800" },
];

const PROMPT_INSPIRATIONS: {
  title: string;
  icon: string;
  prompt: string;
  style: string;
  aspectRatio: AspectRatioOption;
}[] = [
  {
    title: "Cinematic Portrait",
    icon: "👤",
    prompt: "Cinematic close-up portrait of a cybernetic warrior in heavy rain, volumetric cyan and magenta neon lights, sharp 85mm lens focus, f/1.4 aperture, detailed skin texture, 8k raw photo",
    style: "cinematic",
    aspectRatio: "9:16",
  },
  {
    title: "Realistic Landscape",
    icon: "🏔️",
    prompt: "Photorealistic mountain landscape during golden hour sunset, dramatic clouds, warm sunlight reflections on snow peaks, 85mm lens, f/1.4 aperture, detailed rocky textures, 8k resolution, raw photography",
    style: "photorealistic",
    aspectRatio: "16:9",
  },
  {
    title: "3D Cartoon Character",
    icon: "🧸",
    prompt: "Cute 3D animated baby red panda explorer wearing a tiny leather aviator jacket and goggles, Pixar and Disney style, soft studio lighting, octane render, unreal engine 5, ray-traced reflections",
    style: "3d-render",
    aspectRatio: "1:1",
  },
  {
    title: "Product Advertisement",
    icon: "💎",
    prompt: "Luxury minimalist perfume bottle on a sleek black obsidian stone pedestal, delicate water splashes and soft mist, dramatic luxury rim lighting, high-end commercial product photography, 8k",
    style: "minimalist",
    aspectRatio: "1:1",
  },
  {
    title: "Anime Illustration",
    icon: "🌸",
    prompt: "Vibrant anime illustration of a girl with glowing spirit butterflies in an enchanted cherry blossom forest, Makoto Shinkai aesthetic, Studio Ghibli colors, expressive linework, masterpiece",
    style: "anime",
    aspectRatio: "16:9",
  },
];

// Contextual Bilingual Help Tooltip
function HelpTooltip({
  textEn,
  textHi,
  language,
}: {
  textEn: string;
  textHi: string;
  language: GuideLanguage;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative inline-flex items-center ml-1">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setShow(!show);
        }}
        onMouseEnter={() => setShow(true)}
        onMouseLeave={() => setShow(false)}
        className="text-gray-400 hover:text-purple-300 p-0.5 rounded transition-colors cursor-pointer"
        aria-label="Help & description"
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>
      <AnimatePresence>
        {show && (
          <motion.div
            initial={{ opacity: 0, y: 4, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.95 }}
            className="absolute left-0 bottom-full mb-1.5 w-64 p-2.5 rounded-xl bg-[#090f17] border border-purple-500/40 text-[11px] text-gray-200 shadow-2xl z-50 pointer-events-none leading-relaxed"
          >
            {language === "hi" ? textHi : textEn}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function ImageStudioModal({
  isOpen,
  onClose,
  initialPrompt = "",
  initialAspectRatio = "1:1",
  onOpenLibrary,
  onInsertToChat,
}: ImageStudioModalProps) {
  const { confirm, notify } = useNotification();
  const { refreshGuestUsage } = useGuestTrial();
  // Mode selection: Standard vs Classic
  const [studioMode, setStudioMode] = useState<"standard" | "classic">("standard");
  const [guideOpen, setGuideOpen] = useState(false);
  const [helpLanguage, setHelpLanguage] = useState<GuideLanguage>("en");

  // Studio config & capabilities from backend
  const [config, setConfig] = useState<ImageStudioConfig | null>(null);

  // Form State
  const [prompt, setPrompt] = useState(initialPrompt);
  const [negativePrompt, setNegativePrompt] = useState("");
  const [aspectRatio, setAspectRatio] = useState<AspectRatioOption>(initialAspectRatio);
  const [selectedStyle, setSelectedStyle] = useState<string>("cinematic");
  const [selectedModel, setSelectedModel] = useState<string>("flux");
  const [seed, setSeed] = useState<number | "">("");
  const [cfgScale, setCfgScale] = useState<number>(7.5);
  const [steps, setSteps] = useState<number>(30);
  const [outputCount, setOutputCount] = useState<number>(1);
  const [outputFormat, setOutputFormat] = useState<"png" | "jpeg" | "webp">("jpeg");
  const [customWidth, setCustomWidth] = useState<number>(1024);
  const [customHeight, setCustomHeight] = useState<number>(1024);

  // Reference Image Upload State
  const [referenceImage, setReferenceImage] = useState<string | null>(null);
  const [referenceFileName, setReferenceFileName] = useState<string | null>(null);

  // Prompt Enhancement Preview State
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [enhancedPreview, setEnhancedPreview] = useState<{
    original: string;
    enhanced: string;
    negative: string;
  } | null>(null);

  // Generation State
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [currentGeneration, setCurrentGeneration] = useState<ImageGenerationInfo | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeGenerationId, setActiveGenerationId] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Lightbox State
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [lightboxScale, setLightboxScale] = useState(1);
  const [showLightboxMeta, setShowLightboxMeta] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const backendUrl = getBackendUrl();

  // Elapsed generation timer
  useEffect(() => {
    if (!isGenerating) {
      setElapsedSeconds(0);
      return;
    }
    const interval = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [isGenerating]);

  // Load backend configuration and capabilities on mount
  useEffect(() => {
    if (isOpen) {
      fetchImageConfigApi()
        .then((cfg) => {
          if (cfg) {
            setConfig(cfg);
            if (cfg.defaultModel) setSelectedModel(cfg.defaultModel);
          }
        })
        .catch(() => {});
    }
  }, [isOpen]);

  // Sync initial prompt when opened
  useEffect(() => {
    if (initialPrompt && initialPrompt !== prompt) {
      setPrompt(initialPrompt);
    }
    if (initialAspectRatio && initialAspectRatio !== aspectRatio) {
      setAspectRatio(initialAspectRatio);
    }
  }, [initialPrompt, initialAspectRatio, isOpen]);

  // Handle escape key and lightbox navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        if (lightboxOpen) {
          setLightboxOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, lightboxOpen, onClose]);

  // Lock background scroll when lightbox is open
  useEffect(() => {
    if (!lightboxOpen) return;
    const orig = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = orig;
    };
  }, [lightboxOpen]);

  // Prompt Enhancer
  const handleEnhancePrompt = async () => {
    if (!prompt.trim() || isEnhancing) return;
    setIsEnhancing(true);
    try {
      const res = await enhancePromptApi({
        prompt: prompt.trim(),
        style: selectedStyle,
        mode: "enhance",
      });
      if (res && res.enhancedPrompt) {
        setEnhancedPreview({
          original: prompt.trim(),
          enhanced: res.enhancedPrompt,
          negative: res.negativePrompt || "",
        });
      }
    } catch (err: any) {
      console.warn("Enhancement failed:", err.message);
    } finally {
      setIsEnhancing(false);
    }
  };

  const applyEnhancedPrompt = () => {
    if (enhancedPreview) {
      setPrompt(enhancedPreview.enhanced);
      if (enhancedPreview.negative) {
        setNegativePrompt(enhancedPreview.negative);
      }
      setEnhancedPreview(null);
    }
  };

  const rejectEnhancedPrompt = () => {
    setEnhancedPreview(null);
  };

  // Reference Image Upload Handler
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      alert("Reference image must be under 10MB");
      return;
    }

    setReferenceFileName(file.name);
    const reader = new FileReader();
    reader.onload = (event) => {
      if (event.target?.result) {
        setReferenceImage(event.target.result as string);
      }
    };
    reader.readAsDataURL(file);
  };

  const removeReferenceImage = () => {
    setReferenceImage(null);
    setReferenceFileName(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // Use generated image as reference for Img2Img
  const handleUseAsReference = (imageUrl: string) => {
    const fullUrl = imageUrl.startsWith("http") ? imageUrl : `${backendUrl}${imageUrl}`;
    setReferenceImage(fullUrl);
    setReferenceFileName(`Generated Artwork #${currentGeneration?.id.slice(-6) || "ref"}`);
  };

  // Generate Image Action
  const handleGenerate = async () => {
    if (!prompt.trim() || isGenerating) return;

    setIsGenerating(true);
    setGenerationError(null);
    const genId = `studio-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setActiveGenerationId(genId);

    const payload: any = {
      prompt: prompt.trim(),
      aspectRatio,
      outputCount,
      generationId: genId,
    };

    if (studioMode === "classic") {
      payload.model = selectedModel;
      payload.format = outputFormat;
      if (negativePrompt.trim()) payload.negativePrompt = negativePrompt.trim();
      if (typeof seed === "number") payload.seed = seed;
      if (cfgScale) payload.cfgScale = cfgScale;
      if (steps) payload.steps = steps;
      if (customWidth && customHeight) {
        payload.width = customWidth;
        payload.height = customHeight;
      }
    } else {
      // Standard mode applies style preset modifier
      const activeStyle = (config?.styles || []).find((s) => s.id === selectedStyle);
      if (activeStyle && activeStyle.promptModifier) {
        payload.style = selectedStyle;
      }
    }

    try {
      const res = await generateImageApi(payload);
      const imageGen = res?.imageGeneration || res;
      if (imageGen) {
        setCurrentGeneration(imageGen);
      }
      void refreshGuestUsage();
    } catch (err: any) {
      if (err instanceof GuestLimitError) {
        onClose();
        return;
      }
      setGenerationError(err.message || "Failed to generate image");
    } finally {
      setIsGenerating(false);
      setActiveGenerationId(null);
    }
  };

  // Stop Generation Action
  const handleCancelGeneration = async () => {
    if (activeGenerationId) {
      await cancelImageApi(activeGenerationId);
    }
    setIsGenerating(false);
  };

  // Reset Classic Settings
  const handleResetSettings = () => {
    setSelectedModel(config?.defaultModel || "flux");
    setNegativePrompt("");
    setSeed("");
    setCfgScale(7.5);
    setSteps(30);
    setOutputCount(1);
    setOutputFormat("jpeg");
    setCustomWidth(1024);
    setCustomHeight(1024);
  };

  // Randomize Seed
  const handleRandomizeSeed = () => {
    setSeed(Math.floor(Math.random() * 1000000));
  };

  // Copy Prompt
  const handleCopyPrompt = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Variation Action
  const handleMakeVariation = async (imageId: string) => {
    setIsGenerating(true);
    setGenerationError(null);
    try {
      const res = await createVariationApi({
        imageId,
        variationStrength: "subtle",
      });
      const imageGen = res?.imageGeneration || res;
      if (imageGen) {
        setCurrentGeneration(imageGen);
      }
      void refreshGuestUsage();
    } catch (err: any) {
      if (err instanceof GuestLimitError) {
        onClose();
        return;
      }
      setGenerationError(err.message || "Failed to create variation");
    } finally {
      setIsGenerating(false);
    }
  };

  // Delete Action
  const handleDeleteImage = async (id: string) => {
    const ok = await confirm({
      title: "Delete Generated Image",
      message: "Are you sure you want to delete this generated image?",
      confirmLabel: "Delete",
      variant: "danger",
    });
    if (ok) {
      try {
        await deleteImageApi(id);
        setCurrentGeneration(null);
        notify({ type: "success", message: "Image deleted." });
      } catch (err: any) {
        notify({ type: "error", message: err.message || "Failed to delete" });
      }
    }
  };

  // Keyboard shortcut in composer
  const handleComposerKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      if (prompt.trim() && !isGenerating) {
        handleGenerate();
      }
    }
  };

  // Resolve list of gallery items (single or multi-image)
  const galleryItems = (() => {
    if (!currentGeneration) return [];
    if (currentGeneration.images && currentGeneration.images.length > 0) {
      return currentGeneration.images.map((item: any) => {
        if (typeof item === "string") {
          return {
            id: currentGeneration.id,
            imageUrl: item,
            prompt: currentGeneration.prompt,
            aspectRatio: currentGeneration.aspectRatio,
            model: currentGeneration.model,
            seed: currentGeneration.seed,
          };
        }
        return {
          id: item.id || currentGeneration.id,
          imageUrl: item.imageUrl,
          prompt: currentGeneration.prompt,
          aspectRatio: currentGeneration.aspectRatio,
          model: currentGeneration.model,
          seed: item.seed || currentGeneration.seed,
        };
      });
    }
    if (currentGeneration.imageUrl) {
      return [
        {
          id: currentGeneration.id,
          imageUrl: currentGeneration.imageUrl,
          prompt: currentGeneration.prompt,
          aspectRatio: currentGeneration.aspectRatio,
          model: currentGeneration.model,
          seed: currentGeneration.seed,
        },
      ];
    }
    return [];
  })();

  const openLightboxAt = (idx: number) => {
    setLightboxIndex(idx);
    setLightboxScale(1);
    setLightboxOpen(true);
  };

  const handlePrevLightbox = useCallback(() => {
    if (galleryItems.length <= 1) return;
    setLightboxIndex((prev) => (prev === 0 ? galleryItems.length - 1 : prev - 1));
    setLightboxScale(1);
  }, [galleryItems.length]);

  const handleNextLightbox = useCallback(() => {
    if (galleryItems.length <= 1) return;
    setLightboxIndex((prev) => (prev === galleryItems.length - 1 ? 0 : prev + 1));
    setLightboxScale(1);
  }, [galleryItems.length]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-modal-backdrop flex items-center justify-center p-0 sm:p-3 md:p-5 bg-black/85 backdrop-blur-md overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget && !lightboxOpen && !guideOpen) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="image-studio-title"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 16 }}
        transition={{ duration: 0.2 }}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-5xl my-auto bg-[#0d141e] border-0 sm:border border-white/10 rounded-none sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col h-[100dvh] sm:h-auto sm:max-h-[88vh] z-modal text-white"
      >
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 px-3.5 sm:px-5 py-2.5 sm:py-3 border-b border-white/10 bg-[#090f17]/90 backdrop-blur-md shrink-0">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-2 rounded-xl bg-gradient-to-tr from-purple-600/30 to-cyan-500/30 border border-purple-500/30 text-purple-400 shrink-0">
                <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-purple-400" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <h2 id="image-studio-title" className="text-sm sm:text-lg font-bold tracking-wide text-white truncate">
                    AI Image Studio
                  </h2>
                  <span className="hidden md:inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold bg-purple-900/60 border border-purple-500/30 text-purple-300 shrink-0">
                    Flux.1 Pro Canvas
                  </span>
                </div>
                <p className="text-xs text-gray-400 hidden sm:block truncate">
                  Create high-fidelity neural artwork with beginner-friendly presets or advanced classic controls
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="sm:hidden p-2 text-gray-400 hover:text-white rounded-xl hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              aria-label="Close studio"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Mode Switcher Tabs & Tools */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {/* Bilingual Guide Language Switcher */}
            <div className="flex items-center p-0.5 bg-white/5 border border-white/10 rounded-xl">
              <button
                type="button"
                onClick={() => setHelpLanguage("en")}
                className={`px-2 py-1 text-[11px] font-semibold rounded-lg transition-all ${
                  helpLanguage === "en" ? "bg-purple-600 text-white" : "text-gray-400 hover:text-white"
                }`}
                title="Switch tips to English"
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setHelpLanguage("hi")}
                className={`px-2 py-1 text-[11px] font-semibold rounded-lg transition-all ${
                  helpLanguage === "hi" ? "bg-purple-600 text-white" : "text-gray-400 hover:text-white"
                }`}
                title="टिप्स हिंदी/हिंग्लिश में देखें"
              >
                HI
              </button>
            </div>

            {/* Guide & Help Drawer Toggle */}
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl bg-purple-600/20 border border-purple-500/40 text-purple-300 hover:bg-purple-600/30 transition-colors cursor-pointer"
              title="Open Complete AI Image Guide & Tutorials"
            >
              <BookOpen className="w-3.5 h-3.5 text-purple-400" />
              <span className="hidden sm:inline">{helpLanguage === "hi" ? "गाइड / टिप्स" : "Guide"}</span>
            </button>

            {/* Standard / Classic Mode Tabs */}
            <div className="flex items-center p-1 bg-white/5 border border-white/10 rounded-xl">
              <button
                type="button"
                onClick={() => setStudioMode("standard")}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all cursor-pointer ${
                  studioMode === "standard"
                    ? "bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-sm"
                    : "text-gray-400 hover:text-white"
                }`}
              >
                Standard
              </button>
              <button
                type="button"
                onClick={() => setStudioMode("classic")}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all cursor-pointer ${
                  studioMode === "classic"
                    ? "bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-sm"
                    : "text-gray-400 hover:text-white"
                }`}
              >
                Classic
              </button>
            </div>

            {onOpenLibrary && (
              <button
                type="button"
                onClick={onOpenLibrary}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl bg-white/5 border border-white/10 text-gray-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                title="Open Image Library & History"
              >
                <FolderOpen className="w-3.5 h-3.5 text-cyan-400" />
                <span className="hidden sm:inline">Library</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="hidden sm:inline-flex p-2 text-gray-400 hover:text-white rounded-xl hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Close studio"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Studio Content Grid */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-4 md:p-5 grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-5">
          {/* Left Column: Composer & Parameters (7 cols) */}
          <div className="lg:col-span-7 min-w-0 flex flex-col gap-3.5 sm:gap-4">
            {/* Prompt Composer Card */}
            <div className="p-3.5 sm:p-4 rounded-xl sm:rounded-2xl bg-[#111923] border border-white/10 flex flex-col gap-2.5 sm:gap-3 shadow-md">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-gray-200 flex items-center gap-1.5">
                  <span>Prompt Description</span>
                  <span className="text-red-400">*</span>
                  <HelpTooltip
                    language={helpLanguage}
                    textEn="Describe subject, lighting, background, and style in detail. Click Enhance Prompt for AI assistance."
                    textHi="Image mein kya hona chahiye, lighting aur background kaisa ho detail mein likhein. Naye ideas ke liye Enhance Prompt dabayein."
                  />
                </label>
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  {prompt.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setPrompt("")}
                      className="text-xs text-gray-400 hover:text-white transition-colors"
                      title="Clear prompt"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleEnhancePrompt}
                    disabled={!prompt.trim() || isEnhancing}
                    className="flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-lg bg-purple-600/20 border border-purple-500/40 text-purple-300 hover:bg-purple-600/30 transition-all disabled:opacity-40 cursor-pointer"
                    title="Enhance prompt with cinematic details and lighting"
                  >
                    <Wand2 className={`w-3.5 h-3.5 ${isEnhancing ? "animate-spin" : ""}`} />
                    <span>{isEnhancing ? "Enhancing..." : "Enhance Prompt"}</span>
                  </button>
                </div>
              </div>

              <div className="relative">
                <textarea
                  ref={textareaRef}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={handleComposerKeyDown}
                  placeholder="Describe the image you want to create in detail... (e.g. subject, lighting, camera angle, textures, style)"
                  rows={3}
                  className="w-full bg-[#090f17] border border-white/10 rounded-xl p-3 text-xs sm:text-sm text-white placeholder-gray-500 focus:outline-none focus:border-purple-500/60 focus:ring-1 focus:ring-purple-500/40 resize-none transition-all leading-relaxed"
                />
                <div className="flex items-center justify-between mt-1 px-1 text-[11px] text-gray-500">
                  <span className="hidden sm:inline text-gray-500">
                    Shortcut: Press <kbd className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 font-mono text-[10px] text-gray-400">Ctrl+Enter</kbd> to generate
                  </span>
                  <span className={`ml-auto font-mono ${prompt.length > 1800 ? "text-amber-400 font-bold" : "text-gray-500"}`}>
                    {prompt.length} / 2000
                  </span>
                </div>
              </div>

              {/* Prompt enhancement comparison banner */}
              <AnimatePresence>
                {enhancedPreview && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="p-3.5 rounded-xl bg-purple-950/40 border border-purple-500/40 flex flex-col gap-2 overflow-hidden shadow-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-purple-300 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                        Enhanced Prompt Preview
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <button
                          type="button"
                          onClick={applyEnhancedPrompt}
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-purple-600 text-white hover:bg-purple-500 transition-colors cursor-pointer"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={rejectEnhancedPrompt}
                          className="px-2.5 py-1 text-xs font-medium rounded-lg bg-white/10 text-gray-300 hover:text-white transition-colors cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-purple-200/90 italic leading-relaxed">
                      "{enhancedPreview.enhanced}"
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Quick Inspiration Prompt Pills */}
              <div className="flex flex-col gap-1.5 pt-2 border-t border-white/5">
                <span className="text-[11px] text-gray-400 font-medium">
                  {helpLanguage === "hi" ? "त्वरित प्रेरणा (Quick Examples):" : "Need Inspiration? Try a preset prompt:"}
                </span>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
                  {PROMPT_INSPIRATIONS.map((item) => (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => {
                        setPrompt(item.prompt);
                        setSelectedStyle(item.style);
                        setAspectRatio(item.aspectRatio);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-gray-300 hover:text-white whitespace-nowrap transition-colors flex items-center gap-1 cursor-pointer"
                    >
                      <span>{item.icon}</span>
                      <span>{item.title}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Aspect Ratio Selector */}
              <div className="flex flex-col gap-2 pt-2 border-t border-white/5">
                <label className="text-xs font-semibold text-gray-200 flex items-center justify-between">
                  <span className="flex items-center">
                    <span>Aspect Ratio</span>
                    <HelpTooltip
                      language={helpLanguage}
                      textEn="Controls image shape: 1:1 (Square), 16:9 (Landscape), 9:16 (Phone Story), 4:3 (Standard), 3:2 (Photography)."
                      textHi="Image ki shape: 1:1 Square, 16:9 Landscape banner, 9:16 Mobile story, 3:2 Film photography."
                    />
                  </span>
                  <span className="text-[11px] text-purple-400 font-medium">
                    {DEFAULT_ASPECT_RATIOS.find((r) => r.id === aspectRatio)?.resLabel || "1024×1024"}
                  </span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2" role="listbox">
                  {DEFAULT_ASPECT_RATIOS.map((item) => {
                    const isSelected = aspectRatio === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => setAspectRatio(item.id)}
                        className={`flex flex-col items-center justify-center p-2.5 rounded-xl border transition-all cursor-pointer ${
                          isSelected
                            ? "bg-purple-600/25 border-purple-500 text-purple-300 shadow-sm shadow-purple-900/30"
                            : "bg-[#090f17] border-white/10 text-gray-400 hover:text-white hover:border-white/20"
                        }`}
                      >
                        <div
                          className={`mb-1.5 border ${
                            isSelected ? "border-purple-400 bg-purple-500/20" : "border-gray-500 bg-white/5"
                          } rounded-sm`}
                          style={{ width: `${item.iconW}px`, height: `${item.iconH}px` }}
                        />
                        <span className="text-xs font-semibold">{item.label}</span>
                        <span className="text-[10px] text-gray-500 mt-0.5">{item.id}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Number of Images Output (Batch Count) */}
              <div className="flex items-center justify-between pt-2 border-t border-white/5 text-xs">
                <span className="font-semibold text-gray-200 flex items-center">
                  <span>Number of Outputs</span>
                  <HelpTooltip
                    language={helpLanguage}
                    textEn="Generate 1 to 4 images simultaneously in a responsive grid."
                    textHi="Ek request mein 1 se 4 images ek sath generate karein."
                  />
                </span>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4].map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setOutputCount(count)}
                      className={`w-7 h-7 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        outputCount === count
                          ? "bg-purple-600 text-white shadow-xs"
                          : "bg-white/5 border border-white/10 text-gray-400 hover:text-white"
                      }`}
                    >
                      {count}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Standard Mode: Style Presets Gallery */}
            {studioMode === "standard" && (
              <div className="p-4 sm:p-5 rounded-2xl bg-[#111923] border border-white/10 flex flex-col gap-3 shadow-md">
                <label className="text-xs font-semibold text-gray-200 flex items-center justify-between">
                  <span className="flex items-center">
                    <span>Style Preset</span>
                    <HelpTooltip
                      language={helpLanguage}
                      textEn="Applies curated lighting, atmosphere, and artistic medium (Photorealistic, Anime, Cinematic, 3D Render, etc.)."
                      textHi="Visual style chunie, jaise bilkul asli photo, anime cartoon, movie scene, ya 3D render."
                    />
                  </span>
                  <span className="text-[11px] text-gray-500">16 Curated Styles</span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-52 overflow-y-auto pr-1">
                  {(config?.styles || []).map((style) => {
                    const isSelected = selectedStyle === style.id;
                    return (
                      <button
                        key={style.id}
                        type="button"
                        onClick={() => setSelectedStyle(style.id)}
                        className={`p-2.5 rounded-xl text-left border transition-all flex flex-col gap-1 cursor-pointer ${
                          isSelected
                            ? "bg-purple-600/25 border-purple-500 text-purple-200 shadow-sm shadow-purple-900/20"
                            : "bg-[#090f17] border-white/10 text-gray-400 hover:text-white hover:border-white/20"
                        }`}
                      >
                        <span className="text-xs font-semibold truncate">{style.label}</span>
                        <span className="text-[10px] text-gray-500">{style.category}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Classic Mode: Advanced Parameters Panel */}
            {studioMode === "classic" && (
              <div className="p-4 sm:p-5 rounded-2xl bg-[#111923] border border-white/10 flex flex-col gap-4 shadow-md">
                <div className="flex items-center justify-between pb-2 border-b border-white/10">
                  <span className="text-xs font-bold text-gray-200 flex items-center gap-1.5">
                    <Sliders className="w-3.5 h-3.5 text-cyan-400" />
                    Advanced Generation Controls
                  </span>
                  <button
                    type="button"
                    onClick={handleResetSettings}
                    className="text-xs text-gray-400 hover:text-white flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset Defaults</span>
                  </button>
                </div>

                {/* Model Selector */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-gray-300 flex items-center gap-1">
                    <span>AI Model</span>
                    <HelpTooltip
                      language={helpLanguage}
                      textEn="Diffusion model architecture: Flux.1 for photorealism, SDXL Turbo for ultra-speed."
                      textHi="AI model: Flux.1 high quality photorealism ke liye aur SDXL Turbo fast generation ke liye."
                    />
                  </label>
                  <select
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    className="w-full bg-[#090f17] border border-white/10 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-purple-500 cursor-pointer"
                  >
                    {(config?.models || [{ id: "flux", name: "Flux.1 Schnell" }]).map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} {m.description ? `— ${m.description}` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Negative Prompt */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-gray-300 flex items-center justify-between">
                    <span className="flex items-center">
                      <span>Negative Prompt (Exclude)</span>
                      <HelpTooltip
                        language={helpLanguage}
                        textEn="Elements you strictly want excluded (e.g. blurry, distorted face, extra limbs, watermark)."
                        textHi="Wo cheezein jo aap image mein bilkul nahi chahte (jaise blurry, extra haath/ungliyan, text, watermark)."
                      />
                    </span>
                    <span className="text-[10px] text-gray-500">Elements to filter out</span>
                  </label>
                  <input
                    type="text"
                    value={negativePrompt}
                    onChange={(e) => setNegativePrompt(e.target.value)}
                    placeholder="e.g. blurry, distorted, extra limbs, low resolution, watermark"
                    className="w-full bg-[#090f17] border border-white/10 rounded-xl p-2.5 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-purple-500"
                  />
                </div>

                {/* Seed & Output Format */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-gray-300 flex items-center justify-between">
                      <span className="flex items-center">
                        <span>Seed</span>
                        <HelpTooltip
                          language={helpLanguage}
                          textEn="Random noise matrix seed. Same seed + same prompt generates reproducible images."
                          textHi="Noise number. Same seed aur prompt se similar photo dobara banti hai."
                        />
                      </span>
                      <button
                        type="button"
                        onClick={handleRandomizeSeed}
                        className="text-[11px] text-purple-400 hover:text-purple-300 flex items-center gap-1 cursor-pointer"
                      >
                        <Shuffle className="w-3 h-3" />
                        <span>Randomize</span>
                      </button>
                    </label>
                    <input
                      type="number"
                      value={seed}
                      onChange={(e) => setSeed(e.target.value === "" ? "" : Number(e.target.value))}
                      placeholder="Random (leave blank)"
                      className="w-full bg-[#090f17] border border-white/10 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-purple-500 font-mono"
                    />
                  </div>

                  {/* Output Format */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-gray-300 flex items-center">
                      <span>Format</span>
                      <HelpTooltip
                        language={helpLanguage}
                        textEn="Export container: PNG (lossless maximum clarity), JPEG (standard web), WEBP (efficient modern)."
                        textHi="Image format: PNG (high quality), JPEG (standard), ya WEBP (fast)."
                      />
                    </label>
                    <select
                      value={outputFormat}
                      onChange={(e) => setOutputFormat(e.target.value as any)}
                      className="w-full bg-[#090f17] border border-white/10 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-purple-500 cursor-pointer"
                    >
                      <option value="jpeg">JPEG (Compressed, Web Standard)</option>
                      <option value="png">PNG (Lossless High Quality)</option>
                      <option value="webp">WEBP (Modern Efficient)</option>
                    </select>
                  </div>
                </div>

                {/* Guidance Scale & Steps */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-white/5">
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-gray-300 flex items-center">
                        <span>Guidance Scale (CFG)</span>
                        <HelpTooltip
                          language={helpLanguage}
                          textEn="How strictly the model adheres to your prompt. 7.0 - 8.5 is recommended."
                          textHi="AI aapke prompt ko kitna strictly follow karega. 7.5 standard best balance deta hai."
                        />
                      </span>
                      <span className="text-purple-400 font-semibold font-mono">{cfgScale}</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={20}
                      step={0.5}
                      value={cfgScale}
                      onChange={(e) => setCfgScale(Number(e.target.value))}
                      className="accent-purple-500 cursor-pointer"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-gray-300 flex items-center">
                        <span>Sampling Steps</span>
                        <HelpTooltip
                          language={helpLanguage}
                          textEn="Denoising iterations. 30 steps is the recommended balance of speed and clarity."
                          textHi="AI kitne steps mein image ko clear karega. 30 steps recommended hai."
                        />
                      </span>
                      <span className="text-purple-400 font-semibold font-mono">{steps}</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={50}
                      step={1}
                      value={steps}
                      onChange={(e) => setSteps(Number(e.target.value))}
                      className="accent-purple-500 cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Reference Image Upload Dropzone */}
            <div className="p-3.5 sm:p-4 rounded-2xl bg-[#111923] border border-white/10 flex items-center justify-between shadow-sm">
              <div className="flex items-center gap-3 min-w-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleImageUpload}
                  className="hidden"
                />
                {referenceImage ? (
                  <div className="relative w-12 h-12 rounded-xl overflow-hidden border border-purple-500/50 shrink-0">
                    <img src={referenceImage} alt="Reference" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={removeReferenceImage}
                      className="absolute inset-0 bg-black/60 opacity-0 hover:opacity-100 flex items-center justify-center transition-opacity cursor-pointer"
                    >
                      <X className="w-4 h-4 text-white" />
                    </button>
                  </div>
                ) : (
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="w-12 h-12 rounded-xl border border-dashed border-white/20 bg-white/5 flex items-center justify-center text-gray-400 hover:text-white hover:border-purple-500 cursor-pointer transition-colors shrink-0"
                  >
                    <ImageIcon className="w-5 h-5" />
                  </div>
                )}
                <div className="min-w-0">
                  <h4 className="text-xs font-semibold text-gray-200 truncate">
                    Reference Image (Img2Img)
                  </h4>
                  <p className="text-[11px] text-gray-400 truncate">
                    {referenceFileName || "Optional photo to guide composition, structure, and colors"}
                  </p>
                </div>
              </div>

              {!referenceImage && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 text-xs font-medium rounded-xl bg-white/5 border border-white/10 text-gray-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0 ml-2"
                >
                  Upload
                </button>
              )}
            </div>

            {/* Generation Action Controls */}
            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleGenerate}
                disabled={!prompt.trim() || isGenerating}
                className="flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-cyan-600 hover:from-purple-500 hover:to-cyan-500 text-white font-semibold text-sm shadow-lg shadow-purple-900/30 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-cyan-200" />
                <span>
                  {isGenerating
                    ? `Generating in AI Studio (${elapsedSeconds}s)...`
                    : outputCount > 1
                    ? `Generate ${outputCount} Artworks`
                    : "Generate Artwork"}
                </span>
              </button>

              {isGenerating && (
                <button
                  type="button"
                  onClick={handleCancelGeneration}
                  className="px-4 py-3 rounded-xl bg-red-600/20 border border-red-500/40 text-red-300 hover:bg-red-600/30 text-xs font-semibold transition-colors cursor-pointer"
                >
                  Stop
                </button>
              )}
            </div>

            {generationError && (
              <div className="p-3.5 rounded-xl bg-red-950/40 border border-red-500/40 text-xs text-red-300 flex items-center justify-between">
                <span>{generationError}</span>
                <button
                  type="button"
                  onClick={handleGenerate}
                  className="px-2.5 py-1 rounded-lg bg-red-600/30 hover:bg-red-600/50 text-red-200 text-xs font-semibold transition-colors cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}
          </div>

          {/* Right Column: Output Gallery & Previews (5 cols) */}
          <div className="lg:col-span-5 min-w-0 flex flex-col gap-4">
            <div className="p-3.5 sm:p-5 rounded-2xl bg-[#111923] border border-white/10 flex-1 flex flex-col min-h-[240px] lg:min-h-[420px] shadow-md">
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <span className="text-xs font-bold text-gray-200 flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 text-purple-400" />
                  Studio Output
                </span>
                {currentGeneration && onInsertToChat && (
                  <button
                    type="button"
                    onClick={() => onInsertToChat(currentGeneration)}
                    className="text-xs font-semibold text-cyan-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
                  >
                    <span>Insert to Chat</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Display: In-flight loader */}
              {isGenerating && (
                <div
                  className="flex-1 flex flex-col items-center justify-center p-6 text-center"
                  role="progressbar"
                  aria-busy="true"
                  aria-live="polite"
                >
                  <div className="relative w-20 h-20 mb-4 flex items-center justify-center">
                    <div className="absolute inset-0 rounded-2xl bg-gradient-to-tr from-purple-600/20 to-cyan-500/20 animate-icon-pulse blur-md" />
                    <div className="relative p-4 rounded-2xl bg-[#090f17] border border-purple-500/40 text-purple-400 animate-icon-pulse">
                      <Sparkles className="w-10 h-10 text-purple-400" />
                    </div>
                  </div>
                  <h3 className="text-sm font-semibold text-white mb-1">
                    {elapsedSeconds < 2
                      ? "Preparing prompt & neural canvas..."
                      : elapsedSeconds < 6
                      ? "Synthesizing neural diffusion passes..."
                      : "Refining details & textures..."}
                  </h3>
                  <p className="text-xs text-gray-400 max-w-xs mb-3 font-mono">
                    Elapsed: 00:{elapsedSeconds < 10 ? `0${elapsedSeconds}` : elapsedSeconds}s
                  </p>
                  <div className="w-full max-w-xs h-1.5 bg-white/10 rounded-full overflow-hidden">
                    <div className="h-full bg-gradient-to-r from-purple-500 via-cyan-400 to-purple-500 animate-indeterminate-bar rounded-full" />
                  </div>
                </div>
              )}

              {/* Display: Generated Image Gallery */}
              {!isGenerating && galleryItems.length > 0 && (
                <div className="flex-1 flex flex-col gap-3 justify-between pt-3">
                  {/* Gallery Grid */}
                  <div
                    className={`grid gap-2.5 ${
                      galleryItems.length === 1
                        ? "grid-cols-1"
                        : galleryItems.length === 2
                        ? "grid-cols-1 sm:grid-cols-2"
                        : "grid-cols-2"
                    }`}
                  >
                    {galleryItems.map((item, idx) => {
                      const fullUrl = item.imageUrl.startsWith("http")
                        ? item.imageUrl
                        : `${backendUrl}${item.imageUrl}`;
                      return (
                        <div
                          key={idx}
                          className="group relative rounded-xl overflow-hidden border border-white/10 bg-black/40 hover:border-purple-500/50 transition-all flex flex-col"
                        >
                          <div
                            onClick={() => openLightboxAt(idx)}
                            className="aspect-square w-full overflow-hidden relative cursor-pointer"
                          >
                            <img
                              src={fullUrl}
                              alt={item.prompt}
                              loading="lazy"
                              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                            {/* Hover overlay hint */}
                            <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                              <span className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-black/80 border border-white/10 text-xs font-medium text-white backdrop-blur-md">
                                <Maximize2 className="w-3.5 h-3.5" />
                                Click to Expand
                              </span>
                            </div>
                          </div>

                          {/* Action Toolbar on each card */}
                          <div className="p-2 bg-[#090f17] border-t border-white/5 flex items-center justify-between gap-1">
                            <span className="text-[10px] text-gray-500 font-mono truncate">
                              #{idx + 1} • {item.aspectRatio || "1:1"}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleUseAsReference(item.imageUrl)}
                                className="p-1 rounded-md bg-white/5 hover:bg-white/10 text-gray-400 hover:text-cyan-300 text-[10px] transition-colors cursor-pointer"
                                title="Use as reference photo for Img2Img"
                              >
                                Ref
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMakeVariation(item.id)}
                                className="p-1 rounded-md bg-white/5 hover:bg-white/10 text-gray-400 hover:text-purple-300 text-[10px] transition-colors cursor-pointer"
                                title="Create variation"
                              >
                                Var
                              </button>
                              <a
                                href={`${backendUrl}/api/images/download/${encodeURIComponent(item.id)}`}
                                download
                                className="p-1 rounded-md bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white transition-colors cursor-pointer"
                                title="Download image"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </a>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Overall Prompt Description & Actions */}
                  {currentGeneration && (
                    <div className="flex flex-col gap-2 pt-2 border-t border-white/5">
                      <p className="text-xs text-gray-300 line-clamp-2 leading-relaxed">
                        "{currentGeneration.prompt}"
                      </p>

                      <div className="flex flex-wrap gap-1.5 text-[10px] text-gray-400">
                        <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10">
                          {currentGeneration.aspectRatio || "1:1"}
                        </span>
                        {currentGeneration.model && (
                          <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10">
                            {currentGeneration.model}
                          </span>
                        )}
                        {currentGeneration.seed && (
                          <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 font-mono">
                            Seed: {currentGeneration.seed}
                          </span>
                        )}
                        {currentGeneration.isVariation && (
                          <span className="px-2 py-0.5 rounded bg-cyan-950/60 border border-cyan-500/30 text-cyan-300">
                            Variation
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleMakeVariation(currentGeneration.id)}
                          className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded-xl bg-white/5 border border-white/10 text-gray-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3 text-cyan-400" />
                          <span>Make Variation</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleCopyPrompt(currentGeneration.prompt, currentGeneration.id)}
                          className="px-3 py-1.5 text-xs font-medium rounded-xl bg-white/5 border border-white/10 text-gray-300 hover:text-white transition-colors cursor-pointer flex items-center gap-1"
                          title="Copy Prompt"
                        >
                          {copiedId === currentGeneration.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-green-400" />
                              <span className="text-[11px] text-green-400">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span className="text-[11px]">Copy</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteImage(currentGeneration.id)}
                          className="p-2 rounded-xl bg-white/5 border border-white/10 text-gray-400 hover:text-red-400 hover:bg-red-950/20 transition-colors cursor-pointer"
                          title="Delete image"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Display: Empty State */}
              {!isGenerating && galleryItems.length === 0 && (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-gray-500">
                  <div className="p-3 rounded-2xl bg-white/5 border border-white/10 mb-3 text-gray-400">
                    <ImageIcon className="w-8 h-8" />
                  </div>
                  <h4 className="text-sm font-semibold text-gray-200 mb-1">Canvas Ready</h4>
                  <p className="text-xs text-gray-400 max-w-xs mb-3">
                    Type a prompt on the left, choose a style preset, and click Generate Artwork
                  </p>
                  <div className="p-2 rounded-xl bg-white/[0.03] border border-white/5 text-[11px] text-gray-400 max-w-xs">
                    💡 <span className="text-gray-300">Tip:</span> Use the inspiration pills under the prompt composer for instant ideas.
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </motion.div>

      {/* Fullscreen Lightbox Image Viewer */}
      <AnimatePresence>
        {lightboxOpen && galleryItems[lightboxIndex] && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-viewer flex items-center justify-center bg-black/95 p-3 sm:p-5 backdrop-blur-md select-none"
            onClick={() => setLightboxOpen(false)}
          >
            <div
              className="relative max-h-[96vh] max-w-5xl w-full rounded-2xl border border-white/10 bg-[#090f17] shadow-2xl flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Lightbox Header Bar */}
              <div className="w-full flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#0d141e]/90 backdrop-blur-sm z-10">
                <div className="flex items-center gap-2 min-w-0 pr-2">
                  <span className="text-xs font-semibold text-white truncate max-w-md">
                    {galleryItems[lightboxIndex].prompt}
                  </span>
                  {galleryItems.length > 1 && (
                    <span className="rounded-md bg-purple-900/60 border border-purple-500/30 px-2 py-0.5 text-[10px] font-mono text-purple-300 shrink-0">
                      {lightboxIndex + 1} / {galleryItems.length}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {/* Zoom Controls */}
                  <div className="flex items-center rounded-xl border border-white/10 bg-white/5 px-1 py-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setLightboxScale((s) => Math.max(0.75, +(s - 0.25).toFixed(2)))}
                      disabled={lightboxScale <= 0.75}
                      className="p-1 text-gray-400 hover:text-white disabled:opacity-30 cursor-pointer"
                      title="Zoom out"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setLightboxScale(1)}
                      className="px-1.5 py-0.5 text-[10px] font-mono hover:text-purple-300 cursor-pointer"
                      title="Reset zoom"
                    >
                      {Math.round(lightboxScale * 100)}%
                    </button>
                    <button
                      type="button"
                      onClick={() => setLightboxScale((s) => Math.min(3, +(s + 0.25).toFixed(2)))}
                      disabled={lightboxScale >= 3}
                      className="p-1 text-gray-400 hover:text-white disabled:opacity-30 cursor-pointer"
                      title="Zoom in"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Format Download Menu */}
                  <div className="flex items-center gap-1">
                    <a
                      href={`${backendUrl}/api/images/download/${encodeURIComponent(galleryItems[lightboxIndex].id)}?format=png`}
                      download
                      className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-medium text-gray-300 hover:text-white transition-colors cursor-pointer"
                      title="Download as PNG"
                    >
                      PNG
                    </a>
                    <a
                      href={`${backendUrl}/api/images/download/${encodeURIComponent(galleryItems[lightboxIndex].id)}?format=jpeg`}
                      download
                      className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-medium text-gray-300 hover:text-white transition-colors cursor-pointer"
                      title="Download as JPEG"
                    >
                      JPG
                    </a>
                    <a
                      href={`${backendUrl}/api/images/download/${encodeURIComponent(galleryItems[lightboxIndex].id)}?format=webp`}
                      download
                      className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-medium text-gray-300 hover:text-white transition-colors cursor-pointer"
                      title="Download as WEBP"
                    >
                      WEBP
                    </a>
                  </div>

                  {/* Metadata Toggle */}
                  <button
                    type="button"
                    onClick={() => setShowLightboxMeta(!showLightboxMeta)}
                    className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                      showLightboxMeta ? "bg-purple-600/30 border-purple-500 text-purple-300" : "bg-white/5 border-white/10 text-gray-400 hover:text-white"
                    }`}
                    title="Toggle artwork metadata"
                  >
                    <Info className="w-4 h-4" />
                  </button>

                  {/* Close */}
                  <button
                    type="button"
                    onClick={() => setLightboxOpen(false)}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-gray-400 hover:text-white transition-colors cursor-pointer"
                    title="Close viewer (Escape)"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Main Canvas Stage */}
              <div className="relative w-full flex-1 flex items-center justify-center overflow-auto p-4 min-h-[360px] max-h-[75vh] bg-[#05070d]">
                {/* Prev Navigation */}
                {galleryItems.length > 1 && (
                  <button
                    type="button"
                    onClick={handlePrevLightbox}
                    className="absolute left-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/70 border border-white/10 text-white hover:bg-black transition-transform hover:scale-105 flex items-center justify-center cursor-pointer shadow-xl backdrop-blur-md"
                    title="Previous artwork (Left arrow)"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                )}

                {/* Scalable Image */}
                <div
                  className="transition-transform duration-200 ease-out flex items-center justify-center max-w-full max-h-full"
                  style={{ transform: `scale(${lightboxScale})` }}
                >
                  <img
                    src={
                      galleryItems[lightboxIndex].imageUrl.startsWith("http")
                        ? galleryItems[lightboxIndex].imageUrl
                        : `${backendUrl}${galleryItems[lightboxIndex].imageUrl}`
                    }
                    alt={galleryItems[lightboxIndex].prompt}
                    className="max-h-[70vh] w-auto max-w-full object-contain rounded-xl shadow-2xl"
                    draggable={false}
                  />
                </div>

                {/* Next Navigation */}
                {galleryItems.length > 1 && (
                  <button
                    type="button"
                    onClick={handleNextLightbox}
                    className="absolute right-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/70 border border-white/10 text-white hover:bg-black transition-transform hover:scale-105 flex items-center justify-center cursor-pointer shadow-xl backdrop-blur-md"
                    title="Next artwork (Right arrow)"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                )}
              </div>

              {/* Lightbox Footer & Metadata Drawer */}
              <div className="w-full px-4 py-2.5 bg-[#0d141e]/90 border-t border-white/10 flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs text-gray-400">
                  <span className="truncate max-w-[70%]">
                    "{galleryItems[lightboxIndex].prompt}"
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <button
                      type="button"
                      onClick={() => handleUseAsReference(galleryItems[lightboxIndex].imageUrl)}
                      className="text-cyan-400 hover:text-cyan-300 font-medium cursor-pointer"
                    >
                      Use as Reference
                    </button>
                    <span className="text-gray-600">•</span>
                    <button
                      type="button"
                      onClick={() => handleMakeVariation(galleryItems[lightboxIndex].id)}
                      className="text-purple-400 hover:text-purple-300 font-medium cursor-pointer"
                    >
                      Make Variation
                    </button>
                  </div>
                </div>

                {showLightboxMeta && (
                  <div className="pt-2 border-t border-white/5 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-gray-400 font-mono">
                    <div>
                      <span className="text-gray-500">Aspect Ratio:</span> {galleryItems[lightboxIndex].aspectRatio || "1:1"}
                    </div>
                    <div>
                      <span className="text-gray-500">Model:</span> {galleryItems[lightboxIndex].model || "flux"}
                    </div>
                    <div>
                      <span className="text-gray-500">Seed:</span> {galleryItems[lightboxIndex].seed || "N/A"}
                    </div>
                    <div>
                      <span className="text-gray-500">ID:</span> {galleryItems[lightboxIndex].id.slice(0, 16)}...
                    </div>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bilingual AI Image Studio Guide Drawer */}
      <ImageStudioGuideDrawer
        isOpen={guideOpen}
        onClose={() => setGuideOpen(false)}
        language={helpLanguage}
        onToggleLanguage={setHelpLanguage}
        onApplyPrompt={(p, st, rat) => {
          setPrompt(p);
          if (st) setSelectedStyle(st);
          if (rat) setAspectRatio(rat);
        }}
      />
    </div>,
    document.body
  );
}
