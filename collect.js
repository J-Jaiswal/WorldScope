'use strict';

require('dotenv').config();
require('./src/dns');

const Parser = require('rss-parser');
const { FEEDS } = require('./feeds');
const { normalizeStoryItem } = require('./src/sanitize');
const {
  getStoriesCollection,
  getMetaCollection,
  upsertStories,
  recordCollectorSuccess,
  closeConnection,
} = require('./src/db');

const DEFAULT_TIMEOUT_MS = 12000;
const USER_AGENT = 'WorldScope/1.0 (+https://github.com/worldscope)';

/**
 * Fetch and parse a single RSS/Atom feed with an explicit abort timeout.
 */
async function fetchFeed(feedMeta, options = {}) {
  const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
  const fetchImpl = options.fetchImpl || global.fetch;
  const parser = options.parser || new Parser({ timeout: timeoutMs });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(feedMeta.url, {
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
      },
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }

    const xml = await response.text();
    const parsed = await parser.parseString(xml);
    return Array.isArray(parsed.items) ? parsed.items : [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Merge duplicate stories (same cleaned link) within a single collection run so
 * categories are combined cleanly and unordered bulkWrite never races on E11000.
 */
function mergeStoriesByLink(stories) {
  const byLink = new Map();

  for (const story of stories) {
    const existing = byLink.get(story.link);
    if (!existing) {
      byLink.set(story.link, {
        ...story,
        categories: [...story.categories],
      });
      continue;
    }

    const categorySet = new Set([...existing.categories, ...story.categories]);
    existing.categories = [...categorySet];

    // Keep earliest publishedAt when duplicates appear across feeds
    if (story.publishedAt.getTime() < existing.publishedAt.getTime()) {
      existing.publishedAt = story.publishedAt;
    }

    // Prefer longer description if the earlier one was empty
    if (!existing.description && story.description) {
      existing.description = story.description;
    }
  }

  return [...byLink.values()];
}

/**
 * Fetch all configured feeds in parallel. Failed feeds are logged and never
 * stop the remaining feeds from being processed.
 */
async function collectAllFeeds(feeds = FEEDS, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const fetchFeedFn = options.fetchFeedFn || fetchFeed;
  const logger = options.logger || console;

  const settled = await Promise.allSettled(
    feeds.map(async (feedMeta) => {
      const items = await fetchFeedFn(feedMeta, options);
      return { feedMeta, items };
    })
  );

  const normalized = [];
  const failures = [];
  let skippedInvalid = 0;

  for (let i = 0; i < settled.length; i += 1) {
    const outcome = settled[i];
    const feedMeta = feeds[i];

    if (outcome.status === 'rejected') {
      const reason = outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason);
      failures.push({
        source: feedMeta.source,
        url: feedMeta.url,
        categories: feedMeta.categories,
        error: reason,
      });
      logger.error(
        `[collect] FAIL ${feedMeta.source} (${feedMeta.categories.join(', ')}) — ${feedMeta.url}: ${reason}`
      );
      continue;
    }

    const { items } = outcome.value;
    let acceptedForFeed = 0;

    for (const item of items) {
      const story = normalizeStoryItem(item, feedMeta, now);
      if (!story) {
        skippedInvalid += 1;
        continue;
      }
      normalized.push(story);
      acceptedForFeed += 1;
    }

    logger.log(
      `[collect] OK   ${feedMeta.source} (${feedMeta.categories.join(', ')}) — ${acceptedForFeed}/${items.length} items`
    );
  }

  const stories = mergeStoriesByLink(normalized);
  return { stories, failures, skippedInvalid, totalRawAccepted: normalized.length };
}

/**
 * Entrypoint for running a full collection job and closing the MongoDB connection.
 */
async function runCollection(options = {}) {
  const logger = options.logger || console;
  const startedAt = Date.now();
  const feeds = options.feeds || FEEDS;
  const getCollectionFn = options.getCollectionFn || getStoriesCollection;
  const getMetaCollectionFn = options.getMetaCollectionFn || getMetaCollection;
  const upsertFn = options.upsertFn || upsertStories;
  const recordSuccessFn = options.recordSuccessFn || recordCollectorSuccess;
  const closeFn = options.closeFn || closeConnection;

  logger.log(`[collect] Starting collection for ${feeds.length} feeds at ${new Date(startedAt).toISOString()}`);

  const { stories, failures, skippedInvalid, totalRawAccepted } = await collectAllFeeds(
    feeds,
    options
  );

  const succeededFeeds = feeds.length - failures.length;
  let dbStats = { matched: 0, modified: 0, upserted: 0 };
  let dbConnected = false;
  let lastSuccessAt = null;

  try {
    const collection = await getCollectionFn();
    dbConnected = true;
    dbStats = await upsertFn(collection, stories);

    if (succeededFeeds >= 1) {
      const metaCollection = await getMetaCollectionFn();
      lastSuccessAt = await recordSuccessFn(metaCollection, new Date());
    }
  } finally {
    if (dbConnected || closeFn === closeConnection) {
      await closeFn();
    }
  }

  const elapsedMs = Date.now() - startedAt;
  logger.log(
    `[collect] Done in ${elapsedMs}ms — unique=${stories.length} (raw=${totalRawAccepted}, skippedInvalid=${skippedInvalid}), ` +
      `upserted=${dbStats.upserted}, matched=${dbStats.matched}, modified=${dbStats.modified}, feedFailures=${failures.length}`
  );

  return {
    stories,
    failures,
    succeededFeeds,
    skippedInvalid,
    totalRawAccepted,
    dbStats,
    lastSuccessAt,
    elapsedMs,
  };
}

if (require.main === module) {
  runCollection()
    .then((summary) => {
      // Exit non-zero only if ALL feeds failed (partial failures must not abort normal runs)
      if (summary.failures.length === FEEDS.length && FEEDS.length > 0) {
        process.exitCode = 1;
      }
    })
    .catch((err) => {
      console.error('[collect] Fatal error:', err.message);
      process.exitCode = 1;
    });
}

module.exports = {
  DEFAULT_TIMEOUT_MS,
  fetchFeed,
  mergeStoriesByLink,
  collectAllFeeds,
  runCollection,
};
