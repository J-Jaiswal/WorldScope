'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  isSafeHttpUrl,
  cleanLink,
  stripHtml,
  truncateText,
  escapeHtml,
  cleanDescription,
  parseDate,
  normalizeStoryItem,
} = require('../src/sanitize');

test('isSafeHttpUrl allows only http and https protocols', () => {
  assert.equal(isSafeHttpUrl('https://www.bbc.com/news/world'), true);
  assert.equal(isSafeHttpUrl('http://example.com/article'), true);
  assert.equal(isSafeHttpUrl('  https://example.com/a  '), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('JAVASCRIPT:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeHttpUrl('vbscript:msgbox(1)'), false);
  assert.equal(isSafeHttpUrl('ftp://example.com/file'), false);
  assert.equal(isSafeHttpUrl('/relative/path'), false);
  assert.equal(isSafeHttpUrl(''), false);
  assert.equal(isSafeHttpUrl(null), false);
});

test('cleanLink removes tracking params, hash, and normalizes host', () => {
  const dirty =
    'HTTPS://WWW.Example.COM:443/news/story?utm_source=rss&id=42&fbclid=abc&utm_campaign=daily&at_medium=RSS&ref=home#section-2';
  assert.equal(cleanLink(dirty), 'https://www.example.com/news/story?id=42');

  const dirtyBbc =
    'https://www.bbc.com/news/articles/c123?at_medium=RSS&at_campaign=rss';
  assert.equal(cleanLink(dirtyBbc), 'https://www.bbc.com/news/articles/c123');

  // Preserves legitimate query params in deterministic order
  const withParams = 'https://example.com/read?z=2&utm_medium=email&a=1&gclid=xyz';
  assert.equal(cleanLink(withParams), 'https://example.com/read?a=1&z=2');

  // Rejects unsafe schemes
  assert.equal(cleanLink('javascript:void(0)'), null);
  assert.equal(cleanLink('data:text/plain,hello'), null);
});

test('stripHtml removes tags, scripts, styles, comments, and decodes entities', () => {
  const html =
    '<p>Breaking <strong>news</strong>: India &amp; EU sign &ldquo;trade deal&rdquo;.</p>' +
    '<script>alert("xss")</script><style>body{color:red}</style><!-- hidden -->';
  assert.equal(stripHtml(html), 'Breaking news: India & EU sign “trade deal”.');

  // Handles entity-encoded tags safely
  assert.equal(stripHtml('&lt;img src=x onerror=alert(1)&gt;Hello'), 'Hello');
  assert.equal(stripHtml(null), '');
});

test('truncateText caps output at 200 characters', () => {
  const longText = 'word '.repeat(60).trim();
  const truncated = truncateText(longText, 200);
  assert.ok(truncated.length <= 200);
  assert.ok(truncated.endsWith('…'));

  const shortText = 'Short summary.';
  assert.equal(truncateText(shortText, 200), shortText);
});

test('escapeHtml escapes HTML special characters', () => {
  const xss = `<script>alert("xss" & 'evil')</script>`;
  assert.equal(
    escapeHtml(xss),
    '&lt;script&gt;alert(&quot;xss&quot; &amp; &#39;evil&#39;)&lt;/script&gt;'
  );
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(undefined), '');
});

test('parseDate parses valid dates and rejects invalid values', () => {
  const d = parseDate('2026-12-24T12:00:00Z');
  assert.ok(d instanceof Date);
  assert.equal(d.toISOString(), '2026-12-24T12:00:00.000Z');

  assert.equal(parseDate('not-a-date'), null);
  assert.equal(parseDate(''), null);
  assert.equal(parseDate(null), null);
});

test('normalizeStoryItem builds sanitized document and skips invalid items', () => {
  const now = new Date('2026-12-24T18:00:00Z');
  const story = normalizeStoryItem(
    {
      title: '<b>ISRO</b> launches &amp; tests rocket',
      link: 'https://www.thehindu.com/sci-tech/science/article123?utm_source=feed',
      contentSnippet: `<p>${'A'.repeat(250)}</p>`,
      isoDate: '2026-12-24T17:00:00Z',
    },
    { source: 'The Hindu', categories: ['Science & Space', 'India', 'India'] },
    now
  );

  assert.ok(story);
  assert.equal(story.link, 'https://www.thehindu.com/sci-tech/science/article123');
  assert.equal(story.title, 'ISRO launches & tests rocket');
  assert.ok(story.description.length <= 200);
  assert.equal(story.source, 'The Hindu');
  assert.deepEqual(story.categories, ['Science & Space', 'India']);
  assert.equal(story.publishedAt.toISOString(), '2026-12-24T17:00:00.000Z');
  assert.equal(story.seenAt.toISOString(), '2026-12-24T18:00:00.000Z');

  // Missing link
  assert.equal(
    normalizeStoryItem({ title: 'Hi', isoDate: '2026-12-24T17:00:00Z' }, { source: 'BBC', categories: ['World'] }),
    null
  );
  // Unsafe link
  assert.equal(
    normalizeStoryItem(
      { title: 'Hi', link: 'javascript:alert(1)', isoDate: '2026-12-24T17:00:00Z' },
      { source: 'BBC', categories: ['World'] }
    ),
    null
  );
  // Missing date
  assert.equal(
    normalizeStoryItem(
      { title: 'Hi', link: 'https://example.com/a' },
      { source: 'BBC', categories: ['World'] }
    ),
    null
  );
});

test('cleanDescription removes NASA APOD menu/boilerplate text and drops unrecoverable stubs', () => {
  const spacedApod =
    'APOD Science APOD APOD: 2026 December 24 – A… Today’s APOD Archive Submissions Search APOD Calendar RSS Education About Discuss \u00a0 APOD Astronomy Picture of the Day Discover the cosmos! Each day a different image or photograph of our fascinating universe is featured, along with a brief explanation written by a professional astronomer. Optical + […]';
  assert.equal(cleanDescription(spacedApod), '');

  const spacelessApod =
    'APODScienceAPODAPOD: 2026 December 23 – The…Today’s APODArchiveSubmissionsSearch APODCalendarRSSEducationAboutDiscuss\u00a0 APOD Astronomy Picture of the Day Discover the cosmos! Each day a different image or photograph of our fascinating universe is featured, along with a brief explanation written by a ';
  assert.equal(cleanDescription(spacelessApod), '');

  // If real descriptive text follows the boilerplate, keep only the clean text
  const apodWithBody =
    'APOD Science APOD APOD: 2026 December 25 Today’s APOD Archive Submissions Search APOD Calendar RSS Education About Discuss APOD Astronomy Picture of the Day Discover the cosmos! Each day a different image or photograph of our fascinating universe is featured, along with a brief explanation written by a professional astronomer. This X-ray mosaic reveals young stars glowing inside a vast nebula.';
  assert.equal(
    cleanDescription(apodWithBody),
    'This X-ray mosaic reveals young stars glowing inside a vast nebula.'
  );

  // Regular descriptions remain intact
  assert.equal(cleanDescription('<p>Regular science story summary.</p>'), 'Regular science story summary.');
});
