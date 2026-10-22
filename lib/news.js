// Aggregates and categorises the news feeds listed in feeds.js.
const FEEDS = require('../feeds');
const { classify, places, RELEVANCE, CATEGORIES, PLACES } = require('../classify');
const { parseFeed } = require('./rss');
const { getText, memo } = require('./util');

const MAX_AGE_MS = 7 * 24 * 3600e3;

async function fetchFeed(feed) {
  try {
    let items = parseFeed(await getText(feed.url, { timeout: 15000, accept: 'application/rss+xml, application/xml, text/xml, */*' }));
    if (feed.filter) items = items.filter(i => RELEVANCE.test(i.title + ' ' + i.summary));
    items = items.map(i => {
      let source = feed.name;
      if (feed.gnews) { // Google News titles end with " - Publisher"
        const m = i.title.match(/^(.*) - ([^-]+)$/);
        if (m) { i.title = m[1]; source = m[2].trim(); }
        i.summary = '';
      }
      const text = i.title + ' ' + i.summary;
      const categories = classify(text);
      if (feed.category && !categories.includes(feed.category)) categories.unshift(feed.category);
      return { ...i, source, feed: feed.id, categories, places: places(text) };
    });
    return { feed, items, ok: true };
  } catch (e) {
    return { feed, items: [], ok: false, error: e.message };
  }
}

const norm = t => t.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);

async function build() {
  const results = await Promise.all(FEEDS.map(fetchFeed));
  if (!results.some(r => r.ok)) throw new Error('No news feeds could be reached'); // keep the saved copy
  const seen = new Set();
  const now = Date.now();
  const items = results.flatMap(r => r.items)
    .filter(i => !i.date || now - new Date(i.date) < MAX_AGE_MS)
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .filter(i => { const k = norm(i.title); if (seen.has(k)) return false; seen.add(k); return true; });
  console.log(`[news] ${items.length} stories from ${results.filter(r => r.ok).length}/${FEEDS.length} sources`);
  return {
    items,
    updated: new Date().toISOString(),
    categories: { analysis: 'Analysis', ...CATEGORIES },
    places: PLACES,
    sources: results.map(r => ({ id: r.feed.id, name: r.feed.label || r.feed.name, ok: r.ok, count: r.items.length, error: r.error })),
  };
}

module.exports = { getNews: memo(build, 10 * 60e3, { persist: 'news' }) };
