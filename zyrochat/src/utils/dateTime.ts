/**
 * Reusable UTC-to-Local Date & Time Formatting Utilities for ZyroChat
 * Uses the browser's native Intl.DateTimeFormat and local calendar boundaries
 * so DST transitions and arbitrary user timezones work automatically.
 */

export function parseTimestampMs(ts?: number | string | null): number | null {
  if (ts === null || ts === undefined || ts === "") return null;
  if (typeof ts === "number") {
    return Number.isFinite(ts) && ts > 0 ? ts : null;
  }
  const parsed = Date.parse(ts);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Returns a stable local calendar key ("YYYY-MM-DD") for grouping messages by date.
 */
export function getLocalDateKey(ts?: number | string | null): string | null {
  const ms = parseTimestampMs(ts);
  if (ms === null) return null;
  const d = new Date(ms);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Formats a timestamp for ChatGPT-style conversation date separators:
 * "Today", "Yesterday", or "November 25, 2026".
 */
export function formatDateSeparator(ts?: number | string | null): string {
  const ms = parseTimestampMs(ts);
  if (ms === null) return "";

  const date = new Date(ms);
  const now = new Date();

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfTarget) / (24 * 60 * 60 * 1000));

  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";

  return new Intl.DateTimeFormat(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

/**
 * Formats a UTC timestamp into the user's local 12-hour clock (e.g. "09:30 AM", "11:45 PM").
 */
export function formatMessageTime(ts?: number | string | null): string {
  const ms = parseTimestampMs(ts);
  if (ms === null) return "";

  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(ms));
}

/**
 * Computes human-readable generation duration from real start and completion timestamps.
 * Returns null if either timestamp is missing or invalid.
 */
export function formatDurationSeconds(
  startTs?: number | string | null,
  endTs?: number | string | null
): string | null {
  const start = parseTimestampMs(startTs);
  const end = parseTimestampMs(endTs);
  if (start === null || end === null || end < start) return null;

  const totalSec = Math.max(1, Math.round((end - start) / 1000));
  if (totalSec < 60) {
    return `Took ${totalSec} ${totalSec === 1 ? "second" : "seconds"}`;
  }
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return secs > 0 ? `Took ${mins}m ${secs}s` : `Took ${mins}m`;
}
