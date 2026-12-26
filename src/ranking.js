'use strict';

/**
 * Common English stop words ignored when matching headlines across sources.
 */
const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'being', 'but', 'by',
  'can', 'could', 'did', 'do', 'does', 'done', 'during', 'each', 'few',
  'for', 'from', 'get', 'gets', 'got', 'had', 'has', 'have', 'he', 'her',
  'here', 'hers', 'him', 'his', 'how', 'if', 'in', 'into', 'is', 'it', 'its',
  'just', 'like', 'may', 'more', 'most', 'much', 'must', 'my', 'new', 'no',
  'nor', 'not', 'now', 'of', 'off', 'on', 'once', 'one', 'only', 'or',
  'other', 'our', 'ours', 'out', 'over', 'own', 'say', 'says', 'said', 'she',
  'should', 'since', 'so', 'some', 'such', 'than', 'that', 'the', 'their',
  'theirs', 'them', 'then', 'there', 'these', 'they', 'this', 'those',
  'through', 'to', 'too', 'under', 'up', 'very', 'was', 'we', 'were',
  'what', 'when', 'where', 'which', 'while', 'who', 'whom', 'why', 'will',
  'with', 'would', 'yet', 'you', 'your', 'yours', 'after', 'before',
  'about', 'above', 'below', 'between', 'both', 'down', 'even', 'still',
  'also', 'amid', 'via', 'all', 'any', 'back', 'day', 'days', 'year',
  'years', 'first', 'last', 'next', 'two', 'three', 'live', 'watch', 'news',
]);

const DEFAULT_MIN_SHARED_WORDS = 3;
const DEFAULT_MAX_RESULTS = 30;

/**
 * Extract the unique set of significant words from a headline.
 * Lowercases text, strips possessive suffixes, splits on non-word characters,
 * and filters out stop words and single-character tokens.
 */
function extractSignificantWords(headline) {
  if (typeof headline !== 'string') return new Set();
  const normalized = headline
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

  if (!normalized) return new Set();

  const words = new Set();
  for (const token of normalized.split(' ')) {
    if (token.length < 2) continue;
    if (STOP_WORDS.has(token)) continue;
    words.add(token);
  }
  return words;
}

/**
 * Count how many distinct items exist in both word sets.
 */
function countSharedWords(setA, setB) {
  if (setA.size === 0 || setB.size === 0) return 0;
  const [smaller, larger] = setA.size <= setB.size ? [setA, setB] : [setB, setA];
  let count = 0;
  for (const word of smaller) {
    if (larger.has(word)) {
      count += 1;
    }
  }
  return count;
}

function getPublishedTime(story) {
  if (!story || !story.publishedAt) return 0;
  const t =
    story.publishedAt instanceof Date
      ? story.publishedAt.getTime()
      : new Date(story.publishedAt).getTime();
  return Number.isNaN(t) ? 0 : t;
}

function isNewerOrEarlierLink(a, b) {
  if (a.publishedMs !== b.publishedMs) return a.publishedMs > b.publishedMs;
  return String(a.story.link || '').localeCompare(String(b.story.link || '')) < 0;
}

/**
 * Rank ALL candidate stories before deduplicating and slicing to top `limit`:
 * 1. For each candidate, find all other sources whose headline shares 3+
 *    significant words. Return one `{ source, link }` entry per unique source,
 *    starting with the story's own source.
 * 2. Sort ALL candidates by sourceCount DESC, then publishedAt DESC.
 * 3. Walk in ranked order and skip any story already matched into a
 *    higher-ranked story above it, stopping at `limit` (default 30).
 */
function rankStories(candidates, options = {}) {
  if (!Array.isArray(candidates) || candidates.length === 0) return [];

  const minSharedWords =
    Number.isInteger(options.minSharedWords) && options.minSharedWords > 0
      ? options.minSharedWords
      : DEFAULT_MIN_SHARED_WORDS;
  const limit =
    Number.isInteger(options.limit) && options.limit >= 0
      ? options.limit
      : DEFAULT_MAX_RESULTS;

  const prepared = candidates.map((story, index) => ({
    index,
    story,
    sourceName: String(story.source || '').trim() || 'Unknown',
    sourceKey: String(story.source || '').trim().toLowerCase(),
    words: extractSignificantWords(story.title),
    publishedMs: getPublishedTime(story),
  }));

  const ranked = prepared.map((item) => {
    // Map sourceKey -> best matching candidate (newest first per source)
    const matchedBySource = new Map();
    const matchedIndices = [];

    if (item.words.size >= minSharedWords) {
      for (let j = 0; j < prepared.length; j += 1) {
        if (item.index === j) continue;
        const other = prepared[j];
        if (!other.sourceKey || other.sourceKey === item.sourceKey) continue;
        if (other.words.size < minSharedWords) continue;

        if (countSharedWords(item.words, other.words) >= minSharedWords) {
          matchedIndices.push(other.index);
          const existing = matchedBySource.get(other.sourceKey);
          if (!existing || isNewerOrEarlierLink(other, existing)) {
            matchedBySource.set(other.sourceKey, other);
          }
        }
      }
    }

    const otherEntries = [...matchedBySource.values()]
      .sort((a, b) => a.sourceName.localeCompare(b.sourceName));

    const sources = [
      { source: item.sourceName, link: item.story.link, _index: item.index },
      ...otherEntries.map((entry) => ({
        source: entry.sourceName,
        link: entry.story.link,
        _index: entry.index,
      })),
    ];

    return {
      ...item.story,
      sourceCount: sources.length,
      sources,
      _index: item.index,
      _matchedIndices: matchedIndices,
      _publishedMs: item.publishedMs,
    };
  });

  ranked.sort((a, b) => {
    if (b.sourceCount !== a.sourceCount) {
      return b.sourceCount - a.sourceCount;
    }
    if (b._publishedMs !== a._publishedMs) {
      return b._publishedMs - a._publishedMs;
    }
    return String(a.link || '').localeCompare(String(b.link || ''));
  });

  const consumed = new Set();
  const results = [];

  for (const entry of ranked) {
    if (consumed.has(entry._index)) continue;

    // Exclude any matched link already claimed by a higher-ranked story above
    const remainingSources = entry.sources
      .filter((s) => s._index === entry._index || !consumed.has(s._index))
      .map(({ source, link }) => ({ source, link }));

    const { _index, _matchedIndices, _publishedMs, sources: _rawSources, ...publicStory } = entry;
    results.push({
      ...publicStory,
      sourceCount: remainingSources.length,
      sources: remainingSources,
    });

    consumed.add(_index);
    for (const idx of _matchedIndices) {
      consumed.add(idx);
    }

    if (results.length >= limit) break;
  }

  return results;
}

module.exports = {
  STOP_WORDS,
  DEFAULT_MIN_SHARED_WORDS,
  DEFAULT_MAX_RESULTS,
  extractSignificantWords,
  countSharedWords,
  rankStories,
};
