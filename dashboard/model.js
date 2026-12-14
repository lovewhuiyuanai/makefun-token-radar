// Vantage Token Radar v9 — Nested-CV Value, LOO-EB 12m Hazard & 8-Step Farm Engine
(function(){
'use strict';

const {abs,ceil,exp,floor,log,max,min,pow,round,sqrt}=Math;
const DEFAULTS={capital:2500,airdropPct:10,oppAprPct:4.5,carryExp:.45};
const toSet=s=>new Set(s.split('|'));
const EXCL_CATS=toSet('Bridge|Canonical Bridge|Liquid Staking|Liquid Restaking|Restaked BTC');
const VER_RE=/\s(v\d+(\.\d+)?|\d+\.\d+)$/i, WRAP_RE=/\b(wrapped|staked|staking)\b/i;
const GEN_ROOTS=toSet('meta|open|true|gold|hash|zero|blue|coin|swap|base|core|safe|bank|cash|omni|real|star|moon|fast|high');
const L1_CHAINS=toSet('Ethereum|Bitcoin|Bittensor');
const L2_CHAINS=toSet('Base|Arbitrum|Optimism|Ink|zkSync Era|Starknet|Mantle|Linea|Scroll|Blast|Mode|World Chain|Manta|Morph|Unichain|Katana|Plume Mainnet|Mezo|BSquared|BOB|Swellchain|Citrea|Abstract');

const clamp=(v,lo,hi)=>min(hi,max(lo,v));
const lex=(a,b)=>a<b?-1:a>b?1:0;
const bySlug=(a,b)=>lex(a.slug,b.slug);
const sum=a=>a.reduce((acc,v)=>acc+v,0);
const mean=a=>sum(a)/a.length;
const sortAsc=a=>a.slice().sort((x,y)=>x-y);

function quantile(vals,p){
  if(!vals.length) return 0;
  const s=sortAsc(vals), idx=(s.length-1)*p;
  return s[floor(idx)]+(idx%1)*(s[ceil(idx)]-s[floor(idx)]);
}

const noToken=p=>p.mcap_usd===null&&p.gecko_id===null&&p.symbol===null;
const ageDays=(p,dt)=>p.listed_at?max(0,(Date.parse(dt)-Date.parse(p.listed_at))/864e5):null;
const ageYrs=(p,dt)=>(ageDays(p,dt)??1825)/365;

function excludeReason(p,withVer=true){
  const {category:c,name:n}=p, br=/Bridge|Wrapper/.test(c);
  if(c==='CEX') return 'CEX';
  if(EXCL_CATS.has(c)||(!withVer&&br)) return br?'Bridge / Wrapper':'Staked / Restaked';
  if(withVer&&VER_RE.test(n)) return 'Versioned release';
  if(WRAP_RE.test(n)) return /wrapped/i.test(n)?'Bridge / Wrapper':'Staked / Restaked';
  return null;
}

// Merge multi-version live protocols by canonical issuer; quarantine ticker collisions.
function aggregateIssuers(rows){
  const bySym=new Map(), groups=new Map(), out=[], sym=p=>p.symbol?.toUpperCase();
  for(const p of rows) if(p.gecko_id&&p.symbol){ const k=sym(p), pr=bySym.get(k); bySym.set(k,pr===undefined||pr?.gecko_id===p.gecko_id?p:null); }
  for(const p of rows){
    const tag=bySym.get(sym(p)); if(tag===null) continue;
    if(tag&&!p.gecko_id){ const a=p.slug.split('-')[0], b=tag.slug.split('-')[0]; if(!a.startsWith(b)&&!b.startsWith(a)) continue; }
    const id=p.gecko_id||tag?.gecko_id, key=id?'id:'+id:'t:'+(sym(p)||p.slug);
    (groups.get(key)||groups.set(key,[]).get(key)).push(p);
  }
  for(const ps of groups.values()){
    ps.sort((a,b)=>b.tvl_usd-a.tvl_usd);
    const kn=ps.filter(p=>p.change_7d!==null), tvl=l=>sum(l.map(p=>p.tvl_usd));
    out.push({...ps[0],gecko_id:ps.find(p=>p.gecko_id)?.gecko_id||null,tvl_usd:tvl(ps),mcap_usd:max(...ps.map(p=>p.mcap_usd))||null,
      listed_at:ps.map(p=>p.listed_at).filter(Boolean).sort()[0]||null,chains:[...new Set(ps.flatMap(p=>p.chains))],
      change_7d:kn.length?sum(kn.map(p=>p.tvl_usd*p.change_7d))/tvl(kn):null});
  }
  return out.sort(bySlug);
}

function partitionUniverse(snap){
  const live=[], excluded=[], rankedPool=[], siblings={}, roots=new Map();
  for(const p of snap.protocols.slice().sort(bySlug)){
    const why=excludeReason(p), rt=p.slug.split('-')[0];
    if(!noToken(p)){
      live.push(p);
      if(rt.length>=4&&!GEN_ROOTS.has(rt)&&p.symbol&&!roots.has(rt)) roots.set(rt,{slug:p.slug,symbol:p.symbol});
    } else if(why) excluded.push({...p,exclude_reason:why});
    else rankedPool.push({...p,tier:snap.watchlist.includes(p.slug)?'watchlist':p.tvl_usd<snap.floor_usd?'early':'off_wl'});
  }
  for(const p of snap.protocols) if(noToken(p)) siblings[p.slug]=roots.get(p.slug.split('-')[0])||null;
  const issuers=aggregateIssuers(live.filter(p=>!excludeReason(p,false)));
  return {live,excluded,rankedPool,siblings,oddsCohort:issuers.concat(rankedPool).sort(bySlug),valuePeers:issuers.filter(p=>p.mcap_usd>0)};
}

function dot(a,b){ let s=0; for(let j=0;j<a.length;j++) s+=a[j]*b[j]; return s; }
function solveLinear(X,yVec,w,ridge){
  const d=X[0].length, rhs=Array(d).fill(0), A=Array.from({length:d},(_,j)=>Array.from({length:d},(_,k)=>j&&j===k?ridge:0));
  for(let i=0;i<X.length;i++){ const r=X[i]; for(let j=0;j<d;j++){ rhs[j]+=r[j]*yVec[i]; for(let k=0;k<d;k++) A[j][k]+=r[j]*r[k]*w[i]; } }
  for(let j=0;j<d;j++) for(let i=0;i<d;i++) if(i!==j){ const f=A[i][j]/A[j][j]; for(let k=j;k<d;k++) A[i][k]-=f*A[j][k]; rhs[i]-=f*rhs[j]; }
  return rhs.map((v,j)=>v/A[j][j]);
}

const logTvl=p=>log(max(1,p.tvl_usd));
const isMature=(p,dt)=>+(ageYrs(p,dt)>=2);
const effTvl=(tvl,old,piv,d)=>old||tvl<=piv?tvl:piv*pow(tvl/piv,d);
const logResid=(p,c)=>log(p.mcap_usd/computeConditionalValue(p,c,0).condValue);

// Inner 3-fold selection strictly inside each training split.
function tuneInner(rows,opts,test){
  let best=opts[0], bestLoss=Infinity;
  for(const opt of opts){
    const loss=mean([0,1,2].flatMap(k=>test(rows.filter((_,i)=>i%3!==k),rows.filter((_,i)=>i%3===k),opt)));
    if(loss<bestLoss){ bestLoss=loss; best=opt; }
  }
  return best;
}

function fitHuberSizeCurve(peers,asOf='2026-11-14',fixedOpt){
  const [q,d,k]=fixedOpt||tuneInner(peers,[[.5,.5,1.35],[.75,.25,1.35],[.75,.25,1.5]],(tr,te,o)=>{ const f=fitHuberSizeCurve(tr,asOf,o); return te.map(p=>abs(logResid(p,f))); });
  const tvls=peers.map(p=>p.tvl_usd), pivot=quantile(tvls,q), y=peers.map(p=>log(p.mcap_usd)), meanY=mean(y);
  const X=peers.map(p=>{ const m=isMature(p,asOf); return [1,log(effTvl(p.tvl_usd,m,pivot,d)),m]; });
  let w=y.map(()=>1), coef, mad, errs;
  for(let it=0;it<28;it++){
    coef=solveLinear(X,y.map((v,i)=>v*w[i]),w,1e-8);
    if(coef[1]<.05){ const [a,b]=solveLinear(X.map(r=>[1,r[2]]),y.map((v,i)=>(v-.05*X[i][1])*w[i]),w,1e-8); coef=[a,.05,b]; }
    errs=y.map((v,i)=>v-dot(X[i],coef)); mad=1.4826*quantile(errs.map(abs),.5);
    const nx=errs.map(e=>min(1,max(1e-8,k*mad)/abs(e)));
    if(max(...nx.map((v,i)=>abs(v-w[i])))<1e-7) break;
    w=nx;
  }
  const [a,b,h]=coef, pivM=(pivot/1e6).toFixed(1);
  return {intercept:a,slope:b,ageCoef:h,pivot,d,q,k,asOf,mad,n:y.length,
    formulaText:`exp(${a.toFixed(3)} + ${b.toFixed(3)}·ln X ${h<0?'−':'+'} ${abs(h).toFixed(3)}·M), X=T (≥2y or ≤$${pivM}M) else $${pivM}M·(T/$${pivM}M)^${d}`,
    r2:1-dot(errs,errs)/(sum(y.map(v=>(v-meanY)**2))||1),peersSummary:{p10:quantile(errs,.1),p90:quantile(errs,.9),minTvl:min(...tvls),maxTvl:max(...tvls)}};
}

function computeConditionalValue(p,c,carryExp=DEFAULTS.carryExp){
  const carryFactor=pow(1+clamp(p.change_7d??0,-40,80)/100,clamp(carryExp,0,1));
  const tvlCarried=max(1,p.tvl_usd*carryFactor), old=isMature(p,c.asOf), eff=effTvl(tvlCarried,old,c.pivot,c.d);
  return {tvlCarried,carryFactor,effectiveTvl:eff,condValue:exp(c.intercept+c.slope*log(eff)+(c.ageCoef||0)*old)};
}

const sigmoid=z=>1/(1+exp(-z)), logit=p=>log(p/(1-p));
const chainsOf=p=>p.chains?.length?p.chains:['Other'];
const smoothEb=(h,n,pr,w)=>(h+w*pr)/(n+w);

// LOO Empirical-Bayes rates + primary-chain breadth + Weibull age saturation.
function oddsFeatures(p,t,m,lbl){
  const {baseRate:b,n,chainRates:cr,categoryRates:catR,eb}=m;
  const rate=g=>!g?b:lbl===undefined?g.rate:smoothEb(g.tok-lbl,g.n-1,(b*n-lbl)/(n-1),eb);
  const chs=chainsOf(p), g=cr[chs[0]];
  return [
    logTvl(p), 1-exp(-pow(t/m.tau,m.shape)), logit(rate(g)),
    log(1+(g?.n||0)-+(lbl!==undefined)), clamp(p.change_7d||0,m.lo,m.hi),
    logit(rate(catR[p.category])), logit(mean(chs.map(c=>rate(cr[c])))),
    +(p.chains?.[0]==='Ethereum'), Math.sign(p.change_7d||0), +(p.listed_at===null),
  ];
}

const stdRow=(r,m)=>[1,...r.map((v,j)=>(v-m.means[j])/m.stds[j])];
const oddsProb=(p,t,m)=>sigmoid(dot(stdRow(oddsFeatures(p,t,m),m),m.weights));

function fitTokenOddsModel(rows,asOf,customY,fixedOpt=null){
  const y=customY||rows.map(p=>+!noToken(p)), baseRate=clamp(mean(y),1e-6,1-1e-6);
  const [shape,tau,ridge,eb]=fixedOpt||tuneInner(rows.map((p,i)=>({p,y:y[i]})),[[3,3,3,32],[4,2.75,1,32],[4,2.5,3,32],[4,2.5,3,16]],(tr,te,o)=>{
    const m=fitTokenOddsModel(tr.map(r=>r.p),asOf,tr.map(r=>r.y),o);
    return te.map(({p,y:yy})=>(oddsProb(p,ageYrs(p,asOf),m)-yy)**2);
  });
  const ch=rows.map(p=>p.change_7d).filter(Number.isFinite), categoryRates=Object.create(null), chainRates=Object.create(null);
  const ageBuckets='< 6 mo|6–12 mo|1–1.5 yr|1.5–2 yr|2–3 yr|3+ yr|Unlisted'.split('|').map(label=>({label,n:0,tok:0,rate:null}));
  const bump=(tbl,k,hit)=>{ const g=(tbl[k]??={n:0,tok:0,rate:baseRate}); g.tok+=hit; g.rate=smoothEb(g.tok,++g.n,baseRate,eb); };
  rows.forEach((p,i)=>{
    bump(categoryRates,p.category,y[i]); chainsOf(p).forEach(c=>bump(chainRates,c,y[i]));
    const b=ageBuckets[p.listed_at?[.5,1,1.5,2,3,Infinity].findIndex(t=>ageYrs(p,asOf)<t):6];
    b.tok+=y[i]; b.rate=b.tok/++b.n;
  });
  const m={baseRate,categoryRates,chainRates,ageBuckets,n:y.length,shape,tau,ridge,eb,lo:quantile(ch,.05),hi:quantile(ch,.95)};
  const raw=rows.map((p,i)=>oddsFeatures(p,ageYrs(p,asOf),m,y[i]));
  m.means=raw[0].map((_,j)=>mean(raw.map(r=>r[j])));
  m.stds=m.means.map((mu,j)=>sqrt(mean(raw.map(r=>(r[j]-mu)**2)))||1);
  const X=raw.map(r=>stdRow(r,m));
  let weights=X[0].map((_,j)=>j?0:logit(baseRate));
  for(let it=0;it<24;it++){
    const z=X.map(r=>dot(r,weights)), pr=z.map(sigmoid), w=pr.map(v=>max(1e-6,v*(1-v)));
    const nx=solveLinear(X,y.map((v,i)=>v-pr[i]+w[i]*z[i]),w,ridge);
    if(max(...nx.map((v,j)=>abs(v-weights[j])))<1e-8){ weights=nx; break; }
    weights=nx;
  }
  return {...m,weights};
}

function computeLaunchHazard12m(p,m,asOf){
  const days=ageDays(p,asOf), t=ageYrs(p,asOf), now=oddsProb(p,t,m), next=oddsProb(p,t+1,m);
  return {ageDays:days,peerTokenRate:now,isLegacyHoldout:days===null||days>=1278,launchOdds12m:clamp((next-now)/max(1e-12,1-now),.04,.85)};
}

const mkRng=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);

function shuffle(arr,rng){
  const out=arr.slice();
  for(let i=out.length-1;i>0;i--){ const j=floor(rng()*(i+1)); [out[i],out[j]]=[out[j],out[i]]; }
  return out;
}

const valStats=e=>({n:e.length,medErr:exp(quantile(e.map(abs),.5)),rmsle:sqrt(mean(e.map(v=>v*v)))});

function oddsStats(rows){
  const pos=rows.filter(r=>r.y), neg=rows.filter(r=>!r.y), brier=k=>mean(rows.map(r=>(r[k]-r.y)**2));
  const bins=Array.from({length:10},()=>[]);
  rows.forEach(r=>bins[min(9,floor(r.p*10))].push(r));
  const ece=sum(bins.filter(b=>b.length).map(b=>b.length*abs(mean(b.map(r=>r.p))-mean(b.map(r=>r.y)))))/rows.length;
  return {n:rows.length,auc:mean(pos.map(a=>mean(neg.map(b=>a.p===b.p?.5:+(a.p>b.p))))),brier:brier('p'),baseBrier:brier('base'),ece};
}

// Nested 5-fold CV, listing-order walk-forward, size split, and 80-shuffle placebos.
function runOutOfSampleAudit({valuePeers:vp,oddsCohort:oc},snap,vOpt,oOpt){
  const dt=snap.as_of, rng=mkRng(1707), folds=[0,1,2,3,4];
  function evalV(tr,te,opt){
    const c=fitHuberSizeCurve(tr,dt,opt), cols=[[],[],[],[],[]], res=tr.map(p=>logResid(p,c));
    const probes=[p=>p.change_7d||0,p=>ageYrs(p,dt),p=>log(chainsOf(p).length)].map(fn=>{ const mu=mean(tr.map(fn)), x=tr.map(p=>fn(p)-mu), sl=dot(x,res)/(dot(x,x)||1); return p=>sl*(fn(p)-mu); });
    for(const p of te){
      const err=-logResid(p,c), st=.25*p.tvl_usd*(1+clamp(p.change_7d||0,-60,120)/200)*(.6+.4*min(ageDays(p,dt)??365,1095)/1095);
      cols[0].push(err); cols[1].push(log(st/p.mcap_usd)); probes.forEach((fn,j)=>cols[j+2].push(err+fn(p)));
    }
    return cols;
  }
  const valCV=(rows,opt)=>{ const pts=folds.map(k=>evalV(rows.filter((_,i)=>i%5!==k),rows.filter((_,i)=>i%5===k),opt)); return pts[0].map((_,j)=>valStats(pts.flatMap(pt=>pt[j]))); };
  const evalO=(labels,bySize,opt)=>{
    const cnt=[0,0], data=oc.map((p,i)=>({p,y:labels[i],fold:bySize?+(p.tvl_usd>=snap.floor_usd):cnt[labels[i]]++%5}));
    return oddsStats((bySize?[1]:folds).flatMap(k=>{ const tr=data.filter(r=>r.fold!==k), m=fitTokenOddsModel(tr.map(r=>r.p),dt,tr.map(r=>r.y),opt); return data.filter(r=>r.fold===k).map(({p,y})=>({y,p:oddsProb(p,ageYrs(p,dt),m),base:m.baseRate})); }));
  };
  const cv=valCV(vp,null), labels=oc.map(p=>+!noToken(p)), odds=evalO(labels,false,null);
  const dated=vp.filter(p=>p.listed_at).sort((a,b)=>lex(a.listed_at,b.listed_at)||bySlug(a,b)), walkTrain=floor(dated.length*.65);
  const walk=evalV(dated.slice(0,walkTrain),dated.slice(walkTrain),null).slice(0,2).map(valStats);
  const shuffles=80, caps=vp.map(p=>p.mcap_usd), vNull=[], oNull=[];
  for(let i=0;i<shuffles;i++){
    const sc=shuffle(caps,rng);
    vNull.push(valCV(vp.map((p,j)=>({...p,mcap_usd:sc[j]})),vOpt)[0]);
    oNull.push(evalO(shuffle(labels,rng),false,oOpt).auc);
  }
  return {cv,walk,walkTrain,odds,split:evalO(labels,true,null),shuffles,
    valuePlacebo:{medErr:quantile(vNull.map(r=>r.medErr),.5),rmsle:mean(vNull.map(r=>r.rmsle)),pValue:(1+vNull.filter(r=>r.rmsle<=cv[0].rmsle).length)/(1+shuffles)},
    oddsPlacebo:{auc:mean(oNull),pValue:(1+oNull.filter(v=>v>=odds.auc).length)/(1+shuffles)}};
}

function computeBootstrapBands(peers,rows,carry,curve){
  const rng=mkRng(7919), draws=60, errs=peers.map(p=>logResid(p,curve)), opt=[curve.q,curve.d,curve.k];
  const noise=shuffle(Array.from({length:draws},(_,i)=>exp(quantile(errs,(i+.5)/draws))),rng);
  const rk=rows.map(()=>[]), vl=rows.map(()=>[]), ord=rows.map((_,i)=>i);
  for(const fac of noise){
    const fit=fitHuberSizeCurve(peers.map(()=>peers[floor(rng()*peers.length)]),curve.asOf,opt);
    const sc=rows.map(p=>computeConditionalValue(p,fit,carry).condValue*p.launch_odds_12m);
    ord.sort((i,j)=>sc[j]-sc[i]||bySlug(rows[i],rows[j])).forEach((i,pos)=>{ rk[i].push(pos+1); vl[i].push(sc[i]*fac); });
  }
  return rows.map((_,i)=>{ const q=p=>max(1,round(quantile(vl[i],p))); return {value_p10_usd:q(.1),value_p25_usd:q(.25),value_p75_usd:q(.75),value_p90_usd:q(.9),rank_p10:floor(quantile(rk[i],.1)),rank_p90:ceil(quantile(rk[i],.9))}; });
}

function findNearestPeers(row,peers,limit=3){
  const same=peers.filter(p=>p.category===row.category);
  return (same.length>=2?same:peers).map(p=>({slug:p.slug,name:p.name,symbol:p.symbol||'—',tvl_usd:p.tvl_usd,mcap_usd:p.mcap_usd,dist:abs(logTvl(p)-logTvl(row))+(p.category===row.category?0:1.5)})).sort((a,b)=>a.dist-b.dist||bySlug(a,b)).slice(0,limit);
}

const gasTier=c=>!c||L1_CHAINS.has(c)?2:L2_CHAINS.has(c)?1:0;
const GAS=[{tier:'Fast L1',br:10,op:25,wk:15,ex:25},{tier:'L2',br:35,op:85,wk:40,ex:80},{tier:'L1',br:450,op:950,wk:600,ex:1000}];
const EXECS=[
  {c:toSet('Dexs|Liquidity Manager|Leveraged Farming'),f:.004,om:12,wm:10,xm:12,act:'provide LP in a main pool',wk:'rebalance range'},
  {c:toSet('Derivatives|Basis Trading|Prediction Market|Options'),f:.003,om:12,wm:10,xm:12,act:'fund hedged margin',wk:'review funding & margin'},
  {c:toSet('Lending|CDP|CDP Manager|Restaking|Staking Pool|Collateral Markets'),f:.0012,om:8,wm:7,xm:10,act:'supply collateral',wk:'check health factor'},
];
const FALL={f:.001,om:8,wm:6,xm:10,act:'deposit in a core vault',wk:'check points accrual'};
const ACTS={
  CDP:'deposit in a mint vault','CDP Manager':'fund a CDP vault',Restaking:'delegate in a restaking vault',
  'Staking Pool':'stake native assets','Risk Curators':'deposit in a curated vault','Onchain Capital Allocator':'subscribe to an allocator vault',
  Yield:'deposit in a yield vault','Yield Aggregator':'allocate to a strategy vault',RWA:'hold the yield asset',
  'Stablecoin Wrapper':'mint the stable asset',Insurance:'open a cover policy','Prediction Market':'open a capped position',
};

function computeFarmEconomics(row,params=DEFAULTS){
  const chs=row.chains||[], ch=chs.slice().sort((a,b)=>gasTier(a)-gasTier(b)||lex(a,b))[0]||'Unreported';
  const g=GAS[ch==='Unreported'?2:gasTier(ch)], exec=EXECS.find(e=>e.c.has(row.category))||FALL;
  const age=row.age_days, holdDays=age!==null&&age<180?90:age!==null&&age<540?60:45, weeks=ceil(holdDays/7);
  const cap=params.capital, pool=params.airdropPct/100, tvl=max(1,row.tvl_usd), gy=pool*(row.implied_value_usd/tvl), opp=(params.oppAprPct/100)*(holdDays/365);
  const wkC=g.wk*weeks, gasC=g.br+g.op+wkC+g.ex, oppC=round(opp*cap*100), fricC=round(exec.f*cap*100), totalCostCents=gasC+oppC+fricC;
  const totalCostUsd=totalCostCents/100, gasTotalUsd=gasC/100, grossEvUsd=gy*cap, netEvUsd=grossEvUsd-totalCostUsd;
  const totalMinutes=13+exec.om+exec.wm*weeks+exec.xm, totalHours=totalMinutes/60, netPerHr=netEvUsd/totalHours;
  const breakevenCapital=gy>opp+exec.f?round(gasTotalUsd/(gy-opp-exec.f)):null;
  const odds=row.launch_odds_12m||.04, windowOdds=1-pow(1-odds,holdDays/365), windowNetUsd=grossEvUsd*(windowOdds/odds)-totalCostUsd;
  const full=pool*(row.conditional_value_usd/tvl)*cap, breakevenOdds=full>0?totalCostUsd/full:null;
  const verdict=row.live_sibling?(netEvUsd>0?'MARGINAL':'SKIP'):(netEvUsd>=5&&netPerHr>=8?'FARM':netEvUsd>-4?'MARGINAL':'SKIP');
  const gasSaved=chs.includes('Ethereum')&&ch!=='Ethereum'?max(0,(2400+600*weeks-gasC)/100):0;
  return {recommendedChain:ch,tier:g.tier,g,exec,holdDays,weeks,wkC,oppC,fricC,totalCostCents,gasTotalUsd,grossEvUsd,oppCostUsd:oppC/100,frictionUsd:fricC/100,totalCostUsd,netEvUsd,totalMinutes,totalHours,netPerHr,breakevenCapital,windowOdds,windowNetUsd,breakevenOdds,verdict,gasSaved};
}

const fmtM=v=>`${v<0?'−$':'$'}${abs(v).toFixed(2)}`, fmtC=c=>`$${(c/100).toFixed(2)}`;
const mkStep=(title,text,cost,time,costCents,activeMin)=>({title,text,cost,time,costCents,activeMin,fullText:`${title} — ${text} | Cost: ${cost} · Time: ${time}`});

// 8-step concrete farm receipt reconciling to 0c cost diff and 0m active-time diff.
function buildConcreteFarmPlan(r,e,p=DEFAULTS){
  const ch=e.recommendedChain, ep=e.exec, act=ACTS[r.category]||ep.act;
  const flow=r.change_7d===null?'7d n/a':`7d ${r.change_7d>0?'+':''}${r.change_7d.toFixed(1)}%`;
  const notes=[r.tier==='off_wl'?'Parent.':'',r.live_sibling?`Sibling ${r.live_sibling.symbol}.`:'',r.isLegacyHoldout?'Legacy.':''].filter(Boolean).join(' ');
  const save=e.gasSaved>0?` Saves ${fmtM(e.gasSaved)} vs ETH.`:'';
  const be=(e.breakevenCapital===null?'No BE':`BE $${e.breakevenCapital}`)+(e.breakevenOdds!==null&&e.breakevenOdds<=1?`/${(100*e.breakevenOdds).toFixed(1)}%`:'');
  return [
    mkStep('Isolate wallet',`Clean ${ch} address for ${r.name}; verify contracts.`,'$0.00','3m',0,3),
    mkStep('Bridge & fund',`Move $${p.capital} to ${ch} (${e.tier}) with gas.${save}`,`${fmtC(e.g.br)} gas`,'4m',e.g.br,4),
    mkStep('Open position',`On ${ch}, ${act} on ${r.name} ($${p.capital}); check depth.`,`${fmtC(e.g.op+e.fricC)} (${fmtC(e.g.op)}+${fmtC(e.fricC)})`,`${ep.om}m`,e.g.op+e.fricC,ep.om),
    mkStep('Verify receipt',`Confirm on-chain receipt and points on ${r.name}.`,'$0.00','3m',0,3),
    mkStep('Weekly cadence',`${e.weeks}w on ${ch}: ${ep.wk} on ${r.name}.`,`${fmtC(e.wkC)} (${e.weeks}×${fmtC(e.g.wk)})`,`${ep.wm*e.weeks}m (${ep.wm}m/w)`,e.wkC,ep.wm*e.weeks),
    mkStep('Hold window',`Hold ${r.name} ${e.holdDays}d (${flow}); carry ${p.oppAprPct}% APR.`,`${fmtC(e.oppC)} carry`,`${e.holdDays}d`,e.oppC,0),
    mkStep('Audit EV',`${e.verdict}: 12m ${fmtM(e.netEvUsd)} (${fmtM(e.netPerHr)}/h) vs ${e.holdDays}d ${fmtM(e.windowNetUsd)} (${(100*e.windowOdds).toFixed(1)}%). ${be}.${notes?' '+notes:''}`,'$0.00','3m',0,3),
    mkStep('Claim & unwind',`Claim via ${r.name} docs, exit ${ch}, revoke approvals.`,`${fmtC(e.g.ex)} exit`,`${ep.xm}m`,e.g.ex,ep.xm),
  ];
}

function validateBoardRows(snap,rows){
  const okSet=new Set(snap.protocols.map(p=>p.slug)), seen=new Set();
  if(rows.length<100||rows.length>4000) return 'Row count';
  for(const [i,r] of rows.entries()){
    if(!okSet.has(r.slug)||seen.has(r.slug)||!/^\S{1,128}$/.test(r.slug)||!r.name?.trim()||r.rank!==i+1||!Number.isSafeInteger(r.implied_value_usd)||r.implied_value_usd<1||r.implied_value_usd>1e14||(i&&rows[i-1].implied_value_usd<r.implied_value_usd)||r.farm_steps.length!==8||r.farm_steps.some(s=>s.trim().length<20||s.trim().length>600)) return `Bad:${r.slug}`;
    seen.add(r.slug);
  }
  if(snap.watchlist.some(s=>!seen.has(s))||rows[0].implied_value_usd===rows.at(-1).implied_value_usd) return 'Gate fail';
}

function scoreScenario(snap,params,fit){
  const cfg={...DEFAULTS,...params}, {universe:{rankedPool,live,excluded,valuePeers},sizeCurve,oddsModel,audit,siblings}=fit;
  const rows=rankedPool.map(p=>{
    const val=computeConditionalValue(p,sizeCurve,cfg.carryExp), o=computeLaunchHazard12m(p,oddsModel,snap.as_of);
    return {...p,token_status:'No token on record',age_days:o.ageDays,live_sibling:siblings[p.slug],isLegacyHoldout:o.isLegacyHoldout,conditional_value_usd:round(val.condValue),implied_value_usd:max(1,round(val.condValue*o.launchOdds12m)),launch_odds_12m:o.launchOdds12m,peer_token_rate:o.peerTokenRate};
  }).sort((a,b)=>b.implied_value_usd-a.implied_value_usd||bySlug(a,b));
  const bands=computeBootstrapBands(valuePeers,rows,cfg.carryExp,sizeCurve);
  const uiRows=rows.map((row,i)=>{
    const rated={...row,...bands[i],rank:i+1}, econ=computeFarmEconomics(rated,cfg), steps=buildConcreteFarmPlan(rated,econ,cfg);
    return {...rated,farm_verdict:econ.verdict,farm_net_usd:econ.netEvUsd,farm_net_per_hr:econ.netPerHr,farm_steps:steps.map(s=>s.fullText),econ,steps};
  });
  const boardRows=uiRows.map(({econ,steps,...rest})=>rest), err=validateBoardRows(snap,boardRows);
  if(err) throw new Error(err);
  const cnt=t=>rankedPool.filter(p=>p.tier===t).length;
  return {boardRows,uiRows,livePeers:live,excludedRows:excluded,sizeCurve,oddsModel,audit,params:cfg,fit,
    ledger:{ranked:rows.length,live:live.length,excluded:excluded.length,total:snap.protocols.length,watchlist:cnt('watchlist'),early:cnt('early'),off_wl:cnt('off_wl')}};
}

function buildFullRadar(snap,params){
  const u=partitionUniverse(snap), sizeCurve=fitHuberSizeCurve(u.valuePeers,snap.as_of), oddsModel=fitTokenOddsModel(u.oddsCohort,snap.as_of);
  const audit=runOutOfSampleAudit(u,snap,[sizeCurve.q,sizeCurve.d,sizeCurve.k],[oddsModel.shape,oddsModel.tau,oddsModel.ridge,oddsModel.eb]);
  return scoreScenario(snap,params,{universe:u,siblings:u.siblings,audit,sizeCurve,oddsModel});
}

const computeCapitalTiers=(row,params=DEFAULTS)=>[500,2500,10000,25000].map(cap=>{
  const e=computeFarmEconomics(row,{...params,capital:cap});
  return {cap,net:e.netEvUsd,hr:e.netPerHr,verdict:e.verdict};
});

const api={defaults:DEFAULTS,fitHuberSizeCurve,computeConditionalValue,fitTokenOddsModel,computeLaunchHazard12m,findNearestPeers,computeFarmEconomics,computeCapitalTiers,buildConcreteFarmPlan,buildFullRadar,scoreScenario};
if(typeof window!=='undefined') window.VantageModel=api;
if(typeof module!=='undefined'&&module.exports) module.exports=api;
})();
