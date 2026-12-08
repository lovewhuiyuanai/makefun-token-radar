// Vantage Token Radar v2 — Offline Dashboard, Compare-3, CSV, Palette & Browser-Refit Verifier
(function(){
'use strict';
const $=id=>document.getElementById(id),on=(el,ev,fn)=>el.addEventListener(ev,fn);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn=(a,t)=>`<button type="button" ${a}>${t}</button>`;
const Model=window.VantageModel,Input=window.VANTAGE_INPUT;
if(!Model||!Input){$('work-area').textContent='Missing local snapshot payload.';return;}

const{snapshot,boardCheck}=Input,base=Model.buildFullRadar(snapshot,Model.defaults),ledger=base.ledger,audit=base.audit;
let radar=base,st=null,focusBack=null,scenKey='';
const pinned=[];
const TIERS={watchlist:'WL',early:'Early',off_wl:'Parent'},VIEWS={board:'Pre-token board',peers:'Live-token peers',calibration:'Model & audit'};
const SORTS={implied:'implied_value_usd',tvl:'tvl_usd',change_7d:'change_7d',age:'age_days',odds:'launch_odds_12m',net_ev:'farm_net_usd',net_hr:'farm_net_per_hr'};
const DEF={tab:'board',tier:'all',verdict:'all',cat:'',chain:'',q:'',sort:'implied',dir:-1,detail:'',cap:Model.defaults.capital,airdrop:Model.defaults.airdropPct,carry:Model.defaults.carryExp};
const BASE_KEY=`${DEF.cap}|${DEF.airdrop}|${DEF.carry}`;

const fmtInt=n=>Math.round(n).toLocaleString('en-US');
const fmtUsd=n=>`${n<0?'−$':'$'}${Math.abs(n).toFixed(2)}`;
const fmtPct=(f,d=1)=>`${(100*f).toFixed(d)}%`;
const fmtAge=d=>d==null?'Unlisted':d<365?`${d}d`:`${(d/365).toFixed(1)}y`;
const tag=(t,k=t)=>`<span class="tag tag-${esc(k)}">${esc(t)}</span>`;
const compactUsd=n=>{
  if(n==null||!Number.isFinite(n))return'—';
  for(const[d,u]of[[1e9,'B'],[1e6,'M'],[1e3,'K']])if(Math.abs(n)>=d){const v=n/d,p=Math.abs(v)>=100?0:Math.abs(v)>=10?1:2;return`$${p?v.toFixed(p):Math.round(v)}${u}`;}
  return`$${fmtInt(n)}`;
};
const growthHtml=v=>v==null?'<span class="rec">7d n/a</span>':`<span class="${v<0?'neg':'pos'}">${v>0?'+':''}${v.toFixed(1)}%</span>`;
const badgesHtml=r=>tag(TIERS[r.tier],r.tier)+(r.live_sibling?tag(`Sibling ${r.live_sibling.symbol}`,'sibling'):'')+(r.isLegacyHoldout?tag('Legacy','legacy'):'');

function makeHash(s){const q=new URLSearchParams();for(const k of Object.keys(DEF))if(s[k]!==DEF[k]||k==='tab')q.set(k,String(s[k]));return q.toString();}
function readHash(){
  const q=new URLSearchParams(location.hash.slice(1)),o={...DEF};
  q.forEach((v,k)=>{if(Object.hasOwn(o,k))o[k]=v;});
  if(!VIEWS[o.tab])o.tab=DEF.tab;
  if(!['all','watchlist','early','off_wl'].includes(o.tier))o.tier='all';
  if(!['all','FARM','MARGINAL','SKIP'].includes(o.verdict))o.verdict='all';
  if(!SORTS[o.sort])o.sort='implied';
  o.dir=Number(o.dir)===1?1:-1;
  for(const[k,lo,hi]of[['cap',100,50000],['airdrop',0,25],['carry',0,1]]){const n=Number(o[k]);o[k]=Number.isFinite(n)?Math.max(lo,Math.min(hi,n)):DEF[k];}
  return o;
}
function patchState(delta,push=false){
  st={...st,...delta};
  const h=`#${makeHash(st)}`;
  if(h!==location.hash)history[push?'pushState':'replaceState'](null,'',h);
  const nav=$('view-tabs');
  if(nav)Array.from(nav.children).forEach(a=>{a.hash=makeHash({...st,tab:a.dataset.tab,detail:''});});
}

function verifyBrowserRefit(r,check){
  const map=new Map(r.boardRows.map(x=>[x.slug,x]));
  let matched=0,maxDelta=0;
  for(const[slug,rank,val]of check.rows){
    const f=map.get(slug);if(!f)continue;
    maxDelta=Math.max(maxDelta,Math.abs(val-f.implied_value_usd));
    if(f.rank===rank&&f.implied_value_usd===val)matched++;
  }
  const wl=snapshot.watchlist.filter(s=>map.has(s)).length;
  const ok=matched===check.count&&map.size===check.count&&wl===check.watchlist_count&&ledger.total===snapshot.protocols.length;
  return`<div class="vbar${ok?'':' err'}"><span class="vmk">${ok?'✓':'!'}</span><span>${matched}/${check.count} browser-refitted, $${fmtInt(maxDelta)} max diff vs board.json <span class="vs">·</span> ${wl}/${check.watchlist_count} watchlist <span class="vs">·</span> ${ledger.total}/${snapshot.protocols.length} accounted</span></div>`;
}
const integrityHtml=verifyBrowserRefit(base,boardCheck);

function ensureScenario(){
  const k=`${st.cap}|${st.airdrop}|${st.carry}`;
  if(scenKey===k)return;
  radar=k===BASE_KEY?base:Model.scoreScenario(snapshot,{capital:st.cap,airdropPct:st.airdrop,carryExp:st.carry},base.fit);
  scenKey=k;
}

function renderHeroAndLedger(){
  const t={board:'Pre-token radar',peers:'Live-token peers',calibration:'Model calibration & audit'};
  const s={board:'Ranked by Huber conditional value × Weibull 12-month launch hazard.',peers:'Separated live-token records calibrating the valuation curve.',calibration:'Dual out-of-sample tests, ablations, placebo proofs and 758-protocol ledger.'};
  $('page-head').innerHTML=`<div class="hrow"><h1>${t[st.tab]}</h1><span class="ed">AS OF ${esc(snapshot.as_of)}</span></div><p class="sub">${s[st.tab]}</p>${integrityHtml}`;
  $('view-tabs').innerHTML=Object.entries(VIEWS).map(([k,l])=>`<a data-tab="${k}"${st.tab===k?' aria-current="page"':''} href="#${esc(makeHash({...st,tab:k,detail:''}))}">${esc(l)}</a>`).join('');
  $('snap-date').textContent=snapshot.as_of;
}

function renderKpiStrip(){
  const strip=$('kpi-strip');
  if(st.tab==='calibration'){strip.hidden=true;strip.innerHTML='';return;}
  strip.hidden=false;
  const vc={FARM:0,MARGINAL:0,SKIP:0};radar.uiRows.forEach(r=>{vc[r.farm_verdict]++;});
  const fp=(100*vc.FARM/ledger.ranked).toFixed(1),mp=(100*(vc.FARM+vc.MARGINAL)/ledger.ranked).toFixed(1);
  const kpi=(k,h,m)=>`<article class="kc"><div class="kk">${k}</div><div class="kv0">${h}</div><small class="km">${m}</small></article>`;
  strip.innerHTML=
    kpi(`${ledger.total}-protocol ledger`,`${ledger.ranked} <span>ranked</span>`,`${ledger.watchlist}/${snapshot.watchlist.length} WL · ${ledger.early} early · ${ledger.off_wl} parent<br>${ledger.live} live separated · ${ledger.excluded} excluded`)+
    kpi('Value model proof',`×${audit.cv[0].medErr.toFixed(2)} <span>median err</span>`,`5-fold vs starter ×${audit.cv[1].medErr.toFixed(2)}<br>Walk-forward ×${audit.walk[0].medErr.toFixed(2)} · placebo p ${audit.valuePlacebo.pValue.toFixed(3)}`)+
    kpi('12m launch odds proof',`${audit.odds.auc.toFixed(3)} <span>CV AUC</span>`,`Brier ${audit.odds.brier.toFixed(3)} vs base ${audit.odds.baseBrier.toFixed(3)}<br>≥ ${compactUsd(snapshot.floor_usd)} split AUC ${audit.split.auc.toFixed(3)}`)+
    kpi('Pro-rata farm verdicts',`${vc.FARM} <span>farm</span><span class="vm" style="--vf:${fp}%;--vm:${mp}%"></span>`,`${vc.MARGINAL} marginal · ${vc.SKIP} skip<br>$${fmtInt(st.cap)} capital · ${st.airdrop}% pool`);
}

function renderFarmSpotlight(){
  const allFarm=radar.uiRows.filter(r=>r.farm_verdict==='FARM').sort((a,b)=>b.farm_net_per_hr-a.farm_net_per_hr);
  if(!allFarm.length)return'';
  const chips=allFarm.slice(0,4).map(r=>`<a class="sc" href="#${esc(makeHash({...st,detail:r.slug}))}">${esc(r.name)}<em>+${fmtUsd(r.farm_net_usd)} · ${fmtUsd(r.farm_net_per_hr)}/h</em></a>`).join('');
  return`<div class="spot"><b>Top FARM ($${fmtInt(st.cap)})</b>${chips}${btn('class="sall" data-topfarm="1"',`View all ${allFarm.length} FARM →`)}</div>`;
}

const optList=(arr,sel,all)=>`<option value="">${esc(all)}</option>`+arr.map(v=>`<option value="${esc(v)}"${v===sel?' selected':''}>${esc(v)}</option>`).join('');

function renderFilterBar(isPeers){
  const src=isPeers?radar.livePeers:radar.uiRows;
  const cats=[...new Set(src.map(p=>p.category).filter(Boolean))].sort(),chains=[...new Set(src.flatMap(p=>p.chains||[]))].sort();
  const tier=isPeers?'':`<div class="tgrp" aria-label="Tier filter">${[['all','All'],['watchlist','Watchlist'],['early','Early'],['off_wl','Parent']].map(([k,l])=>btn(`data-tier="${k}" aria-pressed="${st.tier===k}"`,l)).join('')}</div>`;
  const verd=isPeers?'':`<select id="f-verdict" aria-label="Farm verdict">${['all','FARM','MARGINAL','SKIP'].map(v=>`<option value="${v}"${st.verdict===v?' selected':''}>${v==='all'?'All verdicts':v}</option>`).join('')}</select>`;
  const act=isPeers?'':`<div class="tact">${btn(`class="abtn" id="btn-compare"${pinned.length<2?' disabled':''}`,`Compare (${pinned.length}/3)`)}${btn('class="abtn" id="btn-csv"','Export CSV')}</div>`;
  return`<div class="tbar"><div class="sbox"><span aria-hidden="true">⌕</span><input id="f-query" type="search" aria-label="Search protocols" placeholder="Search name, category, chain…" value="${esc(st.q)}"></div>${tier}<select id="f-cat" aria-label="Category">${optList(cats,st.cat,'All categories')}</select><select id="f-chain" aria-label="Chain">${optList(chains,st.chain,'All chains')}</select>${verd}${act}</div>`;
}

function renderWhatIfBar(){
  const sl=(id,l,mn,mx,sp,v,t)=>`<label class="sl"><span>${l}</span><input id="${id}" type="range" min="${mn}" max="${mx}" step="${sp}" value="${v}" aria-label="${l}"><output for="${id}">${t}</output></label>`;
  return`<div class="wbar"><span class="wl">What-if</span>${sl('s-cap','Capital',250,50000,250,st.cap,'$'+fmtInt(st.cap))}${sl('s-airdrop','Pool',1,25,0.5,st.airdrop,st.airdrop+'%')}${sl('s-carry','7d carry',0,1,0.05,st.carry,st.carry.toFixed(2))}${btn('id="btn-reset" class="rst"','Reset')}</div>`;
}

function matchesFilters(p){
  if(st.cat&&p.category!==st.cat)return false;
  if(st.chain&&!(p.chains||[]).includes(st.chain))return false;
  return!st.q||[p.name,p.slug,p.category,p.symbol,(p.chains||[]).join(' ')].join(' ').toLowerCase().includes(st.q.trim().toLowerCase());
}
function applyFiltersAndSort(rows){
  const f=SORTS[st.sort];
  return rows.filter(r=>matchesFilters(r)&&(st.tier==='all'||r.tier===st.tier)&&(st.verdict==='all'||r.farm_verdict===st.verdict))
    .sort((a,b)=>((a[f]===null)-(b[f]===null))||((a[f]-b[f])*st.dir)||(a.slug<b.slug?-1:a.slug>b.slug?1:0));
}

const sBtn=(k,l)=>btn(`class="sbtn${st.sort===k?' on':''}" data-sort="${k}"`,`${l} ${st.sort===k?(st.dir===1?'↑':'↓'):'↕'}`);
const mkTbl=(cls,hs,body)=>`<div class="tw"><table${cls?` class="${cls}"`:''}><thead><tr>${hs.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;

function renderBoardTable(){
  const rows=applyFiltersAndSort(radar.uiRows),maxV=radar.uiRows[0].implied_value_usd||1;
  const body=rows.map(r=>{
    const p=pinned.includes(r.slug);
    return`<tr data-slug="${esc(r.slug)}"><td>${btn(`class="pin" data-pin="${esc(r.slug)}" aria-pressed="${p}" aria-label="Pin ${esc(r.name)}"`,p?'✓':'+')}</td><td class="rk"><b>${String(r.rank).padStart(2,'0')}</b><small>${r.rank_p10}–${r.rank_p90}</small></td><td><a class="plink" href="#${esc(makeHash({...st,detail:r.slug}))}">${esc(r.name)}</a><small>${esc(r.category||'Unclassified')} · ${esc(r.econ.recommendedChain)}<span class="br">${badgesHtml(r)}</span></small></td><td><b>${compactUsd(r.tvl_usd)}</b><small>${growthHtml(r.change_7d)}</small></td><td>${fmtAge(r.age_days)}</td><td>${compactUsd(r.conditional_value_usd)}<small>× ${fmtPct(r.launch_odds_12m)}</small></td><td class="imp"><b>${compactUsd(r.implied_value_usd)}</b><span class="vt"><i style="width:${Math.max(3,Math.round(100*r.implied_value_usd/maxV))}%"></i></span><small>IQR ${compactUsd(r.value_p25_usd)}–${compactUsd(r.value_p75_usd)}</small></td><td>${tag(r.farm_verdict)}<small>${fmtUsd(r.farm_net_usd)} · ${fmtUsd(r.farm_net_per_hr)}/h</small></td><td class="rec">No token on record</td></tr>`;
  }).join('');
  return`<div class="tblbar"><strong>Ranked pre-token protocols</strong><span class="cnt">${rows.length} / ${ledger.ranked}</span>${radar===base?'':'<span class="snote">What-if active · verified at defaults</span>'}</div>${mkTbl('rtbl',['Pin','Rank<small>P10–P90</small>','Protocol',`${sBtn('tvl','TVL')} / ${sBtn('change_7d','7d')}`,sBtn('age','Age'),`Cond. × ${sBtn('odds','12m odds')}`,sBtn('implied','Implied value'),`${sBtn('net_ev','Net EV')} / ${sBtn('net_hr','Hr')}`,'Token record'],body)}${rows.length?'':`<div class="empty"><b>No protocols match</b>${btn('data-clear="1"','Clear filters')}</div>`}`;
}

function renderLivePeersView(){
  const rows=radar.livePeers.filter(matchesFilters).sort((a,b)=>((b.mcap_usd??-1)-(a.mcap_usd??-1))||(a.slug<b.slug?-1:1)),c=radar.sizeCurve;
  const body=rows.map(p=>`<tr><td><b>${esc(p.name)}</b></td><td>${esc(p.category||'Other')}</td><td>${esc(p.symbol||'—')}</td><td>${compactUsd(p.tvl_usd)}</td><td>${growthHtml(p.change_7d)}</td><td>${compactUsd(p.mcap_usd)}</td><td>${compactUsd(Model.computeConditionalValue(p,c,0).condValue)}</td><td>${p.mcap_usd==null?'—':(p.mcap_usd/p.tvl_usd).toFixed(3)+'×'}</td></tr>`).join('');
  return`<div class="tblbar"><strong>Separated live-token protocols</strong><span class="cnt">${rows.length} / ${ledger.live} live tokens · ${c.n} non-CEX peers</span></div>${mkTbl('',['Protocol','Category','Symbol','TVL','7d','Actual mcap','Huber predicted','Mcap / TVL'],body)}${rows.length?'':`<div class="empty"><b>No live-token peers match</b>${btn('data-clear="1"','Clear filters')}</div>`}`;
}

function renderSizeCurveSvg(sel){
  const c=radar.sizeCurve,peers=radar.fit.universe.valuePeers,sum=c.peersSummary,car=sel?Model.computeConditionalValue(sel,c,st.carry):null;
  const W=472,H=sel?128:178,L=52,R=14,T=18,B=24,xM=W-R,yM=H-B;
  const loX=6,hiX=Math.ceil(Math.log10(Math.max(sum.maxTvl,car?car.tvlCarried:1)));
  const caps=peers.map(p=>p.mcap_usd),loY=Math.floor(Math.log10(Math.min(...caps))),hiY=Math.ceil(Math.log10(Math.max(...caps)));
  const sx=v=>L+(Math.log10(v)-loX)/(hiX-loX)*(xM-L),sy=v=>yM-(Math.log10(v)-loY)/(hiY-loY)*(yM-T);
  const fy=(ex,off=0)=>sy(Math.exp(c.intercept+c.slope*ex*Math.LN10+off));
  const ln=(cl,x1,y1,x2,y2)=>`<line class="${cl}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  let ax='';
  for(let e=loX;e<=hiX;e++){const x=sx(10**e);ax+=ln('sg',x,T,x,yM)+`<text x="${x}" y="${yM+12}" text-anchor="middle">${compactUsd(10**e)}</text>`;}
  for(let e=loY;e<=hiY;e+=2){const y=sy(10**e);ax+=ln('sg',L,y,xM,y)+`<text x="${L-5}" y="${y+3}" text-anchor="end">${compactUsd(10**e)}</text>`;}
  const pts=`${L},${fy(loX,sum.p10)} ${xM},${fy(hiX,sum.p10)} ${xM},${fy(hiX,sum.p90)} ${L},${fy(loX,sum.p90)}`;
  const dots=peers.map(p=>`<circle class="sp0" cx="${sx(p.tvl_usd).toFixed(1)}" cy="${sy(p.mcap_usd).toFixed(1)}" r="2.2"><title>${esc(p.name)} · ${compactUsd(p.mcap_usd)}</title></circle>`).join('');
  let foc='';
  if(sel){const px=sx(car.tvlCarried),py=sy(car.condValue),fl=px>(L+xM)/2;foc=ln('sx',px,T,px,yM)+ln('sx',L,py,xM,py)+`<circle class="so" cx="${px}" cy="${py}" r="4"/><text class="slb" x="${px+(fl?-7:7)}" y="${py-5}" text-anchor="${fl?'end':'start'}">${esc(sel.name)}</text>`;}
  const s0=sel?'':ln('s0',L,sy(0.25*10**loX),xM,sy(0.25*10**hiX));
  return`<svg class="svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Log-log TVL versus market cap">${ax}<svg x="${L}" y="${T}" width="${xM-L}" height="${yM-T}" viewBox="${L} ${T} ${xM-L} ${yM-T}"><polygon class="sb" points="${pts}"/>${dots}${ln('sf',L,fy(loX),xM,fy(hiX))}${s0}${foc}</svg><text x="${L}" y="${H-2}">TVL (USD, log scale)</text><text x="${L-5}" y="11" text-anchor="end">Mcap</text></svg><div class="cl"><span class="ld">119 peers</span><span>Huber fit</span><span class="lb">80% peer band</span>${sel?'':'<span class="la">0.25 × TVL starter</span>'}</div>`;
}

function renderCohortBarsSvg(){
  const om=radar.oddsModel,cats=Object.entries(om.categoryRates).sort((a,b)=>(b[1].n-a[1].n)||(a[0]<b[0]?-1:1)).slice(0,5);
  let body='',y=13;
  const bar=(l,r,n,cl)=>{body+=`<text x="0" y="${y}">${esc(l)}</text><rect class="st" x="134" y="${y-7.5}" width="216" height="6.5" rx="2"/><rect class="${cl}" x="134" y="${y-7.5}" width="${(216*(r||0)).toFixed(1)}" height="6.5" rx="2"/><text x="360" y="${y}">${r==null?'—':fmtPct(r,0)} · n ${n}</text>`;y+=13.5;};
  om.ageBuckets.forEach(b=>bar(b.label,b.rate,b.n,'sage'));y+=5;
  cats.forEach(([k,e])=>bar(k,e.tok/e.n,e.n,'scat'));
  return`<svg class="svg" viewBox="0 0 456 ${Math.ceil(y)}" role="img" aria-label="Observed token prevalence by age and category">${body}</svg><div class="cl"><span class="lb">Listing age</span><span>Top 5 categories (observed token share)</span></div>`;
}

const kv=ps=>`<dl class="kv">${ps.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
const miniTbl=(hs,rs)=>mkTbl('at',hs,rs.map(r=>`<tr>${r.map((c,i)=>i?`<td>${c}</td>`:`<th>${c}</th>`).join('')}</tr>`).join(''));

function renderDetailDrawer(r){
  const e=r.econ,car=Model.computeConditionalValue(r,radar.sizeCurve,st.carry),comps=Model.findNearestPeers(r,radar.fit.universe.valuePeers,3);
  const tiers=Model.computeCapitalTiers(r,radar.params);
  const tierHtml=`<div class="tg">${tiers.map(t=>`<div class="tb"><small>$${fmtInt(t.cap)}</small><b>${fmtUsd(t.net)}</b>${tag(t.verdict)}</div>`).join('')}</div>`;
  const compsTbl=mkTbl('ct',['Closest live peer','Ticker','TVL','Actual cap'],comps.map(c=>`<tr><td>${esc(c.name)}</td><td>${esc(c.symbol)}</td><td>${compactUsd(c.tvl_usd)}</td><td>${compactUsd(c.mcap_usd)}</td></tr>`).join(''));
  const steps=r.steps.map((s,i)=>`<li><span class="sn">${String(i+1).padStart(2,'0')}</span><div><h4>${esc(s.title)}</h4><p>${esc(s.text)}</p><div class="sp"><span>${esc(s.cost)}</span><span>${esc(s.time)}</span></div></div></li>`).join('');
  return`<header class="dtop">${btn('class="xbtn" id="btn-close-drawer" aria-label="Close protocol details"','×')}<div class="kk">Rank #${r.rank} · bootstrap ${r.rank_p10}–${r.rank_p90}</div><h2 id="drawer-title">${esc(r.name)}</h2><p class="dsub">${esc(r.category||'Unclassified')} · ${r.chains.map(esc).join(' / ')}</p><div class="dtags">${badgesHtml(r)}${tag(e.verdict)}<span>Records no token on DefiLlama</span></div></header>`+
    `<div class="dcols"><div class="dp"><section><h3>Valuation waterfall</h3>${kv([['Snapshot TVL',compactUsd(r.tvl_usd)],['Damped 4-week carry',`${car.carryFactor.toFixed(3)}× → ${compactUsd(car.tvlCarried)}`],['Huber conditional value',compactUsd(r.conditional_value_usd)],['12-month launch hazard',fmtPct(r.launch_odds_12m)]])}<p class="mn">Peer F(t) ${fmtPct(r.peer_token_rate)} · Category ${fmtPct(r.catTokenRate)} · Age ${fmtAge(r.age_days)}${car.growthUnreported?' · 7d n/a':''}.</p><div class="vb"><span>Implied launch value<b>${compactUsd(r.implied_value_usd)}</b></span><small>IQR ${compactUsd(r.value_p25_usd)}–${compactUsd(r.value_p75_usd)}<br>80% ${compactUsd(r.value_p10_usd)}–${compactUsd(r.value_p90_usd)}</small></div></section>`+
    `<section><h3>Where ${esc(r.name)} fits</h3>${renderSizeCurveSvg(r)}${compsTbl}</section>`+
    `<section><div class="sh"><h3>Pro-rata farm economics</h3>${tag(e.verdict)}</div><p class="mn">$${fmtInt(st.cap)} on ${esc(e.recommendedChain)} (${e.tier}) · ${e.holdDays}d${e.gasSaved>0?` · Saves ${fmtUsd(e.gasSaved)} vs ETH L1`:''}.</p>${kv([['Gross EV ('+st.airdrop+'% pool)',fmtUsd(e.grossEvUsd)],['Gas / Carry / Friction',`−${fmtUsd(e.gasTotalUsd)} / −${fmtUsd(e.oppCostUsd)} / −${fmtUsd(e.frictionUsd)}`],['Net EV / active hour',`${fmtUsd(e.netEvUsd)} / ${fmtUsd(e.netPerHr)}`],['Break-even capital',e.breakevenCapital==null?'No positive break-even':'$'+fmtInt(e.breakevenCapital)]])}${tierHtml}</section></div>`+
    `<div class="dp"><section><h3>Concrete 6-step farm playbook</h3><p class="mn">Mirrored verbatim in board.json. Gross EV spans 12m; costs span the ${e.holdDays}-day hold window.</p><ol class="steps">${steps}</ol></section></div></div>`;
}

