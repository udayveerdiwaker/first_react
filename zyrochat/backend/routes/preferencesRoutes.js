/**
 * User Preferences API Routes (MySQL user_preferences table)
 * Requires authenticated user session; never trusts userId from request body.
 */

const express = require("express");
const router = express.Router();
const appDataStore = require("../services/appDataStore");

router.get("/", async (req, res, next) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, error: "Authentication required." });
    }
    const preferences = await appDataStore.getUserPreferences(userId);
    res.json({ success: true, preferences: preferences || {} });
  } catch (err) {
    next(err);
  }
});

router.put("/", async (req, res, next) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, error: "Authentication required." });
    }
    const saved = await appDataStore.saveUserPreferences(userId, req.body || {});
    res.json({ success: true, preferences: saved });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
