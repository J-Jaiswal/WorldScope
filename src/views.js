'use strict';

const { escapeHtml, isSafeHttpUrl, cleanDescription } = require('./sanitize');
const {
  formatISTHeaderDate,
  formatISTDateTime,
  formatRelativeAge,
  formatStaleNotice,
} = require('./format');

function renderTabs(tabs, activeSlug) {
  return tabs
    .map((tab) => {
      const isActive = tab.slug === activeSlug;
      const href = `/?tab=${encodeURIComponent(tab.slug)}`;
      const cls = isActive ? 'tab-item is-active' : 'tab-item';
      const ariaCurrent = isActive ? ' aria-current="page"' : '';
      return `<a class="${cls}" href="${href}" data-tab-link="true"${ariaCurrent}>${escapeHtml(tab.name)}</a>`;
    })
    .join('\n          ');
}

function getUniqueSafeSources(story) {
  const rawSources =
    Array.isArray(story.sources) && story.sources.length > 0
      ? story.sources
      : [{ source: story.source || 'Source', link: story.link }];

  const seen = new Set();
  const safe = [];
  for (const entry of rawSources) {
    if (!entry) continue;
    const name = String(entry.source || '').trim() || 'Source';
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    if (!isSafeHttpUrl(entry.link)) continue;
    seen.add(key);
    safe.push({ source: name, link: entry.link });
  }
  return safe;
}

/**
 * Neutral monochrome monogram badge config keyed by exact source name.
 */
const SOURCE_BADGES = {
  BBC: { letters: 'B', variant: 'solid', shape: 'circle' },
  'Al Jazeera': { letters: 'AJ', variant: 'outlined', shape: 'circle' },
  'The Hindu': { letters: 'H', variant: 'solid', shape: 'rounded-square' },
  'Indian Express': { letters: 'IE', variant: 'outlined', shape: 'rounded-square' },
  'The Verge': { letters: 'V', variant: 'solid', shape: 'leaf' },
  NASA: { letters: 'N', variant: 'outlined', shape: 'leaf' },
};

function getSourceBadge(sourceName) {
  if (Object.prototype.hasOwnProperty.call(SOURCE_BADGES, sourceName)) {
    return SOURCE_BADGES[sourceName];
  }
  const lower = String(sourceName || '').toLowerCase();
  const matchedKey = Object.keys(SOURCE_BADGES).find((key) => key.toLowerCase() === lower);
  if (matchedKey) return SOURCE_BADGES[matchedKey];

  const fallbackLetter = String(sourceName || 'S').trim().charAt(0).toUpperCase() || 'S';
  return { letters: fallbackLetter, variant: 'outlined', shape: 'circle' };
}

function renderSourceLinks(story) {
  const sources = getUniqueSafeSources(story);
  if (sources.length === 0) {
    return '<span class="source-unavailable">Link unavailable</span>';
  }
  return sources
    .map((entry) => {
      const badge = getSourceBadge(entry.source);
      const badgeCls = `source-badge is-${badge.variant} is-${badge.shape}`;
      return `<a class="source-link" href="${escapeHtml(entry.link)}" target="_blank" rel="noopener noreferrer"><span class="${badgeCls}" aria-hidden="true">${escapeHtml(badge.letters)}</span><span class="source-link-name">${escapeHtml(entry.source)}</span></a>`;
    })
    .join('\n            ');
}

function renderTopStory(story, now) {
  const title = escapeHtml(story.title || '');
  const cleanedSummary = cleanDescription(story.description || '');
  const summary = cleanedSummary ? escapeHtml(cleanedSummary) : '';
  const relAge = escapeHtml(formatRelativeAge(story.publishedAt, now));
  const istTime = escapeHtml(formatISTDateTime(story.publishedAt));
  const isoTime =
    story.publishedAt instanceof Date
      ? escapeHtml(story.publishedAt.toISOString())
      : escapeHtml(new Date(story.publishedAt).toISOString());

  const count =
    Number.isInteger(story.sourceCount) && story.sourceCount > 0 ? story.sourceCount : 1;
  const countLabel = `${count} ${count === 1 ? 'SOURCE' : 'SOURCES'}`;

  return `<article class="top-story">
          <p class="top-label"><span class="top-label-caps">TOP STORY · ${escapeHtml(countLabel)}</span> · <time class="top-label-age" datetime="${isoTime}" title="${istTime}">${relAge}</time></p>
          <h2 class="story-title top-title">${title}</h2>
          ${summary ? `<p class="top-summary">${summary}</p>` : ''}
          <div class="source-links">
            ${renderSourceLinks(story)}
          </div>
        </article>`;
}

