"use strict";
(() => {
  function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem("wave."+key) || "null") ?? fallback; }
    catch { return fallback; }
  }
  function save(key, value) {
    localStorage.setItem("wave."+key, JSON.stringify(value));
  }
  function sheet(title, body, bind) {
    dialog('<div class="wf-music-dialog"><h2>'+esc(title)+'</h2>'+body+
      '<button class="btn" data-close>Закрыть</button></div>', bind);
  }
  const normalized = value => String(value || "").toLowerCase().replace(/ё/g,"е")
    .replace(/[^\p{L}\p{N}]+/gu," ").trim();
  const muteKey = "snoozedSongs.v1";
  let snoozed = read(muteKey,{});
  function notToday(track) {
    sheet("Не сегодня",'<p>'+esc(track.title)+'</p><button class="btn" data-days="7">На неделю</button><button class="btn" data-days="30">На месяц</button><button class="btn" data-days="0">Снова рекомендовать</button>', d => {
      for (const button of d.querySelectorAll("[data-days]")) button.onclick = () => {
        const key=songKey(track), days=Number(button.dataset.days);
        snoozed=Object.fromEntries(Object.entries(snoozed).filter(([,until])=>until>Date.now()));
        if (days) snoozed[key]=Date.now()+days*86400000;
        else delete snoozed[key];
        save(muteKey,Object.fromEntries(Object.entries(snoozed).slice(-600)));
        if (S.wave && days) {
          S.queue.splice(S.index+1,S.queue.length,...S.queue.slice(S.index+1).filter(t=>songKey(t)!==key));
          dropPending();renderQueue();prefetchNext();
        }
        d.close();
        toast(days?"Скрыт из «Моей волны» на "+days+" дн.":"Трек снова доступен для рекомендаций");
      };
    });
  }

  let undoTimer, undoButton;
  function showUndo(text, action) {
    clearTimeout(undoTimer);undoButton?.remove();
    const box=document.createElement("div");
    box.className="wf-undo";box.setAttribute("role","status");
    const button=document.createElement("button");button.type="button";button.className="btn";button.textContent="Вернуть";
    box.append(document.createTextNode(text),button);document.body.append(box);undoButton=box;
    button.onclick=async()=>{clearTimeout(undoTimer);box.remove();try{await action();}catch(e){toast(e.message);}};
    undoTimer=setTimeout(()=>box.remove(),8000);
  }
  function snapshotQueue() {
    if (!S.current || !S.queue.length || !S.queue[S.index]) return null;
    return {queue:S.queue.slice(), index:S.index, time:audio.currentTime, ctx:S.ctx, wave:S.wave, opts:S.waveOpts, paused:audio.paused};
  }
  function undoQueue(old, newQueue) {
    if (!old || old.queue.length===1 && old.queue[0]?.id===newQueue[0]?.id) return;
    showUndo("Очередь заменена",()=>{
      if (S.queue!==newQueue || (window.WaveSocial&&!window.WaveSocial.canPlay())) return;
      S.queue=old.queue;S.lists.q=S.queue;S.ctx=old.ctx;S.wave=old.wave;S.waveOpts=old.opts;
      S.startAt={id:old.queue[old.index].id,t:old.time,paused:old.paused};
      return playAt(old.index);
    });
  }
  async function removeTrack(playlist, track) {
    try {
    const removed=await api("playlist-remove-track",{id:playlist,track:track.id,undo:true});
    await reloadLib();
    if(S.route==="playlist:"+playlist)reroute();
    if(removed?.undoToken) showUndo("Трек удалён",async()=>{
      await api("playlist-undo-remove",{token:removed.undoToken});
      await reloadLib();
      if(S.route==="playlist:"+playlist)reroute();
    });
    } catch (error) { toast(error.message); }
  }

  const albumKey="albumProgress.v1";
  const albumStates=[["later","Хочу послушать"],["active","Слушаю"],["done","Дослушал"]];
  function albumStatus(album, mode, index=0, time=0) {
    const albums=read(albumKey,{});
    albums[album.id]={...album,mode,index,time,at:Date.now()};
    save(albumKey,Object.fromEntries(Object.entries(albums).sort((a,b)=>b[1].at-a[1].at).slice(0,250)));
  }
  function orderedAlbum(album, tracks, from=0, time=0) {
    if (window.WaveSocial && !window.WaveSocial.canPlay()) return;
    if (!tracks[from]) return;
    albumStatus(album,"active",from,time);
    S.startAt={id:tracks[from].id,t:time};
    playList(tracks,from,{go:"rplaylist:"+album.id,title:album.title,orderedAlbum:album});
  }
  function albumControls(album, tracks) {
    const host=document.createElement("div");host.className="wf-album-actions";
    $("#lt")?.before(host);
    const paint=()=>{
      const entry=read(albumKey,{})[album.id];
      host.innerHTML='<button class="btn" data-album-start>'+ (entry?.mode==="active"?"Продолжить альбом":"Слушать альбом по порядку")+
        '</button><label>Статус <select aria-label="Статус альбома"><option value="">Не отмечен</option>'+
        albumStates.map(([value,label])=>'<option value="'+value+'">'+label+'</option>').join("")+'</select></label>';
      const status=host.querySelector("select");status.value=entry?.mode||"";
      status.onchange=()=>{
        if (status.value) albumStatus(album,status.value,entry?.index,entry?.time);
        else {const all=read(albumKey,{});delete all[album.id];save(albumKey,all);}
        paint();
      };
      host.querySelector("button").onclick=()=>orderedAlbum(album,tracks,entry?.mode==="active"?Math.min(entry.index,tracks.length-1):0,entry?.mode==="active"?entry.time:0);
    };
    paint();
  }
  function albumTick(done=false) {
    const album=S.ctx?.orderedAlbum;
    if (!album || !S.current || S.index<0) return;
    const time=done?0:Math.floor(audio.currentTime||0), last=done&&S.index===S.queue.length-1;
    const saved=read(albumKey,{})[album.id];
    if(!done && saved?.mode==="done" && audio.ended)return;
    albumStatus(album,last?"done":"active",done&&!last?S.index+1:S.index,time);
  }
  function albumsView() {
    const entries=Object.values(read(albumKey,{})).sort((a,b)=>b.at-a.at);
    sheet("Мои альбомы",entries.length?'<ol class="wf-returned-list">'+entries.map((album,i)=>
      '<li><button class="btn" data-album-open="'+i+'"><b>'+esc(album.title)+'</b><small>'+esc(albumStates.find(([key])=>key===album.mode)?.[1]||"")+(album.mode==="active"?" · трек "+(album.index+1):"")+'</small></button></li>').join("")+'</ol>':
      '<p>Поставь отметку на странице альбома, чтобы видеть его здесь.</p>', d=>{
      for(const b of d.querySelectorAll("[data-album-open]"))b.onclick=()=>{d.close();go("rplaylist:"+entries[Number(b.dataset.albumOpen)].id);};
    });
  }

  const subKey="artistSubscriptions.v1";
  function followArtist(artist) {
    const button=document.createElement("button");button.className="btn";button.type="button";
    $("#ap")?.parentElement?.append(button);
    const paint=()=>{
      const on=!!read(subKey,{})[artist.id];button.textContent=on?"Отписаться от релизов":"Подписаться на релизы";
      button.setAttribute("aria-pressed",String(on));
    };
    button.onclick=()=>{
      const subscriptions=read(subKey,{});
      if(subscriptions[artist.id])delete subscriptions[artist.id];
      else if(Object.keys(subscriptions).length<30)subscriptions[artist.id]={id:artist.id,name:artist.name};
      else {toast("Достигнут лимит в 30 подписок");return;}
      save(subKey,subscriptions);paint();
    };
    paint();
  }
  function releaseDate(album) {
    const value=album.releaseDate || album.released || album.date || album.year;
    return /^\d{4}(?:-\d\d(?:-\d\d)?)?$/.test(String(value||"")) ? Date.parse(String(value)) : NaN;
  }
  function releases() {
    const artists=Object.values(read(subKey,{}));
    sheet("Релизы подписок",artists.length?'<p role="status">Загружаем релизы…</p><div class="wf-returned-list"></div>':
      '<p>Подпишись на релизы со страницы исполнителя.</p>', async d=>{
      if(!artists.length)return;
      const list=d.querySelector(".wf-returned-list"),status=d.querySelector("[role=status]");
      let items=[],failures=0,cursor=0;
      await Promise.all(Array.from({length:Math.min(3,artists.length)},async()=>{
        for(let i=cursor++;i<artists.length&&list.isConnected&&d.open;i=cursor++){
          const artist=artists[i];
          try{
            const r=await api("artist",artist);
            items.push(...(r.albums||[]).filter(a=>a.id).map(a=>({...a,artist:artist.name})));
          }catch{failures++;}
        }
      }));
      if(!list.isConnected||!d.open)return;
      items=[...new Map(items.map(a=>[a.id,a])).values()].sort((a,b)=>(releaseDate(b)||0)-(releaseDate(a)||0)).slice(0,50);
      status.textContent=(items.length?"Последние доступные релизы":"Релизы пока не найдены")+(failures?" · не удалось загрузить: "+failures:"");
      items.forEach(album=>{
        const button=document.createElement("button");button.className="btn";button.textContent=album.artist+" — "+album.title;
        button.onclick=()=>{d.close();go("rplaylist:"+album.id);};list.append(button);
      });
    });
  }

  const lyricKey="lyricIndex.v2";
  function indexLyrics(track, result) {
    if (!track?.id || !result?.lines?.length) return;
    const known=read(lyricKey,[]);
    const chunks=result.lines.map(item=>normalized(item.text)).filter(Boolean);
    const row={track:{id:track.id,title:track.title,artist:track.artist,source:track.source,duration:track.duration},
      text:chunks.join(" ").slice(0,4600)};
    try {save(lyricKey,[row,...known.filter(item=>item.track.id!==track.id)].slice(0,75));} catch {}
  }
  function lyricSearch() {
    sheet("Поиск по тексту песни",'<p>Wave ищет в текстах, которые уже загружались на этом iPhone.</p><input type="search" placeholder="Напиши строчку из песни" aria-label="Строчка песни"><div class="wf-returned-list"></div>',d=>{
      const q=d.querySelector("input"), list=d.querySelector(".wf-returned-list");
      q.oninput=()=>{
        list.replaceChildren();const text=normalized(q.value);
        if(text.length<4)return;
        const matches=read(lyricKey,[]).filter(row=>(" "+row.text+" ").includes(" "+text+" "));
        if(!matches.length){list.textContent="Совпадений нет";return;}
        for(const {track} of matches.slice(0,20)){
          const button=document.createElement("button");button.className="btn";button.textContent=track.title+" — "+track.artist;
          button.onclick=()=>{if(window.WaveSocial&&!window.WaveSocial.canPlay())return;d.close();playList([track],0);};list.append(button);
        }
      };
    });
  }
  const normalization = () => read("normalize.v1",false)===true;
  window.WaveCollection = {normalization,notToday, allowed:t=>!((snoozed[songKey(t)]||0)>Date.now()), snapshotQueue,undoQueue,removeTrack,albumControls,albumTick,followArtist,indexLyrics};
  document.addEventListener("click", event=>{
    if(event.target.closest("[data-lyric-search]"))lyricSearch();
    if(event.target.closest("[data-release-feed]"))releases();
    if(event.target.closest("[data-my-albums]"))albumsView();
    if(event.target.closest("[data-normalize]")){
      const enabled=!normalization();save("normalize.v1",enabled);syncNativeEq();
      toast(enabled?"Выравнивание включено для файловых треков":"Выравнивание выключено");
    }
  });
})();
