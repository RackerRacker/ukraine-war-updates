// Losses page: General Staff claims (live), monthly charts, and the estimates comparison tables.
const Losses = (() => {
  const ORDER = ['personnel_units', 'tanks', 'armoured_fighting_vehicles', 'artillery_systems', 'mlrs', 'aa_warfare_systems',
    'planes', 'helicopters', 'uav_systems', 'cruise_missiles', 'warships_cutters', 'submarines', 'vehicles_fuel_tanks',
    'special_military_equip', 'atgm_srbm_systems'];
  let data;

  function monthlyChart(metric) {
    const m = data.monthly.slice(0, -1).concat(data.monthly.slice(-1)); // keep current partial month
    chart('loss-chart', {
      type: 'bar',
      data: { labels: m.map(x => x.month), datasets: [{ label: data.terms[metric], data: m.map(x => x[metric] || 0), backgroundColor: css('--series-1'), maxBarThickness: 14 }] },
      options: {
        plugins: { legend: { display: false }, tooltip: { callbacks: { title: c => monthLabel(c[0].label) + (c[0].dataIndex === m.length - 1 ? ' (so far)' : ''), label: c => `${fmt(c.parsed.y)} ${data.terms[metric].toLowerCase()}` } } },
        scales: { x: { ticks: { maxTicksLimit: 10, callback(v) { return monthLabel(this.getLabelForValue(v)); } }, grid: { display: false } }, y: { ticks: { callback: v => fmtCompact(v) } } },
      },
    });
  }

  function dailyChart() {
    const d = data.daily;
    chart('loss-daily-chart', {
      type: 'bar',
      data: { labels: d.map(x => x.date), datasets: [{ label: 'Personnel', data: d.map(x => x.personnel), backgroundColor: css('--series-1'), maxBarThickness: 8, borderRadius: 2 }] },
      options: {
        plugins: { legend: { display: false }, tooltip: { callbacks: { title: c => fmtDate(c[0].label), label: c => `${fmt(c.parsed.y)} claimed` } } },
        scales: { x: { ticks: { maxTicksLimit: 6, callback(v) { return fmtDate(this.getLabelForValue(v), { day: 'numeric', month: 'short' }); } }, grid: { display: false } }, y: { ticks: { callback: v => fmt(v) } } },
      },
    });
  }

  function estTable(el, rows) {
    el.innerHTML = `<thead><tr><th>Source</th><th>Killed</th><th>Total casualties</th><th>As of</th><th>Notes</th></tr></thead><tbody>` +
      rows.map(r => `<tr>
        <td><b>${esc(r.who)}</b><br><span class="note">${esc(r.country)}</span></td>
        <td class="num">${esc(r.killed || '—')}</td>
        <td class="num">${esc(r.casualties || '—')}</td>
        <td>${fmtDate(r.date)}</td>
        <td class="note">${esc(r.note || '')} <a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.source)} ↗</a></td>
      </tr>`).join('') + '</tbody>';
  }

  async function show() {
    try {
      data = await API.get('losses');
      $('#losses-asof').innerHTML = `Day ${fmt(data.day)} · ${fmtDate(data.updated)} · <a href="${esc(data.source)}" target="_blank" rel="noopener">source</a>`;
      $('#loss-grid').innerHTML = ORDER.filter(k => k in data.stats).map(k => `<div class="loss">
        ${data.icons?.[k] ? `<img src="${esc(data.icons[k])}" alt="" loading="lazy" onerror="this.remove()">` : ''}
        <div><div class="v">${fmt(data.stats[k])}</div><div class="t">${esc(data.terms[k] || k)}</div>${data.increase[k] ? `<div class="d">+${fmt(data.increase[k])} today</div>` : ''}</div>
      </div>`).join('');
      const sel = $('#loss-metric');
      if (!sel.options.length) {
        sel.innerHTML = ORDER.filter(k => k in data.stats).map(k => `<option value="${k}">${esc(data.terms[k] || k)}</option>`).join('');
        sel.onchange = () => monthlyChart(sel.value);
      }
      monthlyChart(sel.value);
      dailyChart();
    } catch (e) { failed($('#loss-grid'), 'General Staff figures', e); }
    try {
      const est = await API.get('estimates');
      estTable($('#est-ru'), est.russianLosses);
      estTable($('#est-ua'), est.ukrainianLosses);
    } catch (e) { failed($('#est-ru'), 'estimates', e); }
  }

  return { show };
})();
