const fs = require('fs');
const path = require('path');

const UA = 'Mozilla/5.0 (UkraineWarUpdates aggregator; local dashboard)';
// Writable data lives in UWU_DATA_DIR (set by the desktop app to its user-data folder), else ./data.
const DATA_DIR = process.env.UWU_DATA_DIR || path.join(__dirname, '..', 'data');
const CACHE_DIR = path.join(DATA_DIR, 'cache');
fs.mkdirSync(CACHE_DIR, { recursive: true });

async function get(url, { timeout = 20000, accept = '*/*' } = {}) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: accept }, signal: AbortSignal.timeout(timeout), redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res;
}
const getText = (url, opts) => get(url, opts).then(r => r.text());
const getJSON = (url, opts) => get(url, { accept: 'application/json', ...opts }).then(r => r.json());

// Disk cache for slow-to-rebuild data (history series).
function readCache(name, fallback) {
  try { return JSON.parse(fs.readFileSync(path.join(CACHE_DIR, name + '.json'), 'utf8')); } catch { return fallback; }
}
function writeCache(name, data) {
  fs.writeFileSync(path.join(CACHE_DIR, name + '.json'), JSON.stringify(data));
}

// In-memory memoisation: returns cached value if fresh, otherwise refreshes.
// On failure, keeps serving the last good value and records the error.
// With `persist`, the last good value is also saved to disk: after a restart it is served at once
// (marked `cached`) while the first refresh runs, and stands in if the refresh fails (e.g. offline).
function memo(fn, ttlMs, { persist } = {}) {
  let value = persist ? readCache(persist, null) : null, at = 0, pending = null, error = null;
  return async function (force = false) {
    if (!force && value && Date.now() - at < ttlMs) return value;
    if (!pending) {
      pending = fn().then(v => { value = v; at = Date.now(); error = null; if (persist) writeCache(persist, v); return v; })
        .catch(e => { console.error('[refresh failed]', e.message); error = e.message; if (value) return { ...value, stale: true, error: e.message }; throw e; })
        .finally(() => (pending = null));
    }
    // disk copy that hasn't been refreshed this run: serve it now rather than wait on the network
    if (!force && value && !at) return { ...value, ...(error ? { stale: true, error } : { cached: true }) };
    return pending;
  };
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

module.exports = { getText, getJSON, readCache, writeCache, memo, sleep, DATA_DIR, CACHE_DIR };
