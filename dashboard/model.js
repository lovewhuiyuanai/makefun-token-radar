// Vantage Token Radar v8 — Nested-CV Value, LOO-EB 12m Hazard & Farm Engine
(function(){'use strict';
const {abs,ceil,exp,floor,log,max,min,pow,round,sqrt}=Math, DEF={capital:2500,airdropPct:10,oppAprPct:4.5,carryExp:.45}, S=t=>new Set(t.split('|'));
const EX_C=S('Bridge|Canonical Bridge|Liquid Staking|Liquid Restaking|Restaked BTC'), VER=/\s(v\d+(\.\d+)?|\d+\.\d+)$/i, WRAP=/\b(wrapped|staked|staking)\b/i;
const GEN=S('meta|open|true|gold|hash|zero|blue|coin|swap|base|core|safe|bank|cash|omni|real|star|moon|fast|high'), L1=S('Ethereum|Bitcoin|Bittensor');
const L2=S('Base|Arbitrum|Optimism|Ink|zkSync Era|Starknet|Mantle|Linea|Scroll|Blast|Mode|World Chain|Manta|Morph|Unichain|Katana|Plume Mainnet|Mezo|BSquared|BOB|Swellchain|Citrea|Abstract');
const clamp=(x,lo,hi)=>min(hi,max(lo,x)), lex=(a,b)=>a<b?-1:a>b?1:0, bySlug=(a,b)=>lex(a.slug,b.slug);
const sum=a=>a.reduce((s,v)=>s+v,0), avg=a=>sum(a)/a.length, sort=a=>a.slice().sort((x,y)=>x-y);
function quantile(vals,p){if(!vals.length)return 0;const a=sort(vals),x=(a.length-1)*p;return a[floor(x)]+(x%1)*(a[ceil(x)]-a[floor(x)]);}
const noTok=p=>p.mcap_usd===null&&p.gecko_id===null&&p.symbol===null, days=(p,dt)=>p.listed_at?max(0,(Date.parse(dt)-Date.parse(p.listed_at))/864e5):null, years=(p,dt)=>(days(p,dt)??1825)/365;
function exclude(p,l=true){const {category:c,name:n}=p,b=/Bridge|Wrapper/.test(c);if(c==='CEX')return c;if(EX_C.has(c)||(!l&&b))return b?'Bridge / Wrapper':'Staked / Restaked';if(l&&VER.test(n))return 'Versioned release';if(WRAP.test(n))return /wrapped/i.test(n)?'Bridge / Wrapper':'Staked / Restaked';}

// Aggregate multi-version live TVL by canonical issuer; quarantine ticker conflicts.
function aggregateIssuers(rows){
  const tk=new Map(), gp=new Map(), out=[], sym=p=>p.symbol?.toUpperCase();
  for(const p of rows) if(p.gecko_id&&p.symbol){const k=sym(p),pr=tk.get(k);tk.set(k,pr===undefined||pr?.gecko_id===p.gecko_id?p:null);}
  for(const p of rows){
    const tag=tk.get(sym(p)); if(tag===null) continue;
    if(tag&&!p.gecko_id){const a=p.slug.split('-')[0],b=tag.slug.split('-')[0];if(!a.startsWith(b)&&!b.startsWith(a)) continue;}
    const id=p.gecko_id||tag?.gecko_id, k=id?'id:'+id:'t:'+(sym(p)||p.slug);
    (gp.get(k)||gp.set(k,[]).get(k)).push(p);
  }
  for(const ps of gp.values()){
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

function dot(a,b){let v=0;for(let j=0;j<a.length;j++) v+=a[j]*b[j];return v;}
function solveLinear(X,y,w,ridge){
  const d=X[0].length,A=Array.from({length:d},(_,j)=>Array.from({length:d},(_,k)=>j&&j===k?ridge:0)),rhs=Array(d).fill(0);
  for(let i=0;i<X.length;i++){const x=X[i];for(let j=0;j<d;j++){rhs[j]+=x[j]*y[i];for(let k=0;k<d;k++)A[j][k]+=x[j]*x[k]*w[i];}}
  for(let j=0;j<d;j++)for(let i=0;i<d;i++)if(i!==j){const r=A[i][j]/A[j][j];for(let k=j;k<d;k++)A[i][k]-=r*A[j][k];rhs[i]-=r*rhs[j];}
  return rhs.map((v,j)=>v/A[j][j]);
}

const logSize=p=>log(max(1,p.tvl_usd)), isMature=(p,dt)=>+(years(p,dt)>=2);
const effectiveTvl=(t,m,q,d)=>m||t<=q?t:q*pow(t/q,d);
const logResid=(p,c)=>log(p.mcap_usd/computeConditionalValue(p,c,0).condValue);

// Inner 3-fold selection strictly inside each training split.
function tune(rows,opts,test){
  let best, loss=Infinity;
  for(const opt of opts){
    const s=avg([0,1,2].flatMap(k=>test(rows.filter((_,i)=>i%3!==k),rows.filter((_,i)=>i%3===k),opt)));
    if(s<loss){loss=s; best=opt;}
  }
  return best;
}
function fitHuberSizeCurve(peers,asOf='2026-11-14',opt){
  const [q,d,k]=opt||tune(peers,[[.5,.5,1.35],[.75,.25,1.35],[.75,.25,1.5]],(tr,te,o)=>{const c=fitHuberSizeCurve(tr,asOf,o);return te.map(p=>abs(logResid(p,c)));});
  const tvls=peers.map(p=>p.tvl_usd), pivot=quantile(tvls,q), y=peers.map(p=>log(p.mcap_usd)), meanY=avg(y);
  const X=peers.map(p=>{const m=isMature(p,asOf);return [1,log(effectiveTvl(p.tvl_usd,m,pivot,d)),m];});
  let w=y.map(()=>1), coef, mad, errs;
  for(let it=0;it<28;it++){
    coef=solveLinear(X,y.map((v,i)=>v*w[i]),w,1e-8);
    if(coef[1]<.05){const [a,b]=solveLinear(X.map(r=>[1,r[2]]),y.map((v,i)=>(v-.05*X[i][1])*w[i]),w,1e-8);coef=[a,.05,b];}
    errs=y.map((v,i)=>v-dot(X[i],coef)); mad=1.4826*quantile(errs.map(abs),.5);
    const nx=errs.map(v=>min(1,max(1e-8,k*mad)/abs(v)));
    if(max(...nx.map((v,i)=>abs(v-w[i])))<1e-7) break;
    w=nx;
  }
  const [a,b,h]=coef, pivM=(pivot/1e6).toFixed(1);
  return {intercept:a,slope:b,ageCoef:h,pivot,d,q,k,asOf,mad,n:y.length,
    formulaText:`exp(${a.toFixed(3)} + ${b.toFixed(3)}·ln X ${h<0?'−':'+'} ${abs(h).toFixed(3)}·M), X=T (≥2y or ≤$${pivM}M) else $${pivM}M·(T/$${pivM}M)^${d}`,
    r2:1-dot(errs,errs)/(sum(y.map(v=>(v-meanY)**2))||1),
    peersSummary:{p10:quantile(errs,.1),p90:quantile(errs,.9),minTvl:min(...tvls),maxTvl:max(...tvls)}};
}

function computeConditionalValue(p,c,carryExp=DEF.carryExp){
  const carryFactor=pow(1+clamp(p.change_7d??0,-40,80)/100,clamp(carryExp,0,1));
  const tvlCarried=max(1,p.tvl_usd*carryFactor), old=isMature(p,c.asOf), eff=effectiveTvl(tvlCarried,old,c.pivot,c.d);
  return {tvlCarried,carryFactor,effectiveTvl:eff,condValue:exp(c.intercept+c.slope*log(eff)+(c.ageCoef||0)*old)};
}

const sigmoid=z=>1/(1+exp(-z)), logit=p=>log(p/(1-p));
const getChains=p=>p.chains?.length?p.chains:['Other'], smoothEb=(h,n,p,w)=>(h+w*p)/(n+w);

// LOO Empirical-Bayes + primary-chain breadth + Weibull age saturation.
function oddsFeatures(p,t,m,label){
  const {baseRate:b,n,chainRates:cr}=m;
  const rate=g=>!g?b:label===undefined?g.rate:smoothEb(g.tok-label,g.n-1,(b*n-label)/(n-1),m.eb);
  const ch=getChains(p), g=cr[ch[0]];
  return [logSize(p),1-exp(-pow(t/m.tau,m.shape)),logit(rate(g)),
    log(1+(g?.n||0)-+(label!==undefined)),clamp(p.change_7d||0,m.lo,m.hi),logit(rate(m.categoryRates[p.category])),
    logit(avg(ch.map(c=>rate(cr[c])))),+(p.chains?.[0]==='Ethereum'),Math.sign(p.change_7d||0),+(p.listed_at===null)];
}
const stdRow=(r,m)=>[1,...r.map((v,j)=>(v-m.means[j])/m.stds[j])];
const oddsProb=(p,t,m)=>sigmoid(dot(stdRow(oddsFeatures(p,t,m),m),m.weights));

function fitTokenOddsModel(rows,asOf,customLabels,opt=null){
  const y=customLabels||rows.map(p=>+!noTok(p)), baseRate=clamp(avg(y),1e-6,1-1e-6);
  const [shape,tau,ridge,eb]=opt||tune(rows.map((p,i)=>({p,y:y[i]})),[[3,3,3,32],[4,2.75,1,32],[4,2.5,3,32],[4,2.5,3,16]],(tr,te,o)=>{
    const m=fitTokenOddsModel(tr.map(r=>r.p),asOf,tr.map(r=>r.y),o);
    return te.map(({p,y})=>(oddsProb(p,years(p,asOf),m)-y)**2);
  });
  const ch=rows.map(p=>p.change_7d).filter(Number.isFinite), categoryRates=Object.create(null), chainRates=Object.create(null);
  const ageBuckets='< 6 mo|6–12 mo|1–1.5 yr|1.5–2 yr|2–3 yr|3+ yr|Unlisted'.split('|').map(label=>({label,n:0,tok:0,rate:null}));
  rows.forEach((p,i)=>{
    const add=(t,k)=>{const g=t[k]??={n:0,tok:0};g.tok+=y[i];g.rate=smoothEb(g.tok,++g.n,baseRate,eb);};
    add(categoryRates,p.category); getChains(p).forEach(c=>add(chainRates,c));
    const b=ageBuckets[p.listed_at?[.5,1,1.5,2,3,Infinity].findIndex(t=>years(p,asOf)<t):6];
    b.tok+=y[i]; b.rate=b.tok/++b.n;
  });
  const m={baseRate,categoryRates,chainRates,ageBuckets,n:y.length,shape,tau,ridge,eb,lo:quantile(ch,.05),hi:quantile(ch,.95)};
  const raw=rows.map((p,i)=>oddsFeatures(p,years(p,asOf),m,y[i]));
  m.means=raw[0].map((_,j)=>avg(raw.map(r=>r[j])));
  m.stds=m.means.map((mu,j)=>sqrt(avg(raw.map(r=>(r[j]-mu)**2)))||1);
  const X=raw.map(r=>stdRow(r,m));
  let weights=X[0].map((_,j)=>j?0:logit(baseRate));
  for(let it=0;it<24;it++){
    const z=X.map(r=>dot(r,weights)), pr=z.map(sigmoid), w=pr.map(v=>max(1e-6,v*(1-v)));
    const nx=solveLinear(X,y.map((v,i)=>v-pr[i]+w[i]*z[i]),w,ridge);
    const done=max(...nx.map((v,j)=>abs(v-weights[j])))<1e-8;
    weights=nx; if(done) break;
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
  const pos=rows.filter(r=>r.y), neg=rows.filter(r=>!r.y), brier=k=>avg(rows.map(r=>(r[k]-r.y)**2));
  const bins=Array.from({length:10},()=>[]);
  rows.forEach(r=>bins[min(9,floor(r.p*10))].push(r));
  const ece=sum(bins.filter(b=>b.length).map(b=>b.length*abs(avg(b.map(r=>r.p))-avg(b.map(r=>r.y)))))/rows.length;
  return {n:rows.length,auc:avg(pos.map(a=>avg(neg.map(b=>a.p===b.p?.5:+(a.p>b.p))))),brier:brier('p'),baseBrier:brier('base'),ece};
}

// Nested-CV audit (inner 3-fold tune on real splits; selected hyperparams for 80 placebos).
function runOutOfSampleAudit({valuePeers:vp,oddsCohort:oc},snap,vOpt,oOpt){
  const dt=snap.as_of, rng=mkRng(1707), folds=[0,1,2,3,4];
  function evalV(tr,te,opt){
    const c=fitHuberSizeCurve(tr,dt,opt), cols=[[],[],[],[],[]], res=tr.map(p=>logResid(p,c));
    const ex=[p=>p.change_7d||0,p=>years(p,dt),p=>log(getChains(p).length)].map(fn=>{
      const mu=avg(tr.map(fn)), x=tr.map(p=>fn(p)-mu), sl=dot(x,res)/(dot(x,x)||1);
      return p=>sl*(fn(p)-mu);
    });
    for(const p of te){
      const err=-logResid(p,c), st=.25*p.tvl_usd*(1+clamp(p.change_7d||0,-60,120)/200)*(.6+.4*min(days(p,dt)??365,1095)/1095);
      cols[0].push(err); cols[1].push(log(st/p.mcap_usd)); ex.forEach((fn,j)=>cols[j+2].push(err+fn(p)));
    }
    return cols;
  }
  const valCV=(rows,opt)=>{const pts=folds.map(k=>evalV(rows.filter((_,i)=>i%5!==k),rows.filter((_,i)=>i%5===k),opt));return pts[0].map((_,j)=>valStats(pts.flatMap(pt=>pt[j])));};
  const evalO=(labels,bySize,opt)=>{
    const cnt=[0,0], data=oc.map((p,i)=>({p,y:labels[i],fold:bySize?+(p.tvl_usd>=snap.floor_usd):cnt[labels[i]]++%5}));
    return oddsStats((bySize?[1]:folds).flatMap(k=>{
      const tr=data.filter(r=>r.fold!==k), m=fitTokenOddsModel(tr.map(r=>r.p),dt,tr.map(r=>r.y),opt);
      return data.filter(r=>r.fold===k).map(({p,y})=>({y,p:oddsProb(p,years(p,dt),m),base:m.baseRate}));
    }));
  };
  const cv=valCV(vp,null), labels=oc.map(p=>+!noTok(p)), odds=evalO(labels,0,null);
  const dated=vp.filter(p=>p.listed_at).sort((a,b)=>lex(a.listed_at,b.listed_at)||bySlug(a,b)), walkTrain=floor(dated.length*.65);
  const walk=evalV(dated.slice(0,walkTrain),dated.slice(walkTrain),null).slice(0,2).map(valStats);
  const shuffles=80, caps=vp.map(p=>p.mcap_usd), vNull=[], aNull=[];
  for(let i=0;i<shuffles;i++){
    const sc=shuffle(caps,rng);
    vNull.push(valCV(vp.map((p,j)=>({...p,mcap_usd:sc[j]})),vOpt)[0]);
    aNull.push(evalO(shuffle(labels,rng),0,oOpt).auc);
  }
  return {cv,walk,walkTrain,odds,split:evalO(labels,1,null),shuffles,
    valuePlacebo:{medErr:quantile(vNull.map(r=>r.medErr),.5),rmsle:avg(vNull.map(r=>r.rmsle)),pValue:(1+vNull.filter(r=>r.rmsle<=cv[0].rmsle).length)/(1+shuffles)},
    oddsPlacebo:{auc:avg(aNull),pValue:(1+aNull.filter(v=>v>=odds.auc).length)/(1+shuffles)}};
}

function bootBands(peers,rows,carry,curve){
  const rng=mkRng(7919), draws=60, errs=peers.map(p=>logResid(p,curve)), opt=[curve.q,curve.d,curve.k];
  const noise=shuffle(Array.from({length:draws},(_,i)=>exp(quantile(errs,(i+.5)/draws))),rng);
  const rk=rows.map(()=>[]), vl=rows.map(()=>[]), ord=rows.map((_,i)=>i);
  for(const fac of noise){
    const fit=fitHuberSizeCurve(peers.map(()=>peers[floor(rng()*peers.length)]),curve.asOf,opt);
    const sc=rows.map(p=>computeConditionalValue(p,fit,carry).condValue*p.launch_odds_12m);
    ord.sort((i,j)=>sc[j]-sc[i]||bySlug(rows[i],rows[j])).forEach((i,pos)=>{rk[i].push(pos+1);vl[i].push(sc[i]*fac);});
  }
  return rows.map((_,i)=>{const v=p=>max(1,round(quantile(vl[i],p)));return {value_p10_usd:v(.1),value_p25_usd:v(.25),value_p75_usd:v(.75),value_p90_usd:v(.9),rank_p10:floor(quantile(rk[i],.1)),rank_p90:ceil(quantile(rk[i],.9))};});
}
function findNearestPeers(row,peers,limit=3){
  const same=peers.filter(p=>p.category===row.category);
  return (same.length>=2?same:peers).map(p=>({slug:p.slug,name:p.name,symbol:p.symbol||'—',tvl_usd:p.tvl_usd,mcap_usd:p.mcap_usd,dist:abs(logSize(p)-logSize(row))+(p.category===row.category?0:1.5)})).sort((a,b)=>a.dist-b.dist||bySlug(a,b)).slice(0,limit);
}

const gTier=c=>!c||L1.has(c)?2:L2.has(c)?1:0;
const GAS=[{tier:'Fast L1',s:.35,w:.15,x:.25},{tier:'L2',s:1.2,w:.4,x:.8},{tier:'L1',s:14,w:6,x:10}];
const EXECS=[
  {c:S('Dexs|Liquidity Manager|Leveraged Farming'),f:.004,sm:20,wm:10,xm:15,act:'provide LP in a main pool',wk:'rebalance range if drifted'},
  {c:S('Derivatives|Basis Trading|Prediction Market|Options'),f:.003,sm:20,wm:10,xm:15,act:'fund hedged collateral',wk:'check funding and margin rules'},
  {c:S('Lending|CDP|CDP Manager|Restaking|Staking Pool|Collateral Markets'),f:.0012,sm:15,wm:7,xm:12,act:'supply eligible collateral',wk:'check utilization and health'}
];
const FALL={f:.001,sm:15,wm:6,xm:12,act:'deposit in an eligible vault',wk:'check receipt and points rules'};
const ACTS={CDP:'deposit in a mint vault','CDP Manager':'fund a managed vault',Restaking:'delegate in a restaking vault','Staking Pool':'stake native assets','Risk Curators':'deposit in a curated vault','Onchain Capital Allocator':'subscribe to an allocation vault',Yield:'deposit in a yield vault','Yield Aggregator':'allocate to a strategy vault',RWA:'hold the yield asset','Stablecoin Wrapper':'mint or wrap the stable asset',Insurance:'buy an eligible cover policy','Prediction Market':'open a capped position'};

// Dual-horizon economics: 12m lock-in vs hold-window.
function computeFarmEconomics(row,params=DEF){
  const chs=row.chains||[],ch=chs.slice().sort((a,b)=>gTier(a)-gTier(b)||lex(a,b))[0]||'Unreported';
  const g=GAS[ch==='Unreported'?2:gTier(ch)],exec=EXECS.find(e=>e.c.has(row.category))||FALL,age=row.age_days;
  const holdDays=age!==null&&age<180?90:age!==null&&age<540?60:45,weeks=ceil(holdDays/7),gasTotalUsd=g.s+g.w*weeks+g.x;
  const cap=params.capital,pool=params.airdropPct/100,tvl=max(1,row.tvl_usd),gy=pool*(row.implied_value_usd/tvl),opp=(params.oppAprPct/100)*(holdDays/365);
  const grossEvUsd=gy*cap,oppCostUsd=opp*cap,frictionUsd=exec.f*cap,totalCostUsd=gasTotalUsd+oppCostUsd+frictionUsd,netEvUsd=grossEvUsd-totalCostUsd;
  const totalHours=(exec.sm+exec.wm*weeks+exec.xm)/60,netPerHr=netEvUsd/totalHours,breakevenCapital=gy>opp+exec.f?round(gasTotalUsd/(gy-opp-exec.f)):null;
  const odds=row.launch_odds_12m||.04,windowOdds=1-pow(1-odds,holdDays/365),windowNetUsd=grossEvUsd*(windowOdds/odds)-totalCostUsd;
  const full=pool*(row.conditional_value_usd/tvl)*cap,breakevenOdds=full>0?totalCostUsd/full:null;
  const verdict=row.live_sibling?(netEvUsd>0?'MARGINAL':'SKIP'):(netEvUsd>=5&&netPerHr>=8?'FARM':netEvUsd>-4?'MARGINAL':'SKIP');
  const gasSaved=chs.includes('Ethereum')&&ch!=='Ethereum'?max(0,24+6*weeks-gasTotalUsd):0;
  return {recommendedChain:ch,tier:g.tier,g,exec,holdDays,weeks,gasTotalUsd,grossEvUsd,oppCostUsd,frictionUsd,totalCostUsd,netEvUsd,totalHours,netPerHr,breakevenCapital,windowOdds,windowNetUsd,breakevenOdds,verdict,gasSaved};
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
    mkStep('Isolate wallet & chain',`Fund a clean ${ch} wallet for ${r.name} and verify contracts.${save}`,'$0.00 fee','5 min'),
    mkStep('Open core position',`On ${ch}, ${act} on ${r.name} with $${p.capital} after checking caps and exit depth.`,`${money(e.g.s+e.frictionUsd)} (${money(e.g.s)} gas + ${money(e.frictionUsd)} fric)`,`${ep.sm} min`),
    mkStep('Weekly cadence',`For ${e.weeks} weeks on ${ch}, ${ep.wk} on ${r.name} under protocol rules.`,`${money(e.g.w*e.weeks)} (${e.weeks}×${money(e.g.w)})`,`${ep.wm}m/wk`),
    mkStep('Hold & eligibility',`Hold ${r.name} ${e.holdDays}d (${flow}); carry ${p.oppAprPct}% APR. Verify post-exit points eligibility.`,`${money(e.oppCostUsd)} carry`,`${e.holdDays} days`),
    mkStep('Dual-horizon verdict',`${e.verdict}: 12m Net ${money(e.netEvUsd)} (${money(e.netPerHr)}/h) vs ${e.holdDays}d ${money(e.windowNetUsd)} (${(100*e.windowOdds).toFixed(1)}% odds). ${beCap}${beOdds}${notes?' '+notes:''}`,`${money(e.totalCostUsd)} total`,`${e.totalHours.toFixed(2)} hr`),
    mkStep('Claim & unwind',`Use ${r.name} official docs, never pay claim fees, exit on ${ch}, revoke approvals.`,`${money(e.g.x)} exit`,`${ep.xm} min`)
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
  const cfg={...DEF,...params}, {universe:{rankedPool,live,excluded,valuePeers},sizeCurve,oddsModel,audit,siblings}=fit;
  const rows=rankedPool.map(p=>{
    const val=computeConditionalValue(p,sizeCurve,cfg.carryExp), o=computeLaunchHazard12m(p,oddsModel,snap.as_of);
    return {...p,token_status:'No token on record',age_days:o.ageDays,live_sibling:siblings[p.slug],isLegacyHoldout:o.isLegacyHoldout,
      conditional_value_usd:round(val.condValue),implied_value_usd:max(1,round(val.condValue*o.launchOdds12m)),launch_odds_12m:o.launchOdds12m,peer_token_rate:o.peerTokenRate};
  }).sort((a,b)=>b.implied_value_usd-a.implied_value_usd||bySlug(a,b));
  const bands=bootBands(valuePeers,rows,cfg.carryExp,sizeCurve);
  const uiRows=rows.map((row,i)=>{
    const rated={...row,...bands[i],rank:i+1}, econ=computeFarmEconomics(rated,cfg), steps=buildConcreteFarmPlan(rated,econ,cfg);
    return {...rated,farm_verdict:econ.verdict,farm_net_usd:econ.netEvUsd,farm_net_per_hr:econ.netPerHr,farm_steps:steps.map(s=>s.fullText),econ,steps};
  });
  const boardRows=uiRows.map(({econ,steps,...rest})=>rest), err=valRows(snap,boardRows);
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
const computeCapitalTiers=(row,params=DEF)=>[500,2500,10000,25000].map(cap=>{
  const e=computeFarmEconomics(row,{...params,capital:cap});
  return {cap,net:e.netEvUsd,hr:e.netPerHr,verdict:e.verdict};
});

const api={defaults:DEF,fitHuberSizeCurve,computeConditionalValue,fitTokenOddsModel,computeLaunchHazard12m,findNearestPeers,computeFarmEconomics,computeCapitalTiers,buildConcreteFarmPlan,buildFullRadar,scoreScenario};
if(typeof window!=='undefined')window.VantageModel=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})();
