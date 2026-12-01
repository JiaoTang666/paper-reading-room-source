'use strict';
// A synchronous, transactional adapter preserves the existing UI's save contract.
const desktopConfigRequest=new XMLHttpRequest();
desktopConfigRequest.open('GET','/api/config',false);desktopConfigRequest.send();
if(desktopConfigRequest.status!==200)throw new Error('无法连接桌面资料库');
const desktopToken=JSON.parse(desktopConfigRequest.responseText).token;
function desktopRead(path){const r=new XMLHttpRequest();r.open('GET',path,false);r.setRequestHeader('X-Paper-Token',desktopToken);r.send();if(r.status!==200)throw Error('无法读取本地资料库');return r.responseText}
function desktopWrite(path,value){const r=new XMLHttpRequest();r.open('POST',path,false);r.setRequestHeader('Content-Type','application/json');r.setRequestHeader('X-Paper-Token',desktopToken);r.send(value);if(r.status!==200)throw Error('本地资料库保存失败')}
const libraryStorage={
 getItem(key){if(key==='paper-reading-room-v1')return desktopRead('/api/library/state');const prefs=JSON.parse(desktopRead('/api/library/preferences'));return Object.hasOwn(prefs,key)?prefs[key]:null},
 setItem(key,value){if(key==='paper-reading-room-v1')return desktopWrite('/api/library/state',value);const prefs=JSON.parse(desktopRead('/api/library/preferences'));prefs[key]=String(value);desktopWrite('/api/library/preferences',JSON.stringify(prefs))},
 commitAttachment(data){const r=new XMLHttpRequest();r.open('POST','/api/library/attach',false);r.setRequestHeader('Content-Type','application/json');r.setRequestHeader('X-Paper-Token',desktopToken);r.send(JSON.stringify(data));if(r.status!==200){let message='PDF 未能保存';try{message=JSON.parse(r.responseText).error||message}catch{}throw Error(message)}}
};
window.PAPER_DESKTOP=true;
