// Run with Node 22+ and the two unpacked source directories. No external traffic.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const changes=[],calls=[];
let fail=false,onRequest;
async function rpc(name,body){
 if(name==='wave_link_likes')return body.disconnect?true:'abc';
 if(name==='wave_claim_likes'){assert.equal(body.code,'abc');return 'device'}
 assert.equal(name,'wave_sync_likes');
 assert.equal(body.account,'tester');
 assert(body.items.length<=100);calls.push(body);
 if(fail)throw Error('offline');
 for(const item of body.items){
  assert(!('url' in item));assert(!item.id.startsWith('lf:'));
  assert(!item.cover?.includes('?'));
  changes.push({...item});
 }
 if(onRequest){const f=onRequest;onRequest=null;f()}
 return {items:changes.slice(body.since_rev),rev:changes.length};
}
function client(dir,mobile,initial,store=new Map()){
 const code=fs.readFileSync(dir+'/ui/social.js','utf8');
 const block=code.slice(code.indexOf('// Runs in the account module'),code.indexOf(' let state={user:null'));
 const buttons=[{},{},{}],entry={value:' ABC '},status={};
 const section={style:{},querySelectorAll:()=>buttons,querySelector:()=>entry};
 const document={documentElement:{hasAttribute:()=>mobile},querySelector:()=>status,createElement:()=>section,addEventListener(){}};
 const S={likes:initial,settings:{}};
 const ctx={window:{addEventListener(){}},state:{user:{id:'tester'}},S,document,
 localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
 call:({op,...d})=>rpc(op,d),fetch:async(url,opt)=>({ok:true,json:()=>rpc(url.split('/').pop(),JSON.parse(opt.body))}),
 AbortController,clearTimeout(){},setTimeout(fn,delay){if(delay===32)fn()},setInterval(){},
 async api(method,{track,liked}){assert.equal(method,'like');edit(track,liked)},async reloadLib(){}};
 function edit(track,liked){S.likes=S.likes.filter(t=>t.id!==track.id);if(liked)S.likes.unshift(track)}
 vm.runInNewContext(block+";showLikeLink({prepend(){}},state.user);this.sync=()=>syncLibrary(true);",ctx);
 return {ctx,S,store,buttons,status,entry,edit(track,liked){edit(track,liked);ctx.window.waveLikeChanged(track,liked)}};
}
const [, ,desktop,ios]=process.argv;
const t=id=>({id,title:'Example',artist:'Test',url:'private',cover:'https://example.test/cover?private=1'});
const pc=client(desktop,false,[...Array.from({length:501},(_,i)=>t('sc:'+i)),t('lf:local')]);
const phone=client(ios,true,[t('sc:1'),t('ym:44')]);
await pc.buttons[0].onclick();assert.equal(pc.entry.textContent,'abc');assert.equal(calls.length,6);
await phone.buttons[0].onclick();await pc.ctx.sync();
assert.equal(phone.S.likes.length,502);assert.equal(pc.S.likes.length,503);
assert.equal(pc.S.likes.find(x=>x.id==='ym:44').source,'yandex');
phone.edit(t('sc:1'),false);fail=true;await phone.ctx.sync();fail=false;
const restored=client(ios,true,phone.S.likes,phone.store);
await restored.ctx.sync();await pc.ctx.sync();
assert(!pc.S.likes.some(x=>x.id==='sc:1'));
pc.edit(t('sc:2'),false);await pc.ctx.sync();await restored.ctx.sync();
assert(!restored.S.likes.some(x=>x.id==='sc:2'));
const empty=client(ios,true,[],new Map(restored.store));
await empty.ctx.sync();assert.equal(calls.at(-1).items.length,0);
restored.edit(t('sc:3'),false);onRequest=()=>restored.edit(t('sc:3'),true);
await restored.ctx.sync();await restored.ctx.sync();assert.equal(changes.at(-1).id,'sc:3');assert(!changes.at(-1).removed);
const prev=restored.store.get('wave.likes.v1.tester');
onRequest=()=>{restored.ctx.state.user={id:'other'}};
await restored.ctx.sync();assert.equal(restored.store.get('wave.likes.v1.tester'),prev);
restored.ctx.state.user={id:'tester'};
const count=restored.S.likes.length;await restored.buttons[2].onclick();assert.equal(restored.S.likes.length,count);
assert(!restored.store.has('wave.likes.v1.tester'));
console.log('PASS desktop + iOS pairing, 501 tracks, two-way merge/removals, offline recovery, restart, re-like during sync, account switch, empty device, unlink');
