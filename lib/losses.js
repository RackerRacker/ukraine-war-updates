// Russian equipment and personnel losses as reported daily by Ukraine's General Staff,
// via the russianwarship.rip API. Full daily history is cached on disk.
const { getJSON, readCache, writeCache, memo, sleep } = require('./util');

const API = 'https://russianwarship.rip/api/v2';

async function syncHistory() {
  const records = readCache('losses-history', []);
  let offset = records.length;
  for (;;) {
    const j = await getJSON(`${API}/statistics?offset=${offset}&limit=50`);
    const page = j.data.records || [];
    records.push(...page.map(r => ({ date: r.date, day: r.day, stats: r.stats, increase: r.increase })));
    offset += page.length;
    if (page.length < 50) break;
    await sleep(150);
  }
  // de-duplicate by date (API occasionally revises the latest record)
  const byDate = new Map(records.map(r => [r.date, r]));
  const out = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  writeCache('losses-history', out.slice(0, -1)); // re-fetch the newest record next time
  return out;
}

const getLosses = memo(async () => {
  const [latest, terms, history] = await Promise.all([
    getJSON(`${API}/statistics/latest`),
    getJSON(`${API}/terms/en`),
    syncHistory(),
  ]);
  // monthly totals of each stat (sum of daily increases)
  const monthly = {};
  for (const r of history) {
    const m = r.date.slice(0, 7);
    monthly[m] ??= {};
    for (const [k, v] of Object.entries(r.increase || {})) monthly[m][k] = (monthly[m][k] || 0) + (v || 0);
  }
  return {
    updated: latest.data.date,
    day: latest.data.day,
    source: latest.data.resource,
    stats: latest.data.stats,
    increase: latest.data.increase,
    terms: Object.fromEntries(Object.entries(terms.data).map(([k, v]) => [k, v.title])),
    icons: Object.fromEntries(Object.entries(terms.data).map(([k, v]) => [k, v.icon])),
    monthly: Object.entries(monthly).map(([month, s]) => ({ month, ...s })),
    daily: history.slice(-90).map(r => ({ date: r.date, personnel: r.increase?.personnel_units ?? null })),
  };
}, 60 * 60e3);

module.exports = { getLosses };
