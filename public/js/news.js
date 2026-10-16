// News page: category tabs, search, time window, story list, places map.
const News = (() => {
  const state = { data: null, category: 'all', place: null, query: '', hours: 72 };
  let map, markers;

  function initMap() {
    if (map) return;
    map = L.map('news-map', { scrollWheelZoom: false }).setView([48.6, 35.5], 5);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', { attribution: 'Tiles &copy; Esri', maxZoom: 10 }).addTo(map);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}', { maxZoom: 10 }).addTo(map);
    markers = L.layerGroup().addTo(map);
    scrollZoomOnFocus(map);
  }

  async function load(force = false) {
    $('#refresh').disabled = true;
    try {
      state.data = await API.get('news', force);
      render();
    } catch (e) {
      failed($('#stories'), 'news', e);
    } finally {
      $('#refresh').disabled = false;
    }
  }

  const inWindow = () => {
    const cutoff = Date.now() - state.hours * 3600e3;
    return state.data.items.filter(i => !i.date || new Date(i.date) >= cutoff);
  };

  function matches(i) {
    if (state.category !== 'all' && !i.categories.includes(state.category)) return false;
    if (state.place && !i.places.includes(state.place)) return false;
    if (state.query) {
      const q = state.query.toLowerCase();
      if (!(i.title + ' ' + i.summary + ' ' + i.source + ' ' + i.places.join(' ')).toLowerCase().includes(q)) return false;
    }
    return true;
  }

  function render() {
    if (!state.data) return;
    const pool = inWindow();
    renderTabs(pool);
    renderStories(pool.filter(matches));
    renderPlaces(pool.filter(i => state.category === 'all' || i.categories.includes(state.category)));
  }

  function renderTabs(pool) {
    const cats = { all: 'All updates', ...state.data.categories };
    $('#tabs').innerHTML = Object.entries(cats).map(([k, label]) => {
      const n = k === 'all' ? pool.length : pool.filter(i => i.categories.includes(k)).length;
      return `<button class="tab ${state.category === k ? 'active' : ''}" data-tab="${k}">
        ${k !== 'all' ? `<span class="dot" style="background:${catColor(k)}"></span>` : ''}${esc(label)} <span class="n">${n}</span></button>`;
    }).join('');
    $('#feed-title').textContent = cats[state.category];
  }

  function renderStories(list) {
    const note = [];
    if (state.place) note.push(`in <b>${esc(state.place)}</b>`);
    if (state.query) note.push(`matching “${esc(state.query)}”`);
    $('#filter-note').innerHTML = `${list.length} stories ${note.join(' ')}` + (note.length ? ` <button id="clear">Clear filters</button>` : '');
    if (!list.length) { $('#stories').innerHTML = `<li class="empty">No stories match these filters.</li>`; return; }
    let lastDay = '';
    const labels = state.data.categories;
    $('#stories').innerHTML = list.slice(0, 400).map(i => {
      const dt = i.date ? new Date(i.date) : null;
      const day = dt ? dt.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }) : 'Undated';
      const header = day !== lastDay ? `<li class="day">${day}</li>` : '';
      lastDay = day;
      const cats = i.categories.filter(c => labels[c]).map(c =>
        `<button class="chip" data-cat="${c}"><span class="dot" style="background:${catColor(c)}"></span>${esc(labels[c])}</button>`).join('');
      const places = i.places.map(p => `<button class="chip place" data-place="${esc(p)}">📍 ${esc(p)}</button>`).join('');
      return `${header}<li class="story">
        <time>${dt ? dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}</time>
        <div>
          <h4><a href="${esc(i.link)}" target="_blank" rel="noopener noreferrer">${esc(i.title)}</a></h4>
          ${i.summary ? `<p>${esc(i.summary)}</p>` : ''}
          <div class="meta"><span class="source">${esc(i.source)}</span>${cats}${places}</div>
        </div></li>`;
    }).join('');
  }

  function renderPlaces(pool) {
    const counts = {};
    for (const i of pool) for (const p of i.places) counts[p] = (counts[p] || 0) + 1;
    const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    const max = ranked[0]?.[1] || 1;
    markers.clearLayers();
    for (const { name, lat, lng } of state.data.places) {
      const n = counts[name];
      if (!n) continue;
      const active = state.place === name;
      L.circleMarker([lat, lng], {
        radius: 5 + 18 * Math.sqrt(n / max),
        color: active ? '#ffd700' : '#d95926', weight: active ? 3 : 1.5,
        fillColor: '#d95926', fillOpacity: 0.25 + 0.4 * (n / max),
      }).bindTooltip(`<b>${esc(name)}</b><br>${n} ${n === 1 ? 'story' : 'stories'}`)
        .on('click', () => setPlace(name)).addTo(markers);
    }
    $('#hotspots').innerHTML = ranked.slice(0, 12).map(([p, n]) =>
      `<li data-place="${esc(p)}"><span>${esc(p)}</span><span class="bar" style="width:${(100 * n / max).toFixed(0)}%"></span><span class="n">${n}</span></li>`
    ).join('') || '<li class="empty">No places mentioned.</li>';
  }

  function setPlace(p) { state.place = state.place === p ? null : p; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); }

  function setCategory(c) { state.category = c; render(); }

  // events (scoped to the news page, except category chips which work anywhere)
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-tab],[data-cat],[data-place],#clear,[data-goto-cat]');
    if (!t) return;
    if (t.dataset.gotoCat) { state.category = t.dataset.gotoCat; return; } // the link's href switches page
    if (t.id === 'clear') { state.place = null; state.query = ''; $('#search').value = ''; return render(); }
    if (t.dataset.tab) return setCategory(t.dataset.tab);
    if (t.dataset.cat) { state.category = t.dataset.cat; if (location.hash !== '#news') location.hash = '#news'; else render(); return; }
    if (t.dataset.place) setPlace(t.dataset.place);
  });
  let timer;
  $('#search').addEventListener('input', e => { clearTimeout(timer); timer = setTimeout(() => { state.query = e.target.value.trim(); render(); }, 150); });
  $('#window').addEventListener('change', e => { state.hours = +e.target.value; render(); });
  $('#refresh').addEventListener('click', () => load(true));

  return {
    async show() { initMap(); setTimeout(() => map.invalidateSize(), 0); await load(); },
    reload: () => load(true),
  };
})();
