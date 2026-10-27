// Ukraine War Updates — local dashboard server.
// Run: node server.js   then open http://localhost:3000
// The desktop app (electron/main.js) calls start() instead.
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

const HOST = '127.0.0.1'; // local only: the server can hold an API key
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
  '/api/alerts': async () => alerts.status(),
};

const postRoutes = {
  '/api/briefing/generate': () => briefing.regenerate(),
  '/api/alerts/test': async () => alerts.test(),
  '/api/settings': body => {
    const s = settings.update(body);
    if ('apiKey' in body || 'writer' in body) { briefing.clearError(); briefing.autoStart(); } // first-time setup gets today's briefing
    if ('alertsToken' in body) alerts.startPolling();
    return s;
  },
};

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };

function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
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

async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');

  if (req.method === 'POST') {
    const route = postRoutes[url.pathname];
    if (!route) return send(res, 404, { error: 'Not found' });
    // Block other websites from driving this local server: require our custom header
    // (forces a CORS preflight we never answer) and a same-host Origin when one is sent.
    const origin = req.headers.origin;
    if (req.headers['x-uwu'] !== '1' || (origin && new URL(origin).host !== req.headers.host)) return send(res, 403, { error: 'Forbidden' });
    try { return send(res, 200, await route(await readBody(req))); }
    catch (e) { return send(res, 400, { error: e.message }); }
  }

  const route = routes[url.pathname];
  if (route) {
    try { return send(res, 200, await route(url.searchParams)); }
    catch (e) { return send(res, 502, { error: e.message }); }
  }
  const file = path.join(PUBLIC, url.pathname === '/' ? 'index.html' : path.normalize(url.pathname));
  if (!file.startsWith(PUBLIC)) return send(res, 403, 'Forbidden', 'text/plain');
  fs.readFile(file, (err, data) => err ? send(res, 404, 'Not found', 'text/plain') : send(res, 200, data, MIME[path.extname(file)] || 'application/octet-stream'));
}

// Starts the server; resolves with the port actually used (pass 0 for any free port).
function start(port = 3000) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(handle);
    server.on('error', reject);
    server.listen(port, HOST, () => {
      const actual = server.address().port;
      console.log(`Ukraine War Updates running at http://localhost:${actual}`);
      // Warm every cache and keep data fresh. Once the caches are warm, write today's briefing if
      // there isn't one yet: this is the only automatic run, so it happens once a day, at app start.
      const warm = [getNews, getFront, getLosses, getHumanitarian].map(fn => fn().catch(e => console.error(e.message)));
      Promise.all(warm).then(() => briefing.autoStart());
      // News is checked for new strike reports each time it refreshes.
      const newsAlerts = () => getNews().then(n => {
        alerts.checkNews(n);
        if (n.cached) setTimeout(newsAlerts, 30e3); // live news is still loading
      }).catch(() => {});
      warm[0].then(newsAlerts);
      setInterval(newsAlerts, 10 * 60e3);
      alerts.startPolling();
      setInterval(() => getFront().catch(() => {}), 30 * 60e3);
      resolve(actual);
    });
  });
}

module.exports = { start };

if (require.main === module) start(+process.env.PORT || 3000);
