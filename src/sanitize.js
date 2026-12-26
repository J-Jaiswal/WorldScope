'use strict';

const TRACKING_PARAM_NAMES = new Set([
  'fbclid',
  'gclid',
  'gclsrc',
  'dclid',
  'msclkid',
  'yclid',
  'twclid',
  'igshid',
  'mc_cid',
  'mc_eid',
  'mkt_tok',
  'cmpid',
  'ocid',
  'ncid',
  'taid',
  'ref',
  'ref_src',
  'ref_url',
  'spm',
  '_ga',
  '_gl',
  '_hsenc',
  '_hsmi',
  'guccounter',
  'guce_referrer',
  'guce_referrer_sig',
  's_kwcid',
  'sr_share',
  'xtor',
  'ito',
]);

const TRACKING_PARAM_PREFIXES = ['utm_', 'at_', 'ns_', 'ga_', 'icid'];

const HTML_ENTITY_MAP = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
};

function isTrackingParam(name) {
  const lower = name.toLowerCase();
  if (TRACKING_PARAM_NAMES.has(lower)) return true;
  return TRACKING_PARAM_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

/**
 * Check whether a URL string uses an allowed HTTP/HTTPS scheme.
 */
function isSafeHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Validate and normalize an article URL, stripping known tracking query
 * parameters and fragments. Returns null if the link is missing or unsafe.
 */
function cleanLink(rawUrl) {
  if (!isSafeHttpUrl(rawUrl)) return null;
  const parsed = new URL(rawUrl.trim());

  // Normalize scheme/host/default port
  parsed.hostname = parsed.hostname.toLowerCase();
  if (
    (parsed.protocol === 'http:' && parsed.port === '80') ||
    (parsed.protocol === 'https:' && parsed.port === '443')
  ) {
    parsed.port = '';
  }

  // Strip fragment
  parsed.hash = '';

  // Remove tracking parameters and sort remaining keys for deterministic uniqueness
  const kept = [];
  for (const [key, value] of parsed.searchParams.entries()) {
    if (!isTrackingParam(key)) {
      kept.push([key, value]);
    }
  }
  kept.sort(([aKey, aVal], [bKey, bVal]) => {
    if (aKey !== bKey) return aKey.localeCompare(bKey);
    return aVal.localeCompare(bVal);
  });

  parsed.search = '';
  for (const [key, value] of kept) {
    parsed.searchParams.append(key, value);
  }

  return parsed.toString();
}

/**
 * Decode common named and numeric HTML entities once (plain text output).
 */
function decodeHtmlEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (match, entity) => {
    const lower = entity.toLowerCase();
    if (lower.startsWith('#x')) {
      const code = parseInt(lower.slice(2), 16);
      return isValidCodePoint(code) ? String.fromCodePoint(code) : '';
    }
    if (lower.startsWith('#')) {
      const code = parseInt(lower.slice(1), 10);
      return isValidCodePoint(code) ? String.fromCodePoint(code) : '';
    }
    return Object.prototype.hasOwnProperty.call(HTML_ENTITY_MAP, lower)
      ? HTML_ENTITY_MAP[lower]
      : match;
  });
}

function isValidCodePoint(code) {
  return Number.isInteger(code) && code >= 0 && code <= 0x10ffff;
}

function stripTags(html) {
  // Remove inline formatting tags without inserting extra spaces inside punctuation
  let text = html.replace(
    /<\/?(?:a|b|i|u|s|em|strong|span|small|mark|code|sup|sub|abbr|cite|q|time|font)\b[^>]*>/gi,
    ''
  );
  // Replace remaining (block/void) tags with a space so adjacent words do not merge
  text = text.replace(/<[^>]*>/g, ' ');
  return text;
}

/**
 * Strip HTML tags, scripts/styles, and decode entities to produce safe plain text.
 * Always escape again with escapeHtml() before interpolating into HTML.
 */
function stripHtml(input) {
  if (typeof input !== 'string') return '';
  let text = input;
  // Remove script/style blocks completely before stripping tags
  text = text.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  // Remove HTML comments
  text = text.replace(/<!--[\s\S]*?-->/g, ' ');
  // Remove remaining HTML tags
  text = stripTags(text);
  text = decodeHtmlEntities(text);
  // Strip any tags exposed after entity decoding
  text = text.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  text = stripTags(text);
  // Collapse whitespace
  text = text.replace(/\s+/g, ' ').trim();
  return text;
}

