'use strict';
// Extract candidates locally; a DOI lookup shares only that identifier with Crossref.
let metadataRun=0;
async function extractPaperMetadata(doc,owner,automatic){
 const p=papers.find(x=>x.id===owner);if(!p||!doc)return;
 if(timer)save();const initial={...p};
 if(automatic&&p.identifier&&p.title&&p.title!==String(p.pdfName||'').replace(/\.pdf$/i,''))return;
 const run=++metadataRun;
 const button=$('#extractPaperInfo');button.disabled=true;button.textContent='正在识别…';
 try{
  const [metadata,page]=await Promise.all([doc.getMetadata().catch(()=>null),doc.getPage(1)]),content=await page.getTextContent();
  if(run!==metadataRun||owner!==selected||doc!==readingDocument)return;
  const text=content.items.map(x=>x.str+(x.hasEOL?'\n':' ')).join(''),matches=[...new Set((text.match(/10\.\d{4,9}\/[a-z0-9][a-z0-9.\-_;()/:]+/gi)||[]).map(x=>x.replace(/[.,;:)]+$/,'')))];
  const doi=matches.length===1?matches[0]:'';let result=null;
  if(doi&&!automatic&&confirm('检测到 DOI。是否将该 DOI 发送至 Crossref 查询论文信息？')){try{const response=await fetch('https://api.crossref.org/works/'+encodeURIComponent(doi),{signal:AbortSignal.timeout(10000),headers:{Accept:'application/json'}});if(response.ok)result=(await response.json()).message}catch{}}
  if(run!==metadataRun||owner!==selected||doc!==readingDocument)return;
  if(timer)save();const current=papers.find(x=>x.id===owner);if(!current)return;
  const filename=String(current.pdfName||'').replace(/\.pdf$/i,''),meta=metadata?.info||{};
  const candidates={identifier:doi,title:result?.title?.[0]||'',authors:(result?.author||[]).map(a=>[a.given,a.family].filter(Boolean).join(' ')).join(', '),venue:[result?.['container-title']?.[0],result?.published?.['date-parts']?.[0]?.[0]||result?.issued?.['date-parts']?.[0]?.[0]].filter(Boolean).join(' · '),affiliations:[...new Set((result?.author||[]).flatMap(a=>(a.affiliation||[]).map(x=>x.name).filter(Boolean)))].join('；'),url:result?.URL||''};
  if(!candidates.title&&typeof meta.Title==='string'&&meta.Title.trim().length>8&&!/^(untitled|microsoft word|arxiv|paper)$/i.test(meta.Title.trim()))candidates.title=meta.Title.trim();
  const changedKeys=[];for(const [key,value] of Object.entries(candidates)){
   if(!value||current[key]!==initial[key])continue;
   if(current[key]&&!(key==='title'&&current[key]===filename))continue;
   current[key]=String(value);changedKeys.push(key);
  }
  const changed=changedKeys.length;
  if(changed){current.updated=Date.now();if(!persist()){for(const key of [...changedKeys,'updated']){if(Object.hasOwn(initial,key))current[key]=initial[key];else delete current[key]}toast('识别结果未能保存');return}for(const key of changedKeys)if(form.elements[key])form.elements[key].value=current[key];render();toast('已识别 '+changed+' 项信息，请核对')}
  else if(!automatic)toast(matches.length>1?'首页发现多个 DOI，请手动核对':'未识别到新信息；扫描版 PDF 需要 OCR');
  if(changed&&!automatic)alert('已识别 '+changed+' 项信息，请核对。机构来自 Crossref 作者机构字段；影响因子需要从有授权的来源按年份核对。');
 }catch(e){if(!automatic)toast('无法识别 PDF 信息，请确认文件可读')}
 finally{if(run===metadataRun){button.disabled=false;button.textContent='从 PDF 识别信息'}}
}
const displayPdfBeforeMetadata=displayPdf;
displayPdf=async function(file,id,stored){const before=readingDocument,result=await displayPdfBeforeMetadata(file,id,stored);if(selected===id&&pdfOwner===id&&readingDocument&&readingDocument!==before)void extractPaperMetadata(readingDocument,id,true);return result};
$('#extractPaperInfo').onclick=async()=>{
 const id=selected;if(!id)return;if(!readingDocument||pdfOwner!==id)await $('#openReader').onclick();
 if(selected!==id||!readingDocument||pdfOwner!==id){toast('请先选择这篇论文的 PDF');return}
 await extractPaperMetadata(readingDocument,id,false);
};
