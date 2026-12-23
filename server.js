// Ukraine War Updates — dashboard server.
// Run: node server.js   then open http://localhost:3000
// The desktop app (electron/main.js) calls start() instead.
// Server mode (UWU_SERVER=1, as in the Docker image): listens on every interface, and every browser
// signs in with the PIN in UWU_PIN. Secrets come from the environment and can't be changed from a browser.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { getNews } = require('./lib/news');
const { getFront, getFrontGeo } = require('./lib/deepstate');
const { getLosses } = require('./lib/losses');
const { getHumanitarian } = require('./lib/humanitarian');
const briefing = require('./lib/briefing');
const settings = require('./lib/settings');
const alerts = require('./lib/alerts');
const phone = require('./lib/phone');
const summary = require('./lib/summary');

const SERVER_MODE = process.env.UWU_SERVER === '1';
// Desktop/local: 127.0.0.1 only, since the server can hold an API key; phones use a separate, PIN-protected listener.
const HOST = SERVER_MODE ? process.env.HOST || '0.0.0.0' : '127.0.0.1';
const PUBLIC = path.join(__dirname, 'public');
const ESTIMATES = path.join(__dirname, 'data', 'estimates.json');

const routes = {
  '/api/news': q => getNews(q.has('force')),
  '/api/front': q => getFront(q.has('force')),
  '/api/front/geojson': q => getFrontGeo(Math.max(0, parseInt(q.get('days'), 10) || 0)),
  '/api/losses': q => getLosses(q.has('force')),
  '/api/humanitarian': q => getHumanitarian(q.has('force')),
  '/api/estimates': async () => JSON.parse(fs.readFileSync(ESTIMATES, 'utf8')), // re-read so edits show without restart
  '/api/briefing': async q => briefing.status(q.get('date')),
  // A phone shows alerts itself: the desktop's native notifications don't reach it.
  '/api/alerts': async (q, ctx) => ({ ...alerts.status(), ...(ctx.remote && { native: false }) }),
  '/api/summary': () => summary.getSummary(),
  '/api/client': async (q, ctx) => ({ remote: ctx.remote }),
  '/api/phone': async (q, ctx) => { if (ctx.remote) throw forbidden(); return phoneStatus(); },
};

const forbidden = (msg = SERVER_MODE ? "This is set in the server's .env file." : 'This can only be changed on the computer running the app.') => Object.assign(new Error(msg), { code: 403 });

const postRoutes = {
  '/api/briefing/generate': () => briefing.regenerate(),
  '/api/alerts/test': async (body, ctx) => ({ ...alerts.test(), ...(ctx.remote && { native: false }) }),
  '/api/settings': (body, ctx) => {
    if (ctx.remote && ('apiKey' in body || 'alertsToken' in body)) throw forbidden();
    const s = settings.update(body);
    if (['apiKey', 'writer', 'autoDaily', 'dailyTime'].some(k => k in body)) briefing.scheduleChanged(); // runs now if today's is due
    if ('alertsToken' in body) alerts.startPolling();
    return s;
  },
  '/api/phone': async (body, ctx) => {
    if (ctx.remote) throw forbidden();
    phone.update(body);
    await syncPhoneServer();
    return phoneStatus();
  },
};

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

function send(res, code, body, type = 'application/json; charset=utf-8', headers = {}) {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > 1e5) req.destroy(); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

// Block other websites from driving the server: require our custom header
// (forces a CORS preflight we never answer) and a same-host Origin when one is sent.
function sameSite(req) {
  const origin = req.headers.origin;
  try { return req.headers['x-uwu'] === '1' && (!origin || new URL(origin).host === req.headers.host); } catch { return false; }
}

function serveFile(res, pathname, code = 200) {
  const file = path.join(PUBLIC, pathname === '/' ? 'index.html' : path.normalize(pathname));
  if (!file.startsWith(PUBLIC)) return send(res, 403, 'Forbidden', 'text/plain');
  fs.readFile(file, (err, data) => err ? send(res, 404, 'Not found', 'text/plain') : send(res, code, data, MIME[path.extname(file)] || 'application/octet-stream'));
}

// ctx.remote: the request came in on the phone listener.
async function handle(req, res, ctx = { remote: false }) {
  const url = new URL(req.url, 'http://localhost');

  if (req.method === 'POST') {
    const route = postRoutes[url.pathname];
    if (!route) return send(res, 404, { error: 'Not found' });
    if (!sameSite(req)) return send(res, 403, { error: 'Forbidden' });
    try { return send(res, 200, await route(await readBody(req), ctx)); }
    catch (e) { return send(res, e.code === 403 ? 403 : 400, { error: e.message }); }
  }

  const route = routes[url.pathname];
  if (route) {
    try { return send(res, 200, await route(url.searchParams, ctx)); }
    catch (e) { return send(res, e.code === 403 ? 403 : 502, { error: e.message }); }
  }
  serveFile(res, url.pathname);
}

