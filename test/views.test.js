'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { TABS } = require('../feeds');
const { SOURCE_BADGES, renderPage } = require('../src/views');
const { createTTLCache } = require('../src/cache');
const { formatISTDateTime, formatRelativeAge, formatStaleNotice } = require('../src/format');

test('renderPage escapes XSS, blocks unsafe links, and renders top story vs other stories', () => {
  const now = new Date('2026-12-25T05:00:00Z');
  const html = renderPage({
    tabs: TABS,
    activeTab: TABS[0],
    now,
    updatedAt: now,
    stories: [
      {
        link: 'https://www.bbc.com/news/top',
        title: '<script>alert("title")</script>',
        description: '<img src=x onerror=alert("desc")> Safe summary',
        source: '<b>Evil</b>',
        publishedAt: new Date('2026-12-25T03:00:00Z'),
        sourceCount: 2,
        sources: [
          { source: '<b>Evil</b>', link: 'https://www.bbc.com/news/top' },
          { source: 'Unsafe', link: 'javascript:alert(1)' },
          { source: 'The Hindu', link: 'https://www.thehindu.com/news/top' },
        ],
      },
      {
        link: 'https://www.aljazeera.com/news/second',
        title: 'Second Headline',
        description: 'Second story description appears on row',
        source: 'Al Jazeera',
        publishedAt: new Date('2026-12-25T04:30:00Z'),
        sourceCount: 1,
        sources: [{ source: 'Al Jazeera', link: 'https://www.aljazeera.com/news/second' }],
      },
    ],
  });

  // Security
  assert.equal(html.includes('<script>alert('), false);
  assert.equal(html.includes('<img src=x'), false);
  assert.equal(html.includes('javascript:alert(1)'), false);
  assert.equal(html.includes('&lt;script&gt;alert(&quot;title&quot;)&lt;/script&gt;'), true);
  assert.equal(html.includes('&lt;b&gt;Evil&lt;/b&gt;'), true);

  // Top story formatting & quiet inline source links with monogram badges
  assert.equal(html.includes('TOP STORY · 2 SOURCES</span> · <time'), true);
  assert.equal(html.includes('2h ago</time>'), true);
  assert.equal(html.includes('Safe summary'), true);
  assert.equal(html.includes('href="https://www.bbc.com/news/top"'), true);
  assert.equal(html.includes('href="https://www.thehindu.com/news/top"'), true);
  assert.equal(
    html.includes('<span class="source-badge is-solid is-rounded-square" aria-hidden="true">H</span><span class="source-link-name">The Hindu</span>'),
    true
  );
  assert.equal(html.includes('source-chip'), false);
  assert.equal(html.includes('↗'), false);
  assert.equal(html.includes('Fri, 25 Dec · IST'), true);

  // Other story order: headline -> description -> meta -> source links
  const titlePos = html.indexOf('Second Headline');
  const descPos = html.indexOf('Second story description appears on row');
  const metaPos = html.indexOf('30m ago');
  const badgePos = html.indexOf('is-outlined is-circle" aria-hidden="true">AJ</span>');
  assert.ok(titlePos > 0 && titlePos < descPos && descPos < metaPos && metaPos < badgePos);
  assert.equal(html.includes('1 source'), true);
  assert.equal(html.includes('<span class="source-link-name">Al Jazeera</span>'), true);

  // Verify all 6 configured monogram badges exist in single config
  assert.deepEqual(Object.keys(SOURCE_BADGES).sort(), [
    'Al Jazeera',
    'BBC',
    'Indian Express',
    'NASA',
    'The Hindu',
    'The Verge',
  ]);
  assert.deepEqual(SOURCE_BADGES['BBC'], { letters: 'B', variant: 'solid', shape: 'circle' });
  assert.deepEqual(SOURCE_BADGES['Al Jazeera'], { letters: 'AJ', variant: 'outlined', shape: 'circle' });
  assert.deepEqual(SOURCE_BADGES['The Hindu'], { letters: 'H', variant: 'solid', shape: 'rounded-square' });
  assert.deepEqual(SOURCE_BADGES['Indian Express'], { letters: 'IE', variant: 'outlined', shape: 'rounded-square' });
  assert.deepEqual(SOURCE_BADGES['The Verge'], { letters: 'V', variant: 'solid', shape: 'leaf' });
  assert.deepEqual(SOURCE_BADGES['NASA'], { letters: 'N', variant: 'outlined', shape: 'leaf' });

  // Fonts loaded (Space Grotesk & Inter), light-only, PWA manifest & icons
  assert.equal(html.includes('Space+Grotesk'), true);
  assert.equal(html.includes('family=Inter'), true);
  assert.equal(html.includes('content="light dark"'), false);
  assert.equal(html.includes('href="/manifest.webmanifest"'), true);
  assert.equal(html.includes('href="/icons/apple-touch-icon.png"'), true);
  assert.equal(html.includes('href="/icons/favicon-32.png"'), true);
  assert.equal(html.includes('href="/icons/logo.svg"'), true);
  assert.equal(html.includes('name="theme-color" content="#00695c"'), true);
});

