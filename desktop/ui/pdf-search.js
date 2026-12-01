'use strict';
// Search stays in the browser and records one navigable excerpt per matching page.
let pdfSearchGeneration=0,pdfSearchLoad=0;
function clearPdfSearch(){
 pdfSearchGeneration++;
 $('#pdfSearchInput').value='';
 $('#pdfSearchResults').innerHTML='';
 $('#pdfSearchStatus').textContent='在这篇 PDF 的文字层中搜索。';
}
const displayPdfBeforeSearch=displayPdf;
displayPdf=async function(file,id,stored){const load=++pdfSearchLoad;clearPdfSearch();const result=await displayPdfBeforeSearch(file,id,stored);if(load===pdfSearchLoad)clearPdfSearch();return result};
const closeReaderBeforeSearch=closeReader;
closeReader=function(){pdfSearchLoad++;clearPdfSearch();$('#pdfSearch').open=false;closeReaderBeforeSearch()};
$('#closeReader').onclick=()=>closeReader();
$('#pdfSearchClear').onclick=clearPdfSearch;
$('#pdfSearchInput').addEventListener('input',()=>{pdfSearchGeneration++;$('#pdfSearchResults').innerHTML='';$('#pdfSearchStatus').textContent='输入关键词后按 Enter 或点击搜索。'});
$('#pdfSearchInput').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();runPdfSearch()}});
$('#pdfSearchRun').onclick=runPdfSearch;

async function runPdfSearch(){
 const term=$('#pdfSearchInput').value.trim(),doc=readingDocument;
 if(!doc){toast('请先打开本地 PDF');return}
 if(!term){toast('请输入要搜索的关键词');return}
 const token=++pdfSearchGeneration,query=term.toLocaleLowerCase(),matches=[];
 let total=0,emptyPages=0,failedPages=0;
 $('#pdfSearchResults').innerHTML='';
 $('#pdfSearchStatus').textContent='正在搜索 0 / '+doc.numPages+' 页…';
 for(let number=1;number<=doc.numPages;number++){
  try{
   const page=await doc.getPage(number),content=await page.getTextContent();
   if(token!==pdfSearchGeneration||doc!==readingDocument)return;
   const text=content.items.map(item=>(typeof item.str==='string'?item.str:'')+(item.hasEOL?'\n':'')).join('').replace(/\s+/g,' ').trim();
   if(!text){emptyPages++;continue}
   const haystack=text.toLocaleLowerCase();let pos=0,count=0,first=-1;
   while((pos=haystack.indexOf(query,pos))!==-1){if(first<0)first=pos;count++;pos+=query.length}
   if(count){total+=count;matches.push({page:number,count,text,first});}
  }catch(error){if(token!==pdfSearchGeneration||doc!==readingDocument)return;failedPages++}
  if(number%5===0||number===doc.numPages)$('#pdfSearchStatus').textContent='正在搜索 '+number+' / '+doc.numPages+' 页…';
 }
 if(token!==pdfSearchGeneration||doc!==readingDocument)return;
 const details=[];
 if(emptyPages===doc.numPages)details.push('没有检测到文字层，扫描件暂不支持 OCR');
 else if(emptyPages)details.push(emptyPages+' 页没有可提取文字');
 if(failedPages)details.push(failedPages+' 页读取失败');
 if(matches.length>200)details.push('仅显示前 200 个页面');
 $('#pdfSearchStatus').textContent=total?'找到 '+total+' 处，分布在 '+matches.length+' 页'+(details.length?'；'+details.join('；'):'')+'。点击结果跳转页面。':'没有找到匹配内容'+(details.length?'；'+details.join('；'):'')+'。';
 $('#pdfSearchResults').innerHTML=matches.slice(0,200).map(match=>{
  const start=Math.max(0,match.first-42),end=Math.min(match.text.length,match.first+term.length+55);
  const before=(start?'…':'')+match.text.slice(start,match.first),hit=match.text.slice(match.first,match.first+term.length),after=match.text.slice(match.first+term.length,end)+(end<match.text.length?'…':'');
  return '<button type="button" class="pdf-search-result" data-pdf-search-page="'+match.page+'"><b>第 '+match.page+' 页</b><small>'+match.count+' 处</small><br>'+esc(before)+'<mark>'+esc(hit)+'</mark>'+esc(after)+'</button>';
 }).join('');
}
$('#pdfSearchResults').onclick=event=>{const button=event.target.closest('[data-pdf-search-page]');if(button&&readingDocument)renderPdfPage(Number(button.dataset.pdfSearchPage))};
