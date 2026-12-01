/**
 * Image Generation Routes for ZyroChat AI Image Studio
 */

const express = require("express");
const path = require("path");
const fs = require("fs");
const router = express.Router();
const imageGenerationService = require("../services/imageGenerationService");
const activityService = require("../services/activityService");
const guestSessionStore = require("../services/guestSessionStore");
const { parsePaginationParams, buildPaginationMeta } = require("../utils/pagination");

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

/**
 * GET /api/images/config
 * Returns image provider metadata, supported models, aspect ratios, features, and style presets
 */
router.get("/config", (_req, res) => {
  try {
    const config = imageGenerationService.getConfig();
    res.json({ success: true, config, ...config });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/images/enhance-prompt
 * Expands prompt with cinematic lighting, composition, and style-appropriate negative prompt
 */
router.post("/enhance-prompt", async (req, res) => {
  try {
    const { prompt, style, mode } = req.body || {};
    if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
      return res.status(400).json({ success: false, error: "Prompt is required" });
    }

    const result = await imageGenerationService.enhancePrompt({ prompt, style, mode });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/images/generate
 * Triggers image generation supporting standard and classic parameters
 */
router.post("/generate", async (req, res) => {
  const {
    prompt,
    negativePrompt,
    aspectRatio = "1:1",
    quality = "standard",
    style = "vivid",
    model,
    seed,
    cfgScale,
    steps,
    width,
    height,
    outputCount = 1,
    format = "jpeg",
    conversationId,
    messageId,
    generationId,
    parentImageId,
    isVariation,
  } = req.body || {};

  if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
    return res.status(400).json({
      success: false,
      error: "Prompt is required and must be a non-empty string",
    });
  }

  if (prompt.trim().length > 2000) {
    return res.status(400).json({
      success: false,
      error: "Prompt must not exceed 2000 characters",
    });
  }

  const validAspectRatios = ["1:1", "16:9", "9:16", "4:3", "3:2"];
  if (aspectRatio && !validAspectRatios.includes(aspectRatio)) {
    return res.status(400).json({
      success: false,
      error: `Invalid aspectRatio. Supported options: ${validAspectRatios.join(", ")}`,
    });
  }

  try {
    if (req.isGuest) {
      const quota = guestSessionStore.checkGuestQuota(req.guestSession, "image");
      if (!quota.allowed) {
        return res.status(403).json({
          success: false,
          code: quota.code,
          limitType: quota.limitType,
          error: quota.message,
          guestUsage: quota.guestUsage,
        });
      }
    }

    const userId = req.isGuest ? req.guestSession.id : (req.user?.id || "usr-admin");
    const effectiveOutputCount = req.isGuest ? 1 : outputCount;
    const result = await imageGenerationService.generateImage({
      prompt: prompt.trim(),
      negativePrompt,
      aspectRatio,
      quality,
      style,
      model,
      seed,
      cfgScale,
      steps,
      width,
      height,
      outputCount: effectiveOutputCount,
      format,
      userId,
      conversationId,
      messageId,
      generationId,
      parentImageId,
      isVariation,
    });

    let guestUsage = undefined;
    if (req.isGuest && result && result.status !== "failed" && result.imageUrl) {
      guestUsage = await guestSessionStore.recordGuestSuccess(req.guestSession.id, "image");
    }

    void activityService.recordActivity({
      userId,
      userLabel: req.isGuest ? "Guest Visitor" : (req.user?.name || req.user?.email),
      eventType: "image_generation_requested",
      featureName: "image_generation",
      resourceType: "image",
      resourceId: result?.id,
      status: result?.status === "failed" ? "failed" : "success",
      metadata: { model: result?.model, provider: result?.provider, isGuest: Boolean(req.isGuest) },
    });
    res.json({ success: true, imageGeneration: result, guestUsage, ...result });
  } catch (err) {
    console.error("[Image Generation Error]:", err);
    res.status(500).json({
      success: false,
      error: err?.message || "Failed to generate image",
    });
  }
});

/**
 * GET /api/images/history
 * Retrieves gallery history with search and filter capabilities
 */
router.get("/history", (req, res) => {
  try {
    const { search, model, aspectRatio } = req.query;
    const { page, limit, offset } = parsePaginationParams(req.query, { defaultLimit: 10 });
    const userId = req.isGuest ? req.guestSession?.id : req.user?.id;
    const history = imageGenerationService.getHistory({
      search,
      model,
      aspectRatio,
      limit,
      offset,
      userId,
    });
    const totalRecords = Number(history.total ?? history.images?.length ?? 0);
    res.json({
      success: true,
      ...history,
      data: history.images || [],
      pagination: buildPaginationMeta(page, limit, totalRecords),
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/images/variations
 * Creates a variation of an existing generated image
 */
router.post("/variations", async (req, res) => {
  try {
    const { imageId, variationStrength, promptModifier } = req.body || {};
    if (!imageId) {
      return res.status(400).json({ success: false, error: "imageId is required" });
    }

    if (req.isGuest) {
      const quota = guestSessionStore.checkGuestQuota(req.guestSession, "image");
      if (!quota.allowed) {
        return res.status(403).json({
          success: false,
          code: quota.code,
          limitType: quota.limitType,
          error: quota.message,
          guestUsage: quota.guestUsage,
        });
      }
      const sourceRecord = imageGenerationService.getImageStatus(imageId);
      if (sourceRecord && !verifyImageAccess(sourceRecord, req)) {
        return res.status(403).json({ success: false, error: "Access denied" });
      }
    }

    const userId = req.isGuest ? req.guestSession.id : (req.user?.id || "usr-admin");
    const result = await imageGenerationService.generateVariation({
      imageId,
      variationStrength,
      promptModifier,
      userId,
    });

    let guestUsage = undefined;
    if (req.isGuest && result && result.status !== "failed" && result.imageUrl) {
      guestUsage = await guestSessionStore.recordGuestSuccess(req.guestSession.id, "image");
    }

    void activityService.recordActivity({
      userId,
      userLabel: req.isGuest ? "Guest Visitor" : (req.user?.name || req.user?.email),
      eventType: "image_generation_requested",
      featureName: "image_generation",
      resourceType: "image",
      resourceId: result?.id,
      status: result?.status === "failed" ? "failed" : "success",
      metadata: { model: result?.model, provider: result?.provider, isGuest: Boolean(req.isGuest) },
    });
    res.json({ success: true, imageGeneration: result, guestUsage, ...result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

function verifyImageAccess(record, reqOrUser) {
  const isReq = Boolean(reqOrUser && (reqOrUser.user !== undefined || reqOrUser.isGuest !== undefined));
  if (isReq && reqOrUser.isGuest) {
    if (!record || !reqOrUser.guestSession?.id) return false;
    return String(record.userId) === String(reqOrUser.guestSession.id);
  }
  const user = isReq ? reqOrUser.user : reqOrUser;
  if (!record || !user) return false;
  if (user.role === "admin" || user.role === "super_admin") return true;
  if (!record.userId) return true;
  return String(record.userId) === String(user.id);
}

/**
 * DELETE /api/images/:id
 * Deletes an image record and file
 */
router.delete("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const record = imageGenerationService.getImageStatus(id);
    if (!record) {
      return res.status(404).json({ success: false, error: "Image record not found" });
    }
    if (!verifyImageAccess(record, req)) {
      return res.status(403).json({ success: false, error: "Access denied" });
    }
    const result = await imageGenerationService.deleteImage(id);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(404).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/images/status/:id
 * Retrieves generation status for polling & page refresh recovery
 */
router.get("/status/:id", (req, res) => {
  const { id } = req.params;
  const status = imageGenerationService.getImageStatus(id);

  if (!status) {
    return res.status(404).json({ success: false, error: "Image generation record not found" });
  }
  if (!verifyImageAccess(status, req)) {
    return res.status(403).json({ success: false, error: "Access denied" });
  }

  res.json({ success: true, imageGeneration: status, generation: status, ...status });
});

/**
 * POST /api/images/cancel/:id
 * Cancels in-flight image generation by ID or generationId param
 */
router.post("/cancel/:id", (req, res) => {
  const { id } = req.params;
  const record = imageGenerationService.getImageStatus(id);
  if (record && !verifyImageAccess(record, req)) {
    return res.status(403).json({ success: false, error: "Access denied" });
  }
  const result = imageGenerationService.cancelJob(id);
  res.json(result);
});

/**
 * POST /api/images/cancel
 * Cancels in-flight image generation via JSON body { id }
 */
router.post("/cancel", (req, res) => {
  const { id, generationId } = req.body || {};
  const targetId = id || generationId;
  if (!targetId) {
    return res.status(400).json({ success: false, error: "id or generationId is required" });
  }
  const record = imageGenerationService.getImageStatus(targetId);
  if (record && !verifyImageAccess(record, req)) {
    return res.status(403).json({ success: false, error: "Access denied" });
  }
  const result = imageGenerationService.cancelJob(targetId);
  res.json(result);
});

/**
 * GET /api/images/download/:id
 * Serves the image as a file download attachment, optionally converting format (png, jpeg, webp)
 */
router.get("/download/:id", async (req, res) => {
  const { id } = req.params;
  const { format } = req.query;
  const record = imageGenerationService.getImageStatus(id);

  if (!record || !record.localPath) {
    return res.status(404).json({ success: false, error: "Image record not found" });
  }
  if (!verifyImageAccess(record, req)) {
    return res.status(403).json({ success: false, error: "Access denied" });
  }

  if (!fs.existsSync(record.localPath)) {
    return res.status(404).json({ success: false, error: "Image file not found on disk" });
  }

  try {
    const promptSlug = (record.prompt || "image")
      .slice(0, 30)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

    const targetFormat = (format || "").toLowerCase().trim();
    if (sharp && targetFormat && (targetFormat === "png" || targetFormat === "webp" || targetFormat === "jpeg" || targetFormat === "jpg")) {
      const fileBuffer = await fs.promises.readFile(record.localPath);
      let convertedBuffer = fileBuffer;
      let contentType = record.mimeType || "image/jpeg";
      let ext = "jpg";

      if (targetFormat === "png") {
        convertedBuffer = await sharp(fileBuffer).png().toBuffer();
        contentType = "image/png";
        ext = "png";
      } else if (targetFormat === "webp") {
        convertedBuffer = await sharp(fileBuffer).webp({ quality: 95 }).toBuffer();
        contentType = "image/webp";
        ext = "webp";
      } else {
        convertedBuffer = await sharp(fileBuffer).jpeg({ quality: 95 }).toBuffer();
        contentType = "image/jpeg";
        ext = "jpg";
      }

      const downloadFilename = `zyrochat-${promptSlug}-${Date.now()}.${ext}`;
      res.setHeader("Content-Disposition", `attachment; filename="${downloadFilename}"`);
      res.setHeader("Content-Type", contentType);
      return res.send(convertedBuffer);
    }

    const ext = path.extname(record.localPath) || ".jpg";
    const downloadFilename = `zyrochat-${promptSlug}-${Date.now()}${ext}`;

    res.download(record.localPath, downloadFilename, (err) => {
      if (err && !res.headersSent) {
        res.status(500).json({ success: false, error: "Download failed" });
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/images/files/:filename
 * Serves generated image files from local disk
 */
router.get("/files/:filename", (req, res) => {
  const { filename } = req.params;

  try {
    const resolvedPath = imageGenerationService.getSafeFilePath(filename);
    if (!resolvedPath) {
      return res.status(404).json({ success: false, error: "Image not found" });
    }

    const ext = path.extname(filename).toLowerCase();
    const mimeTypes = {
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".png": "image/png",
      ".webp": "image/webp",
      ".gif": "image/gif",
    };

    res.setHeader("Content-Type", mimeTypes[ext] || "image/jpeg");
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");

    const stream = fs.createReadStream(resolvedPath);
    stream.on("error", () => {
      if (!res.headersSent) {
        res.status(500).json({ success: false, error: "Failed to read image" });
      }
    });
    stream.pipe(res);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

module.exports = router;
