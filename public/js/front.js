// Front Line page: DeepState map, daily change log, occupied-area history.
const Front = (() => {
  let map, layers = {}, changeLayer, compareLayer;
  const KINDS = {
    occupied: { label: 'Occupied since 2022', color: '--occupied', opacity: .45, on: true },
    'occupied-pre2022': { label: 'Occupied before 2022', color: '--occupied-pre', opacity: .5, on: true },
    contested: { label: 'Contested / unclear', color: '--contested', opacity: .45, on: true },
    liberated: { label: 'Liberated by Ukraine', color: '--liberated', opacity: .25, on: false },
  };

  async function initMap() {
    if (map) return;
    map = L.map('front-map', { preferCanvas: true, scrollWheelZoom: false }).setView([48.3, 36.2], 7);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', { attribution: 'Tiles &copy; Esri · Front line &copy; <a href="https://deepstatemap.live">DeepStateMap</a>', maxZoom: 13 }).addTo(map);
    const labels = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}', { maxZoom: 13, pane: 'shadowPane' });
    labels.addTo(map);
    changeLayer = L.layerGroup().addTo(map);
    scrollZoomOnFocus(map);

    const geo = await API.get('front/geojson');
    for (const [kind, k] of Object.entries(KINDS)) {
      const color = css(k.color);
      layers[kind] = L.geoJSON({ type: 'FeatureCollection', features: geo.features.filter(f => f.properties.kind === kind) }, {
        style: { color, weight: 1, fillColor: color, fillOpacity: k.opacity, opacity: .9 },
        interactive: false,
      });
      if (k.on) layers[kind].addTo(map);
    }
    $('#front-legend').innerHTML = Object.entries(KINDS).map(([kind, k]) =>
      `<label><input type="checkbox" data-layer="${kind}" ${k.on ? 'checked' : ''}><span class="sw" style="background:${css(k.color)}"></span>${k.label}</label>`).join('') +
      `<label><input type="checkbox" data-layer="changes" checked><span class="sw" style="background:#ffd700;border-radius:50%"></span>Recent changes</label>`;
    $('#front-legend').addEventListener('change', e => {
      const kind = e.target.dataset.layer;
      const layer = kind === 'changes' ? changeLayer : layers[kind];
      e.target.checked ? layer.addTo(map) : map.removeLayer(layer);
    });
    $('#front-compare').addEventListener('change', e => compare(+e.target.value));
  }

  // Outline of the occupied area N days ago, drawn over today's map: red outside the line is new
  // Russian gains; dashed line with no red inside it is ground Ukraine has regained.
  async function compare(days) {
    compareLayer?.remove();
    compareLayer = null;
    const note = $('#front-compare-note');
    note.textContent = '';
    if (!days) return;
    note.textContent = 'Loading snapshot…';
    try {
      const [past, front] = await Promise.all([API.get('front/geojson?days=' + days), API.get('front')]);
      if (+$('#front-compare').value !== days) return; // changed again while loading
      compareLayer = L.geoJSON(past, {
        style: { color: css('--compare'), weight: 2, dashArray: '5 5', fill: false, opacity: .95 },
        interactive: false,
      }).addTo(map);
      const d = front.occupiedKm2 - past.occupiedKm2;
      note.innerHTML = `<span class="sw dashed"></span> Occupied on ${esc(fmtDate(past.date))}. Net change since: <b>${d > 0 ? '+' : d < 0 ? '−' : '±'}${fmt(Math.abs(d))} km²</b> ${d > 0 ? '(Russian gains)' : d < 0 ? '(Ukrainian gains)' : ''}`;
    } catch (e) {
      note.textContent = "Couldn't load that snapshot: " + e.message;
    }
  }

  function monthlyDeltas(history) {
    const byMonth = new Map();
    for (const h of history) byMonth.set(h.date.slice(0, 7), h); // last snapshot in each month
    const months = [...byMonth.entries()];
    return months.slice(1).map(([m, h], i) => ({ month: m, delta: h.occupiedKm2 - months[i][1].occupiedKm2 }));
  }

  function renderCharts(front) {
    const h = front.history;
    if (!h.length) return;
    areaChart('front-area-chart', h);
    const d = monthlyDeltas(h);
    chart('front-delta-chart', {
      type: 'bar',
      data: {
        labels: d.map(x => x.month),
        datasets: [{ label: 'Net change', data: d.map(x => x.delta), backgroundColor: d.map(x => x.delta >= 0 ? css('--series-2') : css('--series-1')), maxBarThickness: 18 }],
      },
      options: {
        plugins: { legend: { display: false }, tooltip: { callbacks: { title: c => monthLabel(c[0].label), label: c => c.parsed.y >= 0 ? `Russia gained ${fmt(c.parsed.y)} km²` : `Ukraine regained ${fmt(-c.parsed.y)} km²` } } },
        scales: { x: { ticks: { maxTicksLimit: 10, callback(v) { return monthLabel(this.getLabelForValue(v)); } }, grid: { display: false } }, y: { ticks: { callback: v => fmt(v) } } },
      },
    });
  }

  async function show() {
    try {
      await initMap();
      setTimeout(() => map.invalidateSize(), 0);
      const front = await API.get('front');
      const change = days => {
        const target = Date.now() - days * 86400e3;
        const p = front.history.reduce((b, c) => !b || Math.abs(Date.parse(c.date) - target) < Math.abs(Date.parse(b.date) - target) ? c : b, null);
        return p && Math.abs(Date.parse(p.date) - target) < 10 * 86400e3 ? front.occupiedKm2 - p.occupiedKm2 : null;
      };
      const s = n => n == null ? '—' : (n >= 0 ? '+' : '−') + fmt(Math.abs(n)) + ' km²';
      $('#front-tiles').innerHTML = [
        { label: 'Occupied by Russia', value: fmt(front.occupiedKm2) + ' km²', delta: `${front.pct}% of Ukraine, incl. Crimea`, src: `DeepState · updated ${fmtDate(front.updated)}`, url: 'https://deepstatemap.live' },
        { label: 'Change, last 7 days', value: s(change(7)), delta: 'net, all fronts' },
        { label: 'Change, last 30 days', value: s(change(30)), delta: 'net, all fronts' },
        { label: 'Change, last 12 months', value: s(change(365)), delta: 'net, all fronts' },
        { label: 'Contested / grey zone', value: fmt(front.contestedKm2) + ' km²', delta: 'status unclear' },
      ].map(tile).join('');

      // change log + markers for the last 14 days
      changeLayer.clearLayers();
      const cutoff = Date.now() - 14 * 86400e3;
      $('#front-changes').innerHTML = front.changes.map((c, i) => {
        const has = c.places.length > 0;
        if (has && Date.parse(c.date) >= cutoff) for (const p of c.places) {
          L.circleMarker([p.lat, p.lng], { radius: 6, color: '#0e1116', weight: 2, fillColor: '#ffd700', fillOpacity: 1 })
            .bindPopup(`<b>${esc(p.name)}</b><br>${fmtDate(c.date)}<br>${esc(c.text)}`).addTo(changeLayer);
        }
        return `<li class="${has ? 'clickable' : ''}" data-change="${i}"><time>${fmtDate(c.date, { day: 'numeric', month: 'short' })}</time><span>${esc(c.text)}</span></li>`;
      }).join('');
      $('#front-changes').onclick = e => {
        const li = e.target.closest('[data-change]');
        const c = li && front.changes[li.dataset.change];
        if (c?.places.length) map.flyTo([c.places[0].lat, c.places[0].lng], 11);
      };
      renderCharts(front);
    } catch (e) {
      failed($('#front-tiles'), 'front-line data', e);
    }
  }

  return { show };
})();
