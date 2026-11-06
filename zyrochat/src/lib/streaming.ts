// 1. Callback function type to update the chat window in real-time as tokens arrive.
export type StreamChunkCallback = (text: string) => void;

/**
 * 2. Emits completed static text (e.g. MCP tool execution results or disambiguation).
 * Respects abort signal and delivers text immediately without artificial timer delays.
 */
export async function streamTextByCharacter(
  text: string,
  onChunk: StreamChunkCallback,
  signal: AbortSignal
): Promise<string> {
  if (signal?.aborted) return "";
  onChunk(text);
  return text;
}

/**
 * 3. Handles authentic incremental streaming from OpenRouter / backend proxy.
 *
 * Invariants:
 * - Uses TextDecoder({ stream: true }) to handle multi-byte UTF-8 split across network chunks
 * - Preserves line buffering for partial SSE frames
 * - Immediately renders incremental tokens as they arrive from the network
 * - Never simulates fake character-by-character typing via timers (immune to background-tab throttling)
 * - Guarantees chunk ordering, no chunk loss, no duplicate tokens, and single authoritative completion
 * - Gracefully handles model reasoning / thinking tokens
 */
export async function streamOpenRouterText(
  body: ReadableStream<Uint8Array>,
  onChunk: StreamChunkCallback,
  signal: AbortSignal
): Promise<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8");

  let buffer = ""; // Temporary holding container for incomplete SSE lines
  let accumulatedText = ""; // Authoritative accumulated content received from the server
  let reasoningText = ""; // Reasoning thoughts emitted by models (Nemotron, DeepSeek, etc.)

  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      let textUpdated = false;

      for (const rawLine of lines) {
        const line = rawLine.trim();
        // Skip empty lines and SSE comments (e.g. ": OPENROUTER PROCESSING")
        if (!line || line.startsWith(":")) continue;

        if (line.startsWith("data:")) {
          const json = line.replace("data:", "").trim();
          if (json === "[DONE]") break;

          try {
            const parsed = JSON.parse(json);
            const delta = parsed?.choices?.[0]?.delta;
            const content = delta?.content || "";
            const reasoning =
              delta?.reasoning ||
              delta?.reasoning_content ||
              delta?.reasoning_details?.[0]?.text ||
              "";

            if (content) {
              accumulatedText += content;
              textUpdated = true;
            } else if (reasoning) {
              reasoningText += reasoning;
              // If main content has not started yet, display thinking preview so user sees instant activity
              if (!accumulatedText) {
                const preview = reasoningText.slice(-140).replace(/\r?\n/g, " ").trim();
                onChunk(`*Thinking...*\n\n> ${preview}...`);
              }
            }
          } catch {
            // Ignore incomplete frames
          }
          continue;
        }

        // Support Vercel AI SDK 0: format if piped
        if (line.startsWith("0:")) {
          const json = line.replace("0:", "").trim();
          try {
            const token = JSON.parse(json);
            if (typeof token === "string") {
              accumulatedText += token;
              textUpdated = true;
            }
          } catch {
            // Ignore incomplete frames
          }
          continue;
        }
      }

      // If new content was added in this chunk, notify callback immediately
      if (textUpdated && !signal.aborted) {
        onChunk(accumulatedText);
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Reader lock may already be released
    }
  }

  // If aborted, return whatever was captured so far
  if (signal.aborted) {
    return accumulatedText;
  }

  // If the model generated reasoning thoughts but no explicit content, use reasoning output
  if (!accumulatedText.trim() && reasoningText.trim()) {
    accumulatedText = reasoningText;
  }

  // Final authoritative chunk sync to guarantee 100% of text is delivered
  onChunk(accumulatedText);
  return accumulatedText;
}
