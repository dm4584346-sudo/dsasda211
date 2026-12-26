"use strict";
window.WaveTune=(()=>{
  const activities=[
    ["wake-up","Просыпаюсь","wakeup"],["road-trip","В дороге","rock"],
    ["work-background","Работаю","calm"],["workout","Тренируюсь","energetic"],["fall-asleep","Засыпаю","sleep"]
  ];
  const languages=[["ru","Русский"],["other","Иностранный"],["instrumental","Без слов"]];
  const moods=[["energetic","Бодрое"],["fun","Весёлое"],["calm","Спокойное"],["sad","Грустное"]];
  const key=()=>"wave.tune.v1."+(window.WaveSocial?.accountId()||"guest");
  function prefs(){
    try{return JSON.parse(localStorage.getItem(key()))||{}}catch{return {}}
  }
  function save(v){localStorage.setItem(key(),JSON.stringify({activity:v.activity,language:v.language}))}
  const normalize=x=>String(x||"").toLowerCase().replace(/ё/g,"е").replace(/[^\p{L}\d]/gu,"");
  function yandexOnly(){return S.settings?.waveSource==="yandex"}
  function libraryOnly(){return S.settings?.waveSource==="ym-library"}
  function onDevice(t){return (t?.offline?.available===true && t.offline.compatible!==false) || t?.id?.startsWith("lf:")}
  function allowed(t){
    if(libraryOnly())return !!onDevice(t) && !t.preview;
    return !yandexOnly() || (!!S.settings.ymToken && t?.id?.startsWith("ym:") && !t.preview &&
      !/\b(clean|censored|radio edit)\b|с цензурой|без мата|цензурированн/i.test(t.title||""));
  }
  function language(t){
    const tag=String(t.language||t.lang||"").trim().toLowerCase().split(/[-_]/)[0];
    if(t.instrumental || tag==="zxx" || /(?:\binstrumental\b|без слов|инструментал|минусовка|karaoke)/i.test(t.title))return "instrumental";
    if(["ru","rus","русский","russian"].includes(tag))return "ru";
    if(tag && !["und","unknown","mul","auto"].includes(tag))return "other";
    const lines=LY.cache.get(lyricsKey(t))?.lines || [];
    const words=lines.slice(0,16).map(l=>typeof l==="string"?l:l?.text||"").join(" ").trim();
    const text=words || String(t.title||"");
    if(/[іїєґў]/i.test(text))return "other";
    if(/[а-яё]/i.test(text))return "ru";
    if(!words && /[а-яё]/i.test(t.artist||"") && !/[іїєґў]/i.test(t.artist))return "ru";
    return /\p{L}/u.test(text)?"other":"";
  }
  function personal(opts){
    return !!opts && S.settings.waveSource==="wave" && !!S.settings.ymToken &&
      !opts.station && !opts.seed && !opts.genre && !opts.activity && !opts.extraMood &&
      (!opts.mood || opts.mood==="all") && (!opts.diversity || opts.diversity==="default");
  }
  // Ask the personal station first. Collection seeds are only a retry for stale batches.
  async function personalList(opts,fetch){
    const {language:lang,tuned,activity,extraMood,...params}=opts;
    const liked=new Set(S.likes.map(songKey)), recent=new Set(heardInWave());
    const blocked=unavailableWaveIds();
    const seen=new Set(), primary=[], extras=[], fallback=[];
    const recentIds=new Set([...S.history.slice(0,100),...waveRotation()].map(t=>t.id));
    const sources=S.settings.sources||{};
    const enabled=t=>t.id.startsWith("ym:") || (t.id.startsWith("sc:") && sources.soundcloud!==false) ||
      (t.id.startsWith("sp:") && sources.spotify!==false);
    const add=t=>{
      if(!t?.id || !enabled(t) || t.preview || t.pod || blocked.has(t.id) || S.dislikes?.has(t.id) ||
        window.WaveCollection?.allowed?.(t)===false || (lang && language(t)!==lang))return;
      const k=waveTrackKey(t);
      if(seen.has(k) || recent.has(k) || recentIds.has(t.id) || t.id===S.current?.id || (S.current && k===waveTrackKey(S.current)))return;
      seen.add(k);
      if(liked.has(songKey(t)) || S.likeSet?.has(t.id))fallback.push(t);
      else (t.id.startsWith("ym:")?primary:extras).push(t);
    };
    const pool=[...S.likes,...S.history.slice(0,40)].filter(t=>typeof t?.artist==="string" && t.artist && !t.pod);
    const seed=pool[Math.floor(Math.random()*pool.length)];
    const jobs=[];
    for(const source of ["spotify","soundcloud"]){
      if(!seed || sources[source]===false || (source==="spotify" && !S.spotify?.connected))continue;
      const q=seed.artists?.[0]?.name || seed.artist.split(",")[0];
      if(!q || /^https?:/i.test(q))continue;
      const prefix=source==="spotify"?"sp:":"sc:";
      jobs.push(api("search",{q,source}).then(r=>(r?.tracks||[]).filter(t=>
        t?.id?.startsWith(prefix) && waveArtistKeys(t).some(k=>waveArtistKeys(seed).includes(k)))).catch(()=>[]));
    }
    const first=await fetch(params).catch(()=>[]);
    first.forEach(add);
    if(primary.length<4){
      const station=waveCollectionSeeds();
      const retry={...params,diversity:"discover",...(station?{station}:{})};
      let timer;
      try{
        const more=await Promise.race([fetch(retry).catch(()=>[]),new Promise(resolve=>{
          timer=setTimeout(()=>resolve([]),primary.length?1300:3200);
        })]);
        more.forEach(add);
      }finally{clearTimeout(timer)}
    }
    let timer;
    try{
      const matches=await Promise.race([Promise.all(jobs),new Promise(resolve=>{
        timer=setTimeout(()=>resolve([]),350);
      })]);
      for(const rows of matches)rows.forEach(add);
    }finally{clearTimeout(timer)}
    for(const p of S.playlists||[])if(Array.isArray(p?.tracks)){
      for(const t of p.tracks)if(/^(sp|sc):/.test(t?.id))add(t);
    }

    if(!primary.length && !extras.length)return fallback.slice(0,1);
    // Keep an artist search with many hits from dominating the batch.
    const extraCount=primary.length?Math.floor(primary.length/6):6;
    const choices=[];
    let prefix=Math.random()<.5?"sc:":"sp:";
    while(extras.length && choices.length<extraCount){
      const same=extras.filter(t=>t.id.startsWith(prefix));
      const rows=same.length?same:extras;
      const item=rows[Math.floor(Math.random()*rows.length)];
      choices.push(item);extras.splice(extras.indexOf(item),1);
      prefix=item.id.startsWith("sc:")?"sp:":"sc:";
    }
    return primary.concat(choices);
  }
  function reserve(opts){
    if(libraryOnly())return [];
    if(opts.seed || opts.station || opts.genre || opts.activity || opts.extraMood ||
       (opts.mood && opts.mood!=="all") || !["default","favorite"].includes(opts.diversity||"default"))return [];
    const recent=new Set(S.history.slice(0,30).map(songKey));
    const pool=[...S.likes];
    if(opts.diversity!=="favorite"){
      for(const p of S.playlists||[])if(Array.isArray(p.tracks)){
        const len=p.tracks.length,from=Math.floor(Math.random()*len);
        for(let i=0;i<Math.min(len,80);i++)pool.push(p.tracks[(from+i)%len]);
      }
      pool.push(...S.history);
    }
    const picks=[],seen=new Set(),offset=Math.floor(Math.random()*pool.length);
    for(let i=0;i<pool.length && picks.length<32;i++){
      const t=pool[(offset+i)%pool.length];
      if(!t?.id || !allowed(t) || S.dislikes?.has(t.id) || t.preview || t.pod || seen.has(t.id) || (window.WaveCollection&&!WaveCollection.allowed(t)))continue;
      if(opts.language && language(t)!==opts.language)continue;
      seen.add(t.id);picks.push(t);
    }
    if(personal(opts)){
      const heard=heardInWave();
      return picks.filter(t=>!heard.has(waveTrackKey(t)) && t.id!==S.current?.id)
        .sort((a,b)=>Number(S.likeSet?.has(a.id)||false)-Number(S.likeSet?.has(b.id)||false)).slice(0,1);
    }
    return picks.sort((a,b)=>Number(recent.has(songKey(a)))-Number(recent.has(songKey(b)))).slice(0,5);
  }
  const pendingRefills=new WeakMap();
  function refill(queue,load){
    const pending=pendingRefills.get(queue);
    pendingRefills.delete(queue);
    return pending ? pending.catch(()=>null).then(list=>list?.length?list:load()) : load();
  }
  async function startup(opts,job,token){
    let timer,deadline;
    const fallback=new Promise(resolve=>{
      if(personal(opts))return;
      timer=setTimeout(()=>{const local=reserve(opts);if(local.length){pendingRefills.set(token,job);resolve(local)}},yandexOnly()?6500:1100);
    });
    try{
      const list=await Promise.race([job,fallback,new Promise((_,reject)=>{
        deadline=setTimeout(()=>reject(new Error("Подборка не загрузилась. Проверьте соединение и повторите")),9500);
      })]);
      return list?.length?list:reserve(opts);
    }catch(error){
      const local=reserve(opts);
      if(local.length)return local;
      throw error;
    }finally{clearTimeout(timer);clearTimeout(deadline)}
  }
  function options(opts){
    if(Object.keys(opts).length)return opts;
    const {activity,language}=prefs();
    const {mood="all",diversity="default"}=S.settings.wave||{};
    if(!activity&&!language&&mood==="all"&&diversity==="default")return opts;
    const a=activities.find(x=>x[0]===activity);
    const result={mood,diversity,language,activity,tuned:true};
    if(a){
      if(S.settings.ymToken && ["wave","yandex","ym-library"].includes(S.settings.waveSource||"wave")){
        const seeds=["activity:"+a[0]];
        const energy={energetic:"active",fun:"fun",calm:"calm",sad:"sad"}[mood];
        if(energy)seeds.push("settingMoodEnergy:"+energy);
        if(diversity!=="default")seeds.push("settingDiversity:"+diversity);
        result.station=seeds.join(",");
      }else if(mood==="all")result.mood=a[2];
      else result.extraMood=a[2];
    }
    return result;
  }
  // Recommendations only rank local recordings. Never relabel another song as a match.
  async function libraryRadio(opts,params,fetch){
    const saved=await api("offline");
    const pool=new Map();
    const add=t=>{
      if(!t?.id || !onDevice(t) || t.preview || t.pod || S.dislikes?.has(t.id) ||
        window.WaveCollection?.allowed?.(t)===false || (opts.language && language(t)!==opts.language) ||
        /\b(clean|censored|radio edit)\b|с цензурой|без мата/i.test(t.title||""))return;
      if(opts.excludeLibrary?.has(t.id) || opts.excludeLibrary?.has(waveTrackKey(t)))return;
      if(!pool.has(t.id))pool.set(t.id,t);
    };
    (saved?.tracks||[]).forEach(add);
    for(const list of [S.likes,S.history,...(S.playlists||[]).map(p=>p.tracks)])
      if(Array.isArray(list))for(const t of list)if(onDevice(t))add(t);
    if(!pool.size && opts.excludeLibrary)return [];
    if(!pool.size)throw new Error(opts.language?"На устройстве нет подходящих песен на выбранном языке":"Добавьте свои файлы или сохраните доступные треки в «Скачанное»");
    // Discovery is a listening-history preference, not an artist or genre filter.
    const discoveryStation=/^(?:settingDiversity|personal):discover$/i.test(params.station||"");
    const discover=params.diversity==="discover" || discoveryStation;
    // Rank the whole eligible pool before limiting this page. IDs may alias the same recording.
    function page(rows){
      const ages=new Map(),ids=new Map();
      for(const x of [...libraryHistory(),...S.history.map(t=>({id:t.id,key:waveTrackKey(t)}))]){
        if(!ages.has(x.key))ages.set(x.key,ages.size);
        if(!ids.has(x.id))ids.set(x.id,ages.get(x.key));
      }
      const unique=new Map();
      for(const {t,score} of rows){
        const k=waveTrackKey(t);
        if(unique.has(k)&&unique.get(k).score>=score)continue;
        unique.set(k,{t,score,age:Math.min(ages.get(k)??Infinity,ids.get(t.id)??Infinity)});
      }
      return [...unique.values()].sort((a,b)=>b.age-a.age||b.score-a.score).slice(0,80).map(x=>x.t);
    }
    const key=typeof waveTrackKey==="function"?waveTrackKey:songKey;
    if(discover && (!params.station || discoveryStation) && !params.genre && !params.seed &&
        !opts.activity && (!params.mood || params.mood==="all")){
      const heard=new Set([...S.history.map(key),...waveRotation().map(x=>x.key)]);
      const liked=new Set(S.likes.map(key));
      return page(Array.from(pool.values(),t=>{
        const k=key(t);
        const tier=heard.has(k)?2:liked.has(k)?1:0;
        return {t,score:Math.random()-tier};
      }));
    }
    let timer;
    const constrained=params.station || params.genre || params.seed || (params.mood && params.mood!=="all");
    let recs=[];
    try{
      recs=await Promise.race([fetch(params),new Promise(resolve=>{
        timer=setTimeout(()=>resolve([]),constrained?5500:2400);
      })]);
    }catch(e){if(constrained)throw e}
    finally{clearTimeout(timer)}
    const ids=new Set(),songs=new Set(),artists=new Set();
    for(const t of recs||[]){
      ids.add(t.id);songs.add(songKey(t));
      for(const key of waveArtistKeys(t))artists.add(key);
    }
    const likes=new Set(S.likes.map(songKey)),known=new Set(S.history.map(songKey));
    const ranked=[];
    for(const t of pool.values()){
      const song=songKey(t);
      const exact=ids.has(t.id) || songs.has(song);
      const related=waveArtistKeys(t).some(k=>artists.has(k));
      if(constrained && !exact && !related)continue;
      let rank=exact?8:related?4:0;
      if(params.diversity==="favorite" && likes.has(song))rank+=12;
      if(discover && !known.has(song) && !likes.has(song))rank+=12;
      ranked.push({t,score:rank+Math.random()});
    }
    if(!ranked.length && opts.excludeLibrary)return [];
    if(!ranked.length)throw new Error("На устройстве нет подходящих записей для этой станции");
    return page(ranked);
  }
  async function fetchWave(opts,fetch){
    const {language:lang,activity,extraMood,tuned,excludeLibrary,...params}=opts;
    if((libraryOnly() || yandexOnly()) && !S.settings.ymToken)throw new Error("Подключите Яндекс Музыку в настройках");
    if((libraryOnly() || yandexOnly()) && params.genre && !params.station){
      const genre=String(params.genre).toLowerCase();
      const tag=({"russian rock":"rusrock","russian pop":"ruspop","russian rap":"rusrap","hip hop":"hiphop"})[genre]||genre;
      if(/^[a-z0-9_.-]+$/.test(tag))params.station="genre:"+tag;
    }
    if(libraryOnly())return libraryRadio(opts,params,fetch);
    if(personal(opts))return personalList(opts,fetch);
    if(!lang&&!activity&&!tuned)return (await fetch(params)).filter(allowed);
    const rotor=S.settings.ymToken && ["wave","yandex","ym-library"].includes(S.settings.waveSource||"wave");
    const tag={wakeup:"morning",energetic:"workout",calm:"chill",fun:"happy",sad:"sad",rock:"rock",rap:"rap",sleep:"sleep"};
    const activityTag={"work-background":"focus","road-trip":"driving",workout:"workout","wake-up":"morning","fall-asleep":"sleep"}[activity];
    const byTag=!rotor && (S.settings.waveSource||"wave")==="wave";
    const primary=byTag&&(activityTag||tag[params.mood]);
    if(primary)params.genre=primary;
    const other=byTag && extraMood && tag[params.mood]!==primary && tag[params.mood];
    const parts=await Promise.all([fetch(params),other?fetch({...params,genre:other}).catch(()=>[]):[]]);
    const pool=[];
    for(let i=0;i<Math.max(...parts.map(p=>p.length));i++)for(const p of parts)if(p[i])pool.push(p[i]);
    const select=items=>items.filter(t=>t?.id && allowed(t) && !S.dislikes?.has(t.id) && !t.preview && !t.pod &&
      (!lang || language(t)===lang) && (!window.WaveCollection || window.WaveCollection.allowed(t)));
    let list=select(pool);
    if(!list.length && lang){
      list=reserve(opts);
      if(!list.length && !params.seed && !params.genre && !activity && (!params.station || params.station.startsWith("track:"))){
        const alt={mood:params.mood,diversity:params.diversity};
        if(lang==="ru" && rotor)alt.station="genre:ruspop";
        else alt.genre={ru:"russian pop",other:"pop",instrumental:"instrumental"}[lang];
        list=select(await fetch(alt));
      }
    }
    if(params.diversity==="favorite"){
      const liked=select(S.likes.filter(t=>!t.pod && !t.preview));
      const from=Math.floor(Math.random()*Math.max(1,liked.length));
      const picks=liked.slice(from,from+12).concat(liked.slice(0,Math.max(0,from+12-liked.length)));
      list=list.flatMap((t,i)=>picks[i]?[picks[i],t]:[t]).concat(picks);
    }else if(params.diversity==="discover"){
      const known=new Set([...S.likes,...S.history].map(songKey));
      const fresh=list.filter(t=>!known.has(songKey(t)));
      if(fresh.length)list=fresh;
    }else if(params.diversity==="popular"&&!rotor){
      const data=S.homeData||await api("home").catch(()=>({}));
      const charts=[...(data?.trending||[]),...(data?.audius||[])];
      list=select(charts).slice(0,10).concat(list.sort((a,b)=>(b.plays||0)-(a.plays||0)));
    }
    const seen=new Set();
    list=list.filter(t=>t?.id&&!seen.has(t.id)&&seen.add(t.id));
    if(!list.length && lang)throw new Error("Не удалось подобрать песни на выбранном языке. Попробуйте ещё раз.");
    return list;
  }
  function open(){
    if(document.getElementById("wave-tuner"))return;
    const dlg=document.createElement("dialog");
    dlg.id="wave-tuner";
    dlg.setAttribute("aria-labelledby","tuner-heading");
    const defaults={activity:"",language:"",mood:"all",diversity:"default",source:"wave"};
    const draft={...defaults,...prefs(),...S.settings.wave,source:S.settings.waveSource||"wave"};
    const group=(k,title,items)=>'<section data-group="'+k+'"><h3>'+title+'</h3><div>'+items.map(([v,label])=>
      '<button type="button" data-choice="'+v+'">'+(k==="mood"?'<i></i>':k==="diversity"?icon({favorite:"heart",discover:"wave",popular:"note"}[v]):"")+esc(label)+'</button>').join("")+'</div></section>';
    dlg.innerHTML='<header><h2 id="tuner-heading" tabindex="-1" autofocus>Настроить Мою волну</h2><button aria-label="Закрыть" data-dismiss>×</button></header><main>'+
      group("source","Источник Моей волны",WAVE_SRC)+
      '<p>В режиме Wave основа подборки — Моя волна Яндекса. Иногда добавляются треки Spotify и SoundCloud. Для прямого звука из Яндекса нужен Плюс. Перенос лайков и плейлистов доступен без подписки. «Яндекс без Плюса» использует рекомендации Яндекса и играет только скачанные треки и ваши файлы. Если рекомендации недоступны, обычная волна продолжится из библиотеки.</p>'+
      group("activity","Под занятие",activities)+group("diversity","По характеру",DIV.slice(1))+
      group("mood","Под настроение",moods)+group("language","По языку",languages)+
      '<p>Язык определяется по данным трека, тексту или названию. Без аккаунта Яндекса занятие подбирается по настроению.</p>'+
      '<details><summary>Ещё настройки</summary>'+group("mood","Другие направления",MOODS.slice(5))+'</details></main>'+
      '<footer><button data-reset>Сбросить</button><button data-apply>Слушать</button></footer>';
    const paint=()=>dlg.querySelectorAll("[data-choice]").forEach(b=>b.setAttribute("aria-pressed",String(draft[b.closest("section").dataset.group]===b.dataset.choice)));
    const apply=dlg.querySelector("[data-apply]");
    dlg.addEventListener("close",()=>dlg.remove(),{once:true});
    dlg.onclick=async e=>{
      const b=e.target.closest("button");
      if(!b){if(e.target===dlg && e.clientY<dlg.getBoundingClientRect().top)dlg.close();return;}
      if(b.hasAttribute("data-dismiss"))return dlg.close();
      if(apply.disabled)return;
      if(b.hasAttribute("data-reset")){Object.assign(draft,defaults);paint();return;}
      if(b.dataset.choice){
        const k=b.closest("section").dataset.group;
        draft[k]=draft[k]===b.dataset.choice && k!=="source"?defaults[k]:b.dataset.choice;
        paint();return;
      }
      if(b!==apply || window.WaveSocial?.canPlay?.()===false)return;
      apply.disabled=true;
      try{
        if(["yandex","ym-library"].includes(draft.source) && !S.settings.ymToken){
          dlg.querySelector("main p").textContent="Сначала подключите Яндекс Музыку в настройках.";
          dlg.querySelector("main").scrollTop=0;
          return;
        }
        if(draft.source!==(S.settings.waveSource||"wave") || (draft.source==="yandex" && S.settings.ymStream===false))
          S.settings=await api("settings",{waveSource:draft.source,...(draft.source==="yandex"?{ymStream:true,ymWaveDirect:true}:{})});
        S.settings.wave=await api("wave-settings",{mood:draft.mood,diversity:draft.diversity});
        save(draft);
        S.wavePreset=""; S.wavePresetInfo=null; markPresets(); renderWaveSrc();
        if(!dlg.open)return;
        dlg.close();waveWarm=null;startWave({});
      }catch{toast("Не удалось сохранить настройки волны",3000)}
      finally{apply.disabled=false}
    };
    paint();document.body.append(dlg);dlg.showModal();
    if(S.settings.animation!==false&&!matchMedia("(prefers-reduced-motion: reduce)").matches)dlg.animate([{translate:"0 24px",opacity:.4},{translate:"0 0",opacity:1}],{duration:190,easing:"ease-out"});
  }
  document.addEventListener("click",e=>{if(e.target.closest("[data-tune-wave]")){e.stopPropagation();open()}},true);
  return {open,yandexOnly,libraryOnly,personal,allowed,options,fetchWave,startup,refill,reserve,selection:()=>prefs(),reset:()=>localStorage.removeItem(key())};
})();

