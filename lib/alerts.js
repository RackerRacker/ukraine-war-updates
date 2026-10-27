// Live alerts: Ukraine's official air-raid alerts (alerts.in.ua, free token) and strike reports picked out of
// the news feeds for Ukraine and for Russia and occupied areas. New ones become desktop notifications.
const { readCache, writeCache } = require('./util');
const settings = require('./settings');

const API = 'https://api.alerts.in.ua/v1/alerts/active.json';
const POLL_MS = 30e3; // alerts.in.ua asks clients to stay well under ~10 requests a minute

// alerts.in.ua names regions in Ukrainian ("Харківська область", "м. Київ"). Markers sit at each region's
// capital, except Donetsk (Kramatorsk) and Luhansk (Sievierodonetsk), whose capitals are occupied.
const REGIONS = [
  ['м. Київ', 'Kyiv (city)', 50.45, 30.52], ['Київська', 'Kyiv oblast', 50.2, 29.9],
  ['Вінницька', 'Vinnytsia', 49.23, 28.47], ['Волинська', 'Volyn', 50.75, 25.34], ['Дніпропетровська', 'Dnipropetrovsk', 48.46, 35.04],
  ['Донецька', 'Donetsk', 48.72, 37.56], ['Житомирська', 'Zhytomyr', 50.25, 28.66], ['Закарпатська', 'Zakarpattia', 48.62, 22.29],
  ['Запорізька', 'Zaporizhzhia', 47.84, 35.14], ['Івано-Франківська', 'Ivano-Frankivsk', 48.92, 24.71], ['Кіровоградська', 'Kirovohrad', 48.51, 32.26],
  ['Луганська', 'Luhansk', 48.95, 38.49], ['Львівська', 'Lviv', 49.84, 24.03], ['Миколаївська', 'Mykolaiv', 46.97, 31.99],
  ['Одеська', 'Odesa', 46.48, 30.72], ['Полтавська', 'Poltava', 49.59, 34.55], ['Рівненська', 'Rivne', 50.62, 26.25],
  ['Сумська', 'Sumy', 50.91, 34.8], ['Тернопільська', 'Ternopil', 49.55, 25.59], ['Харківська', 'Kharkiv', 49.99, 36.23],
  ['Херсонська', 'Kherson', 46.64, 32.62], ['Хмельницька', 'Khmelnytskyi', 49.42, 26.99], ['Черкаська', 'Cherkasy', 49.44, 32.06],
  ['Чернівецька', 'Chernivtsi', 48.29, 25.94], ['Чернігівська', 'Chernihiv', 51.5, 31.29], ['Крим', 'Crimea', 44.95, 34.1],
];
const REGION_NAMES = REGIONS.map(r => r[1]);
const region = name => REGIONS.find(r => (name || '').includes(r[0]));
const TYPES = { air_raid: 'Air raid', artillery_shelling: 'Artillery shelling', urban_fights: 'Street fighting', chemical: 'Chemical threat', nuclear: 'Nuclear threat' };

