'use strict';
// Public FCM project identifiers only. No server credentials.
const CONFIG={"apiKey":"AIzaSyDizhtro_Gr6geAZY8puOoPzQhvOgz3uY8","authDomain":"eduone-production.firebaseapp.com","projectId":"eduone-production","storageBucket":"eduone-production.firebasestorage.app","messagingSenderId":"267719575521","appId":"1:267719575521:web:0b9c8d849b086c430d74a0"};
const SCOPE=new URL(self.registration.scope);
const DB='eduOnePushV277:'+SCOPE.pathname;
let sdkReady=false,serial=Promise.resolve();
function ordered(fn){const result=serial.then(fn,fn);serial=result.catch(()=>{});return result}
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function database(){return new Promise((resolve,reject)=>{const q=indexedDB.open(DB,1);q.onupgradeneeded=()=>q.result.createObjectStore('state');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)})}
async function transact(mode,fn){const db=await database();try{return await new Promise((resolve,reject)=>{const tx=db.transaction('state',mode),store=tx.objectStore('state');let value;tx.oncomplete=()=>resolve(value);tx.onerror=tx.onabort=()=>reject(tx.error||Error('state'));fn(store,v=>value=v)})}finally{db.close()}}
const read=k=>transact('readonly',(s,set)=>{const r=s.get(k);r.onsuccess=()=>set(r.result)});
const write=(k,v)=>transact('readwrite',(s,set)=>{s.put(v,k);set(true)});
function within(url){try{const u=new URL(url);return u.origin===SCOPE.origin&&u.pathname.startsWith(SCOPE.pathname)}catch{return false}}
async function mark(data){return transact('readwrite',(s,set)=>{const r=s.get('current');r.onsuccess=()=>{const v=r.result;if(!v?.enabled||v.binding!==data.binding){set(false);return}const seen=s.get('seen');seen.onsuccess=()=>{const now=Date.now(),items=Array.isArray(seen.result)?seen.result.filter(x=>x&&now-x.at<7*86400000):[];const key=data.binding+':'+data.id;if(items.some(x=>x.key===key)){set(false);return}items.push({key,at:now});s.put(items.slice(-2000),'seen');set(true)}}})}
function safe(data){
 if(!data||data.kind!=='eduone-v277'||!ID.test(data.id||'')||!ID.test(data.binding||'')||!['uz','kk','ru','en'].includes(data.locale)||typeof data.title!=='string'||typeof data.body!=='string')return null;
 const d={id:data.id,binding:data.binding,title:Array.from(data.title).slice(0,120).join(''),body:Array.from(data.body).slice(0,600).join('')};
 if(typeof data.image==='string'&&data.image.length<1025){try{const u=new URL(data.image);if(u.protocol==='https:'&&!u.username&&!u.password)d.image=u.href}catch{}}
 return d;
}
async function show(payload){const d=safe(payload);if(!d||(typeof Notification!=='undefined'&&Notification.permission!=='granted'))return;
 try{if(!await mark(d))return;
 // Re-check the binding after the asynchronous deduplication transaction.
 const state=await read('current');if(!state?.enabled||state.binding!==d.binding)return;
 const opts={body:d.body,icon:new URL('push-icon.png',SCOPE).href,badge:new URL('push-icon.png',SCOPE).href,tag:'eduone-'+d.id,renotify:false,data:{id:d.id,binding:d.binding},...(d.image?{image:d.image}:{})};
 await self.registration.showNotification(d.title||'EduOne',opts);
 }catch{/* internal V276 inbox remains authoritative */}
}
self.addEventListener('notificationclick',event=>{
 event.notification.close();const d=event.notification.data;
 event.waitUntil((async()=>{if(!d||!ID.test(d.id||'')||!ID.test(d.binding||''))return;
 const state=await read('current').catch(()=>null);if(!state?.enabled||state.binding!==d.binding)return;
 const url=new URL(SCOPE.href);url.searchParams.set('push',d.id);
 const list=await clients.matchAll({type:'window',includeUncontrolled:true});const existing=list.find(c=>within(c.url));
 if(existing){try{const c=await existing.navigate(url.href);if(c)await c.focus();return}catch{}}
 await clients.openWindow(url.href);
 })());
});
self.addEventListener('message',event=>{
 if(!event.source||!within(event.source.url||'')||!event.data||event.data.version!==277)return;
 const m=event.data;
 if(m.type==='state')event.waitUntil(ordered(async()=>{const enabled=!!m.enabled&&ID.test(m.binding||'');if(enabled&&!sdkReady){event.ports[0]?.postMessage({ok:false});return}await write('current',{enabled,binding:enabled?m.binding:null});
 if(!enabled){const all=await self.registration.getNotifications();all.forEach(n=>n.close())}
 event.ports[0]?.postMessage({ok:true,sdkReady})}).catch(()=>event.ports[0]?.postMessage({ok:false})));
 else if(m.type==='read')event.waitUntil(read('current').then(v=>event.ports[0]?.postMessage({ok:true,state:v||null})).catch(()=>event.ports[0]?.postMessage({ok:false})));
 else if(m.type==='foreground')event.waitUntil(ordered(()=>show(m.data)));
});
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
// Install no cache, do not intercept fetch. V255 loader and OAuth untouched.
// Firebase's worker must register AFTER custom notificationclick handler.
if(CONFIG&&CONFIG.projectId){try{
 importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-app-compat.js','https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging-compat.js');
 firebase.initializeApp(CONFIG,'eduone-v277');firebase.messaging(firebase.app('eduone-v277')).onBackgroundMessage(payload=>ordered(()=>show(payload?.data)));sdkReady=true;
}catch{/* absent SDK cannot be advertised as enabled */}}
