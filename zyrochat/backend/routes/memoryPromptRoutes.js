/**
 * User Memories & Custom Prompts API Routes (MySQL user_memories & user_prompts)
 */

const express = require("express");
const router = express.Router();
const appDataStore = require("../services/appDataStore");

router.get("/memories", async (req, res, next) => {
  try {
    if (!req.user?.id) return res.status(401).json({ success: false, error: "Authentication required." });
    const memories = await appDataStore.listUserMemories(req.user.id);
    res.json({ success: true, memories });
  } catch (err) {
    next(err);
  }
});

router.post("/memories", async (req, res, next) => {
  try {
    if (!req.user?.id) return res.status(401).json({ success: false, error: "Authentication required." });
    const { id, content, category } = req.body || {};
    if (!content || typeof content !== "string" || !content.trim()) {
      return res.status(400).json({ success: false, error: "Memory content is required." });
    }
    const memory = await appDataStore.upsertMemory(req.user.id, {
      id,
      content: content.trim(),
      category: category || "preference",
    });
    res.status(201).json({ success: true, memory });
  } catch (err) {
    next(err);
  }
});

router.delete("/memories/:id", async (req, res, next) => {
  try {
    if (!req.user?.id) return res.status(401).json({ success: false, error: "Authentication required." });
    const del = await appDataStore.deleteMemory(req.params.id, req.user.id);
    if (!del.found) return res.status(404).json({ success: false, error: "Memory not found." });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

router.get("/prompts", async (req, res, next) => {
  try {
    if (!req.user?.id) return res.status(401).json({ success: false, error: "Authentication required." });
    const prompts = await appDataStore.listUserPrompts(req.user.id);
    res.json({ success: true, prompts });
  } catch (err) {
    next(err);
  }
});

router.post("/prompts", async (req, res, next) => {
  try {
    if (!req.user?.id) return res.status(401).json({ success: false, error: "Authentication required." });
    const { id, title, prompt, category, tags } = req.body || {};
    if (!title || !prompt) {
      return res.status(400).json({ success: false, error: "title and prompt are required." });
    }
    const saved = await appDataStore.upsertPrompt(req.user.id, { id, title, prompt, category, tags });
    res.status(201).json({ success: true, prompt: saved });
  } catch (err) {
    next(err);
  }
});

router.delete("/prompts/:id", async (req, res, next) => {
  try {
    if (!req.user?.id) return res.status(401).json({ success: false, error: "Authentication required." });
    const del = await appDataStore.deletePrompt(req.params.id, req.user.id);
    if (!del.found) return res.status(404).json({ success: false, error: "Prompt not found." });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
