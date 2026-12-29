/* PL5 V17.0.0 — adaptive expert ensemble with leakage-free walk-forward evaluation. */
(function(root){
  'use strict';
  const MODELS=Object.freeze([
    {id:'adaptive',name:'V17自适应专家模型',wins:[100,300,500],adaptive:true},
    {id:'100',name:'近100期',wins:[100]},
    {id:'150',name:'近150期',wins:[150]},
    {id:'300',name:'近300期',wins:[300]},
    {id:'500',name:'近500期',wins:[500]},
    {id:'1000',name:'近1000期',wins:[1000]},
    {id:'blend',name:'100/300/500期融合',wins:[100,300,500]},
    {id:'blend1000',name:'100/300/500/1000期融合',wins:[100,300,500,1000]}
  ]);
  const ADAPTIVE_STRATEGIES=Object.freeze([
    {id:'blend',name:'稳态融合'},
    {id:'short',name:'短期动量'},
    {id:'medium',name:'中期平滑'},
    {id:'long',name:'长期锚定'},
    {id:'decay',name:'指数衰减'},
    {id:'gap',name:'遗漏回归'},
    {id:'transition',name:'状态转移'}
  ]);
  const ADAPTIVE_MIN=120,ADAPTIVE_META_WINDOW=240,ADAPTIVE_PRIOR_N=80,ADAPTIVE_BASE=.8;
  const PAIR_WINDOWS=Object.freeze([20,30,40,50,60,70,80,90,100]);
  const PAIR_MODELS=Object.freeze(PAIR_WINDOWS.map(w=>({id:'w'+w,name:'近'+w+'期',wins:[w],window:w})));
  const POS=['万位','千位','百位','十位'];
  const MODES=Object.freeze({
    four8:Object.freeze({id:'four8',name:'四位8码',positions:Object.freeze([0,1,2,3]),k:8,basePosition:.8,baseAll:.8**4}),
    duo7:Object.freeze({id:'duo7',name:'万十7码',positions:Object.freeze([0,3]),k:7,basePosition:.7,baseAll:.7**2}),
    wanShi7:Object.freeze({id:'wanShi7',name:'万十7码',positions:Object.freeze([0,3]),k:7,basePosition:.7,baseAll:.7**2}),
    qianBai7:Object.freeze({id:'qianBai7',name:'千百7码',positions:Object.freeze([1,2]),k:7,basePosition:.7,baseAll:.7**2}),
    wanQian7:Object.freeze({id:'wanQian7',name:'万千7码',positions:Object.freeze([0,1]),k:7,basePosition:.7,baseAll:.7**2}),
    baiShi7:Object.freeze({id:'baiShi7',name:'百十7码',positions:Object.freeze([2,3]),k:7,basePosition:.7,baseAll:.7**2})
  });
  const modeOf=id=>MODES[id]||MODES.four8;
  const isPair=id=>id==='duo7'||id==='wanShi7'||id==='qianBai7'||id==='wanQian7'||id==='baiShi7';
  function validDate(v){if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const t=new Date(v+'T00:00:00Z');return Number.isFinite(t.getTime())&&t.toISOString().slice(0,10)===v;}
  function validate(rows,{min=1}={}){
    if(!Array.isArray(rows)||rows.length<min)throw Error('有效数据不足'+min+'期');let previous='',prevDate='';const seen=new Set();
    return rows.map((x,i)=>{const issue=String(x.issue??'').trim(),date=String(x.date??'').trim(),n=String(x.n??x.number??'').trim();
      if(!/^\d{7}$/.test(issue)||!validDate(date)||!/^[0-9]{5}$/.test(n)||issue.slice(0,4)!==date.slice(0,4))throw Error('第'+(i+1)+'条记录格式异常');
      if(seen.has(issue)||issue<=previous||date<prevDate)throw Error('第'+(i+1)+'条期号重复、乱序或日期倒退');seen.add(issue);previous=issue;prevDate=date;return {issue,date,n};});
  }
  function parseCSV(input,min=1){const raw=String(input).replace(/^\uFEFF/,'').replace(/\\r\\n/g,'\n').replace(/\\n/g,'\n').replace(/\\r/g,'\n');const lines=raw.trim().split(/\r?\n/);const header=lines[0].trim().toLowerCase().replace(/"/g,'').replace(/\s/g,'');if(header!=='issue,date,number'&&header!=='issue,date,n')throw Error('CSV表头必须为 issue,date,number');const rows=lines.slice(1).filter(l=>l.trim()).map((l,i)=>{const c=l.split(',').map(x=>x.trim().replace(/^["']|["']$/g,''));if(c.length!==3)throw Error('CSV第'+(i+2)+'行格式异常');return {issue:c[0],date:c[1],n:c[2]};});return validate(rows,{min});}
  function parseJSON(input,min=1){const rows=Array.isArray(input)?input:(input?.data||input?.rows||input?.result);if(!Array.isArray(rows))throw Error('JSON缺少有效数据数组');return validate(rows.map(x=>({issue:String(x.issue??x.period??''),date:String(x.date??x.drawDate??'').slice(0,10),n:String(x.n??x.number??x.winningNumber??x.numbers??x.code??'').replace(/\s|,|\+/g,'')})),{min});}
  function verifyReplacement(current,incoming){if(!current.length)return true;const map=new Map(incoming.map(r=>[r.issue,r]));if(incoming.at(-1).issue<current.at(-1).issue)throw Error('远程最新期号早于本机数据');for(const row of current){const x=map.get(row.issue);if(!x||x.n!==row.n||x.date!==row.date)throw Error('历史记录与本机冲突（'+row.issue+'），为保护数据拒绝覆盖');}return true;}
  function freq(rows,p){const a=Array(10).fill(0);for(const row of rows)a[Number(row.n[p])]++;return a;}
  function prefix(rows){const out=Array.from({length:4},()=>Array.from({length:10},()=>new Uint32Array(rows.length+1)));for(let i=0;i<rows.length;i++)for(let p=0;p<4;p++){const digit=Number(rows[i].n[p]);for(let d=0;d<10;d++)out[p][d][i+1]=out[p][d][i]+Number(d===digit);}return out;}
  function rankAt(pref,i,p,model,k=8){if(i<Math.max(...model.wins))return [];const denominator=1500;const a=Array.from({length:10},(_,d)=>({d,score:model.wins.reduce((s,w)=>s+(pref[p][d][i]-pref[p][d][i-w])*(denominator/w),0)}));a.sort((x,y)=>y.score-x.score||x.d-y.d);return a.slice(0,k).map(x=>({d:x.d,v:x.score/(denominator*model.wins.length)}));}
  function addWindowScore(out,pref,i,p,w,weight){const start=Math.max(0,i-w),n=Math.max(1,i-start);for(let d=0;d<10;d++)out[d]+=weight*(pref[p][d][i]-pref[p][d][start])/n;}
  function strategyScores(pref,rows,i,p,id){
    const out=Array(10).fill(0);
    if(id==='blend'){addWindowScore(out,pref,i,p,100,.35);addWindowScore(out,pref,i,p,300,.35);addWindowScore(out,pref,i,p,500,.30);return out;}
    if(id==='short'){addWindowScore(out,pref,i,p,18,.65);addWindowScore(out,pref,i,p,48,.35);return out;}
    if(id==='medium'){addWindowScore(out,pref,i,p,60,.60);addWindowScore(out,pref,i,p,150,.40);return out;}
    if(id==='long'){addWindowScore(out,pref,i,p,300,.55);addWindowScore(out,pref,i,p,500,.45);return out;}
    if(id==='decay'){
      const start=Math.max(0,i-150),half=24;let total=0;
      for(let j=i-1;j>=start;j--){const weight=Math.exp(-(i-1-j)/half);out[Number(rows[j].n[p])]+=weight;total+=weight;}
      if(total)for(let d=0;d<10;d++)out[d]/=total;return out;
    }
    if(id==='gap'){
      const start=Math.max(0,i-300),n=Math.max(1,i-start),counts=Array(10).fill(0),maxGap=Math.log1p(Math.min(120,n+20));
      for(let j=start;j<i;j++)counts[Number(rows[j].n[p])]++;
      for(let d=0;d<10;d++){let gap=0;for(let j=i-1;j>=start;j--){gap++;if(Number(rows[j].n[p])===d)break;}out[d]=.65*(Math.log1p(Math.min(120,gap))/maxGap)+.35*(1-counts[d]/Math.max(1,Math.max(...counts)));}
      return out;
    }
    if(id==='transition'){
      if(i<2)return strategyScores(pref,rows,i,p,'medium');
      const previous=Number(rows[i-1].n[p]),start=Math.max(1,i-360),counts=Array(10).fill(0);let total=0;
      for(let j=start;j<i;j++)if(Number(rows[j-1].n[p])===previous){counts[Number(rows[j].n[p])]++;total++;}
      if(total<10)return strategyScores(pref,rows,i,p,'medium');
      for(let d=0;d<10;d++)out[d]=.8*(counts[d]+1)/(total+10)+.2*(pref[p][d][i]-pref[p][d][Math.max(0,i-100)])/Math.max(1,Math.min(100,i));
      return out;
    }
    return strategyScores(pref,rows,i,p,'blend');
  }
  function tieValue(rows,i,p,d){return hash((rows[i-1]?.issue||String(i))+'|adaptive|'+p+'|'+d);}
  function rankedDigits(scores,rows,i,p,k=8){const a=scores.map((score,d)=>({d,score,tie:tieValue(rows,i,p,d)}));a.sort((x,y)=>y.score-x.score||x.tie-y.tie);return a.slice(0,k).map(x=>x.d);}
  function normalizedRankScore(scores){const min=Math.min(...scores),max=Math.max(...scores),den=max-min||1;return scores.map(x=>(x-min)/den);}
  function adaptiveWeights(sums,counts){const rates=sums.map((x,j)=>(x+ADAPTIVE_BASE*ADAPTIVE_PRIOR_N)/(counts[j]+ADAPTIVE_PRIOR_N)),max=Math.max(...rates),temperature=.035,ex=rates.map(x=>Math.exp((x-max)/temperature)),z=ex.reduce((a,b)=>a+b,0)||1;return {rates,weights:ex.map(x=>x/z)};}
  function adaptiveWalk(rows){
    if(!Array.isArray(rows)||rows.length<ADAPTIVE_MIN)return {byIndex:[],latest:null};
    const pref=prefix(rows),S=ADAPTIVE_STRATEGIES,N=rows.length,byIndex=Array(N+1),sums=Array.from({length:4},()=>Array(S.length).fill(0)),counts=Array.from({length:4},()=>Array(S.length).fill(0)),queues=Array.from({length:4},()=>Array.from({length:S.length},()=>[]));
    for(let i=ADAPTIVE_MIN;i<=N;i++){
      const picks=[],candidatePicks=[],meta=[];
      for(let p=0;p<4;p++){
        const {rates,weights}=adaptiveWeights(sums[p],counts[p]),scores=S.map(s=>strategyScores(pref,rows,i,p,s.id)),cp=scores.map(score=>rankedDigits(score,rows,i,p,8)),combined=Array(10).fill(0);
        for(let s=0;s<S.length;s++){const r=normalizedRankScore(scores[s]);for(let d=0;d<10;d++)combined[d]+=weights[s]*r[d];}
        const best=weights.indexOf(Math.max(...weights)),useAdaptive=best>0&&weights[best]>=.35&&rates[best]-rates[0]>=.02;
        const selected=useAdaptive?rankedDigits(combined,rows,i,p,8):cp[0];picks.push(selected);candidatePicks.push(cp);
        const chosen=useAdaptive?S[best]:S[0];meta.push({position:POS[p],strategy:chosen.id,strategyName:chosen.name,adaptiveUsed:useAdaptive,rates:rates.map(x=>Number(x.toFixed(4))),weights:weights.map(x=>Number(x.toFixed(4)))});
      }
      byIndex[i]={picks,meta,candidatePicks};
      if(i<N){
        for(let p=0;p<4;p++)for(let s=0;s<S.length;s++){const hit=Number(candidatePicks[p][s].includes(Number(rows[i].n[p]))),q=queues[p][s];q.push(hit);sums[p][s]+=hit;counts[p][s]++;if(q.length>ADAPTIVE_META_WINDOW)sums[p][s]-=q.shift();if(counts[p][s]>ADAPTIVE_META_WINDOW)counts[p][s]--;}
      }
    }
    return {byIndex,latest:byIndex[N]};
  }
  function adaptivePredictions(rows){const pref=prefix(rows),walk=adaptiveWalk(rows),current=walk.latest;if(current?.picks)return current.picks;const blend=MODELS.find(m=>m.id==='blend');return Array.from({length:4},(_,p)=>rankAt(pref,rows.length,p,blend,8).map(x=>x.d));}
  function adaptiveInfo(rows){return adaptiveWalk(rows).latest?.meta||[];}
  function rank(rows,p,id='blend',k=8){const list=isPair(id)?PAIR_MODELS:MODELS,model=list.find(x=>x.id===id)||list.at(-1);if(model.adaptive)return adaptivePredictions(rows)[p].slice(0,k).map(d=>({d,v:1}));return rankAt(prefix(rows),rows.length,p,model,k);}
  function predictions(rows,mode='four8'){const cfg=modeOf(mode),pref=prefix(rows),list=isPair(mode)?PAIR_MODELS:MODELS,out={};for(const m of list){if(m.adaptive){out[m.id]=adaptivePredictions(rows).slice(0,cfg.positions.length);continue;}if(rows.length>=Math.max(...m.wins))out[m.id]=cfg.positions.map(p=>rankAt(pref,rows.length,p,m,cfg.k).map(x=>x.d));}return out;}
  function validPicks(picks,mode='four8'){const cfg=modeOf(mode);return Array.isArray(picks)&&picks.length===cfg.positions.length&&picks.every(a=>Array.isArray(a)&&a.length===cfg.k&&new Set(a).size===cfg.k&&a.every(n=>Number.isInteger(n)&&n>=0&&n<=9));}
  function hit(picks,actual,mode='four8'){const cfg=modeOf(mode);return picks.map((d,p)=>d.includes(Number(actual[cfg.positions[p]])));}
  function hash(s){let h=2166136261;for(const ch of s){h^=ch.charCodeAt(0);h=Math.imul(h,16777619);}return h>>>0;}
  function randomPicks(issue,p,k=8){let x=hash('pl5-baseline-v3|'+issue+'|'+p)||1;const next=()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return x>>>0;};const digits=[0,1,2,3,4,5,6,7,8,9];for(let j=9;j>0;j--){const q=Math.floor(next()/4294967296*(j+1));[digits[j],digits[q]]=[digits[q],digits[j]];}return digits.slice(0,k);}
  function pairResult(pref,i,draw,mode,model){const cfg=modeOf(mode),picks=cfg.positions.map(p=>rankAt(pref,i,p,model,cfg.k).map(x=>x.d)),hits=hit(picks,draw.n,mode);return {hits,hitCount:hits.filter(Boolean).length};}
  function pairWindowStats(rows,mode='wanShi7'){
    if(!Array.isArray(rows)||rows.length<101)return [];
    const pref=prefix(rows),N=rows.length,cfg=modeOf(mode),out=PAIR_MODELS.map(m=>({id:m.id,name:m.name,window:m.window,fullN:0,fullAll:0,r500N:0,r500All:0,r100N:0,r100All:0}));
    const start500=Math.max(100,N-500),start100=Math.max(100,N-100);
    for(let i=100;i<N;i++)for(let j=0;j<PAIR_MODELS.length;j++){
      const m=PAIR_MODELS[j],v=pairResult(pref,i,rows[i],mode,m),all=v.hitCount===cfg.positions.length,o=out[j];o.fullN++;o.fullAll+=Number(all);if(i>=start500){o.r500N++;o.r500All+=Number(all);}if(i>=start100){o.r100N++;o.r100All+=Number(all);}
    }
    return out.map(o=>{o.fullRate=o.fullAll/o.fullN;o.r500Rate=o.r500All/o.r500N;o.r100Rate=o.r100All/o.r100N;o.score=.5*o.fullRate+.3*o.r500Rate+.2*o.r100Rate;return o;});
  }
  function selectPairModel(rows,mode='wanShi7'){const stats=pairWindowStats(rows,mode);if(!stats.length)return PAIR_MODELS.at(-1);return stats.slice().sort((a,b)=>b.score-a.score||b.fullRate-a.fullRate||b.r500Rate-a.r500Rate||a.window-b.window)[0];}
  function evaluate(rows){
    if(rows.length<501)return {records:[],duoRecords:[],qianBaiRecords:[],wanQianRecords:[],baiShiRecords:[],pairRecords:[],pairStats:{},pairChoices:{},first:null,last:null};
    const pref=prefix(rows),records=[],pairRecords=[],adaptive=adaptiveWalk(rows);
    for(let i=500;i<rows.length;i++){
      const draw=rows[i],results={};
      for(const m of MODELS){
        let picks;
        if(m.adaptive)picks=adaptive.byIndex[i]?.picks||adaptivePredictions(rows.slice(0,i));
        else{if(i<Math.max(...m.wins))continue;picks=Array.from({length:4},(_,p)=>rankAt(pref,i,p,m).map(x=>x.d));}
        const hits=hit(picks,draw.n);results[m.id]={hits,hitCount:hits.filter(Boolean).length};
      }
      const rp=Array.from({length:4},(_,p)=>randomPicks(draw.issue,p)),rh=hit(rp,draw.n);results.random={hits:rh,hitCount:rh.filter(Boolean).length};records.push({issue:draw.issue,date:draw.date,actual:draw.n,results});
    }
    for(let i=100;i<rows.length;i++){
      const draw=rows[i],pairResults={wanShi7:{},qianBai7:{},wanQian7:{},baiShi7:{}};
      for(const m of PAIR_MODELS){for(const mode of ['wanShi7','qianBai7','wanQian7','baiShi7'])pairResults[mode][m.id]=pairResult(pref,i,draw,mode,m);}
      const randomPairs={wanShi7:[0,3],qianBai7:[1,2],wanQian7:[0,1],baiShi7:[2,3]};
      for(const [mode,positions] of Object.entries(randomPairs)){const rp=positions.map(p=>randomPicks(draw.issue,p,7)),rh=hit(rp,draw.n,mode);pairResults[mode].random={hits:rh,hitCount:rh.filter(Boolean).length};}pairRecords.push({issue:draw.issue,date:draw.date,actual:draw.n,results:pairResults});
    }
    const duoRecords=pairRecords.map(r=>({...r,results:r.results.wanShi7})),qianBaiRecords=pairRecords.map(r=>({...r,results:r.results.qianBai7})),wanQianRecords=pairRecords.map(r=>({...r,results:r.results.wanQian7})),baiShiRecords=pairRecords.map(r=>({...r,results:r.results.baiShi7}));
    const pairModes=['wanShi7','qianBai7','wanQian7','baiShi7'],pairStats=Object.fromEntries(pairModes.map(mode=>[mode,pairWindowStats(rows,mode)])),pairChoices=Object.fromEntries(pairModes.map(mode=>[mode,selectPairModel(rows,mode).id]));
    return {records,duoRecords,qianBaiRecords,wanQianRecords,baiShiRecords,pairRecords,pairStats,pairChoices,first:records[0]?.issue??null,last:records.at(-1)?.issue??null,pairFirst:pairRecords[0]?.issue??null,pairLast:pairRecords.at(-1)?.issue??null,adaptiveLatest:adaptive.latest?.meta||[]};
  }
  function wilson(k,n,z=1.959963984540054){if(!n)return [0,0];const p=k/n,z2=z*z,den=1+z2/n,center=(p+z2/(2*n))/den,half=z*Math.sqrt((p*(1-p)+z2/(4*n))/n)/den;return [Math.max(0,center-half),Math.min(1,center+half)];}
  function summarize(records,id,mode='four8'){const cfg=modeOf(mode),count=cfg.positions.length,usable=records.filter(r=>r.results?.[id]&&r.results[id].hits?.length===count),n=usable.length,positions=Array(count).fill(0),distribution=Array(count+1).fill(0);for(const r of usable){const v=r.results[id];v.hits.forEach((h,p)=>{if(h)positions[p]++;});if(Number.isInteger(v.hitCount)&&v.hitCount>=0&&v.hitCount<=count)distribution[v.hitCount]++;}const all=distribution[count],rate=n?all/n:0,ci=wilson(all,n);return {n,positions,posRates:positions.map(x=>n?x/n:0),all,rate,ci,distribution,delta:rate-cfg.baseAll};}
  const api={MODELS,ADAPTIVE_STRATEGIES,PAIR_WINDOWS,PAIR_MODELS,MODES,modeOf,isPair,POS,BASE_POSITION:.8,BASE_ALL:.8**4,validate,parseCSV,parseJSON,verifyReplacement,freq,prefix,rankAt,rank,strategyScores,adaptivePredictions,adaptiveInfo,adaptiveWalk,predictions,validPicks,hit,randomPicks,pairWindowStats,selectPairModel,evaluate,wilson,summarize};
  root.PL5=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
