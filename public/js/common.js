// Shared helpers used by every page.
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => n == null || isNaN(n) ? '—' : Number(n).toLocaleString('en-US');
const fmtCompact = n => n == null ? '—' : Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(n);
const fmtMoney = n => n == null ? '—' : '$' + fmtCompact(n);
const catColor = c => `var(--c-${c}, var(--c-general))`;
const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function fmtDate(d, opts = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!d) return '';
  // accept "2026-05", "2026-05-11" or full ISO
  const date = /^\d{4}-\d{2}$/.test(d) ? new Date(d + '-15') : new Date(d);
  if (/^\d{4}-\d{2}$/.test(d)) return date.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
  return date.toLocaleDateString('en-GB', opts);
}
function ago(d) {
  const s = (Date.now() - new Date(d)) / 1000;
  if (s < 3600) return Math.max(1, Math.round(s / 60)) + ' min ago';
  if (s < 86400) return Math.round(s / 3600) + ' h ago';
  return Math.round(s / 86400) + ' d ago';
}

// ---------- API with in-page cache ----------
const API = {
  cache: {},
  get(name, force = false) {
    if (!force && this.cache[name]) return this.cache[name];
    const p = fetch('/api/' + name + (force ? '?force=1' : '')).then(async r => {
      if (r.status === 401) location.replace('/login.html'); // a phone whose sign-in was revoked
      const j = await r.json();
      if (j && j.error && Object.keys(j).length === 1) throw new Error(j.error);
      if (r.headers.get('X-UWU-Offline') && j && typeof j === 'object') j.offlineCopy = true; // saved copy from the phone app
      return j;
    });
    this.cache[name] = p.catch(e => { delete this.cache[name]; throw e; });
    return this.cache[name];
  },
};

// ---------- reusable fragments ----------
function tile({ label, value, delta = '', src = '', url = '' }) {
  return `<div class="tile">
    <span class="label">${esc(label)}</span>
    <span class="value">${value}</span>
    ${delta ? `<span class="delta">${delta}</span>` : ''}
    ${src ? `<span class="src">${url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(src)}</a>` : esc(src)}</span>` : ''}
  </div>`;
}

function storyMeta(i, labels) {
  const cats = (i.categories || []).filter(c => labels?.[c]).map(c =>
    `<button class="chip" data-cat="${c}"><span class="dot" style="background:${catColor(c)}"></span>${esc(labels[c])}</button>`).join('');
  return `<div class="meta"><span class="source">${esc(i.source)}</span>${i.date ? `<span class="source">· ${ago(i.date)}</span>` : ''}${cats}</div>`;
}

function miniStories(el, items, labels, n = 10) {
  el.innerHTML = items.slice(0, n).map(i => `<li>
    <a href="${esc(i.link)}" target="_blank" rel="noopener noreferrer">${esc(i.title)}</a>
    ${storyMeta(i, labels)}</li>`).join('') || '<li class="empty">Nothing yet.</li>';
}

function failed(el, what, e) {
  el.innerHTML = `<p class="fine">Couldn't load ${esc(what)}${e ? ': ' + esc(e.message) : ''}.</p>`;
}

// ---------- charts ----------
Chart.defaults.color = '#8b98a8';
Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
Chart.defaults.font.size = 12;
Chart.defaults.borderColor = '#222a35';
Chart.defaults.maintainAspectRatio = false;
Chart.defaults.plugins.legend.labels.boxWidth = 12;
Chart.defaults.plugins.legend.labels.boxHeight = 12;
Chart.defaults.plugins.tooltip.backgroundColor = '#1c232d';
Chart.defaults.plugins.tooltip.borderColor = '#2a3340';
Chart.defaults.plugins.tooltip.borderWidth = 1;
Chart.defaults.plugins.tooltip.titleColor = '#e6edf3';
Chart.defaults.plugins.tooltip.bodyColor = '#b5c0cc';
Chart.defaults.plugins.tooltip.padding = 10;
Chart.defaults.elements.bar.borderRadius = 4;
Chart.defaults.elements.line.borderWidth = 2;
Chart.defaults.elements.point.radius = 0;
Chart.defaults.elements.point.hoverRadius = 5;

const charts = {};
function chart(id, config) {
  charts[id]?.destroy();
  const opts = config.options ||= {};
  opts.interaction ||= { mode: 'index', intersect: false };
  opts.scales ||= {};
  for (const ax of Object.values(opts.scales)) {
    ax.grid ||= {};
    ax.grid.drawTicks = false;
    ax.border = { display: false };
    ax.ticks ||= {};
    ax.ticks.padding ??= 6;
  }
  charts[id] = new Chart(document.getElementById(id), config);
  return charts[id];
}
const monthLabel = m => new Date(m + '-15').toLocaleDateString('en-GB', { month: 'short', year: '2-digit' });

// Maps only zoom on scroll after being clicked, so scrolling the page doesn't hijack them.
function scrollZoomOnFocus(map) {
  map.on('click focus', () => map.scrollWheelZoom.enable());
  map.on('mouseout blur', () => map.scrollWheelZoom.disable());
}

// Occupied-area line on a true time axis (snapshots are monthly, then weekly, so a category axis would distort time).
function areaChart(id, history) {
  const pts = history.map(h => ({ x: Date.parse(h.date), y: h.occupiedKm2 }));
  chart(id, {
    type: 'line',
    data: { datasets: [{ label: 'Occupied km²', data: pts, borderColor: css('--series-2'), backgroundColor: 'rgba(217,89,38,.12)', fill: true, tension: .2 }] },
    options: {
      plugins: { legend: { display: false }, tooltip: { callbacks: { title: c => fmtDate(new Date(c[0].parsed.x).toISOString()), label: c => `${fmt(c.parsed.y)} km² · ${(100 * c.parsed.y / 603628).toFixed(2)}% of Ukraine` } } },
      scales: {
        x: { type: 'linear', min: pts[0]?.x, max: pts.at(-1)?.x, grid: { display: false }, ticks: { maxTicksLimit: 8, callback: v => new Date(v).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' }) } },
        y: { ticks: { callback: v => fmtCompact(v) } },
      },
    },
  });
}