// ---------- phone listener ----------
// Files a phone may load before it has signed in: the sign-in page and what "Add to home screen" needs.
const PHONE_PUBLIC = new Set(['/healthz', '/login.html', '/sw.js', '/styles.css', '/manifest.webmanifest', '/icon.png', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png', '/apple-touch-icon.png']);

async function handlePhone(req, res) {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/login' && req.method === 'POST') {
    if (!sameSite(req)) return send(res, 403, { error: 'Forbidden' });
    const ip = req.socket.remoteAddress;
    const wait = phone.lockedFor(ip);
    if (wait) return send(res, 429, { error: `Too many wrong PINs. Try again in ${wait > 90 ? Math.ceil(wait / 60) + ' minutes' : wait + ' seconds'}.` });
    let body;
    try { body = await readBody(req); } catch { return send(res, 400, { error: 'Bad request' }); }
    if (!phone.checkPin(body.pin)) { phone.recordFailure(ip); return send(res, 401, { error: 'Wrong PIN.' }); }
    phone.clearFailures(ip);
    return send(res, 200, { ok: true }, undefined, { 'Set-Cookie': phone.setCookie(phone.issueToken()) });
  }
  if (url.pathname === '/healthz') return send(res, 200, { ok: true });
  // Another app (such as WorldNews) may read the summary, and only that, with its own key.
  const byKey = req.method === 'GET' && url.pathname === '/api/summary' && summary.authorised(req);
  if (byKey || phone.authorised(req)) return handle(req, res, { remote: true });
  if (PHONE_PUBLIC.has(url.pathname)) return serveFile(res, url.pathname);
  if (url.pathname.startsWith('/api/')) return send(res, 401, { error: 'Sign in with the PIN first.' });
  serveFile(res, '/login.html', 401); // 401 so the service worker never caches it as the app
}

let phoneServer = null, phoneError = null;

function stopPhoneServer() {
  if (!phoneServer) return Promise.resolve();
  const s = phoneServer;
  phoneServer = null;
  return new Promise(resolve => { s.close(() => resolve()); s.closeAllConnections?.(); });
}

// Starts, stops or moves the phone listener to match the saved settings.
async function syncPhoneServer() {
  const c = phone.config();
  if (phoneServer && (!c.enabled || phoneServer.address()?.port !== c.port)) await stopPhoneServer();
  phoneError = null;
  if (!c.enabled || phoneServer) return;
  await new Promise(resolve => {
    const s = http.createServer(handlePhone);
    s.on('error', e => {
      phoneError = e.code === 'EADDRINUSE' ? `Port ${c.port} is already in use. Choose another port.` : e.message;
      if (phoneServer === s) phoneServer = null;
      resolve();
    });
    s.listen(c.port, '0.0.0.0', () => {
      phoneServer = s;
      console.log(`Phone access on port ${c.port}: ${phone.lanAddresses().map(a => `http://${a.address}:${c.port}`).join(', ')}`);
      resolve();
    });
  });
}

function phoneStatus() {
  const c = phone.config();
  return {
    enabled: c.enabled, port: c.port, hasPin: !!c.pinHash, devices: c.tokens.length, minPin: phone.MIN_PIN,
    running: !!phoneServer, error: phoneError,
    urls: phone.lanAddresses().map(a => ({ name: a.name, url: `http://${a.address}:${c.port}` })),
  };
}

// Starts the server; resolves with the port actually used (pass 0 for any free port).
function start(port = 3000) {
  if (SERVER_MODE) {
    const pin = process.env.UWU_PIN || '';
    if (pin.length < phone.MIN_PIN) {
      console.error(`Server mode needs UWU_PIN set to a PIN of at least ${phone.MIN_PIN} characters.`);
      process.exit(1);
    }
    if (!phone.checkPin(pin)) phone.update({ pin }); // a changed PIN signs out every device
  }
  return new Promise((resolve, reject) => {
    const server = http.createServer(SERVER_MODE ? handlePhone : (req, res) => handle(req, res));
    server.on('error', reject);
    server.listen(port, HOST, () => {
      const actual = server.address().port;
      console.log(SERVER_MODE ? `Ukraine War Updates server listening on ${HOST}:${actual} (PIN sign-in, time zone ${Intl.DateTimeFormat().resolvedOptions().timeZone})`
        : `Ukraine War Updates running at http://localhost:${actual}`);
      // Warm every cache and keep data fresh. Once the caches are warm, start the daily briefing schedule.
      const warm = [getNews, getFront, getLosses, getHumanitarian].map(fn => fn().catch(e => console.error(e.message)));
      Promise.all(warm).then(() => briefing.startSchedule());
      // News is checked for new strike reports each time it refreshes.
      const newsAlerts = () => getNews().then(n => {
        alerts.checkNews(n);
        if (n.cached) setTimeout(newsAlerts, 30e3); // live news is still loading
      }).catch(() => {});
      warm[0].then(newsAlerts);
      setInterval(newsAlerts, 10 * 60e3);
      alerts.startPolling();
      setInterval(() => getFront().catch(() => {}), 30 * 60e3);
      if (!SERVER_MODE) syncPhoneServer().catch(e => console.error(e.message)); // in server mode every connection is already remote
      resolve(actual);
    });
  });
}

module.exports = { start };

if (require.main === module) start(+process.env.PORT || 3000);
