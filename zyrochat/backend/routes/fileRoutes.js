/**
 * Secure Private File Upload & Ownership Routes (MySQL uploaded_files + permanent disk storage)
 */

const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const router = express.Router();
const appDataStore = require("../services/appDataStore");
const activityService = require("../services/activityService");

const UPLOAD_ROOT = path.join(__dirname, "..", "uploads");
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

function sanitizeFilename(name = "file.bin") {
  return String(name).replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "file.bin";
}

router.get("/", async (req, res, next) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, error: "Authentication required." });
    }
    const files = await appDataStore.listUserFiles(userId);
    res.json({ success: true, files });
  } catch (err) {
    next(err);
  }
});

router.post("/upload", async (req, res, next) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, error: "Authentication required." });
    }
    const { filename, mimeType, contentBase64, contentText, conversationId } = req.body || {};
    if (!filename || typeof filename !== "string") {
      return res.status(400).json({ success: false, error: "filename is required." });
    }

    let buffer;
    if (typeof contentBase64 === "string" && contentBase64.length > 0) {
      const cleaned = contentBase64.replace(/^data:[^;]+;base64,/, "");
      buffer = Buffer.from(cleaned, "base64");
    } else if (typeof contentText === "string") {
      buffer = Buffer.from(contentText, "utf8");
    } else {
      return res.status(400).json({ success: false, error: "contentBase64 or contentText is required." });
    }

    if (buffer.length > MAX_UPLOAD_BYTES) {
      return res.status(413).json({ success: false, error: "File exceeds 10 MB limit." });
    }

    const userDir = path.join(UPLOAD_ROOT, String(userId).replace(/[^a-zA-Z0-9_-]/g, "_"));
    await fs.promises.mkdir(userDir, { recursive: true });
    const fileId = `file-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
    const storedName = `${fileId}-${sanitizeFilename(filename)}`;
    const storagePath = path.join(userDir, storedName);
    await fs.promises.writeFile(storagePath, buffer);

    const record = await appDataStore.createUploadedFile({
      id: fileId,
      userId,
      conversationId: conversationId || null,
      originalFilename: sanitizeFilename(filename),
      mimeType: mimeType || "application/octet-stream",
      fileSize: buffer.length,
      storagePath,
    });

    void activityService.recordActivity({
      userId,
      userLabel: req.user?.name || req.user?.email,
      eventType: "file_uploaded",
      featureName: "files",
      resourceType: "file",
      resourceId: record.id,
      status: "success",
      metadata: { mimeType: record.mimeType, fileSize: record.fileSize },
    });

    res.status(201).json({ success: true, file: record });
  } catch (err) {
    next(err);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const userId = req.user?.id;
    const record = await appDataStore.getUploadedFileById(req.params.id, userId);
    if (!record) {
      return res.status(404).json({ success: false, error: "File not found." });
    }
    if (record.forbidden) {
      return res.status(403).json({ success: false, error: "Access denied." });
    }
    if (!fs.existsSync(record.storagePath)) {
      return res.status(404).json({ success: false, error: "File content missing from storage." });
    }
    res.setHeader("Content-Type", record.mimeType || "application/octet-stream");
    res.setHeader("Content-Disposition", `inline; filename="${record.originalFilename}"`);
    return res.sendFile(path.resolve(record.storagePath));
  } catch (err) {
    next(err);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const userId = req.user?.id;
    const result = await appDataStore.deleteUploadedFile(req.params.id, userId);
    if (result.forbidden) {
      return res.status(403).json({ success: false, error: "Access denied." });
    }
    if (!result.found) {
      return res.status(404).json({ success: false, error: "File not found." });
    }
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
