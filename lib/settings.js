// User settings (Anthropic API key, briefing writer, auto-briefing toggle, alert preferences), stored in DATA_DIR/settings.json.
// In the desktop app the API key and the alerts.in.ua token are encrypted with the OS keychain via Electron's safeStorage.
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./util');
const { cliPath } = require('./claude-cli');

const FILE = path.join(DATA_DIR, 'settings.json');

let safeStorage = null;
try {
  const electron = require('electron');
  if (typeof electron === 'object' && electron.safeStorage) safeStorage = electron.safeStorage;
} catch { /* plain Node: no electron */ }
const canEncrypt = () => !!safeStorage && safeStorage.isEncryptionAvailable();

function read() {
  try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return {}; }
}
function write(s) {
  fs.writeFileSync(FILE, JSON.stringify(s, null, 2), { mode: 0o600 });
}

// Secrets are stored as <name>Enc (encrypted) when the OS allows it, else as plain <name>.
function getSecret(name, s = read()) {
  if (s[name + 'Enc'] && canEncrypt()) {
    try { return safeStorage.decryptString(Buffer.from(s[name + 'Enc'], 'base64')); } catch { return null; }
  }
  return s[name] || null;
}
function setSecret(name, value) {
  const s = read();
  delete s[name]; delete s[name + 'Enc'];
  if (value) {
    if (canEncrypt()) s[name + 'Enc'] = safeStorage.encryptString(value).toString('base64');
    else s[name] = value;
  }
  write(s);
}

const getApiKey = () => getSecret('apiKey') || process.env.ANTHROPIC_API_KEY || null;
const getAlertsToken = () => getSecret('alertsToken') || process.env.ALERTS_IN_UA_TOKEN || null;

// Notification preferences. regions: English region names to notify for (empty = all of Ukraine).
// quietFrom/quietTo: "HH:MM" local time; alerts are still logged in quiet hours, just not shown.
const ALERT_DEFAULTS = { air: true, allClear: false, regions: [], strikesUa: true, strikesRu: true, quietFrom: '', quietTo: '' };
const alertPrefs = (s = read()) => ({ ...ALERT_DEFAULTS, ...s.alerts });
function setAlertPrefs(patch) {
  const s = read();
  const a = alertPrefs(s);
  for (const k of ['air', 'allClear', 'strikesUa', 'strikesRu']) if (k in patch) a[k] = !!patch[k];
  for (const k of ['quietFrom', 'quietTo']) if (k in patch) a[k] = /^\d\d:\d\d$/.test(patch[k]) ? patch[k] : '';
  if (Array.isArray(patch.regions)) a.regions = patch.regions.filter(r => typeof r === 'string').slice(0, 40);
  s.alerts = a;
  write(s);
}

// Who writes the briefing: 'api' (Anthropic API key), 'cli' (local Claude Code CLI),
// or 'auto' (the key if there is one, otherwise the CLI). Returns null when neither is usable.
const WRITERS = ['auto', 'api', 'cli'];
function activeWriter(s = read()) {
  const writer = WRITERS.includes(s.writer) ? s.writer : 'auto';
  const key = !!getApiKey(), cli = !!cliPath();
  if (writer === 'api') return key ? 'api' : null;
  if (writer === 'cli') return cli ? 'cli' : null;
  return key ? 'api' : cli ? 'cli' : null;
}

// Local time ("HH:MM") the daily briefing is written at.
const DEFAULT_DAILY_TIME = '07:00';
const dailyTime = (s = read()) => /^\d\d:\d\d$/.test(s.dailyTime) ? s.dailyTime : DEFAULT_DAILY_TIME;

// What the UI may see: never the key itself.
function publicSettings() {
  const s = read();
  const key = getApiKey();
  return {
    writer: WRITERS.includes(s.writer) ? s.writer : 'auto',
    activeWriter: activeWriter(s),
    cliFound: !!cliPath(),
    hasKey: !!key,
    keyHint: key ? `…${key.slice(-4)}` : null,
    keySource: s.apiKeyEnc || s.apiKey ? 'app' : key ? 'environment' : null,
    encrypted: !!s.apiKeyEnc,
    autoDaily: s.autoDaily !== false,
    dailyTime: dailyTime(s),
    alerts: { ...alertPrefs(s), hasToken: !!getAlertsToken(), tokenSource: s.alertsTokenEnc || s.alertsToken ? 'app' : getAlertsToken() ? 'environment' : null },
  };
}

function update(patch) {
  if ('apiKey' in patch) setSecret('apiKey', String(patch.apiKey || '').trim() || null);
  if ('alertsToken' in patch) setSecret('alertsToken', String(patch.alertsToken || '').trim() || null);
  if (patch.alerts && typeof patch.alerts === 'object') setAlertPrefs(patch.alerts);
  if ('autoDaily' in patch) { const s = read(); s.autoDaily = !!patch.autoDaily; write(s); }
  if ('dailyTime' in patch) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(patch.dailyTime)) throw new Error('The briefing time must look like 07:00.');
    const s = read(); s.dailyTime = patch.dailyTime; write(s);
  }
  if ('writer' in patch && WRITERS.includes(patch.writer)) { const s = read(); s.writer = patch.writer; write(s); }
  return publicSettings();
}

// Phone access (lib/phone.js): { enabled, port, pinSalt, pinHash, tokens }. Only hashes are stored.
const getPhone = () => ({ ...read().phone });
function setPhone(p) { const s = read(); s.phone = p; write(s); }

module.exports = { getApiKey, getAlertsToken, alertPrefs, activeWriter, publicSettings, update, getPhone, setPhone };