function renderCalibrationView(){
  const a=audit,c=radar.sizeCurve,om=radar.oddsModel,vr=(l,m)=>[l,m.n,`×${m.medErr.toFixed(2)}`,m.rmsle.toFixed(3)];
  const ex=new Map();radar.excludedRows.forEach(p=>{if(!ex.has(p.exclude_reason))ex.set(p.exclude_reason,[]);ex.get(p.exclude_reason).push(p);});
  const sr=(l,arr)=>[l,arr.length,arr.slice(0,3).map(p=>esc(p.name)).join(' · ')];
  const card=(h,n,b,cl='ac')=>`<article class="${cl}"><h2>${h}</h2><p class="mn">${n}</p>${b}</article>`;
  return`<div class="ag">`+
    card('Conditional value validation','Held-out live caps · lower error is better',`${miniTbl(['Split','n','Med err','RMSLE'],[vr('5-fold · Huber',a.cv[0]),vr('5-fold · starter',a.cv[1]),vr('Walk-fwd · Huber',a.walk[0]),vr('Walk-fwd · starter',a.walk[1]),vr('+ raw 7d',a.cv[2]),vr('+ raw age',a.cv[3]),vr('+ log chains',a.cv[4])])}<p class="mn">Walk-fwd trains on oldest ${a.walkTrain} dated peers. All 3 extra raw terms worsen RMSLE, so curve keeps TVL + bounded 7d carry.</p><div class="pf">${a.shuffles} shuffled-cap placebos · med err ×${a.valuePlacebo.medErr.toFixed(2)} · RMSLE p = ${a.valuePlacebo.pValue.toFixed(3)}</div>`)+
    card('Tokenization &amp; 12m hazard',`${om.n} clean non-excluded protocols · higher AUC, lower Brier`,`${miniTbl(['Split','n','AUC','Brier'],[['Stratified 5-fold',a.odds.n,a.odds.auc.toFixed(3),a.odds.brier.toFixed(3)],['Fold base rate',a.odds.n,'—',a.odds.baseBrier.toFixed(3)],['Train <$50M → ≥$50M',a.split.n,a.split.auc.toFixed(3),a.split.brier.toFixed(3)],['Size base rate',a.split.n,'—',a.split.baseBrier.toFixed(3)]])}<p class="mn">Category EB rates &amp; scalers refit inside each fold (excluding CEX/bridge/versioned wrappers). Weibull +1y hazard (4%–85%) discounts legacy holdouts.</p><div class="pf">${a.shuffles} shuffled-label placebos · AUC ${a.oddsPlacebo.auc.toFixed(3)} · p = ${a.oddsPlacebo.pValue.toFixed(3)}</div>`)+
    card('Market cap vs. TVL curve',`ln(cap) = ${c.intercept.toFixed(3)} + ${c.slope.toFixed(3)} × ln(TVL) · ${c.n} non-CEX peers`,renderSizeCurveSvg(null))+
    card('Tokenization by cohort',`Observed token share across ${om.n} clean protocols`,renderCohortBarsSvg())+
    `</div>`+
    card(`${ledger.total}-protocol accounting ledger`,'Mutually exclusive partition of every protocol in snapshot.json.',miniTbl(['Bucket','Count','Examples'],[sr('Ranked · Watchlist',radar.fit.universe.rankedPool.filter(r=>r.tier==='watchlist')),sr('Ranked · Early (<$50M)',radar.fit.universe.rankedPool.filter(r=>r.tier==='early')),sr('Ranked · Parent-linked',radar.fit.universe.rankedPool.filter(r=>r.tier==='off_wl')),sr('Separated · Live token',radar.livePeers),...Array.from(ex.entries(),([k,arr])=>sr('Excluded · '+k,arr)),['Total verified',ledger.total,`${ledger.ranked} ranked + ${ledger.live} live + ${ledger.excluded} excluded`]]),'ac lc');
}

