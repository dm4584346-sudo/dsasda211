"use strict";
window.WaveRewards = (() => {
  const account=()=>window.WaveSocial?.accountId?.()||"";
  const key=id=>"wave.album-rewards.v1."+id;
  const norm=s=>String(s||"").toLowerCase().trim().replace(/\s+/g," ");
  const identity=e=>JSON.stringify([norm(e.album),norm(e.artist)]);
  const valid=a=>Array.isArray(a)?a.filter(e=>typeof e?.album==="string"&&e.album.trim()).slice(0,4):[];
  function read(id=account()){
    try{return JSON.parse(localStorage.getItem(key(id)))||{};}catch{return {};}
  }
  function save(d,id=account()){
    try{localStorage.setItem(key(id),JSON.stringify(d));return true;}
    catch{toast("Не удалось сохранить мини-баннеры");return false;}
  }
  function shown(remote){
    const d=read(), all=new Map();
    for(const e of valid(remote??d.remote))if(!d.hidden?.includes(identity(e)))all.set(identity(e),e);
    for(const e of d.earned||[])if(e.selected&&e.count>=6)all.set(identity(e),e);
    return [...all.values()].slice(0,4);
  }
  function receive(id,remote){
    if(!id||id!==account())return;
    const d=read();d.remote=valid(remote);
    d.earned=d.earned||[];
    for(const e of d.remote){
      const old=d.earned.find(x=>identity(x)===identity(e));
      if(!old)d.earned.push({...e,count:Math.max(6,+e.count||0),selected:false});
      else old.count=Math.max(old.count,+e.count||6);
    }
    save(d);refresh();
  }
  function refresh(){
    document.querySelectorAll("[data-own-badges]").forEach(node=>window.WaveBadges.mount(node));
    const host=document.querySelector("#soc-account-settings");
    if(host&&host.querySelector(".ap-settings"))settings(host);
  }
  function banner(e,select){
    const b=document.createElement("button");
    b.type="button";b.className="album-patch";
    b.innerHTML='<span class="ap-bg"></span><span class="ap-cover"></span><span class="ap-text"><b></b><small></small></span><span class="ap-count">★</span>';
    b.querySelector("b").textContent=e.album;b.querySelector("small").textContent=e.artist||"Альбом";
    if(typeof e.cover==="string"&&/^https:\/\/[^"\s\\]+$/.test(e.cover))
      for(const x of b.querySelectorAll(".ap-cover,.ap-bg"))x.style.backgroundImage="url("+JSON.stringify(e.cover)+")";
    b.onclick=select||(()=>go(/^yma:\d+$/.test(e.key)?"rplaylist:"+e.key:"search:"+encodeURIComponent([e.artist,e.album].filter(Boolean).join(" "))));
    return b;
  }
  function mount(anchor,list){
    const parent=anchor.parentElement;
    parent.querySelector(":scope > .album-patches")?.remove();
    const rows=valid(list);if(!rows.length)return;
    const box=document.createElement("div");box.className="album-patches";
    for(const e of rows)box.append(banner(e));
    anchor.after(box);
  }
  function settings(host){
    host.querySelector(".ap-settings")?.remove();
    if(!account())return;
    const box=document.createElement("section");box.className="ap-settings";
    box.innerHTML="<h3>Мини-баннеры альбомов</h3><p>Слушайте альбом по 3 минуты в 6 разных сеансах с интервалом от 3 часов. Нажмите на баннер, чтобы показать или скрыть его в профиле. Можно выбрать до четырёх.</p>";
    const selected=shown().map(identity);
    for(const e of (read().earned||[]).filter(x=>x.count>=6)){
      const k=identity(e), on=selected.includes(k);
      const b=banner(e,()=>{
        if(!on&&selected.length>=4)return toast("Можно выбрать до четырёх мини-баннеров");
        const d=read(),entry=d.earned?.find(x=>identity(x)===k);if(!entry)return;
        entry.selected=!on;d.hidden=(d.hidden||[]).filter(x=>x!==k);if(on)d.hidden.push(k);
        if(save(d)){refresh();window.WaveSocial.privacyChanged();}
      });
      b.setAttribute("aria-pressed",String(on));b.querySelector(".ap-count").textContent=on?"★":"☆";box.append(b);
    }
    host.append(box);
  }
  let session,prev;
  const progress=new Map(), retries=new Map();
  function track(t,s){
    session=prev=null;
    const album=String(t?.album?.title|| (typeof t?.album==="string"?t.album:"")).trim();
    if(!t||!album||s?.preview||S.ctx?.preview)return;
    const id=albumOf(t)?.album;
    const e={album,artist:t.artist||"",key:id?"yma:"+id:"",cover:[t.coverOriginal,t.cover].find(u=>typeof u==="string"&&/^https:\/\//.test(u)&&u.length<=1600)||null};
    session={e,t,user:account()};
  }
  setInterval(()=>{
    if(!session)return;
    const {user,e,t}=session;
    if(!user||user!==account()||S.current!==t||audio.paused||audio.seeking||audio.ended||audio.readyState<3||S.stream?.preview){prev=null;return;}
    const now={time:performance.now(),pos:audio.currentTime,src:audio.currentSrc||audio.src||(audio.__na&&t.id)},p=prev;prev=now;
    if(!p||!now.src||now.src!==p.src)return;
    const elapsed=(now.time-p.time)/1000,moved=(now.pos-p.pos)/(audio.playbackRate||1);
    if(!(moved>0&&moved<=elapsed+.5))return;
    const k=user+"|"+(e.key||identity(e));
    const total=(progress.get(k)||0)+Math.min(elapsed,moved,1.5);
    if(total<180){progress.set(k,total);return;}
    progress.delete(k);
    const d=read();d.earned=d.earned||[];
    let entry=d.earned.find(x=>identity(x)===identity(e)||e.key&&x.key===e.key);
    if(!entry){entry={...e,count:0};d.earned.push(entry);}
    if(!retries.has(k)&&Date.now()-(entry.last||0)<10800000)return;
    const commit=(record,store,plays,next)=>{
      const old=record.count;
      record.last=Number.isFinite(next)?next-10800000:Date.now();
      record.count=plays;
      record.key=e.key||record.key;
      record.cover=e.cover||record.cover;
      if(store.earned.length>400)store.earned=store.earned.filter(x=>x.count>=6||x.last>Date.now()-90*86400000);
      if(save(store)&&old<6&&record.count>=6){toast("Новый мини-баннер · "+record.album);refresh();}
    };
    if(!e.key){commit(entry,d,entry.count+1);return;}
    retries.delete(k);
    api("social",{op:"album-play",album_key:e.key,title:e.album,artist:e.artist}).then(r=>{
      if(user!==account())return;
      // Re-read after the RPC so a simultaneous visibility edit is preserved.
      const current=read();current.earned=current.earned||[];
      let row=current.earned.find(x=>x.key===e.key||identity(x)===identity(e));
      if(!row){row=entry;current.earned.push(row);}
      const plays=Number.isSafeInteger(r?.plays)?Math.max(row.count,r.plays):row.count+1;
      commit(row,current,plays,Date.parse(r?.next_at));
      if(r?.awarded)toast("Новый бейдж · "+e.album);
    }).catch(()=>{if(user===account()){retries.set(k,true);progress.set(k,120);}});
  },1000);
  return {mount,settings,receive,shown,track};
})();
