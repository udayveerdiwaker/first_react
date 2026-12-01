/**
 * Chat & Conversation API Routes for ZyroChat
 * 
 * Provides:
 * 1. Full CRUD for conversations and messages with DB persistence
 * 2. Active generation status and stream reconnection endpoints
 * 3. User authorization enforcement (User A cannot access User B's conversations)
 * 4. Idempotent retry and cancellation endpoints
 */

const express = require("express");
const router = express.Router();
const db = require("../db");
const mysqlPool = require("../db/mysqlPool");
const appDataStore = require("../services/appDataStore");
const generationManager = require("../services/generationManager");
const imageGenerationService = require("../services/imageGenerationService");
const activityService = require("../services/activityService");

/**
 * Authorization helper: Verifies conversation ownership
 */
function verifyConversationAccess(conversation, user) {
  if (!conversation) return false;
  if (!user) return false;
  if (user.role === "admin") return true;
  return conversation.userId === user.id;
}

/**
 * GET /api/chat/conversations
 * Retrieves all conversations for the authenticated user
 */
router.get("/conversations", async (req, res, next) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, error: "Authentication required" });
    }

    if (mysqlPool.isMysqlReady() || mysqlPool.isStrictMysqlMode()) {
      const convs = await appDataStore.listUserConversations(userId, {
        limit: req.query.limit,
        offset: req.query.offset,
        q: req.query.q,
        includeArchived: req.query.includeArchived === "true",
      });
      const enriched = convs.map((c) => {
        const msgs = c.messages || [];
        const lastMsg = msgs[msgs.length - 1];
        return {
          ...c,
          messageCount: msgs.length,
          lastMessageText: lastMsg?.text ? lastMsg.text.slice(0, 80) : "",
        };
      });
      return res.json({ success: true, conversations: enriched });
    }

    const conversations = db.table("conversations").find({ userId });

    const enriched = conversations.map((conv) => {
      const msgs = db.table("messages").find({ conversationId: conv.id });
      const lastMsg = msgs.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0];
      return {
        ...conv,
        messageCount: msgs.length,
        lastMessageText: lastMsg?.text ? lastMsg.text.slice(0, 80) : "",
        updatedAt: conv.updatedAt || conv.createdAt || Date.now(),
      };
    });

    enriched.sort((a, b) => b.updatedAt - a.updatedAt);
    res.json({ success: true, conversations: enriched });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/chat/conversations/:id
 * Retrieves a single conversation with all its messages and active generation state
 */