const modalEl=$('tool-modal'),drawerEl=$('detail-drawer');
function openCompareModal(){
  const it=pinned.map(s=>radar.uiRows.find(r=>r.slug===s)).filter(Boolean);if(it.length<2)return;
  const rw=(l,fn)=>[l,...it.map(fn)];
  const rows=[
    rw('Rank [P10–P90]',r=>`#${r.rank} [${r.rank_p10}–${r.rank_p90}]`),
    rw('Tier / Chain',r=>`${TIERS[r.tier]} · ${r.econ.recommendedChain}`),
    rw('TVL / 7d',r=>`${compactUsd(r.tvl_usd)} (${r.change_7d==null?'n/a':(r.change_7d>0?'+':'')+r.change_7d.toFixed(1)+'%'})`),
    rw('Cond. × 12m Odds',r=>`${compactUsd(r.conditional_value_usd)} × ${fmtPct(r.launch_odds_12m)}`),
    rw('Implied Value',r=>`<b>${compactUsd(r.implied_value_usd)}</b>`),
    rw('Gross EV / Gas',r=>`${fmtUsd(r.econ.grossEvUsd)} / −${fmtUsd(r.econ.gasTotalUsd)}`),
    rw('Net EV / Hr',r=>`${fmtUsd(r.farm_net_usd)} (${fmtUsd(r.farm_net_per_hr)}/h)`),
    rw('Break-even Cap',r=>r.econ.breakevenCapital==null?'None':`$${fmtInt(r.econ.breakevenCapital)}`),
    rw('Verdict',r=>tag(r.farm_verdict)),
  ];
  modalEl.innerHTML=`<div class="mh"><h3 id="modal-title">Compare ${it.length} ($${fmtInt(st.cap)} · ${st.airdrop}% pool)</h3>${btn('class="xbtn" data-close-modal="1" aria-label="Close"','×')}</div><div class="mb">${miniTbl(['Metric',...it.map(r=>esc(r.name))],rows)}</div>`;
  if(!modalEl.open)modalEl.showModal();
}

