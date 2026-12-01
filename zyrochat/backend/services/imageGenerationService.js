/**
 * Image Generation Service for ZyroChat AI Image Studio
 * Orchestrates provider abstraction, multi-image generation, disk persistence,
 * DB records, style presets, intelligent prompt enhancement, and format conversion.
 */

const fs = require("fs");
const path = require("path");
const db = require("../db");
const OpenAIImageProvider = require("./imageProviders/openAIProvider");
const PollinationsImageProvider = require("./imageProviders/pollinationsProvider");

let sharp = null;
try {
  sharp = require("sharp");
} catch {
  try {
    sharp = require("../../node_modules/sharp");
  } catch {
    // Optional sharp
  }
}

const STYLE_PRESETS = [
  {
    id: "photorealistic",
    label: "Photorealistic",
    category: "Realism",
    promptModifier: "hyper-detailed 35mm photograph, 85mm lens, f/1.4 aperture, natural lighting, sharp focus, 8k resolution, raw photo quality",
    negativeModifier: "cartoon, illustration, 3d render, blurry, distorted, painting, oversaturated",
    icon: "Camera",
  },
  {
    id: "anime",
    label: "Anime / Manga",
    category: "Illustration",
    promptModifier: "vibrant anime style, detailed manga artwork, Makoto Shinkai aesthetic, rich colors, expressive linework, studio anime illustration",
    negativeModifier: "photorealistic, photograph, raw photo, noisy, 3d CGI",
    icon: "Sparkles",
  },
  {
    id: "cinematic",
    label: "Cinematic Movie",
    category: "Realism",
    promptModifier: "cinematic film still, anamorphic lens, 35mm film grain, dramatic lighting, moody atmospheric haze, color graded, IMAX quality",
    negativeModifier: "amateur photo, washed out, low contrast, oversaturated cartoon",
    icon: "Film",
  },
  {
    id: "cyberpunk",
    label: "Cyberpunk",
    category: "Sci-Fi",
    promptModifier: "futuristic cyberpunk aesthetic, neon lights, volumetric rain reflections, high-tech dystopian city, glowing cyan and magenta accents, ultra-detailed",
    negativeModifier: "pastoral, vintage, sepia, rustic, muted colors",
    icon: "Zap",
  },
  {
    id: "digital-art",
    label: "Digital Art",
    category: "Illustration",
    promptModifier: "masterpiece digital painting, intricate brushwork, dynamic composition, vibrant color palette, trending on ArtStation",
    negativeModifier: "photograph, grainy, pixelated, washed out, low effort",
    icon: "Palette",
  },
  {
    id: "oil-painting",
    label: "Oil Painting",
    category: "Artistic",
    promptModifier: "classical oil on canvas, textured impasto brushstrokes, rich glaze, chiaroscuro lighting, museum masterpiece aesthetic",
    negativeModifier: "digital vector, 3d render, modern photo, flat colors",
    icon: "Brush",
  },
  {
    id: "3d-render",
    label: "3D Render",
    category: "Digital",
    promptModifier: "octane render, unreal engine 5, ray-traced reflections, subsurface scattering, smooth shading, hyper-realistic 3D CGI",
    negativeModifier: "2d drawing, sketch, watercolor, flat illustration",
    icon: "Box",
  },
  {
    id: "watercolor",
    label: "Watercolor",
    category: "Artistic",
    promptModifier: "delicate watercolor on textured cold press paper, fluid pigment washes, soft bleeding edges, translucent layers, artistic splatters",
    negativeModifier: "hard lines, 3d render, harsh digital contrast, sharp photorealism",
    icon: "Droplets",
  },
  {
    id: "fantasy",
    label: "Fantasy Art",
    category: "Artistic",
    promptModifier: "epic high fantasy illustration, mystical magical glow, ethereal particles, enchanting atmospheric perspective, detailed concept art",
    negativeModifier: "modern, industrial, sci-fi, boring, washed out",
    icon: "Feather",
  },
  {
    id: "minimalist",
    label: "Minimalist",
    category: "Design",
    promptModifier: "clean minimalist design, negative space, elegant simple geometry, muted refined color palette, sophisticated modern aesthetics",
    negativeModifier: "cluttered, chaotic, noisy, busy, complex",
    icon: "Square",
  },
  {
    id: "vintage-retro",
    label: "Vintage Retro",
    category: "Vintage",
    promptModifier: "1970s vintage aesthetic, warm Kodachrome film tones, retro grain, nostalgic faded colors, authentic analog feel",
    negativeModifier: "modern digital, hyper-sharp, neon, futuristic",
    icon: "Clock",
  },
  {
    id: "concept-art",
    label: "Concept Art",
    category: "Design",
    promptModifier: "production concept art, matte painting, cinematic environmental design, storytelling composition, ArtStation featured",
    negativeModifier: "poorly drawn, amateur sketch, watermark, text",
    icon: "Compass",
  },
  {
    id: "steampunk",
    label: "Steampunk",
    category: "Sci-Fi",
    promptModifier: "steampunk aesthetic, intricate brass gears, polished copper, steam-powered machinery, Victorian era architectural detailing",
    negativeModifier: "modern plastics, sleek minimalism, neon cyber",
    icon: "Sliders",
  },
  {
    id: "pixel-art",
    label: "Pixel Art",
    category: "Digital",
    promptModifier: "meticulous 16-bit pixel art, vibrant retro game palette, crisp clean pixel placement, nostalgic arcade aesthetic",
    negativeModifier: "blurry, anti-aliased, photorealistic, 3d render",
    icon: "Grid",
  },
  {
    id: "gothic-dark",
    label: "Gothic Dark",
    category: "Artistic",
    promptModifier: "dark gothic atmosphere, deep dramatic shadows, mysterious mist, ornate medieval textures, brooding dramatic lighting",
    negativeModifier: "bright pastel, happy cartoon, sunny daytime",
    icon: "Moon",
  },
  {
    id: "architectural",
    label: "Architectural",
    category: "Design",
    promptModifier: "modern architectural photography, clean linear perspective, structural symmetry, golden hour natural light, high-end design render",
    negativeModifier: "messy, crooked, distorted lens, cartoon",
    icon: "Home",
  },
];

