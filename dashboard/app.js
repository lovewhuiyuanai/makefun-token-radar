// Vantage Token Radar v10 — Offline Obsidian Dark Dashboard & 7-Point Browser-Refit Verifier
(function(){
'use strict';

const {abs,ceil,exp,floor,log,log10,max,min,pow,round}=Math;
const doc=document;
const $=id=>doc.getElementById(id);
const qs=s=>doc.querySelector(s);
const qsa=s=>doc.querySelectorAll(s);
const on=(el,ev,fn)=>el.addEventListener(ev,fn);
const focusEl=el=>el?.focus({preventScroll:true});
const setHtml=(id,h)=>{ const el=$(id); if(el) el.innerHTML=h; };
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const div=(c,b)=>`<div class="${c}">${b}</div>`;
const sp=(c,b)=>`<span class="${c}">${b}</span>`;
const btn=(a,t)=>`<button type="button" ${a}>${t}</button>`;
const ab=(a,t,c='')=>btn(`class="abtn${c}" ${a}`,t);
const sm=t=>`<small>${t}</small>`;
const catOf=r=>esc(r.category||'Other');

const Model=window.VantageModel;
const Input=window.VANTAGE_INPUT;
const workArea=$('work-area');
if(!Model||!Input){ workArea.textContent='Missing snapshot.'; return; }

const {buildFullRadar,scoreScenario,computeConditionalValue:condVal,findNearestPeers,computeCapitalTiers}=Model;
const {snapshot,boardCheck}=Input;
const base=buildFullRadar(snapshot,Model.defaults);
const {ledger,audit}=base;
let radar=base, st=null, focusBack=null, scenKey='';

const TIERS={watchlist:'WL',early:'Early',off_wl:'Parent'};
const VIEWS={board:'Pre-token board',peers:'Live-token peers',calibration:'Model & audit'};
const SORTS={
  implied:'implied_value_usd', tvl:'tvl_usd', change_7d:'change_7d', age:'age_days',
  odds:'launch_odds_12m', net_ev:'farm_net_usd', net_hr:'farm_net_per_hr',
};
const DEF={
  tab:'board', tier:'all', verdict:'all', cat:'', chain:'', q:'', sort:'implied', dir:-1, detail:'',
  cap:Model.defaults.capital, airdrop:Model.defaults.airdropPct, carry:Model.defaults.carryExp,
};
const BASE_KEY=`${DEF.cap}|${DEF.airdrop}|${DEF.carry}`;

const fix=(n,d=2)=>n.toFixed(d);
const fix3=n=>fix(n,3);
const fmtInt=n=>round(n).toLocaleString('en-US');
const money=(n,s=false)=>`${n<0?'−$':s&&n>0?'+$':'$'}${fix(abs(n))}`;
const pct=(f,d=1)=>`${fix(100*f,d)}%`;
const fmtAge=d=>d==null?'Unlisted':d<365?`${d}d`:`${fix(d/365,1)}y`;
const tag=(t,k=t)=>sp(`tag tag-${esc(k)}`,esc(t));

function usd(n){
  if(n==null||!Number.isFinite(n)) return '—';
  for(const [d,u] of [[1e9,'B'],[1e6,'M'],[1e3,'K']]){
    if(abs(n)>=d){
      const v=n/d, p=abs(v)>=100?0:abs(v)>=10?1:2;
      return `$${p?fix(v,p):round(v)}${u}`;
    }
  }
  return `$${fmtInt(n)}`;
}

const beOdds=e=>e.breakevenOdds!=null&&e.breakevenOdds<=1?pct(e.breakevenOdds):'>100%';
const beCap=e=>e.breakevenCapital==null?'None':'$'+fmtInt(e.breakevenCapital);
const growthHtml=v=>v==null?sp('cnt','7d n/a'):sp(v<0?'neg':'pos',`${v>0?'+':''}${fix(v,1)}%`);
const badgesHtml=r=>tag(TIERS[r.tier],r.tier)+(r.live_sibling?tag(`Sibling ${r.live_sibling.symbol}`,'sibling'):'')+(r.isLegacyHoldout?tag('Legacy','legacy'):'');

function buildHash(s){
  const q=new URLSearchParams();
  for(const k of Object.keys(DEF)) if(s[k]!==DEF[k]||k==='tab') q.set(k,String(s[k]));
  return q.toString();
}
const hashLink=d=>`#${esc(buildHash({...st,...d}))}`;
const lnk=(c,d,b)=>`<a class="${c}" href="${hashLink(d)}">${b}</a>`;

function readHash(){
  const q0=new URLSearchParams(location.hash.slice(1)), o={...DEF};
  q0.forEach((v,k)=>{ if(Object.hasOwn(o,k)) o[k]=v; });
  if(!VIEWS[o.tab]) o.tab='board';
  if(!['all','watchlist','early','off_wl'].includes(o.tier)) o.tier='all';
  if(!['all','FARM','MARGINAL','SKIP'].includes(o.verdict)) o.verdict='all';
  if(!SORTS[o.sort]) o.sort='implied';
  o.dir=Number(o.dir)===1?1:-1;
  for(const [k,lo,hi] of [['cap',100,5e4],['airdrop',0,25],['carry',0,1]]){ const n=Number(o[k]); o[k]=Number.isFinite(n)?max(lo,min(hi,n)):DEF[k]; }
  return o;
}

function patchState(delta,push=false){
  st={...st,...delta}; const h=`#${buildHash(st)}`;
  if(h!==location.hash) history[push?'pushState':'replaceState'](null,'',h);
  const nav=$('view-tabs'); if(nav) for(const a of nav.children) a.hash=buildHash({...st,tab:a.dataset.tab,detail:''});
}

// 7-point live browser self-check: refit, $0 diff, monotonicity, WL, 758 ledger, 0 live overlap, 1,584-step receipts.
function verifyBrowserRefit(r,ck){
  const bySlug=new Map(r.boardRows.map(x=>[x.slug,x])), liveSet=new Set(r.livePeers.map(p=>p.slug));
  let matched=0, maxUsd=0, mono=true, overlap=0, maxC=0, maxM=0, steps=0;
  for(const [sl,rk,v] of ck.rows){
    const f=bySlug.get(sl); if(!f) continue;
    maxUsd=max(maxUsd,abs(v-f.implied_value_usd));
    if(f.rank===rk&&f.implied_value_usd===v) matched++;
  }
  r.uiRows.forEach((row,i)=>{
    if(i&&r.uiRows[i-1].implied_value_usd<row.implied_value_usd) mono=false;
    if(liveSet.has(row.slug)) overlap++;
    maxC=max(maxC,abs(row.steps.reduce((s,x)=>s+x.costCents,0)-row.econ.totalCostCents));
    maxM=max(maxM,abs(row.steps.reduce((s,x)=>s+x.activeMin,0)-row.econ.totalMinutes));
    steps+=row.steps.length;
  });
  const wl=snapshot.watchlist.filter(s=>bySlug.has(s)).length, tot=ledger.ranked+ledger.live+ledger.excluded;
  const checks=[
    [`${matched}/${ck.count} refit`,matched===ck.count&&bySlug.size===ck.count],
    [`$${fmtInt(maxUsd)} diff`,maxUsd===0], [`1..${ck.count} monotonic`,mono],
    [`${wl}/${ck.watchlist_count} WL`,wl===ck.watchlist_count], [`${tot}/${snapshot.protocols.length} ledger`,tot===snapshot.protocols.length],
    [`${overlap} live overlap`,overlap===0], [`${fmtInt(steps)} steps ${maxC}¢/${maxM}m`,maxC===0&&maxM===0],
  ];
  const pass=checks.filter(c=>c[1]).length, ok=pass===checks.length, s=sp('vs','·');
  const html=div(`vbar${ok?'':' err'}`,`${sp('vmk',ok?'✓':'!')}<span>${pass}/7 checks ${s} ${matched}/${ck.count} refit ($${fmtInt(maxUsd)} diff) ${s} ${wl}/${ck.watchlist_count} WL ${s} ${tot} ledger ${s} ${fmtInt(steps)} steps ${maxC}¢ diff</span>`);
  return {ok,checks,html};
}
const integrity=verifyBrowserRefit(base,boardCheck);

function ensureScenario(){
  const key=`${st.cap}|${st.airdrop}|${st.carry}`;
  if(scenKey===key) return;
  radar=key===BASE_KEY?base:scoreScenario(snapshot,{capital:st.cap,airdropPct:st.airdrop,carryExp:st.carry},base.fit);
  scenKey=key;
}

function renderHeader(){
  const title=st.tab==='board'?'Pre-token radar':st.tab==='calibration'?'Model calibration & audit':VIEWS[st.tab];
  const cnts={board:ledger.ranked,peers:ledger.live,calibration:ledger.total};
  setHtml('page-head',div('hrow',div('hl',`<h1>${title}</h1>${integrity.html}`)+sp('ed',`AS OF ${esc(snapshot.as_of)}`)));
  setHtml('view-tabs',Object.entries(VIEWS).map(([k,l])=>`<a data-tab="${k}"${st.tab===k?' aria-current="page"':''} href="${hashLink({tab:k,detail:''})}">${esc(l)} (${cnts[k]})</a>`).join(''));
  $('snap-date').textContent=snapshot.as_of;
}

function renderKpis(){
  const el=$('kpi-strip'); if(st.tab==='calibration'){ el.hidden=true; el.innerHTML=''; return; }
  el.hidden=false;
  const vc={FARM:0,MARGINAL:0,SKIP:0}; radar.uiRows.forEach(r=>{ vc[r.econ.verdict]++; });
  const fp=fix(100*vc.FARM/ledger.ranked,1), mp=fix(100*(vc.FARM+vc.MARGINAL)/ledger.ranked,1);
  const lr=fix(100*ledger.ranked/ledger.total,1), ll=fix(100*(ledger.ranked+ledger.live)/ledger.total,1);
  const kc=(k,v,m)=>`<article class="kc">${div('kk',k)}${div('kv0',v)}<small class="km">${m}</small></article>`;
  el.innerHTML=
    kc(`${ledger.total}-protocol ledger`,`${ledger.ranked} <span>ranked</span><span class="lm" style="--lr:${lr}%;--ll:${ll}%"></span>`,`${ledger.watchlist}/${snapshot.watchlist.length} WL · ${ledger.early} early · ${ledger.off_wl} parent · ${ledger.live} live · ${ledger.excluded} excl.`)+
    kc('Issuer value model',`×${fix(audit.cv[0].medErr)} <span>5-fold</span>`,`WF ×${fix(audit.walk[0].medErr)} vs ×${fix(audit.walk[1].medErr)} · RMSLE ${fix3(audit.cv[0].rmsle)} · n ${radar.sizeCurve.n} · p ${fix3(audit.valuePlacebo.pValue)}`)+
    kc('12m launch odds',`${fix3(audit.odds.auc)} <span>5-fold AUC</span>`,`≥$50M ${fix3(audit.split.auc)} · Brier ${fix3(audit.split.brier)} · ECE ${fix3(audit.odds.ece)} · n ${audit.odds.n}`)+
    kc('Pro-rata farming',`${vc.FARM} <span>farm</span><span class="vm" style="--vf:${fp}%;--vm:${mp}%"></span>`,`${vc.MARGINAL} marginal · ${vc.SKIP} skip · $${fmtInt(st.cap)} / ${st.airdrop}%`);
}

const isFiltered=()=>st.tier!=='all'||st.verdict!=='all'||Boolean(st.cat||st.chain||st.q.trim());

function renderFilterStrip(rows){
  const top=fn=>rows.slice().sort(fn)[0];
  const ps=[];
  const add=(role,r,val)=>{ if(r&&!ps.some(x=>x.r.slug===r.slug)) ps.push({role,r,val}); };
  add('Top $/hr',top((a,b)=>b.farm_net_per_hr-a.farm_net_per_hr),r=>`${money(r.farm_net_per_hr,true)}/h`);
  add('Top Net EV',top((a,b)=>b.farm_net_usd-a.farm_net_usd),r=>money(r.farm_net_usd,true));
  add('Top Implied',top((a,b)=>b.implied_value_usd-a.implied_value_usd),r=>usd(r.implied_value_usd));
  for(const r of rows) if(ps.length<3) add(`#${r.rank} pick`,r,x=>`${money(x.farm_net_per_hr,true)}/h`);
  const desc=[st.verdict!=='all'?st.verdict:'',st.tier!=='all'?TIERS[st.tier]:'',st.cat,st.chain,st.q?`"${st.q}"`:''].filter(Boolean).join(' · ');
  const cards=ps.map(({role,r,val})=>{
    const e=r.econ;
    return lnk('box fc',{detail:r.slug},
      div('fc-top',sp('fc-role',role)+sp('fc-val',val(r)))+
      `<b>${esc(r.name)}</b>`+
      sm(`${catOf(r)} · ${esc(e.recommendedChain)} (${e.tier})`)+
      sm(`12m ${money(e.netEvUsd,true)} (${money(e.netPerHr,true)}/h) · ${usd(r.implied_value_usd)}`)+
      sm(`${e.holdDays}d ${money(e.windowNetUsd,true)} (${pct(e.windowOdds)}) · BE ${beCap(e)}/${beOdds(e)}`)
    );
  }).join('');
  return div('card fstrip',
    div('fhead',
      `<strong>Filtered: ${esc(desc)}</strong>`+
      sp('cnt',`${rows.length}/${ledger.ranked} · $${fmtInt(st.cap)} · ${st.airdrop}% · ${st.sort} ${st.dir===1?'↑':'↓'}`)+
      div('tact',btn('class="sall" data-x="1"','Clear'))
    )+(ps.length?div('fgrid',cards):'')
  );
}

function renderCoverBanner(){
  if(isFiltered()) return renderFilterStrip(filterAndSort(radar.uiRows));
  const c=radar.sizeCurve;
  const fs=radar.uiRows.filter(r=>r.farm_verdict==='FARM').sort((a,b)=>b.farm_net_per_hr-a.farm_net_per_hr);
  const chips=fs.slice(0,4).map(r=>lnk('box fchip',{detail:r.slug},`<b>${esc(r.name)}</b><i>${money(r.econ.netEvUsd,true)} · ${money(r.econ.netPerHr)}/h</i>`)).join('');
  const r1=div('fqr',
    div('fmath',`${sp('fbadge','Formula')}<span>implied = P(12m) × ${esc(c.formulaText)}</span>`)+
    div('tact',btn('class="sall" data-tf="1"',`All ${fs.length} FARM →`))
  );
  return div('card fquick',r1+div('fqr',sp('fql',`Top FARM ($${fmtInt(st.cap)})`)+div('fchips',chips||sp('mn','No FARM'))));
}

const opt=(v,l,s)=>`<option value="${esc(v)}"${v===s?' selected':''}>${esc(l)}</option>`;
const selEl=(id,arr,v,all)=>`<select id="${id}">${(all?opt('',all,v):'')+arr.map(x=>opt(x,x==='all'?'All verdicts':x,v)).join('')}</select>`;

function renderFilterBar(isP){
  const src=isP?radar.livePeers:radar.uiRows;
  const cats=[...new Set(src.map(p=>p.category).filter(Boolean))].sort();
  const chs=[...new Set(src.flatMap(p=>p.chains||[]))].sort();
  const tier=isP?'':div('tgrp','all|All,watchlist|Watchlist,early|Early,off_wl|Parent'.split(',').map(x=>{
    const [k,l]=x.split('|');
    return btn(`data-t="${k}" aria-pressed="${st.tier===k}"`,l);
  }).join(''));
  const act=isP?'':div('tact',ab('id="btn-csv"','Export CSV'));
  return div('tbar',
    div('sbox',`<span>⌕</span><input id="f-query" type="search" placeholder="Search…" value="${esc(st.q)}">`)+
    tier+selEl('f-cat',cats,st.cat,'All categories')+selEl('f-chain',chs,st.chain,'All chains')+
    (isP?'':selEl('f-verdict',['all','FARM','MARGINAL','SKIP'],st.verdict))+act
  );
}

function renderWhatIfBar(){
  const sl=(id,l,lo,hi,s0,v,t)=>`<label class="sl"><span>${l}</span><input id="${id}" type="range" min="${lo}" max="${hi}" step="${s0}" value="${v}"><output for="${id}">${t}</output></label>`;
  return div('wbar',
    sp('wl','What-if')+
    sl('s-cap','Capital',250,5e4,250,st.cap,'$'+fmtInt(st.cap))+
    sl('s-airdrop','Pool',1,25,.5,st.airdrop,st.airdrop+'%')+
    sl('s-carry','7d carry',0,1,.05,st.carry,fix(st.carry))+
    '<span id="row-cnt" class="cnt"></span>'+
    btn('id="btn-reset" class="rst"','Reset')
  );
}

const hay=p=>`${p.name} ${p.slug} ${p.category} ${p.symbol} ${(p.chains||[]).join(' ')}`.toLowerCase();
const matchRow=p=>(!st.cat||p.category===st.cat)&&(!st.chain||(p.chains||[]).includes(st.chain))&&(!st.q||hay(p).includes(st.q.trim().toLowerCase()));

function filterAndSort(rows){
  const f=SORTS[st.sort];
  return rows.filter(r=>matchRow(r)&&(st.tier==='all'||r.tier===st.tier)&&(st.verdict==='all'||r.farm_verdict===st.verdict))
    .sort((a,b)=>((a[f]===null)-(b[f]===null))||((a[f]-b[f])*st.dir)||(a.slug<b.slug?-1:a.slug>b.slug?1:0));
}

const sortBtn=(k,l)=>btn(`class="sbtn${st.sort===k?' on':''}" data-s="${k}"`,`${l} ${st.sort===k?(st.dir===1?'↑':'↓'):'↕'}`);
const mkTbl=(cl,hs,b)=>div('tw',`<table${cl?` class="${cl}"`:''}><thead><tr>${hs.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${b}</tbody></table>`);
const trCells=(cs,a='')=>`<tr${a}>${cs.map(c=>`<td>${c}</td>`).join('')}</tr>`;
const emptyHtml=n=>n?'':div('empty',`<b>No matches</b>${btn('data-x="1"','Clear')}`);

function renderBoardTable(){
  const rows=filterAndSort(radar.uiRows), maxVal=radar.uiRows[0].implied_value_usd||1, rc=$('row-cnt');
  if(rc) rc.textContent=`${rows.length}/${ledger.ranked} pre-token${radar===base?'':' · What-if'}`;
  const body=rows.map(r=>{
    const s=esc(r.slug), iv=r.implied_value_usd, e=r.econ;
    return trCells([
      `${sp('rk',`<b>${String(r.rank).padStart(2,'0')}</b>`)}${sm(`${r.rank_p10}–${r.rank_p90}`)}`,
      `${lnk('plink',{detail:r.slug},esc(r.name))}${sm(`${catOf(r)} · ${esc(e.recommendedChain)}${sp('br',badgesHtml(r))}`)}`,
      `<b>${usd(r.tvl_usd)}</b>${sm(growthHtml(r.change_7d))}`, fmtAge(r.age_days),
      `${usd(r.conditional_value_usd)}${sm(`× ${pct(r.launch_odds_12m)}`)}`,
      `${sp('imp',`<b>${usd(iv)}</b>`)}${sp('vt',`<i style="width:${max(3,round(100*iv/maxVal))}%"></i>`)}${sm(`IQR ${usd(r.value_p25_usd)}–${usd(r.value_p75_usd)}`)}`,
      `${tag(e.verdict)}${sm(`${money(e.netEvUsd,true)} · ${money(e.netPerHr)}/h`)}`,
    ],` data-slug="${s}"${e.verdict==='FARM'?' class="is-farm"':''}`);
  }).join('');
  return mkTbl('rtbl',['Rank'+sm('P10–P90'),'Protocol',`${sortBtn('tvl','TVL')} / ${sortBtn('change_7d','7d')}`,sortBtn('age','Age'),`Cond. × ${sortBtn('odds','12m odds')}`,sortBtn('implied','Implied value'),`${sortBtn('net_ev','Net EV')} / ${sortBtn('net_hr','Hr')}`],body)+emptyHtml(rows.length);
}

function renderLivePeersTable(){
  const rows=radar.livePeers.filter(matchRow).sort((a,b)=>((b.mcap_usd??-1)-(a.mcap_usd??-1))||(a.slug<b.slug?-1:1)), c=radar.sizeCurve;
  const body=rows.map(p=>trCells([`<b>${esc(p.name)}</b>`,catOf(p),esc(p.symbol||'—'),usd(p.tvl_usd),growthHtml(p.change_7d),usd(p.mcap_usd),usd(condVal(p,c,0).condValue),p.mcap_usd==null?'—':fix3(p.mcap_usd/p.tvl_usd)+'×'])).join('');
  return div('tblbar',`<strong>Live-token protocols</strong>${sp('cnt',`${rows.length}/${ledger.live} live · ${c.n} issuers`)}`)+
    mkTbl('',['Protocol','Category','Symbol','TVL','7d','Mcap','Pred.','Mcap/TVL'],body)+emptyHtml(rows.length);
}

function renderCurveSvg(sel,hOv,wOv){
  const c=radar.sizeCurve, peers=radar.fit.universe.valuePeers, sum=c.peersSummary, car=sel?condVal(sel,c,st.carry):null;
  const W=wOv||610, H=hOv||(sel?100:154), L=50, T=18, w=W-64, h=H-42, xM=L+w, yM=T+h, box=`x="${L}" y="${T}" width="${w}" height="${h}"`;
  const loX=6, hiX=ceil(log10(max(sum.maxTvl,car?car.tvlCarried:1))), x0=10**loX, x1=10**hiX;
  const caps=peers.map(p=>p.mcap_usd), loY=floor(log10(min(...caps))), hiY=ceil(log10(max(...caps)));
  const sx=v=>L+(log10(v)-loX)/(hiX-loX)*w, sy=v=>yM-(log10(v)-loY)/(hiY-loY)*h, pt=(a,b)=>`${fix(sx(a),1)},${fix(sy(b),1)}`;
  const pred=(tvl,old,off=0)=>exp(c.intercept+c.slope*log(old||!c.pivot||tvl<=c.pivot?tvl:c.pivot*pow(tvl/c.pivot,c.d??.5))+(c.ageCoef||0)*old+off);
  const ln=(cl,a,b,d,e)=>`<line class="${cl}" x1="${a}" y1="${b}" x2="${d}" y2="${e}"/>`, tx=(x,y,t,a='')=>`<text x="${x}" y="${y}"${a?` text-anchor="${a}"`:''}>${t}</text>`;
  let ax='', mk='';
  for(let e=loX;e<=hiX;e++){ const x=sx(10**e); ax+=ln('sg',x,T,x,yM)+tx(x,yM+10,usd(10**e),e===loX?'start':e===hiX?'end':'middle'); }
  for(let e=loY;e<=hiY;e+=2){ const y=sy(10**e); ax+=ln('sg',L,y,xM,y)+tx(L-5,y+3,usd(10**e),'end'); }
  const band=`${pt(x0,pred(x0,1,sum.p10))} ${pt(x1,pred(x1,1,sum.p10))} ${pt(x1,pred(x1,1,sum.p90))} ${pt(x0,pred(x0,1,sum.p90))}`;
  const young=[x0,c.pivot,x1].map(t=>pt(t,pred(t,0))).join(' '), dots=peers.map(p=>`<circle class="sp0" cx="${fix(sx(p.tvl_usd),1)}" cy="${fix(sy(p.mcap_usd),1)}" r="2.3"/>`).join('');
  if(sel){ const px=sx(car.tvlCarried), py=sy(car.condValue), fl=px>(L+xM)/2; mk=ln('sx',px,T,px,yM)+ln('sx',L,py,xM,py)+`<circle class="so" cx="${px}" cy="${py}" r="4.2"/><text class="slb" x="${px+(fl?-7:7)}" y="${py-5}" text-anchor="${fl?'end':'start'}">${esc(sel.name)}</text>`; }
  return `<svg class="svg" viewBox="0 0 ${W} ${H}"><rect class="sbg" ${box} rx="3"/>${ax}<svg ${box} viewBox="${L} ${T} ${w} ${h}"><polygon class="sb" points="${band}"/>${dots}${ln('sf',L,sy(pred(x0,1)),xM,sy(pred(x1,1)))}<polyline class="sy" points="${young}"/>${sel?'':ln('s0',L,sy(.25*x0),xM,sy(.25*x1))}${mk}</svg>${tx(L+w/2,H-2,'TVL (USD, log)','middle')}${tx(L+2,11,'Mcap (USD, log)')}</svg>`+
    div('cl',`${sp('ld',`${c.n} issuers`)}<span>≥2y fit</span>${sp('ly','<2y fit')}${sp('lb','80% band')}${sel?'':sp('la','0.25× starter')}`);
}

function renderCohortSvg(){
  const om=radar.oddsModel, cats=Object.entries(om.categoryRates).sort((a,b)=>(b[1].n-a[1].n)||(a[0]<b[0]?-1:1)).slice(0,5);
  let b='', y=11;
  const bar=(l,r,n,cl)=>{ const ry=y-7; b+=`<text x="0" y="${y}">${esc(l)}</text><rect class="st" x="108" y="${ry}" width="420" height="6.5" rx="2"/><rect class="${cl}" x="108" y="${ry}" width="${fix(420*(r||0),1)}" height="6.5" rx="2"/><text x="538" y="${y}">${r==null?'—':pct(r,0)} · n ${n}</text>`; y+=11.8; };
  om.ageBuckets.forEach(x=>bar(x.label,x.rate,x.n,'sage')); y+=4;
  cats.forEach(([k,e])=>bar(k,e.tok/e.n,e.n,'scat'));
  return `<svg class="svg" viewBox="0 0 610 ${ceil(y)}" preserveAspectRatio="xMinYMid meet">${b}</svg>${div('cl',`${sp('lb','Age')}<span>Top 5 categories</span>`)}`;
}

const kv=a=>`<dl class="kv">${a.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
const mTbl=(hs,rs,cl='at')=>mkTbl(cl,hs,rs.map(r=>`<tr>${r.map((c,i)=>i?`<td>${c}</td>`:`<th>${c}</th>`).join('')}</tr>`).join(''));
const sec=(h,b)=>`<section>${h}${b}</section>`;

function renderDetailDrawer(r){
  const e=r.econ, c=radar.sizeCurve, car=condVal(r,c,st.carry);
  const comps=findNearestPeers(r,radar.fit.universe.valuePeers,3);
  const old=r.age_days===null||r.age_days>=730;
  const tiers=div('tg',computeCapitalTiers(r,radar.params).map(t=>
    div('box tb',`${sm('$'+fmtInt(t.cap))}<b>${money(t.net,true)}</b>${tag(t.verdict)}`)
  ).join(''));
  const hz=div('hz',
    div(`box hz-box${e.netEvUsd>=5?' ok':''}`,
      `${sm(`12m lock-in (${e.holdDays}d)`)}<b class="${e.netEvUsd<0?'neg':'pos'}">${money(e.netEvUsd,true)} · ${money(e.netPerHr)}/h</b>${sm(`12m odds ${pct(r.launch_odds_12m)}`)}`
    )+
    div('box hz-box',
      `${sm(`${e.holdDays}d hold`)}<b class="${e.windowNetUsd<0?'neg':'pos'}">${money(e.windowNetUsd,true)} (${pct(e.windowOdds)})</b>${sm(`Pos > ${beOdds(e)}`)}`
    )
  );
  const ct=mkTbl('ct',['Issuer','Ticker','TVL','Mcap'],comps.map(p=>trCells([esc(p.name),esc(p.symbol),usd(p.tvl_usd),usd(p.mcap_usd)])).join(''));
  const sumC=r.steps.reduce((s,x)=>s+x.costCents,0), sumM=r.steps.reduce((s,x)=>s+x.activeMin,0);
  const steps=r.steps.map((s,i)=>
    `<li>${sp('sn',String(i+1).padStart(2,'0'))}<div><h4>${esc(s.title)}</h4><p>${esc(s.text)}</p>${div('sp',`<span>${esc(s.cost)}</span><span>${esc(s.time)}</span>`)}</div></li>`
  ).join('');
  const eq=`exp(${fix3(c.intercept)}+${fix3(c.slope)}·ln ${usd(car.effectiveTvl)}${old?`−${fix3(abs(c.ageCoef))}`:''}) = ${usd(r.conditional_value_usd)} × ${pct(r.launch_odds_12m)} = ${usd(r.implied_value_usd)}`;

  return `<header class="dtop">${btn('class="xbtn" id="btn-close-drawer"','×')}${div('kk',`Rank #${r.rank} · boot ${r.rank_p10}–${r.rank_p90}`)}<h2 id="drawer-title">${esc(r.name)}</h2><p class="dsub">${catOf(r)} · ${r.chains.map(esc).join(' / ')}</p>${div('dtags',`${badgesHtml(r)}${tag(e.verdict)}<span>No token on DefiLlama</span>`)}</header>`+
    div('dcols',
      div('dp',
        sec('<h3>Recomputable valuation</h3>',
          kv([
            ['TVL → carry',`${usd(r.tvl_usd)} × ${fix3(car.carryFactor)} → ${usd(car.tvlCarried)}`],
            ['Eff. X · Regime',`${usd(car.effectiveTvl)} · ${old?'M=1 (≥2y)':'M=0 (<2y)'}`],
            ['Conditional',usd(r.conditional_value_usd)],
            ['12m hazard',pct(r.launch_odds_12m)],
          ])+
          `<p class="mn">${eq}</p>`+
          div('vb',`<span>Implied value<b>${usd(r.implied_value_usd)}</b></span>${sm(`IQR ${usd(r.value_p25_usd)}–${usd(r.value_p75_usd)}<br>80% ${usd(r.value_p10_usd)}–${usd(r.value_p90_usd)}`)}`)
        )+
        sec(`<h3>Where ${esc(r.name)} fits</h3>`,renderCurveSvg(r,126,430)+ct)+
        sec(div('sh',`<h3>Farm economics</h3>${tag(e.verdict)}`),
          `<p class="mn">$${fmtInt(st.cap)} · ${esc(e.recommendedChain)} (${e.tier}) · ${e.holdDays}d${e.gasSaved>0?` · Saves ${money(e.gasSaved)} vs ETH`:''}</p>`+
          kv([
            [`Gross EV (${st.airdrop}%)`,money(e.grossEvUsd)],
            ['Gas/Carry/Fric',`−${money(e.gasTotalUsd)} / −${money(e.oppCostUsd)} / −${money(e.frictionUsd)}`],
            ['Break-even',`${beCap(e)} · ${beOdds(e)}`],
          ])+hz+tiers
        )
      )+
      div('dp',sec('<h3>8-step farm receipt</h3>',
        `<p class="mn">Verbatim in board.json · 0¢/0m reconciled.</p><ol class="steps">${steps}</ol>`+
        div('rfoot',`✓ ${r.steps.length} steps = ${money(sumC/100)} (${abs(sumC-e.totalCostCents)}¢ diff) · ${sumM}m (${e.totalHours.toFixed(2)}h)`)
      ))
    );
}

function renderAuditView(){
  const c=radar.sizeCurve, om=radar.oddsModel, vp=audit.valuePlacebo, op=audit.oddsPlacebo, ex=new Map();
  radar.excludedRows.forEach(p=>{ const k=p.exclude_reason; (ex.get(k)||ex.set(k,[]).get(k)).push(p); });
  const vr=([l,m])=>[l,m.n,`×${fix(m.medErr)}`,fix3(m.rmsle)];
  const or=(l,x,b)=>[l,x.n,b?'—':fix3(x.auc),fix3(b?x.baseBrier:x.brier)];
  const sr=(l,arr)=>[l,arr.length,arr.slice(0,3).map(p=>esc(p.name)).join(' · ')];
  const byT=t=>radar.fit.universe.rankedPool.filter(r=>r.tier===t);
  const card=(h,n,b,cl='card ac')=>`<article class="${cl}"><h2>${h}</h2><p class="mn">${n}</p>${b}</article>`;
  const vR=[
    ['5-fold Huber',audit.cv[0]],['5-fold starter',audit.cv[1]],
    ['WF Huber',audit.walk[0]],['WF starter',audit.walk[1]],
    ['+ raw 7d',audit.cv[2]],['+ raw age',audit.cv[3]],['+ log chains',audit.cv[4]],
  ].map(vr);
  const oR=[
    or('5-fold CV',audit.odds),or('Fold base',audit.odds,1),
    or('<$50M → ≥$50M',audit.split),or('Size base',audit.split,1),
  ];
  const cks=div('ckg',integrity.checks.map(([l,ok])=>sp('cki',`${ok?'✓':'!'} ${esc(l)}`)).join(''));

  return div('ag',
    card('Issuer mcap proxy','Nested 3-fold tune · lower is better',
      mTbl(['Split','n','Med err','RMSLE'],vR)+
      `<p class="mn">WF: oldest ${audit.walkTrain} → newest ${audit.walk[0].n}.</p>`+
      div('pf',`${audit.shuffles} cap placebos · ×${fix(vp.medErr)} · p=${fix3(vp.pValue)}`)
    )+
    card('12m launch hazard',`${om.n} issuers · nested LOO EB · ECE ${fix3(audit.odds.ece)}`,
      mTbl(['Split','n','AUC','Brier'],oR)+
      '<p class="mn">LOO EB + chain breadth refit per fold.</p>'+
      div('pf',`${audit.shuffles} label placebos · AUC ${fix3(op.auc)} · p=${fix3(op.pValue)}`)
    )+
    card('Mcap vs. TVL curve',`${esc(c.formulaText)} · ${c.n} issuers`,renderCurveSvg(null))+
    card('Cohort token rates',`Observed across ${om.n} issuers`,renderCohortSvg())
  )+card(`${ledger.total}-protocol ledger & 7-point self-check`,'Exact partition verified live in-browser.',
    cks+mTbl(['Bucket','Count','Examples'],[
      sr('Ranked · Watchlist',byT('watchlist')),
      sr('Ranked · Early (<$50M)',byT('early')),
      sr('Ranked · Parent',byT('off_wl')),
      sr('Live token',radar.livePeers),
      ...[...ex].map(([k,arr])=>sr('Excl. · '+k,arr)),
      ['Total',ledger.total,`${ledger.ranked} ranked + ${ledger.live} live + ${ledger.excluded} excl.`],
    ]),'card ac lc'
  );
}

const drawer=$('detail-drawer');

function exportBoardCsv(){
  const q=v=>`"${String(v??'').replace(/"/g,'""')}"`, cols='rank,slug,name,tier,category,tvl_usd,change_7d,age_days,implied_value_usd'.split(',');
  const lines=[`${cols.join(',')},chain,odds_12m,verdict,net_ev,net_hr`,...filterAndSort(radar.uiRows).map(r=>[...cols.map(k=>r[k]??''),r.econ.recommendedChain,fix(r.launch_odds_12m,4),r.econ.verdict,fix(r.econ.netEvUsd),fix(r.econ.netPerHr)].map(q).join(','))];
  const u=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/csv'})), a=Object.assign(doc.createElement('a'),{href:u,download:`vantage-radar-${snapshot.as_of}.csv`});
  doc.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(u);
}

