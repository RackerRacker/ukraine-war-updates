// Overview page: headline numbers from every data source, plus latest changes and news.
const Overview = (() => {
  // Area change between the latest snapshot and the one closest to `days` ago.
  function areaChange(front, days) {
    const h = front.history;
    if (!h?.length) return null;
    const target = Date.now() - days * 86400e3;
    const past = h.reduce((b, c) => Math.abs(Date.parse(c.date) - target) < Math.abs(Date.parse(b.date) - target) ? c : b);
    if (Math.abs(Date.parse(past.date) - target) > 10 * 86400e3) return null;
    return front.occupiedKm2 - past.occupiedKm2;
  }
  const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '±') + fmt(Math.abs(n));

  async function tiles() {
    const [front, losses, hum, est] = await Promise.allSettled([API.get('front'), API.get('losses'), API.get('humanitarian'), API.get('estimates')])
      .then(r => r.map(x => x.value));
    const t = [];
    if (losses) t.push({ label: 'Day of full-scale war', value: fmt(losses.day), delta: `since 24 Feb 2022`, src: '' });
    if (front) {
      const d30 = areaChange(front, 30);
      t.push({ label: 'Territory occupied', value: fmt(front.occupiedKm2) + ' km²', delta: `${front.pct}% of Ukraine${d30 != null ? ` · ${signed(d30)} km² in 30 days` : ''}`, src: `DeepStateMap · ${fmtDate(front.updated)}`, url: 'https://deepstatemap.live' });
    }
    if (losses) t.push({ label: 'Russian personnel losses (claimed)', value: fmt(losses.stats.personnel_units), delta: `+${fmt(losses.increase.personnel_units)} in the last day`, src: `Ukraine General Staff · ${fmtDate(losses.updated)}`, url: losses.source });
    const civ = hum?.civilians?.latest;
    if (civ?.ytd) t.push({ label: `Civilians killed in ${civ.ytd.year}`, value: fmt(civ.ytd.killed), delta: `${fmt(civ.ytd.injured)} injured · Jan–${civ.ytd.through.slice(0, 3)}`, src: 'UN HRMMU (verified minimum)', url: civ.url });
    if (est) {
      const ref = est.displacement.find(d => /refugees/i.test(d.label));
      const idp = est.displacement.find(d => /internally/i.test(d.label));
      if (ref && idp) t.push({ label: 'Displaced', value: fmtCompact(+ref.value.replace(/\D/g, '')), delta: `refugees abroad · ${idp.value} displaced inside Ukraine`, src: `UNHCR ${fmtDate(ref.date)} · IOM ${fmtDate(idp.date)}` });
    }
    if (hum?.funding?.pct != null) t.push({ label: 'Aid plan funded', value: hum.funding.pct + '%', delta: `${fmtMoney(hum.funding.funded)} of ${fmtMoney(hum.funding.required)}`, src: 'UN OCHA FTS', url: hum.funding.url });
    $('#ov-tiles').innerHTML = t.map(tile).join('');
    return front;
  }

  function renderArea(front) {
    const h = front.history;
    if (!h?.length) { $('#ov-area-note').textContent = 'Building history from DeepState snapshots… check back in a minute.'; return; }
    areaChart('ov-area-chart', h);
    $('#ov-area-note').textContent = front.historyComplete ? 'Includes Crimea and areas occupied before 2022.' : 'Still adding older snapshots…';
  }

  async function show() {
    const front = await tiles().catch(e => failed($('#ov-tiles'), 'summary', e));
    if (front) {
      $('#ov-changes').innerHTML = front.changes.slice(0, 8).map(c => `<li><time>${fmtDate(c.date, { day: 'numeric', month: 'short' })}</time><span>${esc(c.text)}</span></li>`).join('');
      renderArea(front);
    } else failed($('#ov-changes'), 'front-line changes');
    API.get('news').then(n => {
      miniStories($('#ov-news'), n.items.filter(i => !i.categories.includes('analysis')), n.categories, 10);
      miniStories($('#ov-analysis'), n.items.filter(i => i.categories.includes('analysis')), n.categories, 6);
    }).catch(e => failed($('#ov-news'), 'news', e));
  }

  return { show };
})();
