// Daily Briefing page: shows Claude's situation report, past briefings, and API-key settings.
const Briefing = (() => {
  let poll = null, selected = null;

  const post = (path, body) => fetch(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-UWU': '1' }, body: JSON.stringify(body || {}),
  }).then(r => r.json());

  const render = md => DOMPurify.sanitize(marked.parse(md), { ADD_ATTR: ['target'] })
    .replace(/<a /g, '<a target="_blank" rel="noopener" ');

  function dateLabel(d) { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); }

  function renderSettings(s) {
    $('#key-state').textContent = s.hasKey
      ? `Key set (${s.keyHint})${s.keySource === 'environment' ? ' from the ANTHROPIC_API_KEY environment variable' : s.encrypted ? ', encrypted' : ''}.`
      : 'No key set yet.';
    $('#key-clear').hidden = s.keySource !== 'app';
    $('#auto-daily').checked = s.autoDaily;
    for (const r of document.querySelectorAll('#writer input')) r.checked = r.value === s.writer;
    $('#writer-state').textContent = s.activeWriter === 'cli' ? 'Using Claude Code on this computer.'
      : s.activeWriter === 'api' ? 'Using your Anthropic API key.'
      : s.writer === 'cli' ? 'Claude Code wasn’t found. Install it from claude.com/code and sign in, then reopen the app.'
      : s.writer === 'api' ? 'Add an API key below.'
      : 'Add an API key below, or install Claude Code.';
  }

  async function load() {
    clearTimeout(poll);
    let st;
    try { st = await fetch('/api/briefing' + (selected ? '?date=' + selected : '')).then(r => r.json()); }
    catch (e) { return failed($('#brief-status'), 'the briefing', e); }

    renderSettings(st.settings);
    $('#brief-date').innerHTML = st.dates.map(d => `<option value="${d}" ${d === (st.briefing?.date) ? 'selected' : ''}>${d === st.today ? 'Today' : dateLabel(d)}</option>`).join('');
    $('#brief-date').hidden = st.dates.length < 2;
    $('#brief-regen').disabled = st.generating || !st.settings.activeWriter;

    const b = st.briefing;
    const status = [];
    if (st.generating) status.push(`<div class="notice"><span class="spinner"></span> Claude is writing ${b?.date === st.today ? 'an updated' : "today's"} briefing. This usually takes 1–3 minutes.</div>`);
    if (st.error) status.push(`<div class="notice error">${esc(st.error)}</div>`);
    if (!st.settings.activeWriter && !b) status.push(`<div class="notice">Add an Anthropic API key or install Claude Code (see <b>Briefing settings</b>) to get an AI-written daily briefing.</div>`);
    else if (b && b.date !== st.today && !st.generating && !selected) status.push(`<div class="notice">This is the briefing from ${dateLabel(b.date)}. Click Regenerate to write today’s${st.settings.autoDaily ? ', or it will be written next time the app opens' : ''}.</div>`);
    $('#brief-status').innerHTML = status.join('');

    if (b) {
      $('#brief-title').textContent = b.date === st.today ? `Daily Briefing · ${dateLabel(b.date)}` : `Briefing · ${dateLabel(b.date)}`;
      $('#brief-meta').textContent = `Written by ${b.model}${b.writer === 'cli' ? ' via Claude Code' : ''} at ${new Date(b.generatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} from ${b.headlineCount} headlines and the live data in this app${b.previousDate ? `, following on from the ${fmtDate(b.previousDate, { day: 'numeric', month: 'short' })} briefing` : ''}. AI-generated: check important claims against the sources.`;
      $('#brief-body').innerHTML = render(b.markdown);
    } else {
      $('#brief-title').textContent = 'Daily Briefing';
      $('#brief-meta').textContent = '';
      $('#brief-body').innerHTML = '';
    }
    if (st.generating) poll = setTimeout(load, 5000);
    return st;
  }

  $('#brief-date').addEventListener('change', e => { selected = e.target.value; load(); });
  $('#brief-regen').addEventListener('click', async () => {
    $('#brief-regen').disabled = true;
    selected = null;
    await post('/api/briefing/generate');
    load();
  });
  $('#key-form').addEventListener('submit', async e => {
    e.preventDefault();
    const key = $('#api-key').value.trim();
    if (!key) return;
    const s = await post('/api/settings', { apiKey: key });
    $('#api-key').value = '';
    renderSettings(s);
    load(); // the server starts today's briefing if there isn't one yet
  });
  $('#writer').addEventListener('change', async e => { renderSettings(await post('/api/settings', { writer: e.target.value })); load(); });
  $('#key-clear').addEventListener('click', async () => { renderSettings(await post('/api/settings', { apiKey: '' })); load(); });
  $('#auto-daily').addEventListener('change', async e => renderSettings(await post('/api/settings', { autoDaily: e.target.checked })));

  // Overview teaser: the "Bottom line" section of today's (or the latest) briefing.
  async function teaser() {
    try {
      const st = await fetch('/api/briefing').then(r => r.json());
      const md = st.briefing?.markdown;
      if (!md) return;
      const m = md.match(/## Bottom line\s*([\s\S]*?)(?=\n## |$)/i);
      $('#ov-brief-body').innerHTML = render(m ? m[1] : md.split('\n## ')[0]);
      $('#ov-brief').hidden = false;
    } catch { /* briefing is optional */ }
  }

  return { show: async () => { selected = null; await load(); }, teaser };
})();
