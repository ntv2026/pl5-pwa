/* V17.0.0 mobile app; four-position fusion plus four rolling-selected pair windows. */
'use strict';
const E=window.PL5,$=id=>document.getElementById(id),CACHE='pl5v13',AUDIT='pl5v15_forecast_audit',LIVE='./data/pl5_5digit.csv',META='./data/sync-meta.json';
let D=[],audit={pending:null,history:[]},analysis=null,analysisKey='',worker=null,workerEpoch=0,analysisRunning=false,syncing=false,lastSyncAttempt=0,activePage='home',btPage=0;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=v=>(v*100).toFixed(2)+'%',deltaFmt=v=>(v>=0?'+':'')+(v*100).toFixed(2)+'个百分点';
const get=k=>{try{return localStorage.getItem(k);}catch(_){return null;}};
const set=(k,v)=>{try{localStorage.setItem(k,v);return true;}catch(_){return false;}};
const validPreds=p=>Object.fromEntries(E.MODELS.filter(m=>E.validPicks(p?.[m.id])).map(m=>[m.id,p[m.id]]));
const validPairPreds=(p,mode)=>{const out=Object.fromEntries(E.PAIR_MODELS.filter(m=>E.validPicks(p?.[m.id],mode)).map(m=>[m.id,p[m.id]]));if(!out.w100&&E.validPicks(p?.['100'],mode))out.w100=p['100'];return out;};
const pairChoice=(rows,mode)=>E.selectPairModel(rows,mode);
function readAudit(){
  try{
    const s=JSON.parse(get(AUDIT)||'{}')||{};let pending=s.pending||null;
    if(pending){
      const predictions=validPreds(pending.predictions||{blend:pending.picks});
      const wanShiPredictions=validPairPreds(pending.wanShiPredictions||pending.duoPredictions,'wanShi7');
      const qianBaiPredictions=validPairPreds(pending.qianBaiPredictions,'qianBai7');
      const wanQianPredictions=validPairPreds(pending.wanQianPredictions,'wanQian7');
      const baiShiPredictions=validPairPreds(pending.baiShiPredictions,'baiShi7');
      pending={...pending,predictions,wanShiPredictions,qianBaiPredictions,wanQianPredictions,baiShiPredictions,
        wanShiModelId:pending.wanShiModelId||pending.pairModels?.wanShi7||'w100',
        qianBaiModelId:pending.qianBaiModelId||pending.pairModels?.qianBai7||'w100',
        wanQianModelId:pending.wanQianModelId||pending.pairModels?.wanQian7||'w100',
        baiShiModelId:pending.baiShiModelId||pending.pairModels?.baiShi7||'w100'};
    }
    return {pending,history:Array.isArray(s.history)?s.history.filter(x=>x&&x.drawIssue&&x.results):[]};
  }catch(_){return{pending:null,history:[]};}
}
function applyAudit(){
  audit=readAudit();if(!D.length)return;
  const last=D.at(-1),p=audit.pending;let changed=false;
  if(p&&String(p.sourceIssue)!==last.issue){
    const i=D.findIndex(r=>r.issue===String(p.sourceIssue));
    if(i>=0&&D[i+1]){
      const next=D[i+1],results={},wanShiResults={},qianBaiResults={},wanQianResults={},baiShiResults={};
      for(const [id,picks] of Object.entries(validPreds(p.predictions))){const hits=E.hit(picks,next.n);results[id]={hits,hitCount:hits.filter(Boolean).length};}
      for(const [id,picks] of Object.entries(validPairPreds(p.wanShiPredictions||p.duoPredictions,'wanShi7'))){const hits=E.hit(picks,next.n,'wanShi7');wanShiResults[id]={hits,hitCount:hits.filter(Boolean).length};}
      for(const [id,picks] of Object.entries(validPairPreds(p.qianBaiPredictions,'qianBai7'))){const hits=E.hit(picks,next.n,'qianBai7');qianBaiResults[id]={hits,hitCount:hits.filter(Boolean).length};}
      for(const [id,picks] of Object.entries(validPairPreds(p.wanQianPredictions,'wanQian7'))){const hits=E.hit(picks,next.n,'wanQian7');wanQianResults[id]={hits,hitCount:hits.filter(Boolean).length};}
      for(const [id,picks] of Object.entries(validPairPreds(p.baiShiPredictions,'baiShi7'))){const hits=E.hit(picks,next.n,'baiShi7');baiShiResults[id]={hits,hitCount:hits.filter(Boolean).length};}
      if((Object.keys(results).length||Object.keys(wanShiResults).length||Object.keys(qianBaiResults).length||Object.keys(wanQianResults).length||Object.keys(baiShiResults).length)&&!audit.history.some(r=>String(r.sourceIssue)===String(p.sourceIssue)&&String(r.drawIssue)===next.issue)){
        audit.history.unshift({sourceIssue:String(p.sourceIssue),drawIssue:next.issue,drawDate:next.date,actual:next.n,results,wanShiResults,qianBaiResults,wanQianResults,baiShiResults,duoResults:wanShiResults,
          wanShiModelId:p.wanShiModelId||'w100',qianBaiModelId:p.qianBaiModelId||'w100',wanQianModelId:p.wanQianModelId||'w100',baiShiModelId:p.baiShiModelId||'w100',createdAt:p.createdAt,modelVersion:p.modelVersion||'V16.1及以前'});
      }
      audit.pending=null;changed=true;
    }
  }
  if(!audit.pending){
    const predictions=E.predictions(D),wanShiPredictions=E.predictions(D,'wanShi7'),qianBaiPredictions=E.predictions(D,'qianBai7'),wanQianPredictions=E.predictions(D,'wanQian7'),baiShiPredictions=E.predictions(D,'baiShi7');
    const wanShiModel=pairChoice(D,'wanShi7'),qianBaiModel=pairChoice(D,'qianBai7'),wanQianModel=pairChoice(D,'wanQian7'),baiShiModel=pairChoice(D,'baiShi7');
    if(Object.keys(predictions).length){audit.pending={sourceIssue:last.issue,sourceDate:last.date,sourceNumber:last.n,createdAt:new Date().toISOString(),modelVersion:'V17.0.0',predictions,adaptiveMeta:E.adaptiveInfo(D),wanShiPredictions,qianBaiPredictions,wanQianPredictions,baiShiPredictions,wanShiModelId:wanShiModel.id,qianBaiModelId:qianBaiModel.id,wanQianModelId:wanQianModel.id,baiShiModelId:baiShiModel.id};changed=true;}
  }else if(String(audit.pending.sourceIssue)===last.issue&&(audit.pending.modelVersion!=='V17.0.0'||
    !Object.keys(validPairPreds(audit.pending.wanShiPredictions||audit.pending.duoPredictions,'wanShi7')).length||
    !Object.keys(validPairPreds(audit.pending.qianBaiPredictions,'qianBai7')).length||
    !Object.keys(validPairPreds(audit.pending.wanQianPredictions,'wanQian7')).length||
    !Object.keys(validPairPreds(audit.pending.baiShiPredictions,'baiShi7')).length||
    !audit.pending.wanShiModelId||!audit.pending.qianBaiModelId||!audit.pending.wanQianModelId||!audit.pending.baiShiModelId||!Array.isArray(audit.pending.adaptiveMeta))){
    audit.pending={...audit.pending,predictions:E.predictions(D),adaptiveMeta:E.adaptiveInfo(D),wanShiPredictions:E.predictions(D,'wanShi7'),qianBaiPredictions:E.predictions(D,'qianBai7'),wanQianPredictions:E.predictions(D,'wanQian7'),baiShiPredictions:E.predictions(D,'baiShi7'),wanShiModelId:pairChoice(D,'wanShi7').id,qianBaiModelId:pairChoice(D,'qianBai7').id,wanQianModelId:pairChoice(D,'wanQian7').id,baiShiModelId:pairChoice(D,'baiShi7').id,modelVersion:'V17.0.0'};changed=true;
  }
  if(changed){audit.history=audit.history.slice(0,5000);if(!set(AUDIT,JSON.stringify(audit)))$('status').textContent='浏览器存储不可用，预测锁定记录无法持久保存。';}
}
function dataKey(){return D.length?D.length+'|'+D.at(-1).issue+'|'+D.at(-1).n:'';}
function setBadge(t,warn=false){$('dataBadge').textContent=t;$('dataBadge').classList.toggle('warn',warn);}
function status(t,isError=false){$('status').textContent=t;$('status').className='status'+(isError?' err':'');}
function invalidateAnalysis(){analysis=null;analysisKey='';analysisRunning=false;workerEpoch++;if(worker){worker.terminate();worker=null;}}
function applyData(rows){
  const changed=dataKey()!==rows.length+'|'+rows.at(-1).issue+'|'+rows.at(-1).n||D.length===0;
  if(changed)invalidateAnalysis();
  D=rows;const saved=set(CACHE,JSON.stringify(D));applyAudit();renderAll();
  if(!saved)status('数据已读取，但浏览器存储不可用；关闭后可能需要重新联网。',true);
  if(changed&&D.length>=501)setTimeout(()=>{if(!analysis&&!analysisRunning)runBacktest();},100);
}
function renderData(){
  if(!D.length){$('total').textContent='—';$('latest').textContent='—';$('latestNumber').textContent='—';$('latestDate').textContent='—';return;}
  const r=D.at(-1);$('total').textContent=D.length.toLocaleString('zh-CN');$('latest').textContent=r.issue;$('latestNumber').textContent=r.n;$('latestDate').textContent=r.date;
}
function renderHome(){
  if(!D.length)return;
  const id=$('model').value,m=E.MODELS.find(x=>x.id===id)||E.MODELS.at(-1),p=audit.pending,last=D.at(-1);
  const locked=String(p?.sourceIssue)===last.issue&&E.validPicks(p?.predictions?.[id]);
  const picks=locked?p.predictions[id]:E.predictions(D)[id];
  $('lockBadge').textContent=locked?'已锁定':'未锁定';
  $('lockBadge').classList.toggle('warn',!locked);
  const adaptiveNote=id==='adaptive'&&p?.adaptiveMeta?.length?' · '+p.adaptiveMeta.map(x=>x.position+' '+x.strategyName+(x.adaptiveUsed?'已启用':'稳态保护')).join('，'):'';
  $('forecastInfo').textContent=locked?
    '依据第 '+p.sourceIssue+' 期（'+(p.sourceDate||last.date)+'）· '+(p.modelVersion||'历史版本')+' 已锁定'+adaptiveNote:
    (p&&String(p.sourceIssue)!==last.issue?'历史锁定记录等待对应数据核验；以下仅为当前参考。':'该模型本期未锁定，以下为参考，后续不会补写为真实预测。');
  if(!E.validPicks(picks)){$('recommend').innerHTML='<div class="empty">该模型历史数据不足。</div>';renderHomePerf();renderDuo();return;}
  $('recommend').innerHTML=picks.map((digits,i)=>'<div class="position"><div class="poshead"><span class="posname">'+E.POS[i]+'</span><span class="sub">排除 '+Array.from({length:10},(_,d)=>d).filter(d=>!digits.includes(d)).join('、')+'</span></div><div class="ballrow">'+digits.map(d=>'<span class="ball">'+d+'</span>').join('')+'</div><div class="posfoot">'+esc(m.name)+' · 按模型排序，8个不重复数字</div></div>').join('');
  renderHomePerf();renderDuo();
}
function renderHomePerf(){
  const id=$('model').value,host=$('homePerf');
  if(!analysis?.records?.length){host.innerHTML='<span>正在准备滚动回测。随机选8码理论：每位80%，四位同时40.96%。</span> <button class="linkbtn mini" id="homeBack">查看回测 ›</button>'; }
  else{
    const rows=analysis.records.slice(-Math.min(500,analysis.records.length)),s=E.summarize(rows,id);
    host.innerHTML='<b>最近 '+s.n+' 期样本外：</b>四位4/4 '+fmt(s.rate)+'（'+s.all+'/'+s.n+'），随机理论 40.96%。<div class="sub">每位：'+s.posRates.map(fmt).join(' / ')+'</div><button class="linkbtn mini" id="homeBack">查看完整模型对照 ›</button>';
  }
  $('homeBack')?.addEventListener('click',()=>selectPage('back'));
}
function drawItem(x){
  return '<div class="draw-item"><div><div class="draw-issue">'+esc(x.issue)+'</div><div class="draw-date">'+esc(x.date)+'</div></div><div class="digits">'+x.n.split('').map((d,j)=>'<span class="digit '+(j===4?'last':'')+'">'+d+'</span>').join('')+'</div></div>';
}
function renderDuo(){
  if(!D.length)return;
  const p=audit.pending,last=D.at(-1),chosen=pairChoice(D,'wanShi7'),id=String(p?.sourceIssue)===last.issue&&p?.wanShiModelId?p.wanShiModelId:chosen.id,pred=validPairPreds(p?.wanShiPredictions||p?.duoPredictions,'wanShi7'),locked=String(p?.sourceIssue)===last.issue&&E.validPicks(pred[id],'wanShi7'),picks=locked?pred[id]:E.predictions(D,'wanShi7')[chosen.id];
  $('duoLockBadge').textContent=locked?'已锁定':'未锁定';$('duoLockBadge').classList.toggle('warn',!locked);
  $('duoInfo').textContent=locked?'依据第 '+p.sourceIssue+' 期（'+(p.sourceDate||last.date)+'）· '+(E.PAIR_MODELS.find(m=>m.id===id)?.name||id)+' 已锁定':'以下是20至100期滚动对照后的稳定优选 · '+chosen.name+'。';
  if(!E.validPicks(picks,'wanShi7')){$('duoRecommend').innerHTML='<div class="empty">历史数据不足，暂不能计算7码。</div>';return;}
  $('duoRecommend').innerHTML=[['万位',0],['十位',1]].map(([name,i])=>'<div class="position duo-position"><div class="poshead"><span class="posname">'+name+'</span><span class="sub">7码 · '+esc(locked?(E.PAIR_MODELS.find(m=>m.id===id)?.name||id):chosen.name)+'</span></div><div class="duo-ballrow">'+picks[i].map(d=>'<span class="ball">'+d+'</span>').join('')+'</div><div class="posfoot">排除 '+Array.from({length:10},(_,d)=>d).filter(d=>!picks[i].includes(d)).join('、')+'</div></div>').join('');
  const rows=analysis?.duoRecords?.slice(-Math.min(500,analysis.duoRecords.length));
  if(!rows?.length)$('duoPerf').innerHTML='正在准备万十7码滚动回测。理论基准为两位同时49%。 <button class="linkbtn mini" id="duoBackLink">查看7码回测 ›</button>';
  else{const z=E.summarize(rows,chosen.id,'wanShi7');$('duoPerf').innerHTML='<b>最近 '+z.n+' 期样本外：</b>两位同时命中 '+fmt(z.rate)+'（'+z.all+'/'+z.n+'），理论基准49.00%。<div class="sub">稳定优选'+chosen.name+' · 万位 '+fmt(z.posRates[0])+' · 十位 '+fmt(z.posRates[1])+'</div><button class="linkbtn mini" id="duoBackLink">查看完整7码对照 ›</button>';}
  $('duoBackLink')?.addEventListener('click',()=>selectPage('back'));
}
function renderQianBai(){
  if(!D.length||!$('qianBaiCard'))return;
  const p=audit.pending,last=D.at(-1),chosen=pairChoice(D,'qianBai7'),id=String(p?.sourceIssue)===last.issue&&p?.qianBaiModelId?p.qianBaiModelId:chosen.id,pred=validPairPreds(p?.qianBaiPredictions,'qianBai7'),locked=String(p?.sourceIssue)===last.issue&&E.validPicks(pred[id],'qianBai7'),picks=locked?pred[id]:E.predictions(D,'qianBai7')[chosen.id];
  $('qianBaiLockBadge').textContent=locked?'已锁定':'未锁定';$('qianBaiLockBadge').classList.toggle('warn',!locked);
  $('qianBaiInfo').textContent=locked?'依据第 '+p.sourceIssue+' 期（'+(p.sourceDate||last.date)+'）· '+(E.PAIR_MODELS.find(m=>m.id===id)?.name||id)+' 已锁定':'以下是20至100期滚动对照后的稳定优选 · '+chosen.name+'。';
  if(!E.validPicks(picks,'qianBai7')){$('qianBaiRecommend').innerHTML='<div class="empty">历史数据不足，暂不能计算7码。</div>';return;}
  $('qianBaiRecommend').innerHTML=[['千位',0],['百位',1]].map(([name,i])=>'<div class="position duo-position"><div class="poshead"><span class="posname">'+name+'</span><span class="sub">7码 · '+esc(locked?(E.PAIR_MODELS.find(m=>m.id===id)?.name||id):chosen.name)+'</span></div><div class="duo-ballrow">'+picks[i].map(d=>'<span class="ball">'+d+'</span>').join('')+'</div><div class="posfoot">排除 '+Array.from({length:10},(_,d)=>d).filter(d=>!picks[i].includes(d)).join('、')+'</div></div>').join('');
  const rows=analysis?.qianBaiRecords?.slice(-Math.min(500,analysis.qianBaiRecords.length));
  if(!rows?.length)$('qianBaiPerf').innerHTML='正在准备千百7码滚动回测。理论基准为两位同时49%。 <button class="linkbtn mini" id="qianBaiBackLink">查看7码回测 ›</button>';
  else{const z=E.summarize(rows,chosen.id,'qianBai7');$('qianBaiPerf').innerHTML='<b>最近 '+z.n+' 期样本外：</b>两位同时命中 '+fmt(z.rate)+'（'+z.all+'/'+z.n+'），理论基准49.00%。<div class="sub">稳定优选'+chosen.name+' · 千位 '+fmt(z.posRates[0])+' · 百位 '+fmt(z.posRates[1])+'</div><button class="linkbtn mini" id="qianBaiBackLink">查看完整7码对照 ›</button>';}
  $('qianBaiBackLink')?.addEventListener('click',()=>selectPage('back'));
}
function renderExtraPair(mode,prefix,names,perfLabel){
  if(!D.length||!$(prefix+'Card'))return;
  const p=audit.pending,last=D.at(-1),chosen=pairChoice(D,mode),modelField=prefix+'ModelId',predictionField=prefix+'Predictions',id=String(p?.sourceIssue)===last.issue&&p?.[modelField]?p[modelField]:chosen.id,pred=validPairPreds(p?.[predictionField],mode),locked=String(p?.sourceIssue)===last.issue&&E.validPicks(pred[id],mode),picks=locked?pred[id]:E.predictions(D,mode)[chosen.id];
  $(prefix+'LockBadge').textContent=locked?'已锁定':'未锁定';$(prefix+'LockBadge').classList.toggle('warn',!locked);
  $(prefix+'Info').textContent=locked?'依据第 '+p.sourceIssue+' 期（'+(p.sourceDate||last.date)+'）· '+(E.PAIR_MODELS.find(m=>m.id===id)?.name||id)+' 已锁定':'以下是20至100期滚动对照后的稳定优选 · '+chosen.name+'。';
  if(!E.validPicks(picks,mode)){$(prefix+'Recommend').innerHTML='<div class="empty">历史数据不足，暂不能计算7码。</div>';return;}
  $(prefix+'Recommend').innerHTML=names.map(([name,i])=>'<div class="position duo-position"><div class="poshead"><span class="posname">'+name+'</span><span class="sub">7码 · '+esc(locked?(E.PAIR_MODELS.find(m=>m.id===id)?.name||id):chosen.name)+'</span></div><div class="duo-ballrow">'+picks[i].map(d=>'<span class="ball">'+d+'</span>').join('')+'</div><div class="posfoot">排除 '+Array.from({length:10},(_,d)=>d).filter(d=>!picks[i].includes(d)).join('、')+'</div></div>').join('');
  const records={wanQian7:'wanQianRecords',baiShi7:'baiShiRecords'}[mode],rows=analysis?.[records]?.slice(-Math.min(500,analysis[records].length));
  if(!rows?.length)$(prefix+'Perf').innerHTML='正在准备'+perfLabel+'滚动回测。理论基准为两位同时49%。 <button class="linkbtn mini" id="'+prefix+'BackLink">查看7码回测 ›</button>';
  else{const z=E.summarize(rows,chosen.id,mode);$(prefix+'Perf').innerHTML='<b>最近 '+z.n+' 期样本外：</b>两位同时命中 '+fmt(z.rate)+'（'+z.all+'/'+z.n+'），理论基准49.00%。<div class="sub">稳定优选'+chosen.name+' · '+names[0][0]+' '+fmt(z.posRates[0])+' · '+names[1][0]+' '+fmt(z.posRates[1])+'</div><button class="linkbtn mini" id="'+prefix+'BackLink">查看完整7码对照 ›</button>';}
  $(prefix+'BackLink')?.addEventListener('click',()=>selectPage('back'));
}
function renderWanQian(){renderExtraPair('wanQian7','wanQian',[['万位',0],['千位',1]],'万千7码');}
function renderBaiShi(){renderExtraPair('baiShi7','baiShi',[['百位',0],['十位',1]],'百十7码');}
function renderRecent(){if(D.length)$('recent').innerHTML=D.slice(-5).reverse().map(drawItem).join('');}

