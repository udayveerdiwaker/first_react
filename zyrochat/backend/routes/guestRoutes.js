/**
 * Guest Free Trial Status & Optional Conversation Transfer Routes
 */

const express = require("express");
const crypto = require("crypto");
const router = express.Router();
const { requireAuth, csrfProtect } = require("../middleware/auth");
const guestSessionStore = require("../services/guestSessionStore");
const appDataStore = require("../services/appDataStore");
const mysqlPool = require("../db/mysqlPool");

/**
 * GET /api/guest/status
 * Returns authoritative backend guest usage & trial limits (or authenticated: true)
 */
router.get("/status", async (req, res, next) => {
  try {
    if (req.user && req.authMethod !== "anonymous") {
      return res.json({
        success: true,
        isGuest: false,
        authenticated: true,
      });
    }

    const session = await guestSessionStore.findOrCreateGuestSession(req, res);
    const status = guestSessionStore.getGuestStatusPayload(session);
    return res.json({
      success: true,
      isGuest: true,
      authenticated: false,
      ...status,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/guest/transfer-chats
 * Explicitly transfers guest localStorage conversations into the newly authenticated user's account
 * without overwriting any existing user conversations.
 */
router.post("/transfer-chats", requireAuth, csrfProtect, async (req, res, next) => {
  try {
    const userId = req.user?.id;
    const { conversations } = req.body || {};
    if (!Array.isArray(conversations) || conversations.length === 0) {
      return res.json({ success: true, transferredCount: 0 });
    }

    if (!mysqlPool.isMysqlReady() && !mysqlPool.isStrictMysqlMode()) {
      return res.json({ success: true, transferredCount: 0 });
    }

    let transferredCount = 0;
    const slice = conversations.slice(0, 20);
    for (const conv of slice) {
      const msgs = Array.isArray(conv?.messages) ? conv.messages : [];
      if (msgs.length === 0) continue;

      const newConvId = `conv-${crypto.randomUUID()}`;
      const title = String(conv?.title || "Guest Chat").slice(0, 120);
      await appDataStore.saveConversation(userId, {
        id: newConvId,
        title,
        updatedAt: typeof conv?.updatedAt === "number" ? conv.updatedAt : Date.now(),
      });

      for (const msg of msgs.slice(0, 100)) {
        if (!msg || (!msg.text && !msg.imageGeneration)) continue;
        // Do not transfer guest-generated images unless ownership can be verified;
        // transfer conversation text safely.
        if (!msg.text) continue;
        await appDataStore.saveMessage(userId, {
          id: `msg-${crypto.randomUUID()}`,
          conversationId: newConvId,
          role: msg.role === "user" ? "user" : "bot",
          text: String(msg.text),
          status: "completed",
          createdAt: typeof msg.createdAt === "number" ? msg.createdAt : Date.now(),
        });
      }
      transferredCount += 1;
    }

    await guestSessionStore.markGuestConverted(req, userId).catch(() => {});
    return res.json({ success: true, transferredCount });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
