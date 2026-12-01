'use strict';
// Translation is explicitly requested; the PDF is sent only to the local helper.
let pdfTranslateBusy=false,pdfTranslateUrls=[];
function clearPdfTranslation(){for(const url of pdfTranslateUrls)URL.revokeObjectURL(url);pdfTranslateUrls=[];$('#pdfTranslationResults').replaceChildren()}
const openAiPanelBeforePdfTranslate=openAiPanel;
openAiPanel=async function(){if(aiOwner!==selected){clearPdfTranslation();$('#pdfTranslateStatus').textContent='需先启动并连接本机助手；PDF 最大 30 MB。'}return openAiPanelBeforePdfTranslate()};
$('#pdfTranslateScope').onchange=()=>{$('#pdfTranslatePagesLabel').hidden=$('#pdfTranslateScope').value!=='range'};
function showPdfTranslateDestination(){
 const config=aiTabConfig||aiConfig;
 $('#pdfTranslateDestination').textContent=$('#pdfTranslateEngine').value==='google'?'所选页面的文字会发送给 Google。':config?.model&&(aiTabConfig||config.configured)?'发送至：'+(config.base||config.destination)+' · 模型：'+config.model+' · 接口：'+(config.mode==='responses'?'Responses':'Chat Completions')+'。':'请先在上方 API 设置中配置可用的大模型。';
}
$('#pdfTranslateEngine').onchange=showPdfTranslateDestination;
document.querySelector('.pdf-translate-box').addEventListener('toggle',showPdfTranslateDestination);
for(const id of ['aiSetConfig','aiClearConfig','aiConnectLocal'])$('#'+id).addEventListener('click',()=>setTimeout(showPdfTranslateDestination,0));
$('#pdfTranslateRun').onclick=async()=>{
 if(pdfTranslateBusy)return;
 if(!readingDocument||pdfOwner!==selected){$('#pdfTranslateStatus').textContent='请先打开这篇论文的 PDF。';return}
 if(!aiConfig||aiConfig.direct){$('#pdfTranslateStatus').textContent='请先启动本机助手，再点击上方“连接本机助手”。';return}
 const owner=selected,doc=readingDocument,scope=$('#pdfTranslateScope').value,engine=$('#pdfTranslateEngine').value;
 if(!['api','google'].includes(engine)){$('#pdfTranslateStatus').textContent='请选择翻译引擎。';return}
 if(engine==='api'&&!aiConfig.capabilities?.pdf_api){$('#pdfTranslateStatus').textContent='当前本机助手版本不支持大模型 PDF 翻译。请下载新版并重启助手，再重新连接。';return}
 const current=aiTabConfig||aiConfig;if(engine==='api'&&(!current?.model||(!aiTabConfig&&!current.configured))){$('#aiSettings').open=true;$('#pdfTranslateStatus').textContent='请先在 API 设置中配置服务商、模型和密钥。';return}
 let pages=scope==='current'?String(readingPage):scope==='range'?$('#pdfTranslatePages').value.replace(/\s+/g,''):'';
 if(scope==='range'){
  if(!/^[1-9]\d*(?:-[1-9]\d*)?(?:,[1-9]\d*(?:-[1-9]\d*)?)*$/.test(pages)||pages.length>200){$('#pdfTranslateStatus').textContent='请输入有效页码，例如 1-3,5。';return}
  if(pages.split(',').some(part=>{const n=part.split('-').map(Number);return n[0]>doc.numPages||n[n.length-1]>doc.numPages||n[0]>n[n.length-1]})){$('#pdfTranslateStatus').textContent='页码超出论文范围，或起始页大于结束页。';return}
 }
 const target=engine==='api'?(current.base||current.destination)+' · '+current.model:'Google 翻译',range=scope==='all'?'整篇论文':scope==='current'?'第 '+readingPage+' 页':'第 '+pages+' 页';
 if(!confirm('将翻译'+range+'。\n\n所选页面的文字会发送至：'+target+(engine==='api'?'。\n大模型按段请求，可能产生费用；建议先试译一页。':'。')+'\n\n请确认后继续。'))return;
 const tabConfig=aiTabConfig?{...aiTabConfig}:null,token=aiConfig.token,bridge=aiConfig.bridge;
 pdfTranslateBusy=true;$('#pdfTranslateRun').disabled=true;clearPdfTranslation();$('#pdfTranslateStatus').textContent='正在生成译文；整篇可能需要数分钟，首次使用可能需要下载字体。请保持页面和本机助手打开。';
 try{
  const bytes=await doc.getData();
  if(bytes.length>30*1024*1024)throw Error('PDF 超过 30 MB，请先缩小文件。');
  let body=bytes,contentType='application/pdf';
  if(engine==='api'){
   const meta=new TextEncoder().encode(JSON.stringify({api:tabConfig}));if(meta.length>16384)throw Error('模型配置过长，请检查 API 设置。');
   const prefix=new Uint8Array(4);new DataView(prefix.buffer).setUint32(0,meta.length,false);body=new Blob([prefix,meta,bytes],{type:'application/octet-stream'});contentType='application/octet-stream';
  }
  const response=await fetch(bridge?'http://127.0.0.1:18765/api/pdf-translate':'/api/pdf-translate',{method:'POST',mode:'cors',targetAddressSpace:bridge?'loopback':undefined,credentials:'omit',redirect:'error',headers:{'Content-Type':contentType,'X-Paper-Token':token,'X-Paper-Pages':pages},body});
  if(!response.ok){let message='翻译失败，请检查本机助手。';try{message=(await response.json()).error||message}catch{}throw Error(message)}
  const data=new Uint8Array(await response.arrayBuffer());
  if(owner!==selected||doc!==readingDocument){$('#pdfTranslateStatus').textContent='翻译完成，但论文已切换，结果未显示。';return}
  const files=fflate.unzipSync(data),results=$('#pdfTranslationResults');
  for(const [name,label] of [['translated-dual.pdf','双语对照 PDF'],['translated-mono.pdf','中文译文 PDF']]){
   const file=files[name];if(!file||file.length<8||String.fromCharCode(...file.subarray(0,5))!=='%PDF-')throw Error('译文文件不完整。');
   const url=URL.createObjectURL(new Blob([file],{type:'application/pdf'}));pdfTranslateUrls.push(url);
   const row=document.createElement('div'),open=document.createElement('a'),download=document.createElement('a');
   open.href=url;open.target='_blank';open.rel='noopener noreferrer';open.textContent='打开'+label;
   download.href=url;download.download=name;download.textContent='下载';row.append(open,document.createTextNode(' · '),download);results.append(row)
  }
  $('#pdfTranslateStatus').textContent='已生成。双语版按原页与译页交替排列；未选中的页面保持原文。请核对公式、表格及译文。';
 }catch(e){clearPdfTranslation();$('#pdfTranslateStatus').textContent=e instanceof TypeError?'连接中断：请确认本机助手仍在运行。翻译可能仍在后台进行，请稍后再试。':'翻译未完成：'+(e.message||'请重试。')}
 finally{pdfTranslateBusy=false;$('#pdfTranslateRun').disabled=false}
};
const closeReaderBeforePdfTranslate=closeReader;
closeReader=function(){clearPdfTranslation();closeReaderBeforePdfTranslate()};