const drawTable=()=>setHtml('table-mount',st.tab==='board'?renderBoardTable():renderLivePeersTable());
const drawCover=()=>setHtml('ev-mount',renderCoverBanner());
const updateTable=d=>{ patchState(d); drawCover(); drawTable(); };
const go=(d,p)=>{ patchState(d,p); renderWorkspace(); };
const goFarm=()=>go({tab:'board',tier:'all',verdict:'FARM',sort:'net_hr',dir:-1});

function syncOverlays(){
  const sel=radar.uiRows.find(r=>r.slug===st.detail);
  if(!sel){
    if(drawer.open) drawer.close();
    drawer.innerHTML=''; doc.body.classList.remove('lock');
    if(focusBack?.isConnected) focusEl(focusBack); focusBack=null;
  } else {
    drawer.innerHTML=renderDetailDrawer(sel);
    if(!drawer.open){ focusBack=doc.activeElement; drawer.showModal(); doc.body.classList.add('lock'); drawer.scrollTop=0; focusEl(drawer); }
  }
}

const closeDrawer=()=>{ patchState({detail:''}); syncOverlays(); };

function renderWorkspace(){
  const fid=doc.activeElement?.id; ensureScenario(); renderHeader(); renderKpis();
  const isP=st.tab==='peers';
  if(st.tab==='calibration') workArea.innerHTML=renderAuditView();
  else {
    workArea.innerHTML=`${isP?'':'<div id="ev-mount"></div>'}${div('card',`${renderFilterBar(isP)}${isP?'':renderWhatIfBar()}<div id="table-mount"></div>`)}`;
    if(!isP) drawCover(); drawTable();
  }
  if(fid) focusEl($(fid)); syncOverlays();
}

