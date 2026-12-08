// Vantage Token Radar — Empirical Valuation, Survival Odds & Pro-Rata Farm Engine
(function () {
'use strict';
const DEFAULT_PARAMS = { capital: 2500, airdropPct: 10, oppAprPct: 4.5, carryExp: 0.45 };
const DAY_MS = 86_400_000, TAU = 3.0, SHUFFLES = 80, DRAWS = 60;
const EXCL_CATS = new Set(['Bridge','Canonical Bridge','Liquid Staking','Liquid Restaking','Restaked BTC','CEX']);
const VER_RE = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/, WRAP_RE = /\b(wrapped|staked|staking)\b/i;
const EXCH_RE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
const GENERIC = new Set('meta open true gold hash zero blue coin swap base core safe bank cash omni real star moon fast high'.split(' '));
const L1_SET = new Set(['Ethereum','Bitcoin','Bittensor']);
const L2_SET = new Set('Base|Arbitrum|Optimism|Ink|zkSync Era|Starknet|Mantle|Linea|Scroll|Blast|Mode|World Chain|Manta|Morph|Unichain|Katana|Plume Mainnet|Mezo|BSquared|BOB|Swellchain|Citrea|Abstract'.split('|'));

const bound = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lex = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const bySlug = (a, b) => lex(a.slug, b.slug);
const avg = a => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const asc = a => a.slice().sort((x, y) => x - y);
const qtl = (s, p) => { const x = (s.length - 1) * p, i = Math.floor(x); return s[i] + (x - i) * (s[Math.ceil(x)] - s[i]); };
const recordsNoToken = p => p.mcap_usd === null && p.gecko_id === null && p.symbol === null;

function createRng(seed) {
  let st = seed >>> 0;
  return () => { st = (st + 0x6d2b79f5) | 0; let t = Math.imul(st ^ (st >>> 15), 1 | st); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function deriveSeed(snap) {
  let h = snap.protocols.length >>> 0;
  for (let i = 0; i < snap.as_of.length; i++) h = Math.imul(h ^ snap.as_of.charCodeAt(i), 16777619) >>> 0;
  return h;
}
function permute(arr, rng) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
function exclusionReason(p) {
  const c = p.category || '';
  if (EXCL_CATS.has(c)) return c === 'CEX' ? 'CEX' : c.includes('Bridge') ? 'Bridge / Wrapper' : 'Staked / Restaked';
  if (VER_RE.test(p.name)) return 'Versioned release';
  if (EXCH_RE.test(p.name)) return 'Exchange product';
  if (WRAP_RE.test(p.name)) return /\bwrapped\b/i.test(p.name) ? 'Bridge / Wrapper' : 'Staked / Restaked';
  return '';
}

function partitionUniverse(snap) {
  const wl = new Set(snap.watchlist), live = [], excluded = [], rankedPool = [], cleanAll = [], valuePeers = [];
  for (const p of snap.protocols.slice().sort(bySlug)) {
    const why = exclusionReason(p);
    if (!why) cleanAll.push(p);
    if (!recordsNoToken(p)) {
      live.push(p);
      if (p.category !== 'CEX' && p.mcap_usd > 0 && p.tvl_usd > 0) valuePeers.push(p);
    } else if (why) excluded.push({ ...p, exclude_reason: why });
    else rankedPool.push({ ...p, tier: wl.has(p.slug) ? 'watchlist' : p.tvl_usd < snap.floor_usd ? 'early' : 'off_wl' });
  }
  return { live, excluded, rankedPool, cleanAll, valuePeers };
}

function detectLiveSiblings(snap, live) {
  const roots = new Map(), res = Object.create(null);
  for (const lp of live.slice().sort(bySlug)) {
    const r = lp.slug.split('-')[0];
    if (r.length >= 4 && !GENERIC.has(r) && lp.symbol && !roots.has(r)) roots.set(r, { slug: lp.slug, symbol: lp.symbol });
  }
  for (const p of snap.protocols) if (recordsNoToken(p)) res[p.slug] = roots.get(p.slug.split('-')[0]) || null;
  return res;
}

const ageDays = (asOf, listed) => {
  if (!listed) return null;
  const a = Date.parse(asOf + 'T00:00:00Z'), b = Date.parse(listed + 'T00:00:00Z');
  return Number.isFinite(a) && Number.isFinite(b) ? Math.max(0, Math.floor((a - b) / DAY_MS)) : null;
};
const yearsProxy = d => (d === null ? 5.0 : d / 365);
const weibullSat = t => 1 - Math.exp(-Math.pow(Math.max(0, t) / TAU, 1.5));
const logOdds = p => { const c = bound(p, 1e-7, 1 - 1e-7); return Math.log(c / (1 - c)); };
const sigmoid = z => (z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z)));

function solveHuber(xs, ys) {
  const n = xs.length, mx = avg(xs), my = avg(ys), buf = new Float64Array(n), mid = n >> 1;
  let xx0 = 1e-4, xy0 = 0;
  for (let i = 0; i < n; i++) { const dx = xs[i] - mx; xx0 += dx * dx; xy0 += dx * (ys[i] - my); }
  let b = xy0 / xx0, a = my - b * mx, mad = 1;
  for (let it = 0; it < 28; it++) {
    for (let i = 0; i < n; i++) buf[i] = Math.abs(ys[i] - a - b * xs[i]);
    buf.sort(); mad = 1.4826 * (n % 2 ? buf[mid] : 0.5 * (buf[mid - 1] + buf[mid]));
    const thr = Math.max(1e-8, 1.35 * mad);
    let sw = 0, sx = 0, sy = 0, sxx = 1e-4, sxy = 0;
    for (let i = 0; i < n; i++) {
      const r = Math.abs(ys[i] - a - b * xs[i]), w = r <= thr ? 1 : thr / r, dx = xs[i] - mx, dy = ys[i] - my;
      sw += w; sx += w * dx; sy += w * dy; sxx += w * dx * dx; sxy += w * dx * dy;
    }
    const nb = (sxy - sx * sy / sw) / (sxx - sx * sx / sw), na = my + sy / sw - nb * (mx + sx / sw);
    const done = Math.abs(nb - b) + Math.abs(na - a) < 1e-7;
    b = nb; a = na; if (done) break;
  }
  return { intercept: a, slope: b, mad, n };
}

function fitHuberSizeCurve(peers) {
  const xs = peers.map(p => Math.log(p.tvl_usd)), ys = peers.map(p => Math.log(p.mcap_usd)), fit = solveHuber(xs, ys), my = avg(ys);
  const res = asc(ys.map((y, i) => y - fit.intercept - fit.slope * xs[i])), tvls = peers.map(p => p.tvl_usd);
  const sse = res.reduce((s, r) => s + r * r, 0), sst = ys.reduce((s, y) => s + (y - my) ** 2, 0);
  return { ...fit, r2: sst > 0 ? 1 - sse / sst : 0, peersSummary: { p10: qtl(res, 0.1), p90: qtl(res, 0.9), minTvl: Math.min(...tvls), maxTvl: Math.max(...tvls) } };
}

function computeConditionalValue(p, curve, carryExp = DEFAULT_PARAMS.carryExp) {
  const g = bound(p.change_7d === null ? 0 : p.change_7d, -40, 80), cf = Math.pow(1 + g / 100, bound(carryExp, 0, 1));
  const tvlCarried = Math.max(1, p.tvl_usd * cf);
  return { tvlCarried, carryFactor: cf, condValue: Math.exp(curve.intercept + curve.slope * Math.log(tvlCarried)), clamped7d: g, growthUnreported: p.change_7d === null };
}

function solveLinear(A, b) {
  const d = b.length, M = A.map(r => r.slice()), x = b.slice();
  for (let c = 0; c < d; c++) {
    let piv = c;
    for (let r = c + 1; r < d; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (piv !== c) { [M[c], M[piv]] = [M[piv], M[c]]; [x[c], x[piv]] = [x[piv], x[c]]; }
    for (let r = c + 1; r < d; r++) {
      const f = M[r][c] / (M[c][c] || 1e-12);
      for (let k = c; k < d; k++) M[r][k] -= f * M[c][k];
      x[r] -= f * x[c];
    }
  }
  for (let r = d - 1; r >= 0; r--) { for (let k = r + 1; k < d; k++) x[r] -= M[r][k] * x[k]; x[r] /= (M[r][r] || 1e-12); }
  return x;
}

const featVec = (p, t, m) => [Math.log(p.tvl_usd), weibullSat(t), logOdds((m.categoryRates[p.category || 'Other'] || { rate: m.baseRate }).rate)];
const oddsProb = (p, t, m) => { const f = featVec(p, t, m); return sigmoid(m.weights[0] + m.weights[1] * (f[0] - m.means[0]) / m.stds[0] + m.weights[2] * (f[1] - m.means[1]) / m.stds[1] + m.weights[3] * (f[2] - m.means[2]) / m.stds[2]); };

function fitTokenOddsModel(rows, asOf, customLabels) {
  const y = customLabels || rows.map(p => (recordsNoToken(p) ? 0 : 1)), baseRate = bound(avg(y), 1e-6, 1 - 1e-6);
  const categoryRates = Object.create(null), ends = [0.5, 1, 1.5, 2, 3, Infinity];
  const ageBuckets = ['< 6 mo','6–12 mo','1–1.5 yr','1.5–2 yr','2–3 yr','3+ yr','Unlisted'].map(label => ({ label, n: 0, tok: 0, rate: null }));
  const days = rows.map(p => ageDays(asOf, p.listed_at));
  rows.forEach((p, i) => {
    const ck = p.category || 'Other', ce = categoryRates[ck] || (categoryRates[ck] = { n: 0, tok: 0, rate: baseRate });
    ce.n++; ce.tok += y[i];
    const bi = days[i] === null ? 6 : ends.findIndex(e => days[i] / 365 < e);
    ageBuckets[bi].n++; ageBuckets[bi].tok += y[i];
  });
  Object.values(categoryRates).forEach(c => { c.rate = (c.tok + 4 * baseRate) / (c.n + 4); });
  ageBuckets.forEach(b => { b.rate = b.n ? b.tok / b.n : null; });
  const part = { baseRate, categoryRates, ageBuckets, n: rows.length };
  const raw = rows.map((p, i) => featVec(p, yearsProxy(days[i]), part));
  const means = [0, 1, 2].map(j => avg(raw.map(r => r[j])));
  const stds = means.map((mu, j) => Math.sqrt(avg(raw.map(r => (r[j] - mu) ** 2))) || 1);
  const X = raw.map(r => [1, (r[0] - means[0]) / stds[0], (r[1] - means[1]) / stds[1], (r[2] - means[2]) / stds[2]]);
  const weights = [logOdds(baseRate), 0, 0, 0];
  for (let it = 0; it < 24; it++) {
    const g = [0, -3 * weights[1], -3 * weights[2], -3 * weights[3]], H = [[0,0,0,0],[0,3,0,0],[0,0,3,0],[0,0,0,3]];
    for (let i = 0; i < X.length; i++) {
      const r = X[i], pr = sigmoid(r[0]*weights[0] + r[1]*weights[1] + r[2]*weights[2] + r[3]*weights[3]), e = y[i] - pr, wt = Math.max(1e-6, pr * (1 - pr));
      for (let a = 0; a < 4; a++) { g[a] += r[a] * e; for (let b = 0; b < 4; b++) H[a][b] += wt * r[a] * r[b]; }
    }
    const step = solveLinear(H, g);
    step.forEach((v, j) => { weights[j] += v; });
    if (Math.max(...step.map(Math.abs)) < 1e-8) break;
  }
  return { ...part, means, stds, weights };
}

function computeLaunchHazard12m(p, om, asOf) {
  const d = ageDays(asOf, p.listed_at), t = yearsProxy(d), f = oddsProb(p, t, om), f1 = oddsProb(p, t + 1, om);
  return { ageDays: d, tYears: t, peerTokenRate: f, launchOdds12m: bound((f1 - f) / Math.max(0.05, 1 - f), 0.04, 0.85), isLegacyHoldout: d === null || d >= 1278, catTokenRate: (om.categoryRates[p.category || 'Other'] || { rate: om.baseRate }).rate };
}

const valStats = e => ({ n: e.length, medErr: Math.exp(qtl(asc(e.map(Math.abs)), 0.5)), rmsle: Math.sqrt(avg(e.map(v => v * v))) });
function clsStats(recs) {
  const pos = [], neg = [];
  let br = 0, bbr = 0, w = 0;
  for (const r of recs) { (r.y ? pos : neg).push(r.p); br += (r.p - r.y) ** 2; bbr += (r.base - r.y) ** 2; }
  for (const a of pos) for (const b of neg) w += a > b ? 1 : a === b ? 0.5 : 0;
  return { n: recs.length, auc: w / Math.max(1, pos.length * neg.length), brier: br / Math.max(1, recs.length), baseBrier: bbr / Math.max(1, recs.length) };
}
const starterVal = (p, asOf) => { const d = ageDays(asOf, p.listed_at) ?? 365; return Math.max(1, 0.25 * p.tvl_usd * (1 + bound(p.change_7d || 0, -60, 120) / 200) * (0.6 + 0.4 * Math.min(d, 1095) / 1095)); };

function evalValFold(tr, te, asOf, out) {
  const c = fitHuberSizeCurve(tr), pred = p => c.intercept + c.slope * Math.log(p.tvl_usd), res = tr.map(p => Math.log(p.mcap_usd) - pred(p));
  const fns = [p => p.change_7d || 0, p => ageDays(asOf, p.listed_at) ?? 365, p => Math.log(Math.max(1, p.chains.length))].map(fn => {
    const vs = tr.map(fn), mu = avg(vs);
    let xx = 1e-4, xy = 0;
    for (let i = 0; i < vs.length; i++) { const dx = vs[i] - mu; xx += dx * dx; xy += dx * res[i]; }
    const b = xy / xx; return p => b * (fn(p) - mu);
  });
  for (const p of te) {
    const y = Math.log(p.mcap_usd), e = pred(p) - y;
    out[0].push(e); out[1].push(Math.log(starterVal(p, asOf)) - y);
    fns.forEach((f, j) => out[j + 2].push(e + f(p)));
  }
}
function valCV(peers, asOf) {
  const b = [[],[],[],[],[]];
  for (let k = 0; k < 5; k++) evalValFold(peers.filter((_, i) => i % 5 !== k), peers.filter((_, i) => i % 5 === k), asOf, b);
  return b.map(valStats);
}
function oddsSplit(tr, te, asOf) {
  const m = fitTokenOddsModel(tr.map(x => x.p), asOf, tr.map(x => x.y));
  return te.map(x => ({ y: x.y, p: oddsProb(x.p, yearsProxy(ageDays(asOf, x.p.listed_at)), m), base: m.baseRate }));
}
function oddsCV(rows, y, asOf) {
  const c = [0, 0], it = rows.map((p, i) => ({ p, y: y[i], f: c[y[i]]++ % 5 })), out = [];
  for (let k = 0; k < 5; k++) out.push(...oddsSplit(it.filter(x => x.f !== k), it.filter(x => x.f === k), asOf));
  return clsStats(out);
}

function runOutOfSampleAudit(snap) {
  const { valuePeers, cleanAll } = partitionUniverse(snap), asOf = snap.as_of, rng = createRng(deriveSeed(snap));
  const cv = valCV(valuePeers, asOf), dated = valuePeers.filter(p => p.listed_at).sort((a, b) => lex(a.listed_at, b.listed_at) || bySlug(a, b));
  const cut = Math.floor(dated.length * 0.65), wb = [[],[],[],[],[]];
  evalValFold(dated.slice(0, cut), dated.slice(cut), asOf, wb);
  const y = cleanAll.map(p => (recordsNoToken(p) ? 0 : 1)), odds = oddsCV(cleanAll, y, asOf), recs = cleanAll.map((p, i) => ({ p, y: y[i] }));
  const split = clsStats(oddsSplit(recs.filter(x => x.p.tvl_usd < snap.floor_usd), recs.filter(x => x.p.tvl_usd >= snap.floor_usd), asOf));
  const pm = [], pr = [], pa = [], caps = valuePeers.map(p => p.mcap_usd);
  for (let s = 0; s < SHUFFLES; s++) {
    const sc = permute(caps, rng), nv = valCV(valuePeers.map((p, i) => ({ ...p, mcap_usd: sc[i] })), asOf)[0];
    pm.push(nv.medErr); pr.push(nv.rmsle); pa.push(oddsCV(cleanAll, permute(y, rng), asOf).auc);
  }
  return {
    cv, walk: [valStats(wb[0]), valStats(wb[1])], walkTrain: cut, odds, split, shuffles: SHUFFLES,
    valuePlacebo: { medErr: qtl(asc(pm), 0.5), rmsle: avg(pr), pValue: (1 + pr.filter(v => v <= cv[0].rmsle).length) / (SHUFFLES + 1) },
    oddsPlacebo: { auc: avg(pa), pValue: (1 + pa.filter(a => a >= odds.auc).length) / (SHUFFLES + 1) },
  };
}

function computeBootstrapBands(peers, rows, carryExp, seed) {
  const rng = createRng(seed ^ 0x9e3779b9), xs = peers.map(p => Math.log(p.tvl_usd)), ys = peers.map(p => Math.log(p.mcap_usd));
  const base = fitHuberSizeCurve(peers), res = asc(ys.map((y, i) => y - base.intercept - base.slope * xs[i]));
  const noise = permute(Array.from({ length: DRAWS }, (_, i) => Math.exp(qtl(res, (i + 0.5) / DRAWS))), rng);
  const ltvl = rows.map(r => Math.log(computeConditionalValue(r, base, carryExp).tvlCarried));
  const rs = rows.map(() => []), vs = rows.map(() => []), ord = rows.map((_, i) => i);
  for (let b = 0; b < DRAWS; b++) {
    const bx = new Array(xs.length), by = new Array(ys.length);
    for (let i = 0; i < xs.length; i++) { const k = Math.floor(rng() * xs.length); bx[i] = xs[k]; by[i] = ys[k]; }
    const m = solveHuber(bx, by), sc = rows.map((r, i) => Math.exp(m.intercept + m.slope * ltvl[i]) * r.launch_odds_12m);
    ord.sort((i, j) => (sc[j] - sc[i]) || bySlug(rows[i], rows[j]));
    ord.forEach((idx, pos) => { rs[idx].push(pos + 1); vs[idx].push(sc[idx] * noise[b]); });
  }
  return rows.map((_, i) => {
    const ra = asc(rs[i]), va = asc(vs[i]);
    return { value_p10_usd: Math.max(1, Math.round(qtl(va, 0.1))), value_p90_usd: Math.max(1, Math.round(qtl(va, 0.9))), rank_p10: Math.max(1, Math.floor(qtl(ra, 0.1))), rank_p90: Math.min(rows.length, Math.ceil(qtl(ra, 0.9))) };
  });
}

function findNearestPeers(row, peers, limit = 3) {
  const tgt = Math.log(Math.max(1, row.tvl_usd)), same = peers.filter(p => p.category === row.category);
  return (same.length >= 2 ? same : peers)
    .map(p => ({ slug: p.slug, name: p.name, symbol: p.symbol || '—', tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, dist: Math.abs(Math.log(Math.max(1, p.tvl_usd)) - tgt) + (p.category === row.category ? 0 : 1.5) }))
    .sort((a, b) => a.dist - b.dist || bySlug(a, b)).slice(0, limit);
}

const gasTier = c => (!c || L1_SET.has(c) ? 2 : L2_SET.has(c) ? 1 : 0);
const GAS = [{ tier: 'Fast L1', s: 0.35, w: 0.15, x: 0.25 }, { tier: 'L2', s: 1.2, w: 0.4, x: 0.8 }, { tier: 'L1', s: 14, w: 6, x: 10 }];
const EXECS = [
  { c: new Set(['Dexs','Liquidity Manager','Leveraged Farming']), f: 0.004, sm: 20, wm: 10, xm: 15, act: 'provide LP in a main pool', wk: 'check pool range and rebalance only if drifted' },
  { c: new Set(['Derivatives','Basis Trading','Prediction Market','Options']), f: 0.003, sm: 20, wm: 10, xm: 15, act: 'fund a margin or hedged collateral account', wk: 'review funding, margin buffer and volume rules' },
  { c: new Set(['Lending','CDP','CDP Manager','Restaking','Staking Pool','Collateral Markets']), f: 0.0012, sm: 15, wm: 7, xm: 12, act: 'supply eligible collateral', wk: 'check utilization and health factor each epoch' },
];
const FALLBACK = { f: 0.001, sm: 15, wm: 6, xm: 12, act: 'deposit into an eligible vault or pool', wk: 'verify receipt accrual and points rules' };
const ACTS = {
  CDP: 'deposit collateral in a minting vault', 'CDP Manager': 'fund a managed collateral vault',
  Restaking: 'delegate into a supported restaking vault', 'Staking Pool': 'stake native assets in a documented pool',
  'Risk Curators': 'deposit into a curated institutional vault', 'Onchain Capital Allocator': 'subscribe to an allocation vault',
  Yield: 'deposit into a base yield vault', 'Yield Aggregator': 'allocate into a strategy vault',
  RWA: 'confirm eligibility and hold the yield asset', 'Stablecoin Wrapper': 'mint or wrap the stable asset',
  Insurance: 'purchase an eligible cover policy', 'Prediction Market': 'place a capped-risk market position',
};
const execFor = cat => EXECS.find(e => e.c.has(cat)) || FALLBACK;

function computeFarmEconomics(row, p = DEFAULT_PARAMS) {
  const ch = (row.chains || []).slice().sort((a, b) => gasTier(a) - gasTier(b) || lex(a, b))[0] || 'Unreported';
  const g = GAS[ch === 'Unreported' ? 2 : gasTier(ch)], e = execFor(row.category), d = row.age_days;
  const holdDays = d !== null && d < 180 ? 90 : d !== null && d < 540 ? 60 : 45, weeks = Math.ceil(holdDays / 7);
  const gasTotalUsd = g.s + g.w * weeks + g.x, grossYieldRate = (p.airdropPct / 100) * (row.implied_value_usd / Math.max(1, row.tvl_usd));
  const oppRate = (p.oppAprPct / 100) * (holdDays / 365), carryCostRate = oppRate + e.f;
  const grossEvUsd = grossYieldRate * p.capital, oppCostUsd = oppRate * p.capital, frictionUsd = e.f * p.capital;
  const totalCostUsd = gasTotalUsd + oppCostUsd + frictionUsd, netEvUsd = grossEvUsd - totalCostUsd;
  const totalHours = (e.sm + e.wm * weeks + e.xm) / 60, netPerHr = netEvUsd / totalHours;
  const breakevenCapital = grossYieldRate > carryCostRate ? Math.round(gasTotalUsd / (grossYieldRate - carryCostRate)) : null;
  const verdict = row.live_sibling ? (netEvUsd > 0 ? 'MARGINAL' : 'SKIP') : (netEvUsd >= 5 && netPerHr >= 8 ? 'FARM' : netEvUsd > -4 ? 'MARGINAL' : 'SKIP');
  const gasSaved = (row.chains || []).includes('Ethereum') && ch !== 'Ethereum' ? Math.max(0, 24 + 6 * weeks - gasTotalUsd) : 0;
  return { recommendedChain: ch, tier: g.tier, setupGas: g.s, weeklyGas: g.w, exitGas: g.x, setupMin: e.sm, weeklyMin: e.wm, exitMin: e.xm, holdDays, weeks, gasTotalUsd, grossEvUsd, oppCostUsd, frictionRate: e.f, frictionUsd, totalCostUsd, netEvUsd, totalHours, netPerHr, breakevenCapital, verdict, gasSaved };
}

const fmtSigned = v => (v < 0 ? '−$' : '$') + Math.abs(v).toFixed(2);

function buildConcreteFarmPlan(r, e, p = DEFAULT_PARAMS) {
  const ch = e.recommendedChain, ep = execFor(r.category), act = ACTS[r.category] || ep.act;
  const flow = r.change_7d === null ? '7d TVL n/a' : `7d TVL ${r.change_7d > 0 ? '+' : ''}${r.change_7d.toFixed(1)}%`;
  const notes = [r.tier === 'off_wl' ? 'Parent link inferred.' : '', r.live_sibling ? `Live sibling ${r.live_sibling.symbol} detected.` : '', r.isLegacyHoldout ? 'Legacy holdout.' : ''].filter(Boolean).join(' ');
  const mk = (title, text, cost, time) => ({ title, text, cost, time, fullText: `${title} — ${text} | Cost: ${cost} · Time: ${time}` });
  const save = e.gasSaved > 0 ? ` Saves ${fmtSigned(e.gasSaved)} vs ETH L1.` : '';
  const be = e.breakevenCapital === null ? 'No positive break-even at this dilution.' : `Break-even $${e.breakevenCapital}.`;
  return [
    mk('Isolate wallet & chain', `Fund a clean wallet on ${ch} for ${r.name} and verify official contracts.${save}`, '$0 fee', '5 min'),
    mk('Open core position', `On ${ch}, ${act} on ${r.name} with $${p.capital} after checking caps and exit depth.`, `${fmtSigned(e.setupGas)} gas`, `${e.setupMin} min`),
    mk('Weekly cadence', `For ${e.weeks} weeks on ${ch}, ${ep.wk} on ${r.name} per published points rules.`, `${fmtSigned(e.weeklyGas)}/wk`, `${e.weeklyMin}m/wk`),
    mk('Hold & dilution check', `Hold ${r.name} for ${e.holdDays} days (${flow}); carry modeled at ${p.oppAprPct}% APR.`, `${fmtSigned(e.oppCostUsd)} carry`, `${e.holdDays} days`),
    mk('Economics verdict', `${e.verdict}: Gross ${fmtSigned(e.grossEvUsd)} − Cost ${fmtSigned(e.totalCostUsd)} = Net ${fmtSigned(e.netEvUsd)} (${fmtSigned(e.netPerHr)}/h). ${be}${notes ? ' ' + notes : ''}`, `${fmtSigned(e.totalCostUsd)} total`, `${e.totalHours.toFixed(2)} hr`),
    mk('Verify claim & unwind', `Use only ${r.name} official docs for claims, never pay claim fees, exit on ${ch}, revoke approvals.`, `${fmtSigned(e.exitGas)} exit`, `${e.exitMin} min`),
  ];
}

function validateBoardRows(snap, rows) {
  const valid = new Set(snap.protocols.map(p => p.slug)), seen = new Set();
  if (rows.length < 100 || rows.length > 4000) return 'Row count out of bounds';
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!valid.has(r.slug) || seen.has(r.slug) || !/^\S{1,128}$/.test(r.slug) || !r.name.trim()) return 'Invalid row: ' + r.slug;
    if (r.rank !== i + 1 || !Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd < 1 || r.implied_value_usd > 1e14) return 'Invalid rank/value: ' + r.slug;
    if (i > 0 && rows[i - 1].implied_value_usd < r.implied_value_usd) return 'Non-monotonic implied value';
    if (!Array.isArray(r.farm_steps) || r.farm_steps.length !== 6 || r.farm_steps.some(s => String(s).trim().length < 20 || String(s).trim().length > 600)) return 'Invalid farm_steps: ' + r.slug;
    seen.add(r.slug);
  }
  if (snap.watchlist.some(s => !seen.has(s))) return 'Missing watchlist slug';
  return rows[0].implied_value_usd === rows[rows.length - 1].implied_value_usd ? 'Constant implied values' : null;
}

function scoreScenario(snap, params, fit) {
  const cfg = { ...DEFAULT_PARAMS, ...params }, u = fit.universe;
  const scored = u.rankedPool.map(p => {
    const v = computeConditionalValue(p, fit.sizeCurve, cfg.carryExp), o = computeLaunchHazard12m(p, fit.oddsModel, snap.as_of);
    return { ...p, token_status: 'No token on record', age_days: o.ageDays, live_sibling: fit.siblings[p.slug], isLegacyHoldout: o.isLegacyHoldout, conditional_value_usd: Math.round(v.condValue), implied_value_usd: Math.max(1, Math.round(v.condValue * o.launchOdds12m)), launch_odds_12m: o.launchOdds12m, peer_token_rate: o.peerTokenRate, catTokenRate: o.catTokenRate };
  }).sort((a, b) => (b.implied_value_usd - a.implied_value_usd) || bySlug(a, b));
  const bands = computeBootstrapBands(u.valuePeers, scored, cfg.carryExp, deriveSeed(snap));
  const uiRows = scored.map((r, i) => {
    const en = { ...r, ...bands[i], rank: i + 1 }, econ = computeFarmEconomics(en, cfg), steps = buildConcreteFarmPlan(en, econ, cfg);
    return { ...en, farm_verdict: econ.verdict, farm_net_usd: econ.netEvUsd, farm_net_per_hr: econ.netPerHr, farm_steps: steps.map(s => s.fullText), econ, steps };
  });
  const boardRows = uiRows.map(({ econ, steps, ...rest }) => rest), issue = validateBoardRows(snap, boardRows);
  if (issue) throw new Error(issue);
  const cnt = t => u.rankedPool.filter(r => r.tier === t).length;
  return { boardRows, uiRows, livePeers: u.live, excludedRows: u.excluded, ledger: { ranked: u.rankedPool.length, live: u.live.length, excluded: u.excluded.length, total: u.rankedPool.length + u.live.length + u.excluded.length, watchlist: cnt('watchlist'), early: cnt('early'), off_wl: cnt('off_wl') }, sizeCurve: fit.sizeCurve, oddsModel: fit.oddsModel, audit: fit.audit, params: cfg, fit };
}

function buildFullRadar(snap, params) {
  const u = partitionUniverse(snap);
  return scoreScenario(snap, params, { universe: u, sizeCurve: fitHuberSizeCurve(u.valuePeers), oddsModel: fitTokenOddsModel(u.cleanAll, snap.as_of), audit: runOutOfSampleAudit(snap), siblings: detectLiveSiblings(snap, u.live) });
}

const api = { defaults: DEFAULT_PARAMS, recordsNoToken, partitionUniverse, detectLiveSiblings, fitHuberSizeCurve, computeConditionalValue, fitTokenOddsModel, computeLaunchHazard12m, runOutOfSampleAudit, computeBootstrapBands, findNearestPeers, computeFarmEconomics, buildConcreteFarmPlan, buildFullRadar, scoreScenario, validateBoardRows };
if (typeof window !== 'undefined') window.VantageModel = api;
if (typeof globalThis !== 'undefined') globalThis.VantageModel = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
