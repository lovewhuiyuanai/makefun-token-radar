(function () {
'use strict';
const defaults = { capital: 2500, airdropPct: 10, oppAprPct: 4.5, carryExp: 0.45 };
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const bySlug = (a, b) => cmp(a.slug, b.slug);
const sum = a => a.reduce((x, y) => x + y, 0);
const mean = a => sum(a) / a.length;
const quant = (sorted, p) => {
	const x = (sorted.length - 1) * p, i = Math.floor(x);
	return sorted[i] + (x-i) * (sorted[Math.ceil(x)] - sorted[i]);
};
const ordered = a => a.sort((x, y) => x-y);
function mulberry32(seed) {
	return () => {
		seed = (seed + 0x6D2B79F5) | 0;
		let x = Math.imul(seed ^ seed >>> 15, 1 | seed);
		x ^= x + Math.imul(x ^ x >>> 7, x | 61);
		return ((x ^ x >>> 14) >>> 0) / 4294967296;
	};
}
function seedOf(s) {
	return Array.from(s.as_of).reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), s.protocols.length) >>> 0;
}
function shuffle(a, rng) {
	a = a.slice();
	for (let i = a.length-1; i > 0; --i) {
		const j = Math.floor(rng() * (i+1));
		[a[i], a[j]] = [a[j], a[i]];
	}
	return a;
}
const isPreToken = p => p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
const EXCL_CATS = ['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX'];
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCH_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
function excludedBy(p) {
	if (EXCL_CATS.includes(p.category)) {
		if (p.category === 'CEX') return 'CEX';
		return p.category.includes('Bridge') ? 'Bridge / Wrapper' : 'Staked / Restaked';
	}
	if (VERSIONED.test(p.name)) return 'Versioned release';
	if (EXCH_PREFIX.test(p.name)) return 'Exchange product';
	if (WRAPPED_WORD.test(p.name)) return /\bwrapped\b/i.test(p.name) ? 'Bridge / Wrapper' : 'Staked / Restaked';
	return '';
}
function partitionUniverse(s) {
	const watch = new Set(s.watchlist), live = [], excluded = [], rankedPool = [], cleanAll = [], valuePeers = [];
	for (const p of s.protocols.slice().sort(bySlug)) {
		const reason = excludedBy(p);
		if (!reason) cleanAll.push(p);
		if (!isPreToken(p)) {
			live.push(p);
			if (p.category !== 'CEX' && p.mcap_usd > 0 && p.tvl_usd > 0) valuePeers.push(p);
		} else if (reason) excluded.push({ ...p, exclude_reason: reason });
		else rankedPool.push({ ...p, tier: watch.has(p.slug) ? 'watchlist' : p.tvl_usd < s.floor_usd ? 'early' : 'off_wl' });
	}
	return { live, excluded, rankedPool, cleanAll, valuePeers };
}
function detectLiveSiblings(s, live) {
	const skip = new Set('meta open true gold hash zero blue coin swap base core safe bank cash omni real star moon fast high'.split(' '));
	const roots = new Map(), results = Object.create(null);
	for (const p of live.slice().sort(bySlug)) {
		const root = p.slug.split('-')[0];
		if (root.length >= 4 && !skip.has(root) && p.symbol && !roots.has(root)) roots.set(root, { slug: p.slug, symbol: p.symbol });
	}
	for (const p of s.protocols) if (isPreToken(p)) results[p.slug] = roots.get(p.slug.split('-')[0]) || null;
	return results;
}
const ageDays = (date, listed) => listed === null ? null : Math.max(0, (Date.parse(date)-Date.parse(listed))/86400000);
const years = d => d === null ? 5 : d/365;
const ageCurve = t => 1-Math.exp(-Math.pow(Math.max(0,t)/3, 1.5));
const logit = p => Math.log(p/(1-p));
const sigmoid = x => 1/(1+Math.exp(-x));
// In-place order statistic. The bootstrap reuses the scratch array at every iteration.
function select(a,k) {
	let l=0,h=a.length-1;
	while (l<h) {
		let i=l,j=h,pivot=a[(l+h)>>>1];
		while (i<=j) {
			while (a[i]<pivot) i++;
			while (a[j]>pivot) j--;
			if (i<=j) {const tmp=a[i];a[i++]=a[j];a[j--]=tmp;}
		}
		if (k<=j) h=j;
		else if (k>=i) l=i;
		else break;
	}
	return a[k];
}
// Residuals are deviations from the current regression surface. Re-estimate
// their normal-consistent median absolute scale at every weighted fit.
function huber(x, y) {
	const n = x.length, xm = mean(x), ym = mean(y);
	let xx = 0.0001, xy = 0;
	for (let i=0; i<n; i++) { xx += (x[i]-xm)**2; xy += (x[i]-xm)*(y[i]-ym); }
	let b = xy/xx, a = ym-b*xm;
	const abs=new Float64Array(n), mid=n>>>1;
	let mad=0;
	for (let iter=0; iter<28; iter++) {
		for (let i=0;i<n;i++) abs[i]=Math.abs(y[i]-a-b*x[i]);
		const hi=select(abs,mid);
		mad=1.4826*(n%2?hi:(hi+select(abs,mid-1))/2);
		const delta=Math.max(1e-8,1.35*mad);
		let sw=0, sx=0, sy=0, sxx=0.0001, sxy=0;
		for (let i=0; i<n; i++) {
			const u=x[i]-xm, v=y[i]-ym, w=Math.min(1,delta/Math.abs(y[i]-a-b*x[i]));
			sw+=w; sx+=w*u; sy+=w*v; sxx+=w*u*u; sxy+=w*u*v;
		}
		const slope=(sxy-sx*sy/sw)/(sxx-sx*sx/sw);
		const intercept=ym+sy/sw-slope*(xm+sx/sw);
		if (Math.abs(b-slope)+Math.abs(a-intercept)<1e-7) break;
		a=intercept; b=slope;
	}
	return { intercept:a, slope:b, mad, n };
}
function fitHuberSizeCurve(peers) {
	const x=peers.map(p=>Math.log(p.tvl_usd)), y=peers.map(p=>Math.log(p.mcap_usd));
	const m=huber(x,y), avg=mean(y), residual=ordered(y.map((v,i)=>v-m.intercept-m.slope*x[i]));
	return { ...m, r2:1-sum(residual.map(v=>v*v))/sum(y.map(v=>(v-avg)**2)),
		peersSummary:{ p10:quant(residual,0.1), p90:quant(residual,0.9), minTvl:Math.min(...peers.map(p=>p.tvl_usd)), maxTvl:Math.max(...peers.map(p=>p.tvl_usd)) } };
}
function computeConditionalValue(p, curve, carryExp=0.45) {
	const gClamp=clamp(p.change_7d || 0,-40,80), carryFactor=(1+gClamp/100)**clamp(carryExp,0,1);
	const tvlCarried=p.tvl_usd*carryFactor;
	return { tvlCarried, carryFactor, condValue:Math.exp(curve.intercept+curve.slope*Math.log(Math.max(1,tvlCarried))), gClamp, growthUnreported:p.change_7d===null };
}
// Solve small symmetric positive definite Newton systems by elimination.
function solve(a,b) {
	const n=b.length;
	for (let i=0;i<n;i++) for (let j=i+1;j<n;j++) {
		const f=a[j][i]/a[i][i];
		for (let k=i;k<n;k++) a[j][k]-=f*a[i][k];
		b[j]-=f*b[i];
	}
	for (let i=n-1;i>=0;i--) {
		for (let j=i+1;j<n;j++) b[i]-=a[i][j]*b[j];
		b[i]/=a[i][i];
	}
	return b;
}
const rawFeatures = (p,t,m) => [Math.log(p.tvl_usd),ageCurve(t),logit(m.categoryRates[p.category]?.rate ?? m.base)];
const oddsAt = (p,t,m) => sigmoid(rawFeatures(p,t,m).reduce((z,v,j)=>z+m.beta[j+1]*(v-m.mu[j])/m.sd[j],m.beta[0]));
function fitTokenOddsModel(rows,asOf,labels=rows.map(p=>Number(!isPreToken(p)))) {
	const base=clamp(mean(labels),1e-7,1-1e-7), categoryRates=Object.create(null);
	const ageBuckets=['< 6 mo','6–12 mo','1–1.5 yr','1.5–2 yr','2–3 yr','3+ yr','Unlisted'].map(label=>({label,n:0,tok:0}));
	const ages=rows.map(p=>ageDays(asOf,p.listed_at));
	rows.forEach((p,i)=>{
		const cat=categoryRates[p.category] ||= {n:0,tok:0};
		const d=ages[i], t=years(d), k=d===null?6:[0.5,1,1.5,2,3,Infinity].findIndex(end=>t<end);
		for (const group of [cat,ageBuckets[k]]) {group.n++; group.tok+=labels[i];}
	});
	for (const c of Object.values(categoryRates)) c.rate=(c.tok+4*base)/(c.n+4);
	for (const c of ageBuckets) c.rate=c.n?c.tok/c.n:null;
	const model={base,categoryRates,ageBuckets,n:rows.length};
	const raw=rows.map((p,i)=>rawFeatures(p,years(ages[i]),model));
	const mu=[0,1,2].map(j=>mean(raw.map(v=>v[j])));
	const sd=mu.map((v,j)=>Math.sqrt(mean(raw.map(x=>(x[j]-v)**2))) || 1);
	const X=raw.map(v=>[1,...v.map((u,j)=>(u-mu[j])/sd[j])]), beta=[logit(base),0,0,0];
	for (let iter=0;iter<24;iter++) {
		const g=beta.map((v,j)=>j?-3*v:0), h=beta.map((_,j)=>beta.map((__,k)=>j===k && j?3:0));
		X.forEach((x,i)=>{
			const p=sigmoid(x.reduce((z,v,j)=>z+v*beta[j],0)), w=p*(1-p);
			for (let j=0;j<4;j++) {
				g[j]+=x[j]*(labels[i]-p);
				for (let k=0;k<4;k++) h[j][k]+=w*x[j]*x[k];
			}
		});
		const step=solve(h,g);
		step.forEach((v,j)=>{beta[j]+=v;});
		if (Math.max(...step.map(Math.abs))<1e-8) break;
	}
	return {...model,mu,sd,beta};
}
function computeLaunchHazard12m(p,m,asOf) {
	const d=ageDays(asOf,p.listed_at), t=years(d), f=oddsAt(p,t,m), next=oddsAt(p,t+1,m);
	return {ageDays:d,tYrs:t,peerTokenRate:f,launchOdds12m:clamp((next-f)/Math.max(0.05,1-f),0.04,0.85),
		isLegacyHoldout:d===null || d>=1278, catTokenRate:m.categoryRates[p.category]?.rate ?? m.base};
}
const valueMetrics = errors => ({n:errors.length, medErr:Math.exp(quant(ordered(errors.map(Math.abs)),0.5)), rmsle:Math.sqrt(mean(errors.map(x=>x*x)))});
function oddsMetrics(pairs) {
	const pos=pairs.filter(r=>r.y), neg=pairs.filter(r=>!r.y);
	let wins=0;
	for (const a of pos) for (const b of neg) wins+=a.p>b.p?1:a.p===b.p?0.5:0;
	return {n:pairs.length,auc:wins/(pos.length*neg.length),brier:mean(pairs.map(r=>(r.p-r.y)**2)),baseBrier:mean(pairs.map(r=>(r.base-r.y)**2))};
}
function starter(p,asOf) {
	const days=ageDays(asOf,p.listed_at) ?? 365;
	return 0.25*p.tvl_usd*(1+clamp(p.change_7d||0,-60,120)/200)*(0.6+0.4*Math.min(days,1095)/1095);
}
// Fit an additional raw feature to training log residuals only, then test the augmented predictor.
function testValue(train,test,asOf,errors) {
	const m=fitHuberSizeCurve(train), predict=p=>m.intercept+m.slope*Math.log(p.tvl_usd);
	const residual=train.map(p=>Math.log(p.mcap_usd)-predict(p));
	const extra=[p=>p.change_7d||0,p=>ageDays(asOf,p.listed_at) ?? 365,p=>Math.log(Math.max(1,p.chains.length))];
	const additions=extra.map(feature=>{
		const x=train.map(feature), center=mean(x), scale=sum(x.map(v=>(v-center)**2));
		const b=sum(x.map((v,i)=>(v-center)*residual[i]))/(scale+0.0001);
		return p=>b*(feature(p)-center);
	});
	for (const p of test) {
		const y=Math.log(p.mcap_usd), e=predict(p)-y;
		errors[0].push(e); errors[1].push(Math.log(starter(p,asOf))-y);
		additions.forEach((add,j)=>errors[j+2].push(e+add(p)));
	}
}
function valueCV(peers,date) {
	const errors=[[],[],[],[],[]];
	for (let k=0;k<5;k++) testValue(peers.filter((_,i)=>i%5!==k),peers.filter((_,i)=>i%5===k),date,errors);
	return errors.map(valueMetrics);
}
function oddsTest(train,test,date) {
	const model=fitTokenOddsModel(train.map(r=>r.p),date,train.map(r=>r.y));
	return test.map(r=>({y:r.y,p:oddsAt(r.p,years(ageDays(date,r.p.listed_at)),model),base:model.base}));
}
function oddsCV(rows,labels,date) {
	const counts=[0,0], pairs=[];
	const records=rows.map((p,i)=>({p,y:labels[i],fold:counts[labels[i]]++%5}));
	for (let k=0;k<5;k++) pairs.push(...oddsTest(records.filter(r=>r.fold!==k),records.filter(r=>r.fold===k),date));
	return oddsMetrics(pairs);
}
function runOutOfSampleAudit(s) {
	const {valuePeers,cleanAll}=partitionUniverse(s), date=s.as_of, rng=mulberry32(seedOf(s));
	const cv=valueCV(valuePeers,date), dated=valuePeers.filter(p=>p.listed_at).sort((a,b)=>cmp(a.listed_at,b.listed_at)||bySlug(a,b));
	const cut=Math.floor(dated.length*0.65), walk=[[],[],[],[],[]];
	testValue(dated.slice(0,cut),dated.slice(cut),date,walk);
	const labels=cleanAll.map(p=>Number(!isPreToken(p))), odds=oddsCV(cleanAll,labels,date);
	const records=cleanAll.map((p,i)=>({p,y:labels[i]}));
	const split=oddsMetrics(oddsTest(records.filter(r=>r.p.tvl_usd<s.floor_usd),records.filter(r=>r.p.tvl_usd>=s.floor_usd),date));
	const v=[], rms=[], o=[], caps=valuePeers.map(p=>p.mcap_usd);
	for (let i=0;i<60;i++) {
		const perm=shuffle(caps,rng);
		const nullFit=valueCV(valuePeers.map((p,j)=>({...p,mcap_usd:perm[j]})),date)[0];
		v.push(nullFit.medErr); rms.push(nullFit.rmsle);
		o.push(oddsCV(cleanAll,shuffle(labels,rng),date).auc);
	}
	return {cv,walk:walk.slice(0,2).map(valueMetrics),walkTrain:cut,odds,split,
		valuePlacebo:{medErr:quant(ordered(v),0.5),rmsle:mean(rms),pValue:(1+rms.filter(x=>x<=cv[0].rmsle).length)/61},
		oddsPlacebo:{auc:mean(o),pValue:(1+o.filter(x=>x>=odds.auc).length)/61},shuffles:60};
}
function computeBootstrapBands(peers,rows,carryExp,seed) {
	const rng=mulberry32(seed), x=peers.map(p=>Math.log(p.tvl_usd)), y=peers.map(p=>Math.log(p.mcap_usd));
	const base=fitHuberSizeCurve(peers);
	const residuals=ordered(y.map((v,i)=>v-base.intercept-base.slope*x[i]));
	const noise=shuffle(Array.from({length:60},(_,i)=>Math.exp(quant(residuals,(i+0.5)/60))),rng);
	const inputs=rows.map(r=>Math.log(computeConditionalValue(r,base,carryExp).tvlCarried));
	const ranks=rows.map(()=>[]), values=rows.map(()=>[]), ids=rows.map((_,i)=>i);
	for (let b=0;b<60;b++) {
		const draw=x.map(()=>Math.floor(rng()*x.length));
		const m=huber(draw.map(i=>x[i]),draw.map(i=>y[i]));
		const scores=rows.map((r,i)=>Math.exp(m.intercept+m.slope*inputs[i])*r.launch_odds_12m);
		ids.sort((i,j)=>scores[j]-scores[i] || bySlug(rows[i],rows[j]));
		ids.forEach((i,j)=>{ranks[i].push(j+1);values[i].push(scores[i]*noise[b]);});
	}
	return rows.map((_,i)=>{
		ordered(ranks[i]); ordered(values[i]);
		return {value_p10_usd:Math.round(quant(values[i],0.1)),value_p90_usd:Math.round(quant(values[i],0.9)),
			rank_p10:Math.floor(quant(ranks[i],0.1)),rank_p90:Math.ceil(quant(ranks[i],0.9))};

	});
}
const heavy=new Set(['Ethereum','Bitcoin','Bittensor']);
const rollups=new Set('Base|Arbitrum|Optimism|Ink|zkSync Era|Starknet|Mantle|Linea|Scroll|Blast|Mode|World Chain|Manta|Morph|Unichain|Katana|Plume Mainnet|Mezo|BSquared|BOB|Swellchain|Citrea|Abstract'.split('|'));
const medium=chain=>heavy.has(chain)?2:rollups.has(chain)?1:0;
const profiles=[['Fast L1',0.35,0.15,0.25],['L2',1.2,0.4,0.8],['L1',14,6,10]];
const routes=[
	['Dexs|Liquidity Manager|Leveraged Farming',0.004,20,10,15,'provide liquidity to a documented pool','inspect the position range and rebalance only if needed'],
	['Derivatives|Basis Trading|Prediction Market|Options',0.003,20,10,15,'fund a supported margin or collateral account','review margin and funding before adjusting exposure'],
	['Lending|CDP|CDP Manager|Restaking|Staking Pool|Collateral Markets',0.0012,15,7,12,'supply an eligible collateral asset','check utilization and collateral health, then record the position'],
	['',0.001,15,6,12,'allocate to a documented eligible position','review receipts, allocation and eligibility in the account history']
];
const actions={
	'CDP':'deposit collateral in a documented minting vault', 'CDP Manager':'fund a supported collateral vault',
	'Restaking':'delegate through a supported restaking position','Staking Pool':'stake through a documented pool',
	'Risk Curators':'deposit into a supported curator vault','Onchain Capital Allocator':'subscribe to a documented allocation vault',
	'Yield':'deposit into an eligible yield position','Yield Aggregator':'deposit into a documented strategy vault',
	'RWA':'check investor eligibility and fund an accessible asset pool','Stablecoin Wrapper':'wrap an eligible stablecoin through the documented interface',
	'Insurance':'check covered events and obtain a supported cover quote','Prediction Market':'check market terms and fund a capped-risk position'
};
const routeFor=cat=>routes.find(r=>r[0].split('|').includes(cat)) || routes[3];
function computeFarmEconomics(row,params=defaults) {
	const recommendedChain=row.chains.slice().sort((a,b)=>medium(a)-medium(b)||cmp(a,b))[0] || 'Unreported';
	const [tier,setupGas,weeklyGas,exitGas]=profiles[recommendedChain==='Unreported'?2:medium(recommendedChain)];
	const [,frictionRate,setupMin,weeklyMin,exitMin]=routeFor(row.category);
	const d=row.age_days, holdDays=d!==null && d<180?90:d!==null && d<540?60:45, weeks=Math.ceil(holdDays/7);
	const gasTotalUsd=setupGas+weeklyGas*weeks+exitGas, grossYieldRate=params.airdropPct/100*row.implied_value_usd/row.tvl_usd;
	const oppRate=params.oppAprPct/100*holdDays/365, carryCostRate=oppRate+frictionRate;
	const grossEvUsd=grossYieldRate*params.capital, oppCostUsd=oppRate*params.capital, frictionUsd=frictionRate*params.capital;
	const totalCostUsd=gasTotalUsd+oppCostUsd+frictionUsd, netEvUsd=grossEvUsd-totalCostUsd;
	const totalHours=(setupMin+weeklyMin*weeks+exitMin)/60, netPerHr=netEvUsd/totalHours;
	const breakevenCapital=grossYieldRate>carryCostRate?Math.round(gasTotalUsd/(grossYieldRate-carryCostRate)):null;
	const verdict=row.live_sibling?(netEvUsd>0?'MARGINAL':'SKIP'):netEvUsd>=5 && netPerHr>=8?'FARM':netEvUsd>-4?'MARGINAL':'SKIP';
	const gasSaved=row.chains.includes('Ethereum') && recommendedChain!=='Ethereum'?24+weeks*6-gasTotalUsd:0;
	return {recommendedChain,tier,setupGas,weeklyGas,exitGas,setupMin,weeklyMin,exitMin,holdDays,weeks,gasTotalUsd,
		grossEvUsd,oppCostUsd,frictionRate,frictionUsd,totalCostUsd,netEvUsd,totalHours,netPerHr,grossYieldRate,carryCostRate,breakevenCapital,verdict,gasSaved};
}
const money=x=>(x<0?'−$':'$')+Math.abs(x).toFixed(2);
function buildConcreteFarmPlan(r,e,p=defaults) {
	const chain=e.recommendedChain, route=routeFor(r.category);
	const flow=r.change_7d===null?'7-day TVL flow unreported':('7-day TVL '+(r.change_7d>0?'+':'')+r.change_7d.toFixed(2)+'%');
	const notes=[r.tier==='off_wl'?'Parent link inferred from watchlist omission.':'',
		r.live_sibling?'Prefix match to '+r.live_sibling.symbol+'; verify the sibling token.':'',r.isLegacyHoldout?'Legacy holdout; limited age signal.':''].filter(Boolean).join(' ');
	const step=(title,text,cost,time)=>({title,text,cost,time,fullText:title+' — '+text+' | '+cost+' · '+time});
	return [
		step('Prepare wallet','For '+r.name+', select '+chain+' and verify the chain ID and official contract before signing.'+(e.gasSaved?' Avoid Ethereum L1 and save '+money(e.gasSaved)+' in modeled gas.':''),'No transaction','Within setup'),
		step('Open position','On '+chain+', '+(actions[r.category] || route[5])+' for '+r.name+' using $'+p.capital+'. Confirm supported assets, caps and the exit path first.',money(e.setupGas)+' setup gas',e.setupMin+' min'),
		step('Weekly check','For '+e.weeks+' weeks on '+chain+', '+route[6]+'. Check published points rules before assuming an action qualifies.',money(e.weeklyGas)+'/week',e.weeklyMin+' min/week'),
		step('Monitor dilution','Hold '+r.name+' for '+e.holdDays+' days in this scenario. Track your share as deposits change; '+flow+'. Opportunity cost assumes '+p.oppAprPct+'% APR.',money(e.oppCostUsd)+' carry',e.holdDays+' days'),
		step('Apply verdict',e.verdict+' · Gross '+money(e.grossEvUsd)+' - Cost '+money(e.totalCostUsd)+' = Net '+money(e.netEvUsd)+' ('+money(e.netPerHr)+'/hr). '+(e.breakevenCapital===null?'No positive capital breaks even.':'Break-even capital $'+e.breakevenCapital+'.')+(notes?' '+notes:''),money(e.totalCostUsd)+' total',e.totalHours.toFixed(2)+' hr total'),
		step('Verify and unwind','Find the official points or claim page in '+r.name+' docs. Never pay claim fees. Withdraw on '+chain+', revoke approvals and reconcile the final receipt.',money(e.exitGas)+' exit gas',e.exitMin+' min')
	];
}
function boardIssue(s,rows) {
	const known=new Set(s.protocols.map(p=>p.slug)), seen=new Set();
	if (rows.length<100 || rows.length>4000) return 'Row count outside gate';
	for (let i=0;i<rows.length;i++) {
		const r=rows[i], v=r.implied_value_usd, prev=rows[i-1];
		if (!known.has(r.slug) || seen.has(r.slug) || !/^\S{1,128}$/.test(r.slug) || !r.name.trim()) return 'Invalid identity: '+r.slug;
		if (r.rank!==i+1 || !Number.isSafeInteger(v) || v<1 || v>1e14 || (prev && (prev.implied_value_usd<v || (prev.implied_value_usd===v && bySlug(prev,r)>0)))) return 'Invalid rank or value: '+r.slug;
		if (r.farm_steps.length!==6 || r.farm_steps.some(x=>typeof x!=='string' || x.trim().length<60 || x.trim().length>480)) return 'Invalid plan: '+r.slug;
		seen.add(r.slug);
	}
	if (s.watchlist.some(slug=>!seen.has(slug))) return 'Missing watchlist slug';
	return rows[0].implied_value_usd===rows[rows.length-1].implied_value_usd?'Constant values':null;
}
function ledgerFor(u) {
	const ranked=u.rankedPool.length, live=u.live.length, excluded=u.excluded.length;
	const count=t=>u.rankedPool.filter(r=>r.tier===t).length;
	return {ranked,live,excluded,total:ranked+live+excluded,watchlist:count('watchlist'),early:count('early'),off_wl:count('off_wl')};
}
function scoreScenario(s,params,fit) {
	const {sizeCurve,oddsModel,audit,universe:u,siblings}=fit;
	const rows=u.rankedPool.map(p=>{
		const value=computeConditionalValue(p,sizeCurve,params.carryExp), odds=computeLaunchHazard12m(p,oddsModel,s.as_of);
		return {...p,token_status:'No token on record',age_days:odds.ageDays,live_sibling:siblings[p.slug],isLegacyHoldout:odds.isLegacyHoldout,
			conditional_value_usd:value.condValue,implied_value_usd:Math.max(1,Math.round(value.condValue*odds.launchOdds12m)),
			launch_odds_12m:odds.launchOdds12m,peer_token_rate:odds.peerTokenRate,catTokenRate:odds.catTokenRate};
	}).sort((a,b)=>b.implied_value_usd-a.implied_value_usd || bySlug(a,b));
	const bands=computeBootstrapBands(u.valuePeers,rows,params.carryExp,seedOf(s));
	const uiRows=rows.map((r,i)=>{
		const econ=computeFarmEconomics(r,params), steps=buildConcreteFarmPlan(r,econ,params);
		return {...r,...bands[i],rank:i+1,farm_verdict:econ.verdict,farm_net_usd:econ.netEvUsd,farm_net_per_hr:econ.netPerHr,
			farm_steps:steps.map(s=>s.fullText),econ,steps};
	});
	const boardRows=uiRows.map(({econ,steps,...r})=>r), issue=boardIssue(s,boardRows);
	if (issue) throw Error(issue);
	return {boardRows,uiRows,livePeers:u.live,excludedRows:u.excluded,ledger:ledgerFor(u),sizeCurve,oddsModel,audit,params,fit};
}
function buildFullRadar(s,params=defaults) {
	const universe=partitionUniverse(s);
	const fit={universe,sizeCurve:fitHuberSizeCurve(universe.valuePeers),oddsModel:fitTokenOddsModel(universe.cleanAll,s.as_of),
		audit:runOutOfSampleAudit(s),siblings:detectLiveSiblings(s,universe.live)};
	return scoreScenario(s,{...defaults,...params},fit);
}
const api={defaults,isPreToken,partitionUniverse,detectLiveSiblings,fitHuberSizeCurve,computeConditionalValue,fitTokenOddsModel,
	computeLaunchHazard12m,runOutOfSampleAudit,computeBootstrapBands,computeFarmEconomics,buildConcreteFarmPlan,buildFullRadar,
	scoreScenario,boardIssue,seedOf};
if (typeof window!=='undefined') window.VantageModel=api;
globalThis.VantageModel=api;
if (typeof module!=='undefined' && module.exports) module.exports=api;
})();

