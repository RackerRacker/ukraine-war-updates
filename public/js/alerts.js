// Alerts page: air alerts now, a log of alerts and strike reports, and notification settings.
// In the desktop app the server shows notifications itself; in a browser this page shows them while it is open.
const Alerts = (() => {
  const post = (path, body) => fetch(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-UWU': '1' }, body: JSON.stringify(body || {}),
  }).then(r => r.json());
  const KIND = { air: 'Air alert', clear: 'All clear', 'strike-ua': 'Strike · Ukraine', 'strike-ru': 'Strike · Russia', test: 'Test' };
  const time = d => new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  let prefs = null;

  function renderStatus(a) {
    $('#alerts-badge').hidden = !a.active.length;
    $('#alerts-badge').textContent = a.active.length;
    if (!$('#page-alerts').classList.contains('active')) return;
    $('#alerts-active').innerHTML = !a.configured
      ? '<p class="fine">Add an alerts.in.ua token in the settings to see live air alerts.</p>'
      : a.error ? `<p class="notice error">${esc(a.error)}</p>`
      : !a.active.length ? '<p class="fine">No air alerts right now.</p>'
      : `<ul class="alert-now">${a.active.map(r => `<li><b>${esc(r.region)}</b><span>${esc(r.types.join(', '))}${r.partial ? ' · part of region' : ''}</span><time>since ${time(r.since)}</time></li>`).join('')}</ul>`;
    $('#alerts-log').innerHTML = a.log.map(e => `<li class="k-${e.kind}">
      <time>${fmtDate(e.at, { day: 'numeric', month: 'short' })} ${time(e.at)}</time>
      <span class="tag">${KIND[e.kind] || ''}</span>
      <span>${e.link ? `<a href="${esc(e.link)}" target="_blank" rel="noopener noreferrer">${esc(e.body)}</a>` : `<b>${esc(e.title)}</b> ${esc(e.body)}`}</span>
    </li>`).join('') || '<li class="empty">Nothing yet. New alerts and strike reports will appear here.</li>';
    $('#alerts-delivery').textContent = a.native
      ? 'Notifications appear on your desktop while the app is running.'
      : typeof Notification === 'undefined' ? 'This browser cannot show notifications.'
      : Notification.permission === 'granted' ? 'Notifications appear while this page is open in your browser.'
      : 'Notifications appear while this page is open. Click "Send a test notification" to allow them.';
    renderRegions(a.regions);
  }

  function renderSettings(s) {
    prefs = s.alerts;
    $('#alerts-token-state').textContent = prefs.hasToken
      ? `Token saved${prefs.tokenSource === 'environment' ? ' (from ALERTS_IN_UA_TOKEN)' : ''}.` : 'No token saved.';
    $('#alerts-token-clear').hidden = prefs.tokenSource !== 'app';
    for (const el of $('#alerts-prefs').querySelectorAll('input')) el.checked = !!prefs[el.name];
    $('#quiet-from').value = prefs.quietFrom;
    $('#quiet-to').value = prefs.quietTo;
  }

  function renderRegions(regions) {
    if (!prefs) return;
    const el = $('#alerts-regions');
    if (!el.childElementCount) el.innerHTML = regions.map(r => `<label class="check"><input type="checkbox" value="${esc(r)}">${esc(r)}</label>`).join('');
    for (const box of el.querySelectorAll('input')) box.checked = !prefs.regions.length || prefs.regions.includes(box.value);
    $('#alerts-regions-note').textContent = prefs.regions.length ? `(${prefs.regions.length} chosen)` : '(all)';
  }

  const save = async patch => { renderSettings(await post('/api/settings', patch)); refresh(); };

  $('#alerts-token-form').addEventListener('submit', async e => {
    e.preventDefault();
    const token = $('#alerts-token').value.trim();
    if (!token) return;
    $('#alerts-token').value = '';
    await save({ alertsToken: token });
    setTimeout(refresh, 3000); // first poll result
  });
  $('#alerts-token-clear').addEventListener('click', () => save({ alertsToken: '' }));
  $('#alerts-prefs').addEventListener('change', e => save({ alerts: { [e.target.name]: e.target.checked } }));
  $('#alerts-regions').addEventListener('change', () => {
    const boxes = [...$('#alerts-regions').querySelectorAll('input')];
    const on = boxes.filter(b => b.checked).map(b => b.value);
    save({ alerts: { regions: on.length === boxes.length ? [] : on } });
  });
  for (const id of ['#quiet-from', '#quiet-to']) $(id).addEventListener('change', () => save({ alerts: { quietFrom: $('#quiet-from').value, quietTo: $('#quiet-to').value } }));
  $('#alerts-test').addEventListener('click', async () => {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') await Notification.requestPermission();
    await post('/api/alerts/test');
    refresh();
  });

  // ---------- background polling and browser notifications ----------
  let lastId = null;
  async function refresh() {
    try {
      const a = await fetch('/api/alerts').then(r => r.json());
      if (!a.native && lastId != null && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        const fresh = a.log.filter(e => e.id > lastId && e.notify).reverse();
        for (const e of fresh.slice(0, 3)) {
          const n = new Notification(e.title, { body: e.body, tag: 'uwu-' + e.id });
          if (e.link) n.onclick = () => window.open(e.link, '_blank', 'noopener');
        }
        if (fresh.length > 3) new Notification(`${fresh.length - 3} more alerts`, { body: 'See the Alerts page.' });
      }
      lastId = a.log[0]?.id ?? 0;
      renderStatus(a);
      return a;
    } catch { /* server unreachable: the header already says so */ }
  }
  refresh();
  setInterval(refresh, 30e3);

  async function show() {
    renderSettings(await post('/api/settings', {})); // an empty update returns the current settings
    await refresh();
  }

  return { show };
})();
