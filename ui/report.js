"use strict";
/* Wave Android — ТЗ 3.1.1: форма «Сообщить об ошибке».
   Собирает: описание пользователя + модель телефона и версию Android (из userAgent WebView),
   версию Wave (NATIVE.version() / S.version) и хвост журнала ядра (команда api("logs") → data/startup.log).
   Отправка — сценарий Б ТЗ: текст кладётся в буфер обмена и открывается канал разработчика в Telegram.
   Точка входа — строка в карточке «О программе» настроек (через хук window.waveExtraSettings из app.js). */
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
      let core="";
      try{core=String((await api("logs")).log||"").split("\n").map(redact).filter(Boolean).reverse().join("\n")}catch{core="Журнал ядра недоступен"}
      const log="События Wave · последние 500\n"+history.slice().reverse().join("\n")+"\n\nЖурнал ядра · новые сверху\n"+(core||"Нет записей");
      return {dev,wave,log};
    })();
  }
  const attachment=i=>"Устройство: "+i.dev.model+"\niOS: "+i.dev.android+"\nWave: "+i.wave+" (iOS 78)"+"\n\n"+i.log;
  const compose=(text,i)=>"#wavebug\nОписание: "+(text.trim()||"(не указано)")+"\n\n"+attachment(i);
  async function copyText(text){
    if(NATIVE?.copy)return NATIVE.copy(text);
    return navigator.clipboard.writeText(text);
  }
  function parts(text){
    const out=[];
    while(text.length>1750){
      let end=text.lastIndexOf("\n",1749)+1;
      if(end<900)end=/[\uD800-\uDBFF]/.test(text[1749])?1749:1750;
      out.push(text.slice(0,end));text=text.slice(end);
    }
    out.push(text);
    return out.map((s,i)=>out.length===1?s:"#wavebug "+(i+1)+"/"+out.length+"\n"+s);
  }
  function openChat(text){
    const url=CHANNEL_URL+"?text="+encodeURIComponent(text);
    if(NATIVE?.openUrl)NATIVE.openUrl(url);else window.open(url,"_blank");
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
      `<p>Опишите, что произошло. Проверьте журнал ниже. Telegram откроет черновик. Длинный отчёт можно отправить по частям.</p>` +
      `<textarea class="rp-ta" placeholder="Что случилось? Какие шаги к этому привели?"></textarea>` +
      `<details open class="rp-meta"><summary>Что приложится к отчёту</summary><pre>Собираю данные…</pre></details>` +
      `<div class="rp-btns">` +
      `<button class="rp-btn acc" data-rp-send>Отправить в Telegram</button>` +
      `<div class="rp-row"><button class="rp-btn ghost" data-rp-copy>Скопировать</button><button class="rp-btn ghost" data-rp-cancel>Отмена</button></div>` +
      `</div></div>`;
    document.body.appendChild(el);
    const ta = el.querySelector(".rp-ta");
    const pre = el.querySelector(".rp-meta pre");
    collect()
      .then((i) => {
        if (!el) return;
        pre.textContent=attachment(i);
      })
      .catch(() => {
        if (el) pre.textContent = "Не удалось собрать данные";
      });
    let index=0;
    ta.oninput=()=>{index=0;ta.closest(".rp-card").querySelector("[data-rp-send]").textContent="Отправить в Telegram"};
    el.addEventListener("click", async (e) => {
      if (e.target.closest("[data-rp-cancel]")) return close();
      if (e.target === el) return close();
      if (e.target.closest("[data-rp-copy]")) {
        try{await copyText(compose(ta.value, await collect()))}catch{return toast("Не удалось скопировать отчёт")}
        toast("Скопировано", 3000);
        return;
      }
      if (e.target.closest("[data-rp-send]")) {
        const b = e.target.closest("[data-rp-send]");
        b.disabled = true;
        b.textContent = "Готовлю…";
        try {
          const full = compose(ta.value, await collect());
          const chunks=parts(full);
          if(index===0)await copyText(full).catch(()=>{});
          openChat(chunks[index]);
          if(++index>=chunks.length){close();return}
          b.disabled=false;
          b.textContent="Отправить часть "+(index+1)+" из "+chunks.length;
        } catch (err) {
          toast("Не удалось отправить: " + (err && err.message ? err.message : "ошибка"), 5000);
          b.disabled = false;
          b.textContent = "Отправить в Telegram";
        }
      }
    });
  }

  /* строки в карточке «О программе» — app.js вызывает это после сборки мобильных настроек */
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
