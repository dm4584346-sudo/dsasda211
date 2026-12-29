"use strict";
// Private aggregates with optional account sync. No audio URLs, artwork, credentials or event timeline.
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
        row.sent=false; row.ms+=ms; row.plays+=plays;
        store.put(row,key);
      };
    }).then(()=>schedule(s.id)).catch(()=>{
      if(session===s && s.day===key[1]){s.pending+=ms;if(plays)s.counted=false;}
      failed=true; console.warn("Wave: не удалось записать статистику года");});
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
    if(!plays)return "<p>За этот период нет прослушиваний.</p>";
    const [day,best]=top(days)[0];
    const date=new Date(2027,Math.floor(day/100)-1,day%100).toLocaleDateString("ru",{day:"numeric",month:"long"});
    return `<strong>${duration(ms)}</strong><p>Прослушиваний · ${plays}<br>Разных треков · ${tracks.size}<br>Дней с музыкой · ${days.size}</p>
      <p>Самый музыкальный день — ${date}, ${duration(best)}</p>
      <h3>Треки на повторе</h3>${list([...tracks.values()].sort((a,b)=>b.plays-a.plays||b.ms-a.ms).slice(0,5).map(t=>esc(t.title)+" · "+t.plays+"×<br><small>"+esc(t.artist)+"</small>"))}
      ${artists.size?"<h3>Любимые исполнители</h3>"+list(top(artists).map(([name,n])=>esc(name)+" · "+duration(n))):""}`;
  }
  const cloudKey=id=>"wave.year2027.cloud."+id;
  function active(id){
    try{return id!=="guest" && id===owner() && localStorage.getItem(cloudKey(id))==="1";}
    catch{return false;}
  }
  async function identity(id){
    let uuid;
    await transaction("readwrite",store=>{
      const key="device:"+id, req=store.get(key);
      req.onsuccess=()=>{
        uuid=req.result;
        if(!uuid){
          const bytes=crypto.getRandomValues(new Uint8Array(16));
          bytes[6]=(bytes[6]&15)|64; bytes[8]=(bytes[8]&63)|128;
          uuid=Array.from(bytes,(n,i)=>([4,6,8,10].includes(i)?"-":"")+n.toString(16).padStart(2,"0")).join("");
          store.put(uuid,key);
        }
      };
    });
    return uuid;
  }
  const busy=new Map();
  let timer;
  function schedule(id){
    if(!active(id)||timer)return;
    timer=setTimeout(()=>{timer=null;if(active(owner()))sync(owner()).catch(()=>schedule(owner()));},60000);
  }
  function sync(id,action="sync"){
    const prev=busy.get(id)||Promise.resolve();
    const job=prev.catch(()=>{}).then(async()=>{
      if(owner()!==id || id==="guest")throw Error();
      const device=await identity(id);
      const allowed=()=>id===owner() && (action==="erase"||active(id));
      async function rpc(payload){
        if(!allowed())throw Error();
        const r=await api("social",{op:"year-2027",account:id.slice(5),payload:{device,...payload}});
        if(!allowed()||!r?.ok)throw Error(r?.error||"sync");
        return r;
      }
      if(action==="erase"){
        await rpc({action});
        return transaction("readwrite",s=>s.delete(range(id)));
      }
      if(!active(id))return [];
      const rows=await transaction("readonly",s=>s.getAll(range(id)));
      const dirty=rows.filter(r=>!r.sent);
      if(!dirty.length && Date.now()<reveal)return null;
      for(let i=0;i<dirty.length;i+=20){
        const batch=dirty.slice(i,i+20);
        await rpc({action:"push",items:batch.map(r=>({...r,ms:Math.round(r.ms)}))});
        await transaction("readwrite",store=>{
          for(const row of batch){
            const key=[id,row.day,row.key],req=store.get(key);
            req.onsuccess=()=>{
              if(req.result?.ms===row.ms && req.result.plays===row.plays)store.put({...row,sent:true},key);
            };
          }
        });
      }
      const others=[];
      if(action==="read" && Date.now()>=reveal){
        let cursor;
        for(;;){
          const {items}=await rpc({action:"pull",cursor});
          others.push(...items);
          if(items.length<100)break;
          const {device,day,key}=items[items.length-1];
          if(cursor?.device===device && cursor.day===day && cursor.key===key)throw Error();
          cursor={device,day,key};
        }
      }
      return others;
    }).finally(()=>{if(busy.get(id)===job)busy.delete(id);});
    busy.set(id,job);
    return job;
  }
  window.addEventListener("online",()=>schedule(owner()));
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)schedule(owner());});
  function mount(host) {
    if(!host)return;
    const id=owner();
    host.innerHTML=`<details><summary>Итоги 2027 <span>10 декабря 2027</span></summary>
      <div class="year-result"></div>
      <p>1 января — 9 декабря 2027 · ${id==="guest"?"Гостевой профиль":"Ваш аккаунт"}</p>
      <p>Сохраняются треки, исполнители, дни, время и число прослушиваний от 5 секунд.</p>
      ${id==="guest"?"<p>Гостевые итоги хранятся на устройстве.</p>":`<p>При включении эти данные, включая уже накопленные, отправятся в Supabase для объединения ваших устройств. Отключение остановит передачу.</p>
      <button type="button" class="btn year-cloud"></button><button type="button" class="btn year-refresh">Синхронизировать</button><p class="year-state" role="status"></p>` }
      <button type="button" class="btn year-switch"></button>
      <button type="button" class="btn year-clear">Удалить статистику года</button></details>`;
    const result=host.querySelector(".year-result"), toggle=host.querySelector(".year-switch");
    const cloud=host.querySelector(".year-cloud"), status=host.querySelector(".year-state"), refresh=host.querySelector(".year-refresh");
    let sequence=0;
    if(cloud){
      cloud.onclick=()=>{
        if(!valid())return;
        try{localStorage.setItem(cloudKey(id),active(id)?"0":"1");render();}
        catch{status.textContent="Настройка не сохранена";}
      };
      refresh.onclick=()=>render();
    }
    schedule(id);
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
        let others=[];
        if(cloud){
          cloud.textContent=active(id)?"Отключить облако":"Включить облако";
          refresh.hidden=!active(id);
          status.textContent=active(id)?"Синхронизация…":"Только на устройстве";
          if(active(id)){
            refresh.disabled=true;
            try{
              const response=await sync(id,"read");
              others=response||[];
              if(seq===sequence && active(id))status.textContent=response!==null?"Синхронизировано":
                Date.now()<start?"Облако включено. Синхронизация начнётся 1 января 2027 года.":"Нет новых данных для отправки.";
            }catch(error){
              if(seq===sequence && active(id)){
                const msg=String(error?.message||error);
                status.textContent=/401|jwt|auth|account mismatch|войдите|авторизац/i.test(msg)?
                  "Войдите в Wave повторно для синхронизации. Данные сохранены на устройстве.":
                  (navigator.onLine===false||/network|fetch|сеть|timeout/i.test(msg)?"Нет связи с сервером. ":"Синхронизация не удалась. ")+
                  "Показаны данные устройства. Повторим автоматически.";
              }
              schedule(id);
            }
            finally{if(seq===sequence)refresh.disabled=false;}
          }
        }
        const data=await transaction("readonly",store=>ready?store.getAll(range(id)):store.count(range(id)));
        if(!valid() || seq!==sequence)return;
        result.innerHTML=ready?summary(data.concat(others)):!enabled(id)?"Учёт отключён":Date.now()<start?"Начнём 1 января 2027":data?"Статистика сохраняется":"Слушайте музыку, чтобы увидеть свои итоги";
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
      if(!valid()||!await waveConfirm(active(id)?"Удалить итоги этого устройства из облака и с телефона?":"Удалить итоги 2027 на этом устройстве? Облачная копия, если она есть, останется.",{ok:"Удалить",danger:true})||!valid())return;
      session=null;
      ++sequence;
      try{
        if(active(id))await sync(id,"erase");
        else await transaction("readwrite",store=>{store.delete("device:"+id);store.delete(range(id));});
        failed=false;if(valid() && !session)begin(S.current,S.stream);render();}
      catch{result.textContent="Не удалось удалить данные. Проверьте подключение.";if(valid()&&!session)begin(S.current,S.stream);}
    };
    render();
  }
  window.addEventListener("pagehide",flush);
  document.addEventListener("visibilitychange",flush);
  return {begin,progress,flush,baseline,mount};
})();
