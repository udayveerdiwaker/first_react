import { useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  Download,
  RotateCcw,
  Edit3,
  Copy,
  Check,
  Maximize2,
  X,
  Square,
  Share2,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import type { ImageGenerationInfo } from "../agent/types";
import type { AspectRatioOption } from "./ImageGenerationToggle";
import { getBackendUrl } from "../utils/backendUrl";

interface GeneratedImageViewerProps {
  imageGeneration: ImageGenerationInfo;
  imageGenerations?: ImageGenerationInfo[];
  onRegenerate?: (prompt: string, aspectRatio?: AspectRatioOption) => void;
  onEditPrompt?: (prompt: string) => void;
  onMakeVariation?: (imageId: string) => void;
  onCancel?: () => void;
}

// Clean outline image/photo icon representing picture/photo with floating dual sparkles
function PictureOutlineIcon({ className = "w-16 h-16" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 68 68"
      fill="none"
      stroke="currentColor"
      strokeWidth="3.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="purpleIconGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#D8B4FE" />
          <stop offset="50%" stopColor="#C084FC" />
          <stop offset="100%" stopColor="#A855F7" />
        </linearGradient>
      </defs>

      {/* Picture Frame with rounded corners */}
      <rect
        x="9"
        y="11"
        width="44"
        height="44"
        rx="12"
        stroke="url(#purpleIconGrad)"
        strokeWidth="3.2"
      />

      {/* Sun/Moon Circle */}
      <circle
        cx="21"
        cy="23"
        r="3.5"
        stroke="url(#purpleIconGrad)"
        strokeWidth="3.2"
      />

      {/* Smooth Mountain Peaks matching reference */}
      <path
        d="M15 44 L25 34 C25.6 33.4 26.4 33.4 27 34 L31.5 38.5 C32.1 39.1 32.9 39.1 33.5 38.5 L40.5 29.5 C41.1 28.8 42 28.8 42.6 29.5 L50 39"
        stroke="url(#purpleIconGrad)"
        strokeWidth="3.2"
      />

      {/* Floating Sparkle 1 (Large 4-point star on top right) */}
      <path
        d="M54 3.5 C54.3 6.8 56.2 8.7 59.5 9 C56.2 9.3 54.3 11.2 54 14.5 C53.7 11.2 51.8 9.3 48.5 9 C51.8 8.7 53.7 6.8 54 3.5 Z"
        fill="url(#purpleIconGrad)"
        stroke="none"
      />

      {/* Floating Sparkle 2 (Small 4-point star below sparkle 1) */}
      <path
        d="M60 13.5 C60.2 15.6 61.4 16.8 63.5 17 C61.4 17.2 60.2 18.4 60 20.5 C59.8 18.4 58.6 17.2 56.5 17 C58.6 16.8 59.8 15.6 60 13.5 Z"
        fill="url(#purpleIconGrad)"
        stroke="none"
      />
    </svg>
  );
}

export default function GeneratedImageViewer({
  imageGeneration,
  imageGenerations,
  onRegenerate,
  onEditPrompt,
  onMakeVariation,
  onCancel,
}: GeneratedImageViewerProps) {
  const [copied, setCopied] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [zoomScale, setZoomScale] = useState(1);

  const backendUrl = getBackendUrl();

  const fullImageUrl = !imageGeneration.imageUrl
    ? ""
    : imageGeneration.imageUrl.startsWith("http")
    ? imageGeneration.imageUrl
    : `${backendUrl}${imageGeneration.imageUrl}`;

  const downloadUrl = `${backendUrl}/api/images/download/${encodeURIComponent(
    imageGeneration.id
  )}`;

  // Multi-image list resolution
  const allImages: string[] = (() => {
    if (imageGenerations && imageGenerations.length > 0) {
      return imageGenerations
        .map((gen: ImageGenerationInfo) => {
          if (!gen.imageUrl) return "";
          return gen.imageUrl.startsWith("http") ? gen.imageUrl : `${backendUrl}${gen.imageUrl}`;
        })
        .filter(Boolean);
    }
    if (imageGeneration.images && imageGeneration.images.length > 0) {
      return imageGeneration.images
        .map((item: any) => {
          const url = typeof item === "string" ? item : item?.imageUrl;
          if (!url) return "";
          return url.startsWith("http") ? url : `${backendUrl}${url}`;
        })
        .filter(Boolean);
    }
    return fullImageUrl ? [fullImageUrl] : [];
  })();

  const isMultiple = allImages.length > 1;

  // Compact, centered responsive image sizing tailored for conversational chat (inspired by ChatGPT)
  // Unified across loading, failed, and completed states to eliminate layout jumps
  const layout = (() => {
    switch (imageGeneration.aspectRatio) {
      case "16:9":
        return {
          cardMaxW: "w-full max-w-xl sm:max-w-[460px] md:max-w-[480px]",
          aspectRatio: "aspect-video",
        };
      case "9:16":
        return {
          cardMaxW: "w-full max-w-[280px] sm:max-w-[320px]",
          aspectRatio: "aspect-[9/16]",
        };
      case "4:3":
        return {
          cardMaxW: "w-full max-w-[380px] sm:max-w-[440px]",
          aspectRatio: "aspect-[4/3]",
        };
      case "3:2":
        return {
          cardMaxW: "w-full max-w-xl sm:max-w-[440px] md:max-w-[460px]",
          aspectRatio: "aspect-[3/2]",
        };
      case "1:1":
      default:
        return {
          cardMaxW: "w-full max-w-[360px] sm:max-w-[400px] md:max-w-[420px]",
          aspectRatio: "aspect-square",
        };
    }
  })();

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fullImageUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  const handleShare = async () => {
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: "AI Generated Image - ZyroChat",
          text: imageGeneration.prompt,
          url: fullImageUrl,
        });
        return;
      } catch {
        // User cancelled or share dismissed
      }
    }
    handleCopy();
  };

  const openLightboxAtIndex = (index: number) => {
    setActiveImageIndex(index);
    setZoomScale(1);
    setLightboxOpen(true);
  };

  const handleZoomIn = useCallback(() => {
    setZoomScale((prev) => Math.min(3, +(prev + 0.25).toFixed(2)));
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoomScale((prev) => Math.max(0.75, +(prev - 0.25).toFixed(2)));
  }, []);

  const handleResetZoom = useCallback(() => {
    setZoomScale(1);
  }, []);

  const handlePrevImage = useCallback(() => {
    if (allImages.length <= 1) return;
    setActiveImageIndex((prev) => (prev > 0 ? prev - 1 : allImages.length - 1));
    setZoomScale(1);
  }, [allImages.length]);

  const handleNextImage = useCallback(() => {
    if (allImages.length <= 1) return;
    setActiveImageIndex((prev) => (prev < allImages.length - 1 ? prev + 1 : 0));
    setZoomScale(1);
  }, [allImages.length]);

  // Lock background scroll when lightbox is open & handle keyboard shortcuts
  useEffect(() => {
    if (!lightboxOpen) return;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxOpen(false);
      } else if (e.key === "ArrowLeft") {
        handlePrevImage();
      } else if (e.key === "ArrowRight") {
        handleNextImage();
      } else if (e.key === "+" || e.key === "=") {
        handleZoomIn();
      } else if (e.key === "-") {
        handleZoomOut();
      } else if (e.key === "0") {
        handleResetZoom();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [lightboxOpen, handlePrevImage, handleNextImage, handleZoomIn, handleZoomOut, handleResetZoom]);

  // 1. Compact, Minimal & Smooth In-Chat AI Image Generation Loader (Inspired by ChatGPT)
  if (
    imageGeneration.status === "generating" ||
    imageGeneration.status === "pending"
  ) {
    const isPending = imageGeneration.status === "pending";

    return (
      <div className={`w-full ${layout.cardMaxW} mx-auto overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-100/90 dark:border-white/10 dark:bg-[#111C26] transition-all duration-300 shadow-sm`}>
        <div
          className={`relative w-full ${layout.aspectRatio} overflow-hidden rounded-2xl flex flex-col items-center justify-center p-4 text-center select-none`}
        >
          {/* Subtle soft surface shimmer */}
          <div className="pointer-events-none absolute inset-0 -translate-x-full animate-subtle-shimmer bg-gradient-to-r from-transparent via-white/[0.04] dark:via-purple-500/[0.04] to-transparent" />

          {/* Centered Graphic with Minimal Icon Pulse */}
          <div className="relative z-10 flex flex-col items-center justify-center gap-2.5 max-w-xs px-3 select-none">
            {/* Outline Photo Icon with Dual Sparkles */}
            <div className="relative text-purple-400 dark:text-purple-400 animate-icon-pulse">
              <PictureOutlineIcon className="w-10 h-10 sm:w-11 sm:h-11" />
            </div>

            {/* Status Typography */}
            <div className="space-y-0.5 text-center">
              <h3
                aria-live="polite"
                className="text-xs sm:text-sm font-semibold tracking-tight text-slate-800 dark:text-slate-100 select-none leading-snug"
              >
                {isPending ? "Preparing image..." : "Creating image..."}
              </h3>
              <p className="text-[11px] text-slate-400 dark:text-slate-400 font-normal text-center select-none line-clamp-1 italic max-w-[240px]">
                &ldquo;{imageGeneration.prompt}&rdquo;
              </p>
            </div>

            {/* Glowing Capsule Indeterminate Progress Bar */}
            <div
              role="progressbar"
              aria-label="Creating your image..."
              aria-busy="true"
              className="w-32 sm:w-40 h-1.5 rounded-full bg-slate-200/80 dark:bg-[#181432]/80 border border-purple-500/20 relative overflow-hidden mt-0.5 shadow-inner"
            >
              <div className="absolute top-0 bottom-0 bg-gradient-to-r from-transparent via-[#c084fc] to-transparent rounded-full shadow-[0_0_8px_rgba(192,132,252,0.8)] animate-indeterminate-bar" />
            </div>

            {/* Accessible screen reader text */}
            <span className="sr-only">Creating image... Preparing image...</span>
          </div>

          {/* Discreet Frosted Glass Stop button */}
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="absolute top-2.5 right-2.5 flex items-center gap-1 rounded-lg border border-slate-200/60 dark:border-white/10 bg-white/70 dark:bg-black/40 hover:bg-white dark:hover:bg-black/70 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300 transition backdrop-blur-md cursor-pointer z-10 shadow-xs"
              title="Stop generation"
            >
              <Square size={9} className="fill-current text-slate-400" />
              <span>Stop</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  // 2. Cancelled State (Compact & Minimal)
  if (imageGeneration.status === "cancelled") {
    return (
      <div className={`w-full ${layout.cardMaxW} mx-auto overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-100/90 dark:border-white/10 dark:bg-[#111C26] transition-all duration-300 shadow-sm`}>
        <div
          className={`relative w-full ${layout.aspectRatio} overflow-hidden rounded-2xl flex flex-col items-center justify-center p-4 text-center select-none`}
        >
          <div className="relative z-10 flex flex-col items-center justify-center gap-2 max-w-xs px-3">
            <div className="text-slate-400 dark:text-slate-500">
              <PictureOutlineIcon className="w-8 h-8 sm:w-10 sm:h-10" />
            </div>

            <div className="space-y-0.5">
              <h4 className="text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200">
                Image Generation Stopped
              </h4>
              <p className="text-[11px] text-slate-400 dark:text-slate-400 italic line-clamp-1">
                &ldquo;{imageGeneration.prompt}&rdquo;
              </p>
            </div>

            {onRegenerate && (
              <button
                type="button"
                onClick={() =>
                  onRegenerate(imageGeneration.prompt, imageGeneration.aspectRatio)
                }
                className="mt-1 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-200 dark:hover:bg-white/[0.12] transition cursor-pointer shadow-xs"
              >
                <RotateCcw size={12} />
                <span>Retry</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 3. Failed State (Compact & Minimal)
  if (imageGeneration.status === "failed") {
    return (
      <div className={`w-full ${layout.cardMaxW} mx-auto overflow-hidden rounded-2xl border border-rose-500/25 bg-rose-50/50 dark:border-rose-500/25 dark:bg-[#111C26] transition-all duration-300 shadow-sm`}>
        <div
          className={`relative w-full ${layout.aspectRatio} overflow-hidden rounded-2xl flex flex-col items-center justify-center p-4 text-center select-none`}
        >
          <div className="relative z-10 flex flex-col items-center justify-center gap-2 max-w-xs px-3">
            <div className="text-rose-400">
              <PictureOutlineIcon className="w-8 h-8 sm:w-10 sm:h-10" />
            </div>

            <div className="space-y-0.5">
              <h4 className="text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-200">
                Generation Failed
              </h4>
              <p className="text-[11px] text-rose-500/90 dark:text-rose-400/90 line-clamp-2">
                {imageGeneration.error || "Unable to synthesize artwork. Please retry."}
              </p>
            </div>

            {onRegenerate && (
              <button
                type="button"
                onClick={() =>
                  onRegenerate(imageGeneration.prompt, imageGeneration.aspectRatio)
                }
                className="mt-1 inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 px-3 py-1 text-xs font-medium text-rose-600 dark:text-rose-300 transition cursor-pointer shadow-xs"
              >
                <RotateCcw size={12} />
                <span>Retry</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 4. Completed State: Clean, Compact, Centered In-Chat Presentation
  return (
    <>
      <div className={`w-full ${isMultiple ? "max-w-xl" : layout.cardMaxW} mx-auto flex flex-col items-center gap-1.5 group select-none`}>
      {/* Multi-image grid vs Single image card */}
      {isMultiple ? (
        <div className="grid grid-cols-2 gap-2 w-full">
          {allImages.map((imgUrl, i) => (
            <div
              key={i}
              className={`group/item relative w-full ${layout.aspectRatio} overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-950 dark:border-white/10 dark:bg-[#0c101b] shadow-sm flex items-center justify-center cursor-pointer`}
              onClick={() => openLightboxAtIndex(i)}
            >
              <img
                src={imgUrl}
                alt={`AI-generated image ${i + 1} based on: ${imageGeneration.prompt}`}
                className="w-full h-full object-contain transition-transform duration-300 group-hover/item:scale-[1.01]"
                loading="lazy"
                decoding="async"
              />
              <div className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 transition-opacity duration-150 group-hover/item:opacity-100">
                <span className="flex items-center gap-1 rounded-lg bg-black/75 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-md">
                  <Maximize2 size={12} />
                  Expand
                </span>
              </div>
              <div className="absolute top-2 left-2">
                <span className="rounded-md bg-black/60 px-1.5 py-0.5 text-[9px] font-medium text-white/90 backdrop-blur-md">
                  {i + 1}/{allImages.length}
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* Single Image Preview: Compact, Border-Radiused, Centered */
        <div
          className={`relative w-full ${layout.aspectRatio} overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-950 dark:border-white/10 dark:bg-[#0c101b] shadow-sm flex items-center justify-center cursor-pointer`}
          onClick={() => openLightboxAtIndex(0)}
        >
          {/* Subtle loading placeholder while browser decodes image */}
          {!imageLoaded && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-100 dark:bg-[#111C26] text-slate-400">
              <div className="pointer-events-none absolute inset-0 -translate-x-full animate-subtle-shimmer bg-gradient-to-r from-transparent via-white/[0.03] dark:via-purple-500/[0.04] to-transparent" />
              <div className="text-purple-400/80 animate-icon-pulse">
                <PictureOutlineIcon className="w-8 h-8" />
              </div>
            </div>
          )}

          <img
            src={fullImageUrl}
            alt={`AI-generated image based on: ${imageGeneration.prompt}`}
            onLoad={() => setImageLoaded(true)}
            className={`w-full h-full object-contain transition-all duration-500 ease-out ${
              imageLoaded ? "opacity-100 scale-100 blur-0" : "opacity-0 scale-[0.99] blur-[2px]"
            } group-hover:scale-[1.01]`}
            loading="lazy"
            decoding="async"
          />

          {/* Hover overlay hint */}
          <div className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
            <span className="flex items-center gap-1.5 rounded-xl bg-black/75 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md shadow-lg">
              <Maximize2 size={13} />
              Click to expand
            </span>
          </div>

          {/* Discreet Ratio & Provider Badge */}
          <div className="absolute top-2.5 left-2.5 flex items-center gap-1">
            <span className="rounded-md bg-black/55 px-1.5 py-0.5 text-[9px] font-medium text-white/90 backdrop-blur-md">
              {imageGeneration.aspectRatio || "1:1"}
            </span>
            {imageGeneration.provider && (
              <span className="rounded-md bg-purple-950/70 border border-purple-500/30 px-1.5 py-0.5 text-[9px] font-medium text-purple-300 backdrop-blur-md">
                {imageGeneration.provider}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Compact Action Toolbar Docked Directly Under Image */}
      <div className="w-full flex items-center justify-between px-1 py-0.5 text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-0.5">
          {/* Download Button */}
          <a
            href={downloadUrl}
            download
            className="flex items-center justify-center h-7 w-7 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
            title="Download image"
            aria-label="Download image"
          >
            <Download size={13} />
          </a>

          {/* Open Fullscreen Lightbox */}
          <button
            type="button"
            onClick={() => openLightboxAtIndex(0)}
            className="flex items-center justify-center h-7 w-7 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
            title="Open in full screen"
            aria-label="Open in full screen"
          >
            <Maximize2 size={13} />
          </button>

          {/* Copy Link */}
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center justify-center h-7 w-7 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
            title="Copy image link"
            aria-label="Copy image link"
          >
            {copied ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
          </button>

          {/* Make Variation */}
          {onMakeVariation && (
            <button
              type="button"
              onClick={() => onMakeVariation(imageGeneration.id)}
              className="flex items-center justify-center h-7 w-7 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 hover:text-cyan-600 dark:hover:text-cyan-400 transition cursor-pointer"
              title="Create variation"
              aria-label="Create variation"
            >
              <RefreshCw size={13} />
            </button>
          )}

          {/* Regenerate */}
          {onRegenerate && (
            <button
              type="button"
              onClick={() => onRegenerate(imageGeneration.prompt, imageGeneration.aspectRatio)}
              className="flex items-center justify-center h-7 w-7 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 hover:text-purple-600 dark:hover:text-purple-400 transition cursor-pointer"
              title="Regenerate"
              aria-label="Regenerate"
            >
              <RotateCcw size={13} />
            </button>
          )}

          {/* Edit Prompt */}
          {onEditPrompt && (
            <button
              type="button"
              onClick={() => onEditPrompt(imageGeneration.prompt)}
              className="flex items-center justify-center h-7 w-7 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 hover:text-purple-600 dark:hover:text-purple-400 transition cursor-pointer"
              title="Edit prompt"
              aria-label="Edit prompt"
            >
              <Edit3 size={13} />
            </button>
          )}

          {/* Share */}
          <button
            type="button"
            onClick={handleShare}
            className="flex items-center justify-center h-7 w-7 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
            title="Share"
            aria-label="Share"
          >
            <Share2 size={13} />
          </button>
        </div>

        {/* Small Discreet Metadata */}
        <div className="flex items-center gap-1.5 text-[10px] text-slate-400 dark:text-slate-500 font-mono">
          <span>{imageGeneration.aspectRatio || "1:1"}</span>
        </div>
      </div>
    </div>

    {/* Enhanced Fullscreen / Lightbox Modal */}
      <AnimatePresence>
        {lightboxOpen &&
          createPortal(
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-modal-backdrop z-drawer flex items-center justify-center bg-black/90 p-2 sm:p-4 md:p-6 backdrop-blur-md select-none"
              onClick={() => setLightboxOpen(false)}
            >
              <div
                className="relative z-modal z-viewer max-h-[96vh] max-w-[98vw] sm:max-w-[92vw] lg:max-w-5xl w-full overflow-hidden rounded-2xl sm:rounded-3xl border border-slate-700/60 bg-[#0c101c] shadow-2xl flex flex-col items-center"
                onClick={(e) => e.stopPropagation()}
              >
              {/* Lightbox Header Bar */}
              <div className="w-full flex items-center justify-between px-3 sm:px-4 py-2.5 sm:py-3 border-b border-slate-800/80 bg-[#101422]/90 backdrop-blur-sm z-10">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-semibold text-slate-200 tracking-wide truncate">
                    {imageGeneration.prompt}
                  </span>
                  {allImages.length > 1 && (
                    <span className="rounded-md bg-purple-900/60 border border-purple-500/30 px-2 py-0.5 text-[10px] font-medium text-purple-300 shrink-0">
                      {activeImageIndex + 1} / {allImages.length}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 sm:gap-2 shrink-0">
                  {/* Zoom Controls */}
                  <div className="flex items-center rounded-xl border border-slate-800 bg-slate-900/90 px-1 py-0.5 text-xs text-slate-300">
                    <button
                      type="button"
                      onClick={handleZoomOut}
                      disabled={zoomScale <= 0.75}
                      className="p-1 text-slate-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
                      title="Zoom out (-)"
                      aria-label="Zoom out"
                    >
                      <ZoomOut size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={handleResetZoom}
                      className="px-1.5 py-0.5 text-[10px] font-mono hover:text-purple-300 transition cursor-pointer"
                      title="Reset zoom (0)"
                      aria-label="Reset zoom"
                    >
                      {Math.round(zoomScale * 100)}%
                    </button>
                    <button
                      type="button"
                      onClick={handleZoomIn}
                      disabled={zoomScale >= 3}
                      className="p-1 text-slate-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
                      title="Zoom in (+)"
                      aria-label="Zoom in"
                    >
                      <ZoomIn size={14} />
                    </button>
                  </div>

                  {/* Download Direct */}
                  <a
                    href={allImages[activeImageIndex] || fullImageUrl}
                    download
                    className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/90 text-slate-400 hover:text-white hover:border-slate-700 transition cursor-pointer"
                    title="Download original file"
                    aria-label="Download image"
                  >
                    <Download size={14} />
                  </a>

                  {/* Close Lightbox */}
                  <button
                    type="button"
                    onClick={() => setLightboxOpen(false)}
                    className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/90 text-slate-400 hover:text-white hover:border-slate-700 transition cursor-pointer"
                    title="Close preview (Escape)"
                    aria-label="Close image preview"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              {/* Lightbox Main Image Stage */}
              <div className="relative w-full flex-1 flex items-center justify-center overflow-auto p-2 sm:p-4 min-h-[300px] max-h-[75vh] bg-[#070911]">
                {/* Prev Image Navigation Button */}
                {allImages.length > 1 && (
                  <button
                    type="button"
                    onClick={handlePrevImage}
                    className="absolute left-3 top-1/2 -translate-y-1/2 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-black/60 border border-white/10 text-white hover:bg-black/90 hover:scale-105 transition cursor-pointer shadow-lg backdrop-blur-md"
                    title="Previous image (Left arrow)"
                    aria-label="Previous image"
                  >
                    <ChevronLeft size={18} />
                  </button>
                )}

                {/* Scalable Image */}
                <div
                  className="transition-transform duration-200 ease-out flex items-center justify-center max-w-full max-h-full"
                  style={{ transform: `scale(${zoomScale})` }}
                >
                  <img
                    src={allImages[activeImageIndex] || fullImageUrl}
                    alt={`AI-generated image based on: ${imageGeneration.prompt}`}
                    className="max-h-[72vh] w-auto max-w-full object-contain rounded-lg shadow-2xl"
                    draggable={false}
                  />
                </div>

                {/* Next Image Navigation Button */}
                {allImages.length > 1 && (
                  <button
                    type="button"
                    onClick={handleNextImage}
                    className="absolute right-3 top-1/2 -translate-y-1/2 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-black/60 border border-white/10 text-white hover:bg-black/90 hover:scale-105 transition cursor-pointer shadow-lg backdrop-blur-md"
                    title="Next image (Right arrow)"
                    aria-label="Next image"
                  >
                    <ChevronRight size={18} />
                  </button>
                )}
              </div>

              {/* Lightbox Footer Caption */}
              <div className="w-full px-4 py-2 bg-[#101422]/90 border-t border-slate-800 text-center flex items-center justify-between text-[11px] text-slate-400">
                <span className="truncate max-w-[70%] text-left">
                  {imageGeneration.revisedPrompt || imageGeneration.prompt}
                </span>
                <span className="shrink-0 text-slate-500 font-mono">
                  {imageGeneration.aspectRatio || "1:1"} {imageGeneration.width && imageGeneration.height ? `(${imageGeneration.width}×${imageGeneration.height})` : ""}
                </span>
              </div>
            </div>
          </motion.div>,
          document.body
        )}
      </AnimatePresence>
    </>
  );
}
