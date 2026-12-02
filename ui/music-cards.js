"use strict";
(() => {
  function cardDialog(){
    const t=S.current;
    dialog('<h2>Музыкальная открытка</h2><p>Открытка хранит название песни, подпись и позицию начала. Получатель открывает файл через этот же экран Wave.</p><input type="file" id="card-file" accept=".wavecard,application/json"><hr>'+(t?'<p>'+esc(t.artist+" — "+t.title)+'</p><label>Начало, секунды <input id="card-time" type="number" min="0" value="'+Math.floor(audio.currentTime||0)+'"></label><label>Подпись <input id="card-note" maxlength="240"></label><button class="btn" id="card-export">Поделиться файлом</button>':'<p>Включи песню, чтобы создать открытку.</p>')+'<p role="status" id="card-status"></p><div id="card-result"></div><button class="btn" data-close>Закрыть</button>',d=>{
      const status=d.querySelector("#card-status");
      const exp=d.querySelector("#card-export");
      if(exp)exp.onclick=async()=>{
        const start=Number(d.querySelector("#card-time").value);
        if(!Number.isFinite(start)||start<0||start>Math.max(t.duration||0,audio.duration||0)){status.textContent="Проверь позицию начала";return;}
        const value={format:"wavecard",version:1,title:t.title,artist:t.artist,start,note:d.querySelector("#card-note").value};
        const file=new File([JSON.stringify(value)],"music.wavecard",{type:"application/json"});
        try{
          if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:t.title});return;}
          const url=URL.createObjectURL(file),a=document.createElement("a");a.href=url;a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
          status.textContent="Файл подготовлен. Если WebView не сохраняет его, потребуется поддержка передачи файлов в оболочке.";
        }catch(e){if(e.name!=="AbortError")status.textContent=e.message;}
      };
      d.querySelector("#card-file").onchange=async e=>{
        const file=e.target.files[0];if(!file)return;
        try{
          if(file.size>10000)throw Error("Слишком большой файл открытки");
          const c=JSON.parse(await file.text());
          if(c.format!=="wavecard"||c.version!==1||typeof c.title!=="string"||typeof c.artist!=="string"||typeof c.note!=="string"||c.note.length>240||c.title.length>500||c.artist.length>500||!Number.isFinite(c.start)||c.start<0||c.start>86400)throw Error("Некорректная открытка");
          const box=d.querySelector("#card-result");box.innerHTML='<p><b>'+esc(c.artist+" — "+c.title)+'</b></p><p>'+esc(c.note)+'</p>';
          status.textContent="Ищу песню…";
          const r=await api("search",{q:c.artist+" "+c.title});
          if(!box.isConnected)return;
          const norm=s=>String(s||"").trim().toLowerCase();
          const track=r.tracks?.find(t=>norm(t.title)===norm(c.title)&&norm(t.artist)===norm(c.artist));
          if(!track){status.textContent="Точная версия не найдена в доступных источниках";return;}
          status.textContent="Начало с "+Math.floor(c.start)+" с";
          const b=document.createElement("button");b.className="btn";b.textContent="Слушать открытку";box.append(b);
          b.onclick=()=>{
            const seek=()=>{if(S.current?.id===track.id&&Number.isFinite(audio.duration)&&c.start<audio.duration){audio.currentTime=c.start;cleanup();}};
            const cleanup=()=>{audio.removeEventListener("loadedmetadata",seek);clearTimeout(timer);};
            const timer=setTimeout(cleanup,25000);audio.addEventListener("loadedmetadata",seek);
            playList([track],0,{go:"search"});d.close();
          };
        }catch(err){status.textContent=err.message;}
      };
    });
  }
  document.addEventListener("click",e=>{if(e.target.closest("[data-music-card]"))cardDialog();});
})();
