# WorldScope

A mobile-first, server-rendered personal news aggregator built with **Node.js**, **Express**, **rss-parser**, and **MongoDB Atlas**. No frontend frameworks, no news APIs, no API keys.

## Features

- **9 Category Tabs:** World, India, Politics, Business, Tech & AI, Science & Space, Health, Sports, Entertainment.
- **6 Official RSS Sources (30 feeds in `feeds.js`):** BBC, Al Jazeera, The Hindu, Indian Express, The Verge, NASA.
- **Cross-Source Ranking:** Counts unique sources whose headlines share 3+ significant words (stop words ignored), ranks **all** last-24-hour candidates by source count then newest, and shows the top 30 per tab.
- **IST Timestamps & Relative Age:** All dates stored in UTC; displayed in IST with relative age.
- **Fast Caching:** In-memory 10-minute cache per tab. Web pages only ever read from MongoDB, never directly from RSS.
- **Safe by Default:** Strips HTML from descriptions (max 200 chars), strips tracking parameters from links, allows only `http`/`https` links, escapes all feed text, and applies strict CSP and security headers.
- **Mobile-First Design:** Light and automatic dark mode, 44px touch targets, horizontally scrolling pill tabs, 700px max width.
- **States:** Loading skeleton during tab navigation, empty state, and error state.

## Project Structure

```text
WorldScope/
├── api/index.js                  # Vercel serverless wrapper exporting Express app
├── public/
│   ├── styles.css                # Mobile-first CSS + light/dark mode
│   └── app.js                    # Progressive-enhancement loading skeleton
├── scripts/
│   └── verify-feeds.js           # Live RSS feed health checker
├── src/
│   ├── cache.js                  # 10-minute in-memory TTL cache
│   ├── db.js                     # MongoDB client, indexes, upsert, queries
│   ├── format.js                 # IST & relative age formatters
│   ├── ranking.js                # Cross-source headline matching & ranking
│   ├── sanitize.js               # Link cleaning, HTML stripping, escaping
│   └── views.js                  # Server-rendered HTML templates
├── test/                         # Unit tests (node --test)
├── .github/workflows/collect.yml # Hourly GitHub Actions collector (+ manual trigger)
├── feeds.js                      # All RSS feed URLs and categories
├── collect.js                    # Parallel RSS collector job
├── server.js                     # Express app (exports app, listens when run directly)
├── vercel.json                   # Vercel routing config
└── .env.example                  # Environment variable template
```

## Local Setup

1. **Install dependencies** (Node.js LTS 20+):
   ```bash
   npm install
   ```
2. **Create `.env` from `.env.example`:**
   ```bash
   cp .env.example .env
   ```
   Fill in your `MONGODB_URI` (see Atlas Setup below).
3. **Verify RSS feeds:**
   ```bash
   npm run verify:feeds
   ```
4. **Run the unit test suite:**
   ```bash
   npm test
   ```
5. **Run the collector once to populate MongoDB:**
   ```bash
   npm run collect
   ```
6. **Start the web app:**
   ```bash
   npm start
   ```
   Open [http://localhost:3000](http://localhost:3000).

## 1. MongoDB Atlas Setup

1. Create a free **M0 cluster** on [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Under **Database Access**, create a database user with **Read and write to any database** (or scoped to the `worldscope` database).
3. Under **Network Access**, add the IP addresses that will connect (for GitHub Actions and Vercel serverless functions, add `0.0.0.0/0` and keep a strong password, or configure static egress if on a paid plan).
4. Under **Database → Connect → Drivers**, copy the Node.js connection string (`mongodb+srv://...`).
5. Include the database name before `?`, e.g.:
   ```text
   mongodb+srv://<username>:<password>@<cluster>.mongodb.net/worldscope?retryWrites=true&w=majority
   ```
6. Collection & indexes are created automatically on first run:
   - Collection: `stories`
   - Unique index: `{ link: 1 }`
   - Query index: `{ categories: 1, publishedAt: -1 }`
   - No TTL index is used — old stories are **never** deleted automatically.

## 2. GitHub Actions Collector Setup

The workflow at `.github/workflows/collect.yml` runs every hour (`0 * * * *` UTC) and supports manual runs via **Actions → Collect RSS Stories → Run workflow**.

1. Push this repository to GitHub.
2. Go to **Settings → Secrets and variables → Actions → New repository secret**.
3. Add:
   - `MONGODB_URI` — your full Atlas connection string (required).
   - `MONGODB_DB_NAME` — optional override (defaults to URI path or `worldscope`).
4. Trigger **Run workflow** manually once to confirm collection succeeds and populates Atlas.

Note: On public repositories, GitHub disables scheduled workflows after 60 days of inactivity; you can re-enable them from the Actions tab.

## 3. Vercel Deployment

`server.js` exports the Express app and only calls `app.listen()` when run directly. `api/index.js` re-exports it for Vercel serverless execution, and `vercel.json` serves static files from `public/` while routing page requests to Express.

1. Import the repository into [Vercel](https://vercel.com/).
2. Leave the build command empty (zero-config Node/Express).
3. Go to **Project Settings → Environment Variables** and add:
   - `MONGODB_URI` — your Atlas connection string (Production, Preview, Development as needed).
   - `MONGODB_DB_NAME` — optional (e.g., `worldscope`).
4. Deploy. Verify `/health` returns `{"status":"ok",...}` and `/` renders your collected stories.

## 4. Backups

Because WorldScope never deletes old stories automatically, back up your Atlas database periodically:

- **Manual logical backup (`mongodump`):**
  ```bash
  mongodump --uri="$MONGODB_URI" --archive=backups/worldscope-$(date +%Y%m%d).archive.gz --gzip
  ```
  Restore with:
  ```bash
  mongorestore --uri="$MONGODB_URI" --archive=backups/worldscope-YYYYMMDD.archive.gz --gzip
  ```
  (`backups/` and `*.archive.gz` are in `.gitignore` so backups are never committed.)
- **Atlas automated backups:** Free M0 clusters do not include scheduled cloud snapshots. Upgrade to **M2/M5/M10+** if you want automated Atlas Cloud Backups, or schedule a monthly `mongodump` job to encrypted object storage.

## Security Notes

- Never commit `.env` or hardcode `MONGODB_URI`.
- Feed content is treated strictly as untrusted data: HTML is stripped, descriptions are capped at 200 characters, only `http`/`https` links are kept, and all text is HTML-escaped on render.
- Full article bodies are never stored or copied.
