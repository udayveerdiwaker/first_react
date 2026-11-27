import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  X,
  BookOpen,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { motion } from "framer-motion";
import type { AspectRatioOption } from "./ImageGenerationToggle";

export type GuideLanguage = "en" | "hi";

interface ImageStudioGuideDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  language: GuideLanguage;
  onToggleLanguage: (lang: GuideLanguage) => void;
  onApplyPrompt?: (prompt: string, style?: string, ratio?: AspectRatioOption) => void;
}

export default function ImageStudioGuideDrawer({
  isOpen,
  onClose,
  language,
  onToggleLanguage,
  onApplyPrompt,
}: ImageStudioGuideDrawerProps) {
  const [activeTab, setActiveTab] = useState<
    "overview" | "flow" | "comparison" | "prompts" | "styles" | "settings" | "troubleshooting"
  >("overview");

  const isHi = language === "hi";

  const handleUsePrompt = (promptText: string, style?: string, ratio?: AspectRatioOption) => {
    if (onApplyPrompt) {
      onApplyPrompt(promptText, style, ratio);
      onClose();
    }
  };

  // Handle escape key closing only this drawer without closing parent modal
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
      className="fixed inset-0 z-drawer flex justify-end bg-black/75 backdrop-blur-sm select-none"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Image Studio Guide & Help"
    >
      <motion.div
        initial={{ x: "100%", opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        exit={{ x: "100%", opacity: 0 }}
        transition={{ type: "spring", damping: 25, stiffness: 220 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl h-full bg-[#0d141e] border-l border-white/10 shadow-2xl flex flex-col text-white z-viewer overflow-hidden"
      >
        {/* Header with Bilingual Language Switcher */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-[#090f17]/95">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-purple-600/20 border border-purple-500/30 text-purple-400">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">
                {isHi ? "AI इमेज जेनरेशन गाइड" : "AI Image Generation Guide"}
              </h3>
              <p className="text-xs text-gray-400">
                {isHi
                  ? "आसान हिंदी और इंग्लिश में सीखें कि AI से इमेज कैसे बनाते हैं"
                  : "Learn how AI generates imagery from text in simple steps"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Language Switcher */}
            <div className="flex items-center p-1 bg-white/5 border border-white/10 rounded-xl">
              <button
                type="button"
                onClick={() => onToggleLanguage("en")}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-all ${
                  language === "en"
                    ? "bg-purple-600 text-white shadow-xs"
                    : "text-gray-400 hover:text-white"
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => onToggleLanguage("hi")}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-all ${
                  language === "hi"
                    ? "bg-purple-600 text-white shadow-xs"
                    : "text-gray-400 hover:text-white"
                }`}
              >
                हिंदी (Hinglish)
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 text-gray-400 hover:text-white rounded-xl hover:bg-white/10 transition-colors"
              aria-label="Close guide"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1.5 px-4 py-2.5 border-b border-white/10 bg-[#0d141e] overflow-x-auto [scrollbar-width:none]">
          {[
            { id: "overview", labelEn: "Overview", labelHi: "परिचय (Overview)" },
            { id: "flow", labelEn: "8-Step Flow", labelHi: "8-स्टेप प्रोसेस" },
            { id: "comparison", labelEn: "Standard vs Classic", labelHi: "मोड तुलना" },
            { id: "prompts", labelEn: "Prompt Guide", labelHi: "प्रॉम्प्ट गाइड" },
            { id: "styles", labelEn: "Style Guide", labelHi: "शैलियाँ (Styles)" },
            { id: "settings", labelEn: "Settings Guide", labelHi: "सेटिंग्स गाइड" },
            { id: "troubleshooting", labelEn: "Troubleshooting", labelHi: "समाधान (FAQ)" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap transition-all ${
                activeTab === tab.id
                  ? "bg-purple-600/30 border border-purple-500/50 text-purple-300"
                  : "text-gray-400 hover:text-white hover:bg-white/5"
              }`}
            >
              {isHi ? tab.labelHi : tab.labelEn}
            </button>
          ))}
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6 text-sm leading-relaxed text-gray-200">
          {/* TAB 1: OVERVIEW */}
          {activeTab === "overview" && (
            <div className="space-y-5">
              <div className="p-4 rounded-2xl bg-gradient-to-br from-purple-950/40 via-[#111923] to-[#090f17] border border-purple-500/30">
                <span className="text-xs font-bold uppercase tracking-wider text-purple-400">
                  {isHi ? "1. इमेज जेनरेशन क्या है?" : "1. What is AI Image Generation?"}
                </span>
                <h4 className="text-base font-semibold text-white mt-1">
                  {isHi
                    ? "टेक्स्ट डिस्क्रिप्शन से जादुई इमेज बनाना"
                    : "Transforming Written Words into Visual Art"}
                </h4>
                <p className="text-xs text-gray-300 mt-2 leading-relaxed">
                  {isHi
                    ? "AI Image Generation ek modern technology hai jisme hum text mein apni image ka description (jise prompt kehte hain) likhte hain, aur AI us description ko samajhkar bilkul nayi photo ya digital artwork banata hai."
                    : "AI Image Generation is a technology that creates brand-new images from written text descriptions called prompts. You simply describe what you want to see, and the AI model synthesizes unique artwork matching your words."}
                </p>

                <div className="mt-4 p-3 rounded-xl bg-black/40 border border-white/10 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-[11px] text-gray-400 font-mono">
                    <span>{isHi ? "उदाहरण (Example Prompt):" : "Example Prompt:"}</span>
                    <button
                      type="button"
                      onClick={() =>
                        handleUsePrompt(
                          "Create a beautiful mountain landscape during golden hour sunset with snow peaks",
                          "cinematic",
                          "16:9"
                        )
                      }
                      className="text-cyan-400 hover:underline cursor-pointer"
                    >
                      {isHi ? "Studio में Use करें →" : "Use in Studio →"}
                    </button>
                  </div>
                  <p className="text-xs text-purple-300 font-medium italic">
                    "Create a beautiful mountain landscape during golden hour sunset with snow peaks, golden reflections, 8k resolution."
                  </p>
                </div>
              </div>

              {/* How it works under the hood */}
              <div className="p-4 rounded-xl bg-[#111923] border border-white/10 space-y-3">
                <h4 className="text-xs font-bold text-gray-300 uppercase tracking-wider">
                  {isHi ? "यह कैसे काम करता है? (Under The Hood)" : "How Does It Work?"}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 text-center text-xs">
                  <div className="p-2 rounded-lg bg-[#090f17] border border-white/10">
                    <span className="text-purple-400 font-bold block mb-1">1. User</span>
                    <span className="text-[11px] text-gray-400">Writes prompt</span>
                  </div>
                  <div className="p-2 rounded-lg bg-[#090f17] border border-white/10">
                    <span className="text-cyan-400 font-bold block mb-1">2. Backend</span>
                    <span className="text-[11px] text-gray-400">ZyroChat Engine</span>
                  </div>
                  <div className="p-2 rounded-lg bg-[#090f17] border border-white/10">
                    <span className="text-purple-400 font-bold block mb-1">3. Provider</span>
                    <span className="text-[11px] text-gray-400">Diffusion API</span>
                  </div>
                  <div className="p-2 rounded-lg bg-[#090f17] border border-white/10">
                    <span className="text-cyan-400 font-bold block mb-1">4. Model</span>
                    <span className="text-[11px] text-gray-400">Flux.1 / SDXL</span>
                  </div>
                  <div className="p-2 rounded-lg bg-[#090f17] border border-white/10">
                    <span className="text-emerald-400 font-bold block mb-1">5. Result</span>
                    <span className="text-[11px] text-gray-400">Saved Artwork</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: 8-STEP FLOW */}
          {activeTab === "flow" && (
            <div className="space-y-4">
              <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider">
                {isHi ? "स्टेप-बाय-स्टेप जेनरेशन फ्लो" : "Complete Step-by-Step Flow"}
              </h4>

              {[
                {
                  step: "Step 1",
                  titleEn: "Select Image Mode",
                  titleHi: "इमेज मोड सेलेक्ट करें",
                  descEn: "Turn on Image Mode in the chat composer or click 'Studio' in the sidebar.",
                  descHi: "Chat composer se Image Mode toggle karein ya sidebar se 'Studio' par click karein.",
                },
                {
                  step: "Step 2",
                  titleEn: "Choose Standard or Classic Mode",
                  titleHi: "स्टैंडर्ड या क्लासिक मोड चुनें",
                  descEn: "Standard Mode for quick presets; Classic Mode for seed, negative prompt, and sampling controls.",
                  descHi: "Quick photo ke liye Standard Mode chunein; seed aur negative prompt control ke liye Classic Mode chunein.",
                },
                {
                  step: "Step 3",
                  titleEn: "Write Your Visual Prompt",
                  titleHi: "अपना विजुअल प्रॉम्प्ट लिखें",
                  descEn: "Describe your subject, background, lighting, and camera composition in detail.",
                  descHi: "Subject, background, lighting aur camera angle ka clear description likhein.",
                },
                {
                  step: "Step 4",
                  titleEn: "Configure Image Settings",
                  titleHi: "इमेज सेटिंग्स कॉन्फ़िगर करें",
                  descEn: "Choose aspect ratio (1:1, 16:9, 9:16, 4:3, 3:2), style preset, and optional reference image.",
                  descHi: "Aspect ratio (1:1, 16:9, 9:16, 4:3, 3:2), style preset aur reference photo choose karein.",
                },
                {
                  step: "Step 5",
                  titleEn: "Click Generate Artwork",
                  titleHi: "Generate Artwork पर क्लिक करें",
                  descEn: "The request is securely dispatched to the backend neural diffusion pipeline.",
                  descHi: "Request secure tareeqe se backend aur AI diffusion pipeline ke paas bhej di jaati hai.",
                },
                {
                  step: "Step 6",
                  titleEn: "Real Neural Processing",
                  titleHi: "रियल न्यूरल प्रोसेसिंग",
                  descEn: "The AI denoises and synthesizes your image through genuine stages (Preparing → Creating → Finalizing).",
                  descHi: "AI neural network step-by-step image render karta hai. Truthful progress bar chalta hai.",
                },
                {
                  step: "Step 7",
                  titleEn: "View Generated Artwork",
                  titleHi: "जेनरेट की गई इमेज देखें",
                  descEn: "The completed artwork appears with full resolution without stretching or distortion.",
                  descHi: "Complete image studio output canvas par aur chat history mein permanently save ho jaati hai.",
                },
                {
                  step: "Step 8",
                  titleEn: "Perform Image Actions",
                  titleHi: "इमेज ऐक्शन्स का इस्तेमाल करें",
                  descEn: "Download in PNG/JPEG/WEBP, zoom in Fullscreen Lightbox, make variations, or reuse prompt.",
                  descHi: "PNG/JPEG/WEBP mein Download karein, Fullscreen Lightbox mein Zoom karein, ya Variation banayein.",
                },
              ].map((item, idx) => (
                <div key={idx} className="p-3.5 rounded-xl bg-[#111923] border border-white/10 flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-purple-600/20 border border-purple-500/40 text-purple-400 flex items-center justify-center text-xs font-bold shrink-0">
                    {idx + 1}
                  </div>
                  <div>
                    <h5 className="text-xs font-semibold text-white">
                      {isHi ? item.titleHi : item.titleEn}
                    </h5>
                    <p className="text-xs text-gray-400 mt-0.5">
                      {isHi ? item.descHi : item.descEn}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 3: STANDARD VS CLASSIC */}
          {activeTab === "comparison" && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-[#111923] border border-purple-500/30">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-600/30 text-purple-300 border border-purple-500/40 uppercase">
                      Standard Mode
                    </span>
                  </div>
                  <h5 className="text-xs font-bold text-white">
                    {isHi ? "शुरुआती यूज़र्स के लिए (Beginner-Friendly)" : "For Beginners & Quick Creation"}
                  </h5>
                  <p className="text-xs text-gray-400 mt-1">
                    {isHi
                      ? "Ismein bas prompt likhna hai, 16 styles mein se ek select karna hai aur aspect ratio choose karna hai. Quick aur beautiful results ke liye best hai."
                      : "Designed for simple and fast image generation. Simply write a prompt, pick an artistic style and aspect ratio, and click generate."}
                  </p>
                  <ul className="mt-3 space-y-1.5 text-xs text-gray-300">
                    <li className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                      <span>{isHi ? "सिंपल प्रॉम्प्ट कंपोज़र" : "Clean Prompt Composer"}</span>
                    </li>
                    <li className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                      <span>{isHi ? "1-क्लिक प्रॉम्प्ट एन्हांसर" : "1-Click Prompt Enhancer"}</span>
                    </li>
                    <li className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                      <span>{isHi ? "16 आर्टिस्टिक स्टाइल प्रीसेट्स" : "16 Artistic Style Presets"}</span>
                    </li>
                    <li className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                      <span>{isHi ? "रेफरेंस फोटो अपलोड (Img2Img)" : "Reference Image Upload"}</span>
                    </li>
                  </ul>
                </div>

                <div className="p-4 rounded-xl bg-[#111923] border border-cyan-500/30">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-cyan-600/30 text-cyan-300 border border-cyan-500/40 uppercase">
                      Classic Mode
                    </span>
                  </div>
                  <h5 className="text-xs font-bold text-white">
                    {isHi ? "एडवांस्ड कंट्रोल (Fine-Tuned Control)" : "For Advanced Designers & Creators"}
                  </h5>
                  <p className="text-xs text-gray-400 mt-1">
                    {isHi
                      ? "Classic Mode un creators ke liye hai jo AI model parameters (Seed, Negative Prompt, CFG Scale, Sampling Steps, Format) par pura control chahte hain."
                      : "Provides granular parameter controls including exact seeds, negative prompts, CFG guidance scales, inference steps, and export formats."}
                  </p>
                  <ul className="mt-3 space-y-1.5 text-xs text-gray-300">
                    <li className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      <span>{isHi ? "नेगेटिव प्रॉम्प्ट (क्या नहीं चाहिए)" : "Negative Prompt Exclusion"}</span>
                    </li>
                    <li className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      <span>{isHi ? "सीड कंट्रोल और रेंडमाइज़ डाइस" : "Seed Control & Randomize Dice"}</span>
                    </li>
                    <li className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      <span>{isHi ? "गाइडेंस स्केल (CFG 1.0 - 20.0)" : "Guidance Scale (CFG Slider)"}</span>
                    </li>
                    <li className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      <span>{isHi ? "सैंपलिंग स्टेप्स (10 - 50)" : "Sampling Steps (10 - 50)"}</span>
                    </li>
                    <li className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      <span>{isHi ? "PNG, JPEG, WEBP एक्सपोर्ट" : "PNG, JPEG, WEBP Format Selection"}</span>
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: PROMPT GUIDE */}
          {activeTab === "prompts" && (
            <div className="space-y-4">
              <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider">
                {isHi ? "अच्छा प्रॉम्प्ट कैसे लिखें? (Prompt Engineering)" : "How to Write a Great Prompt"}
              </h4>
              <p className="text-xs text-gray-300">
                {isHi
                  ? "AI ko jitna specific aur descriptive prompt denge, result utna hi behtareen aur accurate aayega. Subject, lighting, background aur camera lens describe karein."
                  : "The more specific your visual description, the more stunning the output. Always define your subject, background, lighting, and camera angle."}
              </p>

              {/* Bad vs Better vs Pro Carousel */}
              <div className="space-y-3">
                <div className="p-3.5 rounded-xl bg-red-950/20 border border-red-500/30">
                  <div className="flex items-center justify-between text-xs font-bold text-red-400">
                    <span>❌ {isHi ? "कमज़ोर प्रॉम्प्ट (Bad Prompt)" : "Bad Prompt"}</span>
                  </div>
                  <p className="text-xs text-gray-300 italic mt-1 font-mono">
                    "Make a beautiful image."
                  </p>
                  <p className="text-[11px] text-gray-400 mt-1">
                    {isHi
                      ? "क्यों बेकार है: AI ko pata hi nahi ki subject kya hai, setting kya hai, ya lighting kaisi honi chahiye."
                      : "Why it fails: AI has no clue what the subject, setting, or visual style should be."}
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-amber-950/20 border border-amber-500/30">
                  <div className="flex items-center justify-between text-xs font-bold text-amber-400">
                    <span>⚠️ {isHi ? "बेहतर प्रॉम्प्ट (Better Prompt)" : "Better Prompt"}</span>
                    <button
                      type="button"
                      onClick={() => handleUsePrompt("Create a realistic mountain landscape during sunset", "photorealistic", "16:9")}
                      className="text-[11px] text-cyan-400 hover:underline cursor-pointer"
                    >
                      {isHi ? "Use करें" : "Use Prompt"}
                    </button>
                  </div>
                  <p className="text-xs text-gray-300 italic mt-1 font-mono">
                    "Create a realistic mountain landscape during sunset."
                  </p>
                  <p className="text-[11px] text-gray-400 mt-1">
                    {isHi
                      ? "सुधार: Isme subject (mountains) aur time (sunset) pata hai, lekin lighting aur camera details missing hain."
                      : "Improvement: Establishes subject and time of day, but lacks specific lighting, gear, and textures."}
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-purple-950/30 border border-purple-500/40">
                  <div className="flex items-center justify-between text-xs font-bold text-purple-300">
                    <span>✨ {isHi ? "प्रोफेशनल प्रॉम्प्ट (Professional Prompt)" : "Professional Prompt"}</span>
                    <button
                      type="button"
                      onClick={() =>
                        handleUsePrompt(
                          "Cinematic photorealistic mountain landscape during golden hour sunset, dramatic clouds, warm sunlight reflections on snow peaks, 85mm lens, f/1.4 aperture, detailed rocky textures, 8k resolution, raw photography",
                          "cinematic",
                          "16:9"
                        )
                      }
                      className="text-[11px] text-cyan-400 hover:underline cursor-pointer"
                    >
                      {isHi ? "Use करें" : "Use Prompt"}
                    </button>
                  </div>
                  <p className="text-xs text-purple-200 italic mt-1 font-mono">
                    "Cinematic photorealistic mountain landscape during golden hour sunset, dramatic clouds, warm sunlight reflections on snow peaks, 85mm lens, f/1.4 aperture, detailed rocky textures, 8k resolution, raw photography."
                  </p>
                  <p className="text-[11px] text-gray-300 mt-1">
                    {isHi
                      ? "यह क्यों जीतता है: Camera lens (85mm, f/1.4), lighting (golden hour), cloud atmosphere, aur resolution specify kiya gaya hai."
                      : "Why it wins: Specifies exact optical lens (85mm, f/1.4), volumetric lighting (golden hour), dramatic weather, and fine surface textures."}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: STYLES GUIDE */}
          {activeTab === "styles" && (
            <div className="space-y-4">
              <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider">
                {isHi ? "सपोर्टेड आर्टिस्टिक शैलियाँ (Supported Styles)" : "Supported Artistic Styles"}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {[
                  {
                    name: "Photorealistic",
                    en: "Looks like a real DSLR camera photograph with 85mm lens and natural lighting.",
                    hi: "DSLR camera se li gayi bilkul asli photo jaisa look deta hai.",
                  },
                  {
                    name: "Anime / Manga",
                    en: "Vibrant Japanese anime style with expressive line art and rich color palettes.",
                    hi: "Japanese anime aur manga cartoon style ki colorful artwork.",
                  },
                  {
                    name: "Cinematic Movie",
                    en: "Movie-still appearance with anamorphic lens flare and dramatic atmospheric haze.",
                    hi: "Hollywood movie scene jaisi moody lighting aur film look.",
                  },
                  {
                    name: "Cyberpunk",
                    en: "Futuristic city look with glowing neon lights, rain reflections, and high tech.",
                    hi: "Neon lights, rain reflections aur futuristic city look.",
                  },
                  {
                    name: "Digital Art",
                    en: "Contemporary digital painting with ArtStation trending brushwork.",
                    hi: "Computer painting jo ArtStation ke top artwork jaisi lagti hai.",
                  },
                  {
                    name: "Oil Painting",
                    en: "Classical canvas look with textured impasto brushstrokes and rich glaze.",
                    hi: "Traditional oil painting jisme brush strokes saaf dikhte hain.",
                  },
                  {
                    name: "3D Render",
                    en: "Unreal Engine 5 and Octane 3D CGI render with ray-traced reflections.",
                    hi: "Realistic 3D model aur computer graphics jaisa look.",
                  },
                  {
                    name: "Watercolor",
                    en: "Soft translucent pigment washes on textured paper with bleeding edges.",
                    hi: "Paani wale rangon (watercolor) se paper par banayi gayi artistic painting.",
                  },
                ].map((s) => (
                  <div key={s.name} className="p-3 rounded-xl bg-[#111923] border border-white/10">
                    <h5 className="font-bold text-purple-300">{s.name}</h5>
                    <p className="text-gray-300 mt-1 leading-relaxed">
                      {isHi ? s.hi : s.en}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 6: SETTINGS GUIDE */}
          {activeTab === "settings" && (
            <div className="space-y-4">
              <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider">
                {isHi ? "क्लासिक सेटिंग्स का पूरा गाइड" : "Classic Mode Settings Guide"}
              </h4>

              <div className="space-y-3">
                {[
                  {
                    param: "Aspect Ratio",
                    required: true,
                    en: "Controls the dimensional shape of the image canvas (1:1 Square, 16:9 Landscape, 9:16 Portrait, 4:3 Standard, 3:2 Photography).",
                    hi: "Image ki shape decide karta hai (Square profile photo, Landscape banner, ya Mobile story).",
                    example: "16:9 for YouTube banner, 9:16 for phone wallpaper",
                  },
                  {
                    param: "Negative Prompt",
                    required: false,
                    en: "Elements you want the AI to strictly exclude or filter out from the generated image.",
                    hi: "Wo cheezein jo aap image mein bilkul nahi chahte (jaise blurry, extra limbs, text, low quality).",
                    example: "blurry, distorted, watermark, extra limbs",
                  },
                  {
                    param: "Seed",
                    required: false,
                    en: "Deterministic integer that sets the initial noise matrix. Reusing the same seed with the same prompt reproduces identical outputs.",
                    hi: "Ek number jo random noise set karta hai. Same seed se similar photo dobara banayi ja sakti hai.",
                    example: "748921 or click Dice button to randomize",
                  },
                  {
                    param: "Guidance Scale (CFG)",
                    required: false,
                    en: "How strictly the AI follows your prompt vs creative freedom. Standard recommended range is 7.0 - 8.5.",
                    hi: "AI aapke prompt ko kitna strictly follow karega. 7.5 standard best balance deta hai.",
                    example: "7.5 (default)",
                  },
                  {
                    param: "Sampling Steps",
                    required: false,
                    en: "Number of refinement denoising passes the diffusion model executes to sculpt details.",
                    hi: "AI kitne steps mein image ko noise se clear karega. 30 steps recommended hai.",
                    example: "30 steps",
                  },
                  {
                    param: "Output Format",
                    required: true,
                    en: "Export container format: PNG (lossless maximum clarity), JPEG (standard compressed web), WEBP (efficient modern format).",
                    hi: "Image ka format: PNG (high quality), JPEG (standard), ya WEBP (fast).",
                    example: "PNG or JPEG",
                  },
                ].map((item) => (
                  <div key={item.param} className="p-3.5 rounded-xl bg-[#111923] border border-white/10">
                    <div className="flex items-center justify-between">
                      <h5 className="text-xs font-bold text-cyan-300">{item.param}</h5>
                      <span className={`text-[10px] px-2 py-0.5 rounded font-semibold ${
                        item.required ? "bg-amber-500/20 text-amber-300" : "bg-white/10 text-gray-400"
                      }`}>
                        {item.required ? (isHi ? "ज़रूरी (Required)" : "Required") : (isHi ? "वैकल्पिक (Optional)" : "Optional")}
                      </span>
                    </div>
                    <p className="text-xs text-gray-300 mt-1.5 leading-relaxed">
                      {isHi ? item.hi : item.en}
                    </p>
                    <div className="mt-2 text-[11px] text-gray-400 font-mono bg-black/30 p-1.5 rounded-lg">
                      <span className="text-gray-500">Example: </span>
                      <span className="text-purple-300">{item.example}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 7: TROUBLESHOOTING */}
          {activeTab === "troubleshooting" && (
            <div className="space-y-4">
              <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider">
                {isHi ? "सामान्य समस्याएं और उनके समाधान" : "Common Errors & Solutions"}
              </h4>

              <div className="space-y-3">
                {[
                  {
                    errorEn: "Prompt is empty",
                    errorHi: "प्रॉम्प्ट खाली है (Empty Prompt)",
                    solEn: "Please write an image description. The AI requires at least a few descriptive words.",
                    solHi: "Pehle prompt box mein likhein ki aap kya banana chahte hain.",
                  },
                  {
                    errorEn: "Rate limit reached (1 image every 45s)",
                    errorHi: "रेट लिमिट (45 सेकंड में 1 इमेज)",
                    solEn: "The free tier permits 1 image per 45s per IP. ZyroChat includes a resilient automatic fallback so you never see a broken screen. Simply wait 30 seconds before submitting another request.",
                    solHi: "Free tier mein har 45 seconds mein 1 image banti hai. ZyroChat mein built-in fallback hai isliye screen break nahi hogi. Thoda wait karke dobara generate karein.",
                  },
                  {
                    errorEn: "Network or Server Timeout",
                    errorHi: "नेटवर्क या सर्वर टाइमआउट",
                    solEn: "Check your local internet connection or refresh the page. ZyroChat automatically saves your prompt drafts across refreshes.",
                    solHi: "Apna internet connection check karein. ZyroChat aapke prompt ko autosave rakhta hai isliye prompt gayab nahi hoga.",
                  },
                  {
                    errorEn: "Reference Image too large",
                    errorHi: "रेफरेंस फोटो बहुत बड़ी है",
                    solEn: "Reference images must be under 10MB in PNG, JPEG, or WEBP format.",
                    solHi: "Photo ka size 10MB se kam hona chahiye. Chhoti PNG ya JPEG upload karein.",
                  },
                ].map((item, idx) => (
                  <div key={idx} className="p-3.5 rounded-xl bg-[#111923] border border-white/10">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-400">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{isHi ? item.errorHi : item.errorEn}</span>
                    </div>
                    <p className="text-xs text-gray-300 mt-1.5 leading-relaxed pl-6">
                      {isHi ? item.solHi : item.solEn}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-white/10 bg-[#090f17]/95 flex items-center justify-between text-xs text-gray-400">
          <span>ZyroChat AI Image Studio</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-medium transition-colors cursor-pointer"
          >
            {isHi ? "समझ गया (Got it)" : "Close Guide"}
          </button>
        </div>
      </motion.div>
    </div>,
    document.body
  );
}
