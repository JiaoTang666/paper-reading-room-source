'use strict';
// Bookmarks live in the existing paper record and travel with JSON backups.
let bookmarkLoad=0,bookmarkLoading=false;
function validPageBookmarks(p){
 return (Array.isArray(p?.bookmarks)?p.bookmarks:[]).filter(x=>x&&typeof x.id==='string'&&Number.isInteger(x.page)&&x.page>0);
}
function renderPdfBookmarks(){
 const p=getPaper(),items=validPageBookmarks(p).slice().sort((a,b)=>a.page-b.page),ready=!!(p&&readingDocument&&pdfOwner===p.id&&!bookmarkLoading);
 const current=ready&&items.some(x=>x.page===readingPage);
 $('#bookmarkPage').disabled=!ready;
 $('#bookmarkPage').textContent=current?'★ 查看本页书签':'☆ 收藏本页';
 $('#bookmarkCount').textContent=String(items.length);
 $('#bookmarkList').innerHTML=items.length?items.map(x=>'<div class="pdf-bookmark-row"><button type="button" class="bookmark-jump" data-bookmark-jump="'+esc(x.id)+'">第 '+x.page+' 页</button><input data-bookmark-id="'+esc(x.id)+'" maxlength="160" aria-label="第 '+x.page+' 页书签备注" placeholder="写下为什么重要" value="'+esc(x.label||'')+'"><button type="button" class="bookmark-delete" data-bookmark-delete="'+esc(x.id)+'" aria-label="删除第 '+x.page+' 页书签">删除</button></div>').join(''):'<div class="pdf-bookmark-empty">还没有页面书签。</div>';
}
function savePageBookmarks(p,items){
 const before=p.bookmarks,updated=p.updated;p.bookmarks=items;p.updated=Date.now();
 if(!persist()){p.bookmarks=before;p.updated=updated;toast('书签保存失败，请检查浏览器存储');return false}
 render();return true;
}
const renderPageBeforeBookmarks=renderPdfPage;
renderPdfPage=async function(page){const doc=readingDocument;const result=await renderPageBeforeBookmarks(page);if(doc===readingDocument)renderPdfBookmarks();return result};
const displayPdfBeforeBookmarks=displayPdf;
displayPdf=async function(file,id,stored){const load=++bookmarkLoad;bookmarkLoading=true;renderPdfBookmarks();try{return await displayPdfBeforeBookmarks(file,id,stored)}finally{if(load===bookmarkLoad){bookmarkLoading=false;renderPdfBookmarks()}}};
const openReaderBeforeBookmarks=$('#openReader').onclick;
$('#openReader').onclick=async()=>{const id=selected;const result=await openReaderBeforeBookmarks();if(selected===id&&pdfOwner===id)renderPdfBookmarks();return result};
const closeReaderBeforeBookmarks=closeReader;
closeReader=function(){bookmarkLoad++;bookmarkLoading=false;closeReaderBeforeBookmarks();$('#pdfBookmarks').open=false;renderPdfBookmarks()};
$('#closeReader').onclick=()=>closeReader();
$('#bookmarkPage').onclick=()=>{
 const p=getPaper();if(!p||!readingDocument||bookmarkLoading||pdfOwner!==p.id)return;
 let bookmark=validPageBookmarks(p).find(x=>x.page===readingPage);
 if(!bookmark){bookmark={id:makeId(),page:readingPage,label:''};const items=Array.isArray(p.bookmarks)?p.bookmarks.slice():[];items.push(bookmark);if(!savePageBookmarks(p,items))return;renderPdfBookmarks();toast('已收藏当前页')}
 $('#pdfBookmarks').open=true;
 document.querySelectorAll('#bookmarkList [data-bookmark-id]').forEach(input=>{if(input.dataset.bookmarkId===bookmark.id)input.focus()});
};
$('#bookmarkList').addEventListener('input',event=>{
 const input=event.target.closest('[data-bookmark-id]'),p=getPaper();if(!input||!p||!Array.isArray(p.bookmarks))return;
 const index=p.bookmarks.findIndex(x=>x&&x.id===input.dataset.bookmarkId);if(index<0)return;
 const items=p.bookmarks.slice(),previous=items[index];items[index]={...previous,label:input.value};
 if(!savePageBookmarks(p,items))input.value=previous.label||'';
});
$('#bookmarkList').onclick=event=>{
 const p=getPaper();if(!p)return;const jump=event.target.closest('[data-bookmark-jump]'),remove=event.target.closest('[data-bookmark-delete]');
 if(jump){const bookmark=validPageBookmarks(p).find(x=>x.id===jump.dataset.bookmarkJump);if(!bookmark)return;if(!readingDocument||bookmarkLoading||pdfOwner!==p.id){toast('请先打开这篇论文的 PDF');return}if(bookmark.page>readingDocument.numPages){toast('当前 PDF 没有第 '+bookmark.page+' 页，请检查是否关联了原文件');return}renderPdfPage(bookmark.page);return}
 if(remove){const bookmark=validPageBookmarks(p).find(x=>x.id===remove.dataset.bookmarkDelete);if(!bookmark||!confirm('删除第 '+bookmark.page+' 页的书签及备注？'))return;if(savePageBookmarks(p,p.bookmarks.filter(x=>!x||x.id!==bookmark.id)))renderPdfBookmarks()}
};
