'use strict';

const IST_TIMEZONE = 'Asia/Kolkata';

const headerDateFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIMEZONE,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

const istDateTimeFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIMEZONE,
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

function toDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Format a date for the top header in IST (e.g., "Thu, 24 Dec 2026").
 */
function formatISTHeaderDate(value = new Date()) {
  const date = toDate(value);
  if (!date) return '';
  return `${headerDateFormatter.format(date)} · IST`;
}

/**
 * Format a story timestamp in IST (e.g., "24 Dec, 9:30 pm IST").
 */
function formatISTDateTime(value) {
  const date = toDate(value);
  if (!date) return '';
  return `${istDateTimeFormatter.format(date)} IST`;
}

/**
 * Format relative age (e.g., "Just now", "12m ago", "3h ago", "1d ago").
 */
function formatRelativeAge(value, now = new Date()) {
  const date = toDate(value);
  const ref = toDate(now);
  if (!date || !ref) return '';

  const diffMs = Math.max(0, ref.getTime() - date.getTime());
  const minutes = Math.floor(diffMs / 60000);

  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

const STALE_AFTER_MS = 3 * 60 * 60 * 1000; // 3 hours

/**
 * Format the stale-data notice if lastSuccessAt is older than 3 hours.
 * Returns an empty string when fresh or unavailable.
 */
function formatStaleNotice(lastSuccessAt, now = new Date()) {
  if (!lastSuccessAt) return '';
  const last = toDate(lastSuccessAt);
  const ref = toDate(now);
  if (!last || !ref) return '';

  const ageMs = ref.getTime() - last.getTime();
  if (ageMs <= STALE_AFTER_MS) return '';

  const hours = Math.max(3, Math.floor(ageMs / (60 * 60 * 1000)));
  return `Updates delayed · last refreshed ${hours}h ago`;
}

module.exports = {
  IST_TIMEZONE,
  STALE_AFTER_MS,
  formatISTHeaderDate,
  formatISTDateTime,
  formatRelativeAge,
  formatStaleNotice,
};
