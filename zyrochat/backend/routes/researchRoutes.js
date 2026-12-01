/**
 * Deep Research REST API Routes
 */

const express = require("express");
const router = express.Router();
const db = require("../db");
const { executeDeepResearch } = require("../services/deepResearchService");
const activityService = require("../services/activityService");

/**
 * POST /api/research/start
 * Initiates an autonomous multi-step deep research job
 */
router.post("/start", async (req, res) => {
  const { topic } = req.body || {};

  if (!topic || typeof topic !== "string" || topic.trim().length < 3) {
    return res.status(400).json({ error: "A descriptive research topic is required." });
  }

  try {
    const session = await executeDeepResearch(topic.trim(), req.user?.id || "usr-admin");
    void activityService.recordActivity({
      userId: req.user?.id,
      userLabel: req.user?.name || req.user?.email,
      eventType: "research_used",
      featureName: "research",
      resourceType: "research_session",
      resourceId: session?.id,
      status: "success",
    });
    res.json({ success: true, session });
  } catch (error) {
    console.error("Deep research error:", error);
    res.status(500).json({ error: error.message || "Failed to execute deep research" });
  }
});

/**
 * GET /api/research/sessions
 * Returns all saved deep research sessions
 */
router.get("/sessions", (req, res) => {
  const userId = req.user?.id;
  const isAdmin = req.user?.role === "admin";
  const sessions = db.table("research_sessions").find((s) => {
    if (isAdmin || !userId) return true;
    return !s.userId || String(s.userId) === String(userId);
  });
  sessions.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  res.json({ sessions });
});

/**
 * GET /api/research/sessions/:id
 * Returns a specific research session with report and sources
 */
router.get("/sessions/:id", (req, res) => {
  const { id } = req.params;
  const session = db.table("research_sessions").findById(id);
  if (!session) {
    return res.status(404).json({ error: "Research session not found" });
  }
  if (
    req.user?.role !== "admin" &&
    req.user?.id &&
    session.userId &&
    String(session.userId) !== String(req.user.id)
  ) {
    return res.status(403).json({ error: "Access denied" });
  }
  res.json({ session });
});

/**
 * DELETE /api/research/sessions/:id
 * Deletes a research session
 */
router.delete("/sessions/:id", (req, res) => {
  const { id } = req.params;
  const deleted = db.table("research_sessions").delete(id);
  if (!deleted) {
    return res.status(404).json({ error: "Session not found" });
  }
  res.json({ success: true });
});

module.exports = router;
