"use strict";
// Social UI shares the existing renderer's router and audio deck. No auth tokens enter the renderer.
window.WaveSocial=(()=>{
// Runs in the account module. Keep library sync separate from the public profile.
const phone=!!document.documentElement.hasAttribute('data-mobile');
const cloudBase='https://jbdgqjthkkjccyxhnibt.supabase.co/rest/v1/rpc/';
const publicKey='sb_publishable_xks3p4MJFrnp7ToWbAkhaQ_-Acgn6I2';
let likesRunning=false,likesTimer,likesMsg='',likesOwner='',dirty=0,pairing=false;
const syncKey=id=>'wave.likes.v1.'+id;
const eligible=t=>typeof t?.id==='string' && /^(?:(?:sc|au|ym|sp):[a-zA-Z0-9-]{1,64}|yt:[A-Za-z0-9_-]{11})$/.test(t.id);
const sourceByPrefix={sc:'soundcloud',au:'audius',sp:'spotify',ym:'yandex',yt:'youtube'};
function songData(t){
 const cover=String(t.coverOriginal||t.cover||'').split(/[?#]/)[0];
 return {id:t.id,title:String(t.title||'Трек').slice(0,200),artist:String(t.artist||'').slice(0,200),duration:Math.max(0,Number(t.duration)||0),cover:cover.startsWith('https://')&&cover.length<1200?cover:null};
}
async function likeRPC(name,body){
 if(!phone)return call({op:name,...body});
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),20000);
 try{
  const resp=await fetch(cloudBase+name,{method:'POST',headers:{apikey:publicKey,'Content-Type':'application/json'},body:JSON.stringify(body),credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});
  if(!resp.ok)throw Error('rpc');
  return await resp.json();
 }finally{clearTimeout(timeout)}
}
function readLink(id){try{return JSON.parse(localStorage.getItem(syncKey(id))||'null')}catch{return null}}
function syncText(msg){likesMsg=msg;const out=document.querySelector('#like-link-status');if(out)out.textContent=msg}
function likeChange(){
 dirty++;
 clearTimeout(likesTimer);
 if(state.user?.id)likesTimer=setTimeout(()=>syncLibrary(),1500);
}
function storedStatus(link){
 if(!link)return phone?'Получите код в настройках Wave на ПК.':'Код для iPhone действует 10 минут.';
 return link.lastSync?'Последний обмен · '+new Date(link.lastSync).toLocaleString('ru-RU'):'Подключено';
}
async function syncLibrary(manual=false){
 const id=state.user?.id,link=id&&readLink(id);
 if(!link||likesRunning||pairing||!Array.isArray(S.likes)||!S.settings||(!manual&&document.hidden))return;
 const valid=()=>state.user?.id===id&&readLink(id)?.stamp===link.stamp;
 likesRunning=true;const generation=dirty;
 let changed=false;
 try{
  const known=new Set(link.known||[]),map=new Map(S.likes.filter(eligible).map(t=>[t.id,t]));
  const delta=[...map.values()].filter(t=>!known.has(t.id)).reverse().map(songData);
  // Only deliberate heart removals are published. Empty device libraries never clear the cloud.
  const unlikes=new Set(link.unlikes||[]);
  for(const key of unlikes)if(eligible({id:key})&&!map.has(key))delta.push({id:key,removed:true});
  const changes=new Map();
  let rev=link.rev||0;
  if(manual||delta.length)syncText('Сверяем «Мне нравится»…');
  do{
   if(!valid()||dirty!==generation)return;
   const reply=await likeRPC('wave_sync_likes',{account:id,device:link.device||null,since_rev:rev,items:delta.splice(0,100)});
   if(!valid()||dirty!==generation)return;
   if(!Array.isArray(reply?.items)||!/^\d+$/.test(String(reply.rev))||Number(reply.rev)<Number(rev))throw Error('revision');
   for(const t of reply.items)if(eligible(t))changes.set(t.id,t);
   rev=reply.rev;
  }while(delta.length);
  let done=0;
  for(const t of changes.values()){
   if(!valid()||dirty!==generation)return;
   const has=map.has(t.id);
   if(t.removed?!known.has(t.id)||!has:has||unlikes.has(t.id))continue;
   const track=t.removed?map.get(t.id):{...songData(t),source:sourceByPrefix[t.id.split(':')[0]],artists:[],streamable:true};
   await api('like',{track,liked:!t.removed});
   changed=true;
   if(!valid()||dirty!==generation)return;
   if(t.removed)map.delete(t.id);else map.set(t.id,track);
   if(++done%40===0){syncText('Обработано треков · '+done);await new Promise(r=>setTimeout(r,32))}
  }
  if(changed){
   await reloadLib();changed=false;
   if(S.route==='likes'||S.route==='collection')reroute();
  }
  if(!valid()||dirty!==generation)return;
  link.rev=rev;link.known=[...map.keys()];link.unlikes=[];link.lastSync=Date.now();
  localStorage.setItem(syncKey(id),JSON.stringify(link));syncText('Синхронизировано · '+map.size+' треков');
 }catch{
  if(valid())syncText('Обмен не завершён. Проверьте подключение и повторите синхронизацию.');
 }finally{
  if(changed&&valid())try{await reloadLib()}catch{}
  likesRunning=false;
  if(dirty!==generation)likeChange();
 }
}
window.waveLikeChanged=(track,liked)=>{
 const id=state.user?.id,link=id&&readLink(id);
 if(!link||!eligible(track))return;
 const pending=new Set(link.unlikes||[]);
 if(liked){
  pending.delete(track.id);
  // A re-like must supersede a deletion already in flight.
  link.known=(link.known||[]).filter(key=>key!==track.id);
 }else pending.add(track.id);
 link.unlikes=[...pending];
 try{localStorage.setItem(syncKey(id),JSON.stringify(link));likeChange()}
 catch{dirty++;syncText('Не удалось сохранить изменение для синхронизации. Проверьте свободное место.')}
};
function showLikeLink(host,user){
 const id=user.id,section=document.createElement('section');
 section.className='like-link';
 section.style.cssText='padding:12px 0 20px;margin-bottom:20px;display:grid;min-width:0;gap:12px;border-bottom:1px solid #8885';
 section.innerHTML='<h3 style="margin:0">Синхронизация «Мне нравится»</h3><p>Объединяет избранное на ПК и iPhone. Снятие лайка применится на обоих устройствах. Локальные файлы останутся на устройстве.</p>'+
 (phone?'<input aria-label="Код из Wave на ПК" placeholder="Код из Wave на ПК" maxlength="24" autocomplete="off" autocapitalize="off" spellcheck="false" style="width:100%;box-sizing:border-box;min-height:44px;font-size:16px">':'<output style="user-select:text;letter-spacing:1px"></output>')+
 '<div style="display:flex;flex-wrap:wrap;gap:8px"><button type="button" class="btn">'+(phone?'Подключить':'Получить код для iPhone')+'</button><button type="button" class="btn">Синхронизировать</button><button type="button" class="btn">Отключить</button></div><small role="status" id="like-link-status"></small>';
 host.prepend(section);
 const [pair,sync,off]=section.querySelectorAll('button'),code=section.querySelector('input,output');
 const refresh=()=>{
  const linked=!!readLink(id);sync.hidden=off.hidden=!linked;
  if(phone)code.hidden=pair.hidden=linked;
 };
 refresh();syncText(likesMsg||storedStatus(readLink(id)));
 pair.onclick=async()=>{
  if(likesRunning||pairing||id!==state.user?.id)return;
  if(phone&&!code.value.trim()){syncText('Введите код, полученный на ПК.');return}
  pairing=pair.disabled=true;
  const stamp=readLink(id)?.stamp;
  try{
   const result=phone?await likeRPC('wave_claim_likes',{account:id,code:code.value.trim().toLowerCase()}):await likeRPC('wave_link_likes',{disconnect:false});
   if(state.user?.id!==id||stamp!==readLink(id)?.stamp)return;
   if(!result || (typeof result==='string'?!result.trim():!phone||typeof result!=='object'))throw Error('pair');
   if(phone)code.value='';else code.textContent=result;
   localStorage.setItem(syncKey(id),JSON.stringify({...readLink(id),device:phone?result:null,stamp:Date.now()}));refresh();
  }catch{if(state.user?.id===id)syncText('Подключение не удалось. Проверьте аккаунт и получите новый код на ПК.');return}
  finally{pairing=pair.disabled=false}
  await syncLibrary(true);
 };
 sync.onclick=()=>syncLibrary(true);
 off.onclick=async()=>{
  if(state.user?.id!==id||pairing)return;
  pairing=off.disabled=true;
  try{
   if(!phone)await likeRPC('wave_link_likes',{disconnect:true});
   localStorage.removeItem(syncKey(id));
   if(state.user?.id!==id)return;
   code.textContent='';refresh();syncText('Синхронизация отключена. Музыка сохранена.');
  }catch{if(state.user?.id===id)syncText('Не удалось отключить синхронизацию. Повторите попытку.')}
  finally{pairing=off.disabled=false}
 };
}
function syncOnLogin(){const id=state.user?.id;if(likesOwner!==id){likesOwner=id;likesMsg='';likeChange()}}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)likeChange()});
window.addEventListener('online',likeChange);
setInterval(()=>{if(!document.hidden&&state.user)syncLibrary()},120000);

 let state={user:null,loggedIn:false},room=null,friends={friends:[],blocked:[]},pageSeq=0,mode='login',tab='friends',results=[],lastQuery='',applying=false,applyJob=null,publishTimer=null,lastHeartbeat=0,roomEpoch=0,lastNotice=0,lastAttempt='',errorText='',syncNotice='';
 const call=d=>api('social',d);
 const inRoom=()=>!!room;
 const follower=()=>!!room&&room.room.host_id!==state.user?.id;
 const canPlay=(roomSync=false)=>{if(follower()&&!(roomSync&&applying)){toast('Плеером управляет ведущий. Чтобы слушать отдельно, выйдите из комнаты.');return false;}return true;};
 const avatar=p=>`<span class="soc-avatar" data-avatar-user="${esc(p?.id||'')}" data-color="${esc(p?.color||'violet')}" aria-hidden="true"><span class="soc-avatar-initial">${esc((p?.display_name||p?.username||'W').slice(0,1).toUpperCase())}</span></span>`;
 const avatarCache=new Map(),avatarJobs=new Map();let avatarTimer;
 function paintAvatar(node,url){if(!url||!node.isConnected||node.querySelector('img'))return;const im=new Image();im.alt='';im.referrerPolicy='no-referrer';im.onload=()=>{if(node.isConnected)node.classList.add('has-image');};im.onerror=()=>{im.remove();node.classList.remove('has-image');};im.src=url;node.append(im);}
 async function refreshAvatars(){const nodes=[...document.querySelectorAll('[data-avatar-user]')];let cursor=0;const owner=state.user?.id;await Promise.all(Array.from({length:Math.min(4,nodes.length)},async()=>{while(cursor<nodes.length){const node=nodes[cursor++],id=node.dataset.avatarUser;if(!id)continue;if(id===owner){const local=S.settings.profile?.avatar;if(local){paintAvatar(node,local);continue;}}const saved=avatarCache.get(id);if(saved&&Date.now()-saved.at<60000){paintAvatar(node,saved.url);continue;}let job=avatarJobs.get(id);if(!job){job=call({op:'profile-avatar',id}).then(url=>{if(state.user?.id===owner)avatarCache.set(id,{url,at:Date.now()});return url;}).catch(()=>null).finally(()=>avatarJobs.delete(id));avatarJobs.set(id,job);}const url=await job;if(state.user?.id===owner)paintAvatar(node,url);}}));}
 new MutationObserver(m=>{if(m.some(x=>[...x.addedNodes].some(n=>n.nodeType===1&&(n.matches?.('[data-avatar-user]')||n.querySelector?.('[data-avatar-user]'))))){clearTimeout(avatarTimer);avatarTimer=setTimeout(()=>refreshAvatars().catch(()=>{}),30);}}).observe(document.body,{childList:true,subtree:true});
 const roomRate=()=>Math.max(.5,Math.min(2,Number(room?.room?.playback_rate)||1));
 const roomPitch=()=>room?.room?.preserve_pitch!==false;
 const btn=(label,attrs='',primary=false)=>`<button type="button" class="soc-button${primary?' primary':''}" ${attrs}>${label}</button>`;
 const title=(eyebrow,h,sub)=>`<header class="soc-heading"><div><span class="soc-eyebrow">${eyebrow}</span><h1>${h}</h1><p>${sub}</p></div>${state.user?`<button class="soc-identity" data-go="${document.documentElement.hasAttribute('data-mobile')?'account':'profile'}">${avatar(state.user)}<span>${esc(S.settings.profile?.nick||state.user.display_name)}<small>@${esc(state.user.username)}</small></span></button>`:''}</header>`;
 const shell=html=>`<div class="social-page">${state.user?`<nav class="soc-hub-nav" aria-label="Друзья и комнаты"><button data-go="friends" class="${S.route==='friends'?'selected':''}">${document.documentElement.hasAttribute('data-mobile')?'':icon('friends')}<span class="wf-label">Друзья</span></button><button data-go="listen" class="${S.route==='listen'?'selected':''}">${icon('notes')}<span class="wf-label">Комнаты</span>${room?'<span class="soc-live-dot"></span>':''}</button>${document.documentElement.hasAttribute('data-mobile')?`<button data-go="account" class="${S.route==='account'?'selected':''}">${icon('settings')}<span class="wf-label">Настройки</span></button>`:`<button data-go="profile">Мой профиль</button><button data-go="settings:privacy">Приватность</button>`}</nav>`:''}${html}</div>`;
 function setError(e){const node=$('#soc-message');if(node){node.hidden=false;node.textContent=e.message||String(e);node.focus?.();}else toast(e.message||String(e),6000);}
 function accept(s){if(state.user?.id!==s?.user?.id)resetMedia();state=s||{user:null};syncOnLogin();if(s?.room)receive(s.room);updateBadge();unifyProfile();
 for(const node of document.querySelectorAll('[data-own-badges]')){
   node.innerHTML=window.WaveBadges?.html(state.user?.badges||[])||'';
   window.WaveBadges?.mount(node);
 }}
 /* 4.20.1, phone: one profile. The app profile (nick, avatar, banner) and the Wave account are the same person:
    a default nick takes the account name, an own nick goes to the account, and the profile card (avatar, banner and
    the sections allowed in «Приватность профиля») is published automatically — it can be switched off in «Приватность». */
 /* 4.21.4, phone: sign-in pulls the own card from the server (nick, avatar, banner, layout, showcase) so the
    top-left profile and the friends / rooms card match the PC; an empty phone never overwrites the card.
    Result: true - applied, false - no card on the server, null - could not check (do not publish then). */
 let pullPending=null,pulledFor='',mediaOwner='',checkedAt=0,editRevision=0;
 const mediaKeys=['avatar','banner'];
 let cloudMedia={},originalMedia={},remotePatches=[];
 const dirtyKey=k=>'wave.profile.pending.'+state.user.id+'.'+k;
 const edited=k=>!!state.user&&localStorage.getItem(dirtyKey(k))==='1';
 function editMedia(k){
   if(!state.user)return;
   editRevision++;
   localStorage.setItem(dirtyKey(k),'1');
   delete cloudMedia[k];delete originalMedia[k];delete cloudMedia[k+'Removed'];delete originalMedia[k+'Removed'];
   if(k==='banner'){delete cloudMedia.bannerLayout;delete originalMedia.bannerLayout;}
   scheduleProfileSync();
 }
 function mergeSettings(settings,patch){
   if(!settings?.profile||!state.user)return settings;
   for(const k of mediaKeys)if(patch?.[k]===null)editMedia(k);
   if(!cloudPrefs().enabled)return settings;
   if(patch?.bannerLayout&&mediaOwner===state.user.id){
     cloudMedia.bannerLayout=patch.bannerLayout;
     editRevision++;localStorage.setItem(dirtyKey('banner'),'1');scheduleProfileSync();
   }
   if(mediaOwner===state.user.id)Object.assign(settings.profile,cloudMedia);
   return settings;
 }
 function resetMedia(){
   if(S.settings?.profile)Object.assign(S.settings.profile,originalMedia);
   cloudMedia={};originalMedia={};remotePatches=[];mediaOwner='';pulledFor='';checkedAt=0;lastCloudPayload='';unifiedFor='';
 }
 function pullOwnProfile(force=false){
   if(!document.documentElement.hasAttribute('data-mobile')||!state.user||cloudPrefs().enabled===false)return Promise.resolve(false);
   const id=state.user.id;
   if(pullPending)return pullPending;
   if(!force&&pulledFor===id&&Date.now()-checkedAt<15000)return Promise.resolve(false);
   pullPending=(async()=>{
     const p=await call({op:'profile',id});
     if(!p||p.documentUnavailable||(!p.document&&p.documentUpdatedAt)||state.user?.id!==id||cloudPrefs().enabled===false)return null;
     const initial=pulledFor!==id;
     const d=p.document||{},prof=S.settings.profile||(S.settings.profile={});
     mediaOwner=id;remotePatches=Array.isArray(d.albumPatches)?d.albumPatches:[];window.WaveRewards.receive(id,remotePatches);
     let changed=false;
     for(const k of mediaKeys){
       if(edited(k)||!d[k]||typeof d[k]!=='string')continue;
       if(!(k in originalMedia)){originalMedia[k]=prof[k];originalMedia[k+'Removed']=prof[k+'Removed'];}
       if(prof[k]!==d[k]||prof[k+'Removed'])changed=true;
       cloudMedia[k]=d[k];cloudMedia[k+'Removed']=false;
       if(k==='banner'&&d.bannerLayout){
         if(!('bannerLayout' in originalMedia))originalMedia.bannerLayout=prof.bannerLayout;
         if(JSON.stringify(prof.bannerLayout)!==JSON.stringify(d.bannerLayout))changed=true;
         cloudMedia.bannerLayout=d.bannerLayout;
       }
     }
     Object.assign(prof,cloudMedia);
     if(initial&&d.nick&&prof.nick!==d.nick){
       prof.nick=d.nick;changed=true;
       await api('settings',{profile:{nick:d.nick}});
       if(state.user?.id!==id)return null;
     }
     if(initial&&d.showcase&&Object.keys(d.showcase).length){
       localStorage.setItem('wave.showcase',JSON.stringify({...showcase(),...d.showcase}));changed=true;
     }
     pulledFor=id;checkedAt=Date.now();
     if(changed){
       avatarCache.delete(id);refreshAvatars().catch(()=>{});
       if(typeof applySettings==='function')applySettings();
       if(S.route==='profile'&&typeof reroute==='function')reroute();
     }
     return changed;
   })().catch(error=>{console.warn('profile restore',error);return null;}).finally(()=>{pullPending=null;});
   return pullPending;
 }
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&state.user&&cloudPrefs().enabled)pullOwnProfile();});
 let unifiedFor='';
 function unifyProfile(){if(!document.documentElement.hasAttribute('data-mobile')||!state.user||unifiedFor===state.user.id||!S.settings?.profile)return;unifiedFor=state.user.id;const u=state.user,local=(S.settings.profile.nick||'').trim();(async()=>{try{if((!local||local==='Слушатель')&&u.display_name&&u.display_name!==local){S.settings.profile.nick=u.display_name;await api('settings',{profile:{nick:u.display_name}});if(typeof applySettings==='function')applySettings();}else if(local&&local!=='Слушатель'&&local!==u.display_name){const r=await call({op:'profile-save',display_name:local.slice(0,48),bio:u.bio||'',color:u.color||'violet',is_public:!!u.is_public});if(r?.user)state=r;}const pr=cloudPrefs();if(pr.enabled===undefined)localStorage.setItem(prefKey(),JSON.stringify({...pr,enabled:true}));if(await pullOwnProfile()!==null)scheduleProfileSync();}catch(e){console.warn('profile unify',e);}})();}
 function layoutBar(){const bar=$('#social-room-bar');let player=$('#player');if(!bar)return;if(document.documentElement.hasAttribute('data-mobile')){const mini=$('.player');const ref=mini&&mini.getClientRects().length&&mini.getBoundingClientRect().height?mini:$('#m-tabs');const t=ref?ref.getBoundingClientRect().top:innerHeight;bar.style.setProperty('--social-bar-bottom',Math.max(8,innerHeight-t+8)+'px');bar.style.setProperty('--social-bar-left','12px');bar.style.setProperty('--social-bar-width',(innerWidth-24)+'px');return;}if(!player)return;const r=player.getBoundingClientRect();bar.style.setProperty('--social-bar-bottom',Math.max(12,innerHeight-r.top+12)+'px');bar.style.setProperty('--social-bar-left',Math.max(16,r.left+8)+'px');bar.style.setProperty('--social-bar-width',Math.max(200,r.width-16)+'px');}
 window.addEventListener('resize',layoutBar);
 function updateBadge(){document.body.classList.toggle('social-in-room',!!room);const b=$('[data-social-room]');if(b)b.textContent=room?'Вместе · в комнате':'Друзья и комнаты';let bar=$('#social-room-bar');if(!room||S.route==='listen'){bar?.remove();return;}if(!bar){bar=document.createElement('div');bar.id='social-room-bar';bar.innerHTML=`<button data-go="listen"><span class="soc-live-dot"></span><b></b><small></small></button><button type="button" id="soc-bar-leave" aria-label="Выйти из комнаты" title="Выйти из комнаты">${icon('close')}</button>`;document.body.append(bar);$('#soc-bar-leave').onclick=()=>leave();}bar.querySelector('b').textContent=room.room.title;bar.querySelector('small').textContent=follower()?'Слушаете с ведущим':'Вы ведущий';layoutBar();}
 async function view(kind, arg) {
  if (kind === 'account') return openPrivacy();
  const seq = ++pageSeq, route = S.route;
  const current = () => seq === pageSeq && S.route === route;
  const heading = kind === 'people' ? 'Профиль' : kind === 'listen' ? 'Слушать вместе' : 'Друзья';
  setContent(shell(title('WAVE · ВМЕСТЕ', heading, 'Музыка становится ближе, когда вы слушаете её вместе.') +
    '<p class="soc-loading" role="status">Подключение к Wave…</p>'));
  try {
   if (kind !== 'people' || !state.user) {
    const status = await call({op:'status'});
    if (!current()) return;
    accept(status);
   }
   if (!state.user) return openPrivacy();
   if (kind === 'listen') listenView();
   else if (kind === 'people') await publicProfile(arg, seq);
   else {
    const result = await call({op:'friends'});
    if (!current()) return;
    friends = result;
    friendsView();
   }
  } catch (e) {
   if (!current()) return;
   setContent(shell(title('WAVE · ВМЕСТЕ', 'Нет связи с Wave', 'Обычное прослушивание продолжает работать.') +
     `<div class="soc-panel"><p class="soc-error" role="alert">${esc(e.message)}</p>${btn('Повторить','id="soc-retry"',true)}</div>`));
   $('#soc-retry')?.addEventListener('click', () => view(kind, arg));
  }
 }
 function openPrivacy(){if(document.documentElement.hasAttribute('data-mobile')){mobileAccount();return;}go('settings:privacy');}
 function mobileAccount(){const seq=++pageSeq;setContent(shell(title('WAVE · ВМЕСТЕ',state.user?'Настройки':'Друзья и комнаты','Музыка становится ближе, когда вы слушаете её вместе.')+'<section class="scard soc-settings soc-mobile-account" id="soc-account-settings"></section>'));const host=$('#soc-account-settings');if(seq!==pageSeq||!host)return;if(state.user)renderSettingsAccount(host);else renderSettingsAuth(host);}
 let settingsMount=0;
 function settingsStatus(text){const node=$('#soc-cloud-status');if(node)node.textContent=text;}
 async function mountSettings(){const parent=$('.settings');if(!parent)return;const seq=++settingsMount;$('#soc-account-settings')?.remove();const host=document.createElement('section');host.className='scard soc-settings';host.dataset.tab='acc';host.id='soc-account-settings';host.hidden=setTab()!=='acc';host.innerHTML='<h2>Аккаунт и публикация профиля</h2><p role="status">Подключение к Wave…</p>';parent.append(host);
  try{const s=await call({op:'status'});if(seq!==settingsMount||!host.isConnected)return;accept(s);if(!state.user){renderSettingsAuth(host);return;}renderSettingsAccount(host);}catch(e){if(host.isConnected){host.innerHTML='<h2>Аккаунт и публикация профиля</h2><p class="soc-error" role="alert"></p><button class="btn" type="button">Повторить</button>';host.querySelector('p').textContent=e.message;host.querySelector('button').onclick=mountSettings;}}
 }
 function renderSettingsAuth(host){const register=mode==='register',recover=mode==='recover';host.innerHTML=`<h2>Аккаунт Wave</h2><p>Один аккаунт Wave для друзей и комнат на Android, iPhone и ПК. Локальная библиотека остаётся на этом устройстве. Публикация профиля включается отдельно после входа.</p><div class="soc-tabs" role="tablist">${[['login','Вход'],['register','Регистрация'],['recover',document.documentElement.hasAttribute('data-mobile')?'Восстановить':'Восстановление']].map(([key,name])=>`<button type="button" role="tab" aria-selected="${mode===key}" data-settings-auth="${key}">${name}</button>`).join('')}</div><form id="soc-auth-form"><label>Уникальный ник<input name="username" autocomplete="username" required minlength="3" maxlength="24" pattern="[A-Za-z0-9_]{3,24}" placeholder="your_nickname" enterkeyhint="next" autocapitalize="none" autocorrect="off" spellcheck="false"></label>${recover?'<label>Код восстановления<textarea name="recovery_code" autocomplete="off" required spellcheck="false" enterkeyhint="next" rows="3"></textarea></label>':''}<label>${recover?'Новый пароль':'Пароль'}<input name="password" type="password" autocomplete="${register||recover?'new-password':'current-password'}" required minlength="12" maxlength="128"></label>${register?'<label class="soc-check"><input type="checkbox" required><span>Создать облачный аккаунт. Ник, связи с друзьями и состояние комнат будут храниться на сервере Wave. Аудиофайлы и ключи музыкальных сервисов не передаются.</span></label>':''}<p id="soc-cloud-status" class="soc-help" role="status"></p><button class="btn acc" type="submit">${register?'Создать аккаунт':recover?'Восстановить доступ':'Войти'}</button></form><p>Для восстановления нужен личный код, выданный при регистрации. Не отправляйте его другим людям.</p>`;
  host.querySelectorAll('[data-settings-auth]').forEach(b=>b.onclick=()=>{mode=b.dataset.settingsAuth;renderSettingsAuth(host);});{const f=$('#soc-auth-form');const order=['username','recovery_code','password'].map(n=>f.elements[n]).filter(Boolean);order.forEach((el,i)=>el.addEventListener('keydown',e=>{if(e.key!=='Enter'||e.isComposing)return;e.preventDefault();const nx=order[i+1];if(nx)nx.focus();else{el.blur();f.requestSubmit?f.requestSubmit():f.querySelector('[type=submit]').click();}}));}
  $('#soc-auth-form').onsubmit=async e=>{e.preventDefault();const form=e.currentTarget,b=form.querySelector('[type=submit]'),d=new FormData(form);b.disabled=true;try{const s=await call({op:'auth',action:mode,username:d.get('username'),password:d.get('password'),recovery_code:d.get('recovery_code')||''});form.reset();accept(s);adoptProfile();if(document.documentElement.hasAttribute('data-mobile')&&host.classList.contains('soc-mobile-account')){go('friends');}else renderSettingsAccount(host);if(s.recovery_code)showRecoveryCode(s.recovery_code);}catch(e){settingsStatus(e.message);}finally{if(b.isConnected)b.disabled=false;}};
 }
 /* 4.20.3: right after registration / sign-in the account shows the app profile (top-left person): nick, avatar,
    banner, showcase, likes and playlists - published at once, not a minute later. Privacy switches still apply. */
 function adoptProfile(){if(!state.user)return;const pr=cloudPrefs();if(pr.enabled!==false&&(pr.enabled!==true||pr.version!==2))localStorage.setItem(prefKey(),JSON.stringify({...pr,enabled:true,version:2}));const id=state.user.id;clearTimeout(syncTimer);pulledFor='';setTimeout(()=>{pullOwnProfile().then(r=>r===null?null:syncProfile(false)).catch(()=>{}).finally(()=>{if(state.user?.id!==id)return;avatarCache.delete(id);refreshAvatars().catch(()=>{});});},400);}
 function showRecoveryCode(code){dialog(`<h3>Сохраните код восстановления</h3><p>Он позволяет сменить пароль аккаунта. Храните его в менеджере паролей и никому не передавайте. Код показывается только сейчас.</p><textarea id="soc-recovery-code" readonly spellcheck="false" aria-label="Личный код восстановления">${esc(code)}</textarea><div class="acts"><button class="btn" id="soc-select-code">Выделить код</button><button class="btn acc" id="soc-code-done">Код сохранён</button></div>`,d=>{d.querySelector('#soc-select-code').onclick=()=>d.querySelector('textarea').select();d.querySelector('#soc-code-done').onclick=async()=>{if(await waveConfirm('Код надёжно сохранён?',{title:'Код восстановления',ok:'Код сохранён'}))d.close();};d.addEventListener('close',()=>{d.querySelector('textarea').value='';},{once:true});});}
 function renderSettingsAccount(host){const p=state.user,prefs=cloudPrefs();host.innerHTML=`<h2>Аккаунт и публикация профиля</h2><p class="soc-account-line"><b>@${esc(p.username)}</b><span>Один профиль: ${esc(S.settings.profile?.nick||p.display_name)}</span></p><p>Аватар, баннер, ник и витрина берутся из вашего основного профиля. Менять их отдельно для аккаунта не нужно.</p><form id="soc-profile-form"><label class="soc-check"><input id="soc-cloud-enabled" type="checkbox" ${prefs.enabled?'checked':''}><span><b>Публиковать и автоматически обновлять мой профиль</b><small>Будут опубликованы оформление и только включённые выше разделы. Анимированные GIF сохраняются. Все плейлисты передаются как карточки, не как доступ к вашей личной библиотеке. Лайки и история — до 24 карточек.</small></span></label><fieldset class="soc-audience"><legend>Кто видит опубликованный профиль</legend><label><input type="radio" name="audience" value="friends" ${!p.is_public?'checked':''}><span><b>Только друзья</b><small>Профиль видят ваши друзья</small></span></label><label><input type="radio" name="audience" value="public" ${p.is_public?'checked':''}><span><b>Все пользователи Wave</b><small>Вас можно найти по нику</small></span></label></fieldset><label>Telegram<input name="telegram" maxlength="33" placeholder="@username" value="${esc(p.telegram_username||'')}"><small>Ссылка видна тем, кому доступен профиль.</small></label><label>О себе<textarea name="bio" maxlength="280" rows="3" placeholder="Пара слов о себе">${esc(p.bio||'')}</textarea></label><p class="soc-help">GIF аватара и баннера: до 6 МБ каждый, до 4 Мп, 500 кадров и 120 секунд. Общая облачная копия — до 20 МБ. При скрытом «Профиле» оформление и разделы не публикуются.</p><p id="soc-cloud-status" class="soc-help" role="status">${prefs.version!==2&&prefs.enabled?'Проверьте переключатели выше и сохраните: в прежней версии действовали отдельные разрешения на библиотеку и историю.':'Публикация обновляется с этого устройства. На другом устройстве не включайте её с пустым профилем.'}</p><div class="custom-actions"><button class="btn acc" id="soc-cloud-publish" type="submit">Сохранить и синхронизировать</button><button class="btn" id="soc-cloud-delete" type="button">Удалить облачную копию</button><button class="btn ghost" id="soc-signout" type="button">Выйти</button></div></form>${state.persistent?'':'<p class="soc-error">Системное шифрование недоступно: после перезапуска понадобится повторный вход.</p>'}`;
  showLikeLink(host,p);
  $('#soc-profile-form').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,b=f.querySelector('[type=submit]'),d=new FormData(f),owner=state.user?.id;b.disabled=true;try{const enabled=$('#soc-cloud-enabled').checked;accept(await call({op:'profile-save',display_name:S.settings.profile?.nick||state.user.display_name,bio:d.get('bio')||'',telegram:d.get('telegram')||'',color:state.user.color||'violet',is_public:d.get('audience')==='public'}));if(state.user?.id!==owner)throw Error('Аккаунт изменился');localStorage.setItem(prefKey(),JSON.stringify({enabled,version:2}));if(enabled){await syncProfile(true);}else{await call({op:'profile-document-delete'});lastCloudPayload='';settingsStatus('Облачная копия удалена; публикация выключена. Локальный профиль сохранён.');}toast('Настройки профиля сохранены');}catch(e){settingsStatus(e.message);}finally{if(b.isConnected)b.disabled=false;}};
  $('#soc-cloud-delete').onclick=async()=>{if(!await waveConfirm('Удалить облачную копию? Ваш основной профиль и библиотека останутся на этом устройстве.'))return;const b=$('#soc-cloud-delete');b.disabled=true;localStorage.setItem(prefKey(),JSON.stringify({...cloudPrefs(),enabled:false}));$('#soc-cloud-enabled').checked=false;try{await call({op:'profile-document-delete'});lastCloudPayload='';settingsStatus('Облачная копия удалена. Автообновление выключено.');}catch(e){settingsStatus(e.message);}finally{if(b.isConnected)b.disabled=false;}};

  $('#soc-signout').onclick=async()=>{if(!await waveConfirm('Выйти из Wave? Текущая комната будет покинута.'))return;try{accept(await call({op:'logout'}));receive(null);mountSettings();}catch(e){settingsStatus(e.message);}};
 }
 function privacyChanged(){scheduleProfileSync();if(state.user&&cloudPrefs().enabled)settingsStatus('Изменения приватности сохранены. Обновляем облачную копию…');}
 function relation(id){return friends.friends.find(f=>f.profile.id===id);}
 function telegramLink(user) {
   const name = user?.telegram_username;
   return /^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(name || '')
     ? '<button class="btn sm" data-ext="https://t.me/' + name + '">Telegram · @' + esc(name) + '</button>' : '';
 }
 function person(p,actions=''){return `<article class="soc-person">${avatar(p)}<button class="soc-person-name" data-go="people:${esc(p.id)}"><b>${esc(p.display_name)}</b><small>@${esc(p.username)}</small></button><div class="soc-actions">${actions}</div></article>`;}
 function actionsFor(p){if(p.id===state.user.id)return '<span class="soc-status">Это вы</span>';const r=relation(p.id);if(r?.status==='accepted')return '<span class="soc-status">В друзьях</span>';if(r)return r.incoming?btn('Принять',`data-person="${esc(p.id)}" data-friend="accept"`,true):'<span class="soc-status">Заявка отправлена</span>';return btn('Добавить',`data-person="${esc(p.id)}" data-friend="request"`,true);}
 function friendsView(){const list=friends.friends,accepted=list.filter(f=>f.status==='accepted'),incoming=list.filter(f=>f.status==='pending'&&f.incoming),outgoing=list.filter(f=>f.status==='pending'&&!f.incoming);
  const tabs=(document.documentElement.hasAttribute('data-mobile')?[['friends','Друзья',accepted.length],...(incoming.length?[['requests','Заявки',incoming.length]]:[]),['search','Найти',null],...(friends.blocked.length?[['blocked','Блок',friends.blocked.length]]:[])]:[['friends','Мои друзья',accepted.length],['requests','Заявки',incoming.length],['search','Найти людей',null],['blocked','Заблокированные',friends.blocked.length]]);if(document.documentElement.hasAttribute('data-mobile')&&!tabs.some(x=>x[0]===tab))tab='friends';
  setContent(shell(title('ВАША МУЗЫКА · ВАШИ ЛЮДИ','Ближе через музыку','Друзья, любимые треки и вечера на одной волне.')+`<section class="soc-discover"><div><span class="soc-eyebrow">КОМНАТЫ WAVE</span><h2>Нажмите play. Вместе.</h2><p>Соберите своих — вы выбираете музыку, Wave держит общий ритм.</p><div class="soc-actions">${btn(room?'Вернуться в комнату':'Собрать комнату','data-go="listen"',true)}${btn('Войти по коду','data-go="listen" data-wf-join="1"')}</div></div><div class="soc-discover-mark" aria-hidden="true">${icon('notes')}</div></section><div class="soc-overview"><span><b>${accepted.length}</b> друзей</span><span><b>${incoming.length}</b> новых заявок</span><span><b>${room?'Активна':'Создайте свою'}</b> ваша комната</span></div><div class="soc-tabs" role="tablist">${tabs.map(([k,t,n])=>`<button type="button" role="tab" aria-selected="${tab===k}" data-social-tab="${k}">${t}${n!==null?`<span>${n}</span>`:''}</button>`).join('')}</div><p id="soc-message" class="soc-error" role="alert" tabindex="-1" hidden></p><section id="soc-friend-content" class="soc-panel"></section>`));
  const box=$('#soc-friend-content');
  if(tab==='search'){box.innerHTML=`<h2>Найти по нику</h2><form id="soc-people-search" class="soc-search"><label><span class="soc-sr">Ник пользователя</span><input name="q" placeholder="Введите минимум 2 символа ника" minlength="2" maxlength="24" pattern="[A-Za-z0-9_]{2,24}" value="${esc(lastQuery)}" required></label><button class="soc-button primary" type="submit">Найти</button></form><p class="soc-help">Здесь появляются только пользователи с публичным профилем.</p><button type="button" class="soc-button" id="soc-public-people">Все пользователи</button><div id="soc-search-results">${results.map(p=>person(p,actionsFor(p))).join('')}</div>`;$('#soc-people-search').onsubmit=async e=>{e.preventDefault();const q=new FormData(e.currentTarget).get('q'),seq=++pageSeq,b=e.currentTarget.querySelector('button');directoryOffset=0;directoryButton.hidden=false;directoryButton.textContent='Все пользователи';b.disabled=true;try{const found=await call({op:'search',q});if(seq!==pageSeq||S.route!=='friends')return;results=found;lastQuery=String(q);$('#soc-search-results').innerHTML=results.length?results.map(p=>person(p,actionsFor(p))).join(''):'<div class="soc-empty"><h3>Пока никого</h3><p>Проверьте ник или попросите друга включить публичный профиль.</p></div>';bindPeople();}catch(e){setError(e);}finally{b.disabled=false;}};
    let directoryOffset = 0;
    const directoryButton = $('#soc-public-people');
    directoryButton.onclick = async event => {
      const button = event.currentTarget, owner = state.user?.id, host = $('#soc-search-results');
      const request = ++pageSeq;
      button.disabled = true;
      try {
        const people = await call({op:'people-directory', offset:directoryOffset});
        if (!host.isConnected || owner !== state.user?.id || request !== pageSeq) return;
        if (!directoryOffset) { results = []; host.replaceChildren(); }
        const ids = new Set(results.map(person => person.id));
        const fresh = people.filter(person => !ids.has(person.id));
        results.push(...fresh);
        host.insertAdjacentHTML('beforeend', fresh.map(profile => person(profile, actionsFor(profile))).join(''));
        if (!results.length) host.textContent = 'Публичных профилей пока нет.';
        directoryOffset += people.length;
        button.textContent = people.length < 25 ? 'Все профили загружены' : 'Показать ещё';
        button.hidden = people.length < 25;
        bindPeople();
      } catch (error) { if (host.isConnected && owner === state.user?.id && request === pageSeq) setError(error); }
      finally { button.disabled = false; }
    };
  }else if(tab==='requests'){box.innerHTML=`<h2>Входящие · ${incoming.length}</h2>${incoming.length?incoming.map(f=>person(f.profile,btn('Принять',`data-person="${f.profile.id}" data-friend="accept"`,true)+btn('Отклонить',`data-person="${f.profile.id}" data-friend="remove"`))).join(''):'<p class="soc-help">Новых заявок нет.</p>'}<h2 class="soc-section-title">Отправленные · ${outgoing.length}</h2>${outgoing.map(f=>person(f.profile,btn('Отменить',`data-person="${f.profile.id}" data-friend="remove"`))).join('')}`;
  }else if(tab==='blocked'){box.innerHTML=`<h2>Заблокированные</h2>${friends.blocked.length?friends.blocked.map(p=>person(p,btn('Разблокировать',`data-person="${p.id}" data-friend="unblock"`))).join(''):'<p class="soc-help">Здесь пока пусто.</p>'}`;
  }else{box.innerHTML=accepted.length?`<div class="soc-section-head"><h2>Ваша компания</h2>${btn('Создать комнату','data-go="listen"',true)}</div>${accepted.map(f=>person(f.profile,btn('Профиль',`data-go="people:${f.profile.id}"`)+(room?btn('Пригласить',`data-room-invite-person="${f.profile.id}"`,true):''))).join('')}`:`<div class="soc-empty"><span class="soc-empty-icon">${icon('heart-o')}</span><h2>Здесь будут ваши люди</h2><p>Найдите друга по нику и отправьте первую заявку.</p>${btn('Найти друзей','id="soc-find-first"',true)}</div>`;$('#soc-find-first')?.addEventListener('click',()=>{tab='search';friendsView();});}
  $$('[data-social-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.socialTab;pageSeq++;friendsView();});bindPeople();
 }
 function bindPeople(){ $$('[data-room-invite-person]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{await call({op:'room-invite',target:b.dataset.roomInvitePerson});b.textContent='Отправлено';}catch(e){toast(e.message,5000);b.disabled=false;}});$$('[data-friend]').forEach(b=>b.onclick=async()=>{if(['remove','block'].includes(b.dataset.friend)&&!await waveConfirm(b.dataset.friend==='block'?'Заблокировать пользователя? Заявки и дружба будут удалены; общая комната будет покинута.':'Удалить дружбу или заявку?'))return;b.disabled=true;try{friends=await call({op:'friend-action',target:b.dataset.person,action:b.dataset.friend});if(S.route==='friends')friendsView();else if(S.route.startsWith('people:'))view('people',S.route.slice(7));}catch(e){setError(e);b.disabled=false;}});}
 async function publicProfile(id,seq){
  const p=await call({op:'profile',id});
  if(seq!==pageSeq||S.route!=='people:'+id)return;
  if(!p){setContent(shell(title('WAVE · ПРОФИЛЬ','Профиль недоступен','Он скрыт или пользователь ограничил доступ.')+btn('К друзьям','data-go="friends"')));return;}
  if(p.id===state.user.id){go('profile');return;}
  S.remoteProfile={route:'people:'+p.id,name:p.document?.nick||p.display_name||p.username};renderCloudProfile(p);
  call({op:'profile-badges',id}).then(badges=>{
    if(seq!==pageSeq||S.route!=='people:'+id)return;
    const host=$('[data-remote-badges]');
    if(!host)return;
    host.innerHTML=window.WaveBadges?.html(badges,p.document?.albumPatches)||'';
    window.WaveBadges?.mount(host);
  }).catch(()=>{});
  repairPublishedArtwork(p,seq);
 }
 let browsingRooms=false,directoryScope='all',directoryRows=[],directoryOffset=0,directoryMore=false,directorySeq=0,inviteList=[],inviteSignature='',inviteCloseTimer=null;
 const visibilityName=v=>v==='public'?'Общедоступная':v==='friends'?'Только для друзей':'По коду';
 async function confirmRoomSwitch(){return !room||await waveConfirm(follower()?'Вы уже в другой комнате. Перейти в новую?':'Переход закроет вашу текущую комнату для всех участников. Продолжить?');}
 function directoryPanel(){return `<section class="soc-panel soc-directory" id="soc-room-directory"><div class="soc-section-head"><div><span class="soc-eyebrow">НАЙДИТЕ СВОЮ КОМПАНИЮ</span><h2>Комнаты Wave</h2></div>${btn('Обновить','id="soc-directory-refresh"')}</div><p class="soc-help">Общедоступные комнаты и комнаты ваших друзей — в одном списке. Закрытые комнаты видят только друзья ведущего.</p><div class="soc-tabs" aria-label="Видимость комнат">${(document.documentElement.hasAttribute('data-mobile')?[['all','Все'],['public','Открытые'],['friends','Друзей']]:[['all','Все доступные'],['public','Общедоступные'],['friends','Только для друзей']]).map(([k,t])=>`<button type="button" data-room-scope="${k}" aria-pressed="${directoryScope===k}">${t}</button>`).join('')}</div><p id="soc-directory-status" class="soc-help" role="status">Загружаем комнаты…</p><div id="soc-directory-rows" class="soc-directory-grid"></div>${btn('Показать ещё','id="soc-directory-more" hidden')}</section>`;}
 async function loadDirectory(more=false){const host=$('#soc-room-directory');if(!host)return;const seq=++directorySeq,scope=directoryScope,status=host.querySelector('#soc-directory-status');try{const data=await call({op:'room-directory',offset:more?directoryOffset:0,scope});if(seq!==directorySeq||!host.isConnected)return;directoryRows=more?[...directoryRows,...(data.rooms||[]).filter(x=>!directoryRows.some(y=>x.id===y.id))]:data.rooms||[];directoryMore=!!data.has_more;directoryOffset=data.next_offset||0;
   host.querySelector('#soc-directory-rows').innerHTML=directoryRows.map(r=>`<article class="soc-directory-card"><div class="soc-directory-art">${r.track?.cover?`<img src="${esc(r.track.cover)}" referrerpolicy="no-referrer" alt="" loading="lazy">`:icon('notes')}</div><div class="soc-directory-info"><span class="soc-status">${visibilityName(r.visibility)} · ${r.member_count}/12</span><h3>${esc(r.title)}</h3><p>${esc(r.host?.display_name||'Ведущий')} <span>@${esc(r.host?.username||'wave')}</span></p><small>${r.host_online===false?'Ведущий не в сети':r.playing?'Сейчас играет':'Слушаем вместе'}${r.track?.title?' · '+esc(r.track.title):''}</small></div>${btn(r.id===room?.room.id?'Вы в комнате':r.member_count>=12?'Нет мест':'Присоединиться',`data-enter-room="${esc(r.id)}" ${r.member_count>=12&&r.id!==room?.room.id?'disabled':''}`,r.id!==room?.room.id)}</article>`).join('');
   status.textContent=directoryRows.length?'Список обновлён · '+new Date().toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}):'Пока нет доступных комнат. Создайте свою и пригласите друзей.';host.querySelector('#soc-directory-more').hidden=!directoryMore;
   host.querySelectorAll('[data-enter-room]').forEach(b=>b.onclick=async()=>{if(b.dataset.enterRoom===room?.room.id){browsingRooms=false;renderRoom();return;}if(!await confirmRoomSwitch())return;b.disabled=true;try{receive(await call({op:'room-enter',id:b.dataset.enterRoom}));browsingRooms=false;renderRoom();}catch(e){status.textContent=e.message;b.disabled=false;}});
  }catch(e){if(seq===directorySeq&&host.isConnected)status.textContent=e.message;}
 }
 function bindDirectory(){$('#soc-directory-refresh')?.addEventListener('click',()=>loadDirectory());$('#soc-directory-more')?.addEventListener('click',()=>loadDirectory(true));$$('[data-room-scope]').forEach(b=>b.onclick=()=>{directoryScope=b.dataset.roomScope;$$('[data-room-scope]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));loadDirectory();});loadDirectory();}
 async function inviteFriends(){const current=room?.room.id;if(!current)return;try{const list=await call({op:'friends'});if(room?.room.id!==current)return;const members=new Set(room.members.map(x=>x.id)),people=(list.friends||[]).filter(x=>x.status==='accepted'&&!members.has(x.profile.id));dialog(`<h3>Пригласить друзей</h3><p>${room.room.visibility==='friends'?'В этой комнате могут быть только друзья ведущего.':'Друг получит уведомление с кнопками «Принять» и «Отклонить».'}</p><div class="soc-friend-picker">${people.length?people.map(f=>person(f.profile,btn('Пригласить',`data-invite-friend="${esc(f.profile.id)}"`,true))).join(''):'<p>Нет друзей вне этой комнаты. Добавьте друзей или вернитесь позже.</p>'}</div><p id="soc-picker-status" role="status"></p><div class="acts"><button class="btn" id="soc-picker-close">Готово</button></div>`,d=>{d.querySelector('#soc-picker-close').onclick=()=>d.close();d.querySelectorAll('[data-invite-friend]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{if(room?.room.id!==current)throw Error('Комната изменилась. Откройте приглашения заново.');await call({op:'room-invite',target:b.dataset.inviteFriend});b.textContent='Приглашение отправлено';}catch(e){d.querySelector('#soc-picker-status').textContent=e.message;b.disabled=false;}});});}catch(e){toast(e.message,5000);}}
 function positionInvites(){const box=$('#soc-invite-notifications');if(!box)return;const player=$('#player'),p=player?.getClientRects().length?player.getBoundingClientRect():null;const bottom=(p?Math.max(16,innerHeight-p.top+16):24)+($('#social-room-bar')?.getClientRects().length?64:0);const offset=Math.min(bottom,Math.max(16,innerHeight-360));box.style.bottom=offset+'px';box.style.maxHeight=Math.max(120,innerHeight-offset-16)+'px';}
 function receiveInvites(value){const list=(Array.isArray(value)?value:[]).filter(x=>new Date(x.expires_at).getTime()>Date.now());const signature=JSON.stringify(list);if(signature===inviteSignature)return;inviteSignature=signature;inviteList=list;let box=$('#soc-invite-notifications');if(!list.length){if(box){box.classList.add('is-leaving');clearTimeout(inviteCloseTimer);inviteCloseTimer=setTimeout(()=>{if(!inviteList.length&&box.isConnected)box.remove();},280);}return;}clearTimeout(inviteCloseTimer);if(!box){box=document.createElement('aside');box.id='soc-invite-notifications';box.classList.add('is-entering');box.setAttribute('aria-label','Приглашения в комнаты');box.innerHTML='<div class="soc-invite-mascot" aria-hidden="true"><picture><source media="(prefers-reduced-motion: reduce)" srcset="assets/invite-doll-still.png"><img src="assets/invite-doll.gif" width="444" height="403" alt="" draggable="false"></picture></div><div class="soc-invitation-cards" aria-live="polite"></div>';document.body.append(box);const enteringBox=box;requestAnimationFrame(()=>requestAnimationFrame(()=>{if(enteringBox.isConnected)enteringBox.classList.remove('is-entering');}));}box.classList.remove('is-leaving');box.querySelector('.soc-invitation-cards').innerHTML=list.slice(0,3).map(q=>`<article class="soc-invite-notification" data-invitation="${esc(q.id)}"><div class="soc-invite-top">${avatar(q.sender)}<div><span class="soc-eyebrow">ПРИГЛАШЕНИЕ В КОМНАТУ</span><b>${esc(q.sender?.display_name||q.sender?.username||'Друг')}</b></div></div><p>Приглашает вас в <strong>${esc(q.room_title)}</strong></p><small>${visibilityName(q.visibility)} · действует до ${esc(new Date(q.expires_at).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}))}</small><p class="soc-invite-error" role="status" hidden></p><div class="soc-actions">${btn('Принять',`data-invite-answer="accept"`,true)}${btn('Отклонить',`data-invite-answer="decline"`)}</div></article>`).join('')+(list.length>3?`<p class="soc-invite-overflow">Ещё приглашений: ${list.length-3}. Они появятся после ответа.</p>`:'');positionInvites();
  box.querySelectorAll('[data-invite-answer]').forEach(b=>b.onclick=async()=>{const row=b.closest('[data-invitation]'),id=row.dataset.invitation,decision=b.dataset.inviteAnswer;if(decision==='accept'&&!await confirmRoomSwitch())return;row.querySelectorAll('button').forEach(x=>x.disabled=true);try{const result=await call({op:'room-invite-respond',id,decision});receiveInvites(inviteList.filter(x=>x.id!==id));if(decision==='accept'){receive(result);browsingRooms=false;go('listen');}else toast('Приглашение отклонено');}catch(e){if(row.isConnected){const error=row.querySelector('.soc-invite-error');error.hidden=false;error.textContent=e.message;row.querySelectorAll('button').forEach(x=>x.disabled=false);}call({op:'room-invites'}).then(receiveInvites).catch(()=>{});}});
 }
 window.addEventListener('resize',positionInvites);
 setInterval(()=>{if(inviteList.some(x=>new Date(x.expires_at).getTime()<=Date.now()))receiveInvites(inviteList);positionInvites();},1000);
 setInterval(()=>{if($('#soc-room-directory')&&directoryOffset<=30)loadDirectory();},20000);

 function listenView(){if(room&&!browsingRooms){renderRoom();return;}setContent(shell(title('WAVE · КОМНАТЫ','На одной волне','Находите общедоступные комнаты, собирайте друзей и приглашайте слушать вместе.')+`${room?`<div class="soc-directory-current"><span>Сейчас вы в комнате <b>${esc(room.room.title)}</b></span>${btn('Вернуться к прослушиванию','id="soc-return-room"',true)}</div>`:''}<div class="soc-listen-layout"><section class="soc-panel"><span class="soc-room-symbol" aria-hidden="true">${icon('notes')}</span><span class="soc-step">ДЛЯ ВАШЕЙ КОМПАНИИ</span><h2>Создать комнату</h2><p>Вы выбираете музыку, ставите её на паузу и переключаете треки. Друзья слушают вслед за вами и могут предлагать музыку, паузу и пропуск. Решение остаётся за вами.</p><form id="soc-create-room"><label>Название<input name="title" maxlength="64" value="Музыкальный вечер" required></label><fieldset class="soc-visibility-picker"><legend>Кто может войти</legend><label><input type="radio" name="visibility" value="friends" checked><span><b>Только для друзей</b><small>Комнату видят и могут открыть только ваши друзья.</small></span></label><label><input type="radio" name="visibility" value="public"><span><b>Общедоступная</b><small>Видна всем вошедшим пользователям Wave.</small></span></label></fieldset><button type="submit" class="soc-button primary">Создать комнату</button></form></section><section class="soc-panel"><span class="soc-room-symbol" aria-hidden="true">${icon('link')}</span><span class="soc-step">ВАС УЖЕ ЖДУТ</span><h2>Войти по приглашению</h2><p>Попросите у друга код комнаты. После подключения воспроизведение будет следовать за ведущим.</p><form id="soc-join-room"><label>Код комнаты<input name="code" autocomplete="off" spellcheck="false" maxlength="36" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" required></label><button type="submit" class="soc-button">Присоединиться</button></form></section></div><p id="soc-message" class="soc-error" role="alert" tabindex="-1" hidden></p>${directoryPanel()}${readDuoDraft()?btn('Плейлист на двоих','data-open-duo'):''}<p class="soc-footnote">Треки воспроизводятся у каждого участника отдельно. Нужен доступ к соответствующему источнику; локальные файлы не передаются. Точность зависит от сети и буферизации. Комната действует 4 часа. Скорость и сохранение тона задаёт ведущий; кроссфейд временно отключён.</p>`));
  $('#soc-return-room')?.addEventListener('click',()=>{browsingRooms=false;renderRoom();});bindDirectory();
  for(const [id,op]of[['soc-create-room','room-create'],['soc-join-room','room-join']])$('#'+id).onsubmit=async e=>{e.preventDefault();const f=e.currentTarget;if(!await confirmRoomSwitch())return;const b=f.querySelector('button'),d=new FormData(f);b.disabled=true;try{receive(await call({op,title:d.get('title')||'',code:d.get('code')||'',visibility:d.get('visibility')||'friends'}));browsingRooms=false;renderRoom();if(!follower())publish();}catch(e){setError(e);}finally{b.disabled=false;}};
 }
 const duoCatalog = /^(ym|sp|sc|au|yt):[a-z0-9_:-]{1,176}$/i;
 let duoDraft = null;
 const duoKey = () => 'wave.duo.' + state.user?.id;

 function readDuoDraft() {
  if (!state.user) return null;
  try { return JSON.parse(localStorage.getItem(duoKey()) || 'null'); } catch { return null; }
 }

 function duoTracks(draft) {
  const host = draft.hostTracks || [], guest = draft.guestTracks || [];
  const tracks = [], seen = new Set();
  for (let i = 0; i < Math.max(host.length, guest.length); ++i) {
   for (const track of [host[i], guest[i]]) {
    if (track && !seen.has(track.id)) {
     seen.add(track.id);
     tracks.push(track);
    }
   }
  }
  return tracks;
 }

 function captureDuo(snapshot) {
  if (!state.user || !snapshot?.room?.id || !duoDraft ||
      duoDraft.room !== snapshot.room.id || duoDraft.owner !== state.user.id) return;
  const old = JSON.stringify(duoDraft);
  const add = (tracks, track) => {
   if (tracks.length >= 100 || !duoCatalog.test(track?.id || '') || !track.source || !track.title || tracks.some(t => t.id === track.id)) return;
   tracks.push({id:track.id, source:track.source, title:track.title, artist:track.artist || '',
     duration:Number(track.duration) || 0, cover:typeof track.cover === 'string' && /^https:\/\//.test(track.cover) ? track.cover : null});
  };
  const songs = (snapshot.requests || []).filter(r => r.kind === 'track' && ['queued','playing','played'].includes(r.status));
  for (const request of songs) {
   if (request.requester === duoDraft.guest) add(duoDraft.guestTracks, request.track);
   if (request.requester === duoDraft.host) add(duoDraft.hostTracks, request.track);
  }
  const current = snapshot.room.track;
  if (snapshot.room.playing && current && !songs.some(request => request.track?.id === current.id)) {
   add(duoDraft.hostTracks, current);
  }
  if (JSON.stringify(duoDraft) !== old) persistDuo();
 }

 function persistDuo() {
  try { localStorage.setItem(duoKey(), JSON.stringify(duoDraft)); } catch {}
 }

 function openDuo() {
  if (!state.user) return;
  const draft = duoDraft?.owner === state.user.id ? duoDraft : readDuoDraft();
  const host = room?.room.host_id;
  const members = room?.members || [];
  const partner = members.length === 2 ? members.find(member => member.id !== host) : null;
  const supported = partner && members.some(member => member.id === state.user.id);
  if (supported && (draft?.room !== room.room.id || draft?.guest !== partner.id)) {
   const currentRoom = room.room;
   if (draft && duoTracks(draft).length) {
    waveConfirm('Начать новый черновик? Предыдущий можно сохранить через «Плейлист на двоих» после выхода.').then(ok => { if (ok) startDuo(currentRoom.id, partner.id); });
    return;
   }
   startDuo(currentRoom.id, partner.id);
   return;
  }
  if (!draft) { toast('Для плейлиста нужна комната с двумя участниками'); return; }
  duoDraft = draft;
  captureDuo(room);
  const tracks = duoTracks(draft);
  dialog(`<div class="wf-music-dialog"><h2>Плейлист на двоих</h2>
   <p>Треки ведущего чередуются с одобренными предложениями друга.</p>
   ${tracks.length ? `<ol class="wf-returned-list">${tracks.map(t => `<li><b>${esc(t.title)}</b> · <small>${esc(t.artist)}</small></li>`).join('')}</ol>
     <button class="btn acc" id="duo-save">Сохранить в коллекцию</button>` : '<p>Пока пусто. Включите трек или одобрите предложение друга.</p>'}
   <button class="btn" data-close>Закрыть</button></div>`, d => {
   const save = d.querySelector('#duo-save');
   if (save) save.onclick = () => newPlaylistDialog(tracks);
  });
 }

 function startDuo(roomId, guest) {
  if (!state.user || roomId !== room?.room.id) return;
  duoDraft = {room:roomId, owner:state.user.id, host:room.room.host_id, guest, hostTracks:[], guestTracks:[]};
  persistDuo();
  captureDuo(room);
  openDuo();
 }

 document.addEventListener('click', event => {
  if (event.target.closest('[data-open-duo]')) openDuo();
 });

 function renderRoom(){if(!room){if(S.route==='listen')listenView();return;}const r=room.room;
  setContent(shell(title('WAVE · ВМЕСТЕ',esc(r.title),follower()?'Вы слушаете вместе и можете предлагать треки и команды ведущему.':'Вы ведущий — включите любой доступный трек в Wave.')+`<div class="soc-room-layout"><section class="soc-panel soc-now"><span class="soc-status"><span class="soc-live-dot"></span>${follower()?'Общее прослушивание':'Ваша комната'}</span><div id="soc-room-art" class="soc-room-art" aria-label="Обложка текущего трека"></div><div class="soc-equalizer" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div><h2 id="soc-room-track">${esc(r.track?.title||'Пока тишина')}</h2><p id="soc-room-artist">${esc(r.track?.artist||'Ведущий ещё не выбрал трек')}</p><p id="soc-room-playback" class="soc-help"></p><p id="soc-sync-error" class="soc-error" role="status"></p><div class="soc-actions">${follower()?btn('Предложить паузу','data-proposal-kind="pause"')+btn('Предложить пропуск','data-proposal-kind="skip"')+btn('Повторить синхронизацию','id="soc-resync"'):btn('Выбрать музыку','data-go="search"',true)+btn('Следующий из очереди','id="soc-queue-next"')}${btn(follower()?'Выйти из комнаты':'Закрыть комнату','id="soc-leave"')}</div></section><aside class="soc-panel"><div class="soc-section-head"><h2>Ваша компания</h2><span class="soc-status">${visibilityName(r.visibility)}</span></div><div class="soc-actions">${btn('Пригласить друзей','id="soc-invite-friends"',true)}${btn('Список комнат','id="soc-browse-rooms"')}</div><h3 class="soc-section-title">Код комнаты</h3><p class="soc-help">Отправьте этот код друзьям. ${r.visibility==='friends'?'Код не обходит ограничение: войти смогут только друзья ведущего.':'По коду можно войти и увидеть участников и текущий трек.'}</p><input id="soc-invite" readonly aria-label="Код приглашения" value="${esc(r.invite_code)}">${btn('Копировать приглашение','id="soc-copy-invite"')}<p class="soc-help">Нажмите на код, чтобы выделить. Комната действует до ${esc(new Date(r.expires_at).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}))}.</p><h2 class="soc-section-title">Участники <span id="soc-member-count">${room.members.length}/12</span></h2><div id="soc-members"></div></aside></div>${proposalPanel()}<p class="soc-footnote">Сервер передаёт только сведения о треке и команды плеера. Аудио, локальные файлы и ключи сервисов не передаются. Недоступный трек не подменяется результатом поиска автоматически.</p>`));
  $('#soc-invite-friends').onclick=inviteFriends;$('#soc-browse-rooms').onclick=()=>{browsingRooms=true;listenView();};
  $('#soc-copy-invite').onclick=async()=>{try{await (window.WaveAndroid?(t=>api('copy-text',{text:t})):(t=>navigator.clipboard.writeText(t)))(r.invite_code);toast('Код приглашения скопирован');}catch{$('#soc-invite').select();toast('Код выделен — скопируйте его');}};
  $('#soc-invite').onclick=e=>e.currentTarget.select();$('#soc-leave').onclick=()=>leave();$('#soc-resync')?.addEventListener('click',()=>{lastAttempt='';errorText='';if(follower())S.stream=null;call({op:'room-snapshot'}).then(receive).catch(setError);});bindProposals();paintRoom();
  $('#content').querySelector('.soc-proposals')?.insertAdjacentHTML('beforebegin', btn('Плейлист на двоих','data-open-duo'));
 }
 function paintRoom(){if(!room||S.route!=='listen')return;paintProposals();const r=room.room;const art=$('#soc-room-art');if(art&&art.dataset.cover!==(r.track?.cover||'')){art.dataset.cover=r.track?.cover||'';art.replaceChildren();if(r.track?.cover){const im=document.createElement('img');im.src=r.track.cover;im.alt='';im.referrerPolicy='no-referrer';im.onerror=()=>{im.remove();art.textContent='♪';};art.append(im);}else art.textContent='♪';}if($('#soc-room-track'))$('#soc-room-track').textContent=r.track?.title||'Пока тишина';if($('#soc-room-artist'))$('#soc-room-artist').textContent=r.track?.artist||'Ведущий ещё не выбрал трек';if($('#soc-room-playback'))$('#soc-room-playback').textContent=(r.playing?'Играет':'Пауза')+' · '+fmt(targetTime())+' · '+roomRate()+'×'+(state.connected?' · Прямое соединение':' · Резервная синхронизация');if($('#soc-sync-error'))$('#soc-sync-error').textContent=errorText||syncNotice;if($('#soc-member-count'))$('#soc-member-count').textContent=room.members.length+'/12';const box=$('#soc-members');if(box&&box.dataset.members!==JSON.stringify(room.members)){box.dataset.members=JSON.stringify(room.members);box.innerHTML=room.members.map(p=>`<div class="soc-member">${avatar(p)}<span><button class="soc-member-profile" data-go="people:${esc(p.id)}">${esc(p.display_name)}</button><small>${p.id===r.host_id?'Ведущий':p.online?'В комнате':'Нет связи'}${p.id===state.user?.id?' · вы':''}</small></span>${!follower()&&p.id!==r.host_id?btn('Исключить',`data-room-kick="${esc(p.id)}"`):''}</div>`).join('');box.querySelectorAll('[data-room-kick]').forEach(b=>b.onclick=async()=>{const target=b.dataset.roomKick,id=room?.room.id;if(!await waveConfirm('Исключить участника? Он не сможет вернуться до закрытия этой комнаты.'))return;b.disabled=true;try{if(room?.room.id!==id||follower())throw Error('Комната изменилась');receive(await call({op:'room-kick',target}));toast('Участник исключён');}catch(e){toast(e.message,5000);}finally{if(b.isConnected)b.disabled=false;}});}}
 function proposalPanel(){return `<section class="soc-panel soc-proposals"><div class="soc-section-head"><div><span class="soc-eyebrow">ОБЩАЯ ОЧЕРЕДЬ</span><h2>Что послушаем дальше?</h2></div><span class="soc-status">Решает ведущий</span></div><p class="soc-help">Найдите трек или откройте меню любого трека → «Предложить в очередь комнаты». После одобрения приоритет получают треки с большим числом голосов.</p><button class="soc-button" id="room-limit501" hidden></button><form id="soc-track-search" class="soc-search"><label><span class="soc-sr">Название трека или исполнитель</span><input name="q" required maxlength="200" placeholder="Название трека или исполнитель"></label><button type="submit" class="soc-button">Найти трек</button></form><p id="soc-proposal-message" class="soc-help" role="status"></p><div id="soc-track-results"></div><div class="soc-proposal-columns"><section><h3>Предложения</h3><div id="soc-pending-requests" aria-live="polite"></div></section><section><h3>Далее в комнате</h3><div id="soc-accepted-queue" aria-live="polite"></div></section></div><details class="soc-request-history"><summary>Недавние решения</summary><div id="soc-request-history"></div></details></section>`;}
 async function proposeTrack(t){if(!room)throw Error('Сначала войдите в комнату');await call({op:'room-propose',kind:'track',track:{id:t.id,source:t.source,title:t.title,artist:t.artist,duration:t.duration,cover:t.coverOriginal||t.cover}});toast('Трек предложен ведущему');}
 function bindProposals(){
  $$('[data-proposal-kind]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{await call({op:'room-propose',kind:b.dataset.proposalKind});toast('Предложение отправлено ведущему');}catch(e){toast(e.message,5000);}finally{b.disabled=false;}});
  $('#soc-queue-next')?.addEventListener('click',()=>next());
  $('#soc-track-search')?.addEventListener('submit',async e=>{e.preventDefault();const f=e.currentTarget,b=f.querySelector('button'),out=$('#soc-track-results'),msg=$('#soc-proposal-message'),id=room?.room.id;b.disabled=true;msg.textContent='Ищем треки…';try{const r=await api('search',{q:String(new FormData(f).get('q')||'').trim()});if(room?.room.id!==id||!out.isConnected)return;const list=(r?.tracks||[]).filter(t=>/^(ym|sp|sc|au|yt):/.test(t.id||'')).slice(0,12);out.replaceChildren();for(const t of list){const row=document.createElement('div');row.className='soc-request';const label=document.createElement('span'),name=document.createElement('b'),artist=document.createElement('small');name.textContent=t.title||'Трек';artist.textContent=t.artist||'';label.append(name,artist);const button=document.createElement('button');button.type='button';button.className='soc-button';button.textContent='Предложить';button.onclick=async()=>{button.disabled=true;try{await proposeTrack(t);button.textContent='Отправлено';}catch(e){msg.textContent=e.message;button.disabled=false;}};row.append(label,button);out.append(row);}msg.textContent=list.length?'Предложите трек. Каждому слушателю нужен доступ к его источнику.':'Ничего не найдено. Проверьте подключённые сервисы.';}catch(e){msg.textContent=e.message;}finally{b.disabled=false;}});
 }
 const requestLabel=q=>q.kind==='track'?(q.track?.title||'Трек'):q.kind==='pause'?'Поставить на паузу':'Пропустить текущий трек';
 function requestCard(q,controls=''){
 if(Number.isFinite(q.votes)&&['pending','queued'].includes(q.status))controls=btn((q.voted?'Снять голос':'За')+' · '+Number(q.votes||0),'data-request-id="'+esc(q.id)+'" data-decision="'+(q.voted?'unvote':'vote')+'"',!!q.voted)+controls;return `<article class="soc-request"><span><b>${esc(requestLabel(q))}</b><small>${esc(q.kind==='track'?(q.track?.artist||''):q.for_track===room?.room.track?.id?'Для текущего трека':'Для предыдущего трека')} · ${esc(q.display_name||'Участник')}</small></span><div class="soc-actions">${controls}</div></article>`;}
 function paintProposals(){if(!room)return;
  const limit=$('#room-limit501');
  if(limit){
    limit.hidden=!Number.isInteger(room.room.request_limit);
    limit.textContent='Лимит заявок на участника · '+room.room.request_limit;
    limit.disabled=follower();
    limit.onclick=()=>{
      const active=room.room.id;
      if(follower())return;
      WaveUI.choices({title:"Лимит заявок",description:"Учитываются активные предложения и треки в общей очереди.",
        options:Array.from({length:21},(_,i)=>[String(i),String(i)]),value:String(room.room.request_limit)},async value=>{
        if(room?.room.id!==active||follower())return;
        try{await call({op:'room-respond',id:active,decision:'limit:'+value});toast('Лимит сохранён')}
        catch{toast('Не удалось изменить лимит. Проверьте подключение.')}
      });
    };
  }
  const all=room.requests||[],pending=all.filter(q=>q.status==='pending'),queue=all.filter(q=>q.status==='queued').sort((a,b)=>(b.votes||0)-(a.votes||0)||String(a.decided_at).localeCompare(String(b.decided_at))||a.id.localeCompare(b.id));
  const paint=(id,list,html)=>{const box=$('#'+id);if(!box)return;const key=JSON.stringify(list);if(box.dataset.value===key)return;box.dataset.value=key;box.innerHTML=html;box.querySelectorAll('[data-request-id]').forEach(b=>b.onclick=()=>respondRequest(b));};
  const control=(q,decision,label)=>btn(label,`data-request-id="${esc(q.id)}" data-decision="${decision}"`,decision==='approve');
  paint('soc-pending-requests',pending,pending.map(q=>requestCard(q,!follower()?control(q,'approve',q.kind==='track'?'В очередь':'Принять')+control(q,'reject','Отклонить'):q.requester===state.user.id?control(q,'cancel','Отменить'):'<span class="soc-status">У ведущего</span>')).join('')||'<p class="soc-help">Новых предложений нет.</p>');
  paint('soc-accepted-queue',queue,queue.map(q=>requestCard(q,(!follower()||q.requester===state.user.id)?control(q,'cancel','Убрать'):'<span class="soc-status">Одобрено</span>')).join('')||'<p class="soc-help">Одобренные треки появятся здесь.</p>');
  const labels={approved:'Принято',applied:'Выполнено',rejected:'Отклонено',cancelled:'Отменено',playing:'Запущен',played:'Проигран',failed:'Не выполнено',expired:'Устарело'};
  const history=all.filter(q=>!['pending','queued'].includes(q.status)).slice(-12).reverse();paint('soc-request-history',history,history.map(q=>requestCard(q,`<span class="soc-status">${labels[q.status]||esc(q.status)}</span>`)).join('')||'<p class="soc-help">Пока нет решений.</p>');
 }
 async function respondRequest(b){const id=b.dataset.requestId,decision=b.dataset.decision,roomId=room?.room.id;b.disabled=true;try{const q=await call({op:'room-respond',id,decision});if(q.status==='expired'){toast('Предложение устарело или участник вышел');return;}if(q.status==='approved'){
   try{if(room?.room.id!==roomId||follower()||S.current?.id!==q.for_track)throw Error('Текущий трек уже изменился');if(q.kind==='pause'){stopFades();audio.pause();publish();}else{const before=playSeq;await next();if(playSeq===before)throw Error('В очереди нет следующего трека');}await call({op:'room-respond',id,decision:'applied'});}catch(e){await call({op:'room-respond',id,decision:'failed'}).catch(()=>{});throw e;}
  }toast(q.status==='queued'?'Трек добавлен в общую очередь':decision==='reject'?'Предложение отклонено':decision==='cancel'?'Предложение отменено':'Предложение принято');}catch(e){toast(e.message,5000);}finally{if(b.isConnected)b.disabled=false;}}
 async function playNextProposal(){if(!room||follower())return false;const roomId=room.room.id,q=await call({op:'room-take-next'});if(!q)return false;if(room?.room.id!==roomId||follower())return true;
  const t={...q.track,artists:[],streamable:true};S.wave=false;S.ctx={title:'Очередь комнаты',go:'listen'};const at=Math.max(0,S.index+1);S.queue.splice(at,0,t);S.lists.q=S.queue;await playAt(at);
  if(S.current?.id!==t.id||!S.stream){await call({op:'room-respond',id:q.id,decision:'failed'}).catch(()=>{});throw Error('Предложенный трек недоступен ведущему. Выберите другой источник.');}return true;
 }

 async function leave(){if(!room)return;if(!await waveConfirm(follower()?'Выйти из общего прослушивания?':'Закрыть комнату для всех участников?'))return;try{await call({op:'room-leave'});receive(null);if(S.route==='listen')listenView();}catch(e){setError(e);}}
 function receive(value){const old=room?.room?.id,oldTrack=room?.room?.track?.id,wasFollower=follower();room=value||null;if(room){window.WaveQuiet?.cancel();if(!duoDraft || duoDraft.owner!==state.user?.id)duoDraft=readDuoDraft();captureDuo(room);}if(old!==room?.room?.id||oldTrack!==room?.room?.track?.id){roomEpoch++;driftSamples=0;lastAttempt='';errorText='';stopFades();if(follower()||wasFollower){playSeq++;audio.pause();}}if(!room){applyRate(audio);updateBadge();if(S.route==='listen'&&state.user)listenView();return;}applyRate(audio);updateBadge();paintRoom();if(follower())sync().catch(()=>{});}
 const clockSamples=[];
 let lastRoomSample=0, syncClock=null, driftSamples=0, corrections=0;
 let latestRoomEvent="", resumeJob=null;
 function resetClock(){clockSamples.length=0;lastRoomSample=0;syncClock=null;driftSamples=0;corrections=0;latestRoomEvent="";}
 function sampleClock(value){
  const received=Number(value?.received_at), server=Number(value?.server_ms), rtt=Number(value?.rtt_ms);
  if(!(received>0)||!(server>0)||!Number.isFinite(rtt)||rtt<0||rtt>5000||received===lastRoomSample)return;
  if(lastRoomSample&&received<lastRoomSample)resetClock();
  lastRoomSample=received;
  const at=performance.now();
  const transit=Date.now()-received;
  const sample={at,server:server+rtt/2+(transit>=0&&transit<=5000?transit:0),rtt};
  while(clockSamples.length&&at-clockSamples[0].at>30000)clockSamples.shift();
  clockSamples.push(sample);
  if(clockSamples.length>6)clockSamples.shift();
  syncClock=clockSamples.reduce((best,next)=>next.rtt<=best.rtt?next:best);
 }
 function targetTime(){
  if(!room)return 0;
  const r=room.room;
  const serverNow=syncClock?syncClock.server+(performance.now()-syncClock.at):Date.now()+Number(room.clock_offset||0);
  const updated=new Date(r.updated_at).getTime();
  const elapsed=r.playing&&Number.isFinite(updated)?Math.max(0,(serverNow-updated)/1000):0;
  return Math.max(0,Math.min(r.track?.duration||86400,(Number(r.position_ms)||0)/1000+elapsed*roomRate()));
 }
 async function sync(){if(!follower()||applyJob)return;const current=room,epoch=roomEpoch,r=current.room;
  if(Date.now()-(room.received_at||Date.now())>45000||room.members.find(p=>p.id===r.host_id)?.online===false){audio.pause();syncNotice='Нет свежего состояния ведущего. Воспроизведение приостановлено до восстановления связи.';paintRoom();return;}syncNotice='';
  applyJob=(async()=>{applying=true;try{
   if(!r.track){audio.pause();return;}
   const changed=S.current?.id!==r.track.id||!S.stream;
   if(errorText&&lastAttempt===r.id+':'+r.track.id)return;
   if(changed){
    const key=r.id+':'+r.track.id;if(lastAttempt===key&&errorText)return;lastAttempt=key;errorText='';
    stopFades();audio.pause();S.wave=false;S.ctx=null;S.shuffle=false;S.repeat='off';S.queue=[{...r.track,artists:[],cover:r.track.cover||null,streamable:true}];S.lists.q=S.queue;S.startAt={id:r.track.id,t:targetTime(),position:targetTime};await playAt(0,{roomSync:true});
    if(epoch!==roomEpoch||!follower())return;
    if(!S.stream||S.stream.preview||S.stream.matched||S.stream.hq){audio.pause();errorText='Трек недоступен в полной исходной версии. Проверьте подключение музыкального сервиса и нажмите «Повторить синхронизацию».';return;}
   }
   if(epoch!==roomEpoch||!follower()||errorText)return;
   if(S.current?.id===r.track.id&&S.current.cover!==(r.track.cover||null)){S.current.cover=r.track.cover||null;updateNow(S.current,S.stream);}
   const target=targetTime(), drift=Math.abs(audio.currentTime-target);
   driftSamples=drift>.75?driftSamples+1:0;
   if(audio.readyState>=1&&!audio.seeking&&(drift>2||(!room.room.playing&&drift>.25)||driftSamples>=3)){
    const duration=Number.isFinite(audio.duration)&&audio.duration>0?audio.duration:target;
    audio.currentTime=Math.min(target,duration);
    driftSamples=0;
    corrections++;
   }
   applyRate(audio);
   if(room.room.playing&&audio.paused)await audio.play();else if(!room.room.playing&&!audio.paused)audio.pause();
  }catch(e){if(epoch===roomEpoch){errorText='Не удалось воспроизвести трек: '+e.message;audio.pause();}}finally{applying=false;paintRoom();}})().finally(()=>{
   applyJob=null;
   if(epoch!==roomEpoch&&follower())queueMicrotask(()=>sync().catch(()=>{}));
  });return applyJob;
 }
 function publish(){if(!room||follower()||applying)return;clearTimeout(publishTimer);const id=room.room.id;publishTimer=setTimeout(async()=>{if(room?.room.id!==id||follower())return;try{const base=S.current,actual=S.stream?.hq?.id?S.stream.hq:S.stream?.via?.id?S.stream.via:base,t=actual?{...base,...actual,duration:actual.duration||base?.duration,cover:actual.cover||base?.cover}:null;if(t&&(t.source==='local'||t.id?.startsWith('lf:')||S.stream?.preview)){await call({op:'room-publish',track:null,position_ms:0,playing:false});errorText='Локальный файл или превью не передаются в комнату.';}else{await call({op:'room-publish',track:t?{id:t.id,source:t.source,title:t.title,artist:t.artist,duration:t.duration,cover:t.coverOriginal||t.cover||null}:null,position_ms:audio.currentTime*1000,playing:!audio.paused&&!!S.stream,playback_rate:SND.speed,preserve_pitch:SND.pitch});errorText='';}lastHeartbeat=Date.now();paintRoom();}catch(e){errorText=e.message;paintRoom();}},260);}
 const audioEvent=()=>{if(!room)return;if(follower()){if(!applying)sync().catch(()=>{});}else publish();};
 window.wave?.on?.(e=>{if(e.type==='social-invites')receiveInvites(e.value);if(e.type==='social-room'){receive(e.value);latestRoomEvent='Снимок обновлён';}if(e.type==='social-room-clock'&&room?.room?.id===e.value?.id){sampleClock(e.value);Object.assign(room,e.value);}if(e.type==='social-session'){accept(e.value);if(!state.user){receive(null);receiveInvites([]);}}if(e.type==='social-connection'){state.connected=!!e.value;paintRoom();}if(e.type==='social-notice'&&Date.now()-lastNotice>15000){lastNotice=Date.now();toast(e.value,5000);}});
 function recoverRoom(){
  if(!room||resumeJob||document.hidden)return;
  const id=room.room.id;
  resumeJob=call({op:'room-snapshot'}).then(value=>{
   if(room?.room.id===id&&value?.room?.id===id)receive(value);
  }).catch(()=>{}).finally(()=>{resumeJob=null;});
 }
 document.addEventListener('visibilitychange',recoverRoom);
 window.addEventListener('online',recoverRoom);
 function diagnostics(){
  if(!room)return;
  const show=()=>{
   const r=room?.room;
   if(!r)return 'Комната закрыта';
   const target=targetTime(), local=audio.currentTime;
   return [
    ['Комната',r.id],['Трек',r.track?.id],['Серверная позиция, с',target.toFixed(3)],
    ['Позиция плеера, с',local.toFixed(3)],['Отклонение, мс',Math.round((local-target)*1000)],
    ['RTT, мс',Math.round(Number(room.rtt_ms)||0)],['Смещение часов, мс',room.clock_offset==null?null:Math.round(room.clock_offset)],
    ['Буферизация',audio.readyState<3?'ожидание':'готово'],['Связь',state.connected?'есть':'восстановление'],
    ['Ревизия',r.state_revision??r.version],['Последнее событие',latestRoomEvent],['Коррекции',corrections],
    ['Протокол','Supabase snapshot'],
   ].map(([label,value])=>`${label} · ${value??'—'}`).join('\n');
  };
  dialog('<h3>Диагностика комнаты</h3><pre style="white-space:pre-wrap"></pre><div class="acts"><button class="btn" data-close>Закрыть</button></div>',d=>{
   const surface=d.querySelector('pre');
   surface.textContent=show();
   const interval=setInterval(()=>{
    if(!d.open||!surface.isConnected){clearInterval(interval);return;}
    surface.textContent=show();
   },1000);
  });
 }
 setInterval(()=>{if(room){if(!audio.paused)applyRate(audio);if(follower())sync().catch(()=>{});else if(state.connected&&Date.now()-lastHeartbeat>20000)publish();paintRoom();updateBadge();}},1000);
 setInterval(()=>{if(state.user&&S.route==='friends'&&tab!=='search')call({op:'friends'}).then(v=>{if(S.route==='friends'&&JSON.stringify(v)!==JSON.stringify(friends)){friends=v;friendsView();}}).catch(()=>{});},15000);
 let syncTimer=null,syncRunning=false,syncPromise=null,syncAgain=false,lastCloudPayload='',lastSyncAt=0;
 const prefKey=()=>`wave.cloudProfile.${state.user?.id||'none'}`;
 function cloudPrefs(){try{return JSON.parse(localStorage.getItem(prefKey())||'{}');}catch{return {};}}
 async function imageCopy(url,width,animated=false){
  if(!url||typeof url!=='string')return null;
  if(animated&&/^data:image\/gif;base64,/i.test(url)){if(url.length>8390000)throw Error('GIF профиля больше 6 МБ. Выберите GIF меньшего размера.');return url;}
  if(/^https:\/\//i.test(url))return url;
  let local = false;
  try {
    const media = new URL(url, location.href);
    local = media.origin === location.origin && /^\/m\/[^/]+\/media\/[a-f0-9-]{36}\.(png|jpg|jpeg|webp|gif)$/i.test(media.pathname);
  } catch {}
  if (!local && !/^data:image\/(png|jpeg|webp|gif);base64,/i.test(url) &&
      !/^wave-media:\/\/media\/[a-f0-9-]{36}\.(png|jpg|jpeg|webp|gif)$/i.test(url)) {
    if (animated) throw Error('Не удалось прочитать оформление профиля');
    return null;
  }
  return new Promise((resolve,reject)=>{const im=new Image(),timer=setTimeout(()=>reject(Error('Не удалось обработать изображение профиля')),10000);im.onload=()=>{clearTimeout(timer);try{const c=document.createElement('canvas'),ratio=Math.min(1,width/im.naturalWidth);c.width=Math.max(1,Math.round(im.naturalWidth*ratio));c.height=Math.max(1,Math.round(im.naturalHeight*ratio));if(c.height>2400){const k=2400/c.height;c.width=Math.max(1,Math.round(c.width*k));c.height=2400;}c.getContext('2d').drawImage(im,0,0,c.width,c.height);resolve(c.toDataURL('image/webp',.82));}catch(e){reject(e);}};im.onerror=()=>{clearTimeout(timer);reject(Error('Изображение профиля повреждено'));};im.src=url;});
 }
 const coverCopies=new Map();
 async function mapArtwork(items,work){let cursor=0;await Promise.all(Array.from({length:Math.min(4,items.length)},async()=>{while(cursor<items.length)await work(items[cursor++]);}));}
 async function copyCover(t,width=256){
  const original=t.cover||t.coverOriginal||t.avatar||t.tracks?.find(x=>x.cover)?.cover||null;
  if(!original)return null;
  try{return await imageCopy(original,width);}catch{return null;}
 }
 async function repairPublishedArtwork(p,seq){
  const profile=$('.soc-original-profile');
  if(!profile||!p.document)return;
  const nodes=[...profile.querySelectorAll('[data-remote-cover]')];
  const items=[...new Map([...(p.document.likes||[]),...(p.document.history||[])].map(t=>[t.id,t])).values()];
  await mapArtwork(items,async track=>{
    if(seq!==pageSeq||S.route!=='people:'+p.id)return;
    const cards=nodes.filter(n=>n.dataset.remoteCover===track.id);
    if(!cards.length)return;
    const show=url=>{for(const node of cards){const image=node.querySelector('img');if(image)image.src=url;}};
    const original=track.cover||track.coverOriginal;
    if(original){
      const loaded=await new Promise(resolve=>{
        const image=new Image(), timer=setTimeout(()=>resolve(false),4500);
        const done=ok=>{clearTimeout(timer);resolve(ok);};
        image.onload=()=>done(true);image.onerror=()=>done(false);image.src=original;
      });
      if(loaded)return;
    }
    const key=track.id;
    let job=coverCopies.get(key);
    if(!job){
      job=api('search',{q:track.artist+' '+track.title}).then(result=>{
        const norm=s=>String(s||'').trim().toLowerCase();
        return result.tracks?.find(t=>t.id===track.id)?.cover ||
          result.tracks?.find(t=>norm(t.title)===norm(track.title)&&norm(t.artist)===norm(track.artist))?.cover;
      }).catch(()=>null);
      coverCopies.set(key,job);
      if(coverCopies.size>100)coverCopies.delete(coverCopies.keys().next().value);
    }
    const cover=await job;
    if(!cover){coverCopies.delete(key);return;}
    if(seq===pageSeq&&S.route==='people:'+p.id&&profile.isConnected) show(cover);
  });
 }
 document.addEventListener('load',event=>{
  if(event.target.matches?.('.soc-track-cover > img'))event.target.classList.add('ready');
 },true);
 document.addEventListener('error',event=>{
  if(event.target.matches?.('.soc-track-cover > img'))event.target.classList.remove('ready');
 },true);
 function publishedTracks(title,tracks){
  if(!tracks.length)return '';
  const group=reg(tracks);
  return shelfHtml(title,tracks.map((t,i)=>{
    const image=t.cover||t.coverOriginal;
    return `<button class="card" data-l="${group}" data-i="${i}" data-act="play-card">
      <div class="cv soc-track-cover" data-remote-cover="${esc(t.id)}">${icon('notes')}
        <img ${image?'src="'+esc(image)+'"':''} loading="lazy" alt="">
        <div class="hov"><span class="pbtn">${icon('play')}</span></div></div>
      <b>${esc(t.title)}</b><small>${esc(t.artist)}</small></button>`;
  }).join(''));
 }

 async function profileDocument(){const p=S.settings.profile||{},privacy=profilePrivacy(),prefs=cloudPrefs(),visible=privacy.profile!==false,unified=prefs.version===2;
  const image=u=>typeof u==='string'&&/^https:\/\//i.test(u)?u:null;
  const item=t=>({id:t.id,source:t.source,title:t.title||t.name||'Без названия',name:t.name||'',artist:t.artist||t.owner||'',cover:t.cover||t.avatar||null,duration:t.duration,count:t.count});
  const tracks=a=>(a||[]).filter(t=>/^(ym|sp|sc|au|yt):[A-Za-z0-9_:-]+$/.test(t?.id||'')).slice(0,24).map(item);
  const likes=visible&&privacy.likes!==false&&(unified||prefs.library===true),playlists=visible&&privacy.playlists!==false&&(unified||prefs.library===true),history=visible&&privacy.history!==false&&(unified||prefs.history===true);
  const show={};if(visible)for(const key of ['artist','track','album']){const t=showcase()[key];if(t)show[key]={...item(t),cover:await copyCover(t,256)};}
  const published=[];if(playlists){if(S.playlists.length>2000)throw Error('Для облачного профиля поддерживается до 2000 плейлистов');let cursor=0;const list=S.playlists;published.length=list.length;await Promise.all(Array.from({length:Math.min(4,list.length)},async()=>{while(cursor<list.length){const index=cursor++,t=list[index],v=item(t);v.count=t.count??t.tracks?.length??0;v.cover=await copyCover(t,160);v.coverOriginal=t.coverOriginal;published[index]=v;}}));}
  const publishedLikes=likes?tracks(S.likes):[],publishedHistory=history?tracks(S.history):[];await mapArtwork([...publishedLikes,...publishedHistory],async t=>{t.cover=await copyCover(t,256);});
  return {version:1,nick:p.nick,albumPatches:visible?window.WaveRewards.shown(remotePatches):[],avatar:visible?(cloudMedia.avatar||await imageCopy(p.avatar,384,true)):null,banner:visible?(cloudMedia.banner||await imageCopy(p.banner,1600,true)):null,bannerLayout:bannerLayout(),showcase:show,counts:{likes:likes?S.likes.length:null,playlists:playlists?published.length:null,history:history?S.history.length:null},likes:publishedLikes,playlists:published,history:publishedHistory};
 }
 async function syncProfile(manual=false){
  if(!state.user||!cloudPrefs().enabled)return;
  const owner=state.user.id;
  if(await pullOwnProfile(manual||mediaKeys.some(edited))===null||state.user?.id!==owner||pulledFor!==owner)return;
  if(syncRunning){syncAgain=true;if(manual){await syncPromise;return syncProfile(true);}return;}
  syncRunning=true;let finish;syncPromise=new Promise(resolve=>{finish=resolve;});const id=state.user.id;
  try{const rev=editRevision,document=await profileDocument(),serialized=JSON.stringify(document);
   if(rev!==editRevision)return;
   if(profilePrivacy().profile!==false&&mediaKeys.some(k=>S.settings.profile[k]&&!document[k]))throw Error('Фото профиля не готово к отправке');
   if(!manual&&!mediaKeys.some(edited)&&serialized===lastCloudPayload){lastSyncAt=Date.now();return;}if(state.user?.id!==id||!cloudPrefs().enabled)return;
   const media = S.settings.profile || {}, visible = profilePrivacy().profile !== false;
   await call({op:'profile-document-save',document, keepAvatar:visible && !document.avatar && !media.avatarRemoved,
     keepBanner:visible && !document.banner && !media.bannerRemoved});if(state.user?.id!==id)return;if(rev===editRevision&&profilePrivacy().profile!==false)for(const k of mediaKeys)localStorage.removeItem(dirtyKey(k));
   lastCloudPayload=serialized;lastSyncAt=Date.now();const node=$('#soc-cloud-status');if(node)node.textContent='Профиль синхронизирован · '+new Date().toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});if(manual)toast('Оригинальный профиль сохранён в облаке');
  }catch(e){if(manual)throw e;const node=$('#soc-cloud-status');if(node)node.textContent='Не удалось обновить профиль: '+e.message;
  }finally{syncRunning=false;finish();if(syncAgain){syncAgain=false;scheduleProfileSync();}}
 }
 function scheduleProfileSync(){clearTimeout(syncTimer);if(state.user&&cloudPrefs().enabled)syncTimer=setTimeout(()=>syncProfile().catch(()=>{}),1800);}
 setInterval(()=>{if(state.user&&cloudPrefs().enabled&&Date.now()-lastSyncAt>60000)scheduleProfileSync();},30000);
 setTimeout(()=>call({op:'status'}).then(s=>{accept(s);scheduleProfileSync();}).catch(()=>{}),3500);
 function renderCloudProfile(p){
  const doc=p.document,d=doc||{},r=relation(p.id),L={...BL_DEF,...d.bannerLayout};
  const field=(value,label)=>`<span><b>${value==null?'—':esc(value)}</b>${label}</span>`;
  const count=d.counts||{};
  const showcaseCards=['artist','track','album'].map((key,i)=>{const t=d.showcase?.[key];if(!t)return '';return `<div class="showcase-card"><small>${['Любимый артист','Любимый трек','Любимый альбом'][i]}</small><div class="showcase-item">${t.cover?`<img class="showcase-cover" src="${esc(t.cover)}" alt="" loading="lazy">`:''}<span><b>${esc(t.title||t.name)}</b><small>${esc(t.artist)}</small></span></div></div>`;}).join('');
  const playlistCards=(d.playlists||[]).map(t=>`<article class="card soc-shared-playlist"><div class="cv">${t.cover?`<img src="${esc(t.cover)}" alt="" loading="lazy" referrerpolicy="no-referrer">`:`<div class="cv-ph">${icon('notes')}</div>`}</div><b title="${esc(t.title||t.name||'Без названия')}">${esc(t.title||t.name||'Без названия')}</b><small>${esc(t.artist||plural(t.count||0,'трек','трека','треков'))}</small></article>`).join('');

  setContent(`<div class="soc-original-profile"><div class="pbanner${d.banner?' has':''}" style="height:${L.height}px">${d.banner?bannerImg(d.banner,L):''}</div><div class="phead"><span class="avatar" ${d.avatar?bg(d.avatar):''}>${d.avatar?'':esc((d.nick||p.display_name||'W')[0])}</span><div><div class="kind muted">Профиль · @${esc(p.username)}</div><h1>${esc(d.nick||p.display_name)}</h1><div data-remote-badges>${window.WaveBadges.html([],d.albumPatches)}</div><div class="stats">${field(count.likes,'лайков')}${field(count.playlists,'плейлистов')}${field(count.history,'в истории')}</div></div><div class="soc-profile-actions">${btn('К друзьям','data-go="friends"')}${telegramLink(p)}${actionsFor(p)}${r?btn(document.documentElement.hasAttribute('data-mobile')?'Удалить из друзей':'Удалить',`data-person="${esc(p.id)}" data-friend="remove"`):''}${btn('Заблокировать',`data-person="${esc(p.id)}" data-friend="block"`)}</div></div>${p.bio?`<p class="soc-profile-bio">${esc(p.bio)}</p>`:''}${doc&&!d.avatar&&!d.banner?'<p class="soc-profile-media-note">В облачной копии нет аватара и баннера. Владельцу нужно обновить публикацию в «Настройки → Приватность».</p>':''}${!doc?`<section class="soc-panel soc-cloud-empty"><h2>${p.documentUnavailable?'Облачное хранилище ещё не настроено':'Пользователь ещё не опубликовал оформление'}</h2><p>Это профиль @${esc(p.username)}, а не локальный профиль на вашем устройстве. ${p.documentUnavailable?'Владелец сервера должен применить миграцию облачных профилей.':'Баннер, аватар и витрина появятся после включения облачной копии у владельца.'}</p></section>`:''}${showcaseCards?`<section class="section showcase"><div class="sec-head"><h2>Витрина</h2></div><div class="showcase-grid">${showcaseCards}</div></section>`:''}${publishedTracks('Мне нравится',d.likes||[])}${playlistCards?`<div class="soc-shared-playlists">${shelfHtml('Плейлисты',playlistCards)}<button type="button" class="btn" id="soc-all-playlists">Все плейлисты (${(d.playlists||[]).length})</button></div>`:''}${publishedTracks('Недавно слушали',d.history||[])}${doc?'<p class="soc-profile-footnote">Все опубликованные плейлисты показаны карточками; лайки и история — до 24 треков. Содержимое личной библиотеки не открывается.</p>':''}<p id="soc-message" class="soc-error" role="alert" tabindex="-1" hidden></p></div>`);bindPeople();$("#soc-all-playlists")?.addEventListener("click",e=>{const shelf=$(".soc-shared-playlists .shelf");const all=shelf.classList.toggle("soc-playlist-grid");e.currentTarget.textContent=all?"Свернуть в ленту":`Все плейлисты (${(d.playlists||[]).length})`;});
 }

 return {accountId:()=>state.user?.id,editMedia,mergeSettings,restoreOwnProfile:pullOwnProfile,ownBadges:()=>state.user?.badges||[],roomRate,roomPitch,view,openPrivacy,mountSettings,privacyChanged,inRoom,follower,canPlay,proposeTrack,playNextProposal,scheduleProfileSync,shouldPlay:()=>!!room?.room.playing,audioEvent,publish,receive,diagnostics};
})();