function openCommandPalette(){
  modalEl.innerHTML=`<div class="mh"><h3 id="modal-title">Quick jump &amp; actions</h3>${btn('class="xbtn" data-close-modal="1" aria-label="Close"','×')}</div><div class="mb"><input id="cmd-q" class="ci" type="search" placeholder="Jump to protocol, view, or Top FARM…" aria-label="Quick search"><ul class="clist" id="cmd-list"></ul></div>`;
  const renderList=q=>{
    const t=q.trim().toLowerCase(),fc=radar.uiRows.filter(r=>r.farm_verdict==='FARM').length;
    const hits=radar.uiRows.filter(r=>!t||`${r.name} ${r.slug} ${r.category} ${r.chains.join(' ')}`.toLowerCase().includes(t)).slice(0,7);
    const li=(a,l,r)=>`<li>${btn(a,`<span>${l}</span><b>${r}</b>`)}</li>`;
    $('cmd-list').innerHTML=li('data-cmd="farm"','Filter: Top FARM picks by Net $/hr',`${fc} rows`)+li('data-cmd="cal"','Open: Model calibration &amp; 758-protocol audit','Tab')+li('data-cmd="csv"','Export: Filtered board as CSV','CSV')+hits.map(r=>li(`data-jump="${esc(r.slug)}"`,`#${r.rank} ${esc(r.name)} (${esc(r.category)})`,`${compactUsd(r.implied_value_usd)} · ${r.farm_verdict}`)).join('');
  };
  renderList('');if(!modalEl.open)modalEl.showModal();
  const inp=$('cmd-q');inp.focus();on(inp,'input',()=>renderList(inp.value));
}

