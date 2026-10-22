// User settings (Anthropic API key, briefing writer, auto-briefing toggle), stored in DATA_DIR/settings.json.
// In the desktop app the key is encrypted with the OS keychain via Electron's safeStorage.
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

function getApiKey() {
  const s = read();
  if (s.apiKeyEnc && canEncrypt()) {
    try { return safeStorage.decryptString(Buffer.from(s.apiKeyEnc, 'base64')); } catch { return null; }
  }
  return s.apiKey || process.env.ANTHROPIC_API_KEY || null;
}

function setApiKey(key) {
  const s = read();
  delete s.apiKey; delete s.apiKeyEnc;
  if (key) {
    if (canEncrypt()) s.apiKeyEnc = safeStorage.encryptString(key).toString('base64');
    else s.apiKey = key;
  }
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
  };
}

function update(patch) {
  if ('apiKey' in patch) setApiKey(String(patch.apiKey || '').trim() || null);
  if ('autoDaily' in patch) { const s = read(); s.autoDaily = !!patch.autoDaily; write(s); }
  if ('writer' in patch && WRITERS.includes(patch.writer)) { const s = read(); s.writer = patch.writer; write(s); }
  return publicSettings();
}

module.exports = { getApiKey, activeWriter, publicSettings, update };
