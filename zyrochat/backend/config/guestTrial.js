/**
 * Configurable Guest Free Trial Limits
 * Override via backend/.env without code changes.
 */

const GUEST_CHAT_LIMIT = Math.max(1, Number(process.env.GUEST_CHAT_LIMIT || 5));
const GUEST_IMAGE_LIMIT = Math.max(1, Number(process.env.GUEST_IMAGE_LIMIT || 2));
const GUEST_TRIAL_DURATION_MINUTES = Math.max(
  1,
  Number(process.env.GUEST_TRIAL_DURATION_MINUTES || 30)
);
const GUEST_TRIAL_DURATION_MS = GUEST_TRIAL_DURATION_MINUTES * 60 * 1000;
const GUEST_COOKIE_NAME = "zyro_guest_session";
const GUEST_SESSION_TTL_MS =
  Math.max(1, Number(process.env.GUEST_SESSION_TTL_HOURS || 24)) * 60 * 60 * 1000;

module.exports = {
  GUEST_CHAT_LIMIT,
  GUEST_IMAGE_LIMIT,
  GUEST_TRIAL_DURATION_MINUTES,
  GUEST_TRIAL_DURATION_MS,
  GUEST_COOKIE_NAME,
  GUEST_SESSION_TTL_MS,
};
