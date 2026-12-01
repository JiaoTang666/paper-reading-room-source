'use strict';
// Desktop PDFs are copied to the user's local library, not browser storage.
const desktopPdfUrl=id=>'/api/library/pdf/'+encodeURIComponent(id);
async function desktopPdfRequest(id,options={}){const r=await fetch(desktopPdfUrl(id)+(options.query||''),{method:options.method||'GET',headers:{'X-Paper-Token':desktopToken,...(options.headers||{})},body:options.body});if(r.status===404)return null;if(!r.ok){const data=await r.json().catch(()=>({}));throw Error(data.error||'无法访问 PDF 副本')}return r}
const pdfGet=async id=>{const r=await desktopPdfRequest(id);if(!r)return null;const p=papers.find(x=>x.id===id);return new File([await r.blob()],p?.pdfName||'论文.pdf',{type:'application/pdf'})};
const pdfDelete=async id=>desktopPdfRequest(id,{method:'POST',query:'?delete=1'});
function displayPdf(file,id,stored){if(pdfUrl)URL.revokeObjectURL(pdfUrl);pdfUrl=URL.createObjectURL(file);pdfOwner=id;$('#pdfEmpty').classList.add('hidden');$('#pdfFrame').classList.remove('hidden');$('#pdfFrame').src=pdfUrl;$('#pdfStatus').textContent=stored?'PDF 已保存在本机资料库':'PDF 仅本次可用'}
async function validPdf(file){if(!file)return false;const data=new Uint8Array(await file.slice(0,1024).arrayBuffer());return new TextDecoder().decode(data).includes('%PDF-')}
async function attach(file,id){
 if(!await validPdf(file)){alert('文件不是有效的 PDF，请选择 PDF 文件。');return}
 try{
  $('#pdfStatus').textContent='正在复制 PDF 到本机资料库…';
  const staged=await desktopPdfRequest(id,{method:'POST',query:'?name='+encodeURIComponent(file.name),headers:{'Content-Type':'application/pdf'},body:file});const data=await staged.json();
  if(timer)save();const p=papers.find(x=>x.id===id);if(!p)throw Error('论文已删除，请重新导入。');
  const expected=libraryStorage.getItem(KEY);if(JSON.stringify(papers)!==JSON.stringify(JSON.parse(expected)))throw Error('资料库发生变化，请重新导入。');
  const previous={name:p.pdfName,stored:p.pdfStored,updated:p.updated};p.pdfName=file.name;p.pdfStored=true;p.updated=Date.now();
  try{libraryStorage.commitAttachment({id,name:file.name,sha256:data.sha256,expected,papers:JSON.stringify(papers)})}
  catch(error){if(previous.name===undefined)delete p.pdfName;else p.pdfName=previous.name;if(previous.stored===undefined)delete p.pdfStored;else p.pdfStored=previous.stored;p.updated=previous.updated;throw error}
  $('#saveState').textContent='已自动保存';if(selected===id&&pdfOwner===id)await displayPdf(file,id,true);renderPdfInfo();render();toast('PDF 已复制到本机资料库');
 }catch(error){$('#pdfStatus').textContent='PDF 未保存到本机资料库，请重新选择。';alert(error.message||'PDF 未能保存，请检查磁盘空间。')}
}
function renderPdfInfo(){const p=getPaper();$('#pdfAttached').textContent=p?.pdfName?(p.pdfStored?`本地 PDF：${p.pdfName}（保存在纸间资料库）`:`需要重新关联 PDF：${p.pdfName}`):'尚未关联 PDF。可在“边读边记”中选择本地文件。'}
const openBeforeLocalPdf=open;open=function(id){openBeforeLocalPdf(id);renderPdfInfo()};
const readerBeforeLocalPdf=$('#openReader').onclick;$('#openReader').onclick=async()=>{readerBeforeLocalPdf();const id=selected,p=getPaper();if(!p)return;$('#pdfStatus').textContent=p.pdfName?`正在查找本地 PDF：${p.pdfName}…`:'请选择本地 PDF；文件将复制到纸间资料库。';try{const file=await pdfGet(id);if(selected!==id||pdfOwner!==id)return;if(file)await displayPdf(file,id,true);else $('#pdfStatus').textContent=p.pdfName?'未找到 PDF 副本，请重新选择原文件。':'请选择本地 PDF；文件将复制到纸间资料库。'}catch(e){if(selected===id&&pdfOwner===id)$('#pdfStatus').textContent='无法读取本地 PDF，请检查资料库。'}};
$('#pdfFile').onchange=async e=>{const file=e.target.files?.[0],id=selected;if(file&&id)await attach(file,id);e.target.value=''};
$('#newPdfButton').onclick=()=>$('#newPdfFile').click();
$('#newPdfFile').onchange=async e=>{const file=e.target.files?.[0];if(!file)return;try{if(!await validPdf(file)){alert('文件不是有效的 PDF，请重新选择。');return}create();const id=selected,p=getPaper();p.title=file.name.replace(/\.pdf$/i,'');form.elements.title.value=p.title;save();$('#openReader').click();await attach(file,id)}finally{e.target.value=''}};
const deleteBeforePdf=$('#deleteBtn').onclick;$('#deleteBtn').onclick=()=>{const id=selected;deleteBeforePdf();if(id&&!papers.some(p=>p.id===id))pdfDelete(id).catch(()=>toast('论文已删除；PDF 索引未能清除'))};
renderPdfInfo();
