'use strict';
let modelPollTimer=null,modelPollActive=false;
$('#localModelChoice').onchange=()=>{$('#localModelCommand').textContent='ollama pull '+$('#localModelChoice').value};
async function localModelAction(payload){
 if(!aiConfig||aiConfig.direct)throw Error('请先启动并连接新版纸间本机助手。');
 const response=await fetch(aiConfig.bridge?'http://127.0.0.1:18765/api/local-model':'/api/local-model',{method:'POST',mode:'cors',targetAddressSpace:aiConfig.bridge?'loopback':undefined,credentials:'omit',redirect:'error',headers:{'Content-Type':'application/json','X-Paper-Token':aiConfig.token},body:JSON.stringify(payload)});
 const data=await response.json();if(!response.ok)throw Error(data.error||'本机模型操作失败');return data;
}
async function checkLocalModels(){
 const list=await localModelAction({action:'list'}),model=$('#localModelChoice').value;
 $('#localModelStatus').textContent=list.models.includes(model)?'所选模型已安装，可以使用。':'所选模型尚未下载；可点击“下载所选模型”。';
}
async function pollLocalModel(){
 if(modelPollActive)return;modelPollActive=true;
 try{
  const state=await localModelAction({action:'status'}),bar=$('#localModelProgress');
  if(state.state==='running'){
   const percent=state.total>0?Math.round(state.completed/state.total*100):null;
   bar.hidden=percent===null;if(percent!==null)bar.value=Math.max(0,Math.min(100,percent));
   $('#localModelStatus').textContent='正在下载 '+state.model+'：'+state.status+(percent===null?'':'（当前文件 '+percent+'%）')+'。关闭网页后下载可能仍会继续。';
   modelPollTimer=setTimeout(pollLocalModel,1800);
  }else{
   bar.hidden=true;$('#localModelDownload').disabled=false;
   if(state.state==='error')$('#localModelStatus').textContent=state.status;
   else await checkLocalModels();
  }
 }catch(e){$('#localModelProgress').hidden=true;$('#localModelDownload').disabled=false;$('#localModelStatus').textContent=e.message||'无法连接本机助手。'}
 finally{modelPollActive=false}
}
$('#localModelCheck').onclick=async()=>{try{await checkLocalModels();await pollLocalModel()}catch(e){$('#localModelStatus').textContent=e.message||'无法检查模型。'}};
$('#localModelDownload').onclick=async()=>{
 const select=$('#localModelChoice'),model=select.value,label=select.options[select.selectedIndex].text;
 if(!aiConfig||aiConfig.direct){$('#localModelStatus').textContent='请先启动并连接新版纸间本机助手。';return}
 if(!confirm('将通过本机 Ollama 下载 '+label+'。\n\n模型文件会占用磁盘空间并消耗网络流量，是否开始？'))return;
 $('#localModelDownload').disabled=true;
 try{await localModelAction({action:'pull',model});clearTimeout(modelPollTimer);await pollLocalModel()}
 catch(e){$('#localModelDownload').disabled=false;$('#localModelStatus').textContent=e.message||'无法开始下载。'}
};
for(const [id,task] of [['localTranslate','local_translate'],['localExplain','local_explain']])$('#'+id).onclick=async()=>{
 if(aiBusy)return;
 const text=$('#aiSource').value.trim(),model=$('#localModelChoice').value;
 if(!text){toast('请先选取或粘贴文字');return}
 if(text.length>8000){toast('文字过长，请分段处理');return}
 if(!aiConfig||aiConfig.direct){$('#aiStatus').textContent='请先启动并连接新版纸间本机助手。';return}
 const owner=selected,page=aiPage,sourceAnchor=aiSourceAnchor,run=++aiRun;aiBusy=true;aiController=new AbortController();
 $('#localTranslate').disabled=$('#localExplain').disabled=true;$('#aiSource').disabled=true;$('#aiStop').hidden=false;$('#aiResult').value='';aiResultOwner=null;aiResultAnchor=null;refreshTranslationComparison();
 $('#aiStatus').textContent='正在本机运行 '+model+'；首次加载模型可能较慢。';
 try{
  const response=await fetch(aiConfig.bridge?'http://127.0.0.1:18765/api/assist':'/api/assist',{method:'POST',mode:'cors',targetAddressSpace:aiConfig.bridge?'loopback':undefined,credentials:'omit',redirect:'error',headers:{'Content-Type':'application/json','X-Paper-Token':aiConfig.token},body:JSON.stringify({task,model,text}),signal:aiController.signal});
  const data=await response.json();if(!response.ok)throw Error(data.error||'本地模型调用失败');
  if(run!==aiRun||owner!==selected)return;
  $('#aiResult').value=data.text;aiResultSource=text;aiResultPage=page;aiResultAnchor=sourceAnchor&&sourceAnchor.quote===text?sourceAnchor:null;aiResultOwner=owner;$('#aiStatus').textContent='本地模型已生成；请对照原文核查。';
 }catch(e){if(run===aiRun)$('#aiStatus').textContent=e.name==='AbortError'?'已停止等待，本机推理可能仍在进行。':e instanceof TypeError?'无法连接本机助手，请确认新版助手已启动。':'调用未完成：'+(e.message||'请检查 Ollama')}
 finally{aiBusy=false;aiController=null;$('#aiSource').disabled=false;$('#aiStop').hidden=true;$('#localTranslate').disabled=$('#localExplain').disabled=false;refreshTranslationComparison()}
};
