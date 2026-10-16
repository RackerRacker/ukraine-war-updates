// Live humanitarian data:
//   - OCHA Financial Tracking Service: current-year Ukraine plan requirements, funding, top donors
//   - UNHCR Refugee Data Finder API: refugees from Ukraine by host country (latest annual figures)
//   - UN HRMMU (OHCHR): monthly verified civilian casualties, parsed from report pages
const { getJSON, getText, memo, readCache, writeCache, sleep } = require('./util');
const { clean } = require('./rss');

const HPC = 'https://api.hpc.tools/v1/public';
const OHCHR = 'https://ukraine.ohchr.org';

async function funding() {
  const year = new Date().getUTCFullYear();
  let plan;
  for (const y of [year, year - 1]) {
    const plans = (await getJSON(`${HPC}/plan/year/${y}`, { timeout: 30000 })).data;
    plan = plans.find(p => /ukraine/i.test(p.planVersion.name) && !/regional|refugee/i.test(p.planVersion.name));
    if (plan) break;
  }
  if (!plan) throw new Error('No Ukraine plan found in FTS');
  const flows = (await getJSON(`${HPC}/fts/flow?planId=${plan.id}&groupby=organization`, { timeout: 30000 })).data;
  const donors = (flows.report1?.fundingTotals?.objects?.[0]?.singleFundingObjects || [])
    .sort((a, b) => b.totalFunding - a.totalFunding).slice(0, 12)
    .map(d => ({ name: d.name.replace(/, Government of$/, ''), amount: d.totalFunding }));
  const required = plan.revisedRequirements || plan.origRequirements;
  const funded = flows.incoming?.fundingTotal ?? flows.report1?.fundingTotals?.total ?? 0;
  return {
    plan: plan.planVersion.name, planId: plan.id, required, funded,
    pct: required ? +(100 * funded / required).toFixed(1) : null,
    donors, url: `https://fts.unocha.org/plans/${plan.id}/summary`,
  };
}

async function refugees() {
  const year = new Date().getUTCFullYear();
  for (const y of [year, year - 1, year - 2]) {
    const total = await getJSON(`https://api.unhcr.org/population/v1/population/?yearFrom=${y}&yearTo=${y}&coo=UKR`);
    const t = total.items?.[0];
    if (!t || !+t.refugees) continue;
    const byCountry = await getJSON(`https://api.unhcr.org/population/v1/population/?limit=200&yearFrom=${y}&yearTo=${y}&coo=UKR&coa_all=true`);
    const countries = byCountry.items.filter(i => +i.refugees > 0).sort((a, b) => b.refugees - a.refugees)
      .map(i => ({ name: i.coa_name.replace(' of Great Britain and Northern Ireland', '').replace(' of America', ''), refugees: +i.refugees }));
    return { year: y, refugees: +t.refugees, idps: +t.idps || null, asylumSeekers: +t.asylum_seekers || null, countries: countries.slice(0, 15), url: 'https://www.unhcr.org/refugee-statistics/' };
  }
  throw new Error('No UNHCR data');
}

// HRMMU monthly "Protection of Civilians" updates. Each report's summary starts with
// "At least N civilians were killed and M injured in Ukraine in <Month Year>".
async function civilians() {
  const cache = readCache('hrmmu-reports', {});
  // the report list is paginated (5 per page); three pages covers ~15 months
  const pages = await Promise.all([0, 1, 2].map(p => getText(`${OHCHR}/en/reports/protection-of-civilians?page=${p}`).catch(() => '')));
  const links = [...new Set(pages.flatMap(list => [...list.matchAll(/href="(\/en\/Protection-of-Civilians-in-Armed-Conflict-[A-Za-z]+(?:-|%20)\d{4})"/g)].map(m => m[1])))];
  for (const href of links) {
    if (cache[href]) continue;
    try {
      const html = await getText(OHCHR + href);
      const desc = (html.match(/"description":\s*"([^"]+)"/) || [])[1] || '';
      const text = clean(html);
      // wording varies month to month, e.g. "at least 372 civilians were killed and 2,349 injured",
      // "with at least 157 killed and 888 injured", "killed at least 161 and injured 757"
      const src = desc || text;
      const nums = src.match(/at least ([\d,]+)(?: civilians)?(?: were)? killed,? and ([\d,]+)(?: were)? injured/i)
        || src.match(/killed at least ([\d,]+)(?: civilians| people)? and injured ([\d,]+)/i);
      const month = decodeURIComponent(href).match(/-([A-Za-z]+)[- ](\d{4})$/);
      const m = nums && month && [null, nums[1], nums[2], `${month[1]} ${month[2]}`];
      const ytd = text.match(/from January to ([A-Z][a-z]+) (\d{4}) \(([\d,]+) killed; ([\d,]+) injured\)/i);
      const published = (html.match(/"datePublished":\s*"([^"]+)"/) || [])[1];
      if (m) {
        cache[href] = {
          month: m[3], killed: +m[1].replace(/,/g, ''), injured: +m[2].replace(/,/g, ''),
          ytd: ytd ? { through: ytd[1], year: +ytd[2], killed: +ytd[3].replace(/,/g, ''), injured: +ytd[4].replace(/,/g, '') } : null,
          summary: (desc || '').slice(0, 600), published, url: OHCHR + href,
        };
      }
      await sleep(300);
    } catch (e) { console.error('[hrmmu]', href, e.message); }
  }
  writeCache('hrmmu-reports', cache);
  const months = Object.values(cache).sort((a, b) => Date.parse('1 ' + a.month) - Date.parse('1 ' + b.month));
  return { months, latest: months.at(-1) || null, listUrl: `${OHCHR}/en/reports/protection-of-civilians` };
}

const settle = p => p.then(v => v, e => ({ error: e.message }));

const getHumanitarian = memo(async () => {
  const [f, r, c] = await Promise.all([settle(funding()), settle(refugees()), settle(civilians())]);
  return { updated: new Date().toISOString(), funding: f, refugees: r, civilians: c };
}, 3 * 3600e3);

module.exports = { getHumanitarian };
