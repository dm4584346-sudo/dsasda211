(() => {
  function arrange(){
    const look=document.documentElement.dataset.mobileLook;
    const bar=document.querySelector('[data-seg=mobileLook]');
    if(bar)position(bar,look);
  }
  function position(bar,look){
    const b=[...bar.children].find(b=>b.dataset.v===look)||bar.querySelector(".on");
    if(!b)return;
    const index=[...bar.children].indexOf(b);
    const left=Math.floor(index/2)*(bar.clientWidth+10);
    bar.scrollTo({left,behavior:lyricMotion.matches?"auto":"smooth"});
  }
  window.setupLookRow=bar=>{
    const row=bar.closest(".row");
    row.classList.add("look-picker");
    const dots=document.createElement("div");dots.className="look-pages";dots.setAttribute("aria-hidden","true");
    dots.innerHTML="<i></i><i></i>";row.append(dots);
    const update=()=>{
      const page=Math.min(1,Math.round(bar.scrollLeft/(bar.clientWidth+10)));
      [...dots.children].forEach((dot,i)=>dot.classList.toggle("on",i===page));
    };
    bar.onscroll=update;
    const visible=new ResizeObserver(()=>{
      if(bar.clientWidth){position(bar,document.documentElement.dataset.mobileLook);update()}
    });
    visible.observe(bar);
    const remove=new MutationObserver(()=>{
      if(!bar.isConnected){visible.disconnect();remove.disconnect()}
    });
    remove.observe(document.querySelector("#content"),{childList:true});
    requestAnimationFrame(()=>{position(bar,document.documentElement.dataset.mobileLook);update()});
  };
  new MutationObserver(arrange).observe(document.documentElement,{attributes:true,attributeFilter:["data-mobile-look"]});
  arrange();
})();
/* Wave Desktop 4.19.111 • mobile controls for the same Glass options. */
(() => {
  const page = document.documentElement;
  const options = [
    ["tone","Цвет стекла",[["light","Белый"],["dark","Чёрный"]]],
    ["accent","Цвет кнопок",[["#0663c9","Синий"],["#6744ca","Фиолетовый"],["#a51c60","Малиновый"],["#007563","Изумрудный"],["#bc4020","Оранжевый"],["#303c52","Графит"]]],
    ["layout","Моя волна",[["auto","По теме"],["classic","Волна"],["pearl","Мембрана"],["particles","Частицы"]]]
  ];
  const storageKey=key=>key==="layout" ? "wave.scene."+(page.dataset.mobileLook||"wave") : "glass."+key;
  function read(key, values) {
    const current = localStorage.getItem(storageKey(key));
    return values.some(([id])=>id===current) ? current : values[0][0];
  }
  function apply() {
    const look = page.dataset.mobileLook;
    const glass = look === "liquid";
    const [tone,accent,layout] = options.map(([key,,values])=>read(key,values));
    document.querySelectorAll(".rs-layout button").forEach((button,index)=>{
      button.setAttribute("aria-pressed",String(options[2][2][index][0]===layout));
    });
    if (glass) {
      page.dataset.glassTone = tone;
      page.style.setProperty("--glass-accent",accent);
    } else {
      delete page.dataset.glassTone;
      page.style.removeProperty("--glass-accent");
    }
    if (!look) return;
    const scene = layout==="auto" || look==="noir423" ? look :
      ({pearl:"liquid",particles:"noir",classic:"wave"})[layout];
    if(page.dataset.scene!==scene) {
      page.dataset.scene=scene;
      if (document.querySelector("#wv-stage") && !["liquid","noir"].includes(scene))
        WaveFx.start($("#wv-fx"), $("#wv-stage"));
    }
    page.style.setProperty("--gif-y",Math.min(80,Math.max(-80,Number(localStorage.getItem("wave.gifY"))||0))+"px");
  }
  function settings() {
    const row=document.querySelector('[data-seg="mobileLook"]')?.closest(".row");
    if(!row || row.parentNode.querySelector(".rs-options"))return;
    window.setupLookRow(row.querySelector("[data-seg=mobileLook]"));
    const host=document.createElement("section");
    host.className="rs-options";
    row.after(host);
    for(const [key,title,values] of options) {
      const field=document.createElement("div");
      field.className="rs-field rs-"+key;
      field.setAttribute("role","group");
      field.setAttribute("aria-label",title);
      field.innerHTML="<b>"+title+"</b><div></div>";
      const bar=field.lastElementChild;
      for(const [value,name] of values) {
        const b=document.createElement("button");
        b.type="button";
        b.setAttribute("aria-label",name);
        b.setAttribute("aria-pressed",String(read(key,values)===value));
        if(key==="accent") b.style.setProperty("--swatch",value);
        else b.textContent=name;
        b.onclick=()=>{
          localStorage.setItem(storageKey(key),value);
          apply();
          for(const other of bar.children) other.setAttribute("aria-pressed",String(other===b));
        };
        bar.append(b);
      }
      host.append(field);
    }
    const size=document.getElementById("gifsz")?.closest(".row");
    if(size && !document.getElementById("gifpos")){
      const offset=document.createElement("label");
      offset.className="row";
      offset.innerHTML='<span class="lbl"><b>Положение GIF</b></span><input type="range" class="range" id="gifpos" min="-80" max="80"><output class="range-val"></output>';
      size.after(offset);
      const input=offset.querySelector("input");
      input.value=parseInt(page.style.getPropertyValue("--gif-y"))||0;
      input.oninput=()=>{
        offset.lastElementChild.textContent=input.value+" px";
        page.style.setProperty("--gif-y",input.value+"px");
      };
      input.oninput();
      input.onchange=()=>localStorage.setItem("wave.gifY",input.value);
    }
    const tabs=document.querySelector(".stabs");
    if(!tabs || document.querySelector(".rs-find"))return;
    const search=document.createElement("input"), list=document.createElement("div");
    search.type="search";
    search.className="rs-find";
    search.placeholder="Найти настройку";
    search.setAttribute("aria-label",search.placeholder);
    list.className="rs-results";
    tabs.before(search,list);
    const normalize=s=>s.toLowerCase().replaceAll("ё","е").trim();
    search.oninput=()=>{
      list.replaceChildren();
      const query=normalize(search.value);
      if(!query)return;
      for(const card of document.querySelectorAll(".settings > .scard")){
        const label=card.querySelector("h2")?.textContent;
        if(!label)continue;
        const row=[...card.querySelectorAll(".row,.rs-field")].find(el=>normalize(el.textContent).includes(query));
        if(!row && !normalize(card.textContent).includes(query))continue;
        const b=document.createElement("button");
        b.textContent=[label,row?.querySelector("b")?.textContent].filter(Boolean).join(" · ");
        b.onclick=()=>{
          search.value="";
          list.replaceChildren();
          search.blur();
          showSetTab(card.dataset.tab||"main",true);
          requestAnimationFrame(()=> (row?.offsetHeight ? row : card).scrollIntoView({block:"center"}));
        };
        list.append(b);
      }
      if(!list.childElementCount)list.textContent="Настройка не найдена";
    };
  }
  apply();
  settings();
  new MutationObserver(apply).observe(page,{attributes:true,attributeFilter:["data-mobile-look"]});
  new MutationObserver(settings).observe(document.getElementById("content"),{childList:true});
})();

