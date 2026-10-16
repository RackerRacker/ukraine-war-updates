// War Crimes & Justice page: deported children, investigations, accountability timeline, news.
const Justice = (() => {
  const TRACKS = { ICC: 'International Criminal Court', ICJ: 'International Court of Justice', UN: 'UN bodies', Tribunal: 'Special Tribunal (aggression)', Sanctions: 'Sanctions', National: 'National' };

  const statTile = d => tile({ label: d.label, value: esc(d.value), delta: d.note ? esc(d.note) : '', src: `${d.source} · ${fmtDate(d.date)}`, url: d.url });

  async function show() {
    try {
      const est = await API.get('estimates');
      $('#child-tiles').innerHTML = est.children.map(statTile).join('');
      $('#crime-tiles').innerHTML = est.warCrimes.map(statTile).join('');
      $('#track-legend').innerHTML = Object.entries(TRACKS).map(([k, v]) => `<span class="track" title="${esc(v)}">${k}</span>`).join('');
      $('#timeline').innerHTML = [...est.timeline].reverse().map(t => `<li class="${t.upcoming ? 'upcoming' : ''}">
        <div class="when"><span>${t.upcoming ? 'Upcoming · ' : ''}${fmtDate(t.date)}</span><span class="track">${esc(t.track)}</span></div>
        <div class="title">${t.url ? `<a href="${esc(t.url)}" target="_blank" rel="noopener">${esc(t.title)}</a>` : esc(t.title)}</div>
        ${t.body ? `<p>${esc(t.body)}</p>` : ''}
      </li>`).join('');
    } catch (e) { failed($('#child-tiles'), 'figures', e); }
    API.get('news').then(n => miniStories($('#justice-news'), n.items.filter(i => i.categories.includes('crimes')), n.categories, 15))
      .catch(e => failed($('#justice-news'), 'news', e));
  }

  return { show };
})();
