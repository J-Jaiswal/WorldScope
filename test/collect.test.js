'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { collectAllFeeds, mergeStoriesByLink, runCollection } = require('../collect');

test('mergeStoriesByLink combines categories and keeps earliest publishedAt', () => {
  const earlier = new Date('2026-12-24T10:00:00Z');
  const later = new Date('2026-12-24T12:00:00Z');

  const merged = mergeStoriesByLink([
    {
      link: 'https://example.com/a',
      title: 'Story A',
      description: '',
      source: 'Indian Express',
      categories: ['India'],
      publishedAt: later,
      seenAt: later,
    },
    {
      link: 'https://example.com/a',
      title: 'Story A',
      description: 'Better description',
      source: 'Indian Express',
      categories: ['Politics', 'India'],
      publishedAt: earlier,
      seenAt: later,
    },
  ]);

  assert.equal(merged.length, 1);
  assert.deepEqual(merged[0].categories, ['India', 'Politics']);
  assert.equal(merged[0].publishedAt.toISOString(), earlier.toISOString());
  assert.equal(merged[0].description, 'Better description');
});

test('collectAllFeeds isolates feed failures and skips invalid items', async () => {
  const logs = { log() {}, error() {} };
  const feeds = [
    { source: 'BadSource', url: 'https://bad.example/rss', categories: ['World'] },
    { source: 'GoodSource', url: 'https://good.example/rss', categories: ['India'] },
  ];

  const result = await collectAllFeeds(feeds, {
    logger: logs,
    now: new Date('2026-12-24T15:00:00Z'),
    fetchFeedFn: async (meta) => {
      if (meta.source === 'BadSource') {
        throw new Error('Request timed out');
      }
      return [
        {
          title: 'Valid Story',
          link: 'https://good.example/story?utm_source=rss',
          contentSnippet: 'Summary here',
          isoDate: '2026-12-24T14:00:00Z',
        },
        {
          title: 'No Date Story',
          link: 'https://good.example/no-date',
        },
        {
          title: 'Bad Scheme Story',
          link: 'javascript:alert(1)',
          isoDate: '2026-12-24T14:00:00Z',
        },
      ];
    },
  });

  assert.equal(result.failures.length, 1);
  assert.equal(result.failures[0].source, 'BadSource');
  assert.equal(result.skippedInvalid, 2);
  assert.equal(result.stories.length, 1);
  assert.equal(result.stories[0].link, 'https://good.example/story');
});

test('runCollection always closes MongoDB connection even when upsert fails and skips meta update', async () => {
  let closed = false;
  let metaRecorded = false;
  const silent = { log() {}, error() {} };

  await assert.rejects(
    () =>
      runCollection({
        feeds: [{ source: 'Good', url: 'https://good.example/rss', categories: ['World'] }],
        logger: silent,
        fetchFeedFn: async () => [
          {
            title: 'Headline',
            link: 'https://good.example/1',
            isoDate: '2026-12-24T14:00:00Z',
          },
        ],
        getCollectionFn: async () => ({}),
        getMetaCollectionFn: async () => ({}),
        upsertFn: async () => {
          throw new Error('simulated db write failure');
        },
        recordSuccessFn: async () => {
          metaRecorded = true;
        },
        closeFn: async () => {
          closed = true;
        },
      }),
    /simulated db write failure/
  );

  assert.equal(closed, true);
  assert.equal(metaRecorded, false);
});

test('runCollection records lastSuccessAt only when at least one feed succeeds', async () => {
  const silent = { log() {}, error() {} };

  // All feeds fail => do NOT record success
  let recordedOnAllFail = false;
  await runCollection({
    feeds: [{ source: 'Bad', url: 'https://bad.example/rss', categories: ['World'] }],
    logger: silent,
    fetchFeedFn: async () => {
      throw new Error('timeout');
    },
    getCollectionFn: async () => ({}),
    getMetaCollectionFn: async () => ({}),
    upsertFn: async () => ({ matched: 0, modified: 0, upserted: 0 }),
    recordSuccessFn: async () => {
      recordedOnAllFail = true;
    },
    closeFn: async () => {},
  });
  assert.equal(recordedOnAllFail, false);

  // Partial success (1 OK, 1 FAIL) => DO record success
  let recordedOnPartial = false;
  await runCollection({
    feeds: [
      { source: 'Bad', url: 'https://bad.example/rss', categories: ['World'] },
      { source: 'Good', url: 'https://good.example/rss', categories: ['World'] },
    ],
    logger: silent,
    fetchFeedFn: async (meta) => {
      if (meta.source === 'Bad') throw new Error('timeout');
      return [
        {
          title: 'Story',
          link: 'https://good.example/story',
          isoDate: '2026-12-25T04:00:00Z',
        },
      ];
    },
    getCollectionFn: async () => ({}),
    getMetaCollectionFn: async () => ({}),
    upsertFn: async () => ({ matched: 0, modified: 0, upserted: 1 }),
    recordSuccessFn: async () => {
      recordedOnPartial = true;
    },
    closeFn: async () => {},
  });
  assert.equal(recordedOnPartial, true);
});
