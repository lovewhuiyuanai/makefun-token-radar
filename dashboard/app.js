(function () {
'use strict';
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const model = window.VantageModel, packet = window.VANTAGE_INPUT;
if (!packet || !model) {
	$('workspace').textContent = 'The local snapshot is missing. Open dashboard/index.html inside the prepared output directory.';
	return;
}
const {snapshot, boardCheck} = packet;
const base = model.buildFullRadar(snapshot,model.defaults), L = base.ledger, audit = base.audit;
let radar = base, state, drawerOpener, previousParams = '';
const integer = x => Math.round(x).toLocaleString('en-US');
const compact = x => {
	if (x == null) return '—';
	for (const [scale,unit] of [[1e9,'B'],[1e6,'M'],[1e3,'K']]) if (Math.abs(x)>=scale) {
		const v=x/scale, d=Math.abs(v)>=100?0:Math.abs(v)>=10?1:2;
		return '$'+(d?v.toFixed(d):Math.round(v))+unit;
	}
	return '$'+integer(x);
};
const usd = x => (x<0?'−$':'$')+Math.abs(x).toFixed(2);
const pct = (v,n=1) => (100*v).toFixed(n)+'%';
const fixed = v => v.toFixed(3);
const tierNames = {watchlist:'WL',early:'Early',off_wl:'Parent'};
const tabNames = {board:'Pre-token board',peers:'Live-token peers',calibration:'Model & audit'};
const sortKeys = {implied:'implied_value_usd',tvl:'tvl_usd',change_7d:'change_7d',age:'age_days',odds:'launch_odds_12m',net_ev:'farm_net_usd',net_hr:'farm_net_per_hr'};
const pill = (s,c=s) => `<span class="pill ${esc(c)}">${esc(s)}</span>`;
const age = d => d===null?'Unlisted':d<365?`${d}d`:`${(d/365).toFixed(1)}y`;
const growth = n => n===null?'<span class="muted">7d n/a</span>':`<span class="${n<0?'negative':'positive'}">${n>0?'+':''}${n.toFixed(1)}%</span>`;
const tags = r => pill(tierNames[r.tier],r.tier)+(r.live_sibling?pill('Sibling','sibling'):'')+(r.isLegacyHoldout?pill('Legacy','legacy'):'');
const link = (title,delta,cls='') => `<a class="${cls}" href="#${esc(makeHash({...state,...delta}))}">${esc(title)}</a>`;
const defaultState={tab:'board',tier:'all',verdict:'all',cat:'',chain:'',q:'',sort:'implied',dir:-1,detail:'',cap:model.defaults.capital,airdrop:model.defaults.airdropPct,carry:model.defaults.carryExp};
const defaultKey=[model.defaults.capital,model.defaults.airdropPct,model.defaults.carryExp].join('/');
function readHash() {
	const query=new URLSearchParams(location.hash.slice(1)), result={...defaultState};
	for (const [k,v] of query) if (Object.hasOwn(result,k)) result[k]=v;
	for (const [k,opts] of Object.entries({tab:Object.keys(tabNames),tier:['all',...Object.keys(tierNames)],verdict:['all','FARM','MARGINAL','SKIP'],sort:Object.keys(sortKeys)})) {
		if (!opts.includes(result[k])) result[k]=defaultState[k];
	}
	result.dir=Number(result.dir)===1?1:-1;
	for (const [k,min,max] of [['cap',100,50000],['airdrop',0,25],['carry',0,1]]) {
		const n=Number(result[k]);
		result[k]=Number.isFinite(n)?Math.max(min,Math.min(max,n)):defaultState[k];
	}
	return result;
}
function makeHash(s) {
	const p=new URLSearchParams();
	for (const k of Object.keys(defaultState)) if (s[k]!==defaultState[k] || k==='tab') p.set(k,s[k]);
	return p.toString();
}
function change(delta,push=false) {
	state={...state,...delta};
	const hash='#'+makeHash(state);
	if (hash!==location.hash) history[push?'pushState':'replaceState'](null,'',hash);
	for (const a of $('tabs').children) a.hash=makeHash({...state,tab:a.dataset.tab,detail:''});
}
function verifyBrowserRefit(r,check) {
	const rows=new Map(r.boardRows.map(p=>[p.slug,p]));
	let match=0, diff=0;
	for (const [slug,rank,value] of check.rows) {
		const p=rows.get(slug);
		if (!p) continue;
		diff=Math.max(diff,Math.abs(value-p.implied_value_usd));
		if (rank===p.rank && value===p.implied_value_usd) match++;
	}
	const watch=snapshot.watchlist.filter(s=>rows.has(s)).length;
	const ok=match===check.count && rows.size===check.count && watch===check.watchlist_count && L.total===snapshot.protocols.length;
	return `<div class="integrity ${ok?'':'failed'}"><i>${ok?'✓':'!'}</i><span>${match}/${check.count} browser-refitted, $${integer(diff)} max diff vs board.json <em>·</em> ${watch}/${check.watchlist_count} watchlist <em>·</em> ${L.total}/${snapshot.protocols.length} accounted</span></div>`;
}
const integrity=verifyBrowserRefit(base,boardCheck);
function scenario() {
	const key=[state.cap,state.airdrop,state.carry].join('/');
	if (previousParams===key) return;
	const params={...model.defaults,capital:state.cap,airdropPct:state.airdrop,carryExp:state.carry};
	radar=key===defaultKey?base:model.scoreScenario(snapshot,params,base.fit);
	previousParams=key;
}
function metric(title,number,desc) {
	return `<article class="metric"><div class="kicker">${title}</div><strong>${number}</strong><small>${desc}</small></article>`;
}
function renderMetrics() {
	if (state.tab==='calibration') { $('metrics').innerHTML=''; $('metrics').hidden=true; return; }
	$('metrics').hidden=false;
	const counts={FARM:0,MARGINAL:0,SKIP:0};
	radar.uiRows.forEach(r=>counts[r.farm_verdict]++);
	$('metrics').innerHTML=metric(`${L.total}-protocol ledger`,`${L.ranked} <b>ranked</b>`,`${L.watchlist}/${snapshot.watchlist.length} WL · ${L.early} early · ${L.off_wl} parent<br>${L.live} live · ${L.excluded} excluded`)+
		metric('Value model proof',`×${audit.cv[0].medErr.toFixed(2)} <b>median error</b>`,`5-fold vs starter ×${audit.cv[1].medErr.toFixed(2)}<br>Walk-forward ×${audit.walk[0].medErr.toFixed(2)} · placebo p ${fixed(audit.valuePlacebo.pValue)}`)+
		metric('12m launch odds proof',`${fixed(audit.odds.auc)} <b>CV AUC</b>`,`Token-status Brier ${fixed(audit.odds.brier)}<br>≥ ${compact(snapshot.floor_usd)} split AUC ${fixed(audit.split.auc)}`)+
		metric('Pro-rata farm verdicts',`${counts.FARM} <b>farm</b><span class="mini-distribution" style="--farm:${100*counts.FARM/L.ranked}%;--marg:${100*(counts.FARM+counts.MARGINAL)/L.ranked}%"></span>`,`${counts.MARGINAL} marginal · ${counts.SKIP} skip<br>$${integer(state.cap)} capital · ${state.airdrop}% pool`);
}
function renderHeading() {
	const titles={board:'Pre-token radar',peers:'Live-token peers',calibration:'Model calibration'};
	const desc={board:'Protocols ranked by conditional token value × estimated 12-month launch odds.',peers:'Observed token records and the market caps behind the valuation curve.',calibration:'Out-of-sample evidence, model assumptions and the complete protocol ledger.'};
	$('heading').innerHTML=`<div class="heading-row"><h1>${titles[state.tab]}</h1><span class="edition">AS OF ${esc(snapshot.as_of)}</span></div><p>${desc[state.tab]}</p>${integrity}`;
	$('tabs').innerHTML=Object.entries(tabNames).map(([k,v])=>`<a data-tab="${k}" ${state.tab===k?'aria-current="page"':''} href="#${esc(makeHash({...state,tab:k,detail:''}))}">${v}</a>`).join('');
	$('date').textContent=snapshot.as_of;
}
function options(values,current,all) {
	return `<option value="">${all}</option>`+values.map(v=>`<option ${v===current?'selected':''} value="${esc(v)}">${esc(v)}</option>`).join('');
}
function filters(peers=false) {
	const pool=peers?radar.livePeers:radar.uiRows;
	const cats=[...new Set(pool.map(p=>p.category).filter(Boolean))].sort(), chains=[...new Set(pool.flatMap(p=>p.chains))].sort();
	return `<div class="filters"><div class="search"><span aria-hidden="true">⌕</span><input id="q" type="search" aria-label="Search protocols" placeholder="Search protocols…" value="${esc(state.q)}"></div>
		${peers?'':`<div class="segments" aria-label="Protocol tier">${['all','watchlist','early','off_wl'].map((k,i)=>`<button data-tier="${k}" aria-pressed="${k===state.tier}">${['All tiers','Watchlist','Early','Parent'][i]}</button>`).join('')}</div>`}
		<select id="cat" aria-label="Category">${options(cats,state.cat,'All categories')}</select><select id="chain" aria-label="Chain">${options(chains,state.chain,'All chains')}</select>
		${peers?'':`<select id="verdict" aria-label="Farm verdict">${['all','FARM','MARGINAL','SKIP'].map(v=>`<option ${v===state.verdict?'selected':''} value="${v}">${v==='all'?'All verdicts':v}</option>`).join('')}</select>`}</div>`;
}
function slider(key,title,min,max,step,val) {
	return `<label class="slider"><span>${title}</span><input aria-label="${title}" id="${key}" type="range" min="${min}" max="${max}" step="${step}" value="${state[key]}"><output for="${key}">${val}</output></label>`;
}
function whatIf() {
	return `<div class="whatif"><b>What-if</b>${slider('cap','Capital',100,50000,100,'$'+integer(state.cap))}${slider('airdrop','Pool',0,25,0.25,state.airdrop+'%')}${slider('carry','7d carry',0,1,0.01,state.carry.toFixed(2))}<button id="reset" class="text-btn">Reset</button></div>`;
}
function matches(p) {
	return (!state.cat || state.cat===p.category) && (!state.chain || p.chains.includes(state.chain)) &&
		(!state.q || [p.name,p.slug,p.category,p.symbol,...p.chains].join(' ').toLowerCase().includes(state.q.trim().toLowerCase()));
}
function sortBtn(k,title) {
	const current=state.sort===k;
	return `<button class="sort ${current?'active':''}" data-sort="${k}" aria-label="Sort by ${title}">${title} <span aria-hidden="true">${current?(state.dir===1?'↑':'↓'):'↕'}</span></button>`;
}
function boardTable() {
	const rows=radar.uiRows.filter(r=>matches(r) && (state.tier==='all'||state.tier===r.tier) && (state.verdict==='all'||state.verdict===r.farm_verdict));
	const key=sortKeys[state.sort];
	rows.sort((a,b)=>{
		const x=a[key], y=b[key];
		return (x===null)-(y===null) || (x-y)*state.dir || (a.slug<b.slug?-1:a.slug>b.slug?1:0);
	});
	const max=radar.uiRows[0].implied_value_usd;
	const tr=rows.map(r=>`<tr data-slug="${esc(r.slug)}">
		<td class="rank"><b>${String(r.rank).padStart(2,'0')}</b><small>${r.rank_p10}–${r.rank_p90}</small></td>
		<td class="identity">${link(r.name,{detail:r.slug},'protocol')}<small>${esc(r.category || 'Unclassified')} · ${esc(r.econ.recommendedChain)} <span class="badges">${tags(r)}</span></small></td>
		<td><b>${compact(r.tvl_usd)}</b><small>${growth(r.change_7d)}</small></td><td>${age(r.age_days)}</td>
		<td>${compact(r.conditional_value_usd)}<small>× ${pct(r.launch_odds_12m)}</small></td>
		<td class="implied"><b>${compact(r.implied_value_usd)}</b><span class="value-bar"><i style="width:${100*r.implied_value_usd/max}%"></i></span><small>${compact(r.value_p10_usd)}–${compact(r.value_p90_usd)}</small></td>
		<td>${pill(r.farm_verdict)}<small>${usd(r.farm_net_usd)} · ${usd(r.farm_net_per_hr)}/h</small></td><td class="record">No token on record</td></tr>`).join('');
	return `<div class="table-caption"><strong>Ranked protocols</strong><span>${rows.length} / ${L.ranked}</span>${radar!==base?'<b class="scenario-tag">What-if scenario · integrity checked at defaults</b>':''}</div>
		<div class="scroll"><table class="board"><thead><tr><th>Rank<small>P10–P90</small></th><th>Protocol</th><th>${sortBtn('tvl','TVL')} / ${sortBtn('change_7d','7d')}</th><th>${sortBtn('age','Age')}</th><th>Cond. × ${sortBtn('odds','12m odds')}</th><th>${sortBtn('implied','Implied value')}</th><th>${sortBtn('net_ev','Net EV')} / ${sortBtn('net_hr','Hr')}</th><th>Record</th></tr></thead><tbody>${tr}</tbody></table></div>${rows.length?'':empty()}`;
}
const empty=()=>'<div class="empty"><b>No matching protocols</b><button data-clear>Clear filters</button></div>';
function renderLivePeersView() {
	const rows=radar.livePeers.filter(matches).sort((a,b)=>(b.mcap_usd??-1)-(a.mcap_usd??-1) || (a.slug<b.slug?-1:1));
	const m=radar.sizeCurve;
	return `<div class="table-caption"><strong>Observed market records</strong><span>${rows.length} / ${L.live} · ${m.n} non-CEX calibration peers</span></div>
		<div class="scroll"><table><thead><tr>${['Protocol','Category','Symbol','TVL','7d','Actual cap','Huber predicted','Mcap / TVL'].map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>
		${rows.map(p=>`<tr><td><b>${esc(p.name)}</b></td><td>${esc(p.category)}</td><td>${esc(p.symbol || '—')}</td><td>${compact(p.tvl_usd)}</td><td>${growth(p.change_7d)}</td><td>${compact(p.mcap_usd)}</td><td>${compact(model.computeConditionalValue(p,m,0).condValue)}</td><td>${p.mcap_usd===null?'—':(p.mcap_usd/p.tvl_usd).toFixed(3)+'×'}</td></tr>`).join('')}</tbody></table></div>${rows.length?'':empty()}`;
}
function renderSizeCurveSvg(selected=null) {
	const m=radar.sizeCurve, peers=radar.fit.universe.valuePeers, s=m.peersSummary;
	const carried=selected?model.computeConditionalValue(selected,m,state.carry):null;
	const width=488,height=selected?174:198,left=56,right=14,top=22,bottom=30, xmax=width-right,ymax=height-bottom;
	const loX=6,hiX=Math.ceil(Math.log10(Math.max(s.maxTvl,carried?.tvlCarried || 1)));
	const loY=Math.floor(Math.log10(Math.min(...peers.map(p=>p.mcap_usd)))),hiY=Math.ceil(Math.log10(Math.max(...peers.map(p=>p.mcap_usd))));
	const x=v=>left+(Math.log10(v)-loX)/(hiX-loX)*(xmax-left);
	const y=v=>ymax-(Math.log10(v)-loY)/(hiY-loY)*(ymax-top);
	const curve=(xx,spread=0)=>y(Math.exp(m.intercept+m.slope*xx*Math.LN10+spread));
	const line=(x1,y1,x2,y2,cls)=>`<line class="${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
	let grid='';
	for(let i=loX;i<=hiX;i++) {
		const pos=x(10**i);
		grid+=line(pos,top,pos,ymax,'grid')+`<text x="${pos}" y="${ymax+14}" text-anchor="middle">${compact(10**i)}</text>`;
	}
	for(let i=loY;i<=hiY;i+=2) {
		const pos=y(10**i);
		grid+=line(left,pos,xmax,pos,'grid')+`<text x="${left-6}" y="${pos+3}" text-anchor="end">${compact(10**i)}</text>`;
	}
	let marker='';
	if(selected) {
		const xx=x(carried.tvlCarried),yy=y(carried.condValue), end=xx>(xmax+left)/2;
		marker=line(xx,top,xx,ymax,'cross')+line(left,yy,xmax,yy,'cross')+
			`<circle class="selected-dot" cx="${xx}" cy="${yy}" r="4"/><text class="point-label" x="${xx+(end?-7:7)}" y="${yy-7}" text-anchor="${end?'end':'start'}">${esc(selected.name)}</text>`;
	}
	return `<svg class="chart scatter" viewBox="0 0 ${width} ${height}" role="img" aria-label="Log-scale TVL versus market cap for ${peers.length} calibration peers${selected?', with '+esc(selected.name)+' at its conditional value':''}">
		${grid}<svg x="${left}" y="${top}" width="${xmax-left}" height="${ymax-top}" viewBox="${left} ${top} ${xmax-left} ${ymax-top}">
		<polygon class="band" points="${left},${curve(loX,s.p10)} ${xmax},${curve(hiX,s.p10)} ${xmax},${curve(hiX,s.p90)} ${left},${curve(loX,s.p90)}"/>
		${peers.map(p=>`<circle class="peer-dot" cx="${x(p.tvl_usd)}" cy="${y(p.mcap_usd)}" r="2.4"><title>${esc(p.name)} · ${compact(p.mcap_usd)}</title></circle>`).join('')}
		${line(left,curve(loX),xmax,curve(hiX),'fit-line')}${selected?'':line(left,y(0.25*10**loX),xmax,y(0.25*10**hiX),'starter-line')}${marker}</svg>
		<text x="${left}" y="${height-1}">TVL (USD, log scale)</text><text x="${left-6}" y="11" text-anchor="end">Cap</text></svg>
		<div class="legend"><span class="dot-key">Peers</span><span class="line-key">Huber fit</span><span class="band-key">80% residual band</span>${selected?'':'<span class="dash-key">0.25 × TVL</span>'}</div>`;
}
function ratesSvg() {
	const m=radar.oddsModel, cats=Object.entries(m.categoryRates).sort((a,b)=>b[1].n-a[1].n || (a[0]<b[0]?-1:1)).slice(0,5);
	let bars='', y=18;
	function bar(title,rate,n,cls) {
		const width=226*(rate??0);
		bars+=`<text x="0" y="${y}">${esc(title)}</text><rect class="track" x="136" y="${y-8}" width="226" height="7" rx="2"/><rect class="${cls}" x="136" y="${y-8}" width="${width}" height="7" rx="2"/><text x="375" y="${y}">${rate===null?'—':pct(rate,0)} · n ${n}</text>`;
		y+=15;
	}
	m.ageBuckets.forEach(b=>bar(b.label,b.rate,b.n,'age-bar')); y+=9;
	cats.forEach(([cat,b])=>bar(cat,b.tok/b.n,b.n,'cat-bar'));
	return `<svg class="chart rates" viewBox="0 0 466 ${y}" role="img" aria-label="Recorded-token prevalence by listing age and the five largest categories">${bars}</svg>
		<div class="legend"><span class="band-key">Listing age</span><span class="line-key">Largest categories · observed rates</span></div>`;
}
function facts(entries) {
	return `<dl class="facts">${entries.map(([name,value])=>`<div><dt>${name}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
}
function renderDetailDrawer(r) {
	const e=r.econ,m=radar.sizeCurve,c=model.computeConditionalValue(r,m,state.carry);
	return `<header class="drawer-head"><button class="close" id="close" aria-label="Close protocol details">×</button>
		<div class="kicker">Rank #${r.rank} <span>· bootstrap ${r.rank_p10}–${r.rank_p90}</span></div>
		<h2 id="detail-name">${esc(r.name)}</h2><p>${esc(r.category)} · ${r.chains.map(esc).join(' / ')}</p>
		<div class="detail-badges">${tags(r)}${pill(e.verdict)}<span>Records no token on DefiLlama</span></div></header>
		<div class="drawer-body drawer-grid"><div class="drawer-col"><section><h3>Valuation waterfall</h3>
		${facts([['Snapshot TVL',compact(r.tvl_usd)],['Damped 4-week carry',`${c.carryFactor.toFixed(3)}× → ${compact(c.tvlCarried)}`],['Huber conditional value',compact(r.conditional_value_usd)],['12-month launch hazard',pct(r.launch_odds_12m)]])}
		<p class="note">Peer token rate F(t) ${pct(r.peer_token_rate)} · Category rate ${pct(r.catTokenRate)} · Age ${age(r.age_days)}${c.growthUnreported?' · 7d unreported':''}.</p>
		<div class="highlight"><span>Implied launch value<b>${compact(r.implied_value_usd)}</b></span><small>80% peer band<br>${compact(r.value_p10_usd)}–${compact(r.value_p90_usd)}</small></div></section>
		<section><h3>Where ${esc(r.name)} fits</h3>${renderSizeCurveSvg(r)}</section>
		<section><div class="section-head"><h3>Pro-rata farm economics</h3>${pill(e.verdict)}</div>
		<p class="note">$${integer(state.cap)} on ${esc(e.recommendedChain)} (${e.tier}) · ${e.holdDays}d${e.gasSaved?' · Saves '+usd(e.gasSaved)+' vs ETH L1':''}.</p>
		${facts([['Gross EV · '+state.airdrop+'% pool',usd(e.grossEvUsd)],['Gas · setup + weekly + exit','−'+usd(e.gasTotalUsd)],['Opportunity · '+radar.params.oppAprPct+'% APR','−'+usd(e.oppCostUsd)],['Friction · '+pct(e.frictionRate,2),'−'+usd(e.frictionUsd)],['Net EV / active hr',usd(e.netEvUsd)+' / '+usd(e.netPerHr)],['Break-even capital',e.breakevenCapital===null?'No positive break-even':'$'+integer(e.breakevenCapital)]])}
		</section></div><div class="drawer-col"><section><h3>Concrete 6-step farm playbook</h3>
		<p class="note">Exact steps mirrored in board.json. Gross EV spans 12m; costs span the ${e.holdDays}-day hold.</p>
		<ol class="playbook">${r.steps.map((step,i)=>`<li><span>${String(i+1).padStart(2,'0')}</span><div><h4>${esc(step.title)}</h4><p>${esc(step.text)}</p><div class="step-meta"><small>${esc(step.cost)}</small><small>${esc(step.time)}</small></div></div></li>`).join('')}</ol></section></div></div>`;
}
function auditTable(headers,rows) {
	return `<div class="scroll"><table class="audit-table"><thead><tr>${headers.map(c=>`<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map((c,i)=>i===0?`<th>${c}</th>`:`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function renderCalibrationView() {
	const a=audit,m=radar.sizeCurve, om=radar.oddsModel;
	const metricRow=(name,v)=>[name,v.n,'×'+v.medErr.toFixed(2),fixed(v.rmsle)];
	const groups=new Map();
	for(const p of radar.excludedRows) {
		if(!groups.has(p.exclude_reason)) groups.set(p.exclude_reason,[]);
		groups.get(p.exclude_reason).push(p);
	}
	const ledgerRow=(name,rows)=>[name,rows.length,rows.slice(0,3).map(p=>esc(p.name)).join(' · ')];
	return `<div class="audit-grid"><article class="panel"><h2>Conditional value</h2><p>Held-out live-token market caps · lower error is better</p>
		${auditTable(['Validation','Test n','Med. error','RMSLE'],[metricRow('5-fold · Huber',a.cv[0]),metricRow('5-fold · starter',a.cv[1]),metricRow('Walk-forward · Huber',a.walk[0]),metricRow('Walk-forward · starter',a.walk[1]),...['+ raw 7d','+ raw age','+ log chains'].map((n,i)=>metricRow(n,a.cv[i+2]))])}
		<p>Walk-forward fits the oldest ${a.walkTrain} dated peers. All three extra features increase held-out RMSLE. The production curve uses TVL alone. Value bands combine 60 bootstrap fits with peer residuals. Rank bands vary only the fit.</p>
		<div class="audit-foot">60 shuffled caps · median error ×${a.valuePlacebo.medErr.toFixed(2)} · RMSLE p = ${fixed(a.valuePlacebo.pValue)}</div></article>
		<article class="panel"><h2>Tokenization & launch odds</h2><p>Held-out token status · higher AUC and lower Brier are better</p>
		${auditTable(['Validation','Test n','AUC','Brier'],[['Stratified 5-fold',a.odds.n,fixed(a.odds.auc),fixed(a.odds.brier)],['Fold base rate',a.odds.n,'—',fixed(a.odds.baseBrier)],['Train small → ≥ '+compact(snapshot.floor_usd),a.split.n,fixed(a.split.auc),fixed(a.split.brier)],['Size-split base rate',a.split.n,'—',fixed(a.split.baseBrier)]])}
		<p>Category rates and feature scales are refit inside each training fold. The 12-month scenario advances listing age by one year along the fitted Weibull age curve. Unlisted ages use a five-year proxy. The conditional annual hazard is bounded at 4–85%. This snapshot contains no future launch outcomes.</p>
		<div class="audit-foot">60 shuffled labels · mean AUC ${fixed(a.oddsPlacebo.auc)} · AUC p = ${fixed(a.oddsPlacebo.pValue)}</div></article>
		<article class="panel"><h2>Market cap vs. TVL</h2><p>ln(cap) = ${m.intercept.toFixed(3)} + ${m.slope.toFixed(3)} × ln(TVL) · ${m.n} non-CEX peers</p>${renderSizeCurveSvg()}</article>
		<article class="panel"><h2>Tokenization by cohort</h2><p>Share with a token record across ${om.n} clean protocols</p>${ratesSvg()}</article></div>
		<article class="panel ledger"><h2>${L.total}-protocol accounting ledger</h2><p>Every protocol appears once. Parent links are inferred from the supplied watchlist and its published rules.</p>
		${auditTable(['Population','Count','Examples'],[...Object.entries(tierNames).map(([t,label])=>ledgerRow('Ranked · '+label,radar.fit.universe.rankedPool.filter(r=>r.tier===t))),ledgerRow('Live-token record',radar.livePeers),...Array.from(groups,([name,rows])=>ledgerRow('Excluded · '+name,rows)),['Total',L.total,`${L.ranked} ranked + ${L.live} live + ${L.excluded} excluded`]])}</article>`;
}
const drawer=$('drawer');
function syncDrawer() {
	const r=radar.uiRows.find(p=>p.slug===state.detail);
	if(!r) {
		if(drawer.open) drawer.close();
		drawer.replaceChildren();
		document.body.classList.remove('detail-open');
		if(drawerOpener?.isConnected) drawerOpener.focus({preventScroll:true});
		drawerOpener=null;
		return;
	}
	drawer.innerHTML=renderDetailDrawer(r);
	if(!drawer.open) {
		drawerOpener=document.activeElement;
		drawer.showModal();
		document.body.classList.add('detail-open');
		drawer.scrollTop=0;
		$('close').focus({preventScroll:true});
	}
}
function closeDrawer() {
	change({detail:''}); syncDrawer();
}
function results() {
	$('results').innerHTML=state.tab==='board'?boardTable():renderLivePeersView();
}
function renderAll() {
	const active=document.activeElement?.id;
	scenario(); renderHeading(); renderMetrics();
	const el=$('workspace');
	if(state.tab==='calibration') el.innerHTML=renderCalibrationView();
	else {
		el.innerHTML=`<div class="surface">${filters(state.tab==='peers')}${state.tab==='board'?whatIf():''}<div id="results"></div></div>`;
		results();
	}
	if(active && $(active)) $(active).focus({preventScroll:true});
	syncDrawer();
}
function navigate() {
	const next=readHash();
	if(state && Object.keys(defaultState).every(k=>k==='detail'||next[k]===state[k])) {
		state=next; syncDrawer(); return;
	}
	state=next; renderAll();
}
$('workspace').addEventListener('input',event=>{
	const el=event.target,k=el.id;
	if(k==='q') {change({q:el.value});results();}
	if(['cap','airdrop','carry'].includes(k)) {
		change({[k]:Number(el.value)}); scenario();
		el.nextElementSibling.value=k==='cap'?'$'+integer(state.cap):k==='carry'?state.carry.toFixed(2):state.airdrop+'%';
		renderMetrics();results();
	}
});
$('workspace').addEventListener('change',event=>{
	const el=event.target;
	if(['cat','chain','verdict'].includes(el.id)) {change({[el.id]:el.value});results();}
});
$('workspace').addEventListener('click',event=>{
	const b=event.target.closest('button'), row=event.target.closest('tr[data-slug]');
	if(b?.dataset.sort) {
		const sort=b.dataset.sort;
		change({sort,dir:state.sort===sort?-state.dir:-1});results();
		document.querySelector(`[data-sort="${sort}"]`)?.focus({preventScroll:true});
	} else if(b?.dataset.tier) {
		change({tier:b.dataset.tier});
		for(const x of document.querySelectorAll('[data-tier]')) x.setAttribute('aria-pressed',String(x===b));
		results();
	} else if(b?.id==='reset') {
		change({cap:model.defaults.capital,airdrop:model.defaults.airdropPct,carry:model.defaults.carryExp});renderAll();
	} else if(b?.hasAttribute('data-clear')) {
		change({tier:'all',verdict:'all',cat:'',chain:'',q:''});renderAll();$('q').focus();
	} else if(row && !event.target.closest('a')) {
		row.querySelector('a').focus();change({detail:row.dataset.slug},true);syncDrawer();
	}
});
drawer.addEventListener('cancel',e=>{e.preventDefault();closeDrawer();});
drawer.addEventListener('click',e=>{
	if(e.target.closest('#close') || (e.target===drawer && e.clientX<drawer.getBoundingClientRect().left)) closeDrawer();
});
window.addEventListener('hashchange',navigate);
navigate();
})();
