import { motion } from "framer-motion";
import {
  Brain,
  Edit2,
  Code2,
  FileText,
  Image as ImageIcon,
  Search,
  Camera,
  Sparkles,
  Box,
  Palette,
  ShoppingBag,
  Wand2,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import AntigravityLogo from "./AntigravityLogo";

interface SuggestionCard {
  title: string;
  desc: string;
  prompt: string;
  icon: LucideIcon;
  accent: string;
  isImage?: boolean;
}

const GENERAL_SUGGESTIONS: SuggestionCard[] = [
  {
    title: "Explain Something",
    desc: "Understand difficult concepts with simple explanations and examples.",
    prompt: "Explain quantum computing and its real-world applications in simple terms",
    icon: Brain,
    accent: "text-cyan-600 dark:text-cyan-400 bg-cyan-500/10",
  },
  {
    title: "Help Me Write",
    desc: "Create professional emails, documents, and creative content.",
    prompt: "Write a polished executive announcement for a new product launch",
    icon: Edit2,
    accent: "text-sky-600 dark:text-sky-400 bg-sky-500/10",
  },
  {
    title: "Write Code",
    desc: "Generate code, debug errors, and improve existing projects.",
    prompt: "Write a clean TypeScript utility to validate and format timestamps",
    icon: Code2,
    accent: "text-indigo-600 dark:text-indigo-400 bg-indigo-500/10",
  },
  {
    title: "Analyze a File",
    desc: "Upload and analyze documents, spreadsheets, and files.",
    prompt: "What key metrics, trends, and outliers should I look for in a business report?",
    icon: FileText,
    accent: "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10",
  },
  {
    title: "Create an Image",
    desc: "Generate creative images from text prompts.",
    prompt: "A serene futuristic mountain observatory under a starry twilight sky, ultra-detailed",
    icon: ImageIcon,
    accent: "text-purple-600 dark:text-purple-400 bg-purple-500/10",
    isImage: true,
  },
  {
    title: "Research a Topic",
    desc: "Explore information and understand complex topics.",
    prompt: "Research the latest breakthroughs and commercial state of solid-state battery technology",
    icon: Search,
    accent: "text-amber-600 dark:text-amber-400 bg-amber-500/10",
  },
];

const IMAGE_SUGGESTIONS: SuggestionCard[] = [
  {
    title: "Create a realistic portrait",
    desc: "Studio lighting, natural skin textures, and shallow depth of field.",
    prompt: "Photorealistic studio portrait of an architect in warm natural window light, 85mm lens",
    icon: Camera,
    accent: "text-purple-600 dark:text-purple-400 bg-purple-500/10",
    isImage: true,
  },
  {
    title: "Generate cinematic artwork",
    desc: "Dramatic atmosphere, rich color grading, and widescreen framing.",
    prompt: "Cinematic sci-fi cityscape at dusk with soft rain reflections, volumetric lighting",
    icon: Sparkles,
    accent: "text-cyan-600 dark:text-cyan-400 bg-cyan-500/10",
    isImage: true,
  },
  {
    title: "Create a 3D illustration",
    desc: "Clean isometric renders with soft studio shadows and tactile materials.",
    prompt: "Cute 3D isometric workspace desk with glowing monitor and plants, soft clay render",
    icon: Box,
    accent: "text-indigo-600 dark:text-indigo-400 bg-indigo-500/10",
    isImage: true,
  },
  {
    title: "Generate anime artwork",
    desc: "Vibrant stylized illustration with expressive light and detail.",
    prompt: "Vibrant anime landscape of a train station overlooking the ocean at sunset, detailed sky",
    icon: Palette,
    accent: "text-pink-600 dark:text-pink-400 bg-pink-500/10",
    isImage: true,
  },
  {
    title: "Design a product image",
    desc: "Minimalist commercial product photography on a clean backdrop.",
    prompt: "Minimalist matte black wireless headphones on brushed stone, crisp studio product shot",
    icon: ShoppingBag,
    accent: "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10",
    isImage: true,
  },
  {
    title: "Create a fantasy scene",
    desc: "Imaginative worlds, enchanted architecture, and painterly lighting.",
    prompt: "Ancient floating library among sunlit clouds with waterfalls, fantasy concept art",
    icon: Wand2,
    accent: "text-amber-600 dark:text-amber-400 bg-amber-500/10",
    isImage: true,
  },
];

interface WelcomeScreenProps {
  mode: string;
  onSelectPrompt: (prompt: string, isImage?: boolean) => void;
}

export default function WelcomeScreen({ mode, onSelectPrompt }: WelcomeScreenProps) {
  const isImageMode = mode === "image";
  const cards = isImageMode ? IMAGE_SUGGESTIONS : GENERAL_SUGGESTIONS;

  return (
    <div className="relative flex min-h-[calc(100dvh-230px)] w-full max-w-3xl mx-auto flex-col items-center justify-center px-3 py-6 sm:px-6 sm:py-8 text-center">
      {/* Compact Brand Logo */}
      <motion.div
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.24, ease: "easeOut" }}
        className="mb-4 flex items-center justify-center"
      >
        <AntigravityLogo size={42} />
      </motion.div>

      {/* Welcome Heading */}
      <motion.h1
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.05, duration: 0.24, ease: "easeOut" }}
        className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-white"
      >
        How can I help you today?
      </motion.h1>

      {/* Subtitle */}
      <motion.p
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1, duration: 0.24, ease: "easeOut" }}
        className="mt-2 max-w-md text-xs sm:text-sm leading-relaxed text-slate-500 dark:text-slate-400"
      >
        Ask anything, create something amazing, or explore what ZyroChat can do.
      </motion.p>

      {/* Mode Indicator Pill when in Image Mode */}
      {isImageMode && (
        <motion.div
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
          className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-purple-500/30 bg-purple-500/10 px-3 py-1 text-[11px] font-medium text-purple-600 dark:text-purple-300"
        >
          <ImageIcon size={12} />
          <span>Image Generation Mode</span>
        </motion.div>
      )}

      {/* Responsive Suggestion Cards Grid (1 col mobile, 2 cols tablet, 3 cols desktop) */}
      <motion.div
        key={isImageMode ? "image-grid" : "general-grid"}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.12, duration: 0.25, ease: "easeOut" }}
        className="mt-7 grid w-full grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3"
      >
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.title}
              type="button"
              onClick={() => onSelectPrompt(card.prompt, card.isImage)}
              className="group flex flex-col items-start text-left rounded-2xl border border-slate-200/80 bg-white/90 p-3.5 transition-all duration-150 hover:border-slate-300 hover:bg-slate-50/90 focus:outline-none focus:ring-2 focus:ring-cyan-500/40 dark:border-slate-800/80 dark:bg-[#12151e]/75 dark:hover:border-slate-700 dark:hover:bg-[#161a26] cursor-pointer"
            >
              <div
                className={`mb-2.5 flex h-7 w-7 items-center justify-center rounded-lg transition-transform duration-150 group-hover:scale-105 ${card.accent}`}
              >
                <Icon size={14} />
              </div>
              <h2 className="text-xs font-semibold text-slate-800 dark:text-slate-100 group-hover:text-slate-950 dark:group-hover:text-white">
                {card.title}
              </h2>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 line-clamp-2">
                {card.desc}
              </p>
            </button>
          );
        })}
      </motion.div>
    </div>
  );
}
