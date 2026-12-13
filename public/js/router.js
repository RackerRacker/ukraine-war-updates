// Hash-based page switching, header status, sources page, and periodic refresh.
const PAGES = {
  overview: { show: () => { Briefing.teaser(); return Overview.show(); } }, briefing: Briefing, news: News, front: Front, alerts: Alerts, losses: Losses, humanitarian: Humanitarian, justice: Justice, phone: Phone,
  sources: { async show() {
    API.get('estimates').then(e => { $('#est-reviewed').textContent = fmtDate(e.lastReviewed); });
    const n = await API.get('news');
    $('#sources').innerHTML = n.sources.map(s =>
      `<li class="${s.ok ? 'ok' : 'bad'}" title="${esc(s.error || '')}">${esc(s.name)} <span class="c">${s.ok ? s.count + ' items' : 'offline'}</span></li>`).join('');
  } },
};

function route() {
  const name = location.hash.slice(1) in PAGES ? location.hash.slice(1) : 'overview';
  document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.id === 'page-' + name));
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + name));
  document.querySelector('#nav a.active')?.scrollIntoView({ block: 'nearest', inline: 'center' }); // narrow screens: keep the current tab visible
  window.scrollTo(0, 0);
  PAGES[name].show().catch(e => console.error(e));
}

async function headerStatus() {
  try {
    const n = await API.get('news');
    const ok = n.sources.filter(s => s.ok).length;
    const d = new Date(n.updated);
    const when = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + (Date.now() - d > 20 * 3600e3 ? ' ' + fmtDate(n.updated, { day: 'numeric', month: 'short' }) : '');
    $('#updated').textContent = n.offlineCopy ? `Offline · showing what was saved at ${when}`
      : n.stale ? `Offline · showing news saved at ${when}`
      : n.cached ? `Refreshing… showing news saved at ${when}`
      : `Live · news updated ${when} · ${ok}/${n.sources.length} feeds online`;
    document.querySelector('.live').classList.toggle('off', !!(n.offlineCopy || n.stale));
    if (n.cached) setTimeout(() => { delete API.cache.news; headerStatus(); }, 20e3); // pick up the fresh copy
  } catch {
    document.querySelector('.live').classList.add('off');
    $('#updated').textContent = 'Could not reach the server. Is it still running?';
  }
}

window.addEventListener('hashchange', route);
route();
headerStatus();

// Pick up the server's background refreshes every 5 minutes.
setInterval(() => {
  API.cache = {};
  headerStatus();
  const name = location.hash.slice(1) in PAGES ? location.hash.slice(1) : 'overview';
  PAGES[name].show().catch(() => {});
}, 5 * 60e3);
