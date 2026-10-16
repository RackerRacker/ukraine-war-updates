// Civilians & Aid page: HRMMU civilian casualties, displacement, funding, humanitarian news.
const Humanitarian = (() => {
  function civChart(months) {
    chart('civ-chart', {
      type: 'bar',
      data: {
        labels: months.map(m => m.month),
        datasets: [
          { label: 'Killed', data: months.map(m => m.killed), backgroundColor: css('--series-2'), maxBarThickness: 28, stack: 's', borderColor: css('--panel'), borderWidth: { top: 2 } },
          { label: 'Injured', data: months.map(m => m.injured), backgroundColor: css('--series-1'), maxBarThickness: 28, stack: 's' },
        ],
      },
      options: {
        plugins: { legend: { position: 'top', align: 'start' }, tooltip: { callbacks: { footer: c => `Total: ${fmt(c.reduce((s, x) => s + x.parsed.y, 0))}`, label: c => `${c.dataset.label}: ${fmt(c.parsed.y)}` } } },
        scales: { x: { stacked: true, grid: { display: false }, ticks: { callback(v) { const [m, y] = this.getLabelForValue(v).split(' '); return `${m.slice(0, 3)} ’${y.slice(2)}`; } } }, y: { stacked: true, ticks: { callback: v => fmt(v) } } },
      },
    });
  }

  function hbar(id, labels, values, color, fmtVal) {
    chart(id, {
      type: 'bar',
      data: { labels, datasets: [{ data: values, backgroundColor: color, maxBarThickness: 16 }] },
      options: {
        indexAxis: 'y',
        interaction: { mode: 'nearest', axis: 'y', intersect: false },
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => fmtVal(c.parsed.x) } } },
        scales: { x: { ticks: { callback: v => fmtCompact(v) } }, y: { grid: { display: false }, ticks: { autoSkip: false } } },
      },
    });
  }

  async function show() {
    const [hum, est, news] = await Promise.allSettled([API.get('humanitarian'), API.get('estimates'), API.get('news')]).then(r => r.map(x => x.value));

    // civilian casualties
    const civ = hum?.civilians;
    if (civ?.months?.length) {
      const l = civ.latest;
      $('#civ-tiles').innerHTML = [
        { label: `Civilians killed · ${l.month}`, value: fmt(l.killed), src: 'UN HRMMU', url: l.url },
        { label: `Civilians injured · ${l.month}`, value: fmt(l.injured), src: 'UN HRMMU', url: l.url },
        l.ytd && { label: `Killed in ${l.ytd.year} so far`, value: fmt(l.ytd.killed), delta: `January – ${l.ytd.through}`, src: 'UN HRMMU', url: l.url },
        l.ytd && { label: `Injured in ${l.ytd.year} so far`, value: fmt(l.ytd.injured), delta: `January – ${l.ytd.through}`, src: 'UN HRMMU', url: l.url },
      ].filter(Boolean).map(tile).join('');
      civChart(civ.months);
      $('#civ-latest').innerHTML = `<p class="fine">Published ${fmtDate(l.published)}</p>
        <p class="report-summary">${esc(l.summary)}</p>
        <p><a href="${esc(l.url)}" target="_blank" rel="noopener">Read the full report ↗</a> · <a href="${esc(civ.listUrl)}" target="_blank" rel="noopener">All reports ↗</a></p>`;
    } else failed($('#civ-tiles'), 'UN civilian casualty data', civ?.error && { message: civ.error });

    // displacement
    if (est) $('#disp-tiles').innerHTML = est.displacement.map(d => tile({ label: d.label, value: esc(d.value), src: `${d.source} · ${fmtDate(d.date)}`, url: d.url })).join('');
    const ref = hum?.refugees;
    if (ref?.countries) {
      hbar('ref-chart', ref.countries.map(c => c.name), ref.countries.map(c => c.refugees), css('--series-1'), v => `${fmt(v)} refugees`);
      $('#ref-note').innerHTML = `Refugees from Ukraine recorded by UNHCR at the end of ${ref.year}: <b>${fmt(ref.refugees)}</b> in total. Top 15 host countries shown. <a href="${ref.url}" target="_blank" rel="noopener">UNHCR ↗</a>`;
    } else $('#ref-note').textContent = 'UNHCR data unavailable right now.';

    // funding
    const f = hum?.funding;
    if (f?.required) {
      $('#fund-summary').innerHTML = `<p class="fine">${esc(f.plan)}</p>
        <div class="progress" role="img" aria-label="${f.pct}% funded"><div style="width:${Math.min(100, f.pct)}%"></div></div>
        <div class="fund-nums"><span><b>${fmtMoney(f.funded)}</b> received (${f.pct}%)</span><span>of <b>${fmtMoney(f.required)}</b> required</span></div>
        <p class="fine">Source: <a href="${esc(f.url)}" target="_blank" rel="noopener">UN OCHA Financial Tracking Service ↗</a>. Counts funding reported against the UN-coordinated plan only, not all aid to Ukraine.</p>`;
      hbar('donor-chart', f.donors.map(d => d.name.length > 34 ? d.name.slice(0, 32) + '…' : d.name), f.donors.map(d => d.amount), css('--series-1'), v => fmtMoney(v));
    } else failed($('#fund-summary'), 'funding data', f?.error && { message: f.error });

    if (news) miniStories($('#hum-news'), news.items.filter(i => i.categories.includes('humanitarian')), news.categories, 12);
  }

  return { show };
})();
