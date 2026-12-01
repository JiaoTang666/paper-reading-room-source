'use strict';
// Plans live with their first supporting evidence and travel in existing backups.
(()=>{
 const evidenceDialog=$('#evidenceDialog'),question=$('#evidenceQuestion'),evidenceList=$('#evidenceList'),list=$('#researchPlanList'),editor=$('#researchPlanDialog'),form=$('#researchPlanForm'),message=$('#researchPlanStatus');
 const fields=['title','hypothesis','baseline','variables','metrics','falsification','procedure','state','observation','draft'];
 const states=['待设计','准备中','验证中','需调整','已完成'];let editing=null;
 const norm=s=>String(s||'').normalize('NFKC').replace(/\s+/g,' ').trim().toLocaleLowerCase();
 function findEvidence(paperId,cardId,evidenceId){
  const p=papers.find(x=>x.id===paperId),ci=Array.isArray(p?.cards)?p.cards.findIndex(x=>x?.id===cardId):-1,c=ci>=0?p.cards[ci]:null,ei=Array.isArray(c?.researchEvidence)?c.researchEvidence.findIndex(x=>x?.id===evidenceId):-1,e=ei>=0?c.researchEvidence[ei]:null;
  return p&&c&&e?{p,c,e,ci,ei}:null;
 }
 function allPlans(){
  const found=[];for(const p of papers)for(const c of Array.isArray(p.cards)?p.cards:[])for(const e of Array.isArray(c?.researchEvidence)?c.researchEvidence:[])for(const plan of Array.isArray(e?.researchPlans)?e.researchPlans:[])if(plan&&typeof plan.id==='string')found.push({p,c,e,plan});return found;
 }
 function chosenSources(){
  const q=question.value;if(!q)throw Error('请先选择已有研究问题。');const boxes=[...evidenceList.querySelectorAll('[data-evidence-id]')],sources=[];
  for(let i=0;i<boxes.length;i++){
   const box=boxes[i];if(!box.querySelector('[data-evidence-include]')?.checked)continue;
   const found=findEvidence(box.dataset.paperId,box.dataset.cardId,box.dataset.evidenceId);if(!found||norm(found.e.question)!==norm(q))throw Error('证据已变化，请重新选择研究问题。');
   const {p,c,e}=found;sources.push({label:'E'+(i+1),paperId:p.id,cardId:c.id,evidenceId:e.id,paperTitle:String(p.title||'未命名论文'),page:String(c.page||''),cardType:String(c.type||'笔记'),excerpt:String(c.text||''),cardThought:String(c.thought||''),stance:String(e.stance||'待核查'),judgment:String(e.note||'')});
  }
  if(!sources.length)throw Error('请先在下方勾选至少一条证据。');if(sources.length>12)throw Error('一次最多关联 12 条证据，请减少勾选。');
  if(JSON.stringify(sources).length>20000)throw Error('证据快照过长，请减少勾选或缩短摘录。');return sources;
 }
 function sourceState(source){
  if(!source||!source.paperId)return '来源未关联，保留原快照';const current=findEvidence(source.paperId,source.cardId,source.evidenceId);if(!current)return '来源已删除，保留原快照';
  const {p,c,e}=current;return String(p.title||'未命名论文')!==source.paperTitle||String(c.page||'')!==source.page||String(c.text||'')!==source.excerpt||String(c.thought||'')!==source.cardThought||String(e.stance||'待核查')!==source.stance||String(e.note||'')!==source.judgment?'来源已修改，显示创建时的快照':'来源可查看';
 }
 function renderPlans(){
  const q=question.value,items=allPlans().filter(x=>norm(x.e.question)===norm(q));
  if(!q){list.innerHTML='<div class="research-plan-empty">选择研究问题后，可以创建验证计划。</div>';return}
  if(!items.length){list.innerHTML='<div class="research-plan-empty">暂无计划。勾选下方证据后，可新建一项可验证的假设。</div>';return}
  list.innerHTML=items.map(({p,c,e,plan})=>'<article class="research-plan-card" data-plan-paper="'+esc(p.id)+'" data-plan-card="'+esc(c.id||'')+'" data-plan-evidence="'+esc(e.id||'')+'" data-plan-id="'+esc(plan.id)+'"><div class="research-plan-card-head"><strong>'+esc(plan.title||'未命名验证计划')+'</strong><span>'+esc(states.includes(plan.state)?plan.state:'待设计')+'</span></div><p><b>假设：</b>'+esc(plan.hypothesis||'（未填写）')+'</p>'+(plan.observation?'<p><b>当前观察：</b>'+esc(plan.observation)+'</p>':'')+'<details><summary>查看证据快照（'+(Array.isArray(plan.sources)?plan.sources.length:0)+'）</summary><div class="research-plan-source-list">'+(Array.isArray(plan.sources)?plan.sources.map((source,i)=>'<div><div><b>'+esc(source?.label||'证据')+' · '+esc(source?.paperTitle||'未知论文')+'</b> <span>'+esc(source?.page?'第 '+source.page+' 页':'未记录页码')+' · '+esc(sourceState(source))+'</span></div><p>'+esc(source?.excerpt||'（无摘录）')+'</p><button type="button" class="secondary" data-plan-source="'+i+'" '+(!findEvidence(source?.paperId,source?.cardId,source?.evidenceId)?'disabled':'')+'>查看论文</button></div>').join(''):'')+'</div></details><div class="research-plan-card-actions"><button type="button" class="secondary" data-plan-runs>实验记录（'+(Array.isArray(plan.runs)?plan.runs.length:0)+'）</button><button type="button" class="secondary" data-plan-edit>编辑计划</button><button type="button" class="secondary" data-plan-export>导出计划</button><button type="button" class="research-plan-delete" data-plan-delete>删除计划</button></div></article>').join('');
 }
 function storageCurrent(){
  try{const raw=libraryStorage.getItem(KEY),stored=raw===null?[]:JSON.parse(raw);return Array.isArray(stored)&&JSON.stringify(stored)===JSON.stringify(papers)}catch{return false}
 }
 function setPlans(anchor,plans,errorTarget=message){
  if(!storageCurrent()){errorTarget.textContent='当前页面与已保存数据不一致，请先导出备份并刷新。';return false}if(timer)save();if(!storageCurrent()){errorTarget.textContent='笔记保存状态发生变化，请先导出备份并刷新。';return false}
  const {p,c,e,ci,ei}=anchor,before=p.cards,updated=p.updated,ev=c.researchEvidence.slice(),cards=p.cards.slice();ev[ei]={...e,researchPlans:plans};cards[ci]={...c,researchEvidence:ev};p.cards=cards;p.updated=Date.now();
  if(!persist()){p.cards=before;p.updated=updated;errorTarget.textContent='保存失败，请检查浏览器存储。';return false}render();return true;
 }
 function openPlan(plan,anchor,sources,draft){
  editing={id:plan?.id||null,anchor:{paperId:anchor.p.id,cardId:anchor.c.id,evidenceId:anchor.e.id},question:question.value,sources:plan?.sources||sources,createdAt:plan?.createdAt||null};
  $('#researchPlanTitle').textContent=plan?'编辑验证计划':'新建验证计划';$('#researchPlanQuestion').textContent=question.value;
  for(const name of fields)form.elements[name].value=name==='state'?(states.includes(plan?.state)?plan.state:'待设计'):String(plan?.[name]||'');
  if(!plan&&draft)form.elements.draft.value=draft;
  $('#researchPlanSources').textContent=editing.sources.map(s=>(s.label||'证据')+' · '+(s.paperTitle||'未知论文')+(s.page?' · 第 '+s.page+' 页':' · 未记录页码')).join('\n');
  message.textContent='';editor.showModal();form.elements.hypothesis.focus();
 }
 function createPlan(fromAi){
  try{
   const sources=chosenSources(),anchor=findEvidence(sources[0].paperId,sources[0].cardId,sources[0].evidenceId);if(!anchor)throw Error('首条证据已变化，请重新选择。');
   const draft=fromAi?$('#evidenceAiOutput').value.trim():'';if(fromAi&&($('#evidenceAiTask').value!=='plan'||!draft))throw Error('请先生成“假设与实验草案”，或选择手动新建。');
   if(draft.length>12000)throw Error('AI 草稿超过 12000 字，请先导出草稿后手动新建计划。');openPlan(null,anchor,sources,draft);
  }catch(e){$('#evidenceStatus').textContent=e.message||'无法新建计划。'}
 }
 const runDialog=$('#experimentDialog'),runForm=$('#experimentForm'),runList=$('#experimentList'),runStatus=$('#experimentStatus');
 const runFields=['date','title','setup','result','verdict','artifact','next'],verdicts=['尚无结论','初步支持','初步不支持','结果不确定'];let runOwner=null,runEditing=null;
 function runPlan(){
  if(!runOwner)return null;const anchor=findEvidence(runOwner.paperId,runOwner.cardId,runOwner.evidenceId),plan=anchor?.e.researchPlans?.find(x=>x?.id===runOwner.planId);
  return anchor&&plan?{anchor,plan}:null;
 }
 function resetRunForm(){
  runEditing=null;runForm.reset();const d=new Date();runForm.elements.date.value=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  $('#experimentFormTitle').textContent='记录一次尝试';$('#experimentFormSummary').textContent='添加实验记录';$('#experimentNew').hidden=true;runStatus.textContent='';
 }
 function showRuns(){
  const current=runPlan();if(!current){runList.textContent='计划来源已变化，请关闭后重新打开。';return}
  const runs=(Array.isArray(current.plan.runs)?current.plan.runs:[]).filter(x=>x&&typeof x.id==='string').slice().sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))||String(b.createdAt||'').localeCompare(String(a.createdAt||'')));
  runList.innerHTML=runs.length?runs.map(run=>'<details class="experiment-entry" data-run-id="'+esc(run.id)+'"><summary class="experiment-entry-head"><strong>'+esc(run.title||'未命名尝试')+'</strong><span>'+esc(run.date||'未记录日期')+' · '+esc(verdicts.includes(run.verdict)?run.verdict:'尚无结论')+'</span></summary><div class="experiment-entry-content">'+(run.setup?'<p><b>条件与配置：</b>'+esc(run.setup)+'</p>':'')+'<p><b>指标与观察：</b>'+esc(run.result||'（未填写）')+'</p>'+(run.artifact?'<p><b>数据 / 代码 / 结果位置：</b>'+esc(run.artifact)+'</p>':'')+(run.next?'<p><b>局限与下一步：</b>'+esc(run.next)+'</p>':'')+'<div class="experiment-entry-actions"><button type="button" class="secondary" data-run-edit>编辑</button><button type="button" class="research-plan-delete" data-run-delete>删除</button></div></div></details>').join(''):'<p class="experiment-empty">还没有实验记录。每次尝试都可单独保存，方便之后比较。</p>';
  updateRunComparison(runs);
 }
 function updateRunComparison(runs){
  const a=$('#experimentCompareA'),b=$('#experimentCompareB'),oldA=a.value,oldB=b.value;
  const options=runs.map(run=>'<option value="'+esc(run.id)+'">'+esc((run.date||'未记录日期')+' · '+(run.title||'未命名尝试'))+'</option>').join('');a.innerHTML=b.innerHTML=options;
  a.disabled=b.disabled=runs.length<2;a.value=runs.some(x=>x.id===oldA)?oldA:(runs[0]?.id||'');b.value=runs.some(x=>x.id===oldB)?oldB:(runs[1]?.id||'');renderRunComparison();
 }
 function renderRunComparison(){
  const current=runPlan(),runs=Array.isArray(current?.plan.runs)?current.plan.runs:[],a=runs.find(x=>x?.id===$('#experimentCompareA').value),b=runs.find(x=>x?.id===$('#experimentCompareB').value),target=$('#experimentCompareResult');
  if(!a||!b||runs.length<2){target.innerHTML='<p class="experiment-compare-note">至少保存两条实验记录后才能对比。</p>';return}
  if(a.id===b.id){target.innerHTML='<p class="experiment-compare-note">请选择两条不同的记录。</p>';return}
  const rows=[['条件与配置','setup'],['指标与观察','result'],['对假设的判断','verdict'],['数据 / 代码 / 结果位置','artifact'],['局限与下一步','next']];
  const title=x=>esc((x.date||'未记录日期')+' · '+(x.title||'未命名尝试'));
  target.innerHTML='<div class="experiment-compare-scroll"><table><thead><tr><th scope="col">比较项目</th><th scope="col">'+title(a)+'</th><th scope="col">'+title(b)+'</th></tr></thead><tbody>'+rows.map(([label,key])=>'<tr><th scope="row">'+esc(label)+'</th><td>'+esc(a[key]||'未填写')+'</td><td>'+esc(b[key]||'未填写')+'</td></tr>').join('')+'</tbody></table></div>';
 }
 $('#experimentCompareA').onchange=$('#experimentCompareB').onchange=renderRunComparison;
 function openRuns(plan,anchor){runOwner={paperId:anchor.p.id,cardId:anchor.c.id,evidenceId:anchor.e.id,planId:plan.id};$('#experimentPlanName').textContent=plan.title||'未命名验证计划';$('#experimentCompare').open=false;$('#experimentFormPanel').open=false;$('#experimentCompareA').innerHTML=$('#experimentCompareB').innerHTML='';resetRunForm();showRuns();runDialog.showModal()}
 $('#experimentClose').onclick=()=>runDialog.close();runDialog.addEventListener('close',()=>{runOwner=null;runEditing=null});$('#experimentNew').onclick=resetRunForm;
 runForm.onsubmit=event=>{
  event.preventDefault();const current=runPlan();if(!current){runStatus.textContent='计划来源已变化，请关闭后重新打开。';return}
  const date=runForm.elements.date.value,result=runForm.elements.result.value.trim();if(!date||!result){runStatus.textContent='请填写日期和实际观察。';return}
  const runs=Array.isArray(current.plan.runs)?current.plan.runs.slice():[],index=runs.findIndex(x=>x?.id===runEditing);if(runEditing&&index<0){runStatus.textContent='这条记录已不存在，请重新打开。';return}
  const now=new Date().toISOString(),run={...(index>=0?runs[index]:{}),id:runEditing||makeId(),createdAt:index>=0?runs[index].createdAt:now,updatedAt:now};
  for(const name of runFields)run[name]=runForm.elements[name].value.trim();if(!verdicts.includes(run.verdict))run.verdict='尚无结论';
  if(index>=0)runs[index]=run;else runs.push(run);const plans=current.anchor.e.researchPlans.map(x=>x?.id===current.plan.id?{...x,runs,updatedAt:now}:x);
  if(!setPlans(current.anchor,plans,runStatus))return;resetRunForm();showRuns();renderPlans();runStatus.textContent='已保存本次记录；判断需结合原始数据自行核对。';
 };
 runList.onclick=event=>{
  const box=event.target.closest('[data-run-id]'),current=runPlan();if(!box||!current)return;const runs=Array.isArray(current.plan.runs)?current.plan.runs:[],run=runs.find(x=>x?.id===box.dataset.runId);if(!run){runStatus.textContent='记录已变化，请重新打开。';return}
  if(event.target.closest('[data-run-edit]')){runEditing=run.id;for(const name of runFields)runForm.elements[name].value=name==='verdict'?(verdicts.includes(run[name])?run[name]:'尚无结论'):String(run[name]||'');$('#experimentFormTitle').textContent='编辑本次尝试';$('#experimentFormSummary').textContent='编辑实验记录';$('#experimentNew').hidden=false;$('#experimentFormPanel').open=true;runStatus.textContent='';runForm.elements.date.focus();return}
  if(event.target.closest('[data-run-delete]')){if(!confirm('删除这条实验记录？此操作不可撤销。'))return;const plans=current.anchor.e.researchPlans.map(x=>x?.id===current.plan.id?{...x,runs:runs.filter(r=>r?.id!==run.id),updatedAt:new Date().toISOString()}:x);if(!setPlans(current.anchor,plans,runStatus))return;if(runEditing===run.id)resetRunForm();showRuns();renderPlans();runStatus.textContent='实验记录已删除。'}
 };
 $('#researchPlanNew').onclick=()=>createPlan(false);$('#planFromAi').onclick=()=>createPlan(true);
 $('#researchPlanClose').onclick=$('#researchPlanCancel').onclick=()=>editor.close();editor.addEventListener('close',()=>{editing=null});
 form.onsubmit=event=>{
  event.preventDefault();if(!editing)return;const anchor=findEvidence(editing.anchor.paperId,editing.anchor.cardId,editing.anchor.evidenceId);
  if(!anchor||norm(anchor.e.question)!==norm(editing.question)){message.textContent='计划归属的证据已变化，请重新创建。';return}
  const hypothesis=form.elements.hypothesis.value.trim();if(!hypothesis){message.textContent='请先填写可验证的假设。';form.elements.hypothesis.focus();return}
  const plans=Array.isArray(anchor.e.researchPlans)?anchor.e.researchPlans.slice():[],index=plans.findIndex(x=>x?.id===editing.id);if(editing.id&&index<0){message.textContent='计划已被删除，请刷新后重试。';return}
  const now=new Date().toISOString(),plan={...(index>=0?plans[index]:{}),id:editing.id||makeId(),sources:editing.sources,createdAt:editing.createdAt||now,updatedAt:now};
  for(const name of fields)plan[name]=form.elements[name].value.trim();if(!states.includes(plan.state))plan.state='待设计';
  if(index>=0)plans[index]=plan;else plans.push(plan);if(!setPlans(anchor,plans))return;editor.close();renderPlans();$('#evidenceStatus').textContent='验证计划已保存；请根据实际实验更新状态和观察。';
 };
 list.onclick=async event=>{
  const box=event.target.closest('[data-plan-id]');if(!box)return;const anchor=findEvidence(box.dataset.planPaper,box.dataset.planCard,box.dataset.planEvidence),plan=anchor?.e.researchPlans?.find(x=>x?.id===box.dataset.planId);if(!anchor||!plan){$('#evidenceStatus').textContent='计划来源已变化，请重新选择问题。';return}
  const sourceButton=event.target.closest('[data-plan-source]');if(sourceButton){
   const source=plan.sources?.[Number(sourceButton.dataset.planSource)],current=source&&findEvidence(source.paperId,source.cardId,source.evidenceId);if(!current)return;
   evidenceDialog.close();open(current.p.id);setTab('notes');const page=Number(source.page);
   if(Number.isInteger(page)&&page>0){await $('#openReader').onclick();if(selected!==current.p.id)return;if(readingDocument&&page<=readingDocument.numPages)await renderPdfPage(page);else toast('请确认已关联原 PDF，或检查页码')}
   else toast('此证据未记录页码，已打开论文笔记');return;
  }
  if(event.target.closest('[data-plan-runs]')){openRuns(plan,anchor);return}
  if(event.target.closest('[data-plan-edit]')){openPlan(plan,anchor,plan.sources||[],'');return}
  if(event.target.closest('[data-plan-delete]')){const count=Array.isArray(plan.runs)?plan.runs.length:0;if(!confirm('删除此验证计划？'+(count?'其中 '+count+' 条实验记录也会删除。':'')+'证据和摘录仍会保留，此操作不可撤销。'))return;if(!setPlans(anchor,anchor.e.researchPlans.filter(x=>x?.id!==plan.id)))return;renderPlans();$('#evidenceStatus').textContent='验证计划已删除，原证据仍保留。';return}
  if(event.target.closest('[data-plan-export]')){
   const labels={hypothesis:'可验证的假设',baseline:'对照 / 基线',variables:'变量与条件',metrics:'评价指标',falsification:'可能推翻假设的结果',procedure:'实验步骤',observation:'当前观察',draft:'AI 草稿 / 个人补充'};
   let out='# '+(plan.title||'未命名验证计划')+'\n\n研究问题：'+anchor.e.question+'\n\n状态：'+(plan.state||'待设计')+'\n\n创建：'+(plan.createdAt||'')+'\n\n更新：'+(plan.updatedAt||'')+'\n\n计划内容及 AI 建议需要人工核验；状态由使用者填写。\n';
   for(const [key,label] of Object.entries(labels))out+='\n## '+label+'\n\n'+(plan[key]||'待填写')+'\n';
   out+='\n## 实验记录\n';for(const run of Array.isArray(plan.runs)?plan.runs:[])if(run)out+='\n### '+(run.date||'未记录日期')+' · '+(run.title||'未命名尝试')+'\n\n对假设的判断：'+(run.verdict||'尚无结论')+'\n\n条件与配置：'+(run.setup||'')+'\n\n指标与观察：'+(run.result||'')+'\n\n数据 / 代码 / 结果位置：'+(run.artifact||'')+'\n\n局限与下一步：'+(run.next||'')+'\n';
   out+='\n## 创建时的证据快照\n';for(const source of Array.isArray(plan.sources)?plan.sources:[])out+='\n### '+(source.label||'证据')+' · '+(source.paperTitle||'未知论文')+(source.page?' · 第 '+source.page+' 页':' · 未记录页码')+'\n\n摘录：'+(source.excerpt||'（无摘录）')+'\n\n原卡片理解：'+(source.cardThought||'')+'\n\n读者判断：'+(source.stance||'待核查')+' · '+(source.judgment||'')+'\n';
   download(('验证计划-'+(plan.title||anchor.e.question||'未命名')).replace(/[\\/:*?"<>|]/g,'_').slice(0,80)+'.md',out,'text/markdown;charset=utf-8');$('#evidenceStatus').textContent='已发起导出；请核对计划与证据快照。';
  }
 };
 for(const id of ['evidenceOpen','evidenceAdd'])$('#'+id).addEventListener('click',()=>renderPlans());
 question.addEventListener('change',()=>renderPlans());evidenceList.addEventListener('click',()=>renderPlans());
})();
