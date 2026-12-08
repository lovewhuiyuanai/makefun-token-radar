// Vantage Token Radar — Offline Interactive Dashboard & Browser-Refit Verifier
(function () {
'use strict';
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const Model = window.VantageModel, Input = window.VANTAGE_INPUT;
if (!Model || !Input) { $('work-area').textContent = 'Missing local snapshot payload.'; return; }

const { snapshot, boardCheck } = Input, base = Model.buildFullRadar(snapshot, Model.defaults);
const ledger = base.ledger, audit = base.audit;
let radar = base, st = null, focusBack = null, scenKey = '';

const TIERS = { watchlist: 'WL', early: 'Early', off_wl: 'Parent' };
const VIEWS = { board: 'Pre-token board', peers: 'Live-token peers', calibration: 'Model & audit' };
const SORTS = { implied: 'implied_value_usd', tvl: 'tvl_usd', change_7d: 'change_7d', age: 'age_days', odds: 'launch_odds_12m', net_ev: 'farm_net_usd', net_hr: 'farm_net_per_hr' };
const DEF = { tab: 'board', tier: 'all', verdict: 'all', cat: '', chain: '', q: '', sort: 'implied', dir: -1, detail: '', cap: Model.defaults.capital, airdrop: Model.defaults.airdropPct, carry: Model.defaults.carryExp };
const BASE_KEY = `${DEF.cap}|${DEF.airdrop}|${DEF.carry}`;

const fmtInt = n => Math.round(n).toLocaleString('en-US');
const fmtUsd = n => `${n < 0 ? '−$' : '$'}${Math.abs(n).toFixed(2)}`;
const fmtPct = (f, d = 1) => `${(100 * f).toFixed(d)}%`;
const fmtAge = d => (d == null ? 'Unlisted' : d < 365 ? `${d}d` : `${(d / 365).toFixed(1)}y`);
const tag = (t, k = t) => `<span class="tag tag-${esc(k)}">${esc(t)}</span>`;
const compactUsd = n => {
  if (n == null || !Number.isFinite(n)) return '—';
  for (const [d, u] of [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) if (Math.abs(n) >= d) { const v = n / d, p = Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2; return `$${p ? v.toFixed(p) : Math.round(v)}${u}`; }
  return `$${fmtInt(n)}`;
};
const growthHtml = v => (v == null ? '<span class="record-cell">7d n/a</span>' : `<span class="${v < 0 ? 'neg-num' : 'pos-num'}">${v > 0 ? '+' : ''}${v.toFixed(1)}%</span>`);
const badgesHtml = r => tag(TIERS[r.tier], r.tier) + (r.live_sibling ? tag(`Sibling ${r.live_sibling.symbol}`, 'sibling') : '') + (r.isLegacyHoldout ? tag('Legacy', 'legacy') : '');

function makeHash(s) {
  const qp = new URLSearchParams();
  for (const k of Object.keys(DEF)) if (s[k] !== DEF[k] || k === 'tab') qp.set(k, String(s[k]));
  return qp.toString();
}
function readHash() {
  const qp = new URLSearchParams(location.hash.slice(1)), o = { ...DEF };
  qp.forEach((v, k) => { if (Object.hasOwn(o, k)) o[k] = v; });
  if (!VIEWS[o.tab]) o.tab = DEF.tab;
  if (!['all','watchlist','early','off_wl'].includes(o.tier)) o.tier = 'all';
  if (!['all','FARM','MARGINAL','SKIP'].includes(o.verdict)) o.verdict = 'all';
  if (!SORTS[o.sort]) o.sort = 'implied';
  o.dir = Number(o.dir) === 1 ? 1 : -1;
  for (const [k, lo, hi] of [['cap',100,50000],['airdrop',0,25],['carry',0,1]]) { const n = Number(o[k]); o[k] = Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : DEF[k]; }
  return o;
}
function patchState(delta, push = false) {
  st = { ...st, ...delta };
  const h = `#${makeHash(st)}`;
  if (h !== location.hash) history[push ? 'pushState' : 'replaceState'](null, '', h);
  const nav = $('view-tabs');
  if (nav) Array.from(nav.children).forEach(a => { a.hash = makeHash({ ...st, tab: a.dataset.tab, detail: '' }); });
}

function verifyBrowserRefit(r, check) {
  const map = new Map(r.boardRows.map(x => [x.slug, x]));
  let matched = 0, maxDelta = 0;
  for (const [slug, rank, val] of check.rows) {
    const f = map.get(slug);
    if (!f) continue;
    maxDelta = Math.max(maxDelta, Math.abs(val - f.implied_value_usd));
    if (f.rank === rank && f.implied_value_usd === val) matched++;
  }
  const wl = snapshot.watchlist.filter(s => map.has(s)).length;
  const ok = matched === check.count && map.size === check.count && wl === check.watchlist_count && ledger.total === snapshot.protocols.length;
  return `<div class="verify-bar${ok ? '' : ' is-err'}"><span class="verify-mark">${ok ? '✓' : '!'}</span><span>${matched}/${check.count} browser-refitted, $${fmtInt(maxDelta)} max diff vs board.json <span class="verify-sep">·</span> ${wl}/${check.watchlist_count} watchlist <span class="verify-sep">·</span> ${ledger.total}/${snapshot.protocols.length} protocols accounted</span></div>`;
}
const integrityHtml = verifyBrowserRefit(base, boardCheck);

function ensureScenario() {
  const k = `${st.cap}|${st.airdrop}|${st.carry}`;
  if (scenKey === k) return;
  radar = k === BASE_KEY ? base : Model.scoreScenario(snapshot, { capital: st.cap, airdropPct: st.airdrop, carryExp: st.carry }, base.fit);
  scenKey = k;
}

function renderHeroAndLedger() {
  const t = { board: 'Pre-token radar', peers: 'Live-token peers', calibration: 'Model calibration & audit' };
  const s = { board: 'Ranked by Huber conditional value × Weibull 12-month launch hazard.', peers: 'Separated live-token records calibrating the valuation curve.', calibration: 'Dual out-of-sample tests, ablations, placebo proofs and 758-protocol ledger.' };
  $('page-head').innerHTML = `<div class="head-row"><h1>${t[st.tab]}</h1><span class="edition-tag">AS OF ${esc(snapshot.as_of)}</span></div><p class="page-sub">${s[st.tab]}</p>${integrityHtml}`;
  $('view-tabs').innerHTML = Object.entries(VIEWS).map(([k, l]) => `<a data-tab="${k}"${st.tab === k ? ' aria-current="page"' : ''} href="#${esc(makeHash({ ...st, tab: k, detail: '' }))}">${esc(l)}</a>`).join('');
  $('snap-date').textContent = snapshot.as_of;
}

function renderKpiStrip() {
  const strip = $('kpi-strip');
  if (st.tab === 'calibration') { strip.hidden = true; strip.innerHTML = ''; return; }
  strip.hidden = false;
  const vc = { FARM: 0, MARGINAL: 0, SKIP: 0 };
  radar.uiRows.forEach(r => { vc[r.farm_verdict]++; });
  const fp = (100 * vc.FARM / ledger.ranked).toFixed(1), mp = (100 * (vc.FARM + vc.MARGINAL) / ledger.ranked).toFixed(1);
  const kpi = (k, h, m) => `<article class="kpi-card"><div class="kicker">${k}</div><div class="kpi-val">${h}</div><small class="kpi-meta">${m}</small></article>`;
  strip.innerHTML =
    kpi(`${ledger.total}-protocol ledger`, `${ledger.ranked} <span>ranked</span>`, `${ledger.watchlist}/${snapshot.watchlist.length} WL · ${ledger.early} early · ${ledger.off_wl} parent<br>${ledger.live} live separated · ${ledger.excluded} excluded`) +
    kpi('Value model proof', `×${audit.cv[0].medErr.toFixed(2)} <span>median err</span>`, `5-fold vs starter ×${audit.cv[1].medErr.toFixed(2)}<br>Walk-forward ×${audit.walk[0].medErr.toFixed(2)} · placebo p ${audit.valuePlacebo.pValue.toFixed(3)}`) +
    kpi('12m launch odds proof', `${audit.odds.auc.toFixed(3)} <span>CV AUC</span>`, `Brier ${audit.odds.brier.toFixed(3)} vs base ${audit.odds.baseBrier.toFixed(3)}<br>≥ ${compactUsd(snapshot.floor_usd)} split AUC ${audit.split.auc.toFixed(3)}`) +
    kpi('Pro-rata farm verdicts', `${vc.FARM} <span>farm</span><span class="verdict-meter" style="--v-farm:${fp}%;--v-marg:${mp}%"></span>`, `${vc.MARGINAL} marginal · ${vc.SKIP} skip<br>$${fmtInt(st.cap)} capital · ${st.airdrop}% pool`);
}

const optList = (arr, sel, all) => `<option value="">${esc(all)}</option>` + arr.map(v => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(v)}</option>`).join('');

function renderFilterBar(isPeers) {
  const src = isPeers ? radar.livePeers : radar.uiRows;
  const cats = [...new Set(src.map(p => p.category).filter(Boolean))].sort(), chains = [...new Set(src.flatMap(p => p.chains || []))].sort();
  const tier = isPeers ? '' : `<div class="tier-group" aria-label="Tier filter">${[['all','All tiers'],['watchlist','Watchlist'],['early','Early'],['off_wl','Parent']].map(([k, l]) => `<button type="button" data-tier="${k}" aria-pressed="${st.tier === k}">${l}</button>`).join('')}</div>`;
  const verd = isPeers ? '' : `<select id="f-verdict" aria-label="Farm verdict">${['all','FARM','MARGINAL','SKIP'].map(v => `<option value="${v}"${st.verdict === v ? ' selected' : ''}>${v === 'all' ? 'All verdicts' : v}</option>`).join('')}</select>`;
  return `<div class="toolbar-row"><div class="search-box"><span aria-hidden="true">⌕</span><input id="f-query" type="search" aria-label="Search protocols" placeholder="Search name, category, chain…" value="${esc(st.q)}"></div>${tier}<select id="f-cat" aria-label="Category">${optList(cats, st.cat, 'All categories')}</select><select id="f-chain" aria-label="Chain">${optList(chains, st.chain, 'All chains')}</select>${verd}</div>`;
}

function renderWhatIfBar() {
  const sl = (id, l, mn, mx, sp, v, t) => `<label class="slider-ctl"><span>${l}</span><input id="${id}" type="range" min="${mn}" max="${mx}" step="${sp}" value="${v}" aria-label="${l}"><output for="${id}">${t}</output></label>`;
  return `<div class="whatif-row"><span class="whatif-label">What-if</span>${sl('s-cap','Capital',250,50000,250,st.cap,'$'+fmtInt(st.cap))}${sl('s-airdrop','Pool',1,25,0.5,st.airdrop,st.airdrop+'%')}${sl('s-carry','7d carry',0,1,0.05,st.carry,st.carry.toFixed(2))}<button type="button" id="btn-reset" class="reset-btn">Reset</button></div>`;
}

function matchesFilters(p) {
  if (st.cat && p.category !== st.cat) return false;
  if (st.chain && !(p.chains || []).includes(st.chain)) return false;
  return !st.q || [p.name, p.slug, p.category, p.symbol, (p.chains || []).join(' ')].join(' ').toLowerCase().includes(st.q.trim().toLowerCase());
}

function applyFiltersAndSort(rows) {
  const f = SORTS[st.sort];
  return rows.filter(r => matchesFilters(r) && (st.tier === 'all' || r.tier === st.tier) && (st.verdict === 'all' || r.farm_verdict === st.verdict))
    .sort((a, b) => ((a[f] === null) - (b[f] === null)) || ((a[f] - b[f]) * st.dir) || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
}

const sortBtn = (k, lbl) => `<button type="button" class="sort-btn${st.sort === k ? ' is-active' : ''}" data-sort="${k}">${lbl} <span>${st.sort === k ? (st.dir === 1 ? '↑' : '↓') : '↕'}</span></button>`;

function renderBoardTable() {
  const rows = applyFiltersAndSort(radar.uiRows), maxV = radar.uiRows[0].implied_value_usd || 1;
  const body = rows.map(r => `<tr data-slug="${esc(r.slug)}"><td class="rank-cell"><b>${String(r.rank).padStart(2,'0')}</b><small>${r.rank_p10}–${r.rank_p90}</small></td><td><a class="proto-link" href="#${esc(makeHash({ ...st, detail: r.slug }))}">${esc(r.name)}</a><small>${esc(r.category || 'Unclassified')} · ${esc(r.econ.recommendedChain)}<span class="badge-row">${badgesHtml(r)}</span></small></td><td><b>${compactUsd(r.tvl_usd)}</b><small>${growthHtml(r.change_7d)}</small></td><td>${fmtAge(r.age_days)}</td><td>${compactUsd(r.conditional_value_usd)}<small>× ${fmtPct(r.launch_odds_12m)}</small></td><td class="implied-cell"><b>${compactUsd(r.implied_value_usd)}</b><span class="val-track"><i style="width:${Math.max(3, Math.round(100 * r.implied_value_usd / maxV))}%"></i></span><small>${compactUsd(r.value_p10_usd)}–${compactUsd(r.value_p90_usd)}</small></td><td>${tag(r.farm_verdict)}<small>${fmtUsd(r.farm_net_usd)} · ${fmtUsd(r.farm_net_per_hr)}/h</small></td><td class="record-cell">No token on record</td></tr>`).join('');
  return `<div class="table-bar"><strong>Ranked pre-token protocols</strong><span class="table-count">${rows.length} / ${ledger.ranked}</span>${radar === base ? '' : '<span class="scenario-note">What-if active · verified at defaults</span>'}</div><div class="table-scroll"><table class="radar-table"><thead><tr><th>Rank<small>P10–P90</small></th><th>Protocol</th><th>${sortBtn('tvl','TVL')} / ${sortBtn('change_7d','7d')}</th><th>${sortBtn('age','Age')}</th><th>Cond. × ${sortBtn('odds','12m odds')}</th><th>${sortBtn('implied','Implied value')}</th><th>${sortBtn('net_ev','Net EV')} / ${sortBtn('net_hr','Hr')}</th><th>Token record</th></tr></thead><tbody>${body}</tbody></table></div>${rows.length ? '' : '<div class="empty-box"><b>No protocols match these filters</b><button type="button" data-clear="1">Clear filters</button></div>'}`;
}

function renderLivePeersView() {
  const rows = radar.livePeers.filter(matchesFilters).sort((a, b) => ((b.mcap_usd ?? -1) - (a.mcap_usd ?? -1)) || (a.slug < b.slug ? -1 : 1)), c = radar.sizeCurve;
  const body = rows.map(p => `<tr><td><b>${esc(p.name)}</b></td><td>${esc(p.category || 'Other')}</td><td>${esc(p.symbol || '—')}</td><td>${compactUsd(p.tvl_usd)}</td><td>${growthHtml(p.change_7d)}</td><td>${compactUsd(p.mcap_usd)}</td><td>${compactUsd(Model.computeConditionalValue(p, c, 0).condValue)}</td><td>${p.mcap_usd == null ? '—' : (p.mcap_usd / p.tvl_usd).toFixed(3) + '×'}</td></tr>`).join('');
  return `<div class="table-bar"><strong>Separated live-token protocols</strong><span class="table-count">${rows.length} / ${ledger.live} live tokens · ${c.n} non-CEX calibration peers</span></div><div class="table-scroll"><table><thead><tr><th>Protocol</th><th>Category</th><th>Symbol</th><th>TVL</th><th>7d</th><th>Actual mcap</th><th>Huber predicted</th><th>Mcap / TVL</th></tr></thead><tbody>${body}</tbody></table></div>${rows.length ? '' : '<div class="empty-box"><b>No live-token peers match</b><button type="button" data-clear="1">Clear filters</button></div>'}`;
}

function renderSizeCurveSvg(sel) {
  const c = radar.sizeCurve, peers = radar.fit.universe.valuePeers, sum = c.peersSummary, car = sel ? Model.computeConditionalValue(sel, c, st.carry) : null;
  const W = 472, H = sel ? 150 : 184, L = 52, R = 14, T = 20, B = 27, xM = W - R, yM = H - B;
  const loX = 6, hiX = Math.ceil(Math.log10(Math.max(sum.maxTvl, car ? car.tvlCarried : 1)));
  const caps = peers.map(p => p.mcap_usd), loY = Math.floor(Math.log10(Math.min(...caps))), hiY = Math.ceil(Math.log10(Math.max(...caps)));
  const sx = v => L + (Math.log10(v) - loX) / (hiX - loX) * (xM - L), sy = v => yM - (Math.log10(v) - loY) / (hiY - loY) * (yM - T);
  const fy = (ex, off = 0) => sy(Math.exp(c.intercept + c.slope * ex * Math.LN10 + off));
  let axes = '';
  for (let e = loX; e <= hiX; e++) { const x = sx(10 ** e); axes += `<line class="svg-grid" x1="${x}" y1="${T}" x2="${x}" y2="${yM}"/><text x="${x}" y="${yM + 13}" text-anchor="middle">${compactUsd(10 ** e)}</text>`; }
  for (let e = loY; e <= hiY; e += 2) { const y = sy(10 ** e); axes += `<line class="svg-grid" x1="${L}" y1="${y}" x2="${xM}" y2="${y}"/><text x="${L - 5}" y="${y + 3}" text-anchor="end">${compactUsd(10 ** e)}</text>`; }
  const pts = `${L},${fy(loX, sum.p10)} ${xM},${fy(hiX, sum.p10)} ${xM},${fy(hiX, sum.p90)} ${L},${fy(loX, sum.p90)}`;
  const dots = peers.map(p => `<circle class="svg-peer" cx="${sx(p.tvl_usd).toFixed(1)}" cy="${sy(p.mcap_usd).toFixed(1)}" r="2.3"><title>${esc(p.name)} · ${compactUsd(p.mcap_usd)}</title></circle>`).join('');
  let focus = '';
  if (sel) {
    const px = sx(car.tvlCarried), py = sy(car.condValue), fl = px > (L + xM) / 2;
    focus = `<line class="svg-cross" x1="${px}" y1="${T}" x2="${px}" y2="${yM}"/><line class="svg-cross" x1="${L}" y1="${py}" x2="${xM}" y2="${py}"/><circle class="svg-focus" cx="${px}" cy="${py}" r="4.2"/><text class="svg-label" x="${px + (fl ? -7 : 7)}" y="${py - 6}" text-anchor="${fl ? 'end' : 'start'}">${esc(sel.name)}</text>`;
  }
  const stLine = sel ? '' : `<line class="svg-starter" x1="${L}" y1="${sy(0.25 * 10 ** loX)}" x2="${xM}" y2="${sy(0.25 * 10 ** hiX)}"/>`;
  return `<svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Log-log TVL versus market cap">${axes}<svg x="${L}" y="${T}" width="${xM - L}" height="${yM - T}" viewBox="${L} ${T} ${xM - L} ${yM - T}"><polygon class="svg-band" points="${pts}"/>${dots}<line class="svg-fit" x1="${L}" y1="${fy(loX)}" x2="${xM}" y2="${fy(hiX)}"/>${stLine}${focus}</svg><text x="${L}" y="${H - 2}">TVL (USD, log scale)</text><text x="${L - 5}" y="11" text-anchor="end">Mcap</text></svg><div class="chart-legend"><span class="lg-dot">119 peers</span><span>Huber fit</span><span class="lg-band">80% peer band</span>${sel ? '' : '<span class="lg-dash">0.25 × TVL starter</span>'}</div>`;
}

function renderCohortBarsSvg() {
  const om = radar.oddsModel, cats = Object.entries(om.categoryRates).sort((a, b) => (b[1].n - a[1].n) || (a[0] < b[0] ? -1 : 1)).slice(0, 5);
  let body = '', y = 14;
  const bar = (l, r, n, cls) => { body += `<text x="0" y="${y}">${esc(l)}</text><rect class="svg-track" x="134" y="${y - 7.5}" width="216" height="6.5" rx="2"/><rect class="${cls}" x="134" y="${y - 7.5}" width="${(216 * (r || 0)).toFixed(1)}" height="6.5" rx="2"/><text x="360" y="${y}">${r == null ? '—' : fmtPct(r, 0)} · n ${n}</text>`; y += 14; };
  om.ageBuckets.forEach(b => bar(b.label, b.rate, b.n, 'svg-age')); y += 6;
  cats.forEach(([k, e]) => bar(k, e.tok / e.n, e.n, 'svg-cat'));
  return `<svg class="chart-svg" viewBox="0 0 456 ${Math.ceil(y)}" role="img" aria-label="Observed token prevalence by age and category">${body}</svg><div class="chart-legend"><span class="lg-band">Listing age</span><span>Top 5 categories (observed token share)</span></div>`;
}

const kv = pairs => `<dl class="kv-list">${pairs.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;

function renderDetailDrawer(r) {
  const e = r.econ, car = Model.computeConditionalValue(r, radar.sizeCurve, st.carry), comps = Model.findNearestPeers(r, radar.fit.universe.valuePeers, 3);
  const compsTbl = `<table class="comps-table"><thead><tr><th>Closest live peer</th><th>Ticker</th><th>TVL</th><th>Actual cap</th></tr></thead><tbody>${comps.map(c => `<tr><td>${esc(c.name)}</td><td>${esc(c.symbol)}</td><td>${compactUsd(c.tvl_usd)}</td><td>${compactUsd(c.mcap_usd)}</td></tr>`).join('')}</tbody></table>`;
  const steps = r.steps.map((s, i) => `<li><span class="step-num">${String(i + 1).padStart(2,'0')}</span><div><h4>${esc(s.title)}</h4><p>${esc(s.text)}</p><div class="step-pills"><span>${esc(s.cost)}</span><span>${esc(s.time)}</span></div></div></li>`).join('');
  return `<header class="drawer-top"><button type="button" class="drawer-close" id="btn-close-drawer" aria-label="Close protocol details">×</button><div class="kicker">Rank #${r.rank} · bootstrap ${r.rank_p10}–${r.rank_p90}</div><h2 id="drawer-title">${esc(r.name)}</h2><p class="drawer-sub">${esc(r.category || 'Unclassified')} · ${r.chains.map(esc).join(' / ')}</p><div class="drawer-tags">${badgesHtml(r)}${tag(e.verdict)}<span>Records no token on DefiLlama</span></div></header>` +
    `<div class="drawer-cols"><div class="drawer-pane"><section><h3>Valuation waterfall</h3>${kv([['Snapshot TVL',compactUsd(r.tvl_usd)],['Damped 4-week carry',`${car.carryFactor.toFixed(3)}× → ${compactUsd(car.tvlCarried)}`],['Huber conditional value',compactUsd(r.conditional_value_usd)],['12-month launch hazard',fmtPct(r.launch_odds_12m)]])}<p class="micro-note">Peer token rate F(t) ${fmtPct(r.peer_token_rate)} · Category rate ${fmtPct(r.catTokenRate)} · Age ${fmtAge(r.age_days)}${car.growthUnreported ? ' · 7d unreported' : ''}.</p><div class="value-banner"><span>Implied launch value<b>${compactUsd(r.implied_value_usd)}</b></span><small>80% peer band<br>${compactUsd(r.value_p10_usd)}–${compactUsd(r.value_p90_usd)}</small></div></section>` +
    `<section><h3>Where ${esc(r.name)} fits</h3>${renderSizeCurveSvg(r)}${compsTbl}</section>` +
    `<section><div class="sec-head"><h3>Pro-rata farm economics</h3>${tag(e.verdict)}</div><p class="micro-note">$${fmtInt(st.cap)} on ${esc(e.recommendedChain)} (${e.tier}) · ${e.holdDays}d${e.gasSaved > 0 ? ` · Saves ${fmtUsd(e.gasSaved)} vs ETH L1` : ''}.</p>${kv([['Gross EV ('+st.airdrop+'% pool)',fmtUsd(e.grossEvUsd)],['Gas (setup + weekly + exit)','−'+fmtUsd(e.gasTotalUsd)],['Opportunity ('+radar.params.oppAprPct+'% APR)','−'+fmtUsd(e.oppCostUsd)],['Friction ('+fmtPct(e.frictionRate,2)+')','−'+fmtUsd(e.frictionUsd)],['Net EV / active hour',`${fmtUsd(e.netEvUsd)} / ${fmtUsd(e.netPerHr)}`],['Break-even capital',e.breakevenCapital == null ? 'No positive break-even' : '$'+fmtInt(e.breakevenCapital)]])}</section></div>` +
    `<div class="drawer-pane"><section><h3>Concrete 6-step farm playbook</h3><p class="micro-note">Mirrored verbatim in board.json. Gross EV spans 12m; costs span the ${e.holdDays}-day hold window.</p><ol class="step-list">${steps}</ol></section></div></div>`;
}

const miniTbl = (hs, rs) => `<div class="table-scroll"><table class="audit-tbl"><thead><tr>${hs.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rs.map(r => `<tr>${r.map((c, i) => i ? `<td>${c}</td>` : `<th>${c}</th>`).join('')}</tr>`).join('')}</tbody></table></div>`;

function renderCalibrationView() {
  const a = audit, c = radar.sizeCurve, om = radar.oddsModel, vr = (l, m) => [l, m.n, `×${m.medErr.toFixed(2)}`, m.rmsle.toFixed(3)];
  const ex = new Map();
  radar.excludedRows.forEach(p => { if (!ex.has(p.exclude_reason)) ex.set(p.exclude_reason, []); ex.get(p.exclude_reason).push(p); });
  const sr = (l, arr) => [l, arr.length, arr.slice(0, 3).map(p => esc(p.name)).join(' · ')];
  return `<div class="audit-grid"><article class="audit-card"><h2>Conditional value validation</h2><p class="micro-note">Held-out live caps · lower error is better</p>${miniTbl(['Split','n','Med err','RMSLE'],[vr('5-fold · Huber',a.cv[0]),vr('5-fold · starter',a.cv[1]),vr('Walk-fwd · Huber',a.walk[0]),vr('Walk-fwd · starter',a.walk[1]),vr('+ raw 7d',a.cv[2]),vr('+ raw age',a.cv[3]),vr('+ log chains',a.cv[4])])}<p class="micro-note">Walk-fwd trains on oldest ${a.walkTrain} dated peers. All 3 extra terms worsen held-out RMSLE, so curve keeps TVL + bounded 7d carry.</p><div class="placebo-foot">${a.shuffles} shuffled-cap placebos · med err ×${a.valuePlacebo.medErr.toFixed(2)} · RMSLE p = ${a.valuePlacebo.pValue.toFixed(3)}</div></article>` +
    `<article class="audit-card"><h2>Tokenization &amp; 12m hazard</h2><p class="micro-note">Held-out token status · higher AUC, lower Brier</p>${miniTbl(['Split','n','AUC','Brier'],[['Stratified 5-fold',a.odds.n,a.odds.auc.toFixed(3),a.odds.brier.toFixed(3)],['Fold base rate',a.odds.n,'—',a.odds.baseBrier.toFixed(3)],['Train <$50M → ≥$50M',a.split.n,a.split.auc.toFixed(3),a.split.brier.toFixed(3)],['Size base rate',a.split.n,'—',a.split.baseBrier.toFixed(3)]])}<p class="micro-note">Category EB rates &amp; scalers refit inside each fold. Advancing age +1y on Weibull curve gives 12m hazard (4%–85%), preventing inflated odds for legacy holdouts.</p><div class="placebo-foot">${a.shuffles} shuffled-label placebos · AUC ${a.oddsPlacebo.auc.toFixed(3)} · p = ${a.oddsPlacebo.pValue.toFixed(3)}</div></article>` +
    `<article class="audit-card"><h2>Market cap vs. TVL curve</h2><p class="micro-note">ln(cap) = ${c.intercept.toFixed(3)} + ${c.slope.toFixed(3)} × ln(TVL) · ${c.n} non-CEX peers</p>${renderSizeCurveSvg(null)}</article>` +
    `<article class="audit-card"><h2>Tokenization by cohort</h2><p class="micro-note">Observed token share across ${om.n} clean protocols</p>${renderCohortBarsSvg()}</article></div>` +
    `<article class="audit-card ledger-card"><h2>${ledger.total}-protocol accounting ledger</h2><p class="micro-note">Mutually exclusive partition of every protocol in snapshot.json.</p>${miniTbl(['Bucket','Count','Examples'],[sr('Ranked · Watchlist',radar.fit.universe.rankedPool.filter(r => r.tier === 'watchlist')),sr('Ranked · Early (<$50M)',radar.fit.universe.rankedPool.filter(r => r.tier === 'early')),sr('Ranked · Parent-linked',radar.fit.universe.rankedPool.filter(r => r.tier === 'off_wl')),sr('Separated · Live token',radar.livePeers),...Array.from(ex.entries(),([k,arr]) => sr('Excluded · '+k,arr)),['Total verified',ledger.total,`${ledger.ranked} ranked + ${ledger.live} live + ${ledger.excluded} excluded`]])}</article>`;
}

const drawerEl = $('detail-drawer');
function syncDrawerState() {
  const sel = radar.uiRows.find(r => r.slug === st.detail);
  if (!sel) {
    if (drawerEl.open) drawerEl.close();
    drawerEl.innerHTML = ''; document.body.classList.remove('body-locked');
    if (focusBack?.isConnected) focusBack.focus({ preventScroll: true });
    focusBack = null; return;
  }
  drawerEl.innerHTML = renderDetailDrawer(sel);
  if (!drawerEl.open) {
    focusBack = document.activeElement; drawerEl.showModal();
    document.body.classList.add('body-locked'); drawerEl.scrollTop = 0;
    $('btn-close-drawer')?.focus({ preventScroll: true });
  }
}
const closeDrawer = () => { patchState({ detail: '' }); syncDrawerState(); };
const renderTable = () => { const m = $('table-mount'); if (m) m.innerHTML = st.tab === 'board' ? renderBoardTable() : renderLivePeersView(); };

function renderWorkspace() {
  const fid = document.activeElement?.id;
  ensureScenario(); renderHeroAndLedger(); renderKpiStrip();
  const host = $('work-area');
  if (st.tab === 'calibration') host.innerHTML = renderCalibrationView();
  else { const p = st.tab === 'peers'; host.innerHTML = `<div class="card-shell">${renderFilterBar(p)}${p ? '' : renderWhatIfBar()}<div id="table-mount"></div></div>`; renderTable(); }
  if (fid && $(fid)) $(fid).focus({ preventScroll: true });
  syncDrawerState();
}

function onHashNavigate() {
  const next = readHash();
  if (st && Object.keys(DEF).every(k => k === 'detail' || next[k] === st[k])) { st = next; syncDrawerState(); return; }
  st = next; renderWorkspace();
}

$('work-area').addEventListener('input', ev => {
  const el = ev.target;
  if (el.id === 'f-query') { patchState({ q: el.value }); renderTable(); }
  else if (['s-cap','s-airdrop','s-carry'].includes(el.id)) {
    const k = el.id === 's-cap' ? 'cap' : el.id === 's-airdrop' ? 'airdrop' : 'carry';
    patchState({ [k]: Number(el.value) }); ensureScenario();
    el.nextElementSibling.value = k === 'cap' ? `$${fmtInt(st.cap)}` : k === 'carry' ? st.carry.toFixed(2) : `${st.airdrop}%`;
    renderKpiStrip(); renderTable();
  }
});
$('work-area').addEventListener('change', ev => {
  const map = { 'f-cat': 'cat', 'f-chain': 'chain', 'f-verdict': 'verdict' };
  if (map[ev.target.id]) { patchState({ [map[ev.target.id]]: ev.target.value }); renderTable(); }
});
$('work-area').addEventListener('click', ev => {
  const b = ev.target.closest('button'), tr = ev.target.closest('tr[data-slug]');
  if (b?.dataset.sort) { const k = b.dataset.sort; patchState({ sort: k, dir: st.sort === k ? -st.dir : -1 }); renderTable(); document.querySelector(`[data-sort="${k}"]`)?.focus({ preventScroll: true }); }
  else if (b?.dataset.tier) { patchState({ tier: b.dataset.tier }); document.querySelectorAll('[data-tier]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); renderTable(); }
  else if (b?.id === 'btn-reset') { patchState({ cap: DEF.cap, airdrop: DEF.airdrop, carry: DEF.carry }); renderWorkspace(); }
  else if (b?.dataset.clear) { patchState({ tier: 'all', verdict: 'all', cat: '', chain: '', q: '' }); renderWorkspace(); }
  else if (tr && !ev.target.closest('a')) { tr.querySelector('a')?.focus(); patchState({ detail: tr.dataset.slug }, true); syncDrawerState(); }
});
drawerEl.addEventListener('cancel', ev => { ev.preventDefault(); closeDrawer(); });
drawerEl.addEventListener('click', ev => { if (ev.target.closest('#btn-close-drawer') || (ev.target === drawerEl && ev.clientX < drawerEl.getBoundingClientRect().left)) closeDrawer(); });
window.addEventListener('hashchange', onHashNavigate);
onHashNavigate();
})();