function renderStoryRow(story, now) {
  const title = escapeHtml(story.title || '');
  const cleanedSummary = cleanDescription(story.description || '');
  const summary = cleanedSummary ? escapeHtml(cleanedSummary) : '';
  const relAge = escapeHtml(formatRelativeAge(story.publishedAt, now));
  const istTime = escapeHtml(formatISTDateTime(story.publishedAt));
  const isoTime =
    story.publishedAt instanceof Date
      ? escapeHtml(story.publishedAt.toISOString())
      : escapeHtml(new Date(story.publishedAt).toISOString());

  const count =
    Number.isInteger(story.sourceCount) && story.sourceCount > 0 ? story.sourceCount : 1;
  const countLabel = `${count} ${count === 1 ? 'source' : 'sources'}`;

  return `<article class="story-row">
          <h2 class="story-title row-title">${title}</h2>
          ${summary ? `<p class="row-summary">${summary}</p>` : ''}
          <p class="row-meta"><time datetime="${isoTime}" title="${istTime}">${relAge}</time> · ${escapeHtml(countLabel)}</p>
          <div class="source-links">
            ${renderSourceLinks(story)}
          </div>
        </article>`;
}

function renderLoadingSkeleton() {
  const row = `<div class="skeleton-row" aria-hidden="true">
          <div class="skeleton-line skeleton-row-title"></div>
          <div class="skeleton-line skeleton-row-meta"></div>
        </div>`;
  return `<div class="loading-panel" id="loading-panel" role="status" aria-live="polite" hidden>
        <p class="loading-label">Loading stories…</p>
        <div class="skeleton-top" aria-hidden="true">
          <div class="skeleton-line skeleton-label"></div>
          <div class="skeleton-line skeleton-top-title"></div>
          <div class="skeleton-line skeleton-top-title-short"></div>
          <div class="skeleton-line skeleton-summary"></div>
        </div>
        ${row}
        ${row}
      </div>`;
}

function renderEmptyState(tabName) {
  return `<section class="state-block" aria-live="polite">
          <h2 class="state-title">No recent stories</h2>
          <p class="state-text">No ${escapeHtml(tabName)} stories were published in the last 24 hours. Check back after the next hourly collection.</p>
          <a class="state-action" href="" data-refresh-link="true">Refresh</a>
        </section>`;
}

function renderErrorState(message) {
  return `<section class="state-block is-error" role="alert">
          <h2 class="state-title">Unable to load news right now</h2>
          <p class="state-text">${escapeHtml(message)}</p>
          <a class="state-action" href="" data-refresh-link="true">Try again</a>
        </section>`;
}

function renderPage({
  tabs,
  activeTab,
  stories = [],
  state = 'ok',
  errorMessage = '',
  lastSuccessAt = null,
  updatedAt = new Date(),
  now = new Date(),
}) {
  const tabName = activeTab ? activeTab.name : 'World';
  const tabSlug = activeTab ? activeTab.slug : 'world';
  const pageTitle = `${tabName} — WorldScope`;
  const headerDate = escapeHtml(formatISTHeaderDate(now));
  const updatedText = escapeHtml(formatISTDateTime(updatedAt));
  const staleNotice = formatStaleNotice(lastSuccessAt, now);

  let bodyContent = '';
  if (state === 'error') {
    bodyContent = renderErrorState(
      errorMessage || 'Could not reach the story database. Please try again in a moment.'
    );
  } else if (stories.length === 0) {
    bodyContent = renderEmptyState(tabName);
  } else {
    const [topStory, ...restStories] = stories;
    bodyContent = [
      renderTopStory(topStory, now),
      ...restStories.map((story) => renderStoryRow(story, now)),
    ].join('\n        ');
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="color-scheme" content="light">
  <meta name="theme-color" content="#00695c">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-title" content="WorldScope">
  <meta name="apple-mobile-web-app-status-bar-style" content="default">
  <title>${escapeHtml(pageTitle)}</title>
  <link rel="manifest" href="/manifest.webmanifest">
  <link rel="icon" type="image/svg+xml" href="/icons/logo.svg">
  <link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32.png">
  <link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/styles.css">
  <script src="/app.js" defer></script>
</head>
<body>
  <header class="site-header">
    <div class="container">
      <div class="header-top">
        <a class="brand" href="/?tab=world" data-tab-link="true">WorldScope</a>
        <p class="header-date">${headerDate}</p>
      </div>
    </div>
    <div class="container">
      <nav class="tabs-nav" aria-label="News categories">
        <div class="tabs-scroll">
          ${renderTabs(tabs, tabSlug)}
        </div>
      </nav>
    </div>
  </header>

  ${staleNotice ? `<div class="container"><p class="stale-notice" role="status">${escapeHtml(staleNotice)}</p></div>` : ''}

  <main class="container main-content" id="main-content">
    <h1 class="sr-only">${escapeHtml(tabName)}</h1>

    ${renderLoadingSkeleton()}

    <div class="story-list" id="story-list">
        ${bodyContent}
    </div>
  </main>

  <footer class="container site-footer">
    <p>Updated ${updatedText} · Cached for 10 min · Times shown in IST</p>
  </footer>
</body>
</html>`;
}

module.exports = {
  SOURCE_BADGES,
  getSourceBadge,
  renderTabs,
  renderSourceLinks,
  renderTopStory,
  renderStoryRow,
  renderEmptyState,
  renderErrorState,
  renderPage,
};
