// Vantage Token Radar v7 — Issuer-Aggregated Value, LOO-EB 12m Hazard & Farm Engine
(function () {
'use strict';
const {abs,ceil,exp,floor,log,max,min,pow,round,sqrt}=Math;
const DEF={capital:2500,airdropPct:10,oppAprPct:4.5,carryExp:.45};
const S=t=>new Set(t.split('|'));
const EX_C=S('Bridge|Canonical Bridge|Liquid Staking|Liquid Restaking|Restaked BTC|CEX');
const VER=/\s(v\d+(\.\d+)?|\d+\.\d+)$/i,WRAP=/\b(wrapped|staked|staking)\b/i;
const EXCH=/^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
const GEN=S('meta|open|true|gold|hash|zero|blue|coin|swap|base|core|safe|bank|cash|omni|real|star|moon|fast|high');
const L1=S('Ethereum|Bitcoin|Bittensor');
const L2=S('Base|Arbitrum|Optimism|Ink|zkSync Era|Starknet|Mantle|Linea|Scroll|Blast|Mode|World Chain|Manta|Morph|Unichain|Katana|Plume Mainnet|Mezo|BSquared|BOB|Swellchain|Citrea|Abstract');

const clamp=(x,lo,hi)=>min(hi,max(lo,x)), lex=(a,b)=>a<b?-1:a>b?1:0, bySlug=(a,b)=>lex(a.slug,b.slug);
const sum=a=>a.reduce((s,v)=>s+v,0), avg=a=>sum(a)/a.length, sort=a=>a.slice().sort((x,y)=>x-y);
function quantile(vals,p){
  const a=sort(vals), x=(a.length-1)*p;
  return a[floor(x)]+(x%1)*(a[ceil(x)]-a[floor(x)]);
}
const noTok=p=>p.mcap_usd===null&&p.gecko_id===null&&p.symbol===null;
const days=(p,dt)=>p.listed_at?max(0,(Date.parse(dt)-Date.parse(p.listed_at))/864e5):null;
const years=(p,dt)=>(days(p,dt)??1825)/365;

function exclude(p,ledger=true){
  const {category:c,name:n}=p;
  if(c==='CEX') return 'CEX';
  if(EX_C.has(c)||(!ledger&&/Bridge|Wrapper/.test(c))) return /Bridge|Wrapper/.test(c)?'Bridge / Wrapper':'Staked / Restaked';
  if(ledger&&VER.test(n)) return 'Versioned release';
  if(EXCH.test(n)) return 'Exchange product';
  if(WRAP.test(n)) return /wrapped/i.test(n)?'Bridge / Wrapper':'Staked / Restaked';
}

// Sum multi-version live TVL by canonical issuer; quarantine ticker conflicts.
function aggregateIssuers(rows){
  const tickers=new Map(), groups=new Map(), out=[];
  const sym=p=>p.symbol?.toUpperCase();
  for(const p of rows){
    if(!p.gecko_id||!p.symbol) continue;
    const k=sym(p), prev=tickers.get(k);
    tickers.set(k,prev===undefined||prev?.gecko_id===p.gecko_id?p:null);
  }
  for(const p of rows){
    const tag=tickers.get(sym(p));
    if(tag===null) continue;
    if(tag&&!p.gecko_id){
      const a=p.slug.split('-')[0], b=tag.slug.split('-')[0];
      if(!a.startsWith(b)&&!b.startsWith(a)) continue;
    }
    const id=p.gecko_id||tag?.gecko_id, k=id?'id:'+id:'ticker:'+(sym(p)||p.slug);
    (groups.get(k)||groups.set(k,[]).get(k)).push(p);
  }
  for(const parts of groups.values()){
    parts.sort((a,b)=>b.tvl_usd-a.tvl_usd);
    const kn=parts.filter(p=>p.change_7d!==null), tvl=l=>sum(l.map(p=>p.tvl_usd));
    out.push({...parts[0],gecko_id:parts.find(p=>p.gecko_id)?.gecko_id||null,
      tvl_usd:tvl(parts),mcap_usd:max(...parts.map(p=>p.mcap_usd))||null,
      listed_at:parts.map(p=>p.listed_at).filter(Boolean).sort()[0]||null,
      chains:[...new Set(parts.flatMap(p=>p.chains))],
      change_7d:kn.length?sum(kn.map(p=>p.tvl_usd*p.change_7d))/tvl(kn):null});
  }
  return out.sort(bySlug);
}

function partitionUniverse(snap){
  const live=[], excluded=[], rankedPool=[], siblings={}, roots=new Map();
  for(const p of snap.protocols.slice().sort(bySlug)){
    const why=exclude(p), rt=p.slug.split('-')[0];
    if(!noTok(p)){
      live.push(p);
      if(rt.length>=4&&!GEN.has(rt)&&p.symbol&&!roots.has(rt)) roots.set(rt,{slug:p.slug,symbol:p.symbol});
    } else if(why) excluded.push({...p,exclude_reason:why});
    else rankedPool.push({...p,tier:snap.watchlist.includes(p.slug)?'watchlist':p.tvl_usd<snap.floor_usd?'early':'off_wl'});
  }
  for(const p of snap.protocols) if(noTok(p)) siblings[p.slug]=roots.get(p.slug.split('-')[0])||null;
  const issuers=aggregateIssuers(live.filter(p=>!exclude(p,false)));
  return {live,excluded,rankedPool,siblings,
    oddsCohort:issuers.concat(rankedPool).sort(bySlug),
    valuePeers:issuers.filter(p=>p.mcap_usd>0)};
}

// Weighted normal equations (unpenalized intercept).
const dot=(a,b)=>sum(a.map((v,j)=>v*b[j]));
function solveLinear(X,target,weight,ridge){
  const A=X[0].map((_,j)=>X[0].map((_,k)=>j&&j===k?ridge:0)), rhs=A.map(()=>0);
  X.forEach((row,i)=>row.forEach((v,j)=>{
    rhs[j]+=v*target[i];
    row.forEach((x,k)=>{A[j][k]+=v*x*weight[i];});
  }));
  for(let j=0;j<A.length;j++){
    for(let i=0;i<A.length;i++) if(i!==j){
      const r=A[i][j]/A[j][j];
      for(let k=j;k<A.length;k++) A[i][k]-=r*A[j][k];
      rhs[i]-=r*rhs[j];
    }
  }
  return rhs.map((v,j)=>v/A[j][j]);
}

const logSize=p=>log(max(1,p.tvl_usd)), isMature=(p,dt)=>+(years(p,dt)>=2);
// Geometric-mean damping sqrt(T*pivot) above median for <2y issuers keeps TVL monotone.
const effectiveTvl=(tvl,old,piv)=>old||!piv||tvl<=piv?tvl:sqrt(tvl*piv);
const logResid=(p,c)=>log(p.mcap_usd/computeConditionalValue(p,c,0).condValue);

// Huber IRLS on clean aggregated issuers: ln(mcap) = a + b*ln(X) + c*M.
function fitHuberSizeCurve(peers,asOf='2026-11-14'){
  const tvls=peers.map(p=>p.tvl_usd), pivot=quantile(tvls,.5);
  const X=peers.map(p=>{const old=isMature(p,asOf); return [1,log(effectiveTvl(p.tvl_usd,old,pivot)),old];});
  const y=peers.map(p=>log(p.mcap_usd)), meanY=avg(y);
  let w=y.map(()=>1), coef, mad, errs;
  for(let it=0;it<28;it++){
    coef=solveLinear(X,y.map((v,i)=>v*w[i]),w,1e-8);
    errs=y.map((v,i)=>v-dot(X[i],coef));
    mad=1.4826*quantile(errs.map(abs),.5);
    const next=errs.map(v=>min(1,max(1e-8,1.35*mad)/abs(v)));
    if(max(...next.map((v,i)=>abs(v-w[i])))<1e-7) break;
    w=next;
  }
  const [intercept,slope,ageCoef]=coef, pivM=(pivot/1e6).toFixed(1);
  return {intercept,slope,ageCoef,pivot,asOf,mad,n:y.length,
    formulaText:`exp(${intercept.toFixed(3)} + ${slope.toFixed(3)}·ln X ${ageCoef<0?'−':'+'} ${abs(ageCoef).toFixed(3)}·M), X=M||T≤$${pivM}M ? T : √(T·$${pivM}M)`,
    r2:1-dot(errs,errs)/(sum(y.map(v=>(v-meanY)**2))||1),
    peersSummary:{p10:quantile(errs,.1),p90:quantile(errs,.9),minTvl:min(...tvls),maxTvl:max(...tvls)}};
}

function computeConditionalValue(p,curve,carryExp=DEF.carryExp){
  const carryFactor=pow(1+clamp(p.change_7d??0,-40,80)/100,clamp(carryExp,0,1));
  const tvlCarried=max(1,p.tvl_usd*carryFactor);
  const old=isMature(p,curve.asOf), eff=effectiveTvl(tvlCarried,old,curve.pivot);
  return {tvlCarried,carryFactor,effectiveTvl:eff,condValue:exp(curve.intercept+curve.slope*log(eff)+(curve.ageCoef||0)*old)};
}

const sigmoid=z=>1/(1+exp(-z)), logit=p=>log(p/(1-p));
const getChains=p=>p.chains?.length?p.chains:['Other'], getCat=p=>p.category||'Other';
const smoothEb=(hits,n,prior)=>(hits+32*prior)/(n+32);

// LOO Empirical-Bayes encoding inside training prevents target leakage.
function oddsFeatures(p,t,m,label){
  const {baseRate,n,categoryRates,chainRates}=m;
  const rate=g=>!g?baseRate:label===undefined?g.rate:smoothEb(g.tok-label,g.n-1,(baseRate*n-label)/(n-1));
  return [logSize(p),1-exp(-pow(t/3,2.5)),logit(rate(categoryRates[getCat(p)])),
    logit(avg(getChains(p).map(c=>rate(chainRates[c])))),
    +(p.chains?.[0]==='Ethereum'),Math.sign(p.change_7d||0),+(p.listed_at===null)];
}
const stdRow=(r,m)=>[1,...r.map((v,j)=>(v-m.means[j])/m.stds[j])];
const oddsProb=(p,t,m)=>sigmoid(dot(stdRow(oddsFeatures(p,t,m),m),m.weights));

function fitTokenOddsModel(rows,asOf,customLabels){
  const y=customLabels||rows.map(p=>+!noTok(p)), baseRate=clamp(avg(y),1e-6,1-1e-6);
  const categoryRates=Object.create(null), chainRates=Object.create(null);
  const ageBuckets='< 6 mo|6–12 mo|1–1.5 yr|1.5–2 yr|2–3 yr|3+ yr|Unlisted'.split('|').map(label=>({label,n:0,tok:0,rate:null}));
  rows.forEach((p,i)=>{
    const tally=(tbl,k)=>{const g=tbl[k]??={n:0,tok:0}; g.tok+=y[i]; g.rate=smoothEb(g.tok,++g.n,baseRate);};
    tally(categoryRates,getCat(p));
    getChains(p).forEach(c=>tally(chainRates,c));
    const b=ageBuckets[p.listed_at?[.5,1,1.5,2,3,Infinity].findIndex(t=>years(p,asOf)<t):6];
    b.tok+=y[i]; b.rate=b.tok/++b.n;
  });
  const m={baseRate,categoryRates,chainRates,ageBuckets,n:y.length};
  const raw=rows.map((p,i)=>oddsFeatures(p,years(p,asOf),m,y[i]));
  m.means=raw[0].map((_,j)=>avg(raw.map(r=>r[j])));
  m.stds=m.means.map((mu,j)=>sqrt(avg(raw.map(r=>(r[j]-mu)**2)))||1);
  const X=raw.map(r=>stdRow(r,m));
  let weights=X[0].map((_,j)=>j?0:logit(baseRate));
  for(let it=0;it<24;it++){
    const z=X.map(r=>dot(r,weights)), pr=z.map(sigmoid), w=pr.map(v=>max(1e-6,v*(1-v)));
    const next=solveLinear(X,y.map((v,i)=>v-pr[i]+w[i]*z[i]),w,3);
    const chg=max(...next.map((v,j)=>abs(v-weights[j])));
    weights=next; if(chg<1e-8) break;
  }
  return {...m,weights};
}

function computeLaunchHazard12m(p,m,asOf){
  const ageDays=days(p,asOf), t=years(p,asOf), now=oddsProb(p,t,m), next=oddsProb(p,t+1,m);
  return {ageDays,peerTokenRate:now,isLegacyHoldout:ageDays===null||ageDays>=1278,
    launchOdds12m:clamp((next-now)/max(1e-12,1-now),.04,.85)};
}

const mkRng=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
function shuffle(a,rng){
  const o=a.slice();
  for(let i=o.length-1;i>0;i--){const j=floor(rng()*(i+1)); [o[i],o[j]]=[o[j],o[i]];}
  return o;
}
const valStats=e=>({n:e.length,medErr:exp(quantile(e.map(abs),.5)),rmsle:sqrt(avg(e.map(v=>v*v)))});
function oddsStats(rows){
  const pos=rows.filter(r=>r.y), neg=rows.filter(r=>!r.y);
  const auc=avg(pos.map(a=>avg(neg.map(b=>a.p===b.p?.5:+(a.p>b.p)))));
  const brier=k=>avg(rows.map(r=>(r[k]-r.y)**2));
  return {n:rows.length,auc,brier:brier('p'),baseBrier:brier('base')};
}

// Zero-leakage audit: 5-fold CV, walk-forward, >=$50M split & 80 placebos.
function runOutOfSampleAudit({valuePeers,oddsCohort},snap){
  const dt=snap.as_of, rng=mkRng(1707), folds=[0,1,2,3,4];
  function evalValueFold(tr,te){
    const c=fitHuberSizeCurve(tr,dt), cols=[[],[],[],[],[]], res=tr.map(p=>logResid(p,c));
    const extras=[p=>p.change_7d||0,p=>years(p,dt),p=>log(getChains(p).length)].map(fn=>{
      const mu=avg(tr.map(fn)), x=tr.map(p=>fn(p)-mu), sl=dot(x,res)/(dot(x,x)||1);
      return p=>sl*(fn(p)-mu);
    });
    for(const p of te){
      const err=-logResid(p,c);
      const st=.25*p.tvl_usd*(1+clamp(p.change_7d||0,-60,120)/200)*(.6+.4*min(days(p,dt)??365,1095)/1095);
      cols[0].push(err); cols[1].push(log(st/p.mcap_usd));
      extras.forEach((fn,j)=>cols[j+2].push(err+fn(p)));
    }
    return cols;
  }
  function valCV(rows){
    const parts=folds.map(k=>evalValueFold(rows.filter((_,i)=>i%5!==k),rows.filter((_,i)=>i%5===k)));
    return parts[0].map((_,j)=>valStats(parts.flatMap(pt=>pt[j])));
  }
  function evalOdds(labels,bySize=false){
    const cnt=[0,0];
    const data=oddsCohort.map((p,i)=>({p,y:labels[i],fold:bySize?+(p.tvl_usd>=snap.floor_usd):cnt[labels[i]]++%5}));
    return oddsStats((bySize?[1]:folds).flatMap(k=>{
      const tr=data.filter(r=>r.fold!==k), m=fitTokenOddsModel(tr.map(r=>r.p),dt,tr.map(r=>r.y));
      return data.filter(r=>r.fold===k).map(({p,y})=>({y,p:oddsProb(p,years(p,dt),m),base:m.baseRate}));
    }));
  }
  const cv=valCV(valuePeers), labels=oddsCohort.map(p=>+!noTok(p)), odds=evalOdds(labels);
  const dated=valuePeers.filter(p=>p.listed_at).sort((a,b)=>lex(a.listed_at,b.listed_at)||bySlug(a,b));
  const walkTrain=floor(dated.length*.65);
  const walk=evalValueFold(dated.slice(0,walkTrain),dated.slice(walkTrain)).slice(0,2).map(valStats);
  const shuffles=80, caps=valuePeers.map(p=>p.mcap_usd), vNull=[], aNull=[];
  for(let i=0;i<shuffles;i++){
    const sc=shuffle(caps,rng);
    vNull.push(valCV(valuePeers.map((p,j)=>({...p,mcap_usd:sc[j]})))[0]);
    aNull.push(evalOdds(shuffle(labels,rng)).auc);
  }
  return {cv,walk,walkTrain,odds,split:evalOdds(labels,true),shuffles,
    valuePlacebo:{medErr:quantile(vNull.map(r=>r.medErr),.5),rmsle:avg(vNull.map(r=>r.rmsle)),
      pValue:(1+vNull.filter(r=>r.rmsle<=cv[0].rmsle).length)/(1+shuffles)},
    oddsPlacebo:{auc:avg(aNull),pValue:(1+aNull.filter(v=>v>=odds.auc).length)/(1+shuffles)}};
}

function bootBands(peers,rows,carry,curve){
  const rng=mkRng(7919), draws=60, errs=peers.map(p=>logResid(p,curve));
  const noise=shuffle(Array.from({length:draws},(_,i)=>exp(quantile(errs,(i+.5)/draws))),rng);
  const ranks=rows.map(()=>[]), vals=rows.map(()=>[]), ord=rows.map((_,i)=>i);
  for(const fac of noise){
    const samp=peers.map(()=>peers[floor(rng()*peers.length)]), fit=fitHuberSizeCurve(samp,curve.asOf);
    const sc=rows.map(p=>computeConditionalValue(p,fit,carry).condValue*p.launch_odds_12m);
    ord.sort((i,j)=>sc[j]-sc[i]||bySlug(rows[i],rows[j]));
    ord.forEach((i,pos)=>{ranks[i].push(pos+1); vals[i].push(sc[i]*fac);});
  }
  return rows.map((_,i)=>{
    const v=p=>max(1,round(quantile(vals[i],p)));
    return {value_p10_usd:v(.1),value_p25_usd:v(.25),value_p75_usd:v(.75),value_p90_usd:v(.9),
      rank_p10:floor(quantile(ranks[i],.1)),rank_p90:ceil(quantile(ranks[i],.9))};
  });
}

function findNearestPeers(row,peers,limit=3){
  const same=peers.filter(p=>p.category===row.category);
  return (same.length>=2?same:peers).map(p=>({
    slug:p.slug,name:p.name,symbol:p.symbol||'—',tvl_usd:p.tvl_usd,mcap_usd:p.mcap_usd,
    dist:abs(logSize(p)-logSize(row))+(p.category===row.category?0:1.5)
  })).sort((a,b)=>a.dist-b.dist||bySlug(a,b)).slice(0,limit);
}

const gTier=c=>!c||L1.has(c)?2:L2.has(c)?1:0;
const GAS=[{tier:'Fast L1',s:.35,w:.15,x:.25},{tier:'L2',s:1.2,w:.4,x:.8},{tier:'L1',s:14,w:6,x:10}];
const EXECS=[
  {c:S('Dexs|Liquidity Manager|Leveraged Farming'),f:.004,sm:20,wm:10,xm:15,act:'provide LP in a main pool',wk:'rebalance pool range if drifted'},
  {c:S('Derivatives|Basis Trading|Prediction Market|Options'),f:.003,sm:20,wm:10,xm:15,act:'fund a hedged collateral account',wk:'review funding, margin and volume rules'},
  {c:S('Lending|CDP|CDP Manager|Restaking|Staking Pool|Collateral Markets'),f:.0012,sm:15,wm:7,xm:12,act:'supply eligible collateral',wk:'check utilization and health factor'}
];
const FALL={f:.001,sm:15,wm:6,xm:12,act:'deposit into an eligible vault',wk:'verify receipt and points rules'};
const ACTS={CDP:'deposit collateral in a mint vault','CDP Manager':'fund a managed vault',Restaking:'delegate into a restaking vault','Staking Pool':'stake native assets','Risk Curators':'deposit into a curated vault','Onchain Capital Allocator':'subscribe to an allocation vault',Yield:'deposit into a yield vault','Yield Aggregator':'allocate to a strategy vault',RWA:'hold the eligible yield asset','Stablecoin Wrapper':'mint or wrap the stable asset',Insurance:'buy an eligible cover policy','Prediction Market':'open a capped-risk position'};
const exFor=cat=>EXECS.find(e=>e.c.has(cat))||FALL;

// Dual-horizon farm economics: 12m lock-in vs hold-window.
function computeFarmEconomics(row,params=DEF){
  const ch=(row.chains||[]).slice().sort((a,b)=>gTier(a)-gTier(b)||lex(a,b))[0]||'Unreported';
  const g=GAS[ch==='Unreported'?2:gTier(ch)], exec=exFor(row.category), age=row.age_days;
  const holdDays=age!==null&&age<180?90:age!==null&&age<540?60:45, weeks=ceil(holdDays/7);
  const gasTotalUsd=g.s+g.w*weeks+g.x, cap=params.capital, pool=params.airdropPct/100;
  const tvl=max(1,row.tvl_usd), grossYield=pool*(row.implied_value_usd/tvl), opp=(params.oppAprPct/100)*(holdDays/365);
  const grossEvUsd=grossYield*cap, oppCostUsd=opp*cap, frictionUsd=exec.f*cap;
  const totalCostUsd=gasTotalUsd+oppCostUsd+frictionUsd, netEvUsd=grossEvUsd-totalCostUsd;
  const totalHours=(exec.sm+exec.wm*weeks+exec.xm)/60, netPerHr=netEvUsd/totalHours;
  const breakevenCapital=grossYield>opp+exec.f?round(gasTotalUsd/(grossYield-opp-exec.f)):null;
  const odds=row.launch_odds_12m||.04, windowOdds=1-pow(1-odds,holdDays/365);
  const windowNetUsd=grossEvUsd*(windowOdds/odds)-totalCostUsd;
  const fullPay=pool*(row.conditional_value_usd/tvl)*cap, breakevenOdds=fullPay>0?totalCostUsd/fullPay:null;
  const verdict=row.live_sibling?(netEvUsd>0?'MARGINAL':'SKIP'):(netEvUsd>=5&&netPerHr>=8?'FARM':netEvUsd>-4?'MARGINAL':'SKIP');
  const gasSaved=(row.chains||[]).includes('Ethereum')&&ch!=='Ethereum'?max(0,24+6*weeks-gasTotalUsd):0;
  return {recommendedChain:ch,tier:g.tier,g,exec,holdDays,weeks,gasTotalUsd,grossEvUsd,oppCostUsd,frictionUsd,
    totalCostUsd,netEvUsd,totalHours,netPerHr,breakevenCapital,windowOdds,windowNetUsd,breakevenOdds,verdict,gasSaved};
}

const money=v=>(v<0?'−$':'$')+abs(v).toFixed(2);
const mkStep=(title,text,cost,time)=>({title,text,cost,time,fullText:`${title} — ${text} | Cost: ${cost} · Time: ${time}`});
function buildConcreteFarmPlan(r,e,p=DEF){
  const ch=e.recommendedChain, ep=e.exec, act=ACTS[r.category]||ep.act;
  const flow=r.change_7d===null?'7d TVL n/a':`7d TVL ${r.change_7d>0?'+':''}${r.change_7d.toFixed(1)}%`;
  const notes=[r.tier==='off_wl'?'Parent link inferred.':'',r.live_sibling?`Live sibling ${r.live_sibling.symbol} detected.`:'',r.isLegacyHoldout?'Legacy holdout.':''].filter(Boolean).join(' ');
  const save=e.gasSaved>0?` Saves ${money(e.gasSaved)} vs ETH L1.`:'';
  const beCap=e.breakevenCapital===null?'No positive break-even':`Break-even $${e.breakevenCapital}`;
  const beOdds=e.breakevenOdds!==null&&e.breakevenOdds<=1?` / ${(100*e.breakevenOdds).toFixed(1)}% odds.`:'.';
  return [
    mkStep('Isolate wallet & chain',`Fund a clean wallet on ${ch} for ${r.name} and verify official contracts.${save}`,'$0.00 fee','5 min'),
    mkStep('Open core position',`On ${ch}, ${act} on ${r.name} with $${p.capital} after checking caps and exit depth.`,`${money(e.g.s+e.frictionUsd)} (${money(e.g.s)} gas + ${money(e.frictionUsd)} fric)`,`${ep.sm} min`),
    mkStep('Weekly cadence',`For ${e.weeks} weeks on ${ch}, ${ep.wk} on ${r.name} under protocol rules.`,`${money(e.g.w*e.weeks)} (${e.weeks}×${money(e.g.w)})`,`${ep.wm}m/wk`),
    mkStep('Hold & eligibility',`Hold ${r.name} ${e.holdDays}d (${flow}); carry ${p.oppAprPct}% APR. Verify post-exit points eligibility.`,`${money(e.oppCostUsd)} carry`,`${e.holdDays} days`),
    mkStep('Dual-horizon verdict',`${e.verdict}: 12m Net ${money(e.netEvUsd)} (${money(e.netPerHr)}/h) vs ${e.holdDays}d-only ${money(e.windowNetUsd)} (${(100*e.windowOdds).toFixed(1)}% odds). ${beCap}${beOdds}${notes?' '+notes:''}`,`${money(e.totalCostUsd)} total`,`${e.totalHours.toFixed(2)} hr`),
    mkStep('Claim & unwind',`Use ${r.name} official docs only, never pay claim fees, exit on ${ch}, revoke approvals.`,`${money(e.g.x)} exit`,`${ep.xm} min`)
  ];
}

function valRows(snap,rows){
  const ok=new Set(snap.protocols.map(p=>p.slug)), seen=new Set();
  if(rows.length<100||rows.length>4000) return 'Row count';
  for(const [i,r] of rows.entries()){
    const {slug:s,name,implied_value_usd:v,farm_steps:st}=r;
    if(!ok.has(s)||seen.has(s)||!/^\S{1,128}$/.test(s)||!name.trim()||r.rank!==i+1||!Number.isSafeInteger(v)||v<1||v>1e14||(i&&rows[i-1].implied_value_usd<v)||st.length!==6||st.some(x=>x.trim().length<20||x.trim().length>600)) return 'Bad:'+s;
    seen.add(s);
  }
  if(snap.watchlist.some(s=>!seen.has(s))||rows[0].implied_value_usd===rows.at(-1).implied_value_usd) return 'Gate fail';
}

function scoreScenario(snap,params,fit){
  const cfg={...DEF,...params}, {universe,sizeCurve,oddsModel,audit,siblings}=fit;
  const {rankedPool,live,excluded,valuePeers}=universe;
  const rows=rankedPool.map(p=>{
    const val=computeConditionalValue(p,sizeCurve,cfg.carryExp), odds=computeLaunchHazard12m(p,oddsModel,snap.as_of);
    return {...p,token_status:'No token on record',age_days:odds.ageDays,live_sibling:siblings[p.slug],
      isLegacyHoldout:odds.isLegacyHoldout,conditional_value_usd:round(val.condValue),
      implied_value_usd:max(1,round(val.condValue*odds.launchOdds12m)),
      launch_odds_12m:odds.launchOdds12m,peer_token_rate:odds.peerTokenRate};
  }).sort((a,b)=>b.implied_value_usd-a.implied_value_usd||bySlug(a,b));
  const bands=bootBands(valuePeers,rows,cfg.carryExp,sizeCurve);
  const uiRows=rows.map((row,i)=>{
    const rated={...row,...bands[i],rank:i+1}, econ=computeFarmEconomics(rated,cfg), steps=buildConcreteFarmPlan(rated,econ,cfg);
    return {...rated,farm_verdict:econ.verdict,farm_net_usd:econ.netEvUsd,farm_net_per_hr:econ.netPerHr,
      farm_steps:steps.map(s=>s.fullText),econ,steps};
  });
  const boardRows=uiRows.map(({econ,steps,...rest})=>rest), err=valRows(snap,boardRows);
  if(err) throw new Error(err);
  const cnt=t=>rankedPool.filter(p=>p.tier===t).length;
  const ledger={ranked:rows.length,live:live.length,excluded:excluded.length,total:snap.protocols.length,
    watchlist:cnt('watchlist'),early:cnt('early'),off_wl:cnt('off_wl')};
  return {boardRows,uiRows,livePeers:live,excludedRows:excluded,ledger,sizeCurve,oddsModel,audit,params:cfg,fit};
}

function buildFullRadar(snap,params){
  const u=partitionUniverse(snap);
  return scoreScenario(snap,params,{universe:u,siblings:u.siblings,audit:runOutOfSampleAudit(u,snap),
    sizeCurve:fitHuberSizeCurve(u.valuePeers,snap.as_of),
    oddsModel:fitTokenOddsModel(u.oddsCohort,snap.as_of)});
}
const computeCapitalTiers=(row,params=DEF)=>[500,2500,10000,25000].map(cap=>{
  const e=computeFarmEconomics(row,{...params,capital:cap});
  return {cap,net:e.netEvUsd,hr:e.netPerHr,verdict:e.verdict};
});

const api={defaults:DEF,fitHuberSizeCurve,computeConditionalValue,fitTokenOddsModel,
  computeLaunchHazard12m,findNearestPeers,computeFarmEconomics,computeCapitalTiers,
  buildConcreteFarmPlan,buildFullRadar,scoreScenario};
if(typeof window!=='undefined') window.VantageModel=api;
if(typeof module!=='undefined'&&module.exports) module.exports=api;
})();
