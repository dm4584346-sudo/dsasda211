"use strict";
// Private device-local aggregates. No audio URLs, artwork, credentials or event timeline.
window.WaveYear = (() => {
  const start = +new Date(2027,0,1), reveal = +new Date(2027,11,10);
  const owner = () => window.WaveSocial?.accountId() ? "user:"+WaveSocial.accountId() : "guest";
  const preference = id => "wave.year2027.disabled."+id;
  function enabled(id) {
    try { return localStorage.getItem(preference(id)) !== "1"; }
    catch { return false; }
  }
  let db, session, failed=false;
  function database() {
    if (!db) db = new Promise((resolve,reject) => {
      const open = indexedDB.open("wave.year2027",1);
      open.onupgradeneeded = () => open.result.createObjectStore("totals");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        open.result.onversionchange = () => {open.result.close(); db=null;};
        resolve(open.result);
      };
    }).catch(e => {db=null; throw e;});
    return db;
  }
  async function transaction(mode,action) {
    const conn=await database();
    return new Promise((resolve,reject)=>{
      const tx=conn.transaction("totals",mode);
      tx.onabort=()=>reject(tx.error);
      const request=action(tx.objectStore("totals"));
      tx.oncomplete=()=>resolve(request?.result);
    });
  }
  const range=id=>IDBKeyRange.bound([id],[id,[]]);
  function flush() {
    const s=session;
    if(!s || !s.pending || s.total<4999.999) return;
    const key=[s.id,s.day,s.key], ms=s.pending, plays=s.counted?0:1;
    s.pending=0; s.counted=true;
    transaction("readwrite",store=>{
      const get=store.get(key);
      get.onsuccess=()=>{
        const row=get.result || {day:key[1],key:s.key,title:s.title,artist:s.artist,names:s.names,ms:0,plays:0};
        row.ms+=ms; row.plays+=plays;
        store.put(row,key);
      };
    }).catch(()=>{failed=true; console.warn("Wave: не удалось записать статистику года");});
  }
  function reset() {flush(); session=null;}
  function baseline() {
    if(session) {session.time=audio.currentTime; session.wall=performance.now();}
  }
  function begin(t,stream) {
    reset();
    if(!t?.id || !stream || stream.preview || S.ctx?.preview || t.pod || Date.now()>=reveal) return;
    const id=owner();
    if(!enabled(id))return;
    const title=String(t.title||"Без названия").slice(0,240);
    const artist=String(t.artist||"").slice(0,240);
    const names=[...new Set((Array.isArray(t.artists)?t.artists:[]).map(a=>a?.name).filter(Boolean).map(n=>String(n).trim().slice(0,120)))].slice(0,12);
    if(!names.length && artist)names.push(artist);
    const key=String(t.id).startsWith("lf:")?JSON.stringify([title,artist,t.duration]):String(t.id);
    session={id,key,track:t.id,title,artist,names,total:0,pending:0,counted:false};
    baseline();
  }
  function progress() {
    const s=session;
    if(!s)return;
    const now=Date.now(), elapsed=performance.now()-s.wall;
    const delta=1000*(audio.currentTime-s.time)/(audio.playbackRate||1);
    baseline();
    if(s.track!==S.current?.id){reset();return;}
    if(s.id!==owner()){begin(S.current,S.stream);return;}
    if(audio.paused || audio.seeking || !S.stream || S.stream.preview || S.ctx?.preview || now<start)return;
    if(delta>0 && delta<=elapsed+550) {
      const ms=Math.min(now,reveal)-Math.max(now-delta,start);
      if(ms>0){
        const date=new Date(Math.min(now,reveal-1));
        const day=(date.getMonth()+1)*100+date.getDate();
        if(day!==s.day && s.counted)flush();
        s.day=day; s.pending+=ms; s.total+=ms;
        if(!s.counted || s.pending>=15000)flush();
      }
    }
    if(now>=reveal)reset();
  }
  function summary(rows) {
    const tracks=new Map(),artists=new Map(),days=new Map();
    let ms=0,plays=0;
    for(const row of rows) {
      ms+=row.ms; plays+=row.plays;
      days.set(row.day,(days.get(row.day)||0)+row.ms);
      const t=tracks.get(row.key)||{title:row.title,artist:row.artist,plays:0,ms:0};
      t.plays+=row.plays; t.ms+=row.ms; tracks.set(row.key,t);
      for(const name of row.names)artists.set(name,(artists.get(name)||0)+row.ms);
    }
    const top=map=>[...map].sort((a,b)=>b[1]-a[1]).slice(0,5);
    const duration=n=>n<60000?Math.floor(n/1000)+" с":Math.floor(n/60000).toLocaleString("ru")+" мин";
    const list=items=>"<ol>"+items.map(x=>"<li>"+x+"</li>").join("")+"</ol>";
    if(!plays)return "<p>За этот период на устройстве нет прослушиваний.</p>";
    const [day,best]=top(days)[0];
    const date=new Date(2027,Math.floor(day/100)-1,day%100).toLocaleDateString("ru",{day:"numeric",month:"long"});
    return `<strong>${duration(ms)}</strong><p>Прослушиваний · ${plays}<br>Разных треков · ${tracks.size}<br>Дней с музыкой · ${days.size}</p>
      <p>Самый музыкальный день — ${date}, ${duration(best)}</p>
      <h3>Треки на повторе</h3>${list([...tracks.values()].sort((a,b)=>b.plays-a.plays||b.ms-a.ms).slice(0,5).map(t=>esc(t.title)+" · "+t.plays+"×<br><small>"+esc(t.artist)+"</small>"))}
      ${artists.size?"<h3>Любимые исполнители</h3>"+list(top(artists).map(([name,n])=>esc(name)+" · "+duration(n))):""}`;
  }
  function mount(host) {
    if(!host)return;
    const id=owner();
    host.innerHTML=`<details><summary>Итоги 2027 <span>10 декабря 2027</span></summary>
      <div class="year-result"></div>
      <p>1 января — 9 декабря 2027 · ${id==="guest"?"Гостевой профиль":"Ваш аккаунт"}</p>
      <p>Только на этом устройстве. Сохраняются треки, исполнители, дни, время и число прослушиваний от 5 секунд. Без отправки на сервер.</p>
      <button type="button" class="btn year-switch"></button>
      <button type="button" class="btn year-clear">Удалить статистику года</button></details>`;
    const result=host.querySelector(".year-result"), toggle=host.querySelector(".year-switch");
    let sequence=0;
    const valid=()=>host.isConnected && id===owner();
    async function render(){
      const seq=++sequence;
      if(!valid()){host.replaceChildren();return;}
      const ready=Date.now()>=reveal;
      host.querySelector("summary span").textContent=ready?(host.firstChild.open?"Свернуть":"Открыть"):"10 декабря 2027";
      toggle.style.display=ready?"none":"block";
      toggle.textContent=enabled(id)?"Отключить учёт":"Включить учёт";
      if(!host.firstChild.open)return;
      flush();
      try{
        const data=await transaction("readonly",store=>ready?store.getAll(range(id)):store.count(range(id)));
        if(!valid() || seq!==sequence)return;
        result.innerHTML=ready?summary(data):!enabled(id)?"Учёт отключён":Date.now()<start?"Начнём 1 января 2027":data?"Статистика сохраняется":"Слушайте музыку, чтобы увидеть свои итоги";
        if(failed)result.append(" · Часть данных могла не сохраниться");
      }catch{result.textContent="Хранилище недоступно. Проверьте свободное место.";}
    }
    host.firstChild.ontoggle=render;
    if(toggle)toggle.onclick=()=>{
      if(!valid())return;
      try{localStorage.setItem(preference(id),enabled(id)?"1":"0");}
      catch{result.textContent="Не удалось сохранить настройку";return;}
      reset();
      if(enabled(id))begin(S.current,S.stream);
      render();
    };
    host.querySelector(".year-clear").onclick=async()=>{
      if(!valid()||!await waveConfirm("Удалить итоги 2027 на этом устройстве? Обычная история останется.",{ok:"Удалить",danger:true})||!valid())return;
      session=null;
      ++sequence;
      try{await transaction("readwrite",store=>store.delete(range(id)));failed=false;if(valid() && !session)begin(S.current,S.stream);render();}
      catch{result.textContent="Не удалось удалить данные";}
    };
    render();
  }
  window.addEventListener("pagehide",flush);
  document.addEventListener("visibilitychange",flush);
  return {begin,progress,flush,baseline,mount};
})();
