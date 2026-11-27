import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  X,
  BookOpen,
  Search,
  Sparkles,
  Download,
  Filter,
  Layers,
  ShieldCheck,
  CheckCircle2,
  Sliders,
} from "lucide-react";
import { motion } from "framer-motion";

export type GuideLanguage = "en" | "hi";

interface ImageLibraryGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialLanguage?: GuideLanguage;
}

export default function ImageLibraryGuideModal({
  isOpen,
  onClose,
  initialLanguage = "en",
}: ImageLibraryGuideModalProps) {
  const [language, setLanguage] = useState<GuideLanguage>(initialLanguage);
  const [activeTab, setActiveTab] = useState<
    "overview" | "search" | "reuse" | "formats" | "variations" | "privacy"
  >("overview");

  const isHi = language === "hi";

  // Handle escape key closing only this guide without bubbling
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-drawer flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md overflow-y-auto select-none"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="library-guide-title"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 14 }}
        transition={{ duration: 0.18 }}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-2xl my-auto bg-[#0c121c] border border-white/10 rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh] z-viewer text-white"
      >
        {/* Header Bar */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-white/10 bg-[#080d15]/95">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-purple-600/20 border border-purple-500/30 text-purple-400">
              <BookOpen className="w-5 h-5 text-purple-400" />
            </div>
            <div>
              <h2 id="library-guide-title" className="text-sm sm:text-base font-bold tracking-wide text-white">
                {isHi ? "इमेज लाइब्रेरी गाइड / Library Guide" : "Image Library Guide & History Tips"}
              </h2>
              <p className="text-xs text-gray-400">
                {isHi
                  ? "अपनी AI आर्टवर्क्स को सर्च, रीयूज़ और डाउनलोड करना सीखें"
                  : "Learn how to search, reuse, convert, and manage your AI artworks"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Language Switcher */}
            <div className="flex items-center p-0.5 bg-white/5 border border-white/10 rounded-xl">
              <button
                type="button"
                onClick={() => setLanguage("en")}
                className={`px-2 py-1 text-[11px] font-semibold rounded-lg transition-all cursor-pointer ${
                  language === "en" ? "bg-purple-600 text-white" : "text-gray-400 hover:text-white"
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLanguage("hi")}
                className={`px-2 py-1 text-[11px] font-semibold rounded-lg transition-all cursor-pointer ${
                  language === "hi" ? "bg-purple-600 text-white" : "text-gray-400 hover:text-white"
                }`}
              >
                HI
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 sm:p-2 text-gray-400 hover:text-white rounded-xl hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Close library guide"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 sm:px-6 py-2 border-b border-white/5 bg-[#0a0f18] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {[
            { id: "overview", label: isHi ? "ओवरव्यू" : "Overview", icon: BookOpen },
            { id: "search", label: isHi ? "सर्च व फ़िल्टर" : "Search & Filter", icon: Search },
            { id: "reuse", label: isHi ? "प्रॉम्प्ट रीयूज़" : "Reuse Prompts", icon: Sparkles },
            { id: "formats", label: isHi ? "डाउनलोड फ़ॉर्मेट्स" : "Format Exports", icon: Download },
            { id: "variations", label: isHi ? "सीड व वेरिएशन्स" : "Seed & Lineage", icon: Layers },
            { id: "privacy", label: isHi ? "स्टोरेज व प्राइवेसी" : "Storage & Local", icon: ShieldCheck },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap transition-all cursor-pointer ${
                  active
                    ? "bg-purple-600/30 border border-purple-500/50 text-purple-300"
                    : "text-gray-400 hover:text-gray-200 hover:bg-white/5"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 text-xs sm:text-sm text-gray-300 leading-relaxed">
          {activeTab === "overview" && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-gradient-to-r from-purple-950/40 to-indigo-950/40 border border-purple-500/30">
                <h3 className="text-sm sm:text-base font-bold text-white mb-1 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-purple-400" />
                  <span>{isHi ? "इमेज लाइब्रेरी क्या है?" : "What is the Image Library?"}</span>
                </h3>
                <p className="text-gray-300">
                  {isHi
                    ? "जब भी आप AI Image Studio या Chat में कोई इमेज बनाते हैं, वह ऑटोमैटिकली आपकी पर्सनल इमेज लाइब्रेरी में सेव हो जाती है। यहाँ से आप पुरानी इमेजेस ढूंढ सकते हैं, उनके प्रॉम्प्ट्स दोबारा यूज़ कर सकते हैं, और अलग-अलग फॉर्मेट्स में डाउनलोड कर सकते हैं।"
                    : "Every image you generate via the AI Image Studio or Chat is automatically archived into your personal Image Library. From here, you can browse past creations, inspect full generation metadata, reuse prompts with a single click, and download in various resolutions and formats."}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-white/5 border border-white/10 flex flex-col gap-1.5">
                  <div className="flex items-center gap-2 text-cyan-400 font-semibold text-xs">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{isHi ? "परमानेंट लोकल स्टोरेज" : "Permanent Local Storage"}</span>
                  </div>
                  <p className="text-[11px] text-gray-400">
                    {isHi
                      ? "आपकी इमेजेस आपके लोकल स्टोरेज में सुरक्षित रहती हैं। इंटरनेट जाने पर भी वे गायब नहीं होतीं।"
                      : "Artworks and generation metadata remain persisted locally in your workspace database and asset directory."}
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-white/5 border border-white/10 flex flex-col gap-1.5">
                  <div className="flex items-center gap-2 text-purple-400 font-semibold text-xs">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{isHi ? "1-क्लिक स्टूडियो री-लोड" : "1-Click Studio Reuse"}</span>
                  </div>
                  <p className="text-[11px] text-gray-400">
                    {isHi
                      ? "किसी भी पुरानी इमेज का प्रॉम्प्ट और सेटिंग्स तुरंत नए स्टूडियो में लोड हो जाते हैं।"
                      : "Instantly repopulate studio composers with prompts, seeds, styles, and aspect ratios."}
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === "search" && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-white/5 border border-white/10">
                <h4 className="font-semibold text-white mb-2 flex items-center gap-2">
                  <Search className="w-4 h-4 text-cyan-400" />
                  <span>{isHi ? "कीवर्ड सर्च कैसे काम करता है?" : "How Prompt Search Works"}</span>
                </h4>
                <p className="text-gray-300 mb-3">
                  {isHi
                    ? "सर्च बार में अपने प्रॉम्प्ट का कोई भी शब्द लिखें (जैसे 'cyberpunk', 'mountain', 'portrait')। लाइब्रेरी तुरंत मैचिंग इमेजेस को फ़िल्टर करके दिखा देगी।"
                    : "Type any keyword from your prompt (e.g. 'cyberpunk', 'sunset', 'portrait', 'cat') in the top search box. The gallery filters results in real-time as you type."}
                </p>

                <h4 className="font-semibold text-white mb-2 flex items-center gap-2 pt-2 border-t border-white/10">
                  <Filter className="w-4 h-4 text-purple-400" />
                  <span>{isHi ? "एस्पेक्ट रेशियो फ़िल्टर" : "Aspect Ratio Filtering"}</span>
                </h4>
                <p className="text-gray-300">
                  {isHi
                    ? "ऊपर दिए गए रेशियो पिल्स (All, 1:1, 16:9, 9:16, 4:3, 3:2) पर क्लिक करके आप आसानी से स्क्वायर, वाइडस्क्रीन या पोर्ट्रेट इमेजेस को अलग-अलग देख सकते हैं।"
                    : "Click any ratio pill (All, 1:1, 16:9, 9:16, 4:3, 3:2) to instantly isolate square icons, cinematic widescreen banners, or vertical mobile reel artworks."}
                </p>
              </div>
            </div>
          )}

          {activeTab === "reuse" && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-white/5 border border-white/10">
                <h4 className="font-semibold text-white mb-2 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  <span>{isHi ? "प्रॉम्प्ट को दोबारा कैसे यूज़ करें?" : "How to Reuse Prompts in Studio"}</span>
                </h4>
                <p className="text-gray-300 mb-3">
                  {isHi
                    ? "लाइब्रेरी में किसी भी इमेज कार्ड पर क्लिक करें। साइडबार में इमेज की पूरी जानकारी और 'Reuse in Studio / Chat' का बटन दिखेगा। इस बटन को दबाते ही वह प्रॉम्प्ट सीधे स्टूडियो में लोड हो जाएगा और आप उसमें बदलाव करके नई इमेज बना सकते हैं।"
                    : "Click on any image card to open the inspection drawer. Click the purple 'Reuse in Studio / Chat' button. The original prompt and aspect ratio are instantly loaded into the studio composer so you can iterate effortlessly."}
                </p>

                <div className="p-3 rounded-lg bg-purple-950/30 border border-purple-500/20 text-xs text-purple-200">
                  <span className="font-semibold">{isHi ? "प्रो टिप:" : "Pro Tip:"}</span>{" "}
                  {isHi
                    ? "कार्ड पर होवर करके 'Copy Prompt' आइकन दबाकर आप तुरंत प्रॉम्प्ट क्लिपबोर्ड पर कॉपी भी कर सकते हैं।"
                    : "Hovering over any card reveals the quick Copy Prompt icon, letting you paste the prompt into Discord, Slack, or any other app."}
                </div>
              </div>
            </div>
          )}

          {activeTab === "formats" && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-white/5 border border-white/10">
                <h4 className="font-semibold text-white mb-2 flex items-center gap-2">
                  <Download className="w-4 h-4 text-emerald-400" />
                  <span>{isHi ? "फ़ॉर्मेट कन्वर्ज़न व डाउनलोड" : "On-The-Fly Format Downloads"}</span>
                </h4>
                <p className="text-gray-300 mb-3">
                  {isHi
                    ? "ZyroChat बैकएंड में Sharp इमेज इंजन का उपयोग करके इमेज को आपकी पसंद के अनुसार तुरंत कन्वर्ट करता है:"
                    : "ZyroChat leverages a high-performance Sharp pipeline to convert images on the fly during download:"}
                </p>

                <ul className="space-y-2 text-xs">
                  <li className="flex items-start gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-blue-500/20 border border-blue-500/40 text-blue-300 font-mono text-[10px]">PNG</span>
                    <span>{isHi ? "लॉसलेस क्वालिटी, प्रिंटिंग और ग्राफ़िक डिज़ाइन के लिए सबसे बेहतरीन।" : "Lossless master quality, ideal for graphic design and print."}</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-mono text-[10px]">JPEG</span>
                    <span>{isHi ? "कॉम्पैक्ट फ़ाइल साइज़, सोशल मीडिया व शेयरिंग के लिए उत्तम।" : "Compressed standard format, best for email, social media, and web sharing."}</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-purple-500/20 border border-purple-500/40 text-purple-300 font-mono text-[10px]">WEBP</span>
                    <span>{isHi ? "आधुनिक वेब फ़ॉर्मेट जो हाई क्वालिटी में 30% कम डेटा इस्तेमाल करता है।" : "Modern web format delivering high visual fidelity with ~30% smaller file size."}</span>
                  </li>
                </ul>
              </div>
            </div>
          )}

          {activeTab === "variations" && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-white/5 border border-white/10">
                <h4 className="font-semibold text-white mb-2 flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-cyan-400" />
                  <span>{isHi ? "सीड (Seed) और वेरिएशन्स कैसे काम करते हैं?" : "Seeds & Variation Lineage"}</span>
                </h4>
                <p className="text-gray-300 mb-3">
                  {isHi
                    ? "हर AI इमेज एक खास रैंडम नंबर ('सीड') से बनती है। अगर आप वही प्रॉम्प्ट और वही सीड इस्तेमाल करेंगे, तो आपको लगभग वही इमेज मिलेगी। 'Make Variation' पर क्लिक करने पर सीड को हल्का सा म्यूटेट (बदला) जाता है, जिससे उसी कैरेक्टर या सीन के नए वर्शन्स तैयार होते हैं।"
                    : "Every neural image is deterministically initialized with a numeric seed. If you keep the seed and prompt identical, the model reproduces the exact composition. Clicking 'Make Variation' systematically mutates the seed while preserving the parent lineage."}
                </p>

                <div className="p-3 rounded-lg bg-cyan-950/30 border border-cyan-500/20 text-xs text-cyan-200">
                  <span className="font-semibold">{isHi ? "रेफरेंस इमेज (Img2Img):" : "Reference Image (Img2Img):"}</span>{" "}
                  {isHi
                    ? "स्टूडियो में 'Use as Reference' दबाकर आप किसी भी पिछली इमेज को नई इमेज का स्ट्रक्चरल बेस बना सकते हैं।"
                    : "You can click 'Use as Reference' on any previous generation to supply it as a visual starting canvas for the next artwork."}
                </div>
              </div>
            </div>
          )}

          {activeTab === "privacy" && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-white/5 border border-white/10">
                <h4 className="font-semibold text-white mb-2 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>{isHi ? "डेटा प्राइवेसी व परमानेंस" : "Local Privacy & File Persistence"}</span>
                </h4>
                <p className="text-gray-300 mb-3">
                  {isHi
                    ? "आपकी सभी इमेजेस आपके अपने कंप्यूटर की हार्ड ड्राइव पर 'backend/uploads/' फ़ोल्डर में सुरक्षित रहती हैं। आपका कोई भी प्रॉम्प्ट या आर्टवर्क किसी बाहरी सर्वर पर सार्वजनिक रूप से पब्लिश नहीं होता।"
                    : "All generated images are stored directly on your disk inside the backend uploads folder. Metadata is recorded in your local database with zero unauthorized public exposure."}
                </p>
                <p className="text-gray-400 text-xs">
                  {isHi
                    ? "यदि आप किसी इमेज को लाइब्रेरी से डिलीट करते हैं, तो वह हमेशा के लिए हटा दी जाती है।"
                    : "When you choose to delete an artwork from the library, both its database record and underlying disk file are permanently cleaned up."}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-6 py-3 border-t border-white/10 bg-[#080d15]/95 flex items-center justify-between">
          <span className="text-[11px] text-gray-500 hidden sm:inline">
            {isHi ? "एस्केप (Esc) दबाकर भी बंद कर सकते हैं" : "Press Escape or click outside to dismiss"}
          </span>

          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            {isHi ? "समझ आ गया, लाइब्रेरी पर लौटें" : "Got it, Back to Library"}
          </button>
        </div>
      </motion.div>
    </div>,
    document.body
  );
}
