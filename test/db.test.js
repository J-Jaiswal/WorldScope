'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  COLLECTOR_META_ID,
  resolveDbName,
  ensureIndexes,
  buildStoryUpsertOperation,
  recordCollectorSuccess,
  getLastSuccessAt,
} = require('../src/db');

test('resolveDbName reads path from URI or falls back to worldscope', () => {
  assert.equal(
    resolveDbName('mongodb+srv://user:pass@cluster.example.mongodb.net/customdb?retryWrites=true'),
    'customdb'
  );
  assert.equal(
    resolveDbName('mongodb+srv://user:pass@cluster.example.mongodb.net/?retryWrites=true'),
    'worldscope'
  );
  assert.equal(
    resolveDbName('mongodb+srv://user:pass@cluster.example.mongodb.net/ignored', 'explicitdb'),
    'explicitdb'
  );
});

test('buildStoryUpsertOperation uses $addToSet for categories and never overwrites publishedAt or firstSeenAt', () => {
  const publishedAt = new Date('2026-12-24T10:00:00Z');
  const seenAt = new Date('2026-12-24T12:00:00Z');

  const op = buildStoryUpsertOperation({
    link: 'https://example.com/story',
    title: 'Example headline',
    description: 'Short summary',
    source: 'BBC',
    categories: ['World', 'Politics', 'World'],
    publishedAt,
    seenAt,
  });

  assert.deepEqual(op.updateOne.filter, { link: 'https://example.com/story' });
  assert.equal(op.updateOne.upsert, true);

  const { $set, $setOnInsert, $addToSet } = op.updateOne.update;
  assert.equal($set.publishedAt, undefined);
  assert.equal($set.firstSeenAt, undefined);
  assert.equal($set.categories, undefined);
  assert.equal($set.lastSeenAt, seenAt);

  assert.equal($setOnInsert.link, 'https://example.com/story');
  assert.equal($setOnInsert.publishedAt, publishedAt);
  assert.equal($setOnInsert.firstSeenAt, seenAt);

  assert.deepEqual($addToSet, { categories: { $each: ['World', 'Politics'] } });
});

test('ensureIndexes creates unique link index and categories+publishedAt index without TTL', async () => {
  const created = [];
  const fakeCollection = {
    async createIndex(keys, options) {
      created.push({ keys, options });
      return options.name;
    },
  };

  await ensureIndexes(fakeCollection);

  assert.equal(created.length, 2);
  assert.deepEqual(created[0].keys, { link: 1 });
  assert.equal(created[0].options.unique, true);
  assert.equal(created[0].options.expireAfterSeconds, undefined);

  assert.deepEqual(created[1].keys, { categories: 1, publishedAt: -1 });
  assert.equal(created[1].options.expireAfterSeconds, undefined);
});

test('recordCollectorSuccess and getLastSuccessAt store and read meta.lastSuccessAt', async () => {
  const store = new Map();
  const fakeMeta = {
    async updateOne(filter, update, opts) {
      assert.deepEqual(filter, { _id: COLLECTOR_META_ID });
      assert.equal(opts.upsert, true);
      store.set(filter._id, { ...update.$set });
    },
    async findOne(filter) {
      return store.get(filter._id) || null;
    },
  };

  assert.equal(await getLastSuccessAt(fakeMeta), null);

  const stamp = new Date('2026-12-25T05:00:00Z');
  await recordCollectorSuccess(fakeMeta, stamp);
  const loaded = await getLastSuccessAt(fakeMeta);
  assert.equal(loaded.toISOString(), stamp.toISOString());
});