;(()=>{
 const read=(k,f)=>{try{return localStorage.getItem('wave.'+k)??f}catch{return f}};
 function save(k,v){try{localStorage.setItem('wave.'+k,v)}catch{}}
 const enabled=k=>read(k,'0')==='1';
 const motion=matchMedia('(prefers-reduced-motion: reduce)');
 const sky=document.createElement('div');sky.id='winter-sky';sky.setAttribute('aria-hidden','true');
 function pause(){sky.classList.toggle('paused',document.hidden||!(S.multiScreen || document.hasFocus())||!!document.fullscreenElement)}
 function skySetup(){
  if(document.documentElement.dataset.fx==='off'||!enabled('flakes')||motion.matches||S.settings?.animation===false){sky.remove();sky.replaceChildren();return}
  if(sky.isConnected)return;
  for(let i=0;i<14;i++){
   const dot=document.createElement('i'),r=1.6+Math.random()*3;
   dot.style.cssText='left:'+((i+Math.random())*100/14)+'%;width:'+r+'px;height:'+r+'px;opacity:'+(.22+r*.09)+';--wind:'+(Math.random()*86-43)+'px;animation-duration:'+(32-r*3)+'s;animation-delay:-'+Math.random()*30+'s';
   sky.append(dot)
  }
  document.querySelector('.main')?.prepend(sky);pause()
 }
 function snowSeed(route){
  const key=route.startsWith('artist:')&&route.split('|')[0].length>7?route.split('|')[0]:route;
  let v=2166136261;
  for(const ch of key)v=Math.imul(v^ch.charCodeAt(0),16777619);
  v=Math.imul(v^(v>>>16),0x45d9f3b);
  return (v^(v>>>16))>>>0
 }
 function brush(cap){
  const svg=cap.querySelector('svg'),cut=new Uint8Array(200);
  let removed=0,last=null,rect=null;
  function fall(x,size){
   if(motion.matches||S.settings?.animation===false||cap.childElementCount>23)return;
   const bit=document.createElement('i');bit.style.left=x+'%';bit.style.width=size+'px';bit.style.height=(2+Math.random()*4)+'px';
   bit.style.setProperty('--dx',(Math.random()*36-18)+'px');bit.style.animationDuration=(.52+Math.random()*.52)+'s';
   bit.onanimationend=()=>bit.remove();cap.append(bit)
  }
  const ns='http://www.w3.org/2000/svg';
  const mask=document.createElementNS(ns,'mask');
  mask.id='winter-trail';mask.setAttribute('maskUnits','userSpaceOnUse');
  mask.setAttribute('width','200');mask.setAttribute('height','18');
  mask.innerHTML='<rect width="200" height="18" fill="white"/><g stroke="black" stroke-width="15" stroke-linecap="round" stroke-linejoin="round" fill="none" style="filter:blur(1.25px)"><path/></g>';
  svg.querySelector('defs').append(mask);
  const snow=document.createElementNS(ns,'g');snow.setAttribute('mask','url(#winter-trail)');
  snow.append(...svg.querySelectorAll(':scope > path'));svg.append(snow);
  const trail=mask.querySelector('path');
  let path='',pending=false,dust=0;
  function sweep(e){
   if(removed===200)return;
   const box=cap.getBoundingClientRect();
   const x=Math.min(199,Math.max(0,Math.round(200*(e.clientX-box.left)/box.width)));
   const y=Math.min(13,Math.max(4,Math.round(e.clientY-box.top)));
   if(last&&x===last.x&&y===last.y)return;
   const from=last||{x,y};
   const before=removed;
   for(let j=Math.max(0,Math.min(x,from.x)-4);j<=Math.min(199,Math.max(x,from.x)+4);j++){
    if(!cut[j]){cut[j]=1;removed++}
   }
   if(before!==removed||Math.abs(y-from.y)>1){
    if(!last||!path)path+='M'+x+' '+y+'l.01 0';
    else path+='L'+x+' '+y;
    if(!pending){
     pending=true;
     requestAnimationFrame(()=>{pending=false;trail.setAttribute('d',path)})
    }
    dust+=removed-before;
    if(dust>=5){fall(x/2,1.5+Math.random()*2.5);dust=0}
   }else if(last&&x!==last.x){last=null;return}
   last={x,y};
   if(removed>120){
    for(let i=0;i<200;i+=5)if(!cut[i])fall(i/2,4+Math.random()*5);
    removed=200;cap.style.pointerEvents='none';
    if(motion.matches||S.settings?.animation===false)svg.style.visibility='hidden';
    else svg.animate([{opacity:1,transform:'translateY(0)'},{opacity:0,transform:'translateY(45px) rotate(3deg)'}],{duration:380,easing:'ease-in',fill:'forwards'});
   }
  }
  cap.style.pointerEvents='auto';
  cap.onpointerdown=sweep;cap.onpointerenter=sweep;cap.onpointermove=sweep;
  cap.onpointerleave=()=>{last=null;rect=null}
 }
 function decorate(){
  const content=document.querySelector('#content');if(!content)return;
  const header=content.querySelector('.artist-hero')?null:content.querySelector('.ghero,.hero');
  const cover=header?.querySelector(':scope > .gh-cover,:scope > .hc');
  const frame=document.documentElement.dataset.mobileLook==='noir'&&header&&parseFloat(getComputedStyle(header).borderTopWidth)>0;
  const hero=content.querySelector('.ar-new .ar-rel-cover')||(frame?header:cover||header);
  for(const old of content.querySelectorAll('.winter-cap'))if(old.parentElement!==hero)old.remove();
  if(!hero)return;
  if(!enabled('caps')){hero.querySelector('.winter-cap')?.remove();hero.classList.remove('winter-ledge');return}
  if(hero.querySelector('.winter-cap'))return;
  if(getComputedStyle(hero).position==='static')hero.classList.add('winter-ledge');
  const cap=document.createElement('span');cap.className='winter-cap';cap.setAttribute('aria-hidden','true');
  if(['hidden','clip','auto'].includes(getComputedStyle(hero).overflowY))cap.style.top='-2px';
  cap.innerHTML=`<svg viewBox="0 0 200 18" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="winterIce" x2="0" y2="1"><stop stop-color="#fff"/><stop offset=".58" stop-color="#f0f8ff"/><stop offset="1" stop-color="#b8d5ea"/></linearGradient></defs>
  <path fill="url(#winterIce)" d="M1 11 Q6 7 19 8 Q27 4 41 6 Q56 1 77 5 Q87 5 94 3 Q110 -1 127 4 Q139 2 153 6 Q167 4 178 8 Q194 7 199 11 Q181 10 169 12 Q163 16 160 12 Q146 10 132 12 Q115 13 113 15 Q109 19 105 13 Q100 11 84 12 Q57 11 45 13 Q38 16 34 12 Q25 10 1 11"/><path d="M24 8 Q41 6 55 5 M87 6 Q104 1 121 4 M137 6 Q145 5 152 7" stroke="white" fill="none" stroke-linecap="round" stroke-width="2"/></svg>`;
  if(Math.random()<.35&&!motion.matches&&S.settings?.animation!==false)for(let i=0;i<7;i++){
   const crumb=document.createElement('i');crumb.style.cssText='left:'+(49+Math.random()*11)+'%;--dx:'+(Math.random()*48-24)+'px;animation-delay:'+(0.5+Math.random()*.55)+'s;width:'+(2+Math.random()*5)+'px';
   crumb.onanimationend=()=>crumb.remove();cap.append(crumb)
  }

  const seed=snowSeed(String(S.route));
  cap.style.left=(20+seed%6001/100)+'%';
  cap.style.width='min('+(21+(seed>>>16)%10)+'%, '+(146+seed%58)+'px)';

  if(hero.matches('.ar-rel-cover,.gh-cover,.hc')){
   cap.style.width='47%';cap.style.left=(29+seed%4201/100)+'%';cap.style.top='-9px';cap.style.height='15px'
  }
  brush(cap);hero.append(cap)
 }

 function refreshWinter(){
   const content=document.querySelector("#content");
   const controls=content.querySelector(".rs-options");
   if(controls&&!controls.querySelector(".rs-winter")){
     for(const [key,title] of [["caps","Снег на обложках"],["flakes","Снегопад"]]){
       const button=document.createElement("button");
       button.type="button";button.className="rs-winter";
       button.setAttribute("role","switch");
       button.setAttribute("aria-checked",String(enabled(key)));
       button.textContent=title;
       button.onclick=()=>{
         save(key,enabled(key)?"0":"1");
         button.setAttribute("aria-checked",String(enabled(key)));
         skySetup();decorate();
       };
       controls.append(button);
     }
   }
   skySetup();decorate();
   if(document.documentElement.dataset.mobileLook!=="noir")return;
   const artist=content.querySelector(".artist-hero");
  if(artist&&!content.querySelector(".noir-artist-nav")){
    const navigation=document.createElement("nav");navigation.className="noir-artist-nav";navigation.setAttribute("aria-label","Разделы исполнителя");
    const albums=[...content.querySelectorAll(".section")].find(section=>section.querySelector("h2")?.textContent.includes("Альбомы"));
    for(const [label,target] of [["Популярное",content.querySelector(".ar-top")],["Альбомы",albums],["Похожие",content.querySelector("#a-sim")]]){
      if(!target)continue;const button=document.createElement("button");button.textContent=label;button.onclick=()=>content.scrollTo({top:content.scrollTop+target.getBoundingClientRect().top-content.getBoundingClientRect().top-68,behavior:S.settings.animation===false?"instant":"smooth"});navigation.append(button);
    }
    artist.after(navigation);
  }

 }
 new MutationObserver(refreshWinter).observe(document.getElementById("content"),{childList:true});
 new MutationObserver(refreshWinter).observe(document.documentElement,{attributes:true,attributeFilter:["data-mobile-look","data-fx"]});
 for(const e of ["blur","focus","visibilitychange","fullscreenchange"])window.addEventListener(e,pause,true);
 motion.addEventListener("change",skySetup);
 refreshWinter();
})();

