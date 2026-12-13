// Vantage Token Radar v7 — Offline Obsidian Dark Dashboard & Browser-Refit Verifier
(function(){
'use strict';
const {abs,ceil,exp,floor,log,log10,max,min,round,sqrt}=Math,D=document;
const $=id=>D.getElementById(id),q=s=>D.querySelector(s),on=(el,ev,fn)=>el.addEventListener(ev,fn);
const focusEl=el=>el?.focus({preventScroll:true}),setHtml=(id,h)=>{const el=$(id);if(el)el.innerHTML=h;};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn=(a,t)=>`<button type="button" ${a}>${t}</button>`,sm=t=>`<small>${t}</small>`,cat=r=>esc(r.category||'Other');
const div=(c,b)=>`<div class="${c}">${b}</div>`,sp=(c,b)=>`<span class="${c}">${b}</span>`;
const lnk=(c,d,b)=>`<a class="${c}" href="${hashLink(d)}">${b}</a>`,ab=(a,t,c='')=>btn(`class="abtn${c}" ${a}`,t);

const Model=window.VantageModel,Input=window.VANTAGE_INPUT,workArea=$('work-area');
if(!Model||!Input){workArea.textContent='Missing snapshot.';return;}

const {buildFullRadar,scoreScenario,computeConditionalValue:condVal,findNearestPeers,computeCapitalTiers}=Model;
const {snapshot,boardCheck}=Input,base=buildFullRadar(snapshot,Model.defaults),{ledger,audit}=base;
let radar=base,st=null,focusBack=null,scenKey='';
const pinned=[],TIERS={watchlist:'WL',early:'Early',off_wl:'Parent'};
const VIEWS={board:'Pre-token board',peers:'Live-token peers',calibration:'Model & audit'};
const SORTS={implied:'implied_value_usd',tvl:'tvl_usd',change_7d:'change_7d',age:'age_days',odds:'launch_odds_12m',net_ev:'farm_net_usd',net_hr:'farm_net_per_hr'};
const DEF={tab:'board',tier:'all',verdict:'all',cat:'',chain:'',q:'',sort:'implied',dir:-1,detail:'',compare:'',ev:0,cap:Model.defaults.capital,airdrop:Model.defaults.airdropPct,carry:Model.defaults.carryExp};
const BASE_KEY=`${DEF.cap}|${DEF.airdrop}|${DEF.carry}`;

const fx=(n,d=2)=>n.toFixed(d),f3=n=>fx(n,3),I=n=>round(n).toLocaleString('en-US');
const F=(n,p=0)=>`${n<0?'−$':p&&n>0?'+$':'$'}${fx(abs(n))}`,P=(f,d=1)=>`${fx(100*f,d)}%`;
const fmtAge=d=>d==null?'Unlisted':d<365?`${d}d`:`${fx(d/365,1)}y`,tag=(t,k=t)=>sp(`tag tag-${esc(k)}`,esc(t));
function U(n){
  if(n==null||!Number.isFinite(n))return'—';
  for(const[d,u]of[[1e9,'B'],[1e6,'M'],[1e3,'K']])if(abs(n)>=d){const v=n/d,p=abs(v)>=100?0:abs(v)>=10?1:2;return`$${p?fx(v,p):round(v)}${u}`;}
  return`$${I(n)}`;
}
const beOdds=e=>e.breakevenOdds!=null&&e.breakevenOdds<=1?P(e.breakevenOdds):'>100%';
const beCap=e=>e.breakevenCapital==null?'None':'$'+I(e.breakevenCapital);
const growthHtml=v=>v==null?sp('cnt','7d n/a'):sp(v<0?'neg':'pos',`${v>0?'+':''}${fx(v,1)}%`);
const badgesHtml=r=>tag(TIERS[r.tier],r.tier)+(r.live_sibling?tag(`Sibling ${r.live_sibling.symbol}`,'sibling'):'')+(r.isLegacyHoldout?tag('Legacy','legacy'):'');

function makeHash(s){
  const q=new URLSearchParams();
  for(const k of Object.keys(DEF))if(s[k]!==DEF[k]||k==='tab')q.set(k,String(s[k]));
  return q.toString();
}
const hashLink=d=>`#${esc(makeHash({...st,...d}))}`;
function readHash(){
  const q=new URLSearchParams(location.hash.slice(1)),o={...DEF};
  q.forEach((v,k)=>{if(Object.hasOwn(o,k))o[k]=v;});
  if(!VIEWS[o.tab])o.tab='board';
  if(!['all','watchlist','early','off_wl'].includes(o.tier))o.tier='all';
  if(!['all','FARM','MARGINAL','SKIP'].includes(o.verdict))o.verdict='all';
  if(!SORTS[o.sort])o.sort='implied';
  o.dir=Number(o.dir)===1?1:-1;o.ev=Number(o.ev)===1?1:0;
  for(const[k,lo,hi]of[['cap',100,5e4],['airdrop',0,25],['carry',0,1]]){const n=Number(o[k]);o[k]=Number.isFinite(n)?max(lo,min(hi,n)):DEF[k];}
  return o;
}
function patchState(delta,push=false){
  st={...st,...delta};const h=`#${makeHash(st)}`;
  if(h!==location.hash)history[push?'pushState':'replaceState'](null,'',h);
  const nav=$('view-tabs');
  if(nav)for(const a of nav.children)a.hash=makeHash({...st,tab:a.dataset.tab,detail:'',compare:''});
}

function verifyBrowserRefit(r,ck){
  const bySlug=new Map(r.boardRows.map(x=>[x.slug,x]));let m=0,md=0;
  for(const[slug,rank,val]of ck.rows){const f=bySlug.get(slug);if(!f)continue;md=max(md,abs(val-f.implied_value_usd));if(f.rank===rank&&f.implied_value_usd===val)m++;}
  const wl=snapshot.watchlist.filter(s=>bySlug.has(s)).length;
  const ok=m===ck.count&&bySlug.size===ck.count&&wl===ck.watchlist_count&&ledger.total===snapshot.protocols.length;
  return div(`vbar${ok?'':' err'}`,`${sp('vmk',ok?'✓':'!')}<span>${m}/${ck.count} browser-refitted · $${I(md)} diff vs board.json ${sp('vs','·')} ${wl}/${ck.watchlist_count} WL ${sp('vs','·')} ${ledger.total}/${snapshot.protocols.length} ledger</span>`);
}
const integrityHtml=verifyBrowserRefit(base,boardCheck);

function ensureScenario(){
  const key=`${st.cap}|${st.airdrop}|${st.carry}`;if(scenKey===key)return;
  radar=key===BASE_KEY?base:scoreScenario(snapshot,{capital:st.cap,airdropPct:st.airdrop,carryExp:st.carry},base.fit);
  scenKey=key;
}

function renderHeader(){
  const title=st.tab==='board'?'Pre-token radar':st.tab==='calibration'?'Model calibration & audit':VIEWS[st.tab];
  setHtml('page-head',div('hrow',div('hl',`<h1>${title}</h1>${integrityHtml}`)+sp('ed',`AS OF ${esc(snapshot.as_of)}`)));
  setHtml('view-tabs',Object.entries(VIEWS).map(([k,l])=>`<a data-tab="${k}"${st.tab===k?' aria-current="page"':''} href="${hashLink({tab:k,detail:'',compare:''})}">${esc(l)}</a>`).join(''));
  $('snap-date').textContent=snapshot.as_of;
}
function renderKpis(){
  const el=$('kpi-strip');
  if(st.tab==='calibration'){el.hidden=true;el.innerHTML='';return;}
  el.hidden=false;
  const vc={FARM:0,MARGINAL:0,SKIP:0};radar.uiRows.forEach(r=>{vc[r.econ.verdict]++;});
  const fp=fx(100*vc.FARM/ledger.ranked,1),mp=fx(100*(vc.FARM+vc.MARGINAL)/ledger.ranked,1),a=audit;
  const kc=(k,v,m)=>`<article class="kc">${div('kk',k)}${div('kv0',v)}<small class="km">${m}</small></article>`;
  el.innerHTML=
    kc(`${ledger.total}-protocol ledger`,`${ledger.ranked} <span>ranked</span>`,`${ledger.watchlist}/${snapshot.watchlist.length} WL · ${ledger.early} early · ${ledger.off_wl} parent · ${ledger.live} live · ${ledger.excluded} excl.`)+
    kc('Issuer value model',`×${fx(a.cv[0].medErr)} <span>5-fold err</span>`,`starter ×${fx(a.cv[1].medErr)} · RMSLE ${f3(a.cv[0].rmsle)} · n ${radar.sizeCurve.n} · p ${f3(a.valuePlacebo.pValue)}`)+
    kc('12m launch odds',`${f3(a.odds.auc)} <span>5-fold AUC</span>`,`Brier ${f3(a.odds.brier)} vs ${f3(a.odds.baseBrier)} · ≥$50M ${f3(a.split.auc)} · n ${a.odds.n}`)+
    kc('Pro-rata farming',`${vc.FARM} <span>farm</span><span class="vm" style="--vf:${fp}%;--vm:${mp}%"></span>`,`${vc.MARGINAL} marginal · ${vc.SKIP} skip · $${I(st.cap)} / ${st.airdrop}%`);
}

const isFiltered=()=>st.tier!=='all'||st.verdict!=='all'||Boolean(st.cat||st.chain||st.q.trim());
function renderFilterStrip(rows){
  const best=fn=>rows.slice().sort(fn)[0],picks=[];
  const add=(role,r,val)=>{if(r&&!picks.some(x=>x.r.slug===r.slug))picks.push({role,r,val});};
  add('Highest $/hr',best((a,b)=>b.farm_net_per_hr-a.farm_net_per_hr),r=>`${F(r.farm_net_per_hr,1)}/h`);
  add('Highest Net EV',best((a,b)=>b.farm_net_usd-a.farm_net_usd),r=>F(r.farm_net_usd,1));
  add('Highest Implied',best((a,b)=>b.implied_value_usd-a.implied_value_usd),r=>U(r.implied_value_usd));
  for(const r of rows)if(picks.length<3)add(`#${r.rank} pick`,r,x=>`${F(x.farm_net_per_hr,1)}/h`);
  const slugs=picks.map(x=>x.r.slug).join(',');
  const desc=[st.verdict!=='all'?st.verdict:'',st.tier!=='all'?TIERS[st.tier]:'',st.cat,st.chain,st.q?`"${st.q}"`:''].filter(Boolean).join(' · ');
  const cards=picks.map(({role,r,val})=>{
    const e=r.econ;
    return lnk('box fc',{detail:r.slug},div('fc-top',sp('fc-role',role)+sp('fc-val',val(r)))+`<b>${esc(r.name)}</b>`+
      sm(`${esc(r.category)} · ${esc(e.recommendedChain)} (${e.tier})`)+
      sm(`12m: ${F(e.netEvUsd,1)} (${F(e.netPerHr,1)}/h) · Implied ${U(r.implied_value_usd)}`)+
      sm(`${e.holdDays}d: ${F(e.windowNetUsd,1)} (${P(e.windowOdds)}) · BE ${beCap(e)} / ${beOdds(e)}`));
  }).join('');
  return div('card fstrip',div('fhead',`<strong>Filtered view: ${esc(desc)}</strong>${sp('cnt',`${rows.length}/${ledger.ranked} · $${I(st.cap)} · ${st.airdrop}% · ${st.sort} ${st.dir===1?'↑':'↓'}`)}`+
    div('tact',(picks.length>=2?ab(`data-cmp3="${esc(slugs)}"`,'Compare top 3',' sm'):'')+btn('class="sall" data-x="1"','Clear')))+(picks.length?div('fgrid',cards):''));
}

function renderCover(){
  if(isFiltered())return renderFilterStrip(filterAndSort(radar.uiRows));
  const c=radar.sizeCurve,farms=radar.uiRows.filter(r=>r.farm_verdict==='FARM').sort((a,b)=>b.farm_net_per_hr-a.farm_net_per_hr);
  const top4=farms.slice(0,4),top3=top4.slice(0,3).map(r=>r.slug).join(',');
  const chips=top4.map(r=>lnk('box fchip',{detail:r.slug},`<b>${esc(r.name)}</b><i>${F(r.econ.netEvUsd,1)} · ${F(r.econ.netPerHr)}/h</i>`)).join('');
  const row1=div('fqr',div('fmath',`${sp('fbadge','Formula')}<span>implied = P(12m) × ${esc(c.formulaText)}</span>`)+
    div('tact',ab('data-ev="1"',`Curve ${st.ev?'▴':'▾'}`,` sm${st.ev?' on':''}`)+(top4.length>=2?ab(`data-cmp3="${esc(top3)}"`,'Compare top 3',' sm'):'')+btn('class="sall" data-tf="1"',`All ${farms.length} FARM →`)));
  const row2=div('fqr',sp('fql',`Top FARM ($${I(st.cap)})`)+div('fchips',chips||sp('mn','No FARM')));
  const bar=div('card fquick',row1+row2);
  return st.ev?bar+`<article class="card evc">${div('evh',`<h2>Issuer value curve</h2>${sp('mn',`${esc(c.formulaText)} · ${c.n} issuers`)}`)}${renderCurveSvg(null,138,650)}</article>`:bar;
}

const opt=(v,l,s)=>`<option value="${esc(v)}"${v===s?' selected':''}>${esc(l)}</option>`;
const selEl=(id,arr,v,all)=>`<select id="${id}">${(all?opt('',all,v):'')+arr.map(x=>opt(x,x==='all'?'All verdicts':x,v)).join('')}</select>`;
function renderFilterBar(isPeers){
  const src=isPeers?radar.livePeers:radar.uiRows,cats=[...new Set(src.map(p=>p.category).filter(Boolean))].sort(),chains=[...new Set(src.flatMap(p=>p.chains||[]))].sort();
  const tier=isPeers?'':div('tgrp',['all|All','watchlist|Watchlist','early|Early','off_wl|Parent'].map(x=>{const[k,l]=x.split('|');return btn(`data-t="${k}" aria-pressed="${st.tier===k}"`,l);}).join(''));
  const act=isPeers?'':div('tact',ab(`id="btn-compare"${pinned.length<2?' disabled':''}`,`Compare (${pinned.length}/3)`)+ab('id="btn-csv"','Export CSV'));
  return div('tbar',`${div('sbox',`<span>⌕</span><input id="f-query" type="search" placeholder="Search…" value="${esc(st.q)}">`)}${tier}${selEl('f-cat',cats,st.cat,'All categories')}${selEl('f-chain',chains,st.chain,'All chains')}${isPeers?'':selEl('f-verdict',['all','FARM','MARGINAL','SKIP'],st.verdict)}${act}`);
}
function renderWhatIfBar(){
  const sl=(id,l,lo,hi,step,v,t)=>`<label class="sl"><span>${l}</span><input id="${id}" type="range" min="${lo}" max="${hi}" step="${step}" value="${v}"><output for="${id}">${t}</output></label>`;
  return div('wbar',`${sp('wl','What-if')}${sl('s-cap','Capital',250,5e4,250,st.cap,'$'+I(st.cap))}${sl('s-airdrop','Pool',1,25,.5,st.airdrop,st.airdrop+'%')}${sl('s-carry','7d carry',0,1,.05,st.carry,fx(st.carry))}<span id="row-cnt" class="cnt"></span>${btn('id="btn-reset" class="rst"','Reset')}`);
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
const trCells=cs=>`<tr>${cs.map(c=>`<td>${c}</td>`).join('')}</tr>`,emptyHtml=n=>n?'':div('empty',`<b>No matches</b>${btn('data-x="1"','Clear')}`);

function renderBoard(){
  const rows=filterAndSort(radar.uiRows),maxVal=radar.uiRows[0].implied_value_usd||1,rc=$('row-cnt');
  if(rc)rc.textContent=`${rows.length}/${ledger.ranked} pre-token${radar===base?'':' · What-if active'}`;
  const body=rows.map(r=>{
    const p=pinned.includes(r.slug),s=esc(r.slug),iv=r.implied_value_usd,e=r.econ;
    return `<tr data-slug="${s}"><td>${btn(`class="pin" data-p="${s}" aria-pressed="${p}"`,p?'✓':'+')}</td><td class="rk"><b>${String(r.rank).padStart(2,'0')}</b>${sm(`${r.rank_p10}–${r.rank_p90}`)}</td><td>${lnk('plink',{detail:r.slug},esc(r.name))}${sm(`${cat(r)} · ${esc(e.recommendedChain)}${sp('br',badgesHtml(r))}`)}</td><td><b>${U(r.tvl_usd)}</b>${sm(growthHtml(r.change_7d))}</td><td>${fmtAge(r.age_days)}</td><td>${U(r.conditional_value_usd)}${sm(`× ${P(r.launch_odds_12m)}`)}</td><td class="imp"><b>${U(iv)}</b>${sp('vt',`<i style="width:${max(3,round(100*iv/maxVal))}%"></i>`)}${sm(`IQR ${U(r.value_p25_usd)}–${U(r.value_p75_usd)}`)}</td><td>${tag(e.verdict)}${sm(`${F(e.netEvUsd,1)} · ${F(e.netPerHr)}/h`)}</td></tr>`;
  }).join('');
  return mkTbl('rtbl',['Pin','Rank'+sm('P10–P90'),'Protocol',`${sortBtn('tvl','TVL')} / ${sortBtn('change_7d','7d')}`,sortBtn('age','Age'),`Cond. × ${sortBtn('odds','12m odds')}`,sortBtn('implied','Implied value'),`${sortBtn('net_ev','Net EV')} / ${sortBtn('net_hr','Hr')}`],body)+emptyHtml(rows.length);
}
function renderPeers(){
  const rows=radar.livePeers.filter(matchRow).sort((a,b)=>((b.mcap_usd??-1)-(a.mcap_usd??-1))||(a.slug<b.slug?-1:1)),c=radar.sizeCurve;
  const body=rows.map(p=>trCells([`<b>${esc(p.name)}</b>`,cat(p),esc(p.symbol||'—'),U(p.tvl_usd),growthHtml(p.change_7d),U(p.mcap_usd),U(condVal(p,c,0).condValue),p.mcap_usd==null?'—':f3(p.mcap_usd/p.tvl_usd)+'×'])).join('');
  return div('tblbar',`<strong>Live-token protocols</strong>${sp('cnt',`${rows.length}/${ledger.live} live · ${c.n} clean issuers`)}`)+mkTbl('',['Protocol','Category','Symbol','TVL','7d','Mcap','Pred.','Mcap/TVL'],body)+emptyHtml(rows.length);
}

function renderCurveSvg(sel,hOv,wOv){
  const c=radar.sizeCurve,peers=radar.fit.universe.valuePeers,sum=c.peersSummary,car=sel?condVal(sel,c,st.carry):null;
  const W=wOv||610,H=hOv||(sel?100:158),L=50,T=18,w=W-64,h=H-42,xM=L+w,yM=T+h,boxA=`x="${L}" y="${T}" width="${w}" height="${h}"`;
  const loX=6,hiX=ceil(log10(max(sum.maxTvl,car?car.tvlCarried:1))),x0=10**loX,x1=10**hiX;
  const caps=peers.map(p=>p.mcap_usd),loY=floor(log10(min(...caps))),hiY=ceil(log10(max(...caps)));
  const sx=v=>L+(log10(v)-loX)/(hiX-loX)*w,sy=v=>yM-(log10(v)-loY)/(hiY-loY)*h,pt=(a,b)=>`${fx(sx(a),1)},${fx(sy(b),1)}`;
  const pred=(tvl,old,off=0)=>exp(c.intercept+c.slope*log(old||!c.pivot||tvl<=c.pivot?tvl:sqrt(tvl*c.pivot))+(c.ageCoef||0)*old+off);
  const ln=(cl,a,b,d,e)=>`<line class="${cl}" x1="${a}" y1="${b}" x2="${d}" y2="${e}"/>`,tx=(x,y,t,a='')=>`<text x="${x}" y="${y}"${a?` text-anchor="${a}"`:''}>${t}</text>`;
  let ax='',mk='';
  for(let e=loX;e<=hiX;e++){const x=sx(10**e);ax+=ln('sg',x,T,x,yM)+tx(x,yM+10,U(10**e),e===loX?'start':e===hiX?'end':'middle');}
  for(let e=loY;e<=hiY;e+=2){const y=sy(10**e);ax+=ln('sg',L,y,xM,y)+tx(L-5,y+3,U(10**e),'end');}
  const band=`${pt(x0,pred(x0,1,sum.p10))} ${pt(x1,pred(x1,1,sum.p10))} ${pt(x1,pred(x1,1,sum.p90))} ${pt(x0,pred(x0,1,sum.p90))}`;
  const young=[x0,c.pivot,x1].map(t=>pt(t,pred(t,0))).join(' ');
  const dots=peers.map(p=>`<circle class="sp0" cx="${fx(sx(p.tvl_usd),1)}" cy="${fx(sy(p.mcap_usd),1)}" r="2.3"/>`).join('');
  if(sel){const px=sx(car.tvlCarried),py=sy(car.condValue),fl=px>(L+xM)/2;mk=ln('sx',px,T,px,yM)+ln('sx',L,py,xM,py)+`<circle class="so" cx="${px}" cy="${py}" r="4.2"/><text class="slb" x="${px+(fl?-7:7)}" y="${py-5}" text-anchor="${fl?'end':'start'}">${esc(sel.name)}</text>`;}
  return `<svg class="svg" viewBox="0 0 ${W} ${H}"><rect class="sbg" ${boxA} rx="3"/>${ax}<svg ${boxA} viewBox="${L} ${T} ${w} ${h}"><polygon class="sb" points="${band}"/>${dots}${ln('sf',L,sy(pred(x0,1)),xM,sy(pred(x1,1)))}<polyline class="sy" points="${young}"/>${sel?'':ln('s0',L,sy(.25*x0),xM,sy(.25*x1))}${mk}</svg>${tx(L+w/2,H-2,'TVL (USD, log)','middle')}${tx(L+2,11,'Mcap (USD, log)')}</svg>${div('cl',`${sp('ld',`${c.n} issuers`)}<span>≥2y fit</span>${sp('ly','<2y fit')}${sp('lb','80% band')}${sel?'':sp('la','0.25× starter')}`)}`;
}
function renderCohortSvg(){
  const om=radar.oddsModel,cats=Object.entries(om.categoryRates).sort((a,b)=>(b[1].n-a[1].n)||(a[0]<b[0]?-1:1)).slice(0,5);
  let b='',y=13;
  const bar=(l,r,n,cl)=>{const ry=y-7.5;b+=`<text x="0" y="${y}">${esc(l)}</text><rect class="st" x="128" y="${ry}" width="372" height="6.5" rx="2"/><rect class="${cl}" x="128" y="${ry}" width="${fx(372*(r||0),1)}" height="6.5" rx="2"/><text x="510" y="${y}">${r==null?'—':P(r,0)} · n ${n}</text>`;y+=13.5;};
  om.ageBuckets.forEach(x=>bar(x.label,x.rate,x.n,'sage'));y+=5;
  cats.forEach(([k,e])=>bar(k,e.tok/e.n,e.n,'scat'));
  return `<svg class="svg" viewBox="0 0 600 ${ceil(y)}">${b}</svg>${div('cl',`${sp('lb','Age')}<span>Top 5 categories</span>`)}`;
}

const kv=a=>`<dl class="kv">${a.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
const mTbl=(hs,rs,cl='at')=>mkTbl(cl,hs,rs.map(r=>`<tr>${r.map((c,i)=>i?`<td>${c}</td>`:`<th>${c}</th>`).join('')}</tr>`).join(''));
const sec=(h,b)=>`<section>${h}${b}</section>`;

function renderDrawer(r){
  const e=r.econ,c=radar.sizeCurve,car=condVal(r,c,st.carry);
  const comps=findNearestPeers(r,radar.fit.universe.valuePeers,3),old=r.age_days===null||r.age_days>=730;
  const tiers=div('tg',computeCapitalTiers(r,radar.params).map(t=>div('box tb',`${sm('$'+I(t.cap))}<b>${F(t.net,1)}</b>${tag(t.verdict)}`)).join(''));
  const hz=div('hz',
    div(`box hz-box${e.netEvUsd>=5?' ok':''}`,`${sm(`12m lock-in (${e.holdDays}d)`)}<b class="${e.netEvUsd<0?'neg':'pos'}">${F(e.netEvUsd,1)} · ${F(e.netPerHr)}/h</b>${sm(`12m odds ${P(r.launch_odds_12m)} · post-exit`)}`)+
    div('box hz-box',`${sm(`${e.holdDays}d must-hold`)}<b class="${e.windowNetUsd<0?'neg':'pos'}">${F(e.windowNetUsd,1)} (${P(e.windowOdds)})</b>${sm(`Positive > ${beOdds(e)}`)}`));
  const ct=mkTbl('ct',['Issuer','Ticker','TVL','Mcap'],comps.map(p=>trCells([esc(p.name),esc(p.symbol),U(p.tvl_usd),U(p.mcap_usd)])).join(''));
  const steps=r.steps.map((s,i)=>`<li>${sp('sn',String(i+1).padStart(2,'0'))}<div><h4>${esc(s.title)}</h4><p>${esc(s.text)}</p>${div('sp',`<span>${esc(s.cost)}</span><span>${esc(s.time)}</span>`)}</div></li>`).join('');
  const eq=`exp(${f3(c.intercept)}+${f3(c.slope)}·ln ${U(car.effectiveTvl)}${old?`−${f3(abs(c.ageCoef))}`:''}) = ${U(r.conditional_value_usd)} × ${P(r.launch_odds_12m)} = ${U(r.implied_value_usd)}`;
  return `<header class="dtop">${btn('class="xbtn" id="btn-close-drawer"','×')}${div('kk',`Rank #${r.rank} · bootstrap ${r.rank_p10}–${r.rank_p90}`)}<h2 id="drawer-title">${esc(r.name)}</h2><p class="dsub">${cat(r)} · ${r.chains.map(esc).join(' / ')}</p>${div('dtags',`${badgesHtml(r)}${tag(e.verdict)}<span>No token on DefiLlama</span>`)}</header>`+
    div('dcols',div('dp',
      sec('<h3>Recomputable valuation</h3>',
        kv([['TVL → 4w carry',`${U(r.tvl_usd)} × ${f3(car.carryFactor)} → ${U(car.tvlCarried)}`],['Effective X · Regime',`${U(car.effectiveTvl)} · ${old?'M=1 (≥2y)':'M=0 (<2y)'}`],['Conditional proxy',U(r.conditional_value_usd)],['12m hazard',P(r.launch_odds_12m)]])+
        `<p class="mn">${eq}</p>`+div('vb',`<span>Implied value<b>${U(r.implied_value_usd)}</b></span>${sm(`IQR ${U(r.value_p25_usd)}–${U(r.value_p75_usd)}<br>80% ${U(r.value_p10_usd)}–${U(r.value_p90_usd)}`)}`))+
      sec(`<h3>Where ${esc(r.name)} fits</h3>`,renderCurveSvg(r,100,430)+ct)+
      sec(div('sh',`<h3>Farm economics</h3>${tag(e.verdict)}`),`<p class="mn">$${I(st.cap)} on ${esc(e.recommendedChain)} (${e.tier}) · ${e.holdDays}d${e.gasSaved>0?` · Saves ${F(e.gasSaved)} vs ETH`:''}.</p>`+kv([[`Gross EV (${st.airdrop}%)`,F(e.grossEvUsd)],['Gas / Carry / Fric.',`−${F(e.gasTotalUsd)} / −${F(e.oppCostUsd)} / −${F(e.frictionUsd)}`],['Break-even',`${beCap(e)} · ${beOdds(e)}`]])+hz+tiers))+
    div('dp',sec('<h3>6-step farm playbook</h3>',`<p class="mn">Verbatim in board.json · Steps sum to ${F(e.totalCostUsd)} total.</p><ol class="steps">${steps}</ol>`)));
}

function renderAudit(){
  const a=audit,c=radar.sizeCurve,om=radar.oddsModel,ex=new Map(),vp=a.valuePlacebo,op=a.oddsPlacebo;
  radar.excludedRows.forEach(p=>{const k=p.exclude_reason;(ex.get(k)||ex.set(k,[]).get(k)).push(p);});
  const vr=([l,m])=>[l,m.n,`×${fx(m.medErr)}`,f3(m.rmsle)],or=(l,x,b)=>[l,x.n,b?'—':f3(x.auc),f3(b?x.baseBrier:x.brier)];
  const sr=(l,arr)=>[l,arr.length,arr.slice(0,3).map(p=>esc(p.name)).join(' · ')];
  const byT=t=>radar.fit.universe.rankedPool.filter(r=>r.tier===t),card=(h,n,b,cl='card ac')=>`<article class="${cl}"><h2>${h}</h2><p class="mn">${n}</p>${b}</article>`;
  const vR=[['5-fold · Huber',a.cv[0]],['5-fold · starter',a.cv[1]],['Walk-forward · Huber',a.walk[0]],['Walk-forward · starter',a.walk[1]],['+ raw 7d',a.cv[2]],['+ raw age',a.cv[3]],['+ log chains',a.cv[4]]].map(vr);
  const oR=[or('5-fold CV',a.odds),or('Fold base',a.odds,1),or('<$50M → ≥$50M',a.split),or('Size-split base',a.split,1)];
  return div('ag',
    card('Issuer mcap proxy','Summed clean issuers · lower is better',mTbl(['Split','n','Med err','RMSLE'],vR)+`<p class="mn">Walk-forward: oldest ${a.walkTrain} → newest ${a.walk[0].n}.</p>`+div('pf',`${a.shuffles} cap placebos · ×${fx(vp.medErr)} · p=${f3(vp.pValue)}`))+
    card('12m launch hazard',`${om.n} clean issuers · LOO EB per fold`,mTbl(['Split','n','AUC','Brier'],oR)+`<p class="mn">Clean issuers + pre-token; LOO EB category &amp; chain rates.</p>`+div('pf',`${a.shuffles} label placebos · AUC ${f3(op.auc)} · p=${f3(op.pValue)}`))+
    card('Mcap vs. TVL curve',`${esc(c.formulaText)} · ${c.n} issuers`,renderCurveSvg(null))+
    card('Cohort token rates',`Observed across ${om.n} issuers`,renderCohortSvg()))+
    card(`${ledger.total}-protocol ledger`,'Exact partition of snapshot.json.',mTbl(['Bucket','Count','Examples'],[sr('Ranked · Watchlist',byT('watchlist')),sr('Ranked · Early (<$50M)',byT('early')),sr('Ranked · Parent-linked',byT('off_wl')),sr('Live token',radar.livePeers),...[...ex].map(([k,arr])=>sr('Excl. · '+k,arr)),['Total',ledger.total,`${ledger.ranked} ranked + ${ledger.live} live + ${ledger.excluded} excl.`]]),'card ac lc');
}

const modal=$('tool-modal'),drawer=$('detail-drawer');
const showModal=(t,b)=>{modal.innerHTML=div('mh',`<h3 id="modal-title">${t}</h3>${btn('class="xbtn" data-close-modal="1"','×')}`)+div('mb',b);if(!modal.open)modal.showModal();};
function openCompare(slugs){
  const it=(slugs||pinned).map(s=>radar.uiRows.find(r=>r.slug===s)).filter(Boolean);if(it.length<2)return;
  const maxHr=max(...it.map(r=>r.econ.netPerHr)),maxEv=max(...it.map(r=>r.econ.netEvUsd)),rw=(l,fn)=>[l,...it.map(r=>fn(r,r.econ))],hi=(v,b,t)=>v===b?sp('best',t):t;
  showModal(`Compare ${it.length} protocols ($${I(st.cap)} · ${st.airdrop}% pool)`,mTbl(['Metric',...it.map(r=>esc(r.name)+sm(cat(r)))],[
    rw('Rank [P10–P90]',r=>`#${r.rank} [${r.rank_p10}–${r.rank_p90}]`),
    rw('Tier / Route',(r,e)=>`${TIERS[r.tier]} · ${esc(e.recommendedChain)} (${e.tier})`),
    rw('TVL / 7d',r=>`${U(r.tvl_usd)} (${r.change_7d==null?'n/a':(r.change_7d>0?'+':'')+fx(r.change_7d,1)+'%'})`),
    rw('Implied (IQR)',r=>`<b>${U(r.implied_value_usd)}</b>${sm(`${U(r.value_p25_usd)}–${U(r.value_p75_usd)}`)}`),
    rw(`12m Net EV ($${I(st.cap)})`,(_,e)=>hi(e.netEvUsd,maxEv,F(e.netEvUsd,1))),
    rw('12m Net / hr',(_,e)=>hi(e.netPerHr,maxHr,`${F(e.netPerHr,1)}/h`)),
    rw('Must-hold window EV',(_,e)=>`${F(e.windowNetUsd,1)} (${e.holdDays}d · ${P(e.windowOdds)})`),
    rw('Break-even',(_,e)=>`${beCap(e)} / ${beOdds(e)}`),
    rw('Verdict',(_,e)=>tag(e.verdict))
  ],'cmptbl'));
}
function openPalette(){
  showModal('Quick jump','<input id="cmd-q" class="ci" type="search" placeholder="Jump to protocol or view…"><ul class="clist" id="cmd-list"></ul>');
  const render=q=>{
    const t=q.trim().toLowerCase(),fc=radar.uiRows.filter(r=>r.econ.verdict==='FARM').length,li=(a,l,r)=>`<li>${btn(`class="box" ${a}`,`<span>${l}</span><b>${r}</b>`)}</li>`;
    const hits=radar.uiRows.filter(r=>!t||hay(r).includes(t)).slice(0,7);
    setHtml('cmd-list',li('data-c="farm"','Top FARM by $/hr',`${fc} rows`)+li('data-c="cal"','Model calibration &amp; audit','Tab')+li('data-c="csv"','Export filtered CSV','CSV')+hits.map(r=>li(`data-j="${esc(r.slug)}"`,`#${r.rank} ${esc(r.name)} (${cat(r)})`,`${U(r.implied_value_usd)} · ${r.econ.verdict}`)).join(''));
  };
  render('');const inp=$('cmd-q');inp.focus();on(inp,'input',()=>render(inp.value));
}
function exportCsv(){
  const q=v=>`"${String(v??'').replace(/"/g,'""')}"`,h='rank,slug,name,tier,category,tvl_usd,change_7d,age_days,conditional_value_usd,implied_value_usd',cols=h.split(',');
  const lines=[`${h},chain,odds_12m,verdict,net_ev_usd,net_per_hr,window_net_usd,be_odds`,
    ...filterAndSort(radar.uiRows).map(r=>{const e=r.econ;return[...cols.map(k=>r[k]??''),e.recommendedChain,fx(r.launch_odds_12m,4),e.verdict,fx(e.netEvUsd),fx(e.netPerHr),fx(e.windowNetUsd),e.breakevenOdds!=null?fx(e.breakevenOdds,4):''].map(q).join(',');})];
  const u=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/csv;charset=utf-8'})),a=D.createElement('a');
  a.href=u;a.download=`vantage-token-radar-${snapshot.as_of}.csv`;D.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(u);
}

