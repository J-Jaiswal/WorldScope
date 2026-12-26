'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { extractSignificantWords, rankStories } = require('../src/ranking');

test('extractSignificantWords lowercases, strips punctuation/possessives, removes stop words and duplicates', () => {
  const words = extractSignificantWords(
    "India's Space Agency Launches Moon Mission — Mission to the Moon"
  );
  assert.deepEqual(
    [...words].sort(),
    ['agency', 'india', 'launches', 'mission', 'moon', 'space']
  );
});

test('rankStories returns unique source links including own source and deduplicates matched stories', () => {
  const baseTime = new Date('2026-12-24T12:00:00Z');
  const candidates = [
    {
      link: 'https://bbc.example/1',
      title: 'NASA Artemis rocket launches lunar mission from Florida',
      source: 'BBC',
      publishedAt: new Date(baseTime.getTime() - 3 * 3600_000),
    },
    {
      link: 'https://hindu.example/older',
      title: 'Artemis rocket launches lunar probe from Florida coast',
      source: 'The Hindu',
      publishedAt: new Date(baseTime.getTime() - 2 * 3600_000),
    },
    {
      link: 'https://hindu.example/newer',
      // Same source as above — must collapse to ONE link (the newer one)
      title: 'Second report: NASA Artemis rocket launches lunar mission',
      source: 'The Hindu',
      publishedAt: new Date(baseTime.getTime() - 1 * 3600_000),
    },
    {
      link: 'https://ie.example/1',
      title: 'NASA Artemis rocket completes lunar mission countdown',
      source: 'Indian Express',
      publishedAt: new Date(baseTime.getTime() - 30 * 60_000),
    },
    {
      link: 'https://aljazeera.example/1',
      // Shares only 2 significant words (nasa, mission) — must NOT match
      title: 'NASA confirms budget review for Mars mission',
      source: 'Al Jazeera',
      publishedAt: baseTime,
    },
    {
      link: 'https://verge.example/1',
      // Unrelated
      title: 'Guide to electric bike batteries this winter',
      source: 'The Verge',
      publishedAt: new Date(baseTime.getTime() - 10 * 60_000),
    },
  ];

  const ranked = rankStories(candidates, { limit: 30 });

  // Top story is the newest in the 3-source cluster (Indian Express)
  assert.equal(ranked[0].link, 'https://ie.example/1');
  assert.equal(ranked[0].sourceCount, 3);
  assert.deepEqual(ranked[0].sources, [
    { source: 'Indian Express', link: 'https://ie.example/1' },
    { source: 'BBC', link: 'https://bbc.example/1' },
    { source: 'The Hindu', link: 'https://hindu.example/newer' },
  ]);

  // Matched stories must NOT appear again lower down
  const links = ranked.map((s) => s.link);
  assert.equal(links.includes('https://bbc.example/1'), false);
  assert.equal(links.includes('https://hindu.example/older'), false);
  assert.equal(links.includes('https://hindu.example/newer'), false);

  // Only the 1 cluster representative + 2 unmatched stories remain
  assert.equal(ranked.length, 3);
  assert.equal(ranked[1].link, 'https://aljazeera.example/1');
  assert.deepEqual(ranked[1].sources, [
    { source: 'Al Jazeera', link: 'https://aljazeera.example/1' },
  ]);
  assert.equal(ranked[2].link, 'https://verge.example/1');
});

test('rankStories ignores stop-word-only overlap', () => {
  const now = new Date('2026-12-24T12:00:00Z');
  const ranked = rankStories([
    {
      link: 'https://a.example/1',
      title: 'What will they say after the next big day',
      source: 'BBC',
      publishedAt: now,
    },
    {
      link: 'https://b.example/1',
      title: 'What will they say after the next big day',
      source: 'Al Jazeera',
      publishedAt: now,
    },
  ]);

  // Only "big" is non-stop-word (1 < 3)
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].sourceCount, 1);
  assert.equal(ranked[1].sourceCount, 1);
});

test('rankStories ranks ALL candidates BEFORE deduplicating and slicing to top 30', () => {
  const now = new Date('2026-12-24T12:00:00Z');
  const candidates = [];

  // 35 newer single-source unrelated stories
  for (let i = 0; i < 35; i += 1) {
    candidates.push({
      link: `https://solo.example/${i}`,
      title: `Unique headline number alpha${i} beta${i} gamma${i}`,
      source: 'BBC',
      publishedAt: new Date(now.getTime() - i * 60_000),
    });
  }

  // 2 older stories (would be cut off if sliced before ranking!) that match across 2 sources
  const older = new Date(now.getTime() - 20 * 3600_000);
  candidates.push({
    link: 'https://old.example/1',
    title: 'Global climate summit approves renewable energy pact',
    source: 'The Hindu',
    publishedAt: older,
  });
  candidates.push({
    link: 'https://old.example/2',
    title: 'Climate summit approves landmark renewable energy agreement',
    source: 'Al Jazeera',
    publishedAt: older,
  });

  const ranked = rankStories(candidates, { limit: 30 });
  assert.equal(ranked.length, 30);
  assert.equal(ranked[0].sourceCount, 2);
  assert.equal(ranked[0].link, 'https://old.example/1');
  assert.deepEqual(ranked[0].sources, [
    { source: 'The Hindu', link: 'https://old.example/1' },
    { source: 'Al Jazeera', link: 'https://old.example/2' },
  ]);
  // Matched duplicate is suppressed
  assert.equal(ranked.some((s) => s.link === 'https://old.example/2'), false);
});

test('rankStories never repeats the same matched story link across different rows via bridge matches', () => {
  const t = new Date('2026-12-25T05:00:00Z');
  const candidates = [
    // A matches B and D (3 sources -> top story)
    {
      link: 'https://bbc.example/a',
      title: 'Central bank announces interest rate hike decision',
      source: 'BBC',
      publishedAt: t,
    },
    {
      link: 'https://hindu.example/b',
      title: 'Central bank announces interest rate hike amid inflation fears',
      source: 'The Hindu',
      publishedAt: new Date(t - 60_000),
    },
    {
      link: 'https://aj.example/d',
      title: 'Central bank announces interest rate hike plan',
      source: 'Al Jazeera',
      publishedAt: new Date(t - 120_000),
    },
    // C shares 3 words with B (inflation, fears, rate / bank) but NOT with A
    {
      link: 'https://ie.example/c',
      title: 'Markets slide amid inflation fears after rate update',
      source: 'Indian Express',
      publishedAt: new Date(t - 180_000),
    },
  ];

  const ranked = rankStories(candidates, { limit: 30 });
  const allLinks = ranked.flatMap((s) => s.sources.map((src) => src.link));
  assert.equal(allLinks.length, new Set(allLinks).size);
  for (const story of ranked) {
    assert.equal(story.sourceCount, story.sources.length);
  }
});
