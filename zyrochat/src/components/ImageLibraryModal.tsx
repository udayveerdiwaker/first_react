import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  Search,
  X,
  Download,
  Trash2,
  RefreshCw,
  Copy,
  Check,
  FolderOpen,
  Sparkles,
  BookOpen,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import type { ImageGenerationInfo } from "../agent/types";
import { fetchImageHistoryApi, deleteImageApi } from "../store/chatStore";
import { getBackendUrl } from "../utils/backendUrl";
import ImageLibraryGuideModal from "./ImageLibraryGuideModal";
import DataPagination from "./common/DataPagination";
import { useNotification } from "../context/NotificationContext";

interface ImageLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectPrompt?: (prompt: string, aspectRatio?: any) => void;
  onOpenStudio?: () => void;
}

export default function ImageLibraryModal({
  isOpen,
  onClose,
  onSelectPrompt,
  onOpenStudio,
}: ImageLibraryModalProps) {
  const [images, setImages] = useState<ImageGenerationInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedRatio, setSelectedRatio] = useState<string>("all");
  const [selectedImage, setSelectedImage] = useState<ImageGenerationInfo | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [totalRecords, setTotalRecords] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const backendUrl = getBackendUrl();
  const { confirm, notify } = useNotification();

  const loadHistory = async () => {
    setLoading(true);
    try {
      const data = await fetchImageHistoryApi({
        search: searchQuery,
        aspectRatio: selectedRatio !== "all" ? selectedRatio : undefined,
        page,
        limit: perPage,
      });
      if (data && data.images) {
        setImages(data.images);
        setTotalRecords(Number(data.pagination?.totalRecords ?? data.total ?? data.images.length));
        setTotalPages(Number(data.pagination?.totalPages ?? 1));
      }
    } catch (err: any) {
      console.warn("Failed to load history:", err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setPage(1);
  }, [searchQuery, selectedRatio]);

  useEffect(() => {
    if (isOpen) {
      loadHistory();
    }
  }, [isOpen, searchQuery, selectedRatio, page, perPage]);

  // Handle escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        // If guide is open, it handles its own escape
        if (guideOpen) return;

        if (selectedImage) {
          setSelectedImage(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, selectedImage, guideOpen, onClose]);

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await confirm({
      title: "Delete Artwork",
      message: "Delete this artwork from your library? This cannot be undone.",
      confirmLabel: "Delete",
      variant: "danger",
    });
    if (ok) {
      try {
        await deleteImageApi(id);
        setImages((prev) => prev.filter((img) => img.id !== id));
        if (selectedImage?.id === id) setSelectedImage(null);
        notify({ type: "success", message: "Artwork deleted." });
      } catch (err: any) {
        notify({ type: "error", message: err.message || "Failed to delete" });
      }
    }
  };

  const handleCopy = (text: string, id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleReusePrompt = (image: ImageGenerationInfo) => {
    if (onSelectPrompt) {
      onSelectPrompt(image.prompt, image.aspectRatio);
      onClose();
    }
  };

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-modal-backdrop flex items-center justify-center p-2 sm:p-4 md:p-5 bg-black/85 backdrop-blur-md overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget && !guideOpen) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="image-library-title"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-5xl my-auto bg-[#0d141e] border border-white/10 rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[86vh] z-modal text-white"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3 sm:py-3.5 border-b border-white/10 bg-[#090f17]/90">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="p-1.5 sm:p-2 rounded-xl bg-cyan-500/20 border border-cyan-500/30 text-cyan-400">
              <FolderOpen className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div>
              <h2 id="image-library-title" className="text-sm sm:text-base font-bold tracking-wide text-white">
                Image Library & History
              </h2>
              <p className="text-[11px] sm:text-xs text-gray-400 hidden xs:block">
                Browse, search, reuse, and download your previously generated AI artworks
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Library Guide Button */}
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-xl bg-purple-600/20 border border-purple-500/30 text-purple-300 hover:bg-purple-600/30 transition-colors cursor-pointer"
              title="Open Library Guide & Tutorial"
              aria-label="Open Library Guide"
            >
              <BookOpen className="w-3.5 h-3.5 text-purple-400" />
              <span className="hidden sm:inline">Library Guide</span>
            </button>

            {onOpenStudio && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenStudio();
                }}
                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 text-white hover:opacity-95 transition-opacity cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Open Studio</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 sm:p-2 text-gray-400 hover:text-white rounded-xl hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Close library"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>
        </div>

        {/* Search & Filter Bar */}
        <div className="p-3 sm:p-4 border-b border-white/10 bg-[#0d141e] flex flex-col sm:flex-row items-center gap-3 justify-between">
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search prompts..."
              className="w-full bg-[#090f17] border border-white/10 rounded-xl pl-9 pr-3 py-1.5 sm:py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-cyan-500"
            />
          </div>

          {/* Ratio Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0 no-scrollbar">
            {["all", "1:1", "16:9", "9:16", "4:3", "3:2"].map((ratio) => (
              <button
                key={ratio}
                type="button"
                onClick={() => setSelectedRatio(ratio)}
                className={`px-2.5 sm:px-3 py-1 sm:py-1.5 text-xs font-medium rounded-lg border transition-all cursor-pointer whitespace-nowrap ${
                  selectedRatio === ratio
                    ? "bg-cyan-500/20 border-cyan-500 text-cyan-300"
                    : "bg-[#090f17] border-white/10 text-gray-400 hover:text-white"
                }`}
              >
                {ratio === "all" ? "All Ratios" : ratio}
              </button>
            ))}
          </div>
        </div>

        {/* Gallery Grid Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {loading ? (
            <div className="flex items-center justify-center py-20 text-gray-400 text-sm">
              <RefreshCw className="w-5 h-5 animate-spin mr-2 text-cyan-400" />
              <span>Loading artworks...</span>
            </div>
          ) : images.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 sm:py-20 text-center text-gray-500">
              <FolderOpen className="w-10 h-10 sm:w-12 sm:h-12 text-gray-600 mb-3" />
              <h4 className="text-sm sm:text-base font-medium text-gray-300 mb-1">No images found</h4>
              <p className="text-xs text-gray-500 max-w-sm mb-4">
                {searchQuery
                  ? "No artworks match your search prompt."
                  : "You haven't generated any images yet. Start creating in the AI Image Studio!"}
              </p>
              {onOpenStudio && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenStudio();
                  }}
                  className="px-4 py-2 text-xs font-medium rounded-xl bg-purple-600 hover:bg-purple-500 text-white transition-colors cursor-pointer"
                >
                  Create Your First Artwork
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 gap-3 sm:gap-4">
              {images.map((item) => {
                const imgUrl = item.imageUrl?.startsWith("http")
                  ? item.imageUrl
                  : `${backendUrl}${item.imageUrl}`;
                const downloadUrl = `${backendUrl}/api/images/download/${encodeURIComponent(item.id)}`;

                return (
                  <div
                    key={item.id}
                    onClick={() => setSelectedImage(item)}
                    className="group relative rounded-xl overflow-hidden border border-white/10 bg-[#111923] hover:border-purple-500/50 cursor-pointer transition-all flex flex-col"
                  >
                    <div className="aspect-square w-full overflow-hidden bg-black/40 relative">
                      <img
                        src={imgUrl}
                        alt={item.prompt}
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />

                      {/* Hover action overlay */}
                      <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center gap-1.5 sm:gap-2 transition-opacity p-2">
                        <a
                          href={downloadUrl}
                          download
                          onClick={(e) => e.stopPropagation()}
                          className="p-1.5 sm:p-2 rounded-lg bg-black/80 hover:bg-black text-white text-xs transition-colors"
                          title="Download"
                        >
                          <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        </a>
                        <button
                          type="button"
                          onClick={(e) => handleCopy(item.prompt, item.id, e)}
                          className="p-1.5 sm:p-2 rounded-lg bg-black/80 hover:bg-black text-white text-xs transition-colors"
                          title="Copy Prompt"
                        >
                          {copiedId === item.id ? (
                            <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-green-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleDelete(item.id, e)}
                          className="p-1.5 sm:p-2 rounded-lg bg-black/80 hover:bg-red-600 text-white text-xs transition-colors"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="p-2 sm:p-2.5 flex flex-col gap-1">
                      <p className="text-xs text-gray-300 line-clamp-1 group-hover:text-white transition-colors">
                        {item.prompt}
                      </p>
                      <div className="flex items-center justify-between text-[10px] text-gray-500">
                        <span>{item.aspectRatio || "1:1"}</span>
                        <span>{item.model || "flux"}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {images.length > 0 && (
            <div className="mt-4">
              <DataPagination
                currentPage={page}
                totalPages={totalPages}
                totalRecords={totalRecords}
                perPage={perPage}
                onPageChange={setPage}
                onPerPageChange={(n) => {
                  setPerPage(n);
                  setPage(1);
                }}
                loading={loading}
                itemLabel="images"
              />
            </div>
          )}
        </div>

        {/* Selected Image Detail Drawer / Lightbox Modal */}
        <AnimatePresence>
          {selectedImage && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-50 bg-[#090f17]/95 backdrop-blur-md flex flex-col sm:flex-row overflow-hidden"
            >
              <div className="flex-1 p-4 sm:p-5 flex items-center justify-center bg-black/60 relative">
                <img
                  src={
                    selectedImage.imageUrl?.startsWith("http")
                      ? selectedImage.imageUrl
                      : `${backendUrl}${selectedImage.imageUrl}`
                  }
                  alt={selectedImage.prompt}
                  className="max-w-full max-h-[70vh] sm:max-h-[75vh] object-contain rounded-xl shadow-2xl"
                />

                <button
                  type="button"
                  onClick={() => setSelectedImage(null)}
                  className="absolute top-4 left-4 p-2 rounded-xl bg-black/60 text-white hover:bg-black transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Sidebar Info & Actions */}
              <div className="w-full sm:w-80 p-4 sm:p-5 border-t sm:border-t-0 sm:border-l border-white/10 flex flex-col justify-between bg-[#0d141e]">
                <div className="flex flex-col gap-3 sm:gap-4">
                  <div>
                    <span className="text-[10px] font-semibold text-purple-400 uppercase tracking-wider">
                      Artwork Details
                    </span>
                    <h3 className="text-xs sm:text-sm font-medium text-white mt-1 leading-relaxed">
                      "{selectedImage.prompt}"
                    </h3>
                  </div>

                  <div className="flex flex-col gap-2 pt-2.5 sm:pt-3 border-t border-white/10 text-xs text-gray-400">
                    <div className="flex justify-between">
                      <span>Aspect Ratio</span>
                      <span className="text-gray-200">{selectedImage.aspectRatio || "1:1"}</span>
                    </div>
                    {selectedImage.model && (
                      <div className="flex justify-between">
                        <span>Model</span>
                        <span className="text-gray-200">{selectedImage.model}</span>
                      </div>
                    )}
                    {selectedImage.seed && (
                      <div className="flex justify-between">
                        <span>Seed</span>
                        <span className="text-gray-200 font-mono">{selectedImage.seed}</span>
                      </div>
                    )}
                    {selectedImage.createdAt && (
                      <div className="flex justify-between">
                        <span>Created</span>
                        <span className="text-gray-200">
                          {new Date(selectedImage.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-col gap-2 pt-3 sm:pt-4 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => handleReusePrompt(selectedImage)}
                    className="w-full py-2 sm:py-2.5 px-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Reuse in Studio / Chat</span>
                  </button>

                  <a
                    href={`${backendUrl}/api/images/download/${encodeURIComponent(selectedImage.id)}`}
                    download
                    className="w-full py-2 sm:py-2.5 px-3 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-white text-xs font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Original</span>
                  </a>

                  <button
                    type="button"
                    onClick={(e) => handleDelete(selectedImage.id, e)}
                    className="w-full py-1.5 sm:py-2 px-3 rounded-xl text-red-400 hover:bg-red-500/10 text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Image</span>
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* Library Guide Popup */}
      <ImageLibraryGuideModal
        isOpen={guideOpen}
        onClose={() => setGuideOpen(false)}
      />
    </div>,
    document.body
  );
}
