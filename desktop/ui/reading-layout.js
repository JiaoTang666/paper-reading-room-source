'use strict';
// Layout is a browser preference; paper records and PDFs are unchanged.
const readingLayoutKey='paper-reading-layout-v1';
let readingLayout='all',layoutRevision=0;
try{const saved=libraryStorage.getItem(readingLayoutKey);if(['all','notes','paper'].includes(saved))readingLayout=saved}catch{}
// Keep quick captures near the top while allowing longer structured notes to expand on demand.
const notesPane=document.querySelector('[data-pane="notes"]'),cardsHeading=notesPane?.querySelector('.cards-head');
let structuredNotes=null;
if(notesPane&&cardsHeading){
 structuredNotes=document.createElement('details');structuredNotes.className='structured-notes';structuredNotes.open=true;
 const summary=document.createElement('summary');summary.textContent='结构化阅读笔记';structuredNotes.append(summary);cardsHeading.before(structuredNotes);
 for(const name of ['summary','problem','method','highlight','results']){const field=notesPane.querySelector('[name="'+name+'"]')?.closest('.field');if(field)structuredNotes.append(field)}
}
const openReaderBeforeStructuredNotes=$('#openReader').onclick;
$('#openReader').onclick=async function(){const alreadyReading=$('#workspace').classList.contains('reading-mode');if(structuredNotes&&!alreadyReading)structuredNotes.open=false;return await openReaderBeforeStructuredNotes()};
const closeReaderBeforeStructuredNotes=closeReader;
closeReader=function(){closeReaderBeforeStructuredNotes();if(structuredNotes)structuredNotes.open=true};
function applyReadingLayout(layout,savePreference=true){
 if(!['all','notes','paper'].includes(layout))return;
 const workspace=$('#workspace'),frame=$('#pdfFrame'),oldHeight=Math.max(1,frame.scrollHeight-frame.clientHeight),position=frame.scrollTop/oldHeight;
 readingLayout=layout;workspace.dataset.readingLayout=layout;
 document.querySelectorAll('button[data-reading-layout]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.readingLayout===layout)));
 if(savePreference)try{libraryStorage.setItem(readingLayoutKey,layout)}catch{}
 const revision=++layoutRevision,doc=readingDocument,page=readingPage;
 if(doc&&workspace.classList.contains('reading-mode'))requestAnimationFrame(async()=>{
  if(revision!==layoutRevision||doc!==readingDocument)return;
  await renderPdfPage(page);
  if(revision===layoutRevision&&doc===readingDocument)frame.scrollTop=position*Math.max(0,frame.scrollHeight-frame.clientHeight);
 });
}
document.querySelectorAll('button[data-reading-layout]').forEach(button=>button.addEventListener('click',()=>applyReadingLayout(button.dataset.readingLayout)));
const setAiSourceBeforeReadingLayout=setAiSource;
setAiSource=function(text,page,anchor=null){if(text&&readingLayout!=='all')applyReadingLayout('all');return setAiSourceBeforeReadingLayout(text,page,anchor)};
applyReadingLayout(readingLayout,false);
