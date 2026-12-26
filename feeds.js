'use strict';

/**
 * Canonical tabs displayed in WorldScope.
 * Order matches the horizontal pill navigation bar.
 */
const TABS = [
  { name: 'World', slug: 'world' },
  { name: 'India', slug: 'india' },
  { name: 'Politics', slug: 'politics' },
  { name: 'Business', slug: 'business' },
  { name: 'Tech & AI', slug: 'tech-ai' },
  { name: 'Science & Space', slug: 'science-space' },
  { name: 'Health', slug: 'health' },
  { name: 'Sports', slug: 'sports' },
  { name: 'Entertainment', slug: 'entertainment' },
];

const TAB_BY_SLUG = new Map(TABS.map((tab) => [tab.slug, tab]));

/**
 * Official RSS feed URLs and their mapped WorldScope categories.
 * Sources: BBC, Al Jazeera, The Hindu, Indian Express, The Verge, NASA.
 */
const FEEDS = [
  // BBC News & Sport
  {
    source: 'BBC',
    url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
    categories: ['World'],
  },
  {
    source: 'BBC',
    url: 'https://feeds.bbci.co.uk/news/world/asia/india/rss.xml',
    categories: ['India'],
  },
  {
    source: 'BBC',
    url: 'https://feeds.bbci.co.uk/news/politics/rss.xml',
    categories: ['Politics'],
  },
  {
    source: 'BBC',
    url: 'https://feeds.bbci.co.uk/news/business/rss.xml',
    categories: ['Business'],
  },
  {
    source: 'BBC',
    url: 'https://feeds.bbci.co.uk/news/technology/rss.xml',
    categories: ['Tech & AI'],
  },
  {
    source: 'BBC',
    url: 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml',
    categories: ['Science & Space'],
  },
  {
    source: 'BBC',
    url: 'https://feeds.bbci.co.uk/news/health/rss.xml',
    categories: ['Health'],
  },
  {
    source: 'BBC',
    url: 'https://feeds.bbci.co.uk/sport/rss.xml',
    categories: ['Sports'],
  },
  {
    source: 'BBC',
    url: 'https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml',
    categories: ['Entertainment'],
  },

  // Al Jazeera
  {
    source: 'Al Jazeera',
    url: 'https://www.aljazeera.com/xml/rss/all.xml',
    categories: ['World'],
  },

  // The Hindu
  {
    source: 'The Hindu',
    url: 'https://www.thehindu.com/news/international/feeder/default.rss',
    categories: ['World'],
  },
  {
    source: 'The Hindu',
    url: 'https://www.thehindu.com/news/national/feeder/default.rss',
    categories: ['India', 'Politics'],
  },
  {
    source: 'The Hindu',
    url: 'https://www.thehindu.com/business/feeder/default.rss',
    categories: ['Business'],
  },
  {
    source: 'The Hindu',
    url: 'https://www.thehindu.com/sci-tech/technology/feeder/default.rss',
    categories: ['Tech & AI'],
  },
  {
    source: 'The Hindu',
    url: 'https://www.thehindu.com/sci-tech/science/feeder/default.rss',
    categories: ['Science & Space'],
  },
  {
    source: 'The Hindu',
    url: 'https://www.thehindu.com/sci-tech/health/feeder/default.rss',
    categories: ['Health'],
  },
  {
    source: 'The Hindu',
    url: 'https://www.thehindu.com/sport/feeder/default.rss',
    categories: ['Sports'],
  },
  {
    source: 'The Hindu',
    url: 'https://www.thehindu.com/entertainment/feeder/default.rss',
    categories: ['Entertainment'],
  },

  // Indian Express
  {
    source: 'Indian Express',
    url: 'https://indianexpress.com/section/world/feed/',
    categories: ['World'],
  },
  {
    source: 'Indian Express',
    url: 'https://indianexpress.com/section/india/feed/',
    categories: ['India'],
  },
  {
    source: 'Indian Express',
    url: 'https://indianexpress.com/section/political-pulse/feed/',
    categories: ['Politics', 'India'],
  },
  {
    source: 'Indian Express',
    url: 'https://indianexpress.com/section/business/feed/',
    categories: ['Business'],
  },
  {
    source: 'Indian Express',
    url: 'https://indianexpress.com/section/technology/feed/',
    categories: ['Tech & AI'],
  },
  {
    source: 'Indian Express',
    url: 'https://indianexpress.com/section/lifestyle/health/feed/',
    categories: ['Health'],
  },
  {
    source: 'Indian Express',
    url: 'https://indianexpress.com/section/sports/feed/',
    categories: ['Sports'],
  },
  {
    source: 'Indian Express',
    url: 'https://indianexpress.com/section/entertainment/feed/',
    categories: ['Entertainment'],
  },

  // The Verge
  {
    source: 'The Verge',
    url: 'https://www.theverge.com/rss/index.xml',
    categories: ['Tech & AI'],
  },
  {
    source: 'The Verge',
    url: 'https://www.theverge.com/rss/ai-artificial-intelligence/index.xml',
    categories: ['Tech & AI'],
  },

  // NASA
  {
    source: 'NASA',
    url: 'https://www.nasa.gov/news-release/feed/',
    categories: ['Science & Space'],
  },
  {
    source: 'NASA',
    url: 'https://www.nasa.gov/feed/',
    categories: ['Science & Space'],
  },
];

module.exports = {
  TABS,
  TAB_BY_SLUG,
  FEEDS,
};
