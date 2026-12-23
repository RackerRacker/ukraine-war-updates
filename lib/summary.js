// A small read-only digest of the dashboard for other apps, such as WorldNews: GET /api/summary.
// In server mode an app reads it with the key in UWU_SUMMARY_KEY ("Authorization: Bearer <key>")
// instead of the PIN. The key opens nothing else.
const crypto = require('crypto');
const { getFront } = require('./deepstate');
const { getLosses } = require('./losses');
const alerts = require('./alerts');
const briefing = require('./briefing');

const MIN_KEY = 24;
const DAY = 86400e3;

// ---------- key ----------
const key = process.env.UWU_SUMMARY_KEY || '';
if (key && key.length < MIN_KEY) console.error(`UWU_SUMMARY_KEY is ignored: it needs at least ${MIN_KEY} characters.`);

const sha = s => crypto.createHash('sha256').update(s).digest();
function authorised(req) {
  const given = (req.headers.authorization || '').match(/^Bearer (\S+)$/)?.[1];
  return key.length >= MIN_KEY && !!given && crypto.timingSafeEqual(sha(given), sha(key));
}

// ---------- digest ----------
// The briefing's "Bottom line" section as plain text.
function bottomLine(markdown) {
  const section = (markdown || '').match(/^## Bottom line[^\n]*\n([\s\S]*?)(?=^## |$(?![\s\S]))/im)?.[1] || '';
  return section.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*|__|`/g, '').trim() || null;
}

function briefingPart() {
  const b = briefing.status().briefing;
  const text = bottomLine(b?.markdown);
  return text && { date: b.date, generatedAt: b.generatedAt, bottomLine: text };
}

async function frontPart() {
  const f = await getFront();
  // The saved map nearest a week before the current one, if there is one within three days of that.
  const target = Date.parse(f.updated) - 7 * DAY;
  const off = h => Math.abs(Date.parse(h.date) - target);
  const past = f.history.reduce((best, h) => !best || off(h) < off(best) ? h : best, null);
  return {
    updated: f.updated,
    occupiedKm2: f.occupiedKm2,
    pct: f.pct,
    weekChangeKm2: past && off(past) <= 3 * DAY ? f.occupiedKm2 - past.occupiedKm2 : null,
    changes: f.changes.filter(c => c.text).slice(0, 3).map(c => ({ date: c.date, text: c.text })),
  };
}

// Ukraine's General Staff claims.
async function lossesPart() {
  const l = await getLosses();
  return { date: l.updated, personnel: l.stats.personnel_units, personnelDay: l.increase?.personnel_units ?? null };
}

// Null unless the latest check worked, so an old alert is never passed on as current.
function alertsPart() {
  const a = alerts.status();
  if (!a.configured || a.error || !a.updated) return null;
  return { active: a.active.map(r => ({ region: r.region, types: r.types, since: r.since, partial: r.partial })) };
}

// Each part is null when its source has nothing to give; one failing doesn't affect the others.
async function getSummary() {
  const part = async fn => { try { return await fn() || null; } catch (e) { console.error('[summary]', e.message); return null; } };
  const [b, front, losses, air] = await Promise.all([briefingPart, frontPart, lossesPart, alertsPart].map(part));
  return { version: 1, briefing: b, front, losses, alerts: air };
}

module.exports = { getSummary, authorised, bottomLine };
