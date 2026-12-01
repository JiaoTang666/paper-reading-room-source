'use strict';
// Portable, add-only full backups. PDF data is handled locally in this browser.
const FULL_BACKUP_FORMAT='paper-reading-room-complete',FULL_BACKUP_VERSION=1;
const FULL_BACKUP_MAX=200*1024*1024,FULL_BACKUP_ARCHIVE_MAX=220*1024*1024,FULL_BACKUP_MANIFEST_MAX=10*1024*1024,FULL_BACKUP_MAX_PAPERS=5000;
let fullBackupBusy=false;
function fullBackupProgress(text){const el=$('#fullBackupStatus');el.textContent=text;el.classList.toggle('hidden',!text)}
function setFullBackupBusy(value){fullBackupBusy=value;for(const id of ['fullExport','fullImport','mobileFullExport','mobileFullImport'])$('#'+id).disabled=value;if(!value)fullBackupProgress('')}
async function backupDigest(bytes){
 if(!globalThis.crypto?.subtle)throw Error('完整备份需要在 HTTPS 网站或本机地址使用。');
 const hash=await globalThis.crypto.subtle.digest('SHA-256',bytes);return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
async function buildFullBackup(snapshot){
 if(!Array.isArray(snapshot)||snapshot.length>FULL_BACKUP_MAX_PAPERS)throw Error('论文记录数量超出完整备份上限。');
 const ids=new Set(),files=[],missing=[],archive=Object.create(null);let total=0;
 for(let i=0;i<snapshot.length;i++){
  const p=snapshot[i];if(!p||typeof p!=='object'||typeof p.id!=='string'||!p.id||ids.has(p.id))throw Error('论文记录 ID 无效或重复，请先导出笔记 JSON 并检查。');ids.add(p.id);
  fullBackupProgress('正在检查本地 PDF：'+(i+1)+' / '+snapshot.length+'…');
  const file=await pdfGet(p.id);
  if(!file){if(p.pdfStored||p.pdfName||(p.id===pdfOwner&&readingDocument))missing.push(p.title||p.pdfName||'未命名论文');continue}
  if(!(file instanceof Blob)||!await validPdf(file))throw Error('“'+(p.title||'未命名论文')+'”的 PDF 副本无效，请重新关联后重试。');
  total+=file.size;if(total>FULL_BACKUP_MAX)throw Error('已保存的 PDF 超过 200 MB，请先导出笔记 JSON 并保留 PDF 原件。');
  const bytes=new Uint8Array(await file.arrayBuffer()),path='pdf/'+String(files.length+1).padStart(6,'0')+'.pdf';
  files.push({paperId:p.id,path,name:String(file.name||p.pdfName||'论文.pdf').slice(0,255),size:bytes.byteLength,sha256:await backupDigest(bytes)});archive[path]=bytes;
 }
 const manifest={format:FULL_BACKUP_FORMAT,version:FULL_BACKUP_VERSION,createdAt:new Date().toISOString(),papers:snapshot,files};
 const meta=fflate.strToU8(JSON.stringify(manifest));if(meta.length>FULL_BACKUP_MANIFEST_MAX||total+meta.length>FULL_BACKUP_MAX)throw Error('笔记或文件总量超过 200 MB，请先导出笔记 JSON 并保留 PDF 原件。');
 archive['manifest.json']=meta;
 return {archive,files,missing};
}
function readFullArchive(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length>FULL_BACKUP_ARCHIVE_MAX)throw Error('备份文件超过 220 MB，当前浏览器版无法恢复。');
 const names=new Set();let claimed=0;
 const entries=fflate.unzipSync(bytes,{filter:info=>{
  if(names.has(info.name)||!(info.name==='manifest.json'||/^pdf\/[0-9]{6}\.pdf$/.test(info.name)))throw Error('备份中含重复或不支持的文件。');
  names.add(info.name);if(names.size>FULL_BACKUP_MAX_PAPERS+1||!Number.isSafeInteger(info.size)||info.size<0||!Number.isSafeInteger(info.originalSize)||info.compression!==0||info.size!==info.originalSize)throw Error('请使用纸间导出的原始完整备份 ZIP。');
  claimed+=info.originalSize;if(claimed>FULL_BACKUP_MAX)throw Error('备份解包大小超过 200 MB。');return true;
 }});
 if(!entries['manifest.json']||entries['manifest.json'].length>FULL_BACKUP_MANIFEST_MAX)throw Error('备份缺少有效的清单。');
 let manifest;try{manifest=JSON.parse(fflate.strFromU8(entries['manifest.json']))}catch{throw Error('备份清单无法读取。')}
 if(manifest?.format!==FULL_BACKUP_FORMAT||manifest.version!==FULL_BACKUP_VERSION||!Array.isArray(manifest.papers)||!Array.isArray(manifest.files)||manifest.papers.length>FULL_BACKUP_MAX_PAPERS)throw Error('请选择纸间导出的完整备份 ZIP。');
 const ids=new Set(),paths=new Set(),fileIds=new Set();
 for(const p of manifest.papers){if(!p||typeof p!=='object'||typeof p.id!=='string'||!p.id||ids.has(p.id))throw Error('备份包含无效或重复的论文 ID。');ids.add(p.id)}
 for(const item of manifest.files){
  if(!item||typeof item!=='object'||!ids.has(item.paperId)||fileIds.has(item.paperId)||typeof item.path!=='string'||!/^pdf\/[0-9]{6}\.pdf$/.test(item.path)||paths.has(item.path)||typeof item.name!=='string'||item.name.length>255||!Number.isSafeInteger(item.size)||item.size<1||typeof item.sha256!=='string'||!/^([0-9a-f]{64})$/.test(item.sha256)||!entries[item.path]||entries[item.path].length!==item.size)throw Error('备份中的 PDF 清单无效或不完整。');
  paths.add(item.path);fileIds.add(item.paperId);
 }
 if(names.size!==paths.size+1)throw Error('备份中有未登记的文件。');
 return {manifest,entries};
}
async function validateFullFiles(data){
 for(let i=0;i<data.manifest.files.length;i++){
  const item=data.manifest.files[i],bytes=data.entries[item.path];fullBackupProgress('正在校验 PDF：'+(i+1)+' / '+data.manifest.files.length+'…');
  if(await backupDigest(bytes)!==item.sha256||!await validPdf(new Blob([bytes],{type:'application/pdf'})))throw Error('备份中的 PDF 校验失败，请检查备份是否损坏。');
 }
}
async function writeBackupFiles(files,remove=false){
 if(!files.length)return;
 const db=await pdfDb();return new Promise((resolve,reject)=>{
  let tx;try{tx=db.transaction(PDF_STORE,'readwrite');const store=tx.objectStore(PDF_STORE);for(const item of files)remove?store.delete(item.id):store.add(item.file,item.id);
   tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error||Error('浏览器文件存储失败'));tx.onerror=()=>{};
  }catch(e){if(tx)try{tx.abort()}catch{}reject(e)}
 });
}
function currentBackupStorage(){
 let raw,stored;try{raw=libraryStorage.getItem(KEY);stored=raw===null?[]:JSON.parse(raw)}catch{throw Error('无法读取当前笔记存储，请先导出已有笔记。')}
 if(!Array.isArray(stored)||JSON.stringify(stored)!==JSON.stringify(papers))throw Error('当前页面与浏览器中保存的笔记不一致；请先导出备份并刷新页面，再尝试恢复。');
 return raw;
}
async function restoreFullBackup(data){
 currentBackupStorage();if(timer)save();const baseline=currentBackupStorage();
 const idMap=new Map(),reserved=new Set(papers.map(p=>p.id));
 for(const p of data.manifest.papers){let id,attempt=0;do{if(++attempt>20)throw Error('无法生成新的论文 ID。');id=makeId()}while(reserved.has(id));reserved.add(id);idMap.set(p.id,id)}
 const byPaper=new Map(data.manifest.files.map(f=>[f.paperId,f]));
 const imported=data.manifest.papers.map(p=>{
  const copy={...p,id:idMap.get(p.id)},file=byPaper.get(p.id);
  if(Array.isArray(p.relations))copy.relations=p.relations.map(r=>r&&typeof r==='object'&&idMap.has(r.target)?{...r,target:idMap.get(r.target)}:r);
  if(Array.isArray(p.cards))copy.cards=p.cards.map(c=>c&&typeof c==='object'&&Array.isArray(c.researchEvidence)?{...c,researchEvidence:c.researchEvidence.map(e=>e&&typeof e==='object'&&Array.isArray(e.researchPlans)?{...e,researchPlans:e.researchPlans.map(plan=>plan&&typeof plan==='object'&&Array.isArray(plan.sources)?{...plan,sources:plan.sources.map(source=>source&&typeof source==='object'?{...source,paperId:idMap.get(source.paperId)||null}:source)}:plan)}:e)}:c);
  copy.pdfStored=!!file;if(file)copy.pdfName=file.name;return copy;
 });
 const staged=data.manifest.files.map(item=>({id:idMap.get(item.paperId),file:new File([data.entries[item.path]],item.name,{type:'application/pdf'})}));
 fullBackupProgress('正在保存 '+staged.length+' 个 PDF…');await writeBackupFiles(staged);
 try{
  if(libraryStorage.getItem(KEY)!==baseline)throw Error('恢复期间笔记发生变化，请先导出备份并刷新页面，再重试。');
  if(timer)save();currentBackupStorage();
 }catch(e){try{await writeBackupFiles(staged,true)}catch{throw Error('恢复已中止，但临时 PDF 清理失败；原有论文未被覆盖。')}throw e}
 const previous=papers;papers=imported.concat(papers);
 if(!persist()){
  papers=previous;try{await writeBackupFiles(staged,true)}catch{throw Error('笔记未能保存，临时文件清理失败；原有论文未被覆盖。')}
  throw Error('笔记未能保存，已撤销新导入的 PDF；原有论文未被覆盖。');
 }
 render();return {papers:imported.length,pdfs:staged.length};
}
async function exportCompleteBackup(){
 if(fullBackupBusy)return;setFullBackupBusy(true);
 try{
  if(timer)save();const snapshot=JSON.parse(JSON.stringify(papers));const data=await buildFullBackup(snapshot);
  if(data.missing.length&&!confirm('有 '+data.missing.length+' 篇论文的 PDF 副本未找到：\n'+data.missing.slice(0,5).join('、')+(data.missing.length>5?' 等':'')+'\n\n这些论文的笔记仍会备份，PDF 需要之后重新关联。继续导出吗？'))return;
  fullBackupProgress('正在生成完整备份 ZIP…');await new Promise(resolve=>setTimeout(resolve,0));const zipped=fflate.zipSync(data.archive,{level:0});
  const url=URL.createObjectURL(new Blob([zipped],{type:'application/zip'})),link=document.createElement('a');link.href=url;link.download='纸间-完整备份.zip';link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
  toast('已发起导出：'+snapshot.length+' 篇笔记，'+data.files.length+' 个 PDF');
 }catch(e){alert('完整备份未完成：'+(e.message||'请检查浏览器存储。'))}finally{setFullBackupBusy(false)}
}
async function importCompleteBackup(event){
 if(fullBackupBusy)return;const file=event.target.files?.[0];if(!file)return;setFullBackupBusy(true);
 try{
  if(file.size>FULL_BACKUP_ARCHIVE_MAX)throw Error('备份文件超过 220 MB，当前浏览器版无法恢复。');
  fullBackupProgress('正在读取完整备份…');const data=readFullArchive(new Uint8Array(await file.arrayBuffer()));await validateFullFiles(data);
  if(!confirm('完整备份包含 '+data.manifest.papers.length+' 篇论文和 '+data.manifest.files.length+' 个 PDF。\n\n将作为新副本导入，不覆盖现有论文；内部论文关系会随副本调整。继续吗？'))return;
  const result=await restoreFullBackup(data);toast('已导入 '+result.papers+' 篇论文、'+result.pdfs+' 个 PDF');
 }catch(e){alert('完整备份恢复失败：'+(e.message||'请检查备份文件。'))}finally{event.target.value='';setFullBackupBusy(false)}
}
$('#fullExport').onclick=$('#mobileFullExport').onclick=exportCompleteBackup;
$('#fullImport').onclick=$('#mobileFullImport').onclick=()=>{if(!fullBackupBusy)$('#fullImportFile').click()};
$('#fullImportFile').onchange=importCompleteBackup;
