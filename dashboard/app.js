// Vantage Token Radar v4 — Evidence-First Dashboard, Dual-Horizon Economics & Browser-Refit Verifier
(function(){
'use strict';
const {abs,ceil,exp,floor,log10,max,min,round}=Math,D=document;
const $=id=>D.getElementById(id),qs=s=>D.querySelector(s),on=(e,v,f)=>e.addEventListener(v,f),foc=e=>e?.focus({preventScroll:true}),H=(id,s)=>{const el=$(id);if(el)el.innerHTML=s;};
const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const B=(a,t)=>`<button type="button" ${a}>${t}</button>`,sm=t=>`<small>${t}</small>`,dv=(c,b)=>`<div class="${c}">${b}</div>`,sp=(c,b)=>`<span class="${c}">${b}</span>`;
const M=window.VantageModel,IN=window.VANTAGE_INPUT,WA=$('work-area');
if(!M||!IN){WA.textContent='Missing snapshot.';return;}

const{snapshot:SN,boardCheck:CK}=IN,base=M.buildFullRadar(SN,M.defaults),LG=base.ledger,AU=base.audit;
let R=base,st=null,fBk=null,sKey='';
const pin=[],TIERS={watchlist:'WL',early:'Early',off_wl:'Parent'},VIEWS={board:'Pre-token board',peers:'Live-token peers',calibration:'Model & audit'};
const SORTS={implied:'implied_value_usd',tvl:'tvl_usd',change_7d:'change_7d',age:'age_days',odds:'launch_odds_12m',net_ev:'farm_net_usd',net_hr:'farm_net_per_hr'};
const DEF={tab:'board',tier:'all',verdict:'all',cat:'',chain:'',q:'',sort:'implied',dir:-1,detail:'',compare:'',cap:M.defaults.capital,airdrop:M.defaults.airdropPct,carry:M.defaults.carryExp};
const BKEY=`${DEF.cap}|${DEF.airdrop}|${DEF.carry}`;

const fx=(n,d=2)=>n.toFixed(d),f3=n=>fx(n,3),fI=n=>round(n).toLocaleString('en-US'),fU=(n,g=0)=>`${n<0?'−$':g&&n>0?'+$':'$'}${fx(abs(n))}`,fP=(f,d=1)=>`${fx(100*f,d)}%`;
const fAge=d=>d==null?'Unlisted':d<365?`${d}d`:`${fx(d/365,1)}y`,tag=(t,k=t)=>sp(`tag tag-${E(k)}`,E(t));
const cUsd=n=>{if(n==null||!Number.isFinite(n))return'—';for(const[d,u]of[[1e9,'B'],[1e6,'M'],[1e3,'K']])if(abs(n)>=d){const v=n/d,p=abs(v)>=100?0:abs(v)>=10?1:2;return`$${p?fx(v,p):round(v)}${u}`;}return`$${fI(n)}`;};
const beO=e=>e.breakevenOdds!=null&&e.breakevenOdds<=1?fP(e.breakevenOdds):'>100%',beC=e=>e.breakevenCapital==null?'None':'$'+fI(e.breakevenCapital);
const grH=v=>v==null?sp('rec','7d n/a'):sp(v<0?'neg':'pos',`${v>0?'+':''}${fx(v,1)}%`);
const bdg=r=>tag(TIERS[r.tier],r.tier)+(r.live_sibling?tag(`Sibling ${r.live_sibling.symbol}`,'sibling'):'')+(r.isLegacyHoldout?tag('Legacy','legacy'):'');

const mkH=s=>{const q=new URLSearchParams();for(const k of Object.keys(DEF))if(s[k]!==DEF[k]||k==='tab')q.set(k,String(s[k]));return q.toString();};
const hlk=d=>`#${E(mkH({...st,...d}))}`;
const rdH=()=>{
  const q=new URLSearchParams(location.hash.slice(1)),o={...DEF};q.forEach((v,k)=>{if(Object.hasOwn(o,k))o[k]=v;});
  if(!VIEWS[o.tab])o.tab='board';if(!['all','watchlist','early','off_wl'].includes(o.tier))o.tier='all';
  if(!['all','FARM','MARGINAL','SKIP'].includes(o.verdict))o.verdict='all';if(!SORTS[o.sort])o.sort='implied';o.dir=Number(o.dir)===1?1:-1;
  for(const[k,lo,hi]of[['cap',100,5e4],['airdrop',0,25],['carry',0,1]]){const n=Number(o[k]);o[k]=Number.isFinite(n)?max(lo,min(hi,n)):DEF[k];}
  return o;
};
const ps=(d,push=false)=>{st={...st,...d};const h=`#${mkH(st)}`;if(h!==location.hash)history[push?'pushState':'replaceState'](null,'',h);const nav=$('view-tabs');if(nav)for(const a of nav.children)a.hash=mkH({...st,tab:a.dataset.tab,detail:'',compare:''});};
const verifyRefit=(r,ck)=>{
  const mp=new Map(r.boardRows.map(x=>[x.slug,x]));let m=0,md=0;
  for(const[sl,rk,v]of ck.rows){const f=mp.get(sl);if(!f)continue;md=max(md,abs(v-f.implied_value_usd));if(f.rank===rk&&f.implied_value_usd===v)m++;}
  const wl=SN.watchlist.filter(s=>mp.has(s)).length,ok=m===ck.count&&mp.size===ck.count&&wl===ck.watchlist_count&&LG.total===SN.protocols.length;
  return dv(`vbar${ok?'':' err'}`,`${sp('vmk',ok?'✓':'!')}<span>${m}/${ck.count} browser-refitted · $${fI(md)} diff vs board.json ${sp('vs','·')} ${wl}/${ck.watchlist_count} WL ${sp('vs','·')} ${LG.total}/${SN.protocols.length} ledger</span>`);
};
const vHtml=verifyRefit(base,CK);
const ensureScen=()=>{const k=`${st.cap}|${st.airdrop}|${st.carry}`;if(sKey===k)return;R=k===BKEY?base:M.scoreScenario(SN,{capital:st.cap,airdropPct:st.airdrop,carryExp:st.carry},base.fit);sKey=k;};

const renderHead=()=>{const t={board:'Pre-token radar',peers:'Live-token peers',calibration:'Model calibration & audit'};H('page-head',dv('hrow',dv('hl',`<h1>${t[st.tab]}</h1>${vHtml}`)+sp('ed',`AS OF ${E(SN.as_of)}`)));H('view-tabs',Object.entries(VIEWS).map(([k,l])=>`<a data-tab="${k}"${st.tab===k?' aria-current="page"':''} href="${hlk({tab:k,detail:'',compare:''})}">${E(l)}</a>`).join(''));$('snap-date').textContent=SN.as_of;};
const renderKpis=()=>{const s=$('kpi-strip');if(st.tab==='calibration'){s.hidden=true;s.innerHTML='';return;}s.hidden=false;const vc={FARM:0,MARGINAL:0,SKIP:0};R.uiRows.forEach(r=>{vc[r.econ.verdict]++;});const fp=fx(100*vc.FARM/LG.ranked,1),mp=fx(100*(vc.FARM+vc.MARGINAL)/LG.ranked,1),k=(a,h,m)=>`<article class="kc">${dv('kk',a)}${dv('kv0',h)}<small class="km">${m}</small></article>`;s.innerHTML=k(`${LG.total}-protocol ledger`,`${LG.ranked} <span>ranked</span>`,`${LG.watchlist}/${SN.watchlist.length} WL · ${LG.early} early · ${LG.off_wl} parent · ${LG.live} live · ${LG.excluded} excl.`)+k('Live-peer value proxy',`×${fx(AU.cv[0].medErr)} <span>5-fold err</span>`,`vs starter ×${fx(AU.cv[1].medErr)} · listing-order ×${fx(AU.walk[0].medErr)} · p ${f3(AU.valuePlacebo.pValue)}`)+k('12m launch odds',`${f3(AU.odds.auc)} <span>5-fold AUC</span>`,`Brier ${f3(AU.odds.brier)} vs ${f3(AU.odds.baseBrier)} base · ≥$50M ${f3(AU.split.auc)} · n ${AU.odds.n}`)+k('Pro-rata farming',`${vc.FARM} <span>farm</span><span class="vm" style="--vf:${fp}%;--vm:${mp}%"></span>`,`${vc.MARGINAL} marginal · ${vc.SKIP} skip · $${fI(st.cap)} / ${st.airdrop}% pool`);};

const isFlt=()=>st.tier!=='all'||st.verdict!=='all'||Boolean(st.cat||st.chain||st.q.trim());
const renderFilterStrip=rows=>{
  const pk=fn=>rows.slice().sort(fn)[0],ps0=[],add=(role,r,hi)=>{if(r&&!ps0.some(x=>x.r.slug===r.slug))ps0.push({role,r,hi});};
  add('Highest $/hr',pk((a,b)=>b.farm_net_per_hr-a.farm_net_per_hr),r=>`${fU(r.farm_net_per_hr,1)}/h`);
  add('Highest Net EV',pk((a,b)=>b.farm_net_usd-a.farm_net_usd),r=>fU(r.farm_net_usd,1));
  add('Highest Implied',pk((a,b)=>b.implied_value_usd-a.implied_value_usd),r=>cUsd(r.implied_value_usd));
  for(const r of rows)if(ps0.length<3)add(`#${r.rank} pick`,r,x=>`${fU(x.farm_net_per_hr,1)}/h`);
  const sls=ps0.map(x=>x.r.slug).join(','),desc=[st.verdict!=='all'?st.verdict:'',st.tier!=='all'?TIERS[st.tier]:'',st.cat,st.chain,st.q?`"${st.q}"`:''].filter(Boolean).join(' · ');
  const cards=ps0.map(({role,r,hi})=>{const e=r.econ;return`<a class="fc" href="${hlk({detail:r.slug})}">${dv('fc-top',sp('fc-role',role)+sp('fc-val',hi(r)))}<b>${E(r.name)}</b>${sm(`${E(r.category)} · ${E(e.recommendedChain)} (${e.tier})`)}${sm(`Lock-in 12m: ${fU(e.netEvUsd,1)} (${fU(e.netPerHr,1)}/h) · Implied ${cUsd(r.implied_value_usd)}`)}${sm(`Must-hold ${e.holdDays}d: ${fU(e.windowNetUsd,1)} (${fP(e.windowOdds)}) · BE ${beC(e)} / ${beO(e)}`)}</a>`;}).join('');
  return dv('fstrip',dv('fhead',`<strong>Filtered view: ${E(desc)}</strong>${sp('cnt',`${rows.length}/${LG.ranked} · $${fI(st.cap)} · ${st.airdrop}% pool · ${st.sort} ${st.dir===1?'↑':'↓'}`)}${dv('tact',(ps0.length>=2?B(`class="abtn sm" data-cmp3="${E(sls)}"`,'Open full compare'):'')+B('class="sall" data-x="1"','Clear'))}`)+(ps0.length?dv('fgrid',cards):''));
};
const renderCover=()=>{
  if(isFlt())return renderFilterStrip(fltSort(R.uiRows));
  const c=R.sizeCurve,tv=R.uiRows[0],fs=R.uiRows.filter(r=>r.farm_verdict==='FARM').sort((a,b)=>b.farm_net_per_hr-a.farm_net_per_hr);
  const t4=fs.slice(0,4),mH=max(1,...t4.map(r=>r.farm_net_per_hr)),t3=t4.slice(0,3).map(r=>r.slug).join(',');
  const fR=t4.map(r=>{const e=r.econ;return`<a class="fr" href="${hlk({detail:r.slug})}">${sp('fn',`<b>${E(r.name)}</b>${sp('fsub',`${E(r.category)} · ${E(e.recommendedChain)}`)}`)}${sp('fbar',`<i style="width:${max(10,round(100*e.netPerHr/mH))}%"></i>`)}${sp('fev',`${fU(e.netEvUsd,1)} · ${fU(e.netPerHr)}/h${sm(`TVL ${cUsd(r.tvl_usd)} · BE ${beC(e)} / ${beO(e)}`)}`)}</a>`;}).join('');
  return dv('evgrid',
    `<article class="evc">${dv('evh',`<h2>Live-peer value proxy curve</h2>${sp('mn',`ln cap = ${fx(c.intercept)} + ${fx(c.slope)}·ln TVL · 5-fold ×${fx(AU.cv[0].medErr)} vs ×${fx(AU.cv[1].medErr)}`)}`)}${renderCurveSvg(null,138,650)}</article>`+
    `<article class="evc">${dv('evh',`<h2>Top positive-EV farm targets</h2>${dv('tact',(t4.length>=2?B(`class="abtn sm" data-cmp3="${E(t3)}"`,'Compare top 3'):'')+B('class="sall" data-tf="1"',`All ${fs.length} FARM →`))}`)}<p class="mn">Value #1 (${E(tv.name)}, ${cUsd(tv.implied_value_usd)}) is ${tv.farm_verdict} at $${fI(st.cap)}; smaller-TVL targets flip positive.</p>${dv('flist',fR||'<p class="mn">No FARM targets at this tier.</p>')}</article>`);
};

const opt=(v,l,s)=>`<option value="${E(v)}"${v===s?' selected':''}>${E(l)}</option>`,optL=(a,s,all)=>opt('',all,s)+a.map(v=>opt(v,v,s)).join('');
const renderFbar=isP=>{
  const src=isP?R.livePeers:R.uiRows,cats=[...new Set(src.map(p=>p.category).filter(Boolean))].sort(),ch=[...new Set(src.flatMap(p=>p.chains||[]))].sort();
  const tier=isP?'':dv('tgrp',[['all','All'],['watchlist','Watchlist'],['early','Early'],['off_wl','Parent']].map(([k,l])=>B(`data-t="${k}" aria-pressed="${st.tier===k}"`,l)).join(''));
  const verd=isP?'':`<select id="f-verdict">${['all','FARM','MARGINAL','SKIP'].map(v=>opt(v,v==='all'?'All verdicts':v,st.verdict)).join('')}</select>`;
  const act=isP?'':dv('tact',B(`class="abtn" id="btn-compare"${pin.length<2?' disabled':''}`,`Compare (${pin.length}/3)`)+B('class="abtn" id="btn-csv"','Export CSV'));
  return dv('tbar',`${dv('sbox',`<span>⌕</span><input id="f-query" type="search" placeholder="Search protocol, chain…" value="${E(st.q)}">`)}${tier}<select id="f-cat">${optL(cats,st.cat,'All categories')}</select><select id="f-chain">${optL(ch,st.chain,'All chains')}</select>${verd}${act}`);
};
const renderWbar=()=>{
  const sl=(id,l,mn,mx,st0,v,t)=>`<label class="sl"><span>${l}</span><input id="${id}" type="range" min="${mn}" max="${mx}" step="${st0}" value="${v}"><output for="${id}">${t}</output></label>`;
  return dv('wbar',`${sp('wl','What-if')}${sl('s-cap','Capital',250,5e4,250,st.cap,'$'+fI(st.cap))}${sl('s-airdrop','Pool',1,25,.5,st.airdrop,st.airdrop+'%')}${sl('s-carry','7d carry',0,1,.05,st.carry,fx(st.carry))}<span id="row-cnt" class="cnt"></span>${B('id="btn-reset" class="rst"','Reset')}`);
};
const matchR=p=>(!st.cat||p.category===st.cat)&&(!st.chain||(p.chains||[]).includes(st.chain))&&(!st.q||`${p.name} ${p.slug} ${p.category} ${p.symbol} ${(p.chains||[]).join(' ')}`.toLowerCase().includes(st.q.trim().toLowerCase()));
const fltSort=rows=>{const f=SORTS[st.sort];return rows.filter(r=>matchR(r)&&(st.tier==='all'||r.tier===st.tier)&&(st.verdict==='all'||r.farm_verdict===st.verdict)).sort((a,b)=>((a[f]===null)-(b[f]===null))||((a[f]-b[f])*st.dir)||(a.slug<b.slug?-1:a.slug>b.slug?1:0));};

const sBtn=(k,l)=>B(`class="sbtn${st.sort===k?' on':''}" data-s="${k}"`,`${l} ${st.sort===k?(st.dir===1?'↑':'↓'):'↕'}`);
const mkTbl=(cl,hs,b)=>dv('tw',`<table${cl?` class="${cl}"`:''}><thead><tr>${hs.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${b}</tbody></table>`);
const trC=cs=>`<tr>${cs.map(c=>`<td>${c}</td>`).join('')}</tr>`,emptyH=n=>n?'':dv('empty',`<b>No matches</b>${B('data-x="1"','Clear')}`);

const renderBoard=()=>{
  const rows=fltSort(R.uiRows),mV=R.uiRows[0].implied_value_usd||1,rc=$('row-cnt');
  if(rc)rc.textContent=`${rows.length} / ${LG.ranked} protocols${R===base?'':' · What-if active'}`;
  const body=rows.map(r=>{const p=pin.includes(r.slug),s=E(r.slug),iv=r.implied_value_usd,e=r.econ;return`<tr data-slug="${s}"><td>${B(`class="pin" data-p="${s}" aria-pressed="${p}"`,p?'✓':'+')}</td><td class="rk"><b>${String(r.rank).padStart(2,'0')}</b>${sm(`${r.rank_p10}–${r.rank_p90}`)}</td><td><a class="plink" href="${hlk({detail:r.slug})}">${E(r.name)}</a>${sm(`${E(r.category||'Other')} · ${E(e.recommendedChain)}${sp('br',bdg(r))}`)}</td><td><b>${cUsd(r.tvl_usd)}</b>${sm(grH(r.change_7d))}</td><td>${fAge(r.age_days)}</td><td>${cUsd(r.conditional_value_usd)}${sm(`× ${fP(r.launch_odds_12m)}`)}</td><td class="imp"><b>${cUsd(iv)}</b>${sp('vt',`<i style="width:${max(3,round(100*iv/mV))}%"></i>`)}${sm(`IQR ${cUsd(r.value_p25_usd)}–${cUsd(r.value_p75_usd)}`)}</td><td>${tag(e.verdict)}${sm(`${fU(e.netEvUsd,1)} · ${fU(e.netPerHr)}/h`)}</td><td class="rec">No token on record</td></tr>`;}).join('');
  return mkTbl('rtbl',['Pin','Rank'+sm('P10–P90'),'Protocol',`${sBtn('tvl','TVL')} / ${sBtn('change_7d','7d')}`,sBtn('age','Age'),`Cond. × ${sBtn('odds','12m odds')}`,sBtn('implied','Implied value'),`${sBtn('net_ev','Net EV')} / ${sBtn('net_hr','Hr')}`,'Token record'],body)+emptyH(rows.length);
};
const renderPeers=()=>{
  const rows=R.livePeers.filter(matchR).sort((a,b)=>((b.mcap_usd??-1)-(a.mcap_usd??-1))||(a.slug<b.slug?-1:1)),c=R.sizeCurve;
  const body=rows.map(p=>trC([`<b>${E(p.name)}</b>`,E(p.category||'Other'),E(p.symbol||'—'),cUsd(p.tvl_usd),grH(p.change_7d),cUsd(p.mcap_usd),cUsd(M.computeConditionalValue(p,c,0).condValue),p.mcap_usd==null?'—':f3(p.mcap_usd/p.tvl_usd)+'×'])).join('');
  return dv('tblbar',`<strong>Separated live-token protocols</strong>${sp('cnt',`${rows.length} / ${LG.live} live · ${c.n} peers`)}`)+mkTbl('',['Protocol','Category','Symbol','TVL','7d','Actual mcap','Huber pred.','Mcap/TVL'],body)+emptyH(rows.length);
};

const renderCurveSvg=(sel,hOv,wOv)=>{
  const c=R.sizeCurve,p0=R.fit.universe.valuePeers,sum=c.peersSummary,car=sel?M.computeConditionalValue(sel,c,st.carry):null,W=wOv||610,H0=hOv||(sel?108:162),L=50,T=18,xM=W-14,yM=H0-24,loX=6,hiX=ceil(log10(max(sum.maxTvl,car?car.tvlCarried:1))),caps=p0.map(p=>p.mcap_usd),loY=floor(log10(min(...caps))),hiY=ceil(log10(max(...caps)));
  const sx=v=>L+(log10(v)-loX)/(hiX-loX)*(xM-L),sy=v=>yM-(log10(v)-loY)/(hiY-loY)*(yM-T),fy=(ex,o=0)=>sy(exp(c.intercept+c.slope*ex*Math.LN10+o));
  const ln=(cl,x1,y1,x2,y2)=>`<line class="${cl}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`,tx=(x,y,t,a='')=>`<text x="${x}" y="${y}"${a?` text-anchor="${a}"`:''}>${t}</text>`;
  let ax='',f0='';
  for(let e=loX;e<=hiX;e++){const x=sx(10**e);ax+=ln('sg',x,T,x,yM)+tx(x,yM+10,cUsd(10**e),e===loX?'start':e===hiX?'end':'middle');}
  for(let e=loY;e<=hiY;e+=2){const y=sy(10**e);ax+=ln('sg',L,y,xM,y)+tx(L-5,y+3,cUsd(10**e),'end');}
  const pts=`${L},${fy(loX,sum.p10)} ${xM},${fy(hiX,sum.p10)} ${xM},${fy(hiX,sum.p90)} ${L},${fy(loX,sum.p90)}`,dots=p0.map(p=>`<circle class="sp0" cx="${fx(sx(p.tvl_usd),1)}" cy="${fx(sy(p.mcap_usd),1)}" r="2.2"><title>${E(p.name)}</title></circle>`).join('');
  if(sel){const px=sx(car.tvlCarried),py=sy(car.condValue),fl=px>(L+xM)/2;f0=ln('sx',px,T,px,yM)+ln('sx',L,py,xM,py)+`<circle class="so" cx="${px}" cy="${py}" r="4"/><text class="slb" x="${px+(fl?-7:7)}" y="${py-5}" text-anchor="${fl?'end':'start'}">${E(sel.name)}</text>`;}
  return`<svg class="svg" viewBox="0 0 ${W} ${H0}">${ax}<svg x="${L}" y="${T}" width="${xM-L}" height="${yM-T}" viewBox="${L} ${T} ${xM-L} ${yM-T}"><polygon class="sb" points="${pts}"/>${dots}${ln('sf',L,fy(loX),xM,fy(hiX))}${sel?'':ln('s0',L,sy(.25*10**loX),xM,sy(.25*10**hiX))}${f0}</svg>${tx((L+xM)/2,H0-2,'TVL (USD, log)','middle')}${tx(L+2,11,'Mcap (USD, log)')}</svg>${dv('cl',`${sp('ld','119 peers')}<span>Huber fit</span>${sp('lb','80% band')}${sel?'':sp('la','0.25× starter')}`)}`;
};
const renderCohortSvg=()=>{
  const om=R.oddsModel,cats=Object.entries(om.categoryRates).sort((a,b)=>(b[1].n-a[1].n)||(a[0]<b[0]?-1:1)).slice(0,5);let b='',y=13;
  const bar=(l,r,n,cl)=>{b+=`<text x="0" y="${y}">${E(l)}</text><rect class="st" x="128" y="${y-7.5}" width="372" height="6.5" rx="2"/><rect class="${cl}" x="128" y="${y-7.5}" width="${fx(372*(r||0),1)}" height="6.5" rx="2"/><text x="510" y="${y}">${r==null?'—':fP(r,0)} · n ${n}</text>`;y+=13.5;};
  om.ageBuckets.forEach(x=>bar(x.label,x.rate,x.n,'sage'));y+=5;cats.forEach(([k,e])=>bar(k,e.tok/e.n,e.n,'scat'));
  return`<svg class="svg" viewBox="0 0 600 ${ceil(y)}">${b}</svg>${dv('cl',`${sp('lb','Age')}<span>Top 5 categories</span>`)}`;
};

const kv=a=>`<dl class="kv">${a.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
const mTbl=(hs,rs,cl='at')=>mkTbl(cl,hs,rs.map(r=>`<tr>${r.map((c,i)=>i?`<td>${c}</td>`:`<th>${c}</th>`).join('')}</tr>`).join(''));
const sec=(h,b)=>`<section>${h}${b}</section>`;

const renderDrawer=r=>{
  const e=r.econ,car=M.computeConditionalValue(r,R.sizeCurve,st.carry),comps=M.findNearestPeers(r,R.fit.universe.valuePeers,3);
  const tiers=dv('tg',M.computeCapitalTiers(r,R.params).map(t=>dv('tb',`${sm('$'+fI(t.cap))}<b>${fU(t.net,1)}</b>${tag(t.verdict)}`)).join(''));
  const hz=dv('hz',
    dv(`hz-box${e.netEvUsd>=5?' ok':''}`,`${sm(`Lock-in exit (${e.holdDays}d → 12m TGE)`)}<b class="${e.netEvUsd<0?'neg':'pos'}">${fU(e.netEvUsd,1)} · ${fU(e.netPerHr)}/h</b>${sm(`12m odds ${fP(r.launch_odds_12m)} · post-exit points kept`)}`)+
    dv('hz-box',`${sm(`Must-hold (${e.holdDays}d window only)`)}<b class="${e.windowNetUsd<0?'neg':'pos'}">${fU(e.windowNetUsd,1)} (${fP(e.windowOdds)} odds)</b>${sm(`Flips positive above ${beO(e)} odds`)}`));
  const ct=mkTbl('ct',['Closest live peer','Ticker','TVL','Actual cap'],comps.map(c=>trC([E(c.name),E(c.symbol),cUsd(c.tvl_usd),cUsd(c.mcap_usd)])).join(''));
  const steps=r.steps.map((s,i)=>`<li>${sp('sn',String(i+1).padStart(2,'0'))}<div><h4>${E(s.title)}</h4><p>${E(s.text)}</p>${dv('sp',`<span>${E(s.cost)}</span><span>${E(s.time)}</span>`)}</div></li>`).join('');
  return`<header class="dtop">${B('class="xbtn" id="btn-close-drawer"','×')}${dv('kk',`Rank #${r.rank} · bootstrap ${r.rank_p10}–${r.rank_p90}`)}<h2 id="drawer-title">${E(r.name)}</h2><p class="dsub">${E(r.category||'Other')} · ${r.chains.map(E).join(' / ')}</p>${dv('dtags',`${bdg(r)}${tag(e.verdict)}<span>Records no token on DefiLlama</span>`)}</header>`+
    dv('dcols',dv('dp',
      sec('<h3>Valuation waterfall (mcap proxy)</h3>',`${kv([['Snapshot TVL',cUsd(r.tvl_usd)],['Damped 4w carry',`${f3(car.carryFactor)}× → ${cUsd(car.tvlCarried)}`],['Peer mcap proxy (cond.)',cUsd(r.conditional_value_usd)],['12m launch hazard',fP(r.launch_odds_12m)]])}<p class="mn">Peer F(t) ${fP(r.peer_token_rate)} · Cat ${fP(r.catTokenRate)} · Age ${fAge(r.age_days)}${car.growthUnreported?' · 7d n/a':''}.</p>${dv('vb',`<span>Implied launch value<b>${cUsd(r.implied_value_usd)}</b></span>${sm(`IQR ${cUsd(r.value_p25_usd)}–${cUsd(r.value_p75_usd)}<br>80% ${cUsd(r.value_p10_usd)}–${cUsd(r.value_p90_usd)}`)}`)}`)+
      sec(`<h3>Where ${E(r.name)} fits</h3>`,renderCurveSvg(r,108,430)+ct)+
      sec(dv('sh',`<h3>Pro-rata farm economics</h3>${tag(e.verdict)}`),`<p class="mn">$${fI(st.cap)} on ${E(e.recommendedChain)} (${e.tier}) · ${e.holdDays}d${e.gasSaved>0?` · Saves ${fU(e.gasSaved)} vs ETH`:''}.</p>${kv([['Gross EV ('+st.airdrop+'% pool)',fU(e.grossEvUsd)],['Gas / Carry / Fric.',`−${fU(e.gasTotalUsd)} / −${fU(e.oppCostUsd)} / −${fU(e.frictionUsd)}`],['Break-even cap / odds',`${beC(e)} · ${beO(e)}`]])}${hz}${tiers}`))+
    dv('dp',sec('<h3>Concrete 6-step farm playbook</h3>',`<p class="mn">Mirrored verbatim in board.json. Dual-horizon check on left.</p><ol class="steps">${steps}</ol>`)));
};

const renderAudit=()=>{
  const a=AU,c=R.sizeCurve,om=R.oddsModel,vr=([l,m])=>[l,m.n,`×${fx(m.medErr)}`,f3(m.rmsle)],ex=new Map();
  R.excludedRows.forEach(p=>{const k=p.exclude_reason;(ex.get(k)||ex.set(k,[]).get(k)).push(p);});
  const sr=(l,arr)=>[l,arr.length,arr.slice(0,3).map(p=>E(p.name)).join(' · ')],rk=t=>R.fit.universe.rankedPool.filter(r=>r.tier===t);
  const card=(h,n,b,cl='ac')=>`<article class="${cl}"><h2>${h}</h2><p class="mn">${n}</p>${b}</article>`;
  const vR=[['5-fold · Huber',a.cv[0]],['5-fold · starter',a.cv[1]],['Listing-order · Huber',a.walk[0]],['Listing-order · starter',a.walk[1]],['+ raw 7d',a.cv[2]],['+ raw age',a.cv[3]],['+ log chains',a.cv[4]]].map(vr);
  const oR=[['5-fold CV (overall)',a.odds.n,f3(a.odds.auc),f3(a.odds.brier)],['Fold prevalence base',a.odds.n,'—',f3(a.odds.baseBrier)],['<$50M → ≥$50M split',a.split.n,f3(a.split.auc),f3(a.split.brier)],['Size-split base',a.split.n,'—',f3(a.split.baseBrier)]];
  return dv('ag',
    card('Live-peer mcap proxy validation','Held-out snapshot caps · lower error is better',mTbl(['Split','n','Med err','RMSLE'],vR)+`<p class="mn">Listing-order trains oldest ${a.walkTrain} dated peers, tests newest ${a.walk[0].n}. Raw extras hurt RMSLE; curve keeps TVL + bounded carry.</p>`+dv('pf',`${a.shuffles} cap placebos · med err ×${fx(a.valuePlacebo.medErr)} · p = ${f3(a.valuePlacebo.pValue)}`))+
    card('Tokenization &amp; 12m hazard',`${om.n} unique clean issuers · higher AUC, lower Brier`,mTbl(['Split','n','AUC','Brier'],oR)+`<p class="mn">One issuer per live symbol; EB &amp; scalers refit per fold. Weibull +1y hazard discounts holdouts.</p>`+dv('pf',`${a.shuffles} label placebos · AUC ${f3(a.oddsPlacebo.auc)} · p = ${f3(a.oddsPlacebo.pValue)}`))+
    card('Market cap vs. TVL curve',`ln cap = ${f3(c.intercept)} + ${f3(c.slope)}·ln TVL · ${c.n} peers`,renderCurveSvg(null))+
    card('Tokenization by cohort',`Observed share across ${om.n} unique issuers`,renderCohortSvg()))+
    card(`${LG.total}-protocol accounting ledger`,'Mutually exclusive partition of snapshot.json.',mTbl(['Bucket','Count','Examples'],[sr('Ranked · Watchlist',rk('watchlist')),sr('Ranked · Early (<$50M)',rk('early')),sr('Ranked · Parent-linked',rk('off_wl')),sr('Separated · Live token',R.livePeers),...[...ex].map(([k,arr])=>sr('Excluded · '+k,arr)),['Total verified',LG.total,`${LG.ranked} ranked + ${LG.live} live + ${LG.excluded} excluded`]]),'ac lc');
};

const MD=$('tool-modal'),DR=$('detail-drawer');
const showM=(t,b)=>{MD.innerHTML=dv('mh',`<h3 id="modal-title">${t}</h3>${B('class="xbtn" data-close-modal="1"','×')}`)+dv('mb',b);if(!MD.open)MD.showModal();};
const openCmp=slugs=>{
  const it=(slugs||pin).map(s=>R.uiRows.find(r=>r.slug===s)).filter(Boolean);if(it.length<2)return;
  const mH=max(...it.map(r=>r.econ.netPerHr)),mE=max(...it.map(r=>r.econ.netEvUsd)),rw=(l,fn)=>[l,...it.map(fn)];
  showM(`Compare ${it.length} protocols ($${fI(st.cap)} · ${st.airdrop}% pool)`,mTbl(['Metric',...it.map(r=>E(r.name)+sm(E(r.category)))],[
    rw('Rank [P10–P90]',r=>`#${r.rank} [${r.rank_p10}–${r.rank_p90}]`),
    rw('Tier / Route',r=>`${TIERS[r.tier]} · ${E(r.econ.recommendedChain)} (${r.econ.tier})`),
    rw('TVL / 7d',r=>`${cUsd(r.tvl_usd)} (${r.change_7d==null?'n/a':(r.change_7d>0?'+':'')+fx(r.change_7d,1)+'%'})`),
    rw('Implied (IQR)',r=>`<b>${cUsd(r.implied_value_usd)}</b>${sm(`${cUsd(r.value_p25_usd)}–${cUsd(r.value_p75_usd)}`)}`),
    rw(`Lock-in Net EV ($${fI(st.cap)})`,r=>r.econ.netEvUsd===mE?sp('best',fU(mE,1)):fU(r.econ.netEvUsd,1)),
    rw('Lock-in Net / hr',r=>r.econ.netPerHr===mH?sp('best',`${fU(mH,1)}/h`):`${fU(r.econ.netPerHr,1)}/h`),
    rw('Must-hold window EV',r=>`${fU(r.econ.windowNetUsd,1)} (${r.econ.holdDays}d · ${fP(r.econ.windowOdds)})`),
    rw('Break-even cap / odds',r=>`${beC(r.econ)} / ${beO(r.econ)}`),
    rw('Verdict',r=>tag(r.econ.verdict))],'cmptbl'));
};
const openPal=()=>{
  showM('Quick jump &amp; actions','<input id="cmd-q" class="ci" type="search" placeholder="Jump to protocol, view, or Top FARM…"><ul class="clist" id="cmd-list"></ul>');
  const ren=q=>{const t=q.trim().toLowerCase(),fc=R.uiRows.filter(r=>r.econ.verdict==='FARM').length,li=(a,l,r)=>`<li>${B(a,`<span>${l}</span><b>${r}</b>`)}</li>`,hs=R.uiRows.filter(r=>!t||`${r.name} ${r.slug} ${r.category} ${r.chains.join(' ')}`.toLowerCase().includes(t)).slice(0,7);H('cmd-list',li('data-c="farm"','Filter: Top FARM by Net $/hr',`${fc} rows`)+li('data-c="cal"','Open: Model calibration &amp; audit','Tab')+li('data-c="csv"','Export: Filtered CSV','CSV')+hs.map(r=>li(`data-j="${E(r.slug)}"`,`#${r.rank} ${E(r.name)} (${E(r.category)})`,`${cUsd(r.implied_value_usd)} · ${r.econ.verdict}`)).join(''));};
  ren('');const i=$('cmd-q');i.focus();on(i,'input',()=>ren(i.value));
};
const exportCsv=()=>{
  const rows=fltSort(R.uiRows),q=v=>`"${String(v??'').replace(/"/g,'""')}"`,ls=['rank,slug,name,tier,category,chain,tvl_usd,change_7d,age_days,cond_usd,odds_12m,implied_usd,verdict,net_ev_usd,net_per_hr,window_net_usd,be_odds',...rows.map(r=>{const e=r.econ;return[r.rank,r.slug,r.name,r.tier,r.category,e.recommendedChain,r.tvl_usd,r.change_7d??'',r.age_days??'',r.conditional_value_usd,fx(r.launch_odds_12m,4),r.implied_value_usd,e.verdict,fx(e.netEvUsd),fx(e.netPerHr),fx(e.windowNetUsd),e.breakevenOdds!=null?fx(e.breakevenOdds,4):''].map(q).join(',');})],u=URL.createObjectURL(new Blob([ls.join('\n')],{type:'text/csv;charset=utf-8'})),a=D.createElement('a');
  a.href=u;a.download=`vantage-token-radar-${SN.as_of}.csv`;D.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(u);
};