function renderHistory(){
  if(!D.length){$('historyCount').textContent='暂无数据';$('historyOut').innerHTML='<div class="empty">没有已载入开奖数据。</div>';return;}
  const query=$('issueSearch').value.trim().replace(/\D/g,''),n=Number($('historyN').value);
  const all=query?D.filter(r=>r.issue.includes(query)):D.slice(-n),view=all.slice(-200);
  $('historyCount').textContent=query?'匹配 '+all.length+' 期':'最近 '+view.length+' 期';
  if(!view.length){$('historyOut').innerHTML='<div class="empty">没有匹配的期号。</div>';return;}
  $('historyOut').innerHTML='<div class="draw-wrap"><table class="draw-table" aria-label="五位历史开奖"><thead><tr><th>期号 / 日期</th><th>万位</th><th>千位</th><th>百位</th><th>十位</th><th>个位</th></tr></thead><tbody>'+view.map(x=>'<tr><td><b>'+esc(x.issue)+'</b><span>'+esc(x.date)+'</span></td>'+x.n.split('').map(d=>'<td>'+d+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+(all.length>200?'<p class="note">仅显示最近200条匹配记录，请输入更完整的期号。</p>':'');
}
function hitRow(r,id,auditMode=false,mode='four8'){
  const cfg=E.modeOf(mode),bucket=(auditMode&&mode==='duo7')?r.duoResults:r.results,s=bucket?.[id],issue=auditMode?r.drawIssue:r.issue;
  if(!s)return '';
  return '<div class="hit-row"><div><div class="draw-issue">'+esc(issue)+(auditMode?'期':'')+'</div><div class="draw-date">'+esc(auditMode?r.drawDate:r.date)+'</div><div class="actual">'+esc(r.actual)+'</div></div><div class="hit-marks" aria-label="命中情况">'+s.hits.map((h,i)=>'<span class="mark '+(h?'yes':'no')+'" aria-label="'+E.POS[cfg.positions[i]]+(h?'命中':'未中')+'">'+(h?'✓':'×')+'</span>').join('')+'</div><span class="hit-count">'+s.hitCount+'/'+cfg.positions.length+'</span></div>';
}
function renderAudit(){
  const id=$('model').value,h=audit.history,s=E.summarize(h,id);
  $('auditCount').textContent=s.n+'期 · '+(E.MODELS.find(m=>m.id===id)?.name||id);
  if(!s.n){$('auditSummary').textContent='这个模型尚无已验收的真实锁定记录。下一期开奖载入后开始记录。';$('auditList').innerHTML='';}else{$('auditSummary').innerHTML='<div class="row"><b>四位4/4：'+fmt(s.rate)+'（'+s.all+'/'+s.n+'）</b></div>'+posGrid(s)+'<div class="note">只统计本机在开奖前已锁定的预测；与历史滚动回测分开。</div>';$('auditList').innerHTML=h.filter(r=>r.results?.[id]?.hits?.length===4).slice(0,20).map(r=>hitRow(r,id,true)).join('');}
  renderPairAudit('wanShi7','wanShiResults','wanShiModelId','duoAuditSummary','duoAuditList','万位＋十位');renderPairAudit('qianBai7','qianBaiResults','qianBaiModelId','qianBaiAuditSummary','qianBaiAuditList','千位＋百位');renderPairAudit('wanQian7','wanQianResults','wanQianModelId','wanQianAuditSummary','wanQianAuditList','万位＋千位');renderPairAudit('baiShi7','baiShiResults','baiShiModelId','baiShiAuditSummary','baiShiAuditList','百位＋十位');
}
function renderDuoAudit(){renderPairAudit('wanShi7','wanShiResults','wanShiModelId','duoAuditSummary','duoAuditList','万位＋十位');}
function renderPairAudit(mode,field,modelField,summaryId,listId,label){
  if(!$(summaryId))return;
  const h=audit.history.map(r=>{const bucket=r[field]||(mode==='wanShi7'?r.duoResults:{}),model=r[modelField]||((bucket&&bucket.w100)?'w100':(bucket&&bucket['100']?'100':'w100'));return {...r,results:{selected:bucket?.[model]||bucket?.w100||bucket?.['100']||{}}};}),s=E.summarize(h,'selected',mode);
  if(!s.n){$(summaryId).textContent='尚无已验收的7码记录。下一期开奖后开始。';$(listId).innerHTML='';return;}
  const names={wanShi7:['万位','十位'],qianBai7:['千位','百位'],wanQian7:['万位','千位'],baiShi7:['百位','十位']}[mode]||['位置1','位置2'];$(summaryId).innerHTML='<b>'+label+'同时命中：'+fmt(s.rate)+'（'+s.all+'/'+s.n+'）</b><div class="duo-grid"><div><small>'+names[0]+'7码</small><b>'+fmt(s.posRates[0])+'</b><small>'+s.positions[0]+'/'+s.n+'</small></div><div><small>'+names[1]+'7码</small><b>'+fmt(s.posRates[1])+'</b><small>'+s.positions[1]+'/'+s.n+'</small></div></div><div class="note">理论基准49.00%，只统计开奖前已锁定的滚动优选窗口。</div>';
  $(''+listId).innerHTML=h.filter(r=>r.results?.selected?.hits?.length===2).slice(0,20).map(r=>hitRow(r,'selected',true,mode)).join('');
}
function posGrid(s){return '<div class="pos-grid">'+E.POS.map((p,i)=>'<div><small>'+p+'</small><b>'+fmt(s.posRates[i])+'</b><small>'+s.positions[i]+'/'+s.n+'</small></div>').join('')+'</div>';}
function renderStats(){
  if(!D.length)return;
  const a=D.slice(-Number($('statN').value));
  $('statsOut').innerHTML=E.POS.map((nm,p)=>{
    const c=E.freq(a,p),max=Math.max(...c),last=D.length-1;
    const misses=Array.from({length:10},(_,d)=>{let i=last;while(i>=0&&Number(D[i].n[p])!==d)i--;return last-i;});
    return '<h3>'+nm+'</h3><div class="tablewrap"><table class="basic"><thead><tr><th>数字</th><th>次数</th><th>频率</th><th>当前遗漏</th><th>对比</th></tr></thead><tbody>'+c.map((v,d)=>'<tr><td><b>'+d+'</b></td><td>'+v+'</td><td>'+fmt(v/a.length)+'</td><td>'+misses[d]+'</td><td><div class="bar"><i style="width:'+Math.round(max?v/max*100:0)+'%"></i></div></td></tr>').join('')+'</tbody></table></div>';
  }).join('');
}
function renderPairs(){
  if(!D.length)return;const [a,b]=$('pairPos').value.split('').map(Number),rows=D.slice(-Number($('pairN').value)),counts=Array(100).fill(0);
  rows.forEach(x=>counts[Number(x.n[a])*10+Number(x.n[b])]++);
  const r=counts.map((v,i)=>({code:String(i).padStart(2,'0'),v})).sort((x,y)=>y.v-x.v||x.code.localeCompare(y.code)).slice(0,20);
  $('pairsOut').innerHTML='<div class="tablewrap"><table class="basic"><thead><tr><th>组合</th><th>次数</th><th>样本占比</th></tr></thead><tbody>'+r.map(x=>'<tr><td><b>'+x.code+'</b></td><td>'+x.v+'</td><td>'+fmt(x.v/rows.length)+'</td></tr>').join('')+'</tbody></table></div>';
}
function renderFour(){
  if(!D.length)return;const rows=D.slice(-Number($('fourN').value)),counts=new Map();
  rows.forEach(x=>{const k=x.n.slice(0,4);counts.set(k,(counts.get(k)||0)+1);});
  const r=[...counts].map(([code,v])=>({code,v})).sort((x,y)=>y.v-x.v||x.code.localeCompare(y.code)).slice(0,Number($('fourK').value));
  $('fourOut').innerHTML='<p class="sub">样本中出现 '+counts.size+' 种四位组合。</p><div class="tablewrap"><table class="basic"><thead><tr><th>四位组合</th><th>次数</th><th>样本占比</th></tr></thead><tbody>'+r.map(x=>'<tr><td><b>'+x.code+'</b></td><td>'+x.v+'</td><td>'+fmt(x.v/rows.length)+'</td></tr>').join('')+'</tbody></table></div>';
}
function renderAll(){renderData();renderHome();renderAudit();renderDuoAudit();renderDuo();renderQianBai();renderWanQian();renderBaiShi();renderRecent();renderHistory();if(activePage==='stats'){renderStats();renderPairs();renderFour();}if(activePage==='back')renderBack();}
function testRows(){if(!analysis?.records)return[];const n=$('testN').value==='all'?analysis.records.length:Math.min(Number($('testN').value),analysis.records.length);return analysis.records.slice(-n);}
function duoTestRows(){if(!analysis?.duoRecords)return[];const n=$('testN').value==='all'?analysis.duoRecords.length:Math.min(Number($('testN').value),analysis.duoRecords.length);return analysis.duoRecords.slice(-n);}
function qianBaiTestRows(){if(!analysis?.qianBaiRecords)return[];const n=$('testN').value==='all'?analysis.qianBaiRecords.length:Math.min(Number($('testN').value),analysis.qianBaiRecords.length);return analysis.qianBaiRecords.slice(-n);}
function wanQianTestRows(){if(!analysis?.wanQianRecords)return[];const n=$('testN').value==='all'?analysis.wanQianRecords.length:Math.min(Number($('testN').value),analysis.wanQianRecords.length);return analysis.wanQianRecords.slice(-n);}
function baiShiTestRows(){if(!analysis?.baiShiRecords)return[];const n=$('testN').value==='all'?analysis.baiShiRecords.length:Math.min(Number($('testN').value),analysis.baiShiRecords.length);return analysis.baiShiRecords.slice(-n);}
function modelCard(m,s){const random=m.id==='random',label=random?'随机模拟':m.name,delta=s.delta,contains=s.ci[0]<=E.BASE_ALL&&s.ci[1]>=E.BASE_ALL,tag=m.id==='blend'?'默认模型':m.id==='blend1000'?'扩展对照':random?'固定种子':'';
  return '<article class="model-card '+(m.id==='blend'?'focus':'')+'"><div class="row"><h3>'+esc(label)+'</h3><span class="sub">'+tag+'</span></div><div class="row" style="margin-top:8px"><span class="model-rate">'+fmt(s.rate)+'</span><span class="sub">4/4 '+s.all+'/'+s.n+'</span></div><div class="model-bar" aria-label="四位全中率，黄色线为理论基准"><span style="width:'+(s.rate*100).toFixed(2)+'%"></span><i></i></div><div class="'+(delta>=0?'good':'bad')+' sub">相对40.96%：'+deltaFmt(delta)+'</div>'+posGrid(s)+'<div class="note">4/4 95%区间：'+fmt(s.ci[0])+'–'+fmt(s.ci[1])+(contains?' · 含理论基准':'')+'</div></article>';
}
function renderBack(){
  if(!analysis?.records?.length){if(!analysisRunning)$('backStatus').textContent=D.length<501?'至少需要501期有效历史数据才能对照全部模型。':'正在准备回测…';return;}
  const id=$('testModel').value,baseRows=testRows(),rows=id==='random'?baseRows:baseRows.filter(r=>r.results?.[id]),n=rows.length,selected=(E.MODELS.find(m=>m.id===id)?.name||'随机模拟');
  $('backStatus').textContent='统一验证区间 '+rows[0].issue+' 至 '+rows.at(-1).issue+' · '+n.toLocaleString('zh-CN')+'期（每期只使用此前数据）';
  const pageSize=30,maxPage=Math.max(0,Math.ceil(n/pageSize)-1);btPage=Math.min(btPage,maxPage);
  const view=rows.slice().reverse().slice(btPage*pageSize,(btPage+1)*pageSize);
  const models=[...E.MODELS,{id:'random',name:'随机模拟'}];
  const common=rows.filter(r=>r.results?.blend&&r.results?.blend1000),oldCommon=E.summarize(common,'blend'),newCommon=E.summarize(common,'blend1000');
  $('backOut').innerHTML='<div class="banner"><div class="row"><b>随机8码理论基准</b><b>4/4 40.96%</b></div><div class="sub">每个位置80%，四位同时为 0.8⁴。下方黄色标线为同一基准。</div><div class="detail"><b>1000期扩展共同比较</b><div class="sub">原融合 '+fmt(oldCommon.rate)+'（'+oldCommon.all+'/'+oldCommon.n+'） · 100/300/500/1000融合 '+fmt(newCommon.rate)+'（'+newCommon.all+'/'+newCommon.n+'） · '+(newCommon.rate>=oldCommon.rate?'扩展有提升':'原融合更高')+'</div></div></div><div class="model-list">'+models.map(m=>modelCard(m,E.summarize(rows,m.id))).join('')+'</div><p class="note">95%区间为Wilson近似区间，未作多模型比较校正；短期超过基准或样本内排名第一并不证明有可持续优势。随机模拟使用固定种子独立选8个不重复数字，其波动不是理论基准。</p><div class="row" id="btRecordTitle"><h2>'+esc(selected)+' · 逐期命中</h2><span class="sub">第 '+(btPage+1)+'/'+(maxPage+1)+' 页</span></div><div class="sub">万 / 千 / 百 / 十：✓命中，×未中；显示实际五位（含个位）。</div><div class="hit-list">'+view.map(r=>hitRow(r,id)).join('')+'</div><div class="row" style="margin-top:10px"><button id="previousBt" class="secondary" '+(btPage===0?'disabled':'')+'>上一页</button><button id="nextBt" class="secondary" '+(btPage>=maxPage?'disabled':'')+'>下一页</button></div><button id="exportBack" class="secondary" style="width:100%;margin-top:10px">导出本区间全部逐期回测 CSV</button>';
  $('previousBt').onclick=()=>{btPage--;renderBack();$('btRecordTitle').scrollIntoView({block:'start'});};
  $('nextBt').onclick=()=>{btPage++;renderBack();$('btRecordTitle').scrollIntoView({block:'start'});};
  $('exportBack').onclick=exportBack;renderDuoBack();
}
function duoModelCard(m,s,mode='wanShi7',posNames){
  const label=m.id==='random'?'随机模拟':m.name,delta=s.delta,contains=s.ci[0]<=.49&&s.ci[1]>=.49,names=posNames||({wanShi7:['万位','十位'],qianBai7:['千位','百位'],wanQian7:['万位','千位'],baiShi7:['百位','十位']}[mode]||['位置1','位置2']);
  return '<article class="model-card '+(m.id==='blend'?'focus':'')+'"><div class="row"><h3>'+esc(label)+'</h3><span class="sub">'+(m.id==='blend'?'默认模型':m.id==='random'?'固定种子':'')+'</span></div><div class="row" style="margin-top:8px"><span class="model-rate">'+fmt(s.rate)+'</span><span class="sub">2/2 '+s.all+'/'+s.n+'</span></div><div class="model-bar" style="--base:49%" aria-label="两位同时命中率，黄色线为49%理论基准"><span style="width:'+(s.rate*100).toFixed(2)+'%"></span><i style="left:49%"></i></div><div class="'+(delta>=0?'good':'bad')+' sub">相对49.00%：'+deltaFmt(delta)+'</div><div class="duo-grid"><div><small>'+names[0]+'7码</small><b>'+fmt(s.posRates[0])+'</b><small>'+s.positions[0]+'/'+s.n+'</small></div><div><small>'+names[1]+'7码</small><b>'+fmt(s.posRates[1])+'</b><small>'+s.positions[1]+'/'+s.n+'</small></div></div><div class="note">2/2 95%区间：'+fmt(s.ci[0])+'–'+fmt(s.ci[1])+(contains?' · 含理论基准':'')+'</div></article>';
}
function pairWindowTable(stats,choice){
  if(!Array.isArray(stats)||!stats.length)return '';
  return '<div class="tablewrap"><table class="basic"><thead><tr><th>窗口</th><th>全周期</th><th>最近500期</th><th>最近100期</th><th>综合分</th></tr></thead><tbody>'+stats.map(x=>'<tr'+(x.id===choice?' style="background:#173f43"':'')+'><td><b>'+esc(x.name)+'</b>'+(x.id===choice?' <span class="good">优选</span>':'')+'</td><td>'+fmt(x.fullRate)+'</td><td>'+fmt(x.r500Rate)+'</td><td>'+fmt(x.r100Rate)+'</td><td>'+fmt(x.score)+'</td></tr>').join('')+'</tbody></table></div>';
}
function renderDuoBack(){
  const host=$('duoBackOut');if(!host)return;
  if(!analysis?.duoRecords?.length){host.innerHTML='<div class="loading">'+(analysisRunning?'正在计算四组7码回测…':'等待回测计算…')+'</div>';return;}
  const pairRows={wanShi7:duoTestRows(),qianBai7:qianBaiTestRows(),wanQian7:wanQianTestRows(),baiShi7:baiShiTestRows()};
  const labels={wanShi7:['万位＋十位',['万位','十位']],qianBai7:['千位＋百位',['千位','百位']],wanQian7:['万位＋千位',['万位','千位']],baiShi7:['百位＋十位',['百位','十位']]};
  const card=(mode,rs)=>{const [title,posNames]=labels[mode],choice=analysis.pairChoices?.[mode]||pairChoice(D,mode).id,chosen=E.PAIR_MODELS.find(m=>m.id===choice)||E.PAIR_MODELS.at(-1),models=[chosen,{id:'random',name:'随机模拟'}],cards=models.map(m=>duoModelCard(m,E.summarize(rs,m.id,mode),mode,posNames)).join(''),stats=analysis.pairStats?.[mode]||[];return '<h3>'+title+' · 稳定优选'+esc(chosen.name)+'</h3>'+pairWindowTable(stats,choice)+'<div class="model-list">'+cards+'</div><div class="sub">最近 '+rs.length+' 期中显示最新20期逐期结果。窗口只在20至100期内选择，理论两位同时49%。</div><div class="hit-list">'+rs.slice().reverse().slice(0,20).map(r=>hitRow(r,choice,false,mode)).join('')+'</div>';};
  host.innerHTML='<div class="banner"><div class="row"><b>四组7码在20至100期内逐窗比较</b><b>理论基准49.00%</b></div><div class="sub">综合分由全周期、最近500期和最近100期滚动样本外结果组成，四位8码融合模型单独对照。优先选择综合表现稳定的窗口。</div></div>'+Object.entries(pairRows).map(([mode,rs])=>card(mode,rs)).join('')+'<button id="exportDuoBack" class="secondary" style="width:100%;margin-top:10px">导出四组7码回测CSV</button>';
  $('exportDuoBack').onclick=exportDuoBack;
}

function finishAnalysis(result,epoch,key){
  if(epoch!==workerEpoch||key!==dataKey())return;
  analysis=result;analysisKey=key;analysisRunning=false;$('run').disabled=false;renderHomePerf();renderDuo();renderQianBai();renderWanQian();renderBaiShi();if(activePage==='back')renderBack();
}
function runBacktest(force=false){
  if(D.length<501){$('backStatus').textContent='至少需要501期有效历史数据。';return;}
  if(analysisRunning)return;
  const key=dataKey();if(analysis&&key===analysisKey&&!force){renderBack();return;}
  analysisRunning=true;$('run').disabled=true;$('backStatus').textContent='正在逐期运行全部模型与随机模拟…';const epoch=++workerEpoch;
  const fallback=()=>setTimeout(()=>{try{finishAnalysis(E.evaluate(D),epoch,key);}catch(err){if(epoch===workerEpoch){analysisRunning=false;$('run').disabled=false;$('backStatus').textContent='回测失败：'+err.message;}}},30);
  try{
    const w=new Worker('./analysis-worker.js?v=17.0.0');worker=w;
    w.onmessage=e=>{w.terminate();if(worker===w)worker=null;if(epoch!==workerEpoch)return;if(e.data?.error){fallback();return;}finishAnalysis(e.data,epoch,key);};
    w.onerror=()=>{w.terminate();if(worker===w)worker=null;if(epoch===workerEpoch)fallback();};
    w.postMessage({rows:D});
  }catch(_){fallback();}
}
function selectPage(id){
  activePage=id;document.querySelectorAll('.tab').forEach(b=>{const on=b.dataset.page===id;b.classList.toggle('active',on);b.setAttribute('aria-selected',String(on));});
  document.querySelectorAll('.page').forEach(p=>p.classList.toggle('active',p.id===id));
  window.scrollTo({top:0,behavior:'auto'});
  if(id==='back'){if(analysis)renderBack();else runBacktest();renderDuoBack();}
  if(id==='draws')renderHistory();
  if(id==='stats'){renderStats();renderPairs();renderFour();}
}
async function syncLive(force=false){
  if(syncing||(!force&&Date.now()-lastSyncAttempt<60000))return;
  syncing=true;lastSyncAttempt=Date.now();$('sync').disabled=true;status('正在检查本站数据…');const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),22000);
  try{
    const res=await fetch(LIVE+'?t='+Date.now(),{cache:'no-store',signal:ac.signal});if(!res.ok)throw Error('HTTP '+res.status);
    const rows=E.parseCSV(await res.text(),7000);E.verifyReplacement(D,rows);
    const changed=!D.length||rows.length!==D.length||rows.at(-1).issue!==D.at(-1)?.issue;
    if(changed)applyData(rows);else if(!audit.pending){applyAudit();renderHome();renderAudit();renderDuo();renderQianBai();renderWanQian();renderBaiShi();}
    const cached=set('pl5v13_sync_at',new Date().toISOString());
    let meta=null;
    try{const mr=await fetch(META+'?t='+Date.now(),{cache:'no-store',signal:ac.signal});if(mr.ok){const x=await mr.json();if(x.records===rows.length&&x.latest_issue===rows.at(-1).issue)meta=x;}}catch(_){}
    const latest=rows.at(-1);
    setBadge('数据已同步');status((changed?'数据已更新':'数据已检查，无新增')+' · 第 '+latest.issue+' 期 · '+latest.date);
    $('dataInfo').textContent='数据源：第三方公开CSV镜像（非官方API）。服务器检查：'+(meta?.checked_at_utc?new Date(meta.checked_at_utc).toLocaleString('zh-CN'):'元数据暂不可用')+'；本机拉取：'+new Date().toLocaleString('zh-CN')+(cached?'。':'。本机存储不可用。');
  }catch(e){setBadge(D.length?'缓存数据':'更新失败',true);status((D.length?'在线更新失败，继续使用本机已验证数据：':'在线更新失败，请联网后重试：')+e.message,true);}
  finally{clearTimeout(timer);syncing=false;$('sync').disabled=false;}
}
function download(content,name,type){
  const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function exportDuoBack(){
  const pairs=[['wanShi7',duoTestRows()],['qianBai7',qianBaiTestRows()],['wanQian7',wanQianTestRows()],['baiShi7',baiShiTestRows()]],valid=pairs.filter(([,rs])=>rs.length);if(!valid.length)return;
  const rows=valid.flatMap(([pair,rs])=>{const choice=analysis?.pairChoices?.[pair]||pairChoice(D,pair).id;return rs.flatMap(r=>[['selected',choice,r.results[choice]],['random','random',r.results.random]].map(([model,id,v])=>[r.issue,r.date,r.actual,pair,model,id,...v.hits.map(Number),v.hitCount]));});
  const csv=['issue,date,actual,pair,model,window,pos1_hit,pos2_hit,hit_count',...rows.map(x=>x.join(','))].join('\n');download('\uFEFF'+csv,'pl5-v17.0.0-pairs7-backtest.csv','text/csv;charset=utf-8');
}

function exportBack(){
  const rows=testRows();if(!rows.length)return;const models=[...E.MODELS,{id:'random',name:'随机模拟'}];
  const csv=['issue,date,actual,model,wan,qian,bai,shi,hit_count',...rows.flatMap(r=>models.map(m=>[r.issue,r.date,r.actual,m.id,...r.results[m.id].hits.map(Number),r.results[m.id].hitCount].join(',')))].join('\n');
  download('\uFEFF'+csv,'pl5-v17.0.0-backtest.csv','text/csv;charset=utf-8');
}
document.querySelectorAll('.tab').forEach(b=>b.onclick=()=>selectPage(b.dataset.page));
$('sync').onclick=()=>syncLive(true);
$('openDraws').onclick=()=>selectPage('draws');
$('model').onchange=()=>{renderHome();renderAudit();};

$('reset').onclick=()=>{$('model').value='adaptive';renderHome();renderAudit();};
$('run').onclick=()=>runBacktest(true);
$('testN').onchange=()=>{btPage=0;renderBack();};
$('testModel').onchange=()=>{btPage=0;renderBack();};
$('historyN').onchange=renderHistory;$('issueSearch').oninput=renderHistory;
$('goLatest').onclick=()=>{$('issueSearch').value='';renderHistory();window.scrollTo({top:document.body.scrollHeight,behavior:'smooth'});};
$('statN').onchange=renderStats;$('pairPos').onchange=renderPairs;$('pairN').onchange=renderPairs;$('fourN').onchange=renderFour;$('fourK').onchange=renderFour;
$('file').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  try{
    const text=await f.text(),rows=f.name.toLowerCase().endsWith('.json')?E.parseJSON(JSON.parse(text),1):E.parseCSV(text,1);
    const map=new Map(D.map(x=>[x.issue,x]));
    for(const r of rows){const old=map.get(r.issue);if(old&&(old.n!==r.n||old.date!==r.date))throw Error('第 '+r.issue+' 期与本机存档冲突，拒绝覆盖');map.set(r.issue,r);}
    const merged=E.validate([...map.values()].sort((a,b)=>a.issue.localeCompare(b.issue)),{min:1});applyData(merged);setBadge('手动导入');status('已导入并合并历史数据，共 '+D.length.toLocaleString('zh-CN')+' 期。');
  }catch(err){status('导入失败：'+err.message,true);alert('导入失败：'+err.message);}
  finally {e.target.value='';}
};
$('export').onclick=()=>{if(D.length)download('issue,date,number\n'+D.map(x=>[x.issue,x.date,x.n].join(',')).join('\n'),'pl5-history-backup.csv','text/csv;charset=utf-8');};
$('exportAudit').onclick=()=>download(JSON.stringify({version:'16.6.0',exportedAt:new Date().toISOString(),...readAudit()},null,2),'pl5-audit-backup.json','application/json');
$('clear').onclick=()=>{if(confirm('清除本机开奖数据缓存？已锁定预测及验收记录保留。')){try{localStorage.removeItem(CACHE);}catch(_){}location.reload();}};
try{const cached=JSON.parse(get(CACHE)||'[]');if(Array.isArray(cached)&&cached.length){D=E.validate(cached);applyAudit();renderAll();setBadge('本机缓存');status('已载入本机历史，正在检查更新…');if(D.length>=501)setTimeout(()=>runBacktest(),100);}}catch(_){D=[];setBadge('等待更新',true);}
syncLive(true);document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncLive();});setInterval(()=>{if(!document.hidden)syncLive(true);},30*60*1000);
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').then(r=>r.update()).catch(()=>{}));