/* Lyrics companions. Use the same audio clock and analyser as My Wave. */
(() => {
  const panel=document.querySelector("#lyrics"), q=s=>panel.querySelector(s);
  const menu=document.createElement("dialog");
  menu.id="ly-tools";
  menu.setAttribute("aria-label","Текст и фон");
  menu.innerHTML='<header><b>Текст и фон</b><button aria-label="Закрыть" data-close>Готово</button></header>'+
    '<h3>Перевод на русский</h3><p>При выборе сервиса строки этой песни отправятся ему для перевода. Перевод виден до закрытия текста.</p>'+
    '<div class="lt-group"><button data-lang="">Оригинал</button><button data-lang="google">Google · авто</button><button data-lang="memory">MyMemory · с английского</button></div>'+
    '<output aria-live="polite"></output><h3>Фон</h3><div class="lt-group"><button data-lybg="art">Обложка</button><button data-lybg="light">Свет</button><button data-lybg="lines">Рельеф</button></div>'+
    '<button data-file>Выбрать видео с телефона</button><input type="file" accept="video/*" hidden>'+
    '<label hidden>Сдвиг видео <span></span><input type="range" min="-15" max="15" step=".25" value="0"></label>'+
    '<p>Видео без звука следует за треком. Короткие фрагменты повторяются. При закрытии текста видео отключится. Файл останется на телефоне.</p>';
  panel.append(menu);
  const control=document.createElement("button");
  control.id="ly-more"; control.setAttribute("aria-label","Перевод и фон");control.textContent="•••";
  q(".ly-options").append(control);
  const status=menu.querySelector("output"), file=menu.querySelector('input[type=file]'), offset=menu.querySelector("input[type=range]");
  let key,provider="",task,cache=new Map(),mode="art",film,url,last=0,level=0,blocked=false;
  const canvas=document.createElement("canvas");
  canvas.id="ly-art";canvas.hidden=true;q(".ly-bg").after(canvas);
  const ctx=canvas.getContext("2d");
  const mark=()=>{
    for(const b of menu.querySelectorAll("[data-lang]"))b.setAttribute("aria-pressed",String(provider===b.dataset.lang));
    for(const b of menu.querySelectorAll("[data-lybg]"))b.setAttribute("aria-pressed",String(mode===b.dataset.lybg));
    offset.parentElement.hidden=!film;
    q("[data-file]").textContent=film?"Заменить видео":"Выбрать видео с телефона";
    control.classList.toggle("used",!!provider || mode!=="art");
  };
  control.onclick=()=>{mark();menu.showModal();menu.scrollTop=0};
  q("[data-close]").onclick=()=>menu.close();
  menu.onclick=e=>{if(e.target===menu && e.clientY<menu.getBoundingClientRect().top)menu.close()};
  function paint(){
    const children=q("#ly-lines").children;
    LY.lines?.forEach((line,i)=>{
      const node=children[i];if(!node)return;
      const text=provider && !line.gap && cache.get(provider+":"+line.text);
      let label=node.querySelector(".wave-ly-translation");
      if(!text){label?.remove();return}
      if(!label){label=document.createElement("span");label.className="wave-ly-translation";node.append(label)}
      label.textContent=text;
    });
    if(lyOpen())lySync(true);
  }
  async function translate(text,signal){
    const google=provider==="google";
    const target=google?"https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=ru&dt=t&q=":"https://api.mymemory.translated.net/get?langpair=en%7Cru&q=";
    if(!google && new Blob([text]).size>500)throw Error("length");
    const res=await fetch(target+encodeURIComponent(text),{signal,credentials:"omit",referrerPolicy:"no-referrer",cache:"no-store"});
    if(!res.ok)throw Error(String(res.status));
    const data=await res.json();
    if(data.quotaFinished || Number(data.responseStatus)===429)throw Error("429");
    const result=google?data[0]?.map(x=>x[0]).join(""):Number(data.responseStatus)===200 && data.responseData?.translatedText;
    if(!result || typeof result!=="string")throw Error("response");
    return result.trim();
  }
  async function start(name){
    task?.abort();provider=name;mark();paint();status.textContent="";
    if(!name)return;
    if(!navigator.onLine){provider="";mark();status.textContent="Для перевода подключитесь к интернету";return}
    const job=task=new AbortController(), id=key;
    const lines=[...new Set((LY.lines||[]).filter(l=>!l.gap&&l.text?.trim()&&/[^\s\d\p{P}]/u.test(l.text)).map(l=>l.text))];
    if(!lines.length){status.textContent="Текст пока недоступен";provider="";mark();return}
    let done=0;
    for(const text of lines){
      if(job!==task||id!==key||!lyOpen())return;
      const k=name+":"+text;
      if(!cache.has(k)){
        status.textContent="Переводим · "+done+" из "+lines.length;
        const timer=setTimeout(()=>job.abort(),12000);
        try{
          const value=await translate(text,job.signal);
          if(job!==task||key!==id||!lyOpen()||job.signal.aborted)return;
          cache.set(k,value);paint();
        }catch(error){
          if(task!==job)return;
          status.textContent=(error.message==="429"?"Лимит сервиса исчерпан.":"Не удалось перевести строку.")+" Выберите другой сервис или нажмите ещё раз.";
          if(!menu.open)toast(status.textContent);
          return;
        }finally{clearTimeout(timer)}
        await new Promise(resolve=>setTimeout(resolve,300));
      }
      done++;
    }
    if(task===job)status.textContent="Переведено уникальных строк · "+done;
  }
  menu.querySelectorAll("[data-lang]").forEach(b=>b.onclick=()=>start(b.dataset.lang));
  function release(){
    if(film){film.onerror=null;film.pause();film.removeAttribute("src");film.load();film.remove();film=null;URL.revokeObjectURL(url)}
    panel.classList.remove("with-film");blocked=false;
  }
  function background(next,save=true){
    release();mode=next;canvas.hidden=!["light","lines"].includes(next);level=0;last=0;
    if(save)try{localStorage.setItem("wave.ly.canvas",mode)}catch{}
    mark();
  }
  menu.querySelectorAll("[data-lybg]").forEach(b=>b.onclick=()=>{background(b.dataset.lybg);menu.close()});
  let picking;
  q("[data-file]").onclick=()=>{picking=key;file.click()};
  file.onchange=()=>{
    const blob=file.files[0];file.value="";
    if(!blob || picking!==key || !lyOpen())return;
    if(blob.type&&!blob.type.startsWith("video/"))return toast("Выберите видео");
    background("film",false);
    const v=film=document.createElement("video");
    v.muted=v.defaultMuted=v.playsInline=true;v.preload="auto";v.id="ly-film";v.setAttribute("aria-hidden","true");
    v.onerror=()=>{if(v===film){background("art");toast("Телефон не смог открыть видео. Попробуйте MP4.")}};
    v.onloadeddata=()=>{if(film===v){panel.classList.add("with-film");tick(true)}};
    url=URL.createObjectURL(blob);v.src=url;canvas.after(v);offset.value=0;offset.oninput();mark();menu.close();
  };
  offset.oninput=()=>{offset.previousElementSibling.textContent=offset.value+" с";tick(true)};
  function tick(force=false){
    if(document.hidden||S.bg||!lyOpen()){film?.pause();return}
    const now=performance.now();
    if(!film && canvas.hidden)return;
    if(!force && now-last<(film?100:33))return;
    last=now;
    const paused=audio.paused||audio.ended||audio.seeking||audio.readyState<3;
    if(film){
      const v=film;
      if(!v.duration||!Number.isFinite(v.duration))return;
      const target=Math.max(0,audio.currentTime+Number(offset.value))%v.duration;
      if(!v.seeking && Math.abs(v.currentTime-target)>(force ? .04 : .28))v.currentTime=target;
      if(v.playbackRate!==audio.playbackRate)v.playbackRate=audio.playbackRate;
      if(paused||audio.currentTime+Number(offset.value)<0)v.pause();
      else if(v.paused&&!blocked)v.play().catch(e=>{if(v===film&&e.name!=="AbortError"){blocked=true;background("art");toast("Видеоряд недоступен на этом устройстве")}});
      return;
    }
    if(canvas.hidden||!ctx)return;
    const still=paused||lyricMotion.matches||S.settings?.animation===false||root.dataset.waveEconomy==="1";
    if(still && canvas.dataset.still===mode && !force)return;
    canvas.dataset.still=still?mode:"";
    const w=256,h=Math.min(680,Math.round(w*innerHeight/innerWidth));
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
    level+=(Math.min(1,window.waveLyricsEnergy()||0)-level)*.25;
    const t=audio.currentTime*.52;
    ctx.clearRect(0,0,w,h);
    if(mode==="lines"){
      ctx.lineWidth=.85;ctx.strokeStyle="rgba(226,216,255,.55)";
      for(let j=0;j<32;j++){
        ctx.beginPath();
        for(let x=0;x<=w;x+=4){
          const y=h*.53+j*5-(32+level*56)*Math.sin(x*.022+t+j*.09)*Math.sin(Math.PI*x/w);
          ctx.lineTo(x,y);
        }
        ctx.stroke();
      }
    }else{
      for(let j=0;j<3;j++){
        const x=w*(.5+.52*Math.sin(t*.56+j*2)),y=h*(.5+.4*Math.cos(t*.75+j*2));
        const g=ctx.createRadialGradient(x,y,0,x,y,145+level*90);
        g.addColorStop(0,["#8055dc","#327db3","#c34266"][j]);g.addColorStop(1,"transparent");ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
      }
    }
  }
  function reset(){
    picking=null;
    task?.abort();task=null;cache.clear();provider="";status.textContent="";menu.close();background("art",false);key=null;
  }
  window.lyCompanion={tick,reset,paint,load(id){
    if(id===key)return;
    reset();key=id;
    try{const saved=localStorage.getItem("wave.ly.canvas");if(["light","lines"].includes(saved))background(saved,false)}catch{}
  }};
  document.addEventListener("visibilitychange",()=>{if(document.hidden)film?.pause()});
})();