test('renderPage hides NASA APOD boilerplate summary even for rows already in DB', () => {
  const now = new Date('2026-12-25T05:00:00Z');
  const html = renderPage({
    tabs: TABS,
    activeTab: TABS[5],
    now,
    updatedAt: now,
    stories: [
      {
        link: 'https://science.nasa.gov/image-article/apod-2026-december-24/',
        title: 'APOD: 2026 December 24',
        description:
          'APOD Science APOD APOD: 2026 December 24 – A… Today’s APOD Archive Submissions Search APOD Calendar RSS Education About Discuss APOD Astronomy Picture of the Day Discover the cosmos! Each day a different image or photograph of our fascinating universe is featured, along with a brief explanation written by a professional astronomer. Optical + […]',
        source: 'NASA',
        publishedAt: now,
        sourceCount: 1,
        sources: [
          {
            source: 'NASA',
            link: 'https://science.nasa.gov/image-article/apod-2026-december-24/',
          },
        ],
      },
    ],
  });

  assert.equal(html.includes('top-summary'), false);
  assert.equal(html.includes('Today’s APOD'), false);
});

test('renderPage shows stale notice only when lastSuccessAt is older than 3 hours', () => {
  const now = new Date('2026-12-25T10:00:00Z');

  const freshHtml = renderPage({
    tabs: TABS,
    activeTab: TABS[0],
    stories: [],
    now,
    lastSuccessAt: new Date('2026-12-25T07:30:00Z'), // 2.5h ago
  });
  assert.equal(freshHtml.includes('Updates delayed'), false);

  const staleHtml = renderPage({
    tabs: TABS,
    activeTab: TABS[0],
    stories: [],
    now,
    lastSuccessAt: new Date('2026-12-25T05:30:00Z'), // 4.5h ago
  });
  assert.equal(staleHtml.includes('Updates delayed · last refreshed 4h ago'), true);
});

test('formatStaleNotice checks exact 3-hour threshold', () => {
  const now = new Date('2026-12-25T10:00:00Z');
  assert.equal(formatStaleNotice(null, now), '');
  assert.equal(formatStaleNotice(new Date('2026-12-25T07:00:00Z'), now), ''); // exactly 3h
  assert.equal(
    formatStaleNotice(new Date('2026-12-25T06:59:59Z'), now),
    'Updates delayed · last refreshed 3h ago'
  );
  assert.equal(
    formatStaleNotice(new Date('2026-12-25T04:10:00Z'), now),
    'Updates delayed · last refreshed 5h ago'
  );
});

test('renderPage supports empty and error states', () => {
  const emptyHtml = renderPage({
    tabs: TABS,
    activeTab: TABS[4],
    stories: [],
    state: 'ok',
  });
  assert.equal(emptyHtml.includes('No recent stories'), true);
  assert.equal(emptyHtml.includes('Tech &amp; AI'), true);

  const errorHtml = renderPage({
    tabs: TABS,
    activeTab: TABS[0],
    stories: [],
    state: 'error',
    errorMessage: 'Database <down>',
  });
  assert.equal(errorHtml.includes('Unable to load news right now'), true);
  assert.equal(errorHtml.includes('Database &lt;down&gt;'), true);
});

test('createTTLCache returns cached value until TTL expires', () => {
  const cache = createTTLCache(10 * 60 * 1000);
  const t0 = 1_000_000;
  cache.set('world', ['a'], t0);
  assert.deepEqual(cache.get('world', t0 + 5 * 60 * 1000), ['a']);
  assert.equal(cache.get('world', t0 + 10 * 60 * 1000), null);
});

test('IST formatter and relative age produce expected strings', () => {
  const pub = new Date('2026-12-24T12:00:00Z'); // 5:30 PM IST
  const formatted = formatISTDateTime(pub);
  assert.match(formatted, /5:30/i);
  assert.match(formatted, /IST$/);
  assert.equal(formatRelativeAge(pub, new Date('2026-12-24T12:00:20Z')), 'Just now');
  assert.equal(formatRelativeAge(pub, new Date('2026-12-24T12:15:00Z')), '15m ago');
  assert.equal(formatRelativeAge(pub, new Date('2026-12-24T15:00:00Z')), '3h ago');
});
