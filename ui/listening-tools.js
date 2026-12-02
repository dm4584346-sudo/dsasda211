"use strict";
(() => {
  let tripRunning=false;
  function show(title,html,bind){
    dialog('<h2>'+esc(title)+'</h2>'+html+'<button class="btn" data-close>Закрыть</button>',bind);
  }
  async function trip(){
    const tracks=[...new Map([...S.likes,...S.history].filter(t=>t.duration>0&&!t.pod).map(t=>[t.id,t])).values()];
    show("Музыка в дорогу",'<p>Подборка из понравившихся и недавно прослушанных треков. Загрузка использует текущее подключение.</p><label>Длительность, минуты <input id="trip-minutes" type="number" min="15" max="600" value="120"></label><button class="btn" id="trip-start">Скачать подборку</button><button class="btn" id="trip-stop" hidden>Остановить после текущего трека</button><p role="status" id="trip-status"></p>',d=>{
      const start=d.querySelector("#trip-start"),stop=d.querySelector("#trip-stop"),status=d.querySelector("#trip-status");
      let cancelled=false;
      d.addEventListener("close",()=>{cancelled=true;},{once:true});
      stop.onclick=()=>{cancelled=true;stop.disabled=true;};
      start.onclick=async()=>{
        if(tripRunning){status.textContent="Другая подборка уже загружается";return;}
        const minutes=Number(d.querySelector("#trip-minutes").value);
        if(!Number.isFinite(minutes)||minutes<15||minutes>600){status.textContent="Укажите от 15 до 600 минут";return;}
        tripRunning=true;start.disabled=true;stop.hidden=false;
        let duration=0,count=0,failed=0;
        try{
          for(const track of tracks){
            if(cancelled||duration>=minutes*60)break;
            status.textContent="Скачиваю "+track.title+"…";
            try{await api("offline-save",{track});duration+=track.duration;count++;}
            catch{failed++;}
          }
          status.textContent=(cancelled?"Остановлено. ":"")+"Сохранено "+count+" треков, "+Math.round(duration/60)+" мин. Ошибок загрузки "+failed+". Треки доступны в «Скачанное».";
        }finally{tripRunning=false;start.disabled=false;stop.hidden=true;}
      };
    });
  }
  function taste(){
    const data=readDiary(),months=Object.keys(data).sort().reverse();
    show("Как менялся мой вкус",'<p>Статистика собирается на этом устройстве с момента установки обновления.</p><label>Месяц <select id="taste-month">'+months.map(m=>'<option>'+esc(m)+'</option>').join("")+'</select></label><div id="taste-results"></div>',d=>{
      const select=d.querySelector("select"),results=d.querySelector("#taste-results");
      const render=()=>{
        const month=select.value,rows=Object.entries(data[month]||{}).sort((a,b)=>b[1]-a[1]).slice(0,15);
        const previous=months[months.indexOf(month)+1],old=data[previous]||{};
        results.innerHTML=rows.length?'<p>Сравнение с '+esc(previous||"первым месяцем наблюдений")+'</p>'+rows.map(([name,sec])=>'<p><b>'+esc(name)+'</b> · '+Math.round(sec/60)+' мин'+(previous?' · '+(old[name]?((sec>=old[name]?"+":"")+Math.round((sec-old[name])/60)+" мин"):"новый в этом месяце"):"")+'</p>').join(""):'<p>Пока мало данных. Включи музыку — время прослушивания начнёт накапливаться.</p>';
      };select.onchange=render;render();
    });
  }
  const diaryKey="wave.taste.months.v1";
  function readDiary(){try{const d=JSON.parse(localStorage.getItem(diaryKey)||"{}");return d&&typeof d==="object"&&!Array.isArray(d)?d:{};}catch{return {};}}
  let lastTime=null,lastTrack=null,lastClock=0,pending=0,artist="";
  function flush(){
    if(pending<1||!artist)return;
    const date=new Date(),month=date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0"),d=readDiary();
    if(!d[month])d[month]={};
    const safeArtist=artist.slice(0,200);
    if(["__proto__","constructor","prototype"].includes(safeArtist))return;
    d[month][safeArtist]=(Number(d[month][safeArtist])||0)+pending;
    for(const key of Object.keys(d).sort().slice(0,-24))delete d[key];
    try{localStorage.setItem(diaryKey,JSON.stringify(d));pending=0;}catch{}
  }
  document.addEventListener("timeupdate",e=>{
    if(e.target!==audio)return;
    const now=performance.now(),time=audio.currentTime,track=S.current;
    if(lastTrack!==track?.id){flush();lastTime=null;lastTrack=track?.id;artist=track?.artist||"Неизвестный исполнитель";}
    const delta=time-lastTime,wall=(now-lastClock)/1000;
    if(lastTime!==null&&!audio.paused&&delta>0&&delta<10&&wall>0&&wall<10&&Math.abs(delta-wall*audio.playbackRate)<2)pending+=wall;
    lastTime=time;lastClock=now;if(pending>=20)flush();
  },true);
  document.addEventListener("pause",flush,true);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)flush();});
  addEventListener("pagehide",flush);
  document.addEventListener("click",e=>{
    if(e.target.closest("[data-trip]"))trip();
    if(e.target.closest("[data-taste]"))taste();
  });
})();