const syncPin=()=>{const b=$('btn-compare');if(b){b.textContent=`Compare (${pinned.length}/3)`;b.disabled=pinned.length<2;}};
const togglePin=slug=>{const i=pinned.indexOf(slug);if(i>=0)pinned.splice(i,1);else{if(pinned.length>=3)pinned.shift();pinned.push(slug);}syncPin();drawTable();};
const drawTable=()=>setHtml('table-mount',st.tab==='board'?renderBoard():renderPeers()),drawCover=()=>setHtml('ev-mount',renderCover());
const updateTable=d=>{patchState(d);drawCover();drawTable();},go=(d,p)=>{patchState(d,p);renderWorkspace();};
const goFarm=()=>go({tab:'board',tier:'all',verdict:'FARM',sort:'net_hr',dir:-1,compare:''});
function syncOverlays(){
  const sel=radar.uiRows.find(r=>r.slug===st.detail);
  if(!sel){if(drawer.open)drawer.close();drawer.innerHTML='';D.body.classList.remove('lock');if(focusBack?.isConnected)focusEl(focusBack);focusBack=null;}
  else{drawer.innerHTML=renderDrawer(sel);if(!drawer.open){focusBack=D.activeElement;drawer.showModal();D.body.classList.add('lock');drawer.scrollTop=0;focusEl(drawer);}}
  const cmp=st.compare?st.compare.split(',').filter(s=>radar.uiRows.some(r=>r.slug===s)).slice(0,3):[];
  if(cmp.length>=2){pinned.splice(0,pinned.length,...cmp);syncPin();drawTable();openCompare(cmp);}
  else if(modal.open&&!$('cmd-q'))modal.close();
}
const closeDrawer=()=>{patchState({detail:''});syncOverlays();},closeModal=()=>{if(modal.open)modal.close();if(st.compare)patchState({compare:''});};
function renderWorkspace(){
  const fid=D.activeElement?.id;ensureScenario();renderHeader();renderKpis();
  const p=st.tab==='peers';
  if(st.tab==='calibration')workArea.innerHTML=renderAudit();
  else{workArea.innerHTML=`${p?'':'<div id="ev-mount"></div>'}${div('card',`${renderFilterBar(p)}${p?'':renderWhatIfBar()}<div id="table-mount"></div>`)}`;if(!p)drawCover();drawTable();}
  if(fid)focusEl($(fid));syncOverlays();
}
function onHashChange(){
  const nx=readHash();
  if(st&&Object.keys(DEF).every(k=>k==='detail'||k==='compare'||nx[k]===st[k])){st=nx;syncOverlays();return;}
  st=nx;renderWorkspace();
}

