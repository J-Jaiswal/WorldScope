'use strict';

require('dotenv').config();
require('./src/dns');

const path = require('node:path');
const express = require('express');
const { TABS, TAB_BY_SLUG } = require('./feeds');
const {
  getStoriesCollection,
  getMetaCollection,
  getRecentStoriesByCategory,
  getLastSuccessAt,
} = require('./src/db');
const { rankStories } = require('./src/ranking');
const { createTTLCache, DEFAULT_TTL_MS } = require('./src/cache');
const { renderPage } = require('./src/views');

const TWENTY_FOUR_HOURS = 24;
const MAX_STORIES_PER_TAB = 30;

function createApp(options = {}) {
  const app = express();
  app.disable('x-powered-by');

  const cache = options.cache || createTTLCache(DEFAULT_TTL_MS);
  const loadCandidates =
    options.loadCandidates ||
    (async (categoryName) => {
      const collection = await getStoriesCollection();
      return getRecentStoriesByCategory(collection, categoryName, {
        hours: TWENTY_FOUR_HOURS,
      });
    });

  const loadLastSuccessAt =
    options.loadLastSuccessAt ||
    (async () => {
      const metaCollection = await getMetaCollection();
      return getLastSuccessAt(metaCollection);
    });

  // Security headers (Space Grotesk & Inter via Google Fonts allowed)
  app.use((req, res, next) => {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self'; img-src 'self' data:; manifest-src 'self'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    next();
  });

  app.use(
    express.static(path.join(__dirname, 'public'), {
      setHeaders(res, filePath) {
        if (filePath.endsWith('.webmanifest')) {
          res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
        }
      },
    })
  );

  app.get('/health', (req, res) => {
    res.json({ status: 'ok', cachedTabs: cache.size() });
  });

  async function readLastSuccessSafely() {
    try {
      return await loadLastSuccessAt();
    } catch (err) {
      console.error('[server] Failed to read collector meta:', err.message);
      return null;
    }
  }

  app.get('/', async (req, res) => {
    const requestedSlug = typeof req.query.tab === 'string' ? req.query.tab.toLowerCase().trim() : '';
    const activeTab = TAB_BY_SLUG.get(requestedSlug) || TABS[0];
    const now = new Date();

    // Always check meta.lastSuccessAt fresh on every request, even on story cache HIT
    const lastSuccessAt = await readLastSuccessSafely();

    const cached = cache.get(activeTab.slug, now.getTime());
    if (cached) {
      res.setHeader('X-Cache', 'HIT');
      res.setHeader('Cache-Control', 'no-cache');
      res.type('html').send(
        renderPage({
          tabs: TABS,
          activeTab,
          stories: cached.stories,
          state: 'ok',
          lastSuccessAt,
          updatedAt: cached.updatedAt,
          now,
        })
      );
      return;
    }

    try {
      const candidates = await loadCandidates(activeTab.name);
      // Rank ALL candidates before deduplicating and slicing to top 30
      const ranked = rankStories(candidates, {
        minSharedWords: 3,
        limit: MAX_STORIES_PER_TAB,
      });

      const entry = {
        stories: ranked,
        updatedAt: now,
      };
      cache.set(activeTab.slug, entry, now.getTime());

      res.setHeader('X-Cache', 'MISS');
      res.setHeader('Cache-Control', 'no-cache');
      res.type('html').send(
        renderPage({
          tabs: TABS,
          activeTab,
          stories: ranked,
          state: 'ok',
          lastSuccessAt,
          updatedAt: now,
          now,
        })
      );
    } catch (err) {
      console.error(`[server] Failed to load "${activeTab.name}" stories:`, err.message);
      res.setHeader('Cache-Control', 'no-store');
      res.status(500).type('html').send(
        renderPage({
          tabs: TABS,
          activeTab,
          stories: [],
          state: 'error',
          errorMessage: 'Could not load stories from the database. Please try again shortly.',
          lastSuccessAt,
          updatedAt: now,
          now,
        })
      );
    }
  });

  app.use((req, res) => {
    res.redirect(302, '/?tab=world');
  });

  return app;
}

const app = createApp();

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => {
    console.log(`WorldScope listening on http://localhost:${port}`);
  });
}

app.createApp = createApp;
module.exports = app;