const syncPin=()=>{const b=$('btn-compare');if(b){b.textContent=`Compare (${pin.length}/3)`;b.disabled=pin.length<2;}};
const togPin=sl=>{const i=pin.indexOf(sl);if(i>=0)pin.splice(i,1);else{if(pin.length>=3)pin.shift();pin.push(sl);}syncPin();rTbl();};
const rTbl=()=>H('table-mount',st.tab==='board'?renderBoard():renderPeers()),rEv=()=>H('ev-mount',renderCover());
const upd=d=>{ps(d);rEv();rTbl();},go=(d,p)=>{ps(d,p);rWork();};
const syncOv=()=>{
  const sel=R.uiRows.find(r=>r.slug===st.detail);
  if(!sel){if(DR.open)DR.close();DR.innerHTML='';D.body.classList.remove('lock');if(fBk?.isConnected)foc(fBk);fBk=null;}
  else{DR.innerHTML=renderDrawer(sel);if(!DR.open){fBk=D.activeElement;DR.showModal();D.body.classList.add('lock');DR.scrollTop=0;foc($('btn-close-drawer'));}}
  const cs=st.compare?st.compare.split(',').filter(s=>R.uiRows.some(r=>r.slug===s)).slice(0,3):[];
  if(cs.length>=2){pin.splice(0,pin.length,...cs);syncPin();rTbl();openCmp(cs);}else if(MD.open&&!$('cmd-q'))MD.close();
};
const clsD=()=>{ps({detail:''});syncOv();},clsM=()=>{if(MD.open)MD.close();if(st.compare)ps({compare:''});};
const rWork=()=>{
  const fid=D.activeElement?.id;ensureScen();renderHead();renderKpis();const p=st.tab==='peers';
  if(st.tab==='calibration')WA.innerHTML=renderAudit();
  else{WA.innerHTML=`${p?'':'<div id="ev-mount"></div>'}${dv('card',`${renderFbar(p)}${p?'':renderWbar()}<div id="table-mount"></div>`)}`;if(!p)rEv();rTbl();}
  if(fid)foc($(fid));syncOv();
};
const onH=()=>{const nx=rdH();if(st&&Object.keys(DEF).every(k=>k==='detail'||k==='compare'||nx[k]===st[k])){st=nx;syncOv();return;}st=nx;rWork();};

