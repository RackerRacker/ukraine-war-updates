// Front Line page: DeepState map, daily change log, occupied-area history.
const Front = (() => {
  let map, layers = {}, changeLayer, compareLayer, alertLayer, tiles = [];
  const KINDS = {
    occupied: { label: 'Occupied since 2022', color: 'occupied', opacity: .45, on: true },
    'occupied-pre2022': { label: 'Occupied before 2022', color: 'occupiedPre', opacity: .5, on: true },
    contested: { label: 'Contested / unclear', color: 'contested', opacity: .45, on: true },
    liberated: { label: 'Liberated by Ukraine', color: 'liberated', opacity: .25, on: false },
  };
  // DeepState's point markers, grouped into three layers.
  const POINTS = {
    units: { label: 'Russian units', kinds: ['unit', 'hq', 'belarus'], on: true },
    attack: { label: 'Attack directions', kinds: ['attack'], on: false },
    airfield: { label: 'Airfields', kinds: ['airfield'], on: false },
  };
  const ECHELON = { company: 'I', battalion: 'II', regiment: 'III', brigade: 'X', division: 'XX', army: 'XXXX' };
  const TYPE = { unit: 'Russian unit', hq: 'Russian headquarters', belarus: 'Belarusian forces', attack: 'Direction of attack', airfield: 'Airfield' };

  const polyStyle = k => {
    const c = MapStyle.color(k.color);
    return { color: c, weight: 1, fillColor: c, fillOpacity: Math.min(.95, k.opacity * MapStyle.get().opacity), opacity: .9 };
  };
  const swatch = (color, round) => `<span class="sw" style="background:${color}${round ? ';border-radius:50%' : ''}"></span>`;

  // Hostile units as NATO-style diamonds, with the echelon (II, III, X…) above them.
  function pointIcon(p) {
    if (p.kind === 'airfield') return L.divIcon({ className: 'pt pt-air', html: '✈', iconSize: [16, 16] });
    if (p.kind === 'attack') return L.divIcon({ className: 'pt pt-attack', html: '⚔', iconSize: [16, 16] });
    const ech = ECHELON[p.echelon] || '';
    return L.divIcon({ className: `pt pt-unit pt-${p.kind}`, html: `<i></i>${ech ? `<b>${ech}</b>` : ''}`, iconSize: [14, 14] });
  }

  function setBasemap() {
    tiles.forEach(t => t.remove());
    const b = MapStyle.basemap();
    const attribution = 'Tiles &copy; Esri · Front line &copy; <a href="https://deepstatemap.live">DeepStateMap</a>';
    tiles = [L.tileLayer(b.base, { attribution, maxZoom: 16 }).addTo(map)];
    if (b.labels) tiles.push(L.tileLayer(b.labels, { maxZoom: 16, pane: 'shadowPane' }).addTo(map));
    map.getContainer().classList.toggle('light-base', !b.dark);
  }

  function legend() {
    const n = key => layers.points[key].getLayers().length;
    const checked = layer => map.hasLayer(layer) ? 'checked' : '';
    $('#front-legend').innerHTML = Object.entries(KINDS).map(([kind, k]) =>
      `<label><input type="checkbox" data-layer="${kind}" ${checked(layers[kind])}>${swatch(MapStyle.color(k.color))}${k.label}</label>`).join('') +
      `<label><input type="checkbox" data-layer="changes" ${checked(changeLayer)}>${swatch(MapStyle.color('changes'), true)}Recent changes</label>` +
      Object.entries(POINTS).map(([key, p]) =>
        `<label><input type="checkbox" data-layer="${key}" ${checked(layers.points[key])}>${key === 'units' ? swatch(MapStyle.color('units')) : `<span class="sw-glyph">${key === 'attack' ? '⚔' : '✈'}</span>`}${p.label} <span class="n">${n(key)}</span></label>`).join('') +
      `<label><input type="checkbox" data-layer="alerts" ${checked(alertLayer)}>${swatch(MapStyle.color('alerts'), true)}Air alerts now</label>`;
  }

  function applyStyle() {
    for (const [kind, k] of Object.entries(KINDS)) layers[kind].setStyle(polyStyle(k));
    compareLayer?.setStyle({ color: MapStyle.color('compare') });
    changeLayer.eachLayer(m => m.setStyle({ fillColor: MapStyle.color('changes') }));
    alertLayer.eachLayer(m => m.setStyle({ color: MapStyle.color('alerts'), fillColor: MapStyle.color('alerts') }));
    map.getContainer().style.setProperty('--unit', MapStyle.color('units'));
    $('#page-front').style.setProperty('--compare', MapStyle.color('compare'));
    legend();
  }

  async function initMap() {
    if (map) return;
    map = L.map('front-map', { preferCanvas: true, scrollWheelZoom: false }).setView([48.3, 36.2], 7);
    setBasemap();
    changeLayer = L.layerGroup().addTo(map);
    alertLayer = L.layerGroup().addTo(map);
    scrollZoomOnFocus(map);
    // echelon marks only once zoomed in far enough to read them
    const zoomClass = () => map.getContainer().classList.toggle('zoom-near', map.getZoom() >= 9);
    map.on('zoomend', zoomClass);
    zoomClass();

    const [geo, front] = await Promise.all([API.get('front/geojson'), API.get('front')]);
    for (const [kind, k] of Object.entries(KINDS)) {
      layers[kind] = L.geoJSON({ type: 'FeatureCollection', features: geo.features.filter(f => f.properties.kind === kind) }, { style: polyStyle(k), interactive: false });
      if (k.on) layers[kind].addTo(map);
    }
    layers.points = {};
    const asOf = fmtDate(front.updated);
    for (const [key, p] of Object.entries(POINTS)) {
      layers.points[key] = L.geoJSON({ type: 'FeatureCollection', features: geo.features.filter(f => p.kinds.includes(f.properties.kind)) }, {
        pointToLayer: ({ properties: f }, ll) => L.marker(ll, { icon: pointIcon(f), keyboard: false })
          .bindTooltip(esc(f.name), { direction: 'top', offset: [0, -8] })
          .bindPopup(`<b>${esc(f.name)}</b><br><span class="fine">${TYPE[f.kind]}${f.echelon ? ' · ' + f.echelon : ''} · as marked by DeepState, ${esc(asOf)}</span>` +
            (f.url ? `<br><a href="${esc(f.url)}" target="_blank" rel="noopener noreferrer">Source</a>` : '')),
      });
      if (p.on) layers.points[key].addTo(map);
    }
    applyStyle();
    MapStyle.onChange(() => { applyStyle(); setBasemap(); });
    MapStyle.panel($('#map-style'));

    $('#front-legend').addEventListener('change', e => {
      const kind = e.target.dataset.layer;
      const layer = kind === 'changes' ? changeLayer : kind === 'alerts' ? alertLayer : layers[kind] || layers.points[kind];
      e.target.checked ? layer.addTo(map) : map.removeLayer(layer);
    });
    $('#front-compare').addEventListener('change', e => compare(+e.target.value));
  }

  // Regions with an air alert right now, as circles at their capitals (needs an alerts.in.ua token).
  async function drawAlerts() {
    try {
      const a = await API.get('alerts');
      alertLayer.clearLayers();
      for (const r of a.active || []) {
        if (r.lat == null) continue;
        L.circleMarker([r.lat, r.lng], { radius: 14, color: MapStyle.color('alerts'), weight: 2, fillColor: MapStyle.color('alerts'), fillOpacity: .25 })
          .bindTooltip(`<b>${esc(r.region)}</b><br>${esc(r.types.join(', '))} since ${new Date(r.since).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`)
          .addTo(alertLayer);
      }
    } catch { /* alerts are optional */ }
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
        style: { color: MapStyle.color('compare'), weight: 2, dashArray: '5 5', fill: false, opacity: .95 },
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
          L.circleMarker([p.lat, p.lng], { radius: 6, color: '#0e1116', weight: 2, fillColor: MapStyle.color('changes'), fillOpacity: 1 })
            .bindPopup(`<b>${esc(p.name)}</b><br>${fmtDate(c.date)}<br>${esc(c.text)}`).addTo(changeLayer);
        }
        return `<li class="${has ? 'clickable' : ''}" data-change="${i}"><time>${fmtDate(c.date, { day: 'numeric', month: 'short' })}</time><span>${esc(c.text)}</span></li>`;
      }).join('');
      $('#front-changes').onclick = e => {
        const li = e.target.closest('[data-change]');
        const c = li && front.changes[li.dataset.change];
        if (c?.places.length) map.flyTo([c.places[0].lat, c.places[0].lng], 11);
      };
      drawAlerts();
      renderCharts(front);
    } catch (e) {
      failed($('#front-tiles'), 'front-line data', e);
    }
  }

  return { show };
})();
