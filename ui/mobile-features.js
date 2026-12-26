"use strict";
(() => {
  const themes = {
    aurora: ["Северное сияние", "radial-gradient(ellipse at 80% 12%,#167362,transparent 54%),linear-gradient(155deg,#19283f,#231f38 58%,#0c1420)"],
    amber: ["Закат", "radial-gradient(ellipse at 18% 4%,#a14936,transparent 60%),linear-gradient(130deg,#754536,#331e36 64%,#161521)"],
    ocean: ["Глубина", "radial-gradient(ellipse at 75% 22%,#1b557e,transparent 57%),linear-gradient(160deg,#122f48,#101324 82%)"],
    violet: ["Сирень", "radial-gradient(ellipse at 12% 15%,#735390,transparent 52%),linear-gradient(142deg,#493b65,#29203b 65%,#161320)"]
  };
  const paperKey = "wave.wallpaper.v1", historyKey = "wave.recognized.v1";
  function paperStyle(id) {
    if(Object.prototype.hasOwnProperty.call(themes,id))return themes[id][1];
    if(/^https:\/\/w\.wallhaven\.cc\/full\/[a-z0-9/-]+\.(jpg|png|webp)$/i.test(id||"") || /^data:image\/jpeg;base64,[a-z0-9+/=]+$/i.test(id||""))
      return 'linear-gradient(#0004,#0009), url("'+id+'") center / cover';
    return "";
  }
  function applyPaper(id) {
    const root = document.documentElement;
    root.toggleAttribute("data-wallpaper", !!paperStyle(id));
    root.style.setProperty("--wave-paper", paperStyle(id) || "none");
  }
  // bridge.js has already restored the origin-independent local preferences.
  applyPaper(localStorage.getItem(paperKey));
  function sheet(title) {
    const wrap = document.createElement("div");
    wrap.className = "wf-sheet-wrap";
    wrap.innerHTML = '<section role="dialog" aria-modal="true" class="wf-sheet"><header><h2></h2><button type="button" aria-label="Закрыть">✕</button></header><div class="wf-fields"></div></section>';
    wrap.querySelector("h2").textContent = title;
    const prior = document.activeElement;
    document.body.append(wrap);
    const stop = () => { wrap.dispatchEvent(new Event("dismiss"));wrap.remove(); document.removeEventListener("keydown", keys);prior?.focus?.(); };
    function keys(e) { if (e.key === "Escape") stop(); }
    wrap.querySelector("button").onclick = stop;
    wrap.onclick = e => { if (e.target === wrap) stop(); };
    document.addEventListener("keydown", keys);
    wrap.querySelector("button").focus();
    return {wrap, box:wrap.querySelector(".wf-fields"), stop};
  }
  function button(text, action, host) {
    const b = document.createElement("button");b.type="button";b.className="btn";b.textContent=text;b.onclick=action;host.append(b);return b;
  }
  function papers() {
    const {box,stop} = sheet("Обои Wave");
    const preview = document.createElement("div");preview.className="wf-preview";
    const cv = document.createElement("img");
    if (S.current?.cover) { cv.src=S.current.cover;cv.alt="";preview.append(cv); }
    const title = document.createElement("b");title.textContent=S.current?.title || "Предпросмотр плеера";preview.append(title);box.append(preview);
    const grid=document.createElement("div");grid.className="wf-swatches";box.append(grid);
    let chosen=localStorage.getItem(paperKey)||"";
    function select(id) {
      chosen=id;preview.style.background=paperStyle(id)||"#181818";
      for(const b of grid.children)b.setAttribute("aria-pressed",String(b.dataset.paper===id));
    }
    for(const [id,entry] of [["",["Без обоев","#181818"]],...Object.entries(themes)]) {
      const b=button(entry[0],()=>select(id),grid);b.dataset.paper=id;b.style.background=entry[1];
    }
    const browse=document.createElement("details");browse.innerHTML='<summary>Каталог Wallhaven</summary><input type="search" aria-label="Поиск обоев" placeholder="Например, ocean"><div class="wf-catalog"></div><p role="status"></p>';
    box.append(browse);
    const list=browse.querySelector(".wf-catalog"),msg=browse.querySelector("p"),query=browse.querySelector("input");
    let page=1,seq=0;
    const next=button("Ещё",()=>load(page+1),browse);next.hidden=true;
    async function load(index){
      const turn=++seq;
      if(index===1)list.replaceChildren();
      msg.textContent="Загружаю каталог…";next.hidden=true;
      try{
        const r=await api("wallpaper-catalog",{q:query.value.trim(),page:index});
        if(turn!==seq||!box.isConnected)return;
        page=index;
        for(const item of r.items){
          if(!paperStyle(item.url))continue;
          const b=button(item.resolution||item.name,()=>select(item.url),list),im=document.createElement("img");
          im.src=item.thumb;im.loading="lazy";im.alt="";b.prepend(im);b.dataset.paper=item.url;
        }
        msg.textContent=r.items.length?"":"Ничего не найдено";next.hidden=!r.more;
      }catch(e){if(turn===seq)msg.textContent=e.message;}
    }
    const categories=document.createElement("div");categories.className="wf-categories";
    for(const [label,term] of [["Природа","nature"],["Космос","space"],["Музыка","music"],["Все",""]])button(label,()=>{query.value=term;load(1);},categories);
    list.before(categories);
    browse.querySelector("summary").after(button("Искать",()=>load(1),browse));
    query.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();load(1);}};
    browse.ontoggle=()=>{if(browse.open&&!list.children.length)load(1);};
    const own=document.createElement("input");own.type="file";own.accept="image/*";own.hidden=true;box.append(own);
    button("Фото с телефона",()=>own.click(),box);
    own.onchange=async()=>{
      const file=own.files[0];if(!file)return;
      const url=URL.createObjectURL(file),im=new Image();
      try{im.src=url;await im.decode();
        const scale=Math.min(1,1100/Math.max(im.width,im.height)),canvas=document.createElement("canvas");
        canvas.width=Math.max(1,Math.round(im.width*scale));canvas.height=Math.max(1,Math.round(im.height*scale));
        canvas.getContext("2d").drawImage(im,0,0,canvas.width,canvas.height);
        const data=canvas.toDataURL("image/jpeg",.7);
        if(data.length>950000)throw Error("Выберите изображение меньшего размера");select(data);
      }catch(e){toast(e.message);}finally{URL.revokeObjectURL(url);}
    };
    select(chosen);button("Применить",()=>{try{localStorage.setItem(paperKey,chosen);applyPaper(chosen);stop();}catch{toast("Не удалось сохранить фон");}},box);
  }
  function history() {
    try {const rows=JSON.parse(localStorage.getItem(historyKey));return Array.isArray(rows)?rows.filter(r=>typeof r?.title==="string").slice(0,40):[];} catch {return [];}
  }
  function remember(match) {
    const rows=history().filter(r=>r.title!==match.title || r.artist!==match.artist);
    localStorage.setItem(historyKey,JSON.stringify([match,...rows].slice(0,40)));
  }
  function norm(s) {return String(s||"").normalize("NFKC").toLowerCase().trim();}

  // Decode the platform recorder's M4A/WebM locally, then fingerprint mono PCM off the UI thread.
  async function fingerprint(blob, signal) {
    const ctx = new AudioContext();
    let buf;
    try { buf = await ctx.decodeAudioData(await blob.arrayBuffer()); }
    finally { await ctx.close(); }
    if (signal.aborted) return;
    if (buf.duration < 3) throw Error("Дайте Wave послушать хотя бы три секунды");
    const rate=16000, frames=Math.min(rate*12,Math.floor(buf.duration*rate));
    const off=new OfflineAudioContext(1,frames,rate), src=off.createBufferSource();
    src.buffer=buf;src.connect(off.destination);src.start();
    const samples=(await off.startRendering()).getChannelData(0);
    if(signal.aborted)return;
    const wav=new ArrayBuffer(44+frames*2), dv=new DataView(wav);
    function tag(i,s){for(let j=0;j<s.length;j++)dv.setUint8(i+j,s.charCodeAt(j));}
    tag(0,"RIFF");tag(8,"WAVEfmt ");tag(36,"data");
    for(const [i,n] of [[4,36+frames*2],[16,16],[24,rate],[28,rate*2],[40,frames*2]])dv.setUint32(i,n,true);
    for(const [i,n] of [[20,1],[22,1],[32,2],[34,16]])dv.setUint16(i,n,true);
    for(let i=0;i<frames;i++)dv.setInt16(44+2*i,Math.max(-1,Math.min(1,samples[i]))*32767,true);
    const signatures=await new Promise(resolve=>{
      const w=new Worker("wave-fingerprint.js?v=50166");
      const done=v=>{clearTimeout(timer);w.terminate();signal.removeEventListener("abort",abort);resolve(v);};
      const abort=()=>done([]);
      const timer=setTimeout(abort,12000);
      signal.addEventListener("abort",abort,{once:true});
      w.onmessage=e=>done(e.data);w.onerror=abort;
      w.postMessage(wav,[wav]);
    });
    if(signal.aborted)return;
    if(!signatures.length)throw Error("Не удалось распознать звук. Повторите запись");
    return api("recognition-shazam",signatures[0]);
  }
  async function recognition() {
    const {box,wrap,stop}=sheet("Что играет?");
    let job,stream=null,rec=null,timer=0,attempt=0;
    const release=()=>{clearTimeout(timer);stream?.getTracks().forEach(t=>t.stop());stream=null;};
    function cancel(){job?.abort();++attempt;if(rec?.state==="recording")rec.stop();release();}
    wrap.addEventListener("dismiss",cancel);
    const visibility=()=>{if(document.hidden && stream){cancel();finish.hidden=true;status.textContent="Запись остановлена";start.disabled=false;}};
    document.addEventListener("visibilitychange",visibility);
    wrap.addEventListener("dismiss",()=>document.removeEventListener("visibilitychange",visibility));
    box.innerHTML='<p>Shazam получает только звуковой отпечаток. Микрофон включается по нажатию на срок до 12 секунд.</p><details><summary>Другой сервис · AudD</summary><label><input type="checkbox" class="use-audd"> Использовать AudD и отправлять ему запись</label><input type="password" autocomplete="off" aria-label="Ключ AudD" placeholder="API-ключ AudD"></details><div class="wf-actions"></div><p role="status"></p><div class="wf-results"></div>';
    const details=box.querySelector("details"),key=box.querySelector("input[type=password]"),useAudD=box.querySelector(".use-audd"),status=box.querySelector('[role=status]'),actions=box.querySelector(".wf-actions"),results=box.querySelector(".wf-results");
    let configured=false;
    async function save(value){try{configured=await api("recognition-key",{key:value});key.value="";details.open=!configured;status.textContent=configured?"Ключ сохранён":"Ключ удалён";}catch(e){status.textContent=e.message;}}
    button("Сохранить",()=>save(key.value.trim()),details);button("Удалить ключ",()=>save(""),details);
    function show(match) {
      const id=JSON.stringify([match.title,match.artist]);
      for(const entry of results.children)if(entry.dataset.record===id){entry.remove();break;}
      const row=document.createElement("div");row.dataset.record=id;row.className="wf-result";const label=document.createElement("strong");
      label.textContent=[match.artist,match.title].filter(Boolean).join(" — ");row.append(label);
      button("Найти в Wave",()=>{stop();go("search:"+encodeURIComponent([match.artist,match.title].filter(Boolean).join(" ")));},row);
      results.prepend(row);
      return row;
    }
    async function resolve(match,row){
      try {
        const response=await api("search",{q:match.artist+" "+match.title});
        const track=response?.tracks?.find(t=>norm(t.title)===norm(match.title)&&norm(t.artist)===norm(match.artist));
        if(!track || !row.isConnected)return;
        button("Слушать",()=>{stop();playList([track],0,{go:"search"});},row);
        button("В плейлист",()=>{
          const pick=sheet("Добавить в плейлист");button("Новый плейлист",()=>{pick.stop();stop();newPlaylistDialog([track]);},pick.box);
          for(const pl of S.playlists)button(pl.title,async e=>{e.currentTarget.disabled=true;try{await api("playlist-add",{id:pl.id,tracks:[track]});await reloadLib();pick.stop();toast("Трек добавлен");}catch(err){toast(err.message);pick.stop();}},pick.box);
        },row);
      }catch{}
    }
    for(const match of history().reverse())show(match);
    const start=button("Слушать микрофон",async()=>{
      const audd=useAudD.checked;
      if(audd&&!configured){details.open=true;key.focus();status.textContent="Сначала сохраните личный ключ AudD";return;}
      const turn=++attempt;start.disabled=true;job=new AbortController();
      try{
        if(!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)throw Error("Запись в этом WebView недоступна");
        if(typeof audio!=="undefined" && !audio.paused)audio.pause();
        const acquired=await navigator.mediaDevices.getUserMedia({audio:true});
        if(turn!==attempt||!wrap.isConnected||document.hidden){acquired.getTracks().forEach(t=>t.stop());if(turn===attempt)start.disabled=false;return;}
        stream=acquired;rec=new MediaRecorder(stream);const parts=[];
        rec.ondataavailable=e=>{if(e.data.size)parts.push(e.data);};
        rec.onerror=()=>{cancel();finish.hidden=true;start.disabled=false;status.textContent="Не удалось записать звук";};
        rec.onstop=async()=>{
          if(turn!==attempt)return;
          release();finish.hidden=true;status.textContent="Ищу совпадение…";
          try{
            const blob=new Blob(parts,{type:rec.mimeType});
            if(!blob.size||blob.size>1400000)throw Error("Не удалось получить короткий фрагмент");
            let match;
            if(!audd)match=await fingerprint(blob,job.signal);
            else {
            const encoded=await new Promise((ok,fail)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result.split(",")[1]);reader.onerror=fail;reader.readAsDataURL(blob);});
            if(turn!==attempt)return;
            match=await api("recognition-match",{audio:encoded});
            }
            if(turn!==attempt)return;
            status.textContent=match?"Трек найден":"Совпадения нет. Попробуйте припев.";
            if(match){remember(match);resolve(match,show(match));}
          }catch(e){if(turn===attempt)status.textContent=e.message;}
          finally{if(turn===attempt)start.disabled=false;}
        };
        rec.start();status.textContent="Слушаю…";finish.hidden=false;timer=setTimeout(()=>{if(rec.state==="recording")rec.stop();},12000);
      }catch(e){if(turn===attempt){release();status.textContent=e.name==="NotAllowedError"?"Откройте доступ Wave к микрофону в настройках телефона":e.message;start.disabled=false;}}
    },actions);
    const finish=button("Закончить запись",()=>{if(rec?.state==="recording")rec.stop();},actions);finish.hidden=true;
    try{configured=await api("recognition-status");}catch(e){status.textContent=e.message;}
  }
  document.addEventListener("click",e=>{
    if(e.target.closest("[data-recognize]"))recognition();
    if(e.target.closest("[data-wallpapers]"))papers();
  });
})();
