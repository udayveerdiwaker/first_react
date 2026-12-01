import { getBackendUrl } from "../utils/backendUrl";
import { authFetch } from "../utils/csrf";
import { GuestLimitError, emitGuestLimitReached } from "../context/GuestTrialContext";
/**
 * Normalizes chat data to ensure consistency.
 *
 * This function:
 * 1. Takes an array of chats (which might be empty or have incomplete data)
 * 2. Ensures each chat has a title (uses "New Chat" as fallback)
 * 3. Ensures each chat has an updatedAt timestamp (uses current time if missing)
 * 4. Returns a normalized array safe for storage and display
 *
 * This prevents bugs where undefined values cause issues elsewhere in the code.
 *
 * @param chats - Array of chat objects (may be undefined or empty)
 * @returns Normalized array where all chats have title and updatedAt
 */
function normalizeChats(chats: any[] = []) {
  return chats.map((chat) => ({
    ...chat,
    title: chat.title || "New Chat",
    updatedAt: typeof chat.updatedAt === "number" ? chat.updatedAt : Date.now(),
  }));
}

export type ChatStorageScope =
  | { type: "user"; userId: string }
  | { type: "guest"; guestId: string }
  | null;

let activeChatStorageScope: ChatStorageScope = null;

export function setActiveChatStorageScope(scope: ChatStorageScope): void {
  activeChatStorageScope = scope;
}

export function getActiveChatStorageScope(): ChatStorageScope {
  return activeChatStorageScope;
}

export function getScopedChatsKey(scope: ChatStorageScope = activeChatStorageScope): string | null {
  if (!scope) return null;
  if (scope.type === "user" && scope.userId) {
    return `zyrochat-chats-user-${scope.userId}`;
  }
  if (scope.type === "guest" && scope.guestId) {
    return `zyrochat-chats-guest-${scope.guestId}`;
  }
  return null;
}

export function clearLegacySharedChatsKey(): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    localStorage.removeItem("chats");
  } catch {}
}

/**
 * Targeted cleanup for authenticated user logout or session expiry.
 * Never calls localStorage.clear() so theme, cookie consent, and Admin Panel state remain intact.
 */
export function clearUserScopedStorage(userId?: string | null): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    localStorage.removeItem("chats");
    if (userId) {
      localStorage.removeItem(`zyrochat-chats-user-${userId}`);
    }
    localStorage.removeItem("zyrochat-projects");
    localStorage.removeItem("zyrochat-active-project");
    localStorage.removeItem("zyrochat-memories");
    localStorage.removeItem("zyrochat-custom-prompts");
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && (k.startsWith("zyrochat-draft-") || (!userId && k.startsWith("zyrochat-chats-user-")))) {
        localStorage.removeItem(k);
      }
    }
  } catch {}
}

export function clearGuestScopedStorage(guestId?: string | null): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    localStorage.removeItem("chats");
    if (guestId) {
      localStorage.removeItem(`zyrochat-chats-guest-${guestId}`);
    }
  } catch {}
}

/**
 * Retrieves all saved chats from scoped browser localStorage safely.
 * Never reads from an unscoped shared "chats" key.
 */
export function getChats(scope: ChatStorageScope = activeChatStorageScope) {
  try {
    const key = getScopedChatsKey(scope);
    if (!key) return [];
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const chats = JSON.parse(raw);
    return Array.isArray(chats) ? normalizeChats(chats) : [];
  } catch (err) {
    console.warn("Failed to read chats from localStorage (corrupt data?):", err);
    return [];
  }
}

/**
 * Strips massive data URLs or payload bloat from attachments to prevent QuotaExceededError.
 */
function sanitizeChatsForStorage(chats: any[]): any[] {
  return chats.map((chat) => ({
    ...chat,
    messages: (chat.messages || []).map((msg: any) => ({
      ...msg,
      attachments: (msg.attachments || []).map((att: any) => ({
        name: att.name,
        size: att.size,
        type: att.type,
        lineCount: att.lineCount,
        // Retain text content up to 10k chars, drop massive base64 strings
        content: att.content ? att.content.slice(0, 10000) : undefined,
        url: att.url && att.url.length < 50000 ? att.url : undefined,
      })),
    })),
  }));
}

/**
 * Saves all chats to browser localStorage with quota management.
 * Automatically recovers from QuotaExceededError by trimming bloated binary data.
 *
 * @param chats - Array of chat objects to save
 */
