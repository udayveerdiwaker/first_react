/**
 * Conversation Branching API Routes (MySQL-backed via appDataStore)
 */

const express = require("express");
const router = express.Router();
const db = require("../db");
const mysqlPool = require("../db/mysqlPool");
const appDataStore = require("../services/appDataStore");

/**
 * POST /api/conversations/:id/branch
 * Branches a conversation from a given message index or message ID
 */
router.post("/:id/branch", async (req, res, next) => {
  try {
    const { id } = req.params;
    const { messageIndex, messageId, newTitle, messages = [] } = req.body || {};
    const userId = req.user?.id || "usr-admin";

    let branchMessages = [];
    if (Array.isArray(messages) && messages.length > 0) {
      const sliceIndex = typeof messageIndex === "number" ? messageIndex + 1 : messages.length;
      branchMessages = messages.slice(0, sliceIndex);
    }

    if (mysqlPool.isMysqlReady() || mysqlPool.isStrictMysqlMode()) {
      const parentConv = await appDataStore.getConversationWithMessages(id, req.user?.role === "admin" ? null : userId);
      const parentTitle = parentConv && !parentConv.forbidden ? parentConv.title : "Parent Chat";
      const branchConv = await appDataStore.upsertConversation(userId, {
        workspaceId: parentConv?.workspaceId || "ws-default",
        title: newTitle || `Branch: ${parentTitle.slice(0, 30)}`,
        parentConversationId: id,
        branchedFromMessageId: messageId || `msg-idx-${messageIndex}`,
      });
      for (const msg of branchMessages) {
        await appDataStore.upsertMessage(userId, {
          conversationId: branchConv.id,
          role: msg.role || "user",
          text: msg.text || "",
          sources: msg.sources || [],
          attachments: msg.attachments || [],
        });
      }
      return res.json({
        success: true,
        branchConversation: branchConv,
        messages: branchMessages,
        parentTitle,
      });
    }

    const parentConv = db.table("conversations").findById(id);
    const parentTitle = parentConv ? parentConv.title : "Parent Chat";

    const branchConv = db.table("conversations").insert({
      workspaceId: parentConv?.workspaceId || "ws-default",
      userId,
      title: newTitle || `Branch: ${parentTitle.slice(0, 30)}`,
      parentConversationId: id,
      branchedFromMessageId: messageId || `msg-idx-${messageIndex}`,
      branchedAtIndex: messageIndex,
    });

    branchMessages.forEach((msg, idx) => {
      db.table("messages").insert({
        conversationId: branchConv.id,
        role: msg.role || "user",
        text: msg.text || "",
        sources: msg.sources || [],
        attachments: msg.attachments || [],
        index: idx,
      });
    });

    res.json({
      success: true,
      branchConversation: branchConv,
      messages: branchMessages,
      parentTitle,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/conversations/:id/branches
 * Returns all branches created from a conversation
 */
router.get("/:id/branches", async (req, res, next) => {
  try {
    const { id } = req.params;
    const branches = await appDataStore.listConversationBranches(
      id,
      req.user?.role === "admin" ? null : req.user?.id
    );
    res.json({ branches });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