on($('btn-palette'),'click',openPalette);
on(workArea,'input',ev=>{
  const el=ev.target;if(el.id==='f-query')return updateTable({q:el.value});
  const k=({'s-cap':'cap','s-airdrop':'airdrop','s-carry':'carry'})[el.id];if(!k)return;
  patchState({[k]:Number(el.value)});ensureScenario();
  el.nextElementSibling.value=k==='cap'?`$${I(st.cap)}`:k==='carry'?fx(st.carry):`${st.airdrop}%`;
  renderKpis();drawCover();drawTable();
});
on(workArea,'change',ev=>{const k=({'f-cat':'cat','f-chain':'chain','f-verdict':'verdict'})[ev.target.id];if(k)updateTable({[k]:ev.target.value});});
on(workArea,'click',ev=>{
  const b=ev.target.closest('button'),d=b?.dataset,tr=ev.target.closest('tr[data-slug]');
  if(d?.p)togglePin(d.p);
  else if(b?.id==='btn-compare'){patchState({compare:pinned.join(',')},true);openCompare();}
  else if(d?.cmp3){const s=d.cmp3.split(',');pinned.splice(0,pinned.length,...s);syncPin();patchState({compare:d.cmp3},true);openCompare(s);}
  else if(d?.ev){patchState({ev:st.ev?0:1});drawCover();}
  else if(b?.id==='btn-csv')exportCsv();
  else if(d?.tf)goFarm();
  else if(d?.s){updateTable({sort:d.s,dir:st.sort===d.s?-st.dir:-1});focusEl(q(`[data-s="${d.s}"]`));}
  else if(d?.t){D.querySelectorAll('[data-t]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));updateTable({tier:d.t});}
  else if(b?.id==='btn-reset')go({cap:DEF.cap,airdrop:DEF.airdrop,carry:DEF.carry});
  else if(d?.x)go({...DEF,tab:'board'});
  else if(tr&&!ev.target.closest('a')){tr.querySelector('a')?.focus();patchState({detail:tr.dataset.slug},true);syncOverlays();}
});
on(drawer,'cancel',e=>{e.preventDefault();closeDrawer();});
on(drawer,'click',e=>{if(e.target.closest('#btn-close-drawer')||(e.target===drawer&&e.clientX<drawer.getBoundingClientRect().left))closeDrawer();});
on(modal,'cancel',e=>{e.preventDefault();closeModal();});
on(modal,'click',e=>{
  const b=e.target.closest('button'),d=b?.dataset;
  if(d?.closeModal||e.target===modal)return closeModal();
  if(d?.c){closeModal();d.c==='farm'?goFarm():d.c==='cal'?go({tab:'calibration',detail:''}):exportCsv();}
  else if(d?.j){closeModal();go({tab:'board',detail:d.j},true);}
});
on(window,'keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();openPalette();}
  else if(e.key==='/'&&!/INPUT|SELECT|TEXTAREA/.test(D.activeElement?.tagName||'')){e.preventDefault();$('f-query')?.focus();}
});
on(window,'hashchange',onHashChange);
onHashChange();
})();