function onHashChange(){
  const nx=readHash();
  if(st&&Object.keys(DEF).every(k=>k==='detail'||nx[k]===st[k])){ st=nx; syncOverlays(); return; }
  st=nx; renderWorkspace();
}

on(workArea,'input',ev=>{
  const el=ev.target; if(el.id==='f-query') return updateTable({q:el.value});
  const k=({'s-cap':'cap','s-airdrop':'airdrop','s-carry':'carry'})[el.id]; if(!k) return;
  patchState({[k]:Number(el.value)}); ensureScenario();
  el.nextElementSibling.value=k==='cap'?`$${fmtInt(st.cap)}`:k==='carry'?fix(st.carry):`${st.airdrop}%`;
  renderKpis(); drawCover(); drawTable();
});
on(workArea,'change',ev=>{ const k=({'f-cat':'cat','f-chain':'chain','f-verdict':'verdict'})[ev.target.id]; if(k) updateTable({[k]:ev.target.value}); });
on(workArea,'click',ev=>{
  const b=ev.target.closest('button'), d=b?.dataset, tr=ev.target.closest('tr[data-slug]');
  if(b?.id==='btn-csv') exportBoardCsv();
  else if(d?.tf) goFarm();
  else if(d?.s){ updateTable({sort:d.s,dir:st.sort===d.s?-st.dir:-1}); focusEl(qs(`[data-s="${d.s}"]`)); }
  else if(d?.t){ qsa('[data-t]').forEach(x=>x.setAttribute('aria-pressed',String(x===b))); updateTable({tier:d.t}); }
  else if(b?.id==='btn-reset') go({cap:DEF.cap,airdrop:DEF.airdrop,carry:DEF.carry});
  else if(d?.x) go({...DEF,tab:'board'});
  else if(tr&&!ev.target.closest('a')){ tr.querySelector('a')?.focus(); patchState({detail:tr.dataset.slug},true); syncOverlays(); }
});
on(drawer,'cancel',e=>{ e.preventDefault(); closeDrawer(); });
on(drawer,'click',e=>{ if(e.target.closest('#btn-close-drawer')||(e.target===drawer&&e.clientX<drawer.getBoundingClientRect().left)) closeDrawer(); });
on(window,'keydown',e=>{ if(e.key==='/'&&!/INPUT|SELECT|TEXTAREA/.test(doc.activeElement?.tagName||'')){ e.preventDefault(); $('f-query')?.focus(); } });
on(window,'hashchange',onHashChange);
onHashChange();
})();