export function saveChats(chats: any, scope: ChatStorageScope = activeChatStorageScope) {
  const key = getScopedChatsKey(scope);
  if (!key) return;
  const normalized = normalizeChats(chats);

  try {
    localStorage.setItem(key, JSON.stringify(normalized));
  } catch (err: any) {
    // Quota exceeded: retry with sanitized attachments
    if (
      err?.name === "QuotaExceededError" ||
      err?.code === 22 ||
      err?.code === 1014
    ) {
      console.warn("LocalStorage quota exceeded. Sanitizing attachment data to preserve chats...");
      try {
        const sanitized = sanitizeChatsForStorage(normalized);
        localStorage.setItem(key, JSON.stringify(sanitized));
      } catch (retryErr) {
        // Extreme fallback: retain only the latest 50 conversations
        console.error("Critical storage limit reached. Retaining recent 50 chats.", retryErr);
        try {
          const recentChats = sanitizeChatsForStorage(normalized.slice(0, 50));
          localStorage.setItem(key, JSON.stringify(recentChats));
        } catch (finalErr) {
          console.error("Unable to persist to localStorage:", finalErr);
        }
      }
    } else {
      console.error("Failed to save chats to localStorage:", err);
    }
  }
}

const BACKEND_BASE = getBackendUrl();

/**
 * Conversation-scoped draft management
 */
export function getConversationDraft(conversationId?: string | null): string {
  if (typeof window === "undefined" || !window.localStorage) return "";
  try {
    const key = conversationId ? `zyrochat-draft-${conversationId}` : "zyrochat-draft-new";
    return localStorage.getItem(key) || "";
  } catch {
    return "";
  }
}

export function saveConversationDraft(
  conversationId: string | null | undefined,
  text: string
): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    const key = conversationId ? `zyrochat-draft-${conversationId}` : "zyrochat-draft-new";
    if (text.trim()) {
      localStorage.setItem(key, text);
    } else {
      localStorage.removeItem(key);
    }
  } catch {}
}

export function clearConversationDraft(conversationId?: string | null): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    const key = conversationId ? `zyrochat-draft-${conversationId}` : "zyrochat-draft-new";
    localStorage.removeItem(key);
    // Also clean up legacy single key if present
    localStorage.removeItem("zyrochat-composer-draft");
  } catch {}
}

/**
 * Persists a message immediately to the backend DB
 */
export async function saveMessageToServer(msg: {
  id?: string;
  conversationId: string;
  role: string;
  text: string;
  status?: string;
  generationId?: string;
  requestId?: string;
  sources?: any[];
  attachments?: any[];
  hour?: string;
  timezone?: string;
  imageGeneration?: any;
}): Promise<any> {
  try {
    const res = await authFetch(`${BACKEND_BASE}/api/chat/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(msg),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.message || null;
  } catch (err) {
    console.warn("Failed to persist message to server DB (offline?):", err);
    return null;
  }
}

/**
 * Calls backend image generation API
 */
export async function generateImageApi(
  payload: {
    prompt: string;
    negativePrompt?: string;
    aspectRatio?: string;
    quality?: string;
    style?: string;
    model?: string;
    seed?: number;
    cfgScale?: number;
    steps?: number;
    width?: number;
    height?: number;
    outputCount?: number;
    format?: string;
    conversationId?: string;
    messageId?: string;
    generationId?: string;
    parentImageId?: string;
    isVariation?: boolean;
  },
  signal?: AbortSignal
): Promise<any> {
  const res = await authFetch(`${BACKEND_BASE}/api/images/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    if (
      res.status === 403 &&
      (err?.code === "GUEST_LIMIT_REACHED" || err?.code === "GUEST_TRIAL_EXPIRED")
    ) {
      emitGuestLimitReached(err);
      throw new GuestLimitError(
        err?.error ||
          "You've reached your free guest limit. Create a free ZyroChat account to continue using AI Chat and Image Generation.",
        err.code,
        err.limitType,
        err.guestUsage
      );
    }
    throw new Error(err?.error || "Image generation request failed");
  }
  return await res.json();
}

/**
 * Fetches image provider configuration and capabilities
 */
export async function fetchImageConfigApi(): Promise<any> {
  try {
    const res = await authFetch(`${BACKEND_BASE}/api/images/config`);
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    return data?.config || data || null;
  } catch {
    return null;
  }
}

/**
 * Calls backend prompt enhancer
 */
export async function enhancePromptApi(payload: {
  prompt: string;
  style?: string;
  mode?: string;
}): Promise<any> {
  const res = await authFetch(`${BACKEND_BASE}/api/images/enhance-prompt`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.error || "Failed to enhance prompt");
  }
  return await res.json();
}

/**
 * Fetches gallery history of generated images
 */