class ImageGenerationService {
  constructor() {
    this.storageDir = path.join(__dirname, "..", "data", "generated_images");
    fs.mkdirSync(this.storageDir, { recursive: true });

    this.activeJobs = new Map();
    this.activeControllers = new Map();
    this.initProviders();
  }

  initProviders() {
    const openAiKey = process.env.IMAGE_PROVIDER_API_KEY || process.env.OPENAI_API_KEY;
    this.providers = {
      openai: new OpenAIImageProvider(openAiKey, process.env.IMAGE_MODEL || "dall-e-3"),
      pollinations: new PollinationsImageProvider(process.env.IMAGE_MODEL || "flux"),
    };

    const requested = (process.env.IMAGE_PROVIDER || "").toLowerCase().trim();
    if (requested && this.providers[requested]) {
      this.activeProviderName = requested;
    } else if (openAiKey && openAiKey.trim().length > 0) {
      this.activeProviderName = "openai";
    } else {
      this.activeProviderName = "pollinations";
    }
  }

  getActiveProvider() {
    const requested = (process.env.IMAGE_PROVIDER || "").toLowerCase().trim();
    if (requested && this.providers[requested]) {
      return this.providers[requested];
    }
    return this.providers[this.activeProviderName] || this.providers.pollinations;
  }

  getConfig() {
    const provider = this.getActiveProvider();
    const capabilities = provider.getCapabilities ? provider.getCapabilities() : {};
    const ratios = provider.getSupportedAspectRatios();

    return {
      provider: provider.getName(),
      isConfigured: provider.isConfigured(),
      supportedAspectRatios: ratios,
      aspectRatios: ratios,
      defaultModel: capabilities.defaultModel || provider.defaultModel || "flux",
      models: capabilities.models || provider.getSupportedModels ? provider.getSupportedModels() : [{ id: "flux", name: "Flux.1", recommended: true }],
      features: capabilities.features || {
        negativePrompt: true,
        seed: true,
        cfgScale: false,
        steps: false,
        multiImage: true,
        referenceImage: true,
        promptEnhance: true,
        formats: ["png", "jpeg", "webp"],
      },
      modes: capabilities.modes || ["standard", "classic"],
      styles: STYLE_PRESETS,
    };
  }

  /**
   * Intelligently enhances and expands a user prompt with cinematic lighting,
   * composition, textures, and style-appropriate negative prompts.
   */
  async enhancePrompt({ prompt, style, mode = "enhance" }) {
    if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
      throw new Error("Prompt is required for enhancement");
    }

    const trimmed = prompt.trim();
    const styleObj = STYLE_PRESETS.find((s) => s.id === style);

    // If OpenRouter API key available, attempt AI prompt expansion
    const openRouterKey =
      process.env.VITE_OPENROUTER_API_KEY ||
      process.env.OPENROUTER_API_KEY ||
      process.env.OPENAI_API_KEY;