// Strike reports: a "Strikes & Attacks" story that reports a missile, drone or bomb strike happening (not, say,
// a request for Patriot missiles). It counts as Russia and occupied areas when it names a place there or says
// Ukraine struck; otherwise as Ukraine.
const WEAPON = '(missiles?|drones?|ballistic|shaheds?|gerans?|iskanders?|kinzhals?|kalibrs?|glide bombs?|uavs?|rockets?)';
const HIT = '(attack|strike|struck|hits?|kill|injur|damag|downs?|shot down|intercept|explo|target|destroy)';
const STRIKE = new RegExp(`${WEAPON}.{0,60}${HIT}|${HIT}.{0,60}${WEAPON}|air ?strikes?|(refinery|oil depot|ammunition depot|airfield|air base|airbase).{0,40}(hit|struck|strike|fire|explo|attack)|(hit|struck|strike|attack).{0,40}(refinery|oil depot|ammunition depot|airfield|air base|airbase)`, 'i');
const RUSSIA = /\b(moscow|belgorod|kursk|bryansk|rostov|krasnodar|novorossiysk|voronezh|tuapse|saratov|engels|ryazan|tatarstan|kazan|smolensk|tula|kaluga|lipetsk|tambov|samara|volgograd|taganrog|yeysk|ust-luga|primorsk|leningrad|st\.? petersburg|bashkortostan|ufa|oryol|orel|kstovo|nizhny|yaroslavl|cheboksary|crimean?|sevastopol|feodosia|dzhankoi|kerch|occupied|inside russia|in russia|russian (regions?|city|cities|refiner(y|ies)|oil|airfields?|air bases?|airbases?|ports?|plants?|depots?)|ukrainian drones?|ukraine'?s drones?|ukrain(e|ian forces|e's defen[cs]e forces)( reportedly)? (hits?|strikes?|struck|attacks?))\b/i;
const recentStrikes = new Map(); // kind|place -> time, so ten stories about one attack notify once

let active = new Map(); // region -> { region, types:Set, since, partial }
let log = readCache('alerts-log', []);
let state = { configured: false, error: null, updated: null };
let pollTimer = null, seeded = false;
const seenNews = new Set(readCache('alerts-seen-news', []));

// ---------- notifications ----------
let electron = null;
try {
  const e = require('electron');
  if (typeof e === 'object' && e.Notification) electron = e;
} catch { /* plain Node: the web page shows notifications instead */ }
const native = () => !!electron && electron.Notification.isSupported();

function quiet(p) {
  if (!p.quietFrom || !p.quietTo) return false;
  const d = new Date(), now = d.getHours() * 60 + d.getMinutes();
  const [f, t] = [p.quietFrom, p.quietTo].map(s => +s.slice(0, 2) * 60 + +s.slice(3));
  return f <= t ? now >= f && now < t : now >= f || now < t; // window may wrap past midnight
}

function wanted(ev, p) {
  if (ev.kind === 'air') return p.air && (!p.regions.length || p.regions.includes(ev.region));
  if (ev.kind === 'clear') return p.allClear && (!p.regions.length || p.regions.includes(ev.region));
  if (ev.kind === 'strike-ua') return p.strikesUa;
  if (ev.kind === 'strike-ru') return p.strikesRu;
  return true;
}

let nextId = (log[0]?.id || 0) + 1;
function emit(events) {
  if (!events.length) return;
  const p = settings.alertPrefs();
  const muted = quiet(p);
  for (const ev of events) {
    ev.id = nextId++;
    ev.at ||= new Date().toISOString();
    ev.notify = ev.kind === 'test' || !muted && !ev.silent && wanted(ev, p);
  }
  log = [...events.reverse(), ...log].slice(0, 200);
  writeCache('alerts-log', log);
  if (!native()) return; // the page polls /api/alerts and shows them
  const shown = events.filter(e => e.notify);
  // never more than three at once: the rest are summed up in one more
  for (const ev of shown.slice(0, 3)) show(ev);
  if (shown.length > 3) show({ title: `${shown.length - 3} more alerts`, body: 'Open Ukraine War Updates → Alerts to see them all.' });
}

function show(ev) {
  const n = new electron.Notification({ title: ev.title, body: ev.body, silent: ev.kind?.startsWith('strike') });
  if (ev.link) n.on('click', () => electron.shell.openExternal(ev.link));
  n.show();
}

