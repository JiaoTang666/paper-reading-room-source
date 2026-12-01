'use strict';
// Desktop-only actions use native dialogs and stream archives through the local application.
const desktopStatus=document.createElement('div');desktopStatus.className='desktop-library-status';
desktopStatus.innerHTML='<strong>本机资料库</strong><span>笔记与 PDF 保存在这台电脑</span><button type="button" class="desktop-folder">打开资料库文件夹</button><button type="button" class="desktop-migrate">导入网页或桌面备份</button><small class="desktop-capacity"></small>';
document.querySelector('.sidefooter')?.prepend(desktopStatus);
const desktopCss=document.createElement('style');desktopCss.textContent='.desktop-library-status{display:grid;gap:6px;padding:12px;margin-bottom:14px;border:1px solid #ffffff30;border-radius:11px;color:#e2f2e8;font-size:12px}.desktop-library-status span,.desktop-library-status small{color:#c5ddd0;line-height:1.5}.desktop-library-status button{border:1px solid #ffffff38;border-radius:7px;color:#ecf8f0;background:#ffffff10;padding:7px;text-align:left;cursor:pointer}.desktop-library-status button:hover{background:#ffffff20}';document.head.append(desktopCss);
$('#backupStatus').textContent='保存在本机资料库，请定期备份';
for(const id of ['fullExport','mobileFullExport'])$('#'+id).title='包含 PDF 和笔记；请保存到资料库之外';
const desktopApi=()=>{if(!window.pywebview?.api)throw Error('桌面服务尚未准备完成，请稍后再试。');return window.pywebview.api};
function flushDesktopNotes(){if(timer){save();timer=null}if(saveError)throw Error('笔记存储不可用，请先检查资料库。');if(JSON.stringify(papers)!==JSON.stringify(JSON.parse(libraryStorage.getItem(KEY))))throw Error('笔记尚未保存，请先检查资料库。')}
async function desktopInfo(){try{const info=await desktopApi().info();desktopStatus.querySelector('.desktop-capacity').textContent='可用空间：'+(info.free/1024/1024/1024).toFixed(1)+' GB'}catch{}}
window.addEventListener('pywebviewready',desktopInfo);
desktopStatus.querySelector('.desktop-folder').onclick=async()=>{try{await desktopApi().open_library_folder()}catch(error){alert(error.message)}};
async function desktopExport(zip){
 try{flushDesktopNotes();const api=desktopApi(),result=zip?await api.export_zip():await api.export_json();if(result.cancelled)return;if(result.error)throw Error(result.error);
  libraryStorage.setItem('paper-reading-room-last-export',new Date().toISOString());$('#backupStatus').textContent='已导出备份 · '+new Date().toLocaleString('zh-CN');
  if(zip&&(result.missing?.length||!result.webCompatible)){let message='已导出 '+result.papers+' 篇笔记和 '+result.pdfs+' 个 PDF。';if(result.missing?.length)message+='\n\n有 '+result.missing.length+' 篇论文的 PDF 副本缺失，需重新关联原文件。';if(!result.webCompatible)message+='\n\n此备份超出网页版恢复限制，请使用桌面版恢复。';alert(message)}else toast(zip?'完整资料库已导出':'笔记 JSON 已导出（不含 PDF）');
 }catch(error){alert(error.message||'导出未完成。')}
}
async function desktopImport(){
 try{flushDesktopNotes();document.body.inert=true;const api=desktopApi(),preview=await api.choose_import();if(preview.cancelled)return;if(preview.error)throw Error(preview.error);
  if(!confirm('备份包含 '+preview.papers+' 篇论文和 '+preview.pdfs+' 个 PDF。\n\n将作为新副本导入，不覆盖已有论文。'+(preview.kind==='json'?'\n此 JSON 不含 PDF，需要重新关联。':'')+'\n\n继续吗？'))return;
  const result=await api.import_selected();if(result.error)throw Error(result.error);alert('已导入 '+result.papers+' 篇论文和 '+result.pdfs+' 个 PDF。');location.reload();
 }catch(error){alert(error.message||'导入未完成，原有资料没有被覆盖。')}
 finally{document.body.inert=false}
}
for(const id of ['exportBtn','mobileExport'])$('#'+id).onclick=()=>desktopExport(false);
for(const id of ['fullExport','mobileFullExport'])$('#'+id).onclick=()=>desktopExport(true);
for(const id of ['importBtn','mobileImport','fullImport','mobileFullImport'])$('#'+id).onclick=desktopImport;
desktopStatus.querySelector('.desktop-migrate').onclick=desktopImport;
