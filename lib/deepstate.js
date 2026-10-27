// DeepStateMap.live: current front line, daily change log, and occupied-area history.
const { getJSON, readCache, writeCache, memo, sleep } = require('./util');
const { clean } = require('./rss');

const API = 'https://deepstatemap.live/api/history';
const UKRAINE_KM2 = 603628;

// DeepState styles polygons by fill colour consistently across its history:
//   #a52714 occupied, #880e4f/#000000 long-occupied (Crimea, ORDLO), #bcaaa4/#bdbdbd grey zone,
//   green/blue liberated. It also draws satirical "occupied" areas outside Ukraine (#ff5252), which we drop.
function classifyFeature(f) {
  const p = f.properties || {};
  const name = (p.name || '').toLowerCase();
  const fill = (p.fill || '').toLowerCase();
  if (!/polygon|collection/i.test(f.geometry?.type)) return null;
  if (/придністров|transnistria/.test(name)) return null;
  if (/ордло|ordlo|cadr|крим|crimea|тузла|tuzla/.test(name)) return 'occupied-pre2022';
  if (fill === '#a52714') return 'occupied';
  if (fill === '#bcaaa4' || fill === '#bdbdbd' || /невідом|unknown|під питанням/.test(name)) return 'contested';
  if (fill === '#0f9d58' || fill === '#0288d1' || fill === '#01579b' || /звільнено|liberated/.test(name)) return 'liberated';
  return null;
}

