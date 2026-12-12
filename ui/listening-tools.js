"use strict";
(() => {
  let tripRunning=false;
  function show(title,html,bind){
    dialog('<h2>'+esc(title)+'</h2>'+html+'<button class="btn" data-close>Закрыть</button>',bind);
  }
  async function trip(){
    const tracks=[...new Map([...S.likes,...S.history].filter(t=>t.duration>0&&!t.pod).map(t=>[t.id,t])).values()];
    show("Музыка в дорогу",'<p>Подборка из понравившихся и недавно прослушанных треков. Загрузка использует текущее подключение.</p><label>Длительность, минуты <input id="trip-minutes" type="number" min="15" max="600" value="120"></label><label>Лимит аудио, МБ <input id="trip-mb" type="number" min="10" max="4096" value="300"></label><button class="btn" id="trip-start">Скачать подборку</button><button class="btn" id="trip-stop" hidden>Остановить после текущего трека</button><p role="status" id="trip-status"></p>',d=>{
      const start=d.querySelector("#trip-start"),stop=d.querySelector("#trip-stop"),status=d.querySelector("#trip-status");
      let cancelled=false;
      d.addEventListener("close",()=>{cancelled=true;},{once:true});
      stop.onclick=()=>{cancelled=true;stop.disabled=true;};
      start.onclick=async()=>{
        if(tripRunning){status.textContent="Другая подборка уже загружается";return;}
        const minutes=Number(d.querySelector("#trip-minutes").value);
        if(!Number.isFinite(minutes)||minutes<15||minutes>600){status.textContent="Укажите от 15 до 600 минут";return;}
        const megabytes=Number(d.querySelector("#trip-mb").value);
        if(!Number.isInteger(megabytes)||megabytes<10||megabytes>4096){status.textContent="Допустимый лимит — от 10 до 4096 МБ";return;}
        const budget=megabytes*1024*1024;
        cancelled=false;stop.disabled=false;tripRunning=true;start.disabled=true;stop.hidden=false;
        let duration=0,count=0,failed=0,bytes=0;
        try{
          for(const track of tracks){
            if(cancelled||duration>=minutes*60||bytes>=budget)break;
            status.textContent="Скачиваю "+track.title+"…";
            try{
              const saved=await api("offline-save",{track,maxAudioBytes:budget-bytes});
              if(saved?.busy){failed++;continue;}
              bytes+=Number(saved.size)||0;
              duration+=track.duration;count++;
            }
            catch{failed++;}
          }
          status.textContent=(cancelled?"Остановлено. ":"")+"Сохранено "+count+" треков, "+Math.round(duration/60)+" мин, "+(bytes/1048576).toFixed(1)+" МБ нового аудио. Пропущено "+failed+". Треки доступны в «Скачанное».";
        }finally{tripRunning=false;start.disabled=false;stop.hidden=true;}
      };
    });
  }
  const diaryKey = "wave.taste.months.v1";
  function readDiary() {
    try { return JSON.parse(localStorage.getItem(diaryKey) || "{}") || {}; }
    catch { return {}; }
  }
  const monthKey = date => date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0");
  const monthName = date => date.toLocaleDateString("ru-RU", {month:"long", year:"numeric"});

  window.WaveTaste = {record(track, seconds) {
    const data = readDiary(), key = monthKey(new Date());
    const month = Object.assign(Object.create(null), data[key]);
    const names = track.artists?.length ? track.artists.map(a => a.name) : [track.artist || "Неизвестный исполнитель"];
    for (const name of new Set(names.filter(Boolean).slice(0, 4))) {
      const label = String(name).slice(0, 160);
      month[label] = (Number(month[label]) || 0) + seconds;
    }
    data[key] = Object.fromEntries(Object.entries(month).sort((a,b) => b[1] - a[1]).slice(0, 200));
    for (const old of Object.keys(data).sort().slice(0, -24)) delete data[old];
    try { localStorage.setItem(diaryKey, JSON.stringify(data)); } catch {}
  }};

  function taste() {
    flushListen();
    const data = readDiary(), now = new Date();
    const months = Array.from({length:24}, (_,i) => new Date(now.getFullYear(), now.getMonth() - i, 1));
    show("Как менялся мой вкус", '<div class="wf-taste"><label>Месяц<select id="taste-month">' +
      months.map(m => '<option value="' + monthKey(m) + '">' + esc(monthName(m)) + '</option>').join("") +
      '</select></label><div id="taste-results"></div></div>', d => {
      d.classList.add("wf-taste-dialog");
      const select = d.querySelector("select"), results = d.querySelector("#taste-results");
      const render = () => {
        const key = select.value, i = months.findIndex(m => monthKey(m) === key);
        const previous = months[i+1], old = previous && data[monthKey(previous)];
        const rows = Object.entries(data[key] || {}).sort((a,b) => b[1]-a[1]).slice(0,15);
        results.innerHTML = rows.length ? '<ol>' + rows.map(([name,sec]) => {
          const time = sec < 60 ? "меньше минуты" : Math.floor(sec/60) + " мин";
          const delta = old && Object.hasOwn(old, name) ? Math.round((sec-old[name])/60) : null;
          return '<li><b>' + esc(name) + '</b><span>' + time + (delta ? ' · ' + (delta>0?'+':'') + delta + ' мин к прошлому месяцу' : '') + '</span></li>';
        }).join("") + '</ol>' : '<p>За этот месяц пока нет статистики. Wave собирает её во время прослушивания.</p>';
      };
      select.onchange = render;
      render();
    });
  }
  const rediscoveryKey = "wave.rediscovery.v1";
  const day = 86400000;
  const rediscoveryAge = 30 * day;
  const catalogTrack = /^(ym|sp|sc|au|yt):[a-z0-9_:-]{1,160}$/i;

  function readRediscovery() {
    try {
      const saved = JSON.parse(localStorage.getItem(rediscoveryKey) || "[]");
      return Array.isArray(saved) ? saved : [];
    } catch { return []; }
  }

  window.WaveRediscovery = {
    record(track, seconds) {
      if (!catalogTrack.test(track.id) || !track.title || track.pod || seconds <= 0) return;
      const previous = readRediscovery();
      const last = previous.find(entry => entry.track?.id === track.id);
      const played = Math.min(86400,(Number(last?.played) || 0) + seconds);
      const cover = /^https:\/\//.test(track.cover || "") ? track.cover.slice(0,320) : null;
      const entry = {
        track: {id:track.id, source:track.source, title:String(track.title).slice(0,160),
          artist:String(track.artist || "").slice(0,160), duration:Number(track.duration) || 0, cover},
        played, lastPlayed:Date.now()
      };
      const retained = [entry, ...previous.filter(item => item.track?.id !== track.id)].slice(0, 900);
      try { localStorage.setItem(rediscoveryKey, JSON.stringify(retained)); } catch {}
    },
    clear() {
      localStorage.removeItem(rediscoveryKey);
    }
  };

  function rediscover() {
    flushListen();
    const now = Date.now(), liked = new Set(S.likes.map(t => t.id));
    const tracks = readRediscovery().filter(({track, played, lastPlayed}) =>
      catalogTrack.test(track?.id || "") && now - lastPlayed >= rediscoveryAge &&
      (played >= 90 || liked.has(track.id)))
      .sort((a,b) => Number(liked.has(b.track.id)) - Number(liked.has(a.track.id)) ||
        b.played - a.played || a.lastPlayed - b.lastPlayed)
      .slice(0, 20).map(entry => entry.track);
    if (!tracks.length) {
      show("Вернулось в наушники", '<p>Здесь появятся любимые или часто прослушанные треки, если ты не включал их 30 дней. Wave запоминает даты с этого обновления.</p>');
      return;
    }
    show("Вернулось в наушники", `<button class="btn acc" data-returned-play="0">Слушать подборку</button>
      <ol class="wf-returned-list">${tracks.map((t,i) => `<li><button class="btn" data-returned-play="${i}"><b>${esc(t.title)}</b><small>${esc(t.artist)}</small></button></li>`).join("")}</ol>`, d => {
      for (const button of d.querySelectorAll("[data-returned-play]")) button.onclick = () => {
        if (window.WaveSocial && !window.WaveSocial.canPlay()) return;
        d.close();
        playList(tracks, Number(button.dataset.returnedPlay), {title:"Вернулось в наушники", go:"history"});
      };
    });
  }
  document.addEventListener("click",e=>{
    if(e.target.closest("[data-trip]"))trip();
    if(e.target.closest("[data-taste]"))taste();
    if(e.target.closest("[data-returned]"))rediscover();
  });
})();