    if (openRouterKey && !openRouterKey.includes("placeholder") && openRouterKey.length > 10) {
      try {
        const sysMsg = `You are a world-class prompt engineer for state-of-the-art AI image generators (Flux.1, Midjourney, DALL-E 3).
Transform the user's brief prompt into a visually rich, breathtaking image prompt.
Focus on: camera lens, lighting (e.g. volumetric, rim light), material textures, environmental atmosphere, and color palette.
Output ONLY a JSON object with this exact shape:
{
  "enhancedPrompt": "The enhanced detailed prompt",
  "negativePrompt": "Elements to exclude (blurry, low quality, artifacts)",
  "suggestedStyle": "photorealistic | cinematic | anime | digital-art | etc",
  "suggestedAspectRatio": "1:1 | 16:9 | 9:16 | 4:3 | 3:2"
}`;

        const userMsg = `Brief user prompt: "${trimmed}"\nTarget style: "${styleObj?.label || style || "Cinematic"}"\nEnhancement mode: "${mode}"`;

        const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${openRouterKey}`,
            "Content-Type": "application/json",
            "HTTP-Referer": "https://zyrochat.local",
            "X-Title": "ZyroChat Image Studio",
          },
          body: JSON.stringify({
            model: "google/gemini-2.0-flash-001",
            messages: [
              { role: "system", content: sysMsg },
              { role: "user", content: userMsg },
            ],
            temperature: 0.7,
            max_tokens: 300,
            response_format: { type: "json_object" },
          }),
        });

        if (res.ok) {
          const data = await res.json();
          const content = data?.choices?.[0]?.message?.content;
          if (content) {
            const parsed = JSON.parse(content);
            return {
              originalPrompt: trimmed,
              enhancedPrompt: parsed.enhancedPrompt || trimmed,
              negativePrompt: parsed.negativePrompt || styleObj?.negativeModifier || "blurry, distorted, low quality, artifacts",
              suggestedStyle: parsed.suggestedStyle || style || "cinematic",
              suggestedAspectRatio: parsed.suggestedAspectRatio || "16:9",
            };
          }
        }
      } catch (err) {
        console.warn("[Enhance Prompt API Fallback]:", err.message);
      }
    }

    // High-quality deterministic enhancement engine
    const styleModifier = styleObj ? styleObj.promptModifier : "masterpiece, 8k resolution, volumetric atmospheric lighting, intricate fine details";
    const negativeModifier = styleObj ? styleObj.negativeModifier : "blurry, low quality, distorted, extra limbs, artifacts, watermark";

    const enhanced = `${trimmed}, ${styleModifier}`;

    return {
      originalPrompt: trimmed,
      enhancedPrompt: enhanced,
      negativePrompt: negativeModifier,
      suggestedStyle: style || "photorealistic",
      suggestedAspectRatio: "16:9",
    };
  }

  /**
   * Generates one or multiple images with idempotency, disk storage, and DB persistence
   */
  async generateImage({
    prompt,
    negativePrompt,
    aspectRatio = "1:1",
    quality = "standard",
    style = "vivid",
    model,
    seed: requestedSeed,
    cfgScale,
    steps,
    width,
    height,
    outputCount = 1,
    format = "jpeg",
    userId = "usr-admin",
    conversationId,
    messageId,
    generationId,
    parentImageId,
    isVariation = false,
  }) {
    if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
      throw new Error("Prompt is required for image generation");
    }

    if (prompt.trim().length > 2000) {
      throw new Error("Prompt exceeds maximum length of 2000 characters");
    }

    const count = Math.min(4, Math.max(1, Number(outputCount) || 1));
    const genKey = generationId || `imggen-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    // Idempotency check: completed generation in DB
    const existingInDb = db.table("image_generations").findOne({ generationId: genKey });
    if (existingInDb && existingInDb.status === "completed") {
      return existingInDb;
    }

    // Idempotency check: in-flight generation
    if (this.activeJobs.has(genKey)) {
      return this.activeJobs.get(genKey);
    }

    const primaryImageId = `img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const now = Date.now();
    const provider = this.getActiveProvider();

    const baseSeed =
      requestedSeed !== undefined && requestedSeed !== null && !isNaN(Number(requestedSeed))
        ? Number(requestedSeed)
        : Math.floor(Math.random() * 1000000);

    // Initial DB record
    const initialRecord = {
      id: primaryImageId,
      userId,
      workspaceId: "ws-default",
      conversationId: conversationId || null,
      messageId: messageId || null,
      generationId: genKey,
      provider: provider.getName(),
      model: model || provider.defaultModel || "flux",
      prompt: prompt.trim(),
      negativePrompt: negativePrompt ? negativePrompt.trim() : null,
      revisedPrompt: null,
      aspectRatio,
      quality,
      style,
      seed: baseSeed,
      cfgScale: cfgScale || null,
      steps: steps || null,
      status: "generating",
      outputCount: count,
      format,
      imageUrl: null,
      localPath: null,
      mimeType: null,
      width: width || null,
      height: height || null,
      fileSize: null,
      parentImageId: parentImageId || null,
      isVariation: Boolean(isVariation),
      images: [], // For multi-image gallery
      error: null,
      createdAt: now,
      completedAt: null,
    };

    db.table("image_generations").insert(initialRecord);

    const controller = new AbortController();
    this.activeControllers.set(genKey, controller);
    this.activeControllers.set(primaryImageId, controller);

    const jobPromise = (async () => {
      try {
        const generatedImages = [];

        // Generate each requested output (1 to 4)
        for (let i = 0; i < count; i++) {
          if (controller.signal.aborted) {
            throw new Error("Image generation cancelled by user");
          }

          const currentSeed = i === 0 ? baseSeed : (baseSeed + i * 179 + 42) % 1000000;
          const currentImgId = i === 0 ? primaryImageId : `img-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`;

          const result = await provider.generate({
            prompt: prompt.trim(),
            negativePrompt,
            aspectRatio,
            quality,
            style,
            model,
            seed: currentSeed,
            width,
            height,
            signal: controller.signal,
          });

          // Convert format if requested
          let finalBuffer = result.buffer;
          let finalMime = result.mimeType;
          let ext = result.mimeType.includes("png") ? "png" : "jpg";

          if (sharp && format && (format === "png" || format === "webp" || format === "jpeg")) {
            try {
              if (format === "png") {
                finalBuffer = await sharp(result.buffer).png().toBuffer();
                finalMime = "image/png";
                ext = "png";
              } else if (format === "webp") {
                finalBuffer = await sharp(result.buffer).webp({ quality: 90 }).toBuffer();
                finalMime = "image/webp";
                ext = "webp";
              } else {
                finalBuffer = await sharp(result.buffer).jpeg({ quality: 92 }).toBuffer();
                finalMime = "image/jpeg";
                ext = "jpg";
              }
            } catch (convertErr) {
              console.warn("[Format Conversion Fallback]:", convertErr.message);
            }
          }

          const filename = `${currentImgId}.${ext}`;
          const filePath = path.join(this.storageDir, filename);
          await fs.promises.writeFile(filePath, finalBuffer);

          const localUrl = `/api/images/files/${filename}`;

          generatedImages.push({
            id: currentImgId,
            imageUrl: localUrl,
            localPath: filePath,
            mimeType: finalMime,
            width: result.width,
            height: result.height,
            fileSize: finalBuffer.length,
            seed: result.seed || currentSeed,
          });
        }

        const primary = generatedImages[0];
        const completedAt = Date.now();

        const updatedRecord = db.table("image_generations").update(primaryImageId, {
          status: "completed",
          imageUrl: primary.imageUrl,
          localPath: primary.localPath,
          mimeType: primary.mimeType,
          revisedPrompt: prompt.trim(),
          width: primary.width,
          height: primary.height,
          fileSize: primary.fileSize,
          seed: primary.seed,
          images: generatedImages,
          completedAt,
        });

        // Sync with messages table if messageId provided
        if (messageId) {
          const existingMsg = db.table("messages").findById(messageId);
          if (existingMsg) {
            db.table("messages").update(messageId, {
              status: "completed",
              imageGeneration: updatedRecord,
              updatedAt: completedAt,
            });
          }
        }

        return updatedRecord;
      } catch (err) {
        const isCancelled = controller.signal.aborted || err?.name === "AbortError";
        const finalStatus = isCancelled ? "cancelled" : "failed";
        const errMsg = isCancelled
          ? "Image generation cancelled by user"
          : err?.message || "Image generation failed";

        const updatedRecord = db.table("image_generations").update(primaryImageId, {
          status: finalStatus,
          error: errMsg,
          completedAt: Date.now(),
        });

        if (messageId) {
          const existingMsg = db.table("messages").findById(messageId);
          if (existingMsg) {
            db.table("messages").update(messageId, {
              status: finalStatus,
              error: errMsg,
              updatedAt: Date.now(),
            });
          }
        }

        if (isCancelled) {
          return updatedRecord;
        }
        throw err;
      } finally {
        this.activeJobs.delete(genKey);
        this.activeControllers.delete(genKey);
        this.activeControllers.delete(primaryImageId);
      }
    })();

    this.activeJobs.set(genKey, jobPromise);
    return jobPromise;
  }

  /**
   * Generates a variation of an existing image
   */
  async generateVariation({ imageId, variationStrength = "subtle", promptModifier, userId = "usr-admin" }) {
    const parentRecord = this.getImageStatus(imageId);
    if (!parentRecord) {
      throw new Error("Parent image not found for variation");
    }

    let modifiedPrompt = parentRecord.prompt;
    if (promptModifier && promptModifier.trim()) {
      modifiedPrompt = `${modifiedPrompt}, ${promptModifier.trim()}`;
    }

    const seedMutation = variationStrength === "strong" ? Math.floor(Math.random() * 1000000) : (parentRecord.seed || 12345) + 333;

    return this.generateImage({
      prompt: modifiedPrompt,
      negativePrompt: parentRecord.negativePrompt,
      aspectRatio: parentRecord.aspectRatio,
      quality: parentRecord.quality,
      style: parentRecord.style,
      model: parentRecord.model,
      seed: seedMutation,
      outputCount: 1,
      userId,
      parentImageId: parentRecord.id,
      isVariation: true,
    });
  }

  /**
   * Lists generated images with search, filter, and pagination
   */
  getHistory({ search, model, aspectRatio, limit = 50, offset = 0, userId }) {
    let records = db.table("image_generations").find({}) || [];

    // Filter by completed status
    records = records.filter((r) => r.status === "completed" && r.imageUrl);

    if (userId) {
      records = records.filter((r) => String(r.userId || "") === String(userId));
    }

    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      records = records.filter((r) =>
        (r.prompt && r.prompt.toLowerCase().includes(q)) ||
        (r.revisedPrompt && r.revisedPrompt.toLowerCase().includes(q))
      );
    }

    if (model && model !== "all") {
      records = records.filter((r) => r.model === model);
    }

    if (aspectRatio && aspectRatio !== "all") {
      records = records.filter((r) => r.aspectRatio === aspectRatio);
    }

    // Sort newest first
    records.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    const total = records.length;
    const paginated = records.slice(Number(offset) || 0, (Number(offset) || 0) + (Number(limit) || 50));

    return {
      images: paginated,
      total,
      limit: Number(limit) || 50,
      offset: Number(offset) || 0,
    };
  }

  /**
   * Deletes an image record and file
   */
  async deleteImage(id) {
    const record = this.getImageStatus(id);
    if (!record) {
      throw new Error("Image record not found");
    }

    if (record.localPath && fs.existsSync(record.localPath)) {
      try {
        await fs.promises.unlink(record.localPath);
      } catch {
        // Ignore file deletion error
      }
    }

    db.table("image_generations").delete(record.id);
    return { success: true, id: record.id };
  }

  cancelJob(idOrGenKey) {
    let controller = this.activeControllers.get(idOrGenKey);
    const record = this.getImageStatus(idOrGenKey);
    if (!controller && record) {
      controller =
        this.activeControllers.get(record.id) ||
        this.activeControllers.get(record.generationId);
    }

    if (controller) {
      try {
        controller.abort();
      } catch {
        // Ignore already aborted
      }
      this.activeControllers.delete(idOrGenKey);
      if (record?.id) this.activeControllers.delete(record.id);
      if (record?.generationId) this.activeControllers.delete(record.generationId);
    }

    if (record && record.status !== "completed") {
      const updated = db.table("image_generations").update(record.id, {
        status: "cancelled",
        error: "Image generation cancelled by user",
        completedAt: Date.now(),
      });

      if (record.messageId) {
        db.table("messages").update(record.messageId, {
          status: "cancelled",
          error: false,
          updatedAt: Date.now(),
        });
      }
      return { success: true, message: "Image generation cancelled", record: updated };
    }

    return { success: true, message: "Job cancelled or already finalized", record };
  }

  getImageStatus(id) {
    const record =
      db.table("image_generations").findById(id) ||
      db.table("image_generations").findOne({ generationId: id });
    return record || null;
  }

  getSafeFilePath(filename) {
    const safeName = path.basename(filename);
    const resolvedPath = path.join(this.storageDir, safeName);
    if (!resolvedPath.startsWith(this.storageDir)) {
      throw new Error("Invalid file path");
    }
    if (!fs.existsSync(resolvedPath)) {
      return null;
    }
    return resolvedPath;
  }
}

// Export singleton instance
const imageGenerationService = new ImageGenerationService();
module.exports = imageGenerationService;