// DeepState's point markers. Names read "Ukrainian /// English /// geoJSON.key" and the description holds
// "{icon=…}" plus sometimes a source link. Only Russian/Belarusian forces are marked; jokes (Fico, Pyongyang) are dropped.
function classifyPoint(f) {
  const p = f.properties || {};
  const name = p.name || '', desc = p.description || '';
  const icon = (desc.match(/\{icon=([^}]+)\}/) || [])[1];
  let kind = null;
  if (/geoJSON\.status\.attack_direction/.test(name)) kind = 'attack';
  else if (/geoJSON\.(airfield|airport|airbase)/.test(name)) kind = 'airfield';
  else if (icon === 'headquarter') kind = 'hq';
  else if (icon === 'enemy') kind = 'unit';
  else if (/blorussia$/.test(icon || '')) kind = 'belarus';
  if (!kind) return null;
  const parts = name.split('///').map(s => s.trim());
  const label = (parts[1] && !parts[1].startsWith('geoJSON') ? parts[1] : parts[0]).replace(/\s+/g, ' ').replace(/^[/\s]+/, '');
  const echelon = kind === 'airfield' || kind === 'attack' ? null : /\barmy\b|corps/i.test(label) ? 'army' : /division/i.test(label) ? 'division'
    : /brigade/i.test(label) ? 'brigade' : /regiment/i.test(label) ? 'regiment' : /battalion|squad|detachment/i.test(label) ? 'battalion' : /company/i.test(label) ? 'company' : null;
  const url = (desc.match(/https?:\/\/[^\s<"]+/) || [])[0] || null;
  return { kind, name: label, echelon, url };
}

// Spherical polygon area (km²), same method as d3/turf.
const R = 6371.0088, rad = d => d * Math.PI / 180;
function ringArea(c) {
  let a = 0;
  for (let i = 0; i < c.length; i++) {
    const p1 = c[i], p2 = c[(i + 1) % c.length];
    a += rad(p2[0] - p1[0]) * (2 + Math.sin(rad(p1[1])) + Math.sin(rad(p2[1])));
  }
  return Math.abs(a * R * R / 2);
}
function geomArea(g) {
  if (!g) return 0;
  if (g.type === 'Polygon') return ringArea(g.coordinates[0]) - g.coordinates.slice(1).reduce((s, r) => s + ringArea(r), 0);
  if (g.type === 'MultiPolygon') return g.coordinates.reduce((s, p) => s + geomArea({ type: 'Polygon', coordinates: p }), 0);
  if (g.type === 'GeometryCollection') return g.geometries.reduce((s, x) => s + geomArea(x), 0);
  return 0;
}

function summarise(geojson) {
  const areas = { occupied: 0, 'occupied-pre2022': 0, contested: 0 };
  for (const f of geojson.features) {
    const k = classifyFeature(f);
    if (k && k in areas) areas[k] += geomArea(f.geometry);
  }
  const total = areas.occupied + areas['occupied-pre2022'];
  return { occupiedKm2: Math.round(total), contestedKm2: Math.round(areas.contested), pct: +(100 * total / UKRAINE_KM2).toFixed(2) };
}

// Strip to just what the map needs; drop 3rd coordinate and round to ~10 m.
function slim(geojson) {
  const r = c => typeof c[0] === 'number' ? [+c[0].toFixed(4), +c[1].toFixed(4)] : c.map(r);
  const strip = g => g.type === 'GeometryCollection' ? { type: g.type, geometries: g.geometries.map(strip) } : { type: g.type, coordinates: r(g.coordinates) };
  return {
    type: 'FeatureCollection',
    features: geojson.features.map(f => {
      if (f.geometry?.type === 'Point') {
        const props = classifyPoint(f);
        return props && { type: 'Feature', properties: props, geometry: { type: 'Point', coordinates: r(f.geometry.coordinates.slice(0, 2)) } };
      }
      const kind = classifyFeature(f);
      return kind && { type: 'Feature', properties: { kind }, geometry: strip(f.geometry) };
    }).filter(Boolean),
  };
}

function parseChange(entry) {
  const html = entry.descriptionEn || entry.description || '';
  const places = [...html.matchAll(/<a[^>]*href="[^"]*#\d+\/(-?[\d.]+)\/(-?[\d.]+)"[^>]*>([^<]+)<\/a>/g)]
    .map(m => ({ name: clean(m[3]), lat: +m[1], lng: +m[2] }));
  return {
    id: entry.id,
    date: entry.date,
    text: clean(html).replace(/^\d\d\.\d\d o \d\d:\d\d\s*/, '').replace(/\s+([.,;:!?])/g, '$1'),
    places,
  };
}

// ---------- current state (refreshed every 30 min) ----------
let latestGeo = null, snapshots = [];
const getFront = memo(async () => {
  const history = await getJSON(`${API}/public`, { timeout: 30000 });
  history.forEach(h => (h.date = h.createdAt)); // `datetime` is a display string; createdAt is ISO
  history.sort((a, b) => a.id - b.id);
  snapshots = history;
  const latest = history.at(-1);
  const geo = await getJSON(`${API}/${latest.id}/geojson`, { timeout: 30000 });
  latestGeo = slim(geo);
  const now = summarise(geo);
  scheduleHistory(history); // fill area history in the background
  const changes = history.slice(-90).reverse().map(parseChange);
  return {
    updated: latest.date,
    snapshotId: latest.id,
    ...now,
    changes,
  };
}, 30 * 60e3);

// ---------- occupied-area history (cached on disk, filled incrementally) ----------
let historyRunning = false;
function pickSnapshots(history) {
  const targets = [];
  const now = Date.now();
  // monthly from June 2022 (DeepState's earliest maps were incomplete), weekly for the last 26 weeks
  for (let d = new Date(Date.UTC(2022, 5, 15)); d < now; d.setUTCMonth(d.getUTCMonth() + 1)) targets.push(d.getTime());
  for (let w = 26; w >= 1; w--) targets.push(now - w * 7 * 86400e3);
  targets.push(Date.parse(history.at(-1).date));
  const ids = new Set();
  for (const t of targets) {
    const best = history.reduce((b, c) => Math.abs(Date.parse(c.date) - t) < Math.abs(Date.parse(b.date) - t) ? c : b);
    if (Math.abs(Date.parse(best.date) - t) < 10 * 86400e3) ids.add(best);
  }
  return [...ids];
}

async function scheduleHistory(history) {
  if (historyRunning) return;
  historyRunning = true;
  try {
    const cache = readCache('deepstate-areas', {});
    const todo = pickSnapshots(history).filter(s => !cache[s.id]);
    if (todo.length) console.log(`[deepstate] building area history: ${todo.length} snapshots to fetch`);
    for (const s of todo) {
      try {
        const geo = await getJSON(`${API}/${s.id}/geojson`, { timeout: 30000 });
        cache[s.id] = { id: s.id, date: s.date.slice(0, 10), ...summarise(geo) };
        writeCache('deepstate-areas', cache);
      } catch (e) { console.error('[deepstate] snapshot', s.id, e.message); }
      await sleep(400); // be polite to a volunteer-run service
    }
  } finally {
    historyRunning = false;
  }
}

// History is read from disk on every request so it fills in while the background job runs.
async function getFrontWithHistory(force) {
  const front = await getFront(force);
  const history = Object.values(readCache('deepstate-areas', {})).filter(h => h.date >= '2022-06').sort((a, b) => a.date.localeCompare(b.date));
  return { ...front, history, historyComplete: !historyRunning };
}

// ---------- past snapshots for the map's "compare with" overlay ----------
// Only the occupied areas are kept; a few recent picks are held in memory.
const pastGeo = new Map();
async function getPastGeo(days) {
  if (!snapshots.length) await getFront();
  const target = Date.now() - days * 86400e3;
  const s = snapshots.reduce((b, c) => Math.abs(Date.parse(c.date) - target) < Math.abs(Date.parse(b.date) - target) ? c : b);
  if (!pastGeo.has(s.id)) {
    const geo = await getJSON(`${API}/${s.id}/geojson`, { timeout: 30000 });
    const slimmed = slim(geo);
    slimmed.features = slimmed.features.filter(f => f.properties.kind.startsWith('occupied'));
    pastGeo.set(s.id, { ...slimmed, date: s.date, snapshotId: s.id, ...summarise(geo) });
    if (pastGeo.size > 6) pastGeo.delete(pastGeo.keys().next().value);
  }
  return pastGeo.get(s.id);
}

async function getFrontGeo(days = 0) {
  if (days > 0) return getPastGeo(Math.min(days, 5000));
  if (!latestGeo) await getFront();
  return latestGeo;
}

module.exports = { getFront: getFrontWithHistory, getFrontGeo };
