// Vantage Token Radar v4 — Empirical Size-Curve Valuation, 12m Weibull Hazard & Dual-Horizon Farm Economics
(function(){
'use strict';
const {abs,ceil,exp,floor,imul,log,max,min,pow,round,sqrt}=Math;
const DEF={capital:2500,airdropPct:10,oppAprPct:4.5,carryExp:.45};
const DAY=864e5,TAU=3,SHUF=80,DRW=60,S=s=>new Set(s.split('|'));
const EX_C=S('Bridge|Canonical Bridge|Liquid Staking|Liquid Restaking|Restaked BTC|CEX');
const V_RE=/\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/,W_RE=/\b(wrapped|staked|staking)\b/i,E_RE=/^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
const GEN=S('meta|open|true|gold|hash|zero|blue|coin|swap|base|core|safe|bank|cash|omni|real|star|moon|fast|high');
const L1=S('Ethereum|Bitcoin|Bittensor'),L2=S('Base|Arbitrum|Optimism|Ink|zkSync Era|Starknet|Mantle|Linea|Scroll|Blast|Mode|World Chain|Manta|Morph|Unichain|Katana|Plume Mainnet|Mezo|BSquared|BOB|Swellchain|Citrea|Abstract');

const bnd=(v,lo,hi)=>v<lo?lo:v>hi?hi:v,lex=(a,b)=>a<b?-1:a>b?1:0,byS=(a,b)=>lex(a.slug,b.slug);
const avg=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:0,asc=a=>a.slice().sort((x,y)=>x-y);
const qtl=(s,p)=>{const x=(s.length-1)*p,i=floor(x);return s[i]+(x-i)*(s[ceil(x)]-s[i]);};
const noTok=p=>p.mcap_usd===null&&p.gecko_id===null&&p.symbol===null;

const mkRng=seed=>{let st=seed>>>0;return()=>{st=(st+0x6d2b79f5)|0;let t=imul(st^(st>>>15),1|st);t^=t+imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};};
const dSeed=s=>{let h=s.protocols.length>>>0;for(let i=0;i<s.as_of.length;i++)h=imul(h^s.as_of.charCodeAt(i),16777619)>>>0;return h;};
const perm=(a,rng)=>{const o=a.slice();for(let i=o.length-1;i>0;i--){const j=floor(rng()*(i+1));[o[i],o[j]]=[o[j],o[i]];}return o;};
const exWhy=p=>{const c=p.category||'';if(EX_C.has(c))return c==='CEX'?'CEX':c.includes('Bridge')?'Bridge / Wrapper':'Staked / Restaked';if(V_RE.test(p.name))return'Versioned release';if(E_RE.test(p.name))return'Exchange product';return W_RE.test(p.name)?(/\bwrapped\b/i.test(p.name)?'Bridge / Wrapper':'Staked / Restaked'):'';};
const ageD=(asOf,ls)=>{if(!ls)return null;const a=Date.parse(asOf+'T00:00:00Z'),b=Date.parse(ls+'T00:00:00Z');return Number.isFinite(a)&&Number.isFinite(b)?max(0,floor((a-b)/DAY)):null;};

// Keep one canonical issuer per live symbol so multi-version releases do not duplicate odds labels.
function dedupCleanIssuers(cleanAll, asOf) {
  const bySym = new Map(), preToken = [];
  for (const p of cleanAll) {
    if (noTok(p)) { preToken.push(p); continue; }
    const sym = (p.symbol || p.slug).toUpperCase(), prev = bySym.get(sym), hasCap = p.mcap_usd > 0, prevCap = prev && prev.mcap_usd > 0;
    if (!prev || (hasCap && !prevCap) || (hasCap === prevCap && (ageD(asOf, p.listed_at) ?? 99999) > (ageD(asOf, prev.listed_at) ?? 99999))) bySym.set(sym, p);
  }
  return [...bySym.values(), ...preToken].sort(byS);
}
function partitionUniverse(snap){
  const wl=new Set(snap.watchlist),live=[],excluded=[],rankedPool=[],cleanAll=[],valuePeers=[];
  for(const p of snap.protocols.slice().sort(byS)){
    const why=exWhy(p);if(!why)cleanAll.push(p);
    if(!noTok(p)){live.push(p);if(p.category!=='CEX'&&p.mcap_usd>0&&p.tvl_usd>0)valuePeers.push(p);}
    else if(why)excluded.push({...p,exclude_reason:why});
    else rankedPool.push({...p,tier:wl.has(p.slug)?'watchlist':p.tvl_usd<snap.floor_usd?'early':'off_wl'});
  }
  return{live,excluded,rankedPool,cleanAll,oddsCohort:dedupCleanIssuers(cleanAll,snap.as_of),valuePeers};
}
const findSibs=(snap,live)=>{const rt=new Map(),res=Object.create(null);for(const lp of live.slice().sort(byS)){const r=lp.slug.split('-')[0];if(r.length>=4&&!GEN.has(r)&&lp.symbol&&!rt.has(r))rt.set(r,{slug:lp.slug,symbol:lp.symbol});}for(const p of snap.protocols)if(noTok(p))res[p.slug]=rt.get(p.slug.split('-')[0])||null;return res;};

const yrs=d=>d===null?5:d/365,wSat=t=>1-exp(-pow(max(0,t)/TAU,1.5));
const logit=p=>{const c=bnd(p,1e-7,1-1e-7);return log(c/(1-c));},sig=z=>z>=0?1/(1+exp(-z)):exp(z)/(1+exp(z));

// IRLS Huber regression: ln(mcap_usd) = intercept + slope * ln(tvl_usd) on non-CEX live-token peers.
function solveHuber(xs, ys) {
  const n = xs.length, mx = avg(xs), my = avg(ys), buf = new Float64Array(n), mid = n >> 1;
  let xx0 = 1e-4, xy0 = 0;
  for (let i = 0; i < n; i++) { const dx = xs[i] - mx; xx0 += dx * dx; xy0 += dx * (ys[i] - my); }
  let slope = xy0 / xx0, intercept = my - slope * mx, mad = 1;
  for (let it = 0; it < 28; it++) {
    for (let i = 0; i < n; i++) buf[i] = abs(ys[i] - intercept - slope * xs[i]);
    buf.sort(); mad = 1.4826 * (n % 2 ? buf[mid] : .5 * (buf[mid - 1] + buf[mid]));
    const thr = max(1e-8, 1.35 * mad);
    let sw = 0, sx = 0, sy = 0, sxx = 1e-4, sxy = 0;
    for (let i = 0; i < n; i++) {
      const r = abs(ys[i] - intercept - slope * xs[i]), w = r <= thr ? 1 : thr / r, dx = xs[i] - mx, dy = ys[i] - my;
      sw += w; sx += w * dx; sy += w * dy; sxx += w * dx * dx; sxy += w * dx * dy;
    }
    const nextSlope = (sxy - sx * sy / sw) / (sxx - sx * sx / sw), nextIntercept = my + sy / sw - nextSlope * (mx + sx / sw);
    const done = abs(nextSlope - slope) + abs(nextIntercept - intercept) < 1e-7;
    slope = nextSlope; intercept = nextIntercept; if (done) break;
  }
  return { intercept, slope, mad, n };
}

function fitHuberSizeCurve(peers) {
  const xs = peers.map(p => log(p.tvl_usd)), ys = peers.map(p => log(p.mcap_usd)), fit = solveHuber(xs, ys), my = avg(ys);
  const res = asc(ys.map((y, i) => y - fit.intercept - fit.slope * xs[i])), tvls = peers.map(p => p.tvl_usd);
  const sse = res.reduce((s, r) => s + r * r, 0), sst = ys.reduce((s, y) => s + (y - my) ** 2, 0);
  return { ...fit, r2: sst > 0 ? 1 - sse / sst : 0, peersSummary: { p10: qtl(res, .1), p90: qtl(res, .9), minTvl: min(...tvls), maxTvl: max(...tvls) } };
}

function computeConditionalValue(p, curve, carryExp = DEF.carryExp) {
  const clamped7d = bnd(p.change_7d === null ? 0 : p.change_7d, -40, 80);
  const carryFactor = pow(1 + clamped7d / 100, bnd(carryExp, 0, 1));
  const tvlCarried = max(1, p.tvl_usd * carryFactor);
  const condValue = exp(curve.intercept + curve.slope * log(tvlCarried));
  return { tvlCarried, carryFactor, condValue, clamped7d, growthUnreported: p.change_7d === null };
}

const solveLin=(A,b)=>{const d=b.length,M=A.map(r=>r.slice()),x=b.slice();for(let c=0;c<d;c++){let pv=c;for(let r=c+1;r<d;r++)if(abs(M[r][c])>abs(M[pv][c]))pv=r;if(pv!==c){[M[c],M[pv]]=[M[pv],M[c]];[x[c],x[pv]]=[x[pv],x[c]];}for(let r=c+1;r<d;r++){const f=M[r][c]/(M[c][c]||1e-12);for(let k=c;k<d;k++)M[r][k]-=f*M[c][k];x[r]-=f*x[c];}}for(let r=d-1;r>=0;r--){for(let k=r+1;k<d;k++)x[r]-=M[r][k]*x[k];x[r]/=(M[r][r]||1e-12);}return x;};
const fVec=(p,t,m)=>[log(p.tvl_usd),wSat(t),logit((m.categoryRates[p.category||'Other']||{rate:m.baseRate}).rate)];
const oProb=(p,t,m)=>{const f=fVec(p,t,m),w=m.weights;return sig(w[0]+w[1]*(f[0]-m.means[0])/m.stds[0]+w[2]*(f[1]-m.means[1])/m.stds[1]+w[3]*(f[2]-m.means[2])/m.stds[2]);};

// L2-regularized Newton-Raphson logistic model: P(token | TVL, Weibull age saturation, Empirical-Bayes category rate).
function fitTokenOddsModel(rows, asOf, customLabels) {
  const y = customLabels || rows.map(p => (noTok(p) ? 0 : 1)), baseRate = bnd(avg(y), 1e-6, 1 - 1e-6);
  const categoryRates = Object.create(null), ends = [.5, 1, 1.5, 2, 3, Infinity];
  const ageBuckets = '< 6 mo|6–12 mo|1–1.5 yr|1.5–2 yr|2–3 yr|3+ yr|Unlisted'.split('|').map(label => ({ label, n: 0, tok: 0, rate: null }));
  const days = rows.map(p => ageD(asOf, p.listed_at));
  rows.forEach((p, i) => {
    const ck = p.category || 'Other', ce = categoryRates[ck] || (categoryRates[ck] = { n: 0, tok: 0, rate: baseRate });
    ce.n++; ce.tok += y[i];
    const bi = days[i] === null ? 6 : ends.findIndex(e => days[i] / 365 < e);
    ageBuckets[bi].n++; ageBuckets[bi].tok += y[i];
  });
  Object.values(categoryRates).forEach(c => { c.rate = (c.tok + 4 * baseRate) / (c.n + 4); });
  ageBuckets.forEach(b => { b.rate = b.n ? b.tok / b.n : null; });
  const part = { baseRate, categoryRates, ageBuckets, n: rows.length };
  const raw = rows.map((p, i) => fVec(p, yrs(days[i]), part));
  const means = [0, 1, 2].map(j => avg(raw.map(r => r[j]))), stds = means.map((mu, j) => sqrt(avg(raw.map(r => (r[j] - mu) ** 2))) || 1);
  const X = raw.map(r => [1, (r[0] - means[0]) / stds[0], (r[1] - means[1]) / stds[1], (r[2] - means[2]) / stds[2]]);
  const weights = [logit(baseRate), 0, 0, 0];
  for (let it = 0; it < 24; it++) {
    const g = [0, -3 * weights[1], -3 * weights[2], -3 * weights[3]], H = [[0,0,0,0],[0,3,0,0],[0,0,3,0],[0,0,0,3]];
    for (let i = 0; i < X.length; i++) {
      const r = X[i], pr = sig(r[0] * weights[0] + r[1] * weights[1] + r[2] * weights[2] + r[3] * weights[3]);
      const err = y[i] - pr, wt = max(1e-6, pr * (1 - pr));
      for (let a = 0; a < 4; a++) { g[a] += r[a] * err; for (let b = 0; b < 4; b++) H[a][b] += wt * r[a] * r[b]; }
    }
    const step = solveLin(H, g); step.forEach((v, j) => { weights[j] += v; });
    if (max(...step.map(abs)) < 1e-8) break;
  }
  return { ...part, means, stds, weights };
}

function computeLaunchHazard12m(p, om, asOf) {
  const d = ageD(asOf, p.listed_at), t = yrs(d), fNow = oProb(p, t, om), fNext = oProb(p, t + 1, om);
  const launchOdds12m = bnd((fNext - fNow) / max(.05, 1 - fNow), .04, .85);
  return { ageDays: d, tYears: t, peerTokenRate: fNow, launchOdds12m, isLegacyHoldout: d === null || d >= 1278, catTokenRate: (om.categoryRates[p.category || 'Other'] || { rate: om.baseRate }).rate };
}

const vSt=e=>({n:e.length,medErr:exp(qtl(asc(e.map(abs)),.5)),rmsle:sqrt(avg(e.map(v=>v*v)))});
const cSt=rs=>{const pos=[],neg=[];let br=0,bb=0,w=0;for(const r of rs){(r.y?pos:neg).push(r.p);br+=(r.p-r.y)**2;bb+=(r.base-r.y)**2;}for(const a of pos)for(const b of neg)w+=a>b?1:a===b?.5:0;const n=max(1,rs.length);return{n:rs.length,auc:w/max(1,pos.length*neg.length),brier:br/n,baseBrier:bb/n};};
const sVal=(p,asOf)=>{const d=ageD(asOf,p.listed_at)??365;return max(1,.25*p.tvl_usd*(1+bnd(p.change_7d||0,-60,120)/200)*(.6+.4*min(d,1095)/1095));};
const evFold=(tr,te,asOf,out)=>{const c=fitHuberSizeCurve(tr),pr=p=>c.intercept+c.slope*log(p.tvl_usd),res=tr.map(p=>log(p.mcap_usd)-pr(p)),fns=[p=>p.change_7d||0,p=>ageD(asOf,p.listed_at)??365,p=>log(max(1,p.chains.length))].map(fn=>{const vs=tr.map(fn),mu=avg(vs);let xx=1e-4,xy=0;for(let i=0;i<vs.length;i++){const dx=vs[i]-mu;xx+=dx*dx;xy+=dx*res[i];}const b=xy/xx;return p=>b*(fn(p)-mu);});for(const p of te){const y=log(p.mcap_usd),e=pr(p)-y;out[0].push(e);out[1].push(log(sVal(p,asOf))-y);fns.forEach((f,j)=>out[j+2].push(e+f(p)));}};
const valCV=(ps,asOf)=>{const b=[[],[],[],[],[]];for(let k=0;k<5;k++)evFold(ps.filter((_,i)=>i%5!==k),ps.filter((_,i)=>i%5===k),asOf,b);return b.map(vSt);};
const oSpl=(tr,te,asOf)=>{const m=fitTokenOddsModel(tr.map(x=>x.p),asOf,tr.map(x=>x.y));return te.map(x=>({y:x.y,p:oProb(x.p,yrs(ageD(asOf,x.p.listed_at)),m),base:m.baseRate}));};
const oCV=(rs,y,asOf)=>{const c=[0,0],it=rs.map((p,i)=>({p,y:y[i],f:c[y[i]]++%5})),out=[];for(let k=0;k<5;k++)out.push(...oSpl(it.filter(x=>x.f!==k),it.filter(x=>x.f===k),asOf));return cSt(out);};
function runOutOfSampleAudit(snap){
  const{valuePeers:vp,oddsCohort:oc}=partitionUniverse(snap),asOf=snap.as_of,rng=mkRng(dSeed(snap));
  const cv=valCV(vp,asOf),dt=vp.filter(p=>p.listed_at).sort((a,b)=>lex(a.listed_at,b.listed_at)||byS(a,b));
  const cut=floor(dt.length*.65),wb=[[],[],[],[],[]];evFold(dt.slice(0,cut),dt.slice(cut),asOf,wb);
  const y=oc.map(p=>noTok(p)?0:1),odds=oCV(oc,y,asOf),rc=oc.map((p,i)=>({p,y:y[i]}));
  const split=cSt(oSpl(rc.filter(x=>x.p.tvl_usd<snap.floor_usd),rc.filter(x=>x.p.tvl_usd>=snap.floor_usd),asOf));
  const pm=[],pr=[],pa=[],caps=vp.map(p=>p.mcap_usd);
  for(let s=0;s<SHUF;s++){const sc=perm(caps,rng),nv=valCV(vp.map((p,i)=>({...p,mcap_usd:sc[i]})),asOf)[0];pm.push(nv.medErr);pr.push(nv.rmsle);pa.push(oCV(oc,perm(y,rng),asOf).auc);}
  return{cv,walk:[vSt(wb[0]),vSt(wb[1])],walkTrain:cut,odds,split,shuffles:SHUF,valuePlacebo:{medErr:qtl(asc(pm),.5),rmsle:avg(pr),pValue:(1+pr.filter(v=>v<=cv[0].rmsle).length)/(SHUF+1)},oddsPlacebo:{auc:avg(pa),pValue:(1+pa.filter(a=>a>=odds.auc).length)/(SHUF+1)}};
}
function bootBands(peers,rows,cExp,seed){
  const rng=mkRng(seed^0x9e3779b9),xs=peers.map(p=>log(p.tvl_usd)),ys=peers.map(p=>log(p.mcap_usd)),base=fitHuberSizeCurve(peers);
  const res=asc(ys.map((y,i)=>y-base.intercept-base.slope*xs[i])),ns=perm(Array.from({length:DRW},(_,i)=>exp(qtl(res,(i+.5)/DRW))),rng);
  const lt=rows.map(r=>log(computeConditionalValue(r,base,cExp).tvlCarried)),rs=rows.map(()=>[]),vs=rows.map(()=>[]),ord=rows.map((_,i)=>i);
  for(let b=0;b<DRW;b++){const bx=new Array(xs.length),by=new Array(ys.length);for(let i=0;i<xs.length;i++){const k=floor(rng()*xs.length);bx[i]=xs[k];by[i]=ys[k];}const m=solveHuber(bx,by),sc=rows.map((r,i)=>exp(m.intercept+m.slope*lt[i])*r.launch_odds_12m);ord.sort((i,j)=>(sc[j]-sc[i])||byS(rows[i],rows[j]));ord.forEach((idx,pos)=>{rs[idx].push(pos+1);vs[idx].push(sc[idx]*ns[b]);});}
  const rnd=v=>max(1,round(v));
  return rows.map((_,i)=>{const ra=asc(rs[i]),va=asc(vs[i]);return{value_p10_usd:rnd(qtl(va,.1)),value_p25_usd:rnd(qtl(va,.25)),value_p75_usd:rnd(qtl(va,.75)),value_p90_usd:rnd(qtl(va,.9)),rank_p10:max(1,floor(qtl(ra,.1))),rank_p90:min(rows.length,ceil(qtl(ra,.9)))};});
}
const findNearestPeers=(row,peers,lim=3)=>{const tgt=log(max(1,row.tvl_usd)),same=peers.filter(p=>p.category===row.category);return(same.length>=2?same:peers).map(p=>({slug:p.slug,name:p.name,symbol:p.symbol||'—',tvl_usd:p.tvl_usd,mcap_usd:p.mcap_usd,dist:abs(log(max(1,p.tvl_usd))-tgt)+(p.category===row.category?0:1.5)})).sort((a,b)=>a.dist-b.dist||byS(a,b)).slice(0,lim);};

const gTier=c=>!c||L1.has(c)?2:L2.has(c)?1:0;
const GAS=[{tier:'Fast L1',s:.35,w:.15,x:.25},{tier:'L2',s:1.2,w:.4,x:.8},{tier:'L1',s:14,w:6,x:10}];
const EXECS=[
  {c:S('Dexs|Liquidity Manager|Leveraged Farming'),f:.004,sm:20,wm:10,xm:15,act:'provide LP in a main pool',wk:'check pool range and rebalance only if drifted'},
  {c:S('Derivatives|Basis Trading|Prediction Market|Options'),f:.003,sm:20,wm:10,xm:15,act:'fund a margin or hedged collateral account',wk:'review funding, margin buffer and volume rules'},
  {c:S('Lending|CDP|CDP Manager|Restaking|Staking Pool|Collateral Markets'),f:.0012,sm:15,wm:7,xm:12,act:'supply eligible collateral',wk:'check utilization and health factor each epoch'},
];
const FALL={f:.001,sm:15,wm:6,xm:12,act:'deposit into an eligible vault or pool',wk:'verify receipt accrual and points rules'};
const ACTS={CDP:'deposit collateral in a minting vault','CDP Manager':'fund a managed collateral vault',Restaking:'delegate into a supported restaking vault','Staking Pool':'stake native assets in a documented pool','Risk Curators':'deposit into a curated institutional vault','Onchain Capital Allocator':'subscribe to an allocation vault',Yield:'deposit into a base yield vault','Yield Aggregator':'allocate into a strategy vault',RWA:'confirm eligibility and hold the yield asset','Stablecoin Wrapper':'mint or wrap the stable asset',Insurance:'purchase an eligible cover policy','Prediction Market':'place a capped-risk market position'};
const exFor=cat=>EXECS.find(e=>e.c.has(cat))||FALL;

// Pro-rata farm economics with dual-horizon sensitivity:
// (1) Lock-in exit: holdDays locks eligibility across 12m launch hazard; (2) Hold-to-TGE window: constant-hazard within holdDays.
function computeFarmEconomics(row, params = DEF) {
  const chain = (row.chains || []).slice().sort((a, b) => gTier(a) - gTier(b) || lex(a, b))[0] || 'Unreported';
  const g = GAS[chain === 'Unreported' ? 2 : gTier(chain)], exec = exFor(row.category), age = row.age_days;
  const holdDays = age !== null && age < 180 ? 90 : age !== null && age < 540 ? 60 : 45, weeks = ceil(holdDays / 7);
  const gasTotalUsd = g.s + g.w * weeks + g.x;
  const grossYieldRate = (params.airdropPct / 100) * (row.implied_value_usd / max(1, row.tvl_usd));
  const oppRate = (params.oppAprPct / 100) * (holdDays / 365);
  const grossEvUsd = grossYieldRate * params.capital, oppCostUsd = oppRate * params.capital, frictionUsd = exec.f * params.capital;
  const totalCostUsd = gasTotalUsd + oppCostUsd + frictionUsd, netEvUsd = grossEvUsd - totalCostUsd;
  const totalHours = (exec.sm + exec.wm * weeks + exec.xm) / 60, netPerHr = netEvUsd / totalHours;
  const breakevenCapital = grossYieldRate > oppRate + exec.f ? round(gasTotalUsd / (grossYieldRate - oppRate - exec.f)) : null;

  const odds12m = row.launch_odds_12m || .04;
  const windowOdds = 1 - pow(1 - odds12m, holdDays / 365);
  const windowNetUsd = grossEvUsd * (windowOdds / odds12m) - totalCostUsd;
  const fullConditionalPayout = (params.airdropPct / 100) * (row.conditional_value_usd / max(1, row.tvl_usd)) * params.capital;
  const breakevenOdds = fullConditionalPayout > 0 ? totalCostUsd / fullConditionalPayout : null;

  const verdict = row.live_sibling ? (netEvUsd > 0 ? 'MARGINAL' : 'SKIP') : (netEvUsd >= 5 && netPerHr >= 8 ? 'FARM' : netEvUsd > -4 ? 'MARGINAL' : 'SKIP');
  const gasSaved = (row.chains || []).includes('Ethereum') && chain !== 'Ethereum' ? max(0, 24 + 6 * weeks - gasTotalUsd) : 0;
  return { recommendedChain: chain, tier: g.tier, g, exec, holdDays, weeks, gasTotalUsd, grossEvUsd, oppCostUsd, frictionUsd, totalCostUsd, netEvUsd, totalHours, netPerHr, breakevenCapital, windowOdds, windowNetUsd, breakevenOdds, verdict, gasSaved };
}

const fS=v=>(v<0?'−$':'$')+abs(v).toFixed(2),mkS=(title,text,cost,time)=>({title,text,cost,time,fullText:`${title} — ${text} | Cost: ${cost} · Time: ${time}`});
function buildConcreteFarmPlan(r, e, p = DEF) {
  const ch = e.recommendedChain, ep = e.exec, act = ACTS[r.category] || ep.act;
  const flow = r.change_7d === null ? '7d TVL n/a' : `7d TVL ${r.change_7d > 0 ? '+' : ''}${r.change_7d.toFixed(1)}%`;
  const notes = [r.tier === 'off_wl' ? 'Parent link inferred.' : '', r.live_sibling ? `Live sibling ${r.live_sibling.symbol} detected.` : '', r.isLegacyHoldout ? 'Legacy holdout.' : ''].filter(Boolean).join(' ');
  const save = e.gasSaved > 0 ? ` Saves ${fS(e.gasSaved)} vs ETH L1.` : '';
  const beCap = e.breakevenCapital === null ? 'No positive break-even' : `Break-even $${e.breakevenCapital}`;
  const beOdds = e.breakevenOdds !== null && e.breakevenOdds <= 1 ? ` / ${(100 * e.breakevenOdds).toFixed(1)}% odds.` : '.';
  return [
    mkS('Isolate wallet & chain', `Fund a clean wallet on ${ch} for ${r.name} and verify official contracts.${save}`, '$0 fee', '5 min'),
    mkS('Open core position', `On ${ch}, ${act} on ${r.name} with $${p.capital} after checking caps and exit depth.`, `${fS(e.g.s)} gas`, `${ep.sm} min`),
    mkS('Weekly cadence', `For ${e.weeks} weeks on ${ch}, ${ep.wk} on ${r.name} per published points rules.`, `${fS(e.g.w)}/wk`, `${ep.wm}m/wk`),
    mkS('Hold & eligibility check', `Hold ${r.name} for ${e.holdDays} days (${flow}); carry at ${p.oppAprPct}% APR. Verify if post-exit points stay eligible.`, `${fS(e.oppCostUsd)} carry`, `${e.holdDays} days`),
    mkS('Dual-horizon verdict', `${e.verdict}: Lock-in 12m Net ${fS(e.netEvUsd)} (${fS(e.netPerHr)}/h) vs ${e.holdDays}d-only ${fS(e.windowNetUsd)} (${(100 * e.windowOdds).toFixed(1)}% odds). ${beCap}${beOdds}${notes ? ' ' + notes : ''}`, `${fS(e.totalCostUsd)} total`, `${e.totalHours.toFixed(2)} hr`),
    mkS('Verify claim & unwind', `Use only ${r.name} official docs for claims, never pay claim fees, exit on ${ch}, revoke approvals.`, `${fS(e.g.x)} exit`, `${ep.xm} min`),
  ];
}

function valRows(snap,rows){
  const ok=new Set(snap.protocols.map(p=>p.slug)),seen=new Set();
  if(rows.length<100||rows.length>4e3)return'Row count';
  for(let i=0;i<rows.length;i++){
    const r=rows[i],iv=r.implied_value_usd;
    if(!ok.has(r.slug)||seen.has(r.slug)||!/^\S{1,128}$/.test(r.slug)||!r.name.trim())return'Bad row:'+r.slug;
    if(r.rank!==i+1||!Number.isSafeInteger(iv)||iv<1||iv>1e14||(i>0&&rows[i-1].implied_value_usd<iv))return'Bad val:'+r.slug;
    if(!Array.isArray(r.farm_steps)||r.farm_steps.length!==6||r.farm_steps.some(s=>String(s).trim().length<20||String(s).trim().length>600))return'Bad steps:'+r.slug;
    seen.add(r.slug);
  }
  return snap.watchlist.some(s=>!seen.has(s))?'Missing WL':rows[0].implied_value_usd===rows[rows.length-1].implied_value_usd?'Constant val':null;
}
function scoreScenario(snap,params,fit){
  const cfg={...DEF,...params},u=fit.universe;
  const sc=u.rankedPool.map(p=>{const v=computeConditionalValue(p,fit.sizeCurve,cfg.carryExp),o=computeLaunchHazard12m(p,fit.oddsModel,snap.as_of);return{...p,token_status:'No token on record',age_days:o.ageDays,live_sibling:fit.siblings[p.slug],isLegacyHoldout:o.isLegacyHoldout,conditional_value_usd:round(v.condValue),implied_value_usd:max(1,round(v.condValue*o.launchOdds12m)),launch_odds_12m:o.launchOdds12m,peer_token_rate:o.peerTokenRate,catTokenRate:o.catTokenRate};}).sort((a,b)=>(b.implied_value_usd-a.implied_value_usd)||byS(a,b));
  const bd=bootBands(u.valuePeers,sc,cfg.carryExp,dSeed(snap));
  const uiRows=sc.map((r,i)=>{const en={...r,...bd[i],rank:i+1},econ=computeFarmEconomics(en,cfg),steps=buildConcreteFarmPlan(en,econ,cfg);return{...en,farm_verdict:econ.verdict,farm_net_usd:econ.netEvUsd,farm_net_per_hr:econ.netPerHr,farm_steps:steps.map(s=>s.fullText),econ,steps};});
  const boardRows=uiRows.map(({econ,steps,...rest})=>rest),err=valRows(snap,boardRows);if(err)throw new Error(err);
  const cnt=t=>u.rankedPool.filter(r=>r.tier===t).length;
  return{boardRows,uiRows,livePeers:u.live,excludedRows:u.excluded,ledger:{ranked:u.rankedPool.length,live:u.live.length,excluded:u.excluded.length,total:u.rankedPool.length+u.live.length+u.excluded.length,watchlist:cnt('watchlist'),early:cnt('early'),off_wl:cnt('off_wl')},sizeCurve:fit.sizeCurve,oddsModel:fit.oddsModel,audit:fit.audit,params:cfg,fit};
}
const buildFullRadar=(snap,params)=>{const u=partitionUniverse(snap);return scoreScenario(snap,params,{universe:u,sizeCurve:fitHuberSizeCurve(u.valuePeers),oddsModel:fitTokenOddsModel(u.oddsCohort,snap.as_of),audit:runOutOfSampleAudit(snap),siblings:findSibs(snap,u.live)});};
const computeCapitalTiers=(r,p=DEF)=>[500,2500,1e4,25e3].map(cap=>{const e=computeFarmEconomics(r,{...p,capital:cap});return{cap,net:e.netEvUsd,hr:e.netPerHr,verdict:e.verdict};});

const api={defaults:DEF,recordsNoToken:noTok,fitHuberSizeCurve,computeConditionalValue,fitTokenOddsModel,computeLaunchHazard12m,findNearestPeers,computeFarmEconomics,computeCapitalTiers,buildConcreteFarmPlan,buildFullRadar,scoreScenario};
if(typeof window!=='undefined')window.VantageModel=api;
if(typeof globalThis!=='undefined')globalThis.VantageModel=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})();
