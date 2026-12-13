// Phone web app support: service worker, phone-only adjustments, and the "Use on your phone" page.
const PWA = (() => {
  const isElectron = /Electron/.test(navigator.userAgent);
  // Service workers need HTTPS (or localhost). Over plain http on the home network the app still works, just not offline.
  const reg = !isElectron && 'serviceWorker' in navigator && window.isSecureContext
    ? navigator.serviceWorker.register('/sw.js').catch(e => { console.warn('Service worker:', e.message); return null; })
    : Promise.resolve(null);

  // On a phone, the API key and alerts token can only be changed on the computer.
  const client = fetch('/api/client').then(r => r.ok ? r.json() : { remote: false }).catch(() => ({ remote: false }));
  client.then(c => document.body.classList.toggle('remote', !!c.remote));

  // Android only shows notifications through the service worker; desktop browsers allow either.
  async function notify(title, { body = '', tag, link } = {}) {
    const r = await reg;
    if (r) return r.showNotification(title, { body, tag, icon: '/icon-192.png', badge: '/icon-192.png', data: { link } });
    try {
      const n = new Notification(title, { body, tag });
      if (link) n.onclick = () => window.open(link, '_blank', 'noopener');
    } catch { /* this browser only allows service-worker notifications */ }
  }

  return { notify, client };
})();

// "Use on your phone" page, on the computer running the app.
const Phone = (() => {
  const post = body => fetch('/api/phone', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-UWU': '1' }, body: JSON.stringify(body),
  }).then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error); return j; });

  function render(s) {
    $('#phone-enabled').checked = s.enabled;
    $('#phone-enabled').disabled = !s.hasPin;
    $('#phone-port').value = s.port;
    $('#phone-pin-state').textContent = s.hasPin ? `PIN set. ${s.devices ? `${s.devices} phone${s.devices > 1 ? 's' : ''} signed in.` : 'No phones signed in yet.'}` : `No PIN yet. Choose one of at least ${s.minPin} characters.`;
    $('#phone-forget').hidden = !s.devices;
    const st = $('#phone-status');
    if (s.error) st.innerHTML = `<p class="notice error">${esc(s.error)}</p>`;
    else if (!s.enabled) st.innerHTML = '<p class="fine">Phone access is off.</p>';
    else if (!s.urls.length) st.innerHTML = '<p class="notice error">This computer isn\'t connected to a network.</p>';
    else st.innerHTML = `<p class="field-label">On your phone, open:</p><ul class="phone-urls">${s.urls.map(u =>
      `<li><code>${esc(u.url)}</code> <span class="fine">${esc(u.name)}</span></li>`).join('')}</ul>`;
  }

  async function act(body, msgEl) {
    if (msgEl) msgEl.textContent = '';
    try { render(await post(body)); return true; }
    catch (e) { if (msgEl) msgEl.textContent = e.message; else alert(e.message); return false; }
  }

  $('#phone-pin-form').addEventListener('submit', async e => {
    e.preventDefault();
    if (await act({ pin: $('#phone-pin').value }, $('#phone-pin-msg'))) $('#phone-pin').value = '';
  });
  $('#phone-enabled').addEventListener('change', e => act({ enabled: e.target.checked }, $('#phone-pin-msg')));
  $('#phone-port').addEventListener('change', e => act({ port: e.target.value }, $('#phone-pin-msg')));
  $('#phone-forget').addEventListener('click', () => confirm('Sign out every phone? They will need the PIN again.') && act({ forgetDevices: true }));

  async function show() {
    if ((await PWA.client).remote) return;
    render(await fetch('/api/phone').then(r => r.json()));
  }
  return { show };
})();