window.WaveTiming=(()=>{
  let id,seconds=0;
  function show(key){
    id=key;
    try{seconds=Number(localStorage.getItem("wave.ly.sync."+id))||0}catch{seconds=0}
    seconds=Math.max(-20,Math.min(20,seconds));
    paint();
  }
  function paint(){
    const node=document.getElementById("ly-adjust-value");
    if(node)node.textContent=(seconds>0?"+":"")+seconds.toLocaleString("ru")+" с";
  }
  document.addEventListener("click",event=>{
    const button=event.target.closest("[data-ly-adjust]");
    if(!button || !id || LY.id!==id)return;
    const step=Number(button.dataset.lyAdjust);
    seconds=step?Math.max(-20,Math.min(20,seconds+step)):0;
    try{
      if(seconds)localStorage.setItem("wave.ly.sync."+id,String(seconds));
      else localStorage.removeItem("wave.ly.sync."+id);
    }catch{toast("Поправка действует до закрытия текста")}
    paint();LY.userY=0;lySync(true);
  });
  const clean=s=>String(s||"").toLowerCase().replace(/ё/g,"е").replace(/[\s\p{P}]+/gu,"");
  const artistOf=x=>String(x.artists?.[0]?.name||x.artist||"").split(/,| feat\.? /i)[0].trim();
  const titleOf=x=>String(x.title||"").replace(/\s*[(\[](?:official\s+)?(?:music video|video|audio|lyrics|клип|текст песни)[)\]]\s*$/i,"").trim();
  async function fallback(t,song,savedId){
    const same=clean(titleOf(t))===clean(titleOf(song)) && clean(artistOf(t))===clean(artistOf(song));
    // Keep the catalogue ID when playback uses another upload of the same recording.
    const distinct=song.id!==t.id;
    const original=distinct && (same || (clean(titleOf(t)).length>2 && clean(artistOf(t)).length>1 &&
      clean(song.title).includes(clean(titleOf(t))) && clean(song.title).includes(clean(artistOf(t)))));
    const preferCatalog=original && t.id.startsWith("ym:") && !song.id.startsWith("ym:") && !savedId;
    const requests=preferCatalog?[t,song]:original?[song,t]:[song];
    const artist=artistOf(song), title=titleOf(song);
    if(artist && title && !requests.some(x=>x.artist===artist && x.title===title))
      requests.push({...song,artist,title});
    const errors=[];
    let plain=null, failed=false;
    for(const track of requests){
      if(track!==requests[0] && (!navigator.onLine || S.current?.id!==t.id || !lyOpen()))break;
      try{
        const data=await api("lyrics",{track,savedId:track===song?savedId:undefined});
        if(data?.errors)errors.push(...data.errors);
        if(data?.instrumental && !original)return data;
        if(!data?.lines?.some(l=>l.text?.trim()))continue;
        const mismatch=track!==song && track.duration>0 && song.duration>0 && Math.abs(track.duration-song.duration)>6;
        if(!mismatch && validateLyrics(song,data)?.lines?.length)return data;
        // A confirmed song can still be read when its time codes belong to a different cut.
        plain={source:data.source,synced:false,lines:data.lines.map(l=>({text:l.text}))};
      }catch{failed=true}
    }
    return plain || {lines:[],errors,error:failed,notFound:!failed};
  }
  return {show,fallback,get seconds(){return seconds}};
})();
