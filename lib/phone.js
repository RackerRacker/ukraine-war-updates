// Phone access: an optional second listener on the local network, so a phone can open the dashboard.
// The main server stays on 127.0.0.1. The phone listener asks for a PIN once per device, then
// remembers the device with a cookie. Secrets (API key, alerts token) can't be changed from a phone.
const crypto = require('crypto');
const os = require('os');
const settings = require('./settings');

const DEFAULT_PORT = 3080;
const MIN_PIN = 6;
const MAX_DEVICES = 20;
const COOKIE = 'uwu_phone';

const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const hashPin = (pin, salt) => crypto.scryptSync(String(pin), salt, 32).toString('hex');

function config() {
  const p = settings.getPhone();
  return { enabled: !!p.enabled, port: Number.isInteger(p.port) ? p.port : DEFAULT_PORT, pinSalt: p.pinSalt || null, pinHash: p.pinHash || null, tokens: Array.isArray(p.tokens) ? p.tokens : [] };
}
function save(c) { settings.setPhone(c); }

// IPv4 addresses of this computer on the local network(s).
function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) out.push({ name, address: a.address });
    }
  }
  return out;
}

// ---------- PIN and device tokens ----------
function checkPin(pin) {
  const c = config();
  if (!c.pinHash || typeof pin !== 'string') return false;
  const a = Buffer.from(hashPin(pin, c.pinSalt), 'hex'), b = Buffer.from(c.pinHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function issueToken() {
  const token = crypto.randomBytes(32).toString('base64url');
  const c = config();
  c.tokens = [...c.tokens, sha(token)].slice(-MAX_DEVICES);
  save(c);
  return token;
}

function cookieToken(req) {
  const m = (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  return m ? m[1] : null;
}
function authorised(req) {
  const t = cookieToken(req);
  return !!t && config().tokens.includes(sha(t));
}
const setCookie = token => `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000`;

// Wrong PINs: each address is locked out for a while after 5 tries, doubling each time,
// and all logins pause after 20 wrong tries in 10 minutes from anywhere.
const failures = new Map(); // ip -> { n, until }
let recent = [];
function lockedFor(ip) {
  const now = Date.now();
  recent = recent.filter(t => now - t < 10 * 60e3);
  if (recent.length >= 20) return Math.ceil((recent[0] + 10 * 60e3 - now) / 1000);
  const f = failures.get(ip);
  return f && f.until > now ? Math.ceil((f.until - now) / 1000) : 0;
}
function recordFailure(ip) {
  recent.push(Date.now());
  const f = failures.get(ip) || { n: 0, until: 0 };
  f.n++;
  if (f.n % 5 === 0) f.until = Date.now() + 60e3 * 2 ** (f.n / 5 - 1);
  failures.set(ip, f);
}
const clearFailures = ip => failures.delete(ip);

// ---------- settings from the desktop ----------
// patch: { enabled, pin, port, forgetDevices }
function update(patch) {
  const c = config();
  if ('pin' in patch) {
    const pin = String(patch.pin || '');
    if (pin.length < MIN_PIN) throw new Error(`The PIN needs at least ${MIN_PIN} characters.`);
    c.pinSalt = crypto.randomBytes(16).toString('hex');
    c.pinHash = hashPin(pin, c.pinSalt);
    c.tokens = []; // a new PIN signs every phone out
  }
  if ('port' in patch) {
    const port = parseInt(patch.port, 10);
    if (!(port >= 1024 && port <= 65535)) throw new Error('The port must be between 1024 and 65535.');
    c.port = port;
  }
  if (patch.forgetDevices) c.tokens = [];
  if ('enabled' in patch) {
    if (patch.enabled && !c.pinHash) throw new Error('Set a PIN first.');
    c.enabled = !!patch.enabled;
  }
  save(c);
  return c;
}

module.exports = { config, update, lanAddresses, checkPin, issueToken, authorised, setCookie, lockedFor, recordFailure, clearFailures, MIN_PIN };