on($('btn-palette'),'click',openPal);
on(WA,'input',ev=>{const el=ev.target;if(el.id==='f-query')return upd({q:el.value});const k=({'s-cap':'cap','s-airdrop':'airdrop','s-carry':'carry'})[el.id];if(!k)return;ps({[k]:Number(el.value)});ensureScen();el.nextElementSibling.value=k==='cap'?`$${fI(st.cap)}`:k==='carry'?fx(st.carry):`${st.airdrop}%`;renderKpis();rEv();rTbl();});
on(WA,'change',ev=>{const k=({'f-cat':'cat','f-chain':'chain','f-verdict':'verdict'})[ev.target.id];if(k)upd({[k]:ev.target.value});});
on(WA,'click',ev=>{
  const b=ev.target.closest('button'),d=b?.dataset,tr=ev.target.closest('tr[data-slug]');
  if(d?.p)togPin(d.p);
  else if(b?.id==='btn-compare'){ps({compare:pin.join(',')},true);openCmp();}
  else if(d?.cmp3){const s=d.cmp3.split(',');pin.splice(0,pin.length,...s);syncPin();ps({compare:d.cmp3},true);openCmp(s);}
  else if(b?.id==='btn-csv')exportCsv();
  else if(d?.tf)go({tab:'board',tier:'all',verdict:'FARM',sort:'net_hr',dir:-1,compare:''});
  else if(d?.s){upd({sort:d.s,dir:st.sort===d.s?-st.dir:-1});foc(qs(`[data-s="${d.s}"]`));}
  else if(d?.t){D.querySelectorAll('[data-t]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));upd({tier:d.t});}
  else if(b?.id==='btn-reset')go({cap:DEF.cap,airdrop:DEF.airdrop,carry:DEF.carry});
  else if(d?.x)go({tier:'all',verdict:'all',cat:'',chain:'',q:'',sort:'implied',dir:-1});
  else if(tr&&!ev.target.closest('a')){tr.querySelector('a')?.focus();ps({detail:tr.dataset.slug},true);syncOv();}
});
on(DR,'cancel',e=>{e.preventDefault();clsD();});on(DR,'click',e=>{if(e.target.closest('#btn-close-drawer')||(e.target===DR&&e.clientX<DR.getBoundingClientRect().left))clsD();});
on(MD,'cancel',e=>{e.preventDefault();clsM();});on(MD,'click',e=>{const b=e.target.closest('button'),d=b?.dataset;if(d?.closeModal||e.target===MD)return clsM();if(d?.c){clsM();if(d.c==='farm')go({tab:'board',tier:'all',verdict:'FARM',sort:'net_hr',dir:-1});else if(d.c==='cal')go({tab:'calibration',detail:''});else exportCsv();}else if(d?.j){clsM();go({tab:'board',detail:d.j},true);}});
on(window,'keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();openPal();}else if(e.key==='/'&&!/INPUT|SELECT|TEXTAREA/.test(D.activeElement?.tagName||'')){e.preventDefault();$('f-query')?.focus();}});
on(window,'hashchange',onH);onH();})();
