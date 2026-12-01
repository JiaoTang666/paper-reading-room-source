'use strict';
// Keep the browser's selected text unchanged unless the reader explicitly edits it.
function normalizePdfSelection(text){
 return String(text||'').replace(/\r\n?/g,'\n').replace(/\u00ad/g,'').split(/\n\s*\n/).map(p=>p.split('\n').map(line=>line.trim()).filter(Boolean).join(' ')).filter(Boolean).join('\n\n').trim();
}
function samePdfSelectionText(a,b){return typeof a==='string'&&typeof b==='string'&&!!a.trim()&&a.replace(/\s+/gu,' ').trim()===b.replace(/\s+/gu,' ').trim()}
function anchorForReviewedSelection(draft,text){
 const anchor=draft?.sourceAnchor;
 return anchor&&anchor.quote===draft.text&&samePdfSelectionText(draft.text,text)?{...anchor,quote:text}:null;
}
function selectionMayCrossColumns(rectangles,pageWidth){
 if(!Number.isFinite(pageWidth)||pageWidth<=0)return false;
 const rects=Array.from(rectangles||[]).filter(r=>r&&r.width>1&&r.height>1&&Number.isFinite(r.left)&&Number.isFinite(r.top)).sort((a,b)=>a.top-b.top||a.left-b.left),lines=[];
 for(const rect of rects){
  let line=lines.find(l=>Math.abs(l.top-rect.top)<=Math.max(3,Math.min(l.height,rect.height)*.45));
  if(!line){line={top:rect.top,height:rect.height,rects:[]};lines.push(line)}line.rects.push(rect);
 }
 const gaps=[];
 for(const line of lines){
  const ordered=line.rects.sort((a,b)=>a.left-b.left);let right=-Infinity;
  for(const r of ordered){if(Number.isFinite(right)&&r.left-right>Math.max(36,pageWidth*.07))gaps.push((r.left+right)/2);right=Math.max(right,r.right)}
 }
 // A single large gap on the same line can already indicate two columns.
 // Prefer asking for review to silently including text from the other column.
 return gaps.length>0;
}
function pdfSelectionAnchor(range,layer,pageRect,text){
 if(!readingDocument||!readingFingerprint||!Number.isInteger(readingPage)||!pageRect.width||!pageRect.height)return null;
 const walker=document.createTreeWalker(layer,NodeFilter.SHOW_TEXT),rects=[];let node;
 try{
  while((node=walker.nextNode())){
   if(!node.nodeValue||!range.intersectsNode(node))continue;
   const part=document.createRange();part.selectNodeContents(node);
   if(node===range.startContainer)part.setStart(node,range.startOffset);
   if(node===range.endContainer)part.setEnd(node,range.endOffset);
   if(part.collapsed)continue;
   for(const r of part.getClientRects()){
    const left=Math.max(pageRect.left,r.left),top=Math.max(pageRect.top,r.top),right=Math.min(pageRect.right,r.right),bottom=Math.min(pageRect.bottom,r.bottom);
    if(right-left<1||bottom-top<1)continue;
    const rect=[(left-pageRect.left)/pageRect.width,(top-pageRect.top)/pageRect.height,(right-left)/pageRect.width,(bottom-top)/pageRect.height].map(n=>Math.round(n*1000000)/1000000);
    if(rect.some(n=>!Number.isFinite(n))||rect[2]<=0||rect[3]<=0)continue;
    if(!rects.some(existing=>existing.every((value,index)=>Math.abs(value-rect[index])<0.00001)))rects.push(rect);
    if(rects.length>256)return null;
   }
  }
 }catch{return null}
 return rects.length?{version:1,pdfSha256:readingFingerprint,page:readingPage,quote:text,rects}:null;
}
function getPdfSelection(){
 const selection=window.getSelection(),layer=document.querySelector('#pdfTextLayer'),page=document.querySelector('#pdfPageCanvas');
 if(!selection||selection.isCollapsed||!selection.rangeCount||!layer||!page||!layer.contains(selection.anchorNode)||!layer.contains(selection.focusNode))return null;
 const text=selection.toString().trim();if(!text)return null;
 const range=selection.getRangeAt(0),rect=range.getBoundingClientRect(),pageRect=page.getBoundingClientRect();
 return {text,rect,pageRect,mayCrossColumns:selectionMayCrossColumns(range.getClientRects(),pageRect.width),sourceAnchor:pdfSelectionAnchor(range,layer,pageRect,text)};
}
