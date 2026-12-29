"use strict";
/* Reports are shared after review as a local text file or via the clipboard.
   Never send log data through a web link. */
(() => {
  const root = document.documentElement;
  if (!root.hasAttribute("data-mobile")) return;

  const NATIVE = window.WaveAndroid || null;
  // the report goes to the developer in person (his choice: the chat with @XANTEPMK, not the channel)
  const CHANNEL_URL = "https://t.me/XANTEPMK";

  /* модель и версия Android из userAgent WebView: "…(Linux; Android 14; SM-A536B Build/…; wv)…" */
  function deviceInfo() {
    const ua = navigator.userAgent || "";
    if (/iPhone|iPad|iPod/.test(ua) || window.__waveNA) {
      const version=(/OS ([\d_]+)/.exec(ua)?.[1]||"").replaceAll("_",".");
      return {model:/iPad/.test(ua)?"iPad":"iPhone",android:version||"неизвестно"};
    }
    const m = /\(([^)]*)\)/.exec(ua);
    let android = "неизвестно", model = "неизвестно";
    if (m) {
      const parts = m[1].split(";").map((s) => s.trim());
      const ai = parts.findIndex((p) => /^Android/.test(p));
      if (ai >= 0) {
        android = (/^Android\s+([0-9.]+)/.exec(parts[ai]) || [])[1] || "неизвестно";
        for (let i = ai + 1; i < parts.length; i++) {
          const p = parts[i];
          if (!p || p === "wv" || /^Build\//.test(p)) continue;
          model = p.replace(/\s*Build\/.*$/i, "").trim() || "неизвестно";
          break;
        }
      }
    }
    return { android, model };
  }

  const key="wave.events.v2";
  let history=[];
  try{history=JSON.parse(localStorage.getItem(key)||"[]").filter(x=>typeof x==="string").slice(-500)}catch{}
  // Only store event categories, not request payloads, track IDs or user input.
  function record(label){
    if(history.length&&history.at(-1).slice(25)===label&&Date.now()-Date.parse(history.at(-1).slice(0,24))<1000)return;
    history.push(new Date().toISOString()+" "+label);
    if(history.length>500)history.shift();
    try{localStorage.setItem(key,JSON.stringify(history))}catch{}
  }
  window.waveDiagnostic=(kind,error)=>{
    const msg=String(error?.message||"");
    const code=msg.match(/\b[45]\d\d\b/)?.[0]||(/timeout|времени|timed out/i.test(msg)?"таймаут":/network|fetch|сеть/i.test(msg)?"сеть":/auth|вход/i.test(msg)?"авторизация":"сбой");
    record(kind+" · "+(error?.name==="TypeError"?"TypeError · ":"")+code);
  };
  window.addEventListener("error",e=>{
    if(e.error||e.message)window.waveDiagnostic("JS "+(String(e.filename||"").match(/\/([\w-]+\.js)\b/)?.[1]||"интерфейс")+":"+(e.lineno||0)+":"+(e.colno||0),e.error);
    else if(e.target?.tagName==="SCRIPT")record("Ошибка загрузки модуля");
  },true);
  window.addEventListener("unhandledrejection",e=>window.waveDiagnostic("Необработанная ошибка",e.reason));
  for(const name of ["online","offline"])window.addEventListener(name,()=>record(name==="online"?"Сеть доступна":"Нет сети"));
  document.addEventListener("visibilitychange",()=>record(document.hidden?"В фоне":"На экране"));
  document.addEventListener("click",e=>{
    const cmd=e.target.closest?.("[data-cmd],[data-go]")?.dataset;
    const action=cmd?.cmd||cmd?.go;
    if(action&&/^[a-z-]{1,28}$/.test(action))record("Действие · "+action);
  },true);
  record("Запуск Wave");
  const redact=line=>line
    .replace(/(?:https?:\/\/|https?%3A%2F%2F|wave-media:\/\/|file:\/\/|data:)[^\s"'<>]+/gi,"[адрес скрыт]")
    .replace(/(?:authorization|bearer|cookie|secret|password|token|signature|policy|key-pair-id|пароль|api.?key|recovery_code|session|oauth|userdata|payload|eyJ)[^\n]*/gi,"[скрыто]")
    .replace(/[\w.+-]+@[\w.-]+|[\w-]{32,}|(?:\/(?:data|private|var|storage)\/)\S+/g,"[скрыто]");
  window.wavePlaybackEvent=record;
  window.addEventListener("error",event=>{
    if(event.target?.tagName==="AUDIO")record("Ошибка аудио · "+(event.target.error?.code||"—"));
  },true);
  let infoP=null;
  function collect(){
    return infoP||=(async()=>{
      const dev=deviceInfo(),wave=NATIVE?.version?.()||S.version||"—";
      let core="", timer;
      try{
        const response=await Promise.race([api("logs"),new Promise((_,reject)=>{
          timer=setTimeout(()=>reject(Error("timeout")),4000);
        })]);
        core=String(response.log||"").split("\n").map(redact).filter(Boolean).reverse().join("\n");
      }catch{core="Журнал ядра недоступен"}finally{clearTimeout(timer)}
      const log="События Wave · последние 500\n"+history.slice().reverse().map(redact).join("\n")+"\n\nЖурнал ядра · новые сверху\n"+(core||"Нет записей");
      return {dev,wave,log};
    })();
  }
  const attachment=i=>"Устройство: "+i.dev.model+"\niOS: "+i.dev.android+"\nWave: "+i.wave+" (iOS 82)"+"\n\n"+i.log;
  const compose=(text,i)=>"#wavebug\nОписание: "+(text.trim()||"(не указано)")+"\n\n"+attachment(i);
  async function copyText(text){
    if(NATIVE?.copy)return NATIVE.copy(text);
    return navigator.clipboard.writeText(text);
  }
  function parts(text){
    const out=[];
    while(text.length>3500){
      let end=text.lastIndexOf("\n",3499)+1;
      if(end<1800)end=/[\uD800-\uDBFF]/.test(text[3499])?3499:3500;
      out.push(text.slice(0,end));text=text.slice(end);
    }
    out.push(text);
    return out.map((s,i)=>out.length===1?s:"#wavebug "+(i+1)+"/"+out.length+"\n"+s);
  }
  async function shareFile(text){
    const bridge=window.WavePlaybackEnvironment;
    if(bridge?.shareReport && bridge.shareReport(text))return;
    if(NATIVE?.shareReport){
      await NATIVE.shareReport(text);
      return;
    }
    if(navigator.share && navigator.canShare && typeof File==="function"){
      const files=[new File([text],"Wave-report.txt",{type:"text/plain"})];
      if(navigator.canShare({files}))return navigator.share({files});
    }
    throw Error("file");
  }
  function openChat(){
    if(NATIVE?.openUrl)NATIVE.openUrl(CHANNEL_URL);
    else window.open(CHANNEL_URL,"_blank","noopener,noreferrer");
  }
  let el = null;
  const close = () => {
    if (!el) return;
    const x = el;
    el = null;
    x.classList.add("out");
    setTimeout(() => x.remove(), 320);
  };

  async function open() {
    close();
    infoP = null;
    el = document.createElement("div");
    el.className = "rp";
    el.id = "report";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", "Сообщить об ошибке");
    el.innerHTML =
      `<div class="rp-card">` +
      `<button class="rp-x" data-rp-cancel aria-label="Закрыть"><svg viewBox="0 0 24 24" fill="none"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>` +
      `<h2>Сообщить об ошибке</h2>` +
      `<p>Проверьте журнал. Чтобы отправить его одним файлом, выберите Telegram и чат @XANTEPMK.</p>` +
      `<textarea class="rp-ta" maxlength="8000" placeholder="Что случилось? Какие шаги к этому привели?"></textarea>` +
      `<details open class="rp-meta"><summary>Что приложится к отчёту</summary><pre>Собираю данные…</pre></details>` +
      `<div class="rp-btns">` +
      `<button class="rp-btn acc" data-rp-send disabled>Отправить отчёт файлом</button>` +
      `<button class="rp-btn ghost" data-rp-chat disabled>Скопировать и открыть Telegram</button>` +
      `<div class="rp-note" role="status" data-rp-note></div>` +
      `<div class="rp-row"><button class="rp-btn ghost" data-rp-copy disabled>Копировать всё</button><button class="rp-btn ghost" data-rp-cancel>Закрыть</button></div>` +
      `</div></div>`;
    document.body.appendChild(el);
    const ta = el.querySelector(".rp-ta");
    const pre = el.querySelector(".rp-meta pre");
    const dialog=el, send=dialog.querySelector("[data-rp-send]"), chat=dialog.querySelector("[data-rp-chat]");
    const copy=dialog.querySelector("[data-rp-copy]"), note=dialog.querySelector("[data-rp-note]");
    let data, index=0, busy=false;
    const buttons=disabled=>{for(const b of [send,chat,copy])b.disabled=disabled};
    function refresh(){
      index=0;
      note.textContent="";
      chat.textContent="Скопировать и открыть Telegram";
    }
    ta.oninput=refresh;
    collect().then(i=>{
      if(dialog!==el)return;
      data=i;
      pre.textContent=attachment(data);
      buttons(false);
    }).catch(()=>{
      if(dialog!==el)return;
      pre.textContent="Журнал недоступен";
      data={dev:deviceInfo(),wave:"—",log:pre.textContent};
      buttons(false);
    });
    dialog.addEventListener("click",async e=>{
      if(dialog!==el)return;
      if(e.target.closest("[data-rp-cancel]") || e.target===dialog)return close();
      const b=e.target.closest("[data-rp-send],[data-rp-chat],[data-rp-copy]");
      if(!b||busy||!data)return;
      const full=compose(ta.value,data);
      busy=true;buttons(true);
      try{
        if(b===send){
          note.textContent="Выберите Telegram и чат @XANTEPMK.";
          await shareFile(full);
        }else if(b===copy){
          await copyText(full);
          note.textContent="Отчёт скопирован полностью.";
        }else{
          const chunks=parts(full), part=index;
          await copyText(chunks[part]);
          if(dialog!==el || full!==compose(ta.value,data))return;
          openChat();
          index=(part+1)%chunks.length;
          note.textContent=(chunks.length>1 ? "Скопирована часть "+(part+1)+" из "+chunks.length+". " : "Отчёт скопирован. ")+"Вставьте текст в чат @XANTEPMK.";
          chat.textContent=index ? "Скопировать часть "+(index+1)+" из "+chunks.length+" и открыть чат" : "Скопировать и открыть Telegram";
        }
      }catch(error){
        note.textContent=error?.name==="AbortError"?"Отправка отменена.":b===send?
          "Не удалось открыть отправку файла. Скопируйте текст и откройте Telegram.":"Скопируйте журнал вручную и отправьте его @XANTEPMK.";
      }finally{busy=false;buttons(false)}
    });
  }

  window.waveExtraSettings = (st) => {
    const card = [...st.querySelectorAll(".scard")].find(
      (c) => (c.querySelector("h2")?.textContent || "").trim() === "О программе",
    );
    if (!card || card.querySelector("[data-rp-open]")) return;
    card.insertAdjacentHTML(
      "beforeend",
      `<div class="row"><div class="lbl"><b>Сообщить об ошибке</b><small>Соберём модель телефона, iOS, версию Wave и журнал — отправите в Telegram</small></div><button class="btn sm acc" data-rp-open>Открыть</button></div>` +
        `<div class="row"><div class="lbl"><b>Проверить обновления</b><small>Новые версии публикуются в Telegram-канале Wave</small></div><button class="btn sm ghost" data-upd-check>Проверить</button></div>`,
    );
    card.querySelector("[data-rp-open]").onclick = () => open();
    card.querySelector("[data-upd-check]").onclick = () => window.waveUpd?.check(true);
  };
})();