router.get("/conversations/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    if (mysqlPool.isMysqlReady() || mysqlPool.isStrictMysqlMode()) {
      const result = await appDataStore.getConversationWithMessages(id, req.user?.id);
      if (!result) {
        return res.status(404).json({ success: false, error: "Conversation not found" });
      }
      if (result.forbidden) {
        return res.status(403).json({ success: false, error: "Access denied" });
      }
      const { messages, ...conversation } = result;
      const activeGeneration = generationManager.getActiveForConversation(id);
      return res.json({ success: true, conversation, messages, activeGeneration });
    }

    const conversation = db.table("conversations").findById(id);

    if (!conversation) {
      return res.status(404).json({ success: false, error: "Conversation not found" });
    }

    if (!verifyConversationAccess(conversation, req.user)) {
      return res.status(403).json({ success: false, error: "Access denied" });
    }

    const messages = db
      .table("messages")
      .find({ conversationId: id })
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

    const activeGeneration = generationManager.getActiveForConversation(id);

    res.json({
      success: true,
      conversation,
      messages,
      activeGeneration,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/chat/conversations
 * Creates or updates a conversation
 */
router.post("/conversations", async (req, res, next) => {
  try {
    const { id, title, workspaceId, parentConversationId, branchedFromMessageId, isArchived } = req.body || {};
    const userId = req.user?.id || "usr-admin";

    if (mysqlPool.isMysqlReady() || mysqlPool.isStrictMysqlMode()) {
      const result = await appDataStore.upsertConversation(userId, {
        id,
        title,
        workspaceId,
        parentConversationId,
        branchedFromMessageId,
        isArchived,
      });
      if (result?.forbidden) {
        return res.status(403).json({ success: false, error: "Access denied" });
      }
      if (!id) {
        void activityService.recordActivity({
          userId,
          userLabel: req.user?.name || req.user?.email,
          eventType: "conversation_created",
          featureName: "chat",
          resourceType: "conversation",
          resourceId: result?.id,
          status: "success",
        });
      }
      return res.json({ success: true, conversation: result });
    }

    const now = Date.now();
    let conversation = id ? db.table("conversations").findById(id) : null;

    if (conversation) {
      if (!verifyConversationAccess(conversation, req.user)) {
        return res.status(403).json({ success: false, error: "Access denied" });
      }

      conversation = db.table("conversations").update(id, {
        title: title !== undefined ? title : conversation.title,
        updatedAt: now,
      });
    } else {
      conversation = db.table("conversations").insert({
        id: id || `conv-${now}-${Math.random().toString(36).slice(2, 7)}`,
        workspaceId: workspaceId || "ws-default",
        userId,
        title: title || "New Chat",
        parentConversationId: parentConversationId || null,
        branchedFromMessageId: branchedFromMessageId || null,
        createdAt: now,
        updatedAt: now,
      });
    }

    res.json({ success: true, conversation });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/chat/conversations/:id
 * Renames or archives/unarchives a conversation owned by the user
 */
router.put("/conversations/:id", async (req, res, next) => {
  try {
    const { title, isArchived } = req.body || {};
    const userId = req.user?.id;
    const updated = await appDataStore.renameOrArchiveConversation(req.params.id, userId, {
      title,
      isArchived,
    });
    if (!updated) {
      return res.status(404).json({ success: false, error: "Conversation not found" });
    }
    if (updated.forbidden) {
      return res.status(403).json({ success: false, error: "Access denied" });
    }
    res.json({ success: true, conversation: updated });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/chat/conversations
 * Clears all conversations and messages for the user
 */
router.delete("/conversations", async (req, res, next) => {
  try {
    if (mysqlPool.isMysqlReady() || mysqlPool.isStrictMysqlMode()) {
      await appDataStore.clearUserConversations(req.user?.id);
      return res.json({ success: true, message: "All conversations and messages deleted successfully" });
    }
    const userId = req.user?.id;
    const conversations = userId
      ? db.table("conversations").find({ userId })
      : db.table("conversations").find({});

    conversations.forEach((conv) => {
      const activeGen = generationManager.getActiveForConversation(conv.id);
      if (activeGen) {
        generationManager.cancelGeneration(activeGen.id);
      }
      const msgs = db.table("messages").find({ conversationId: conv.id });
      msgs.forEach((m) => db.table("messages").delete(m.id));
      const gens = db.table("generations").find({ conversationId: conv.id });
      gens.forEach((g) => db.table("generations").delete(g.id));
      db.table("conversations").delete(conv.id);
    });

    res.json({ success: true, message: "All conversations and messages deleted successfully" });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/chat/conversations/:id
 * Deletes a conversation and its messages
 */
router.delete("/conversations/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    if (mysqlPool.isMysqlReady() || mysqlPool.isStrictMysqlMode()) {
      const activeGen = generationManager.getActiveForConversation(id);
      if (activeGen) generationManager.cancelGeneration(activeGen.id);
      const del = await appDataStore.deleteConversation(id, req.user?.id);
      if (!del.found) {
        return res.status(404).json({ success: false, error: "Conversation not found" });
      }
      if (del.forbidden) {
        return res.status(403).json({ success: false, error: "Access denied" });
      }
      return res.json({ success: true, message: "Conversation and messages deleted successfully" });
    }

    const conversation = db.table("conversations").findById(id);

    if (!conversation) {
      return res.status(404).json({ success: false, error: "Conversation not found" });
    }

    if (!verifyConversationAccess(conversation, req.user)) {
      return res.status(403).json({ success: false, error: "Access denied" });
    }

    const activeGen = generationManager.getActiveForConversation(id);
    if (activeGen) {
      generationManager.cancelGeneration(activeGen.id);
    }

    const msgs = db.table("messages").find({ conversationId: id });
    msgs.forEach((m) => db.table("messages").delete(m.id));
    const gens = db.table("generations").find({ conversationId: id });
    gens.forEach((g) => db.table("generations").delete(g.id));
    db.table("conversations").delete(id);

    res.json({ success: true, message: "Conversation and messages deleted successfully" });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/chat/messages/:id
 * Edits a message owned by the user
 */
router.put("/messages/:id", async (req, res, next) => {
  try {
    const { text, status } = req.body || {};
    const updated = await appDataStore.updateMessage(
      req.params.id,
      req.user?.id,
      { text, status }
    );
    if (!updated) {
      return res.status(404).json({ success: false, error: "Message not found" });
    }
    if (updated.forbidden) {
      return res.status(403).json({ success: false, error: "Access denied" });
    }
    res.json({ success: true, message: updated });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/chat/messages/:id
 * Deletes a message owned by the user
 */
router.delete("/messages/:id", async (req, res, next) => {
  try {
    const del = await appDataStore.deleteMessage(
      req.params.id,
      req.user?.id
    );
    if (!del.found) {
      return res.status(404).json({ success: false, error: "Message not found" });
    }
    if (del.forbidden) {
      return res.status(403).json({ success: false, error: "Access denied" });
    }
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/chat/messages
 * Immediately persists a user or assistant message
 */
router.post("/messages", async (req, res, next) => {
  try {
    const {
      id,
      conversationId,
      role,
      text,
      status,
      generationId,
      requestId,
      sources = [],
      attachments = [],
      hour,
      timezone,
      imageGeneration,
    } = req.body || {};

    if (!conversationId) {
      return res.status(400).json({ success: false, error: "conversationId is required" });
    }

    if (hour !== undefined && hour !== null && hour !== "") {
      if (typeof hour !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hour)) {
        return res.status(400).json({
          success: false,
          error: "Invalid hour format. Expected HH:mm in 24-hour range (00:00 - 23:59)",
        });
      }
    }

    const validTimezone =
      typeof timezone === "string" && timezone.trim()
        ? timezone.trim().slice(0, 64)
        : undefined;

    const userId = req.user?.id || "usr-admin";

    if (mysqlPool.isMysqlReady() || mysqlPool.isStrictMysqlMode()) {
      let existingConv = await appDataStore.getConversationWithMessages(
        conversationId,
        req.user?.role === "admin" ? null : userId
      );
      if (existingConv?.forbidden) {
        return res.status(403).json({ success: false, error: "Access denied" });
      }
      if (!existingConv) {
        existingConv = await appDataStore.upsertConversation(userId, {
          id: conversationId,
          workspaceId: "ws-default",
          title: (text && text.length > 0 ? text.slice(0, 30) : "New Chat") || "New Chat",
        });
      }
      const savedMessage = await appDataStore.upsertMessage(userId, {
        id,
        conversationId,
        role: role || "user",
        text: text || "",
        status: status || (role === "user" ? "completed" : "pending"),
        generationId: generationId || null,
        requestId: requestId || null,
        sources,
        attachments,
        timezone: validTimezone || null,
        imageGeneration: imageGeneration || null,
      });
      if (savedMessage?.forbidden) {
        return res.status(403).json({ success: false, error: "Access denied" });
      }
      void activityService.recordActivity({
        userId,
        userLabel: req.user?.name || req.user?.email,
        eventType: role === "bot" ? "ai_response_generated" : "message_sent",
        featureName: "chat",
        resourceType: "message",
        resourceId: savedMessage?.id,
        status: "success",
      });
      return res.json({ success: true, message: savedMessage });
    }

    // Legacy fallback when MySQL is unconfigured (non-strict test mode)
    let conversation = db.table("conversations").findById(conversationId);
    const now = Date.now();

    if (!conversation) {
      conversation = db.table("conversations").insert({
        id: conversationId,
        workspaceId: "ws-default",
        userId,
        title: (text && text.length > 0 ? text.slice(0, 30) : "New Chat") || "New Chat",
        createdAt: now,
        updatedAt: now,
      });
    } else if (!verifyConversationAccess(conversation, req.user)) {
      return res.status(403).json({ success: false, error: "Access denied" });
    }

    const messageId = id || `msg-${now}-${Math.random().toString(36).slice(2, 7)}`;
    const existing = db.table("messages").findById(messageId);

    let savedMessage;
    if (existing) {
      savedMessage = db.table("messages").update(messageId, {
        text: text !== undefined ? text : existing.text,
        status: status || existing.status,
        generationId: generationId || existing.generationId,
        requestId: requestId || existing.requestId,
        sources: sources || existing.sources,
        attachments: attachments || existing.attachments,
        ...(hour !== undefined ? { hour: hour || null } : {}),
        ...(validTimezone !== undefined ? { timezone: validTimezone } : {}),
        ...(imageGeneration !== undefined ? { imageGeneration } : {}),
        updatedAt: now,
      });
    } else {
      savedMessage = db.table("messages").insert({
        id: messageId,
        conversationId,
        role: role || "user",
        text: text || "",
        status: status || (role === "user" ? "completed" : "pending"),
        generationId: generationId || null,
        requestId: requestId || null,
        sources,
        attachments,
        hour: hour || null,
        timezone: validTimezone || null,
        imageGeneration: imageGeneration || null,
        createdAt: now,
        updatedAt: now,
      });
    }

    db.table("conversations").update(conversationId, { updatedAt: now });

    res.json({ success: true, message: savedMessage });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/chat/generations/active
 * Returns any active generation for the given conversation
 */
router.get("/generations/active", (req, res) => {
  const { conversationId } = req.query;
  if (!conversationId) {
    return res.status(400).json({ success: false, error: "conversationId query required" });
  }

  const activeGen = generationManager.getActiveForConversation(conversationId);
  res.json({ success: true, activeGeneration: activeGen });
});

/**
 * GET /api/chat/generations/:id/stream
 * Connects or reconnects to an SSE stream for an active generation
 */
router.get("/generations/:id/stream", (req, res) => {
  const { id } = req.params;
  const subscribed = generationManager.subscribe(id, res);

  if (!subscribed) {
    // If generation is not in memory, check if completed or interrupted in DB
    const dbGen = db.table("generations").findById(id);
    if (dbGen) {
      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");
      res.write(
        `data: ${JSON.stringify({
          type: "catchup",
          generationId: dbGen.id,
          status: dbGen.status,
          text: dbGen.partialText || "",
        })}\n\n`
      );
      res.write(
        `data: ${JSON.stringify({
          type: dbGen.status === "completed" ? "done" : "interrupted",
          generationId: dbGen.id,
          text: dbGen.partialText || "",
          status: dbGen.status,
        })}\n\n`
      );
      return res.end();
    }

    return res.status(404).json({ success: false, error: "Generation not found or expired" });
  }
});

/**
 * POST /api/chat/generations/:id/cancel
 * Cancels an in-flight generation
 */
router.post("/generations/:id/cancel", (req, res) => {
  const { id } = req.params;
  generationManager.cancelGeneration(id);
  imageGenerationService.cancelJob(id);
  res.json({ success: true, message: "Generation cancelled successfully" });
});

/**
 * POST /api/chat/generations/:id/retry
 * Idempotently marks or initiates retry of an interrupted generation
 */
router.post("/generations/:id/retry", (req, res) => {
  const { id } = req.params;
  const existing = generationManager.getGeneration(id);

  if (!existing) {
    return res.status(404).json({ success: false, error: "Generation not found" });
  }

  // If already streaming, return current active instance
  if (existing.status === "streaming") {
    return res.json({ success: true, status: "streaming", generation: existing });
  }

  res.json({
    success: true,
    message: "Ready for retry",
    generation: existing,
  });
});

module.exports = router;