function exportFilteredCsv(){
  const rows=applyFiltersAndSort(radar.uiRows),q=v=>`"${String(v??'').replace(/"/g,'""')}"`;
  const hd='rank,slug,name,tier,category,chain,tvl_usd,change_7d,age_days,cond_usd,odds_12m,implied_usd,verdict,net_ev_usd,net_per_hr';
  const ls=[hd,...rows.map(r=>[r.rank,r.slug,r.name,r.tier,r.category,r.econ.recommendedChain,r.tvl_usd,r.change_7d??'',r.age_days??'',r.conditional_value_usd,r.launch_odds_12m.toFixed(4),r.implied_value_usd,r.farm_verdict,r.farm_net_usd.toFixed(2),r.farm_net_per_hr.toFixed(2)].map(q).join(','))];
  const url=URL.createObjectURL(new Blob([ls.join('\n')],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');
  a.href=url;a.download=`vantage-token-radar-${snapshot.as_of}.csv`;document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
}

function togglePin(slug){
  const i=pinned.indexOf(slug);
  if(i>=0)pinned.splice(i,1);else{if(pinned.length>=3)pinned.shift();pinned.push(slug);}
  const b=$('btn-compare');if(b){b.textContent=`Compare (${pinned.length}/3)`;b.disabled=pinned.length<2;}
  renderTable();
}

function syncDrawerState(){
  const sel=radar.uiRows.find(r=>r.slug===st.detail);
  if(!sel){
    if(drawerEl.open)drawerEl.close();
    drawerEl.innerHTML='';document.body.classList.remove('lock');
    if(focusBack?.isConnected)focusBack.focus({preventScroll:true});
    focusBack=null;return;
  }
  drawerEl.innerHTML=renderDetailDrawer(sel);
  if(!drawerEl.open){focusBack=document.activeElement;drawerEl.showModal();document.body.classList.add('lock');drawerEl.scrollTop=0;$('btn-close-drawer')?.focus({preventScroll:true});}
}
const closeDrawer=()=>{patchState({detail:''});syncDrawerState();};
const renderTable=()=>{const m=$('table-mount');if(m)m.innerHTML=st.tab==='board'?renderBoardTable():renderLivePeersView();};
const renderSpot=()=>{const m=$('spot-mount');if(m)m.innerHTML=renderFarmSpotlight();};
const go=(d,p)=>{patchState(d,p);renderWorkspace();};

function renderWorkspace(){
  const fid=document.activeElement?.id;
  ensureScenario();renderHeroAndLedger();renderKpiStrip();
  const host=$('work-area');
  if(st.tab==='calibration')host.innerHTML=renderCalibrationView();
  else{const p=st.tab==='peers';host.innerHTML=`<div class="card">${p?'':'<div id="spot-mount"></div>'}${renderFilterBar(p)}${p?'':renderWhatIfBar()}<div id="table-mount"></div></div>`;renderSpot();renderTable();}
  if(fid&&$(fid))$(fid).focus({preventScroll:true});
  syncDrawerState();
}

function onHashNavigate(){
  const next=readHash();
  if(st&&Object.keys(DEF).every(k=>k==='detail'||next[k]===st[k])){st=next;syncDrawerState();return;}
  st=next;renderWorkspace();
}

on($('btn-palette'),'click',openCommandPalette);
on($('work-area'),'input',ev=>{
  const el=ev.target;
  if(el.id==='f-query'){patchState({q:el.value});renderTable();}
  else if(['s-cap','s-airdrop','s-carry'].includes(el.id)){
    const k=el.id==='s-cap'?'cap':el.id==='s-airdrop'?'airdrop':'carry';
    patchState({[k]:Number(el.value)});ensureScenario();
    el.nextElementSibling.value=k==='cap'?`$${fmtInt(st.cap)}`:k==='carry'?st.carry.toFixed(2):`${st.airdrop}%`;
    renderKpiStrip();renderSpot();renderTable();
  }
});
on($('work-area'),'change',ev=>{const m={'f-cat':'cat','f-chain':'chain','f-verdict':'verdict'};if(m[ev.target.id]){patchState({[m[ev.target.id]]:ev.target.value});renderTable();}});
on($('work-area'),'click',ev=>{
  const b=ev.target.closest('button'),tr=ev.target.closest('tr[data-slug]');
  if(b?.dataset.pin)togglePin(b.dataset.pin);
  else if(b?.id==='btn-compare')openCompareModal();
  else if(b?.id==='btn-csv')exportFilteredCsv();
  else if(b?.dataset.topfarm)go({tab:'board',tier:'all',verdict:'FARM',sort:'net_hr',dir:-1});
  else if(b?.dataset.sort){const k=b.dataset.sort;patchState({sort:k,dir:st.sort===k?-st.dir:-1});renderTable();document.querySelector(`[data-sort="${k}"]`)?.focus({preventScroll:true});}
  else if(b?.dataset.tier){patchState({tier:b.dataset.tier});document.querySelectorAll('[data-tier]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));renderTable();}
  else if(b?.id==='btn-reset')go({cap:DEF.cap,airdrop:DEF.airdrop,carry:DEF.carry});
  else if(b?.dataset.clear)go({tier:'all',verdict:'all',cat:'',chain:'',q:''});
  else if(tr&&!ev.target.closest('a')){tr.querySelector('a')?.focus();patchState({detail:tr.dataset.slug},true);syncDrawerState();}
});
on(drawerEl,'cancel',ev=>{ev.preventDefault();closeDrawer();});
on(drawerEl,'click',ev=>{if(ev.target.closest('#btn-close-drawer')||(ev.target===drawerEl&&ev.clientX<drawerEl.getBoundingClientRect().left))closeDrawer();});
on(modalEl,'click',ev=>{
  const b=ev.target.closest('button');
  if(b?.dataset.closeModal||ev.target===modalEl)modalEl.close();
  else if(b?.dataset.cmd==='farm'){modalEl.close();go({tab:'board',tier:'all',verdict:'FARM',sort:'net_hr',dir:-1});}
  else if(b?.dataset.cmd==='cal'){modalEl.close();go({tab:'calibration',detail:''});}
  else if(b?.dataset.cmd==='csv'){modalEl.close();exportFilteredCsv();}
  else if(b?.dataset.jump){modalEl.close();go({tab:'board',detail:b.dataset.jump},true);}
});
on(window,'keydown',ev=>{
  if((ev.ctrlKey||ev.metaKey)&&ev.key.toLowerCase()==='k'){ev.preventDefault();openCommandPalette();}
  else if(ev.key==='/'&&!['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName)){ev.preventDefault();$('f-query')?.focus();}
});
on(window,'hashchange',onHashNavigate);
onHashNavigate();
})();