/**
 * Truncate plain text to at most maxLength characters without splitting words
 * abruptly when possible.
 */
function truncateText(input, maxLength = 200) {
  if (typeof input !== 'string') return '';
  const text = input.trim();
  if (text.length <= maxLength) return text;
  if (maxLength <= 1) return text.slice(0, maxLength);

  const slice = text.slice(0, maxLength - 1);
  const lastSpace = slice.lastIndexOf(' ');
  const base = lastSpace >= Math.floor(maxLength * 0.6) ? slice.slice(0, lastSpace) : slice;
  return `${base.trimEnd()}…`;
}

/**
 * Escape text strictly for safe HTML text and quoted attribute contexts.
 */
function escapeHtml(input) {
  if (input === null || input === undefined) return '';
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Parse a feed date into a valid UTC Date instance, or return null.
 */
function parseDate(value) {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

const APOD_MENU_PATTERN =
  /APOD\s*Science\s*APOD[\s\S]*?(?:Today[’']s\s*APOD\s*Archive\s*Submissions\s*Search\s*APOD\s*Calendar\s*RSS\s*Education\s*About\s*Discuss)/i;

const APOD_TAGLINE_PATTERN =
  /APOD\s*Astronomy\s*Picture\s*of\s*the\s*Day\s*Discover\s*the\s*cosmos![\s\S]*?(?:written\s+by\s+a\s+professional\s+astronomer\.?|$)/i;

const APOD_RESIDUAL_MENU_PATTERN =
  /APOD\s*Science\s*APOD|Today[’']s\s*APOD\s*Archive|Archive\s*Submissions\s*Search\s*APOD|Calendar\s*RSS\s*Education\s*About\s*Discuss|APOD\s*Astronomy\s*Picture\s*of\s*the\s*Day\s*Discover\s*the\s*cosmos!/i;

/**
 * Clean scraped website menu/boilerplate text (such as NASA APOD RSS excerpts).
 * Returns an empty string if the description cannot be cleaned into useful text.
 */
function cleanDescription(input) {
  if (typeof input !== 'string') return '';
  let text = stripHtml(input);
  if (!text) return '';

  const hadApodBoilerplate =
    APOD_MENU_PATTERN.test(text) ||
    APOD_TAGLINE_PATTERN.test(text) ||
    APOD_RESIDUAL_MENU_PATTERN.test(text);

  if (hadApodBoilerplate) {
    text = text.replace(APOD_MENU_PATTERN, ' ');
    text = text.replace(APOD_TAGLINE_PATTERN, ' ');
    // Strip trailing WordPress ellipsis markers left after boilerplate removal
    text = text.replace(/\[(?:\u2026|\.{3})\]\s*$/g, ' ');
    text = text.replace(/\s+/g, ' ').trim();

    // If any menu text remains, or only a stub fragment like "Optical +" is left, drop it
    if (APOD_RESIDUAL_MENU_PATTERN.test(text) || text.length < 25) {
      return '';
    }
  }

  return truncateText(text, 200);
}

/**
 * Sanitize a raw RSS item into a story payload ready for DB upsert.
 * Returns null when required fields (valid http/https link, valid date, title) are missing.
 */
function normalizeStoryItem(item, feedMeta, now = new Date()) {
  if (!item || !feedMeta) return null;

  const link = cleanLink(item.link || item.guid);
  if (!link) return null;

  const publishedAt = parseDate(item.isoDate || item.pubDate || item.published || item.updated);
  if (!publishedAt) return null;

  const title = stripHtml(item.title || '');
  if (!title) return null;

  const rawDesc =
    item.contentSnippet || item.summary || item.content || item.description || '';
  const description = cleanDescription(rawDesc);

  const categories = Array.isArray(feedMeta.categories)
    ? [...new Set(feedMeta.categories.filter((c) => typeof c === 'string' && c.trim()))]
    : [];

  const seenAt = now instanceof Date ? new Date(now.getTime()) : new Date(now);

  return {
    link,
    title,
    description,
    source: stripHtml(feedMeta.source || ''),
    categories,
    publishedAt,
    seenAt,
  };
}

module.exports = {
  isSafeHttpUrl,
  cleanLink,
  stripHtml,
  truncateText,
  cleanDescription,
  escapeHtml,
  parseDate,
  normalizeStoryItem,
};
