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
  function externalWave(){return S.settings?.waveSource==="ym-library"}
  function allowed(t){
    if(externalWave())return !!S.settings.ymToken && t?.id?.startsWith("ym:") && !t.preview && !t.pod;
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
    return !!opts && (S.settings.waveSource||"wave")==="wave" && !!S.settings.ymToken &&
      !opts.station && !opts.seed && !opts.genre && !opts.activity && !opts.extraMood &&
      (!opts.mood || opts.mood==="all") && (!opts.diversity || opts.diversity==="default");
  }
  function favorites(opts={}){
    return opts?.diversity==="favorite" || /(?:^|:)favorite(?:,|$)/.test(opts?.station||"");
  }
  function discovery(opts={}){
    return ["wave","ym-library"].includes(S.settings.waveSource||"wave") && !favorites(opts);
  }

  // IDs change on imports and catalogue reissues. Compare artist and song as well.
  // Cache only per-object keys, never whole libraries or account-specific exclusions.
  const identities=new WeakMap();
  function identity(t){
    const artist=t.artists?.[0]?.name||t.artist;
    const saved=identities.get(t);
    if(saved && saved.artist===artist && saved.title===t.title)return saved.key;
    const song=songKey(t);
    const key=song.startsWith("|")||song.endsWith("|")?null:song;
    identities.set(t,{artist,title:t.title,key});
    return key;
  }
  function exclusions(opts={}){
    const seen=new Set(opts?.excludeLibrary||[]);
    function mark(t){
      if(typeof t==="string"){seen.add(t);return}
      if(!t?.id)return;
      seen.add(t.id);
      const key=identity(t);
      if(key)seen.add(key);
    }
    if(!favorites(opts)){
      for(const t of S.likes||[])mark(t);
      for(const p of S.playlists||[])if(Array.isArray(p?.tracks))for(const t of p.tracks)mark(t);
    }
    for(const t of (S.history||[]).slice(0,200))mark(t);
    for(const x of waveRotation()){seen.add(x.id);seen.add(x.key)}
    if(externalWave())for(const x of libraryHistory().slice(0,500)){seen.add(x.id);seen.add(x.key)}
    for(const id of unavailableWaveIds().keys())seen.add(id);
    mark(S.current);mark(opts?.seed);
    return {
      has:t=>!t?.id||seen.has(t.id)||seen.has(identity(t))||(!favorites(opts)&&S.likeSet?.has(t.id)),
      mark
    };
  }
  function matches(t,opts){
    return !!t?.id && allowed(t) && !t.preview && !t.pod && !S.dislikes?.has(t.id) &&
      window.WaveCollection?.allowed?.(t)!==false && (!opts.language||language(t)===opts.language);
  }
  async function limited(job,ms){
    let timer;
    try{return await Promise.race([job,new Promise(resolve=>{timer=setTimeout(()=>resolve([]),ms)})])}
    finally{clearTimeout(timer)}
  }
  // Request the personal station before trying discovery. A retry must respect
  // explicit genres, moods and seeds. Collection tracks are hints, never results.
  async function stationBatch(opts,params,fetch){
    const seen=exclusions(opts), source=S.settings.waveSource, account=waveStorageKey();
    const external=externalWave(), mixed=personal(opts), favorite=favorites(opts);
    const enabled=S.settings.sources||{};
    const primary=[], extras=[];
    const current=()=>source===S.settings.waveSource && account===waveStorageKey();
    function add(t){
      if(!matches(t,opts)||seen.has(t))return;
      const ym=t.id.startsWith("ym:");
      if(external && !ym)return;
      if(t.id.startsWith("sc:") && enabled.soundcloud===false)return;
      if(t.id.startsWith("sp:") && enabled.spotify===false)return;
      if(mixed && !ym && !/^(?:sc|sp):/.test(t.id))return;
      seen.mark(t);
      (mixed&&!ym?extras:primary).push(t);
    }
    const jobs=[];
    if(mixed){
      const pool=(S.likes?.length?S.likes:S.history)||[];
      const seed=pool[Math.floor(Math.random()*pool.length)];
      const q=seed?.artists?.[0]?.name||String(seed?.artist||"").split(",")[0];
      if(q && !/^https?:/i.test(q) && !seed?.pod){
        const artists=waveArtistKeys(seed);
        for(const name of ["spotify","soundcloud"]){
          if(enabled[name]===false || (name==="spotify" && !S.spotify?.connected))continue;
          const prefix=name==="spotify"?"sp:":"sc:";
          jobs.push(api("search",{q,source:name}).then(r=>(r?.tracks||[]).filter(t=>
            t?.id?.startsWith(prefix) && waveArtistKeys(t).some(k=>artists.includes(k)))).catch(()=>[]));
        }
      }
    }
    let failure;
    const started=Date.now();
    const load=async(args,ms)=>{
      const rows=await limited(Promise.resolve().then(()=>fetch(args)).catch(e=>{failure=e;return []}),ms);
      if(current())for(const t of rows||[])add(t);
    };
    await load(params,6000);
    if(!current())return [];
    const freeStation=!params.station&&!params.genre&&!params.seed&&!opts.activity&&(!params.mood||params.mood==="all");
    if(primary.length<4 && !favorite && !failure){
      const retry={...params};
      if(freeStation && S.settings.ymToken && (!params.diversity||["default","discover"].includes(params.diversity))){
        retry.diversity="discover";
        const seeds=waveCollectionSeeds();
        // Keep room for the diversity setting in the station's eight-seed limit.
        if(seeds)retry.station=seeds.split(",").slice(0,7).concat("settingDiversity:discover").join(",");
      }
      await load(retry,Math.max(1,Math.min(primary.length?1200:3100,8450-(Date.now()-started))));
      if(!primary.length && !failure && current() && freeStation && retry.station && Date.now()-started<7650){
        await load({...params,diversity:"discover"},Math.min(2200,8450-(Date.now()-started)));
      }
    }
    if(!current())return [];
    if(jobs.length){
      const rows=await limited(Promise.all(jobs),350);
      if(!current())return [];
      for(const group of rows)for(const t of group)add(t);
    }
    if(!primary.length&&!extras.length){
      if(failure)throw failure;
      if(opts.excludeLibrary)return [];
      throw Error("Нет новых треков для этой подборки. Попробуйте сменить настроение или язык.");
    }
    if(!mixed)return primary;
    // Keep Yandex first. Occasional discoveries from enabled additional sources
    // are interleaved by waveStartQueue; never append the local playlist itself.
    const extraCount=primary.length?Math.floor(primary.length/6):6, choices=[];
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
    if(externalWave()||discovery(opts))return [];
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
      if(!t?.id || !allowed(t) || S.dislikes?.has(t.id) || t.preview || t.pod || seen.has(t.id) || window.WaveCollection?.allowed?.(t)===false)continue;
      if(opts.language && language(t)!==opts.language)continue;
      seen.add(t.id);picks.push(t);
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
      if(discovery(opts)||externalWave())return;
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
  async function fetchWave(opts,fetch){
    const {language:lang,activity,extraMood,tuned,excludeLibrary,...params}=opts;
    if((externalWave() || yandexOnly()) && !S.settings.ymToken)throw new Error("Подключите Яндекс Музыку в настройках");
    if((externalWave() || yandexOnly()) && params.genre && !params.station){
      const genre=String(params.genre).toLowerCase();
      const tag=({"russian rock":"rusrock","russian pop":"ruspop","russian rap":"rusrap","hip hop":"hiphop"})[genre]||genre;
      if(/^[a-z0-9_.-]+$/.test(tag))params.station="genre:"+tag;
    }
    if(externalWave() || discovery(opts)){
      // Wave without a linked account still uses the selected tags / language.
      const tags={wakeup:"morning",energetic:"workout",calm:"chill",fun:"happy",sad:"sad",rock:"rock",rap:"rap",sleep:"sleep"};
      const byActivity={"work-background":"focus","road-trip":"driving",workout:"workout","wake-up":"morning","fall-asleep":"sleep"};
      if(!params.genre&&!params.seed&&!params.station&&!S.settings.ymToken){
        const tag=byActivity[activity]||tags[params.mood];
        if(tag)params.genre=tag;
      }
      return stationBatch(opts,params,fetch);
    }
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
      (!lang || language(t)===lang) && window.WaveCollection?.allowed?.(t)!==false);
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
      '<p>Wave и «Яндекс без Плюса» ищут новые песни и пропускают треки из лайков, плейлистов и недавней истории. Чтобы слушать знакомое, выберите «Любимое». В Wave подборку Яндекса дополняют Spotify и SoundCloud. В режиме без Плюса рекомендации даёт Яндекс. Недоступные записи пропускаются.</p>'+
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
  return {open,yandexOnly,externalWave,personal,discovery,exclusions,allowed,options,fetchWave,startup,refill,reserve,selection:()=>prefs(),reset:()=>localStorage.removeItem(key())};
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