export async function fetchImageHistoryApi(params?: {
  search?: string;
  model?: string;
  aspectRatio?: string;
  page?: number;
  limit?: number;
  offset?: number;
}): Promise<any> {
  const query = new URLSearchParams();
  if (params?.search) query.append("search", params.search);
  if (params?.model) query.append("model", params.model);
  if (params?.aspectRatio) query.append("aspectRatio", params.aspectRatio);
  if (params?.page) query.append("page", String(params.page));
  if (params?.limit) query.append("limit", String(params.limit));
  if (params?.offset) query.append("offset", String(params.offset));

  const res = await authFetch(`${BACKEND_BASE}/api/images/history?${query.toString()}`);
  if (!res.ok) {
    throw new Error("Failed to load image history");
  }
  return await res.json();
}

/**
 * Creates a variation of an existing image
 */
export async function createVariationApi(payload: {
  imageId: string;
  variationStrength?: "subtle" | "strong";
  promptModifier?: string;
}): Promise<any> {
  const res = await authFetch(`${BACKEND_BASE}/api/images/variations`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    if (
      res.status === 403 &&
      (err?.code === "GUEST_LIMIT_REACHED" || err?.code === "GUEST_TRIAL_EXPIRED")
    ) {
      emitGuestLimitReached(err);
      throw new GuestLimitError(
        err?.error ||
          "You've reached your free guest limit. Create a free ZyroChat account to continue using AI Chat and Image Generation.",
        err.code,
        err.limitType,
        err.guestUsage
      );
    }
    throw new Error(err?.error || "Failed to create variation");
  }
  return await res.json();
}

/**
 * Deletes an image record
 */
export async function deleteImageApi(id: string): Promise<any> {
  const res = await authFetch(`${BACKEND_BASE}/api/images/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    throw new Error("Failed to delete image");
  }
  return await res.json();
}

/**
 * Cancels an active image generation
 */
export async function cancelImageApi(id: string): Promise<any> {
  try {
    const res = await authFetch(`${BACKEND_BASE}/api/images/cancel/${encodeURIComponent(id)}`, {
      method: "POST",
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * Polls status of an active or pending image generation
 */
export async function fetchImageStatusApi(id: string): Promise<any> {
  try {
    const res = await authFetch(`${BACKEND_BASE}/api/images/status/${encodeURIComponent(id)}`);
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    return data?.imageGeneration || null;
  } catch {
    return null;
  }
}

/**
 * Persists or updates a conversation to the backend DB
 */
export async function syncConversationToServer(conv: {
  id?: string;
  title?: string;
  workspaceId?: string;
  parentConversationId?: string;
  branchedFromMessageId?: string;
}): Promise<any> {
  try {
    const res = await authFetch(`${BACKEND_BASE}/api/chat/conversations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(conv),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.conversation || null;
  } catch (err) {
    console.warn("Failed to sync conversation to server DB:", err);
    return null;
  }
}

/**
 * Checks if a conversation has an active generation on the server
 */
export async function fetchActiveGeneration(conversationId: string): Promise<any> {
  try {
    const res = await authFetch(
      `${BACKEND_BASE}/api/chat/generations/active?conversationId=${encodeURIComponent(conversationId)}`
    );
    if (!res.ok) return null;
    const data = await res.json();
    return data?.activeGeneration || null;
  } catch {
    return null;
  }
}

/**
 * Fetches single conversation and its messages from server
 */
export async function fetchConversationFromServer(id: string): Promise<any> {
  try {
    const res = await authFetch(`${BACKEND_BASE}/api/chat/conversations/${encodeURIComponent(id)}`);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * Fetches all conversations from server DB with local fallback
 */
export async function fetchConversationsFromServer(): Promise<any[]> {
  try {
    const res = await authFetch(`${BACKEND_BASE}/api/chat/conversations`);
    if (!res.ok) return [];
    const data = await res.json();
    if (data?.success && Array.isArray(data.conversations)) {
      return data.conversations;
    }
    return [];
  } catch {
    return [];
  }
}

/**
 * Clears all conversations from server database for the authenticated user.
 */
export async function clearAllConversationsFromServer(): Promise<{
  success: boolean;
  error?: string;
}> {
  try {
    const res = await authFetch(`${BACKEND_BASE}/api/chat/conversations`, {
      method: "DELETE",
    });
    if (!res.ok) {
      const payload = await res.json().catch(() => null);
      return {
        success: false,
        error: payload?.error || `Failed to clear conversations (HTTP ${res.status})`,
      };
    }
    return { success: true };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Network error while clearing conversations",
    };
  }
}

/**
 * Deletes a single conversation from server database.
 */
export async function deleteConversationFromServer(id: string): Promise<{
  success: boolean;
  error?: string;
}> {
  try {
    const res = await authFetch(`${BACKEND_BASE}/api/chat/conversations/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (!res.ok && res.status !== 404) {
      const payload = await res.json().catch(() => null);
      return {
        success: false,
        error: payload?.error || `Failed to delete conversation (HTTP ${res.status})`,
      };
    }
    return { success: true };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Network error while deleting conversation",
    };
  }
}

