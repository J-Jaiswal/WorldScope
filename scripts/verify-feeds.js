'use strict';

const Parser = require('rss-parser');
const { FEEDS } = require('../feeds');

const TIMEOUT_MS = 10000;

async function fetchWithTimeout(parser, url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'WorldScope/1.0 (+https://github.com/worldscope)',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
      },
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }
    const xml = await response.text();
    const feed = await parser.parseString(xml);
    return {
      status: response.status,
      itemCount: Array.isArray(feed.items) ? feed.items.length : 0,
      title: feed.title || '(no title)',
    };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const parser = new Parser({ timeout: TIMEOUT_MS });
  const results = await Promise.all(
    FEEDS.map(async (entry) => {
      const start = Date.now();
      try {
        const info = await fetchWithTimeout(parser, entry.url, TIMEOUT_MS);
        return { ok: true, entry, info, ms: Date.now() - start };
      } catch (err) {
        return { ok: false, entry, error: err.message, ms: Date.now() - start };
      }
    })
  );

  let okCount = 0;
  let failCount = 0;

  for (const r of results) {
    const cats = r.entry.categories.join(', ');
    if (r.ok) {
      okCount += 1;
      console.log(`PASS [${r.info.status}] ${r.entry.source} (${cats}) — ${r.info.itemCount} items (${r.ms}ms) — ${r.entry.url}`);
    } else {
      failCount += 1;
      console.log(`FAIL ${r.entry.source} (${cats}) — ${r.error} (${r.ms}ms) — ${r.entry.url}`);
    }
  }

  console.log(`\nSummary: ${okCount} passed, ${failCount} failed out of ${FEEDS.length} feeds.`);
  if (failCount > 0) {
    process.exitCode = 1;
  }
}

main();
