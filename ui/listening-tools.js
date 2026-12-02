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
  document.addEventListener("click",e=>{
    if(e.target.closest("[data-trip]"))trip();
    if(e.target.closest("[data-taste]"))taste();
  });
})();
