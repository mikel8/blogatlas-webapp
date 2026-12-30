'use strict';
const OfflineContentStore=(()=>{
  const DB='blogatlas-offline-content-v1',STORE='chapters';
  function open(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
  async function tx(mode,fn){const db=await open();return new Promise((resolve,reject)=>{const t=db.transaction(STORE,mode),s=t.objectStore(STORE),v=fn(s);t.oncomplete=()=>{db.close();resolve(v)};t.onerror=()=>{db.close();reject(t.error)}})}
  return {get:key=>tx('readonly',s=>new Promise((res,rej)=>{const r=s.get(key);r.onsuccess=()=>res(r.result||'');r.onerror=()=>rej(r.error)})),put:(key,value)=>tx('readwrite',s=>s.put(String(value||''),key)),delete:key=>tx('readwrite',s=>s.delete(key)),clearPrefix:async prefix=>{const db=await open();return new Promise((resolve,reject)=>{const t=db.transaction(STORE,'readwrite'),s=t.objectStore(STORE),r=s.openCursor();r.onsuccess=()=>{const c=r.result;if(!c)return; if(String(c.key).startsWith(prefix))c.delete();c.continue()};t.oncomplete=()=>{db.close();resolve()};t.onerror=()=>{db.close();reject(t.error)}})}};
})();

