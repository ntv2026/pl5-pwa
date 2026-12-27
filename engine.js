/* PL5 V16.3.0 — deterministic, leakage-free, four-position eight-code engine. */
(function(root){
  'use strict';
  const MODELS=Object.freeze([
    {id:'100',name:'近100期',wins:[100]},
    {id:'150',name:'近150期',wins:[150]},
    {id:'300',name:'近300期',wins:[300]},
    {id:'500',name:'近500期',wins:[500]},
    {id:'blend',name:'100/300/500融合',wins:[100,300,500]}
  ]);
  const POS=['万位','千位','百位','十位'], BASE_POSITION=.8, BASE_ALL=.8**4;
  const MODES=Object.freeze({
    four8:Object.freeze({id:'four8',name:'四位8码',positions:Object.freeze([0,1,2,3]),k:8,basePosition:.8,baseAll:.8**4}),
    duo7:Object.freeze({id:'duo7',name:'万十7码',positions:Object.freeze([0,3]),k:7,basePosition:.7,baseAll:.7**2})
  });
  const modeOf=id=>MODES[id]||MODES.four8;
  function validDate(v){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
    const t=new Date(v+'T00:00:00Z');return Number.isFinite(t.getTime())&&t.toISOString().slice(0,10)===v;
  }
  function validate(rows,{min=1}={}){
    if(!Array.isArray(rows)||rows.length<min)throw Error('有效数据不足'+min+'期');
    let previous='',prevDate='';const seen=new Set();
    return rows.map((x,i)=>{
      const issue=String(x.issue??'').trim(),date=String(x.date??'').trim(),n=String(x.n??x.number??'').trim();
      if(!/^\d{7}$/.test(issue)||!validDate(date)||!/^\d{5}$/.test(n)||issue.slice(0,4)!==date.slice(0,4))throw Error('第'+(i+1)+'条记录格式异常');
      if(seen.has(issue)||issue<=previous||date<prevDate)throw Error('第'+(i+1)+'条期号重复、乱序或日期倒退');
      seen.add(issue);previous=issue;prevDate=date;return {issue,date,n};
    });
  }
  function parseCSV(input,min=1){
    const lines=String(input).replace(/^\uFEFF/,'').trim().split(/\r?\n/);
    if(lines[0].trim().toLowerCase().replace(/"/g,'')!=='issue,date,number')throw Error('CSV表头必须为 issue,date,number');
    const rows=lines.slice(1).filter(l=>l.trim()).map((l,i)=>{
      const c=l.split(',').map(x=>x.trim().replace(/^["']|["']$/g,''));
      if(c.length!==3)throw Error('CSV第'+(i+2)+'行格式异常');
      return {issue:c[0],date:c[1],n:c[2]};
    });
    return validate(rows,{min});
  }
  function parseJSON(input,min=1){
    const rows=Array.isArray(input)?input:(input?.data||input?.rows||input?.result);
    if(!Array.isArray(rows))throw Error('JSON缺少有效数据数组');
    return validate(rows.map(x=>({issue:String(x.issue??x.period??''),date:String(x.date??x.drawDate??'').slice(0,10),n:String(x.n??x.number??x.winningNumber??x.numbers??x.code??'').replace(/\s|,|\+/g,'')})),{min});
  }
  function verifyReplacement(current,incoming){
    if(!current.length)return true;
    const map=new Map(incoming.map(r=>[r.issue,r]));
    if(incoming.at(-1).issue<current.at(-1).issue)throw Error('远程最新期号早于本机数据');
    for(const row of current){
      const x=map.get(row.issue);
      if(!x||x.n!==row.n||x.date!==row.date)throw Error('历史记录与本机冲突（'+row.issue+'），为保护数据拒绝覆盖');
    }
    return true;
  }
  function freq(rows,p){const a=Array(10).fill(0);for(const row of rows)a[Number(row.n[p])]++;return a;}
  function prefix(rows){
    const out=Array.from({length:4},()=>Array.from({length:10},()=>new Uint32Array(rows.length+1)));
    for(let i=0;i<rows.length;i++)for(let p=0;p<4;p++){
      const digit=Number(rows[i].n[p]);
      for(let d=0;d<10;d++)out[p][d][i+1]=out[p][d][i]+Number(d===digit);
    }
    return out;
  }
  function rankAt(pref,i,p,model,k=8){
    if(i<Math.max(...model.wins))return [];
    // All model window weights are exact integers with common denominator 1500.
    // This avoids floating-point tie drift; equal scores use digit ascending.
    const a=Array.from({length:10},(_,d)=>({
      d,score:model.wins.reduce((s,w)=>s+(pref[p][d][i]-pref[p][d][i-w])*(1500/w),0)
    }));
    a.sort((x,y)=>y.score-x.score||x.d-y.d);
    return a.slice(0,k).map(x=>({d:x.d,v:x.score/(1500*model.wins.length)}));
  }
  function rank(rows,p,id='blend',k=8){
    const model=MODELS.find(x=>x.id===id)||MODELS.at(-1);
    return rankAt(prefix(rows),rows.length,p,model,k);
  }
  function predictions(rows,mode='four8'){
    const cfg=modeOf(mode),pref=prefix(rows),out={};
    for(const m of MODELS)if(rows.length>=Math.max(...m.wins))out[m.id]=cfg.positions.map(p=>rankAt(pref,rows.length,p,m,cfg.k).map(x=>x.d));
    return out;
  }
  function validPicks(picks,mode='four8'){
    const cfg=modeOf(mode);
    return Array.isArray(picks)&&picks.length===cfg.positions.length&&picks.every(a=>Array.isArray(a)&&a.length===cfg.k&&new Set(a).size===cfg.k&&a.every(n=>Number.isInteger(n)&&n>=0&&n<=9));
  }
  function hit(picks,actual,mode='four8'){const cfg=modeOf(mode);return picks.map((d,p)=>d.includes(Number(actual[cfg.positions[p]])));}
  function hash(s){let h=2166136261;for(const ch of s){h^=ch.charCodeAt(0);h=Math.imul(h,16777619);}return h>>>0;}
  function randomPicks(issue,p,k=8){
    // A repeatable simulation of independently selecting 8 distinct digits per position.
    let x=hash('pl5-baseline-v1|'+issue+'|'+p)||1;
    const next=()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return x>>>0;};
    const digits=[0,1,2,3,4,5,6,7,8,9];
    for(let j=9;j>0;j--){const k=Math.floor(next()/4294967296*(j+1));[digits[j],digits[k]]=[digits[k],digits[j]];}
    return digits.slice(0,k);
  }
  function evaluate(rows){
    if(rows.length<501)return {records:[],duoRecords:[],first:null,last:null};
    const pref=prefix(rows),records=[],duoRecords=[];
    // Same untouched validation dates for both modes. Candidates for period i
    // use only draws before i. The two-position seven-code picks truncate
    // each independent positional ranking to seven; they are not seven pairs.
    for(let i=500;i<rows.length;i++){
      const draw=rows[i],results={},duoResults={};
      for(const m of MODELS){
        const picks=Array.from({length:4},(_,p)=>rankAt(pref,i,p,m).map(x=>x.d));
        const hits=hit(picks,draw.n);results[m.id]={hits,hitCount:hits.filter(Boolean).length};
        const two=[picks[0].slice(0,7),picks[3].slice(0,7)],dual=hit(two,draw.n,'duo7');
        duoResults[m.id]={hits:dual,hitCount:dual.filter(Boolean).length};
      }
      const rp=Array.from({length:4},(_,p)=>randomPicks(draw.issue,p)),rh=hit(rp,draw.n);
      results.random={hits:rh,hitCount:rh.filter(Boolean).length};
      const dr=hit([rp[0].slice(0,7),rp[3].slice(0,7)],draw.n,'duo7');
      duoResults.random={hits:dr,hitCount:dr.filter(Boolean).length};
      records.push({issue:draw.issue,date:draw.date,actual:draw.n,results});
      duoRecords.push({issue:draw.issue,date:draw.date,actual:draw.n,results:duoResults});
    }
    return {records,duoRecords,first:records[0]?.issue??null,last:records.at(-1)?.issue??null};
  }
  function wilson(k,n,z=1.959963984540054){
    if(!n)return [0,0];const p=k/n,z2=z*z,den=1+z2/n,center=(p+z2/(2*n))/den,half=z*Math.sqrt((p*(1-p)+z2/(4*n))/n)/den;
    return [Math.max(0,center-half),Math.min(1,center+half)];
  }
  function summarize(records,id,mode='four8'){
    const cfg=modeOf(mode),count=cfg.positions.length;
    const usable=records.filter(r=>r.results?.[id]&&r.results[id].hits?.length===count),n=usable.length;
    const positions=Array(count).fill(0),distribution=Array(count+1).fill(0);
    for(const r of usable){
      const v=r.results[id];v.hits.forEach((h,p)=>{if(h)positions[p]++;});
      if(Number.isInteger(v.hitCount)&&v.hitCount>=0&&v.hitCount<=count)distribution[v.hitCount]++;
    }
    const all=distribution[count],rate=n?all/n:0,ci=wilson(all,n);
    return {n,positions,posRates:positions.map(x=>n?x/n:0),all,rate,ci,distribution,delta:rate-cfg.baseAll};
  }
  const api={MODELS,MODES,modeOf,POS,BASE_POSITION,BASE_ALL,validate,parseCSV,parseJSON,verifyReplacement,freq,prefix,rankAt,rank,predictions,validPicks,hit,randomPicks,evaluate,wilson,summarize};
  root.PL5=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
