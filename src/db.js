'use strict';

require('./dns');
const { MongoClient } = require('mongodb');

const COLLECTION_NAME = 'stories';
const META_COLLECTION_NAME = 'meta';
const COLLECTOR_META_ID = 'collector';
const DEFAULT_DB_NAME = 'worldscope';

let cachedClientPromise = null;
let cachedIndexesReady = false;

function resolveDbName(uri, explicitName) {
  if (explicitName && explicitName.trim()) return explicitName.trim();
  if (process.env.MONGODB_DB_NAME && process.env.MONGODB_DB_NAME.trim()) {
    return process.env.MONGODB_DB_NAME.trim();
  }
  try {
    const parsed = new URL(uri);
    const pathname = parsed.pathname.replace(/^\/+/, '');
    if (pathname) return decodeURIComponent(pathname);
  } catch {
    // Fall back to default database name when URI has no parseable path.
  }
  return DEFAULT_DB_NAME;
}

function getMongoUri() {
  const uri = process.env.MONGODB_URI;
  if (!uri || !uri.trim()) {
    throw new Error('MONGODB_URI environment variable is not set.');
  }
  return uri.trim();
}

async function getClient() {
  if (!cachedClientPromise) {
    const uri = getMongoUri();
    const client = new MongoClient(uri, {
      maxPoolSize: 5,
      serverSelectionTimeoutMS: 10000,
    });
    cachedClientPromise = client.connect().catch((err) => {
      cachedClientPromise = null;
      throw err;
    });
  }
  return cachedClientPromise;
}

async function getStoriesCollection(options = {}) {
  const uri = getMongoUri();
  const client = await getClient();
  const dbName = resolveDbName(uri, options.dbName);
  const collection = client.db(dbName).collection(COLLECTION_NAME);

  if (!cachedIndexesReady) {
    await ensureIndexes(collection);
    cachedIndexesReady = true;
  }

  return collection;
}

/**
 * Create required indexes on the stories collection.
 * No TTL index is ever added — old stories are never deleted automatically.
 */
async function ensureIndexes(collection) {
  await collection.createIndex({ link: 1 }, { unique: true, name: 'idx_link_unique' });
  await collection.createIndex(
    { categories: 1, publishedAt: -1 },
    { name: 'idx_categories_publishedAt' }
  );
}

/**
 * Build the MongoDB bulkWrite upsert operation for a normalized story.
 * - Upserts by `link`
 * - Uses `$addToSet` with `$each` for `categories`
 * - Sets `publishedAt` and `firstSeenAt` ONLY on insert (never overwrites)
 */
function buildStoryUpsertOperation(story) {
  const seenAt = story.seenAt instanceof Date ? story.seenAt : new Date();
  const publishedAt = story.publishedAt instanceof Date ? story.publishedAt : seenAt;
  const categories = Array.isArray(story.categories) ? [...new Set(story.categories)] : [];

  const update = {
    $set: {
      title: story.title,
      description: story.description,
      source: story.source,
      lastSeenAt: seenAt,
    },
    $setOnInsert: {
      link: story.link,
      publishedAt,
      firstSeenAt: seenAt,
    },
  };

  if (categories.length > 0) {
    update.$addToSet = {
      categories: { $each: categories },
    };
  }

  return {
    updateOne: {
      filter: { link: story.link },
      update,
      upsert: true,
    },
  };
}

/**
 * Upsert normalized stories into MongoDB using unordered bulkWrite.
 */
async function upsertStories(collection, stories) {
  if (!Array.isArray(stories) || stories.length === 0) {
    return { matched: 0, modified: 0, upserted: 0 };
  }

  const operations = stories.map((story) => buildStoryUpsertOperation(story));
  const result = await collection.bulkWrite(operations, { ordered: false });

  return {
    matched: result.matchedCount || 0,
    modified: result.modifiedCount || 0,
    upserted: result.upsertedCount || 0,
  };
}

/**
 * Query stories for a category published within the last `hours` hours (default 24h).
 * Returns ALL matching candidates so ranking can run before slicing to top 30.
 */
async function getRecentStoriesByCategory(collection, category, options = {}) {
  const hours = options.hours || 24;
  const now = options.now instanceof Date ? options.now : new Date();
  const since = new Date(now.getTime() - hours * 60 * 60 * 1000);

  return collection
    .find(
      {
        categories: category,
        publishedAt: { $gte: since },
      },
      {
        projection: {
          _id: 0,
          link: 1,
          title: 1,
          description: 1,
          source: 1,
          categories: 1,
          publishedAt: 1,
          firstSeenAt: 1,
          lastSeenAt: 1,
        },
      }
    )
    .sort({ publishedAt: -1 })
    .toArray();
}

async function getMetaCollection(options = {}) {
  const uri = getMongoUri();
  const client = await getClient();
  const dbName = resolveDbName(uri, options.dbName);
  return client.db(dbName).collection(META_COLLECTION_NAME);
}

/**
 * Record the timestamp of a successful collector run in the "meta" collection.
 */
async function recordCollectorSuccess(metaCollection, when = new Date()) {
  const lastSuccessAt = when instanceof Date ? when : new Date(when);
  await metaCollection.updateOne(
    { _id: COLLECTOR_META_ID },
    { $set: { lastSuccessAt } },
    { upsert: true }
  );
  return lastSuccessAt;
}

/**
 * Read lastSuccessAt from the "meta" collection. Returns a Date or null.
 */
async function getLastSuccessAt(metaCollection) {
  const doc = await metaCollection.findOne(
    { _id: COLLECTOR_META_ID },
    { projection: { _id: 0, lastSuccessAt: 1 } }
  );
  if (!doc || !doc.lastSuccessAt) return null;
  const date =
    doc.lastSuccessAt instanceof Date
      ? doc.lastSuccessAt
      : new Date(doc.lastSuccessAt);
  return Number.isNaN(date.getTime()) ? null : date;
}

async function closeConnection() {
  if (!cachedClientPromise) return;
  try {
    const client = await cachedClientPromise;
    await client.close();
  } finally {
    cachedClientPromise = null;
    cachedIndexesReady = false;
  }
}

module.exports = {
  COLLECTION_NAME,
  META_COLLECTION_NAME,
  COLLECTOR_META_ID,
  DEFAULT_DB_NAME,
  resolveDbName,
  getStoriesCollection,
  getMetaCollection,
  ensureIndexes,
  buildStoryUpsertOperation,
  upsertStories,
  getRecentStoriesByCategory,
  recordCollectorSuccess,
  getLastSuccessAt,
  closeConnection,
};
