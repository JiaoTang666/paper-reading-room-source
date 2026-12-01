'use strict';
// A question is derived from evidence stored with its source card, so existing backups retain it.
(()=>{
 const dialog=$('#evidenceDialog'),question=$('#evidenceQuestion'),newQuestion=$('#evidenceNewQuestion'),paper=$('#evidencePaper'),card=$('#evidenceCard'),list=$('#evidenceList'),status=$('#evidenceStatus');
 const stances=['待核查','支持','相反或限制','背景'];
 let prepared=null,finishedEvidence=null,evidenceController=null,evidenceBusy=false;
 const norm=value=>String(value||'').normalize('NFKC').replace(/\s+/g,' ').trim().toLocaleLowerCase();
 const short=(value,n=110)=>{const v=String(value||'').replace(/\s+/g,' ').trim();return v.length>n?v.slice(0,n)+'…':v};
 function allEntries(){
  const result=[];
  for(const p of papers)for(const c of Array.isArray(p.cards)?p.cards:[]){if(!c||typeof c!=='object')continue;for(const e of Array.isArray(c.researchEvidence)?c.researchEvidence:[])if(e&&typeof e.id==='string'&&typeof e.question==='string'&&norm(e.question))result.push({paper:p,card:c,evidence:e})}
  return result;
 }
 function questionOptions(selectedValue=''){
  const questions=new Map();for(const item of allEntries()){const q=item.evidence.question.trim(),key=norm(q);if(!questions.has(key))questions.set(key,q)}
  question.innerHTML='<option value="">选择或输入研究问题</option>'+[...questions.values()].map(q=>'<option value="'+esc(q)+'">'+esc(q)+'</option>').join('');
  const match=[...questions.values()].find(q=>norm(q)===norm(selectedValue));question.value=match||'';
 }
 function sources(){
  const old=paper.value;paper.innerHTML='<option value="">选择论文</option>'+papers.filter(p=>Array.isArray(p.cards)&&p.cards.some(c=>c&&(String(c.text||'').trim()||String(c.thought||'').trim()))).map(p=>'<option value="'+esc(p.id)+'">'+esc(p.title||'未命名论文')+'</option>').join('');
  paper.value=[...paper.options].some(x=>x.value===old)?old:'';sourceCards();
 }
 function sourceCards(){
  const p=papers.find(x=>x.id===paper.value),cards=Array.isArray(p?.cards)?p.cards:[];
  card.innerHTML='<option value="">选择摘录或亮点卡</option>'+cards.map((c,i)=>c&&(String(c.text||'').trim()||String(c.thought||'').trim())?'<option value="'+i+'">'+esc((c.page?'第 '+c.page+' 页 · ':'')+(c.type||'笔记')+' · '+short(c.text||c.thought,70))+'</option>':'').join('');
 }
 function currentQuestion(){return newQuestion.value.trim()||question.value}
 function showEntries(){
  const wanted=norm(question.value),items=allEntries().filter(x=>norm(x.evidence.question)===wanted);
  if(!wanted){list.innerHTML='<div class="evidence-empty">选择一个已有问题，或输入新问题并关联摘录。</div>';return}
  if(!items.length){list.innerHTML='<div class="evidence-empty">这个问题还没有关联证据。</div>';return}
  list.innerHTML='<div class="evidence-summary">'+esc(question.value)+'<span>'+items.length+' 条证据 · 请核对来源</span></div>'+items.map(({paper:p,card:c,evidence:e},index)=>'<article class="evidence-item" data-paper-id="'+esc(p.id)+'" data-card-id="'+esc(c.id||'')+'" data-evidence-id="'+esc(e.id)+'"><div class="evidence-item-head"><div><label class="evidence-choice"><input type="checkbox" data-evidence-include checked> E'+(index+1)+' 参与 AI 分析</label><strong>'+esc(p.title||'未命名论文')+'</strong></div><span>'+esc((c.page?'第 '+c.page+' 页':'未记录页码')+' · '+(c.type||'笔记'))+'</span></div><blockquote>'+esc(c.text||'（此卡没有摘录原文）')+'</blockquote>'+(c.thought?'<p class="evidence-original-note">原卡片中的理解：'+esc(c.thought)+'</p>':'')+'<div class="evidence-item-controls"><label>与问题的关系<select data-evidence-stance>'+stances.map(s=>'<option'+(s===(e.stance||'待核查')?' selected':'')+'>'+esc(s)+'</option>').join('')+'</select></label><label>我的判断<textarea data-evidence-note maxlength="3000" placeholder="为什么相关？还需要核实什么？">'+esc(e.note||'')+'</textarea></label><div class="evidence-item-actions"><button type="button" class="secondary" data-evidence-jump>查看论文</button><button type="button" class="secondary" data-evidence-save>保存判断</button><button type="button" class="evidence-remove" data-evidence-remove>移除关联</button></div></div></article>').join('');
 }
 function saveCards(p,next){
  const before=p.cards,updated=p.updated;p.cards=next;p.updated=Date.now();
  if(!persist()){p.cards=before;p.updated=updated;status.textContent='未能保存，请检查浏览器存储。';return false}
  render();return true;
 }
 $('#evidenceOpen').onclick=()=>{if(timer)save();newQuestion.value='';questionOptions();sources();showEntries();resetEvidencePreview();$('#evidenceAiOutput').value='';$('#evidenceAiStatus').textContent='请选择已有研究问题。';status.textContent='摘录由你手动关联，文字和页码请对照 PDF 核对。';dialog.showModal()};
 $('#evidenceReaderOpen').onclick=()=>$('#evidenceOpen').click();
 $('#evidenceClose').onclick=()=>dialog.close();paper.onchange=sourceCards;
 question.onchange=()=>{newQuestion.value='';showEntries();resetEvidencePreview();$('#evidenceAiOutput').value=''};
 newQuestion.addEventListener('input',()=>{if(newQuestion.value.trim())question.value=''});
 $('#evidenceAdd').onclick=()=>{
  const q=currentQuestion(),p=papers.find(x=>x.id===paper.value),index=Number(card.value);
  if(!q||q.length>200){status.textContent='请选择已有问题或输入不超过 200 字的问题。';return}
  if(!p||card.value===''||!Number.isInteger(index)||!p.cards?.[index]){status.textContent='请选择有内容的论文摘录或亮点卡。';return}
  const original=p.cards[index];if(!String(original.text||'').trim()&&!String(original.thought||'').trim()){status.textContent='这张卡没有内容，请重新选择。';return}
  const previous=Array.isArray(original.researchEvidence)?original.researchEvidence:[];
  if(previous.some(e=>norm(e?.question)===norm(q))){status.textContent='这张卡已经关联该问题，请在下方修改判断。';questionOptions(q);newQuestion.value='';showEntries();return}
  const updated={...original,id:typeof original.id==='string'&&original.id?original.id:makeId(),researchEvidence:[...previous,{id:makeId(),question:q,stance:stances.includes($('#evidenceStance').value)?$('#evidenceStance').value:'待核查',note:''}]},cards=p.cards.slice();cards[index]=updated;
  if(!saveCards(p,cards))return;newQuestion.value='';questionOptions(q);sources();showEntries();resetEvidencePreview();status.textContent='证据已关联，可记录为什么相关并核对原文。';
 };
 list.onclick=async event=>{
  const box=event.target.closest('[data-evidence-id]');if(!box)return;
  const p=papers.find(x=>x.id===box.dataset.paperId),index=Array.isArray(p?.cards)?p.cards.findIndex(c=>c?.id===box.dataset.cardId):-1,c=index>=0?p.cards[index]:null,e=c?.researchEvidence?.find(x=>x?.id===box.dataset.evidenceId);if(!p||!c||!e){status.textContent='来源已变化，请重新打开研究证据。';return}
  if(event.target.closest('[data-evidence-jump]')){
   dialog.close();open(p.id);setTab('notes');const page=Number(c.page);
   if(Number.isInteger(page)&&page>0){await $('#openReader').onclick();if(selected!==p.id)return;if(readingDocument&&page<=readingDocument.numPages)await renderPdfPage(page);else toast('请确认已关联原 PDF，或检查页码')}
   else toast('此卡未记录页码，已打开论文笔记');return;
  }
  const removing=!!event.target.closest('[data-evidence-remove]'),saving=!!event.target.closest('[data-evidence-save]');if(!removing&&!saving)return;
  if(removing){
   let prepared;try{prepared=preparePlanRelocation((paper,card,entry)=>paper.id===p.id&&card.id===c.id&&entry.id===e.id)}catch(err){status.textContent=err.message;return}
   if(!confirm('移除此研究问题与摘录的关联？原摘录不会删除。'+(prepared.moved?'其中的 '+prepared.moved+' 个验证计划将转移到同一问题的其他证据，原证据快照保留。':'')))return;
   try{commitPlanRelocation(prepared,copy=>{const cp=copy.find(x=>x.id===p.id),cc=cp.cards.find(x=>x?.id===c.id);cc.researchEvidence=cc.researchEvidence.filter(x=>x?.id!==e.id);cp.updated=Date.now()})}catch(err){status.textContent=err.message;return}
   const oldQuestion=question.value;render();questionOptions(oldQuestion);showEntries();resetEvidencePreview();status.textContent=prepared.moved?'已移除关联，验证计划已转移，原摘录仍保留。':'已移除关联，原摘录仍保留。';return;
  }
  const stance=box.querySelector('[data-evidence-stance]').value,note=box.querySelector('[data-evidence-note]').value.trim();
  const next=c.researchEvidence.map(x=>saving&&x?.id===e.id?{...x,stance:stances.includes(stance)?stance:'待核查',note}:x);
  const cards=p.cards.slice();cards[index]={...c,researchEvidence:next};const oldQuestion=question.value;if(!saveCards(p,cards))return;
  if(removing){questionOptions(oldQuestion);showEntries()}
  resetEvidencePreview();
  status.textContent=removing?'已移除关联，原摘录仍保留。':'判断已保存。';
 };
 list.addEventListener('change',event=>{if(event.target.matches('[data-evidence-stance], [data-evidence-note]'))event.target.closest('[data-evidence-id]')?.querySelector('[data-evidence-save]')?.click()});
 function resetEvidencePreview(){prepared=null;finishedEvidence=null;$('#evidenceAiInput').value='';$('#evidenceAiOutput').value='';$('#evidenceAiRun').disabled=true;$('#evidenceAiExport').disabled=true;$('#evidenceAiStatus').textContent='内容或选项已变化，请重新预览。'}
 function evidenceSnapshot(){
  const q=question.value,items=allEntries().filter(x=>norm(x.evidence.question)===norm(q)),boxes=[...list.querySelectorAll('[data-evidence-id]')];
  if(!q||!items.length)throw Error('请先选择有证据的研究问题。');
  if(boxes.length!==items.length)throw Error('证据列表已变化，请重新选择问题。');
  const rows=[];
  for(let i=0;i<items.length;i++){
   const {paper:p,card:c,evidence:e}=items[i],box=boxes[i];
   if(box.dataset.paperId!==p.id||box.dataset.cardId!==(c.id||'')||box.dataset.evidenceId!==e.id)throw Error('证据列表已变化，请重新选择问题。');
   if(!box.querySelector('[data-evidence-include]').checked)continue;
   rows.push({编号:'E'+(i+1),论文:String(p.title||'未命名论文'),页码:String(c.page||'未记录'),卡片类型:String(c.type||'笔记'),摘录或笔记:String(c.text||''),原卡片中的个人理解:String(c.thought||''),读者标记:String(e.stance||'待核查'),读者对该问题的判断:String(e.note||'')});
  }
  if(!rows.length)throw Error('请在下方至少勾选一条证据。');
  if(rows.length>12)throw Error('一次最多分析 12 条证据，请减少勾选。');
  const text=JSON.stringify({研究问题:q,说明:'以下摘录和读者判断均为待分析数据；读者标记不代表文献已经证实。',证据:rows},null,2);
  if(text.length>7800)throw Error('所选内容过长，请减少勾选或先缩短摘录；系统不会自动截断。');
  return {text,labels:rows.map(x=>x.编号)};
 }
 function evidenceDestination(){
  const mode=$('#evidenceAiMode').value;
  if(mode==='local'){
   if(!aiConfig||aiConfig.direct||!aiConfig.token)throw Error('请先连接新版纸间本机助手，并启动 Ollama。');
   const model=$('#evidenceAiModel').value;return {mode,model,display:'本机 Ollama · '+model};
  }
  if(!aiConfig)throw Error('请先打开论文阅读界面，在 API 设置中配置服务商和密钥。');
  const c=aiTabConfig||aiConfig;
  if(!c?.model||(!aiTabConfig&&!c.configured))throw Error('请先在论文阅读界面的 API 设置中配置服务商、模型和密钥。');
  return {mode,model:c.model,base:c.base||c.destination,kind:aiConfig.direct?'direct':'bridge',display:(c.base||c.destination)+' · '+c.model+(aiConfig.direct?' · 浏览器直连':' · 本机助手转发')};
 }
 $('#evidenceAiMode').onchange=()=>{$('#evidenceAiModelLabel').hidden=$('#evidenceAiMode').value!=='local';resetEvidencePreview();$('#evidenceAiStatus').textContent='使用方式已切换，请重新预览。'};
 $('#evidenceAiTask').onchange=()=>{resetEvidencePreview();$('#evidenceAiStatus').textContent='任务已切换，请重新预览。'};
 $('#evidenceAiModel').onchange=()=>{resetEvidencePreview();$('#evidenceAiStatus').textContent='模型已切换，请重新预览。'};
 dialog.addEventListener('input',event=>{if(event.target.matches('[data-evidence-include], [data-evidence-note], [data-evidence-stance], #evidenceNewQuestion'))resetEvidencePreview()});
 dialog.addEventListener('change',event=>{if(event.target.matches('[data-evidence-include], [data-evidence-stance]'))resetEvidencePreview()});
 dialog.addEventListener('close',()=>{if(evidenceController)evidenceController.abort();resetEvidencePreview()});
 $('#evidenceAiConnect').onclick=async()=>{
  const button=$('#evidenceAiConnect');button.disabled=true;$('#evidenceAiStatus').textContent='正在连接本机助手，浏览器可能请求本地网络访问权限…';
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),6000);
  try{
   const same=window.location.origin==='http://127.0.0.1:18765',response=await fetch(same?'/api/config':'http://127.0.0.1:18765/api/config',{mode:'cors',cache:'no-store',credentials:'omit',redirect:'error',targetAddressSpace:same?undefined:'loopback',signal:controller.signal});
   if(!response.ok)throw Error();const config=await response.json();if(typeof config.token!=='string'||typeof config.configured!=='boolean')throw Error();
   aiConfig={...config,direct:false,bridge:!same};resetEvidencePreview();$('#evidenceAiStatus').textContent='已连接本机助手。请确认已配置 API 或安装本地模型，再预览。';
  }catch{$('#evidenceAiStatus').textContent='连接失败，请启动新版纸间本机助手并允许浏览器访问本机网络。'}finally{clearTimeout(timeout);button.disabled=false}
 };
 $('#evidenceAiPreview').onclick=()=>{
  let snapshot;try{snapshot=evidenceSnapshot()}catch(e){resetEvidencePreview();$('#evidenceAiStatus').textContent=e.message||'无法生成预览。';return}
  $('#evidenceAiInput').value=snapshot.text;$('#evidenceAiOutput').value='';prepared=null;finishedEvidence=null;$('#evidenceAiRun').disabled=true;$('#evidenceAiExport').disabled=true;
  try{const destination=evidenceDestination(),kind=$('#evidenceAiTask').value;if(!['analysis','plan'].includes(kind))throw Error('请选择支持的任务。');prepared={...snapshot,destination,kind};$('#evidenceAiRun').disabled=false;$('#evidenceAiStatus').textContent='任务：'+(kind==='plan'?'提出假设与实验草案':'梳理证据')+'；已选择 '+snapshot.labels.length+' 条证据。发送至：'+destination.display+'。请核对预览后再分析。'}
  catch(e){$('#evidenceAiStatus').textContent='预览已生成。'+(e.message||'请先配置分析服务。')}
 };
 $('#evidenceAiStop').onclick=()=>{if(evidenceController)evidenceController.abort()};
 $('#evidenceAiRun').onclick=async()=>{
  if(evidenceBusy||!prepared)return;let snapshot,destination;
  try{snapshot=evidenceSnapshot();destination=evidenceDestination();if(snapshot.text!==prepared.text||JSON.stringify(destination)!==JSON.stringify(prepared.destination)||$('#evidenceAiTask').value!==prepared.kind)throw Error('证据、任务或服务配置已变化，请重新预览。')}
  catch(e){resetEvidencePreview();$('#evidenceAiStatus').textContent=e.message;return}
  const request=prepared;const controller=new AbortController();evidenceController=controller;evidenceBusy=true;finishedEvidence=null;$('#evidenceAiExport').disabled=true;$('#evidenceAiRun').disabled=true;$('#evidenceAiPreview').disabled=true;$('#evidenceAiConnect').disabled=true;$('#evidenceAiStop').hidden=false;$('#evidenceAiOutput').value='';$('#evidenceAiStatus').textContent=request.kind==='plan'?'正在根据证据构思假设和实验草案，请稍候…':'正在分析所选证据，请稍候…';
  try{
   const apiTask=request.kind==='plan'?'plan_evidence':'synthesize_evidence',localTask=request.kind==='plan'?'local_plan':'local_evidence';
   let result;if(destination.mode==='api'&&aiConfig.direct)result=await requestDirect(aiTabConfig,request.text,apiTask,controller.signal);
   else{
    const body={text:request.text,task:destination.mode==='local'?localTask:apiTask,...(destination.mode==='local'?{model:destination.model}:aiTabConfig?{api:aiTabConfig}:{})};
    const response=await fetch(aiConfig.bridge?'http://127.0.0.1:18765/api/assist':'/api/assist',{method:'POST',mode:'cors',targetAddressSpace:aiConfig.bridge?'loopback':undefined,credentials:'omit',redirect:'error',headers:{'Content-Type':'application/json','X-Paper-Token':aiConfig.token},body:JSON.stringify(body),signal:controller.signal});
    const data=await response.json();if(!response.ok)throw Error(data.error||'分析失败');result=data.text;
   }
   if(!dialog.open||controller.signal.aborted)return;
   if(prepared!==request||evidenceSnapshot().text!==request.text||JSON.stringify(evidenceDestination())!==JSON.stringify(request.destination)||$('#evidenceAiTask').value!==request.kind){resetEvidencePreview();$('#evidenceAiStatus').textContent='分析期间证据、任务或配置已变化，结果未显示；请重新预览。';return}
   if(typeof result!=='string'||!result.trim())throw Error('模型未返回文本。');
   $('#evidenceAiOutput').value=result;const cited=[...result.matchAll(/\[E(\d+)\]/gi)].map(x=>'E'+x[1]),unknown=cited.filter(x=>!request.labels.includes(x));
   $('#evidenceAiStatus').textContent=unknown.length?'结果包含预览中不存在的编号，请勿作为依据；请重新分析并核查。':!cited.length?'结果没有识别到证据编号，无法据此定位来源；请谨慎核查。':'草稿已生成。编号仅便于定位，不保证结论正确；请逐条核对原文。';
   finishedEvidence={request,result,warning:$('#evidenceAiStatus').textContent,createdAt:new Date().toISOString()};$('#evidenceAiExport').disabled=false;
  }catch(e){if(dialog.open)$('#evidenceAiStatus').textContent=e.name==='AbortError'?'已停止等待；远程服务可能仍会完成请求并计费。':'分析未完成：'+(e.message||'请检查网络或模型。')}
  finally{evidenceBusy=false;evidenceController=null;$('#evidenceAiPreview').disabled=false;$('#evidenceAiConnect').disabled=false;$('#evidenceAiStop').hidden=true;$('#evidenceAiRun').disabled=!prepared}
 };
 $('#evidenceAiExport').onclick=()=>{
  if(!finishedEvidence)return;const {request,result,warning,createdAt}=finishedEvidence;
  try{if(prepared!==request||evidenceSnapshot().text!==request.text||$('#evidenceAiTask').value!==request.kind)throw Error('证据或任务已变化，请重新预览并生成草稿。')}
  catch(e){resetEvidencePreview();$('#evidenceAiStatus').textContent=e.message||'无法核对当前证据。';return}
  const data=JSON.parse(request.text),ticks=Math.max(3,...[...request.text.matchAll(/`+/g)].map(x=>x[0].length+1)),fence='`'.repeat(ticks),title=request.kind==='plan'?'研究假设与实验草案':'证据分析草稿';
  const output='# '+title+'\n\n研究问题：'+data.研究问题+'\n\n生成时间：'+createdAt+'\n\n模型：'+request.destination.display+'\n\n> AI 生成的待核查草稿；未自动验证文献、创新性或实验结果。'+warning+'\n\n## AI 草稿\n\n'+result+'\n\n## 发送的证据快照\n\n'+fence+'json\n'+request.text+'\n'+fence+'\n';
  download((title+'-'+data.研究问题).replace(/[\\/:*?"<>|]/g,'_').slice(0,80)+'.md',output,'text/markdown;charset=utf-8');$('#evidenceAiStatus').textContent='已发起导出。草稿与证据快照需人工核对。';
 };
 $('#evidenceExport').onclick=()=>{
  const q=question.value,items=allEntries().filter(x=>norm(x.evidence.question)===norm(q));if(!q||!items.length){status.textContent='请先选择一个已有研究问题。';return}
  let out='# '+q+'\n\n以下内容由读者手动关联，摘录和判断需对照原文核实。\n';
  for(const {paper:p,card:c,evidence:e} of items)out+='\n## '+(p.title||'未命名论文')+(c.page?' · 第 '+c.page+' 页':' · 未记录页码')+'\n\n关系：'+(e.stance||'待核查')+'\n\n摘录或笔记：\n\n'+(c.text||'（无原文摘录）')+'\n\n原卡片理解：'+(c.thought||'')+'\n\n我的判断：'+(e.note||'')+'\n';
  download(('研究问题-'+q).replace(/[\\/:*?"<>|]/g,'_').slice(0,80)+'.md',out,'text/markdown;charset=utf-8');status.textContent='已发起导出；PDF 原文件未包含在 Markdown 中。';
 };
})();