// ---------- air-raid alerts ----------
async function poll() {
  const token = settings.getAlertsToken();
  state.configured = !!token;
  if (!token) { active.clear(); return; }
  try {
    const res = await fetch(API, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
    if (res.status === 401 || res.status === 403) throw new Error('alerts.in.ua rejected the token');
    if (res.status === 429) throw new Error('alerts.in.ua rate limit hit; will retry');
    if (!res.ok) throw new Error(`alerts.in.ua returned HTTP ${res.status}`);
    const json = await res.json();
    const next = new Map();
    for (const a of json.alerts || []) {
      if (a.finished_at) continue;
      const r = region(a.location_oblast || a.location_title);
      if (!r) continue;
      const cur = next.get(r[1]) || { region: r[1], lat: r[2], lng: r[3], types: new Set(), since: a.started_at, partial: true };
      cur.types.add(TYPES[a.alert_type] || a.alert_type);
      if (a.started_at < cur.since) cur.since = a.started_at;
      if (a.location_type === 'oblast' || a.location_type === 'city' && r[0] === 'м. Київ') cur.partial = false;
      next.set(r[1], cur);
    }
    // The first poll only records what is already active: no burst of notifications at start-up.
    if (seeded) {
      const events = [];
      for (const [name, r] of next) {
        const before = active.get(name);
        const fresh = [...r.types].filter(t => !before?.types.has(t));
        if (fresh.length) events.push({ kind: 'air', region: name, at: r.since, title: `${fresh.join(', ')}: ${name}`, body: r.partial ? `Alert in part of ${name} region.` : `Alert across ${name}. Take shelter.` });
      }
      for (const name of active.keys()) if (!next.has(name)) events.push({ kind: 'clear', region: name, title: `All clear: ${name}`, body: 'The air alert has ended.' });
      emit(events);
    }
    active = next;
    seeded = true;
    state.error = null;
    state.updated = json.meta?.last_updated_at || new Date().toISOString();
  } catch (e) {
    state.error = e.message;
  }
}

function startPolling() {
  clearInterval(pollTimer);
  seeded = false;
  active.clear();
  state = { configured: !!settings.getAlertsToken(), error: null, updated: null };
  poll();
  pollTimer = setInterval(poll, POLL_MS);
}

// ---------- strike reports from the news ----------
function checkNews(news) {
  if (!news || news.cached || news.stale) return; // a saved copy from an earlier run: wait for live news
  const first = seenNews.size === 0;
  const events = [];
  for (const i of news.items.slice(0, 300)) {
    if (!i.link || seenNews.has(i.link)) continue;
    seenNews.add(i.link);
    const text = i.title; // summaries mention too much in passing to classify on
    if (first || !i.categories.includes('strikes') || !STRIKE.test(text)) continue;
    const age = i.date ? Date.now() - Date.parse(i.date) : 0;
    if (age > 12 * 3600e3) continue; // old story from a newly added feed
    const kind = RUSSIA.test(text) ? 'strike-ru' : 'strike-ua';
    // List it but don't notify when it is over 2 hours old (the app was closed) or the same place was
    // reported struck in the last 3 hours (most likely the same attack).
    const key = `${kind}|${i.places?.[0] || i.title}`;
    const silent = age > 2 * 3600e3 || Date.now() - (recentStrikes.get(key) || 0) < 3 * 3600e3;
    recentStrikes.set(key, Date.now());
    events.push({ kind, at: i.date, silent, title: `Strike reported: ${kind === 'strike-ru' ? 'Russia / occupied areas' : 'Ukraine'}`, body: `${i.title} (${i.source})`, link: i.link });
  }
  writeCache('alerts-seen-news', [...seenNews].slice(-3000));
  emit(events.reverse()); // oldest first, so the log keeps date order
}

function status() {
  return {
    ...state,
    native: native(),
    regions: REGION_NAMES,
    active: [...active.values()].map(r => ({ ...r, types: [...r.types] })).sort((a, b) => a.region.localeCompare(b.region)),
    log: log.slice(0, 100),
  };
}

function test() {
  const ev = { kind: 'test', title: 'Test notification', body: 'Alerts from Ukraine War Updates will look like this.' };
  emit([ev]);
  return status();
}

module.exports = { startPolling, checkNews, status, test };
