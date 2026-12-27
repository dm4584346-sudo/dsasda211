"use strict";
/* Wave Android — the touch layer over the desktop interface (app/ui/app.js runs unchanged before this file).
   • the tab bar (Моя волна / Для вас / Поиск / Коллекция / Ещё) and the side panel as a drawer;
   • a long press works as the right click (track menus, playlist menus…);
   • the Android «Назад» button, the media notification and its buttons;
   • controls of the full-screen player for fingers (on the PC they appear on hover). */
(() => {
  const NATIVE = window.WaveAndroid || null;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const ico = (id) => `<svg><use href="#i-${id}"/></svg>`;
  const body = document.body;
  // Android reports cutout insets separately so the background still fills the screen.
  const syncSafeInsets = () => {
    try {
      const raw = NATIVE && typeof NATIVE.safeInsets === "function" ? NATIVE.safeInsets() : "0,0,0";
      const values = String(raw).split(",").map(v => Math.max(0, Math.min(160, Number(v) || 0)));
      ["top", "left", "right"].forEach((side, i) => document.documentElement.style.setProperty(`--m-safe-${side}`, `${values[i] || 0}px`));
    } catch { /* CSS safe-area and a small default margin remain as fallbacks. */ }
  };
  syncSafeInsets();
  [250, 1000, 2500].forEach(ms => setTimeout(syncSafeInsets, ms));
  addEventListener("resize", syncSafeInsets, {passive:true});
  addEventListener("orientationchange", () => setTimeout(syncSafeInsets, 250), {passive:true});
  // S (the state of app.js) is a top-level const of the classic script: visible here by name, not as window.S
  const hasS = () => typeof S !== "undefined";

  /* ---------- tab bar (four icons, no labels) + the header (profile · title · search) ---------- */
  // the own icon of «Моя волна»: two flowing waves (not the burst of Yandex Music)
  const sym = document.querySelector("svg.sym defs");
  if (sym && !document.getElementById("i-mwave"))
    sym.insertAdjacentHTML(
      "beforeend",
      // the wave of the user's logo: an outer ribbon (hooks at the ends, a tall crest in the middle) and an inner one
      // woven through it under the crest
      // ribbon 1: the left hook, the left valley, a low hump in the middle, the right valley;
      // ribbon 2: from the left valley over the tall crest, the right valley and the right hook — drawn over ribbon 1,
      // which is a bit darker, so they look woven
      // (symmetric: the left hook of ribbon 1 is the mirror of the right hook of ribbon 2 around x = 25)
      '<symbol id="i-mwave" viewBox="0 0 50 30">' +
        '<path d="M3 13.5C8.5 13.5 12.6 26 16.4 22.4 19.4 19.6 21.6 15.2 25 15.2 28.4 15.2 30.6 19.6 33.6 22.4" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" opacity=".72"/>' +
        '<path d="M16.4 22.4C19.4 16.4 21.2 4.5 25 4.5 28.8 4.5 30.6 16.4 33.6 22.4 37.4 26 41.5 13.5 47 13.5" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>' +
        "</symbol>",
    );
  // «Друзья и комнаты»: два силуэта (как в Яндекс Музыке), стиль «i-user» (заливка)
  if (sym && !document.getElementById("i-hist"))
    sym.insertAdjacentHTML(
      "beforeend",
      '<symbol id="i-hist" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M3.5 12a8.5 8.5 0 1 0 2.5-6M3.5 4.5V9H8"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M12 7.6V12l3 2"/></symbol>' +
        '<symbol id="i-dl" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M12 3.5v11M7.5 10l4.5 4.5 4.5-4.5M4.5 15.5v2.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-2.5"/></symbol>',
    );
  if (sym && !document.getElementById("i-pals"))
    sym.insertAdjacentHTML(
      "beforeend",
      '<symbol id="i-pals" viewBox="0 0 24 24">' +
        '<circle cx="9" cy="8" r="3.7"/>' +
        '<path d="M2.6 20c.5-4 3-6.1 6.4-6.1 3.4 0 5.9 2.1 6.4 6.1z"/>' +
        '<circle cx="17" cy="9.4" r="2.9"/>' +
        '<path d="M15.6 14.2c3 .1 5.2 1.9 5.8 5.8h-5.9c-.3-2.3-1.1-4.2-2.4-5.5.8-.2 1.6-.3 2.5-.3z"/>' +
        "</symbol>",
    );
  const TABS = [
    ["wave", "mwave", "Моя волна"],
    ["home", "notes", "Для вас и тренды"],
    ["pals", "pals", "Друзья и комнаты"],
    ["collection", "library", "Коллекция"],
  ];
  const tabs = document.createElement("nav");
  tabs.id = "m-tabs";
  tabs.innerHTML = TABS.map(([k, i, t]) => `<button data-m-tab="${k}" aria-label="${t}">${ico(i)}<span>${t}</span></button>`).join("");
  // 4.20: every skin is its own interface — Spotify names the tabs like the Spotify app (the labels show only there)
  const SP_TABS = { wave: "Моя волна", home: "Главная", pals: "Друзья", collection: "Медиатека" };
  const skinOf = () => document.documentElement.dataset.skin || "wave";
  body.appendChild(tabs);
  const ROOTS = new Set(["wave", "home", "pals", "friends", "listen", "account", "collection"]);
  const head = document.createElement("header");
  head.id = "m-head";
  head.innerHTML =
    `<button class="m-hb" id="m-left" aria-label="Профиль"><span class="m-profile-photo" aria-hidden="true">W</span></button>` +
    `<div class="m-ht" id="m-title"></div>` +
    `<button class="m-hb" id="m-search" aria-label="Поиск">${ico("search")}</button>`;
  ($(".main") || body).appendChild(head);
  $("#m-left").addEventListener("click", () => {
    if (!hasS()) return;
    if (S.route === "collection") go("settings");
    else if (ROOTS.has(S.route)) go("profile");
    else if (typeof navBack === "function" && S.back.length) navBack();
    else go("wave");
  });
  $("#m-search").addEventListener("click", () => hasS() && go("search"));
  const TITLES = {
    // before the first track the logo, while music plays «Моя волна» (CSS switches them by body.m-started)
    wave: `<span class="m-logo"><img src="assets/logo.png" data-logo alt=""><b>Wave</b></span><b class="m-mw">Моя волна</b>`,
    collection: `<b>Коллекция</b><small>Вся ваша музыка — <em>без цензуры</em></small>`,
    pals: "<b>Друзья и комнаты</b>",
    friends: "<b>Друзья</b>",
    listen: "<b>Слушать вместе</b>",
    account: "<b>Настройки</b>",
    "collection:pl": "<b>Плейлисты</b>",
    "collection:al": "<b>Альбомы</b>",
    "collection:mix": "<b>Микс</b>",
  };
  const profileButton = $("#m-left");
  let shownAvatar, shownInitial, shownOwner;
  function syncAvatar() {
    const profile = hasS() && S.settings?.profile;
    const url = profile && !profile.avatarRemoved ? profile.avatar || "" : "";
    const initial = Array.from(String(profile?.nick || "").trim())[0]?.toUpperCase() || "W";
    const owner = window.WaveSocial?.accountId?.();
    if (shownAvatar === url && shownInitial === initial && shownOwner === owner) return;
    shownAvatar = url;
    shownInitial = initial;
    shownOwner = owner;
    const face = document.createElement("span");
    face.className = "m-profile-photo";
    face.setAttribute("aria-hidden", "true");
    face.textContent = initial;
    profileButton.replaceChildren(face);
    if (!url) return;
    const image = new Image();
    image.alt = "";
    image.referrerPolicy = "no-referrer";
    image.onload = () => {
      if (profileButton.firstChild === face) face.replaceChildren(image);
    };
    image.src = url;
  }
  function syncHead() {
    const r = (hasS() && S.route) || "";
    const root = ROOTS.has(r);
    // «Коллекция»: the gear (settings); the other tabs: the profile; deeper pages: back
    const gear = r === "collection";
    if (root && !gear) syncAvatar();
    else {
      shownAvatar = undefined;
      profileButton.innerHTML = ico(gear ? "settings" : "left");
    }
    $("#m-left").setAttribute("aria-label", gear ? "Настройки" : root ? "Профиль" : "Назад");
    const sk = skinOf();
    let title = TITLES[r] || "";
    // Yandex: «Моя волна» on top, «Коллекция» without the Wave slogan; Spotify: no logo, «Медиатека»
    if (r === "wave" && sk === "yandex") title = '<b class="m-mw m-mw-ym">Моя волна</b>';
    if (r === "wave" && sk === "spotify") title = '<span class="m-logo"><img src="assets/logo.png" data-logo alt=""><b>Wave</b></span>';
    if (r === "collection" && sk !== "wave") title = `<b>${sk === "spotify" ? "Медиатека" : "Коллекция"}</b>`;
    if(r==="wave" && document.documentElement.dataset.mobileLook==="noir")
      title='<button class="rs-picks" data-go="noir-picks">Подборки Noir ›</button>';
    $("#m-title").innerHTML = title;
    for (const b of $$("#m-tabs button")) {
      const t = TABS.find((x) => x[0] === b.dataset.mTab);
      const sp = b.querySelector("span");
      if (t && sp) {
        sp.textContent = ({wave:"Волна",home:"Главная",pals:"Друзья",collection:sk==="spotify"?"Медиатека":"Коллекция"})[t[0]];
        b.setAttribute("aria-label", t[2]);
      }
    }
    // 4.20: the header logo follows the accent colour like the other logos
    const lg = $("#m-title img[data-logo]");
    if (lg && typeof LOGO !== "undefined" && LOGO.url) lg.src = LOGO.url;
    head.classList.toggle("on-wave", r === "wave");
  }
  const contentEl = $("#content");
  contentEl && contentEl.addEventListener("scroll", () => head.classList.toggle("solid", contentEl.scrollTop > 24), { passive: true });
  // the dimming goes inside .app, right under the side panel: .app is its own stacking context (z-index of the PC
  // styles), so a scrim outside of it covered the panel too
  const scrim = document.createElement("div");
  scrim.id = "m-scrim";
  ($("#app") || body).appendChild(scrim);
  const drawer = (on) => body.classList.toggle("m-drawer", on);
  scrim.addEventListener("click", () => drawer(false));
  tabs.addEventListener("click", (e) => {
    const b = e.target.closest("[data-m-tab]");
    if (!b) return;
    const k = b.dataset.mTab;
    drawer(false);
    closeOverlays();
    // no focus left on the tab after a tap (the WebView would draw its focus rectangle around it)
    b.blur();
    if (typeof go === "function") go(k === "pals" && window.WaveSocial ? "friends" : k);
  });
  // any navigation from the drawer closes it
  document.addEventListener(
    "click",
    (e) => {
      if (body.classList.contains("m-drawer") && e.target.closest(".sidebar [data-go], .sidebar .pin, .sidebar a, .sidebar .side-pins button"))
        setTimeout(() => drawer(false), 60);
    },
    true,
  );
  const routeTab = (r) => {
    r = String(r || "");
    if (r === "wave") return "wave";
    if (r === "home" || r.startsWith("ym") || r.startsWith("chart") || r.startsWith("cat") || r === "history") return "home";
    if (r === "pals" || r === "friends" || r === "listen" || r === "account" || r.startsWith("people")) return "pals";
    if (
      r.startsWith("collection") ||
      r === "likes" ||
      r.startsWith("playlist") ||
      r.startsWith("mix") ||
      r === "favartists" ||
      r === "books" ||
      r === "offline"
    )
      return "collection";
    return "";
  };
  let lastRoute = null;
  // Keep the marker independent of tap, focus and pressed states.
  const tabLight = document.createElement("i");
  tabLight.className = "m-tab-light";
  tabLight.setAttribute("aria-hidden", "true");
  tabs.appendChild(tabLight);
  function positionTabLight(animate) {
    const active = tabs.querySelector("button.on");
    if (!active || !tabs.clientWidth) {
      tabs.removeAttribute("data-lit");
      return;
    }
    const x = active.offsetLeft + active.offsetWidth / 2;
    tabLight.toggleAttribute("data-slide", animate && tabs.hasAttribute("data-lit") &&
      S.settings?.animation !== false && !body.classList.contains("no-anim"));
    tabLight.style.setProperty("--tab-x", x + "px");
    tabs.setAttribute("data-lit", "");
  }
  if (window.ResizeObserver) new ResizeObserver(() => positionTabLight(false)).observe(tabs);
  else window.addEventListener("resize", () => positionTabLight(false));

  function syncTabs() {
    const r = hasS() && S.route;
    if (r === lastRoute) {
      if (ROOTS.has(r) && r !== "collection") syncAvatar();
      return;
    }
    lastRoute = r;
    const t = routeTab(r) || (S.back||[]).slice().reverse().map(routeTab).find(Boolean) || "wave";
    for (const b of $$("#m-tabs button")) { b.classList.toggle("on", b.dataset.mTab === t); b.setAttribute("aria-current",b.dataset.mTab===t?"page":"false"); }
    positionTabLight(true);
    syncHead();
  }
  setInterval(syncTabs, 250);
  new MutationObserver(() => { lastRoute = null; syncTabs(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-skin","data-mobile-look"] });

  /* ---------- overlays the Android «Назад» closes first ---------- */
  function closeOverlays() {
    const menu = $("#menu");
    if (menu && !menu.hidden) {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      menu.hidden = true;
      return true;
    }
    return false;
  }
  const visible = (el) => el && !el.hidden && getComputedStyle(el).display !== "none";
  window.waveBack = () => {
    if (body.classList.contains("m-drawer")) return drawer(false), true;
    if (dismissMenu()) return true;
    const dlg = $("dialog[open]");
    if (dlg && dlg.open) return dlg.close(), true;
    const snd = $("#sndp");
    if (snd && visible(snd) && typeof closeSound === "function") return closeSound(), true;
    if (visible($(".clipbox")) && typeof closeClip === "function") return closeClip(), true;
    if (visible($(".lbox")) && typeof closeLightbox === "function") return closeLightbox(), true;
    const tp = $("#tpanel.on");
    if (tp && visible(tp) && typeof closeTrackPanel === "function") return closeTrackPanel(), true;
    const ly = $("#lyrics");
    if (visible(ly)) return toggleLyrics(false), true;
    const fp = $("#fullplayer");
    if (visible(fp)) {
      if (fpQ()) setQueueMode(false);
      else closeFull();
      return true;
    }
    const q = $("#queue");
    if (visible(q)) return $("#queue-close")?.click(), true;
    if (typeof navBack === "function" && S.back?.length) return navBack(), true;
    if (hasS() && S.route !== "wave" && typeof go === "function") return go("wave"), true;
    return false;
  };
  // Bind the gesture to the layer that was on top when the finger went down.
  function backLayer(){
    const popup=$("dialog[open]");
    if(popup)return popup;
    for(const id of ["#menu","#sndp",".clipbox",".lbox","#tpanel.on","#lyrics","#fullplayer.q","#queue"]){
      const el=$(id);
      if(visible(el))return el;
    }
    return null;
  }
  let backTouch=null;
  const clearBack=()=>{backTouch=null};
  window.addEventListener("touchstart",e=>{
    clearBack();
    if(e.touches.length!==1 || !hasS())return;
    const target=e.target, p=e.touches[0], layer=backLayer();
    if(target.closest("input,textarea,select,[data-seek],[data-vol],[role=slider],.wx-grab,.lbox-img,#m-tabs,#player,.wave-sheet-head"))return;
    if(!layer && (visible($("#fullplayer")) || S.route==="wave" || body.classList.contains("m-drawer")))return;
    let down=!!layer;
    for(let n=target;n && n!==body;n=n.parentElement){
      if(n.scrollWidth>n.clientWidth+3 && /auto|scroll/.test(getComputedStyle(n).overflowX))return;
      if(n.scrollTop>2 && n.scrollHeight>n.clientHeight+3)down=false;
      if(n===layer)break;
    }
    backTouch={layer,route:S.route,x:p.clientX,y:p.clientY,down,at:performance.now()};
  },{capture:true,passive:true});
  window.addEventListener("touchmove",e=>{
    const d=backTouch;
    if(!d)return;
    if(e.touches.length!==1)return clearBack();
    const dx=e.touches[0].clientX-d.x,dy=e.touches[0].clientY-d.y;
    if(!d.dir){
      if(Math.max(Math.abs(dx),Math.abs(dy))<12)return;
      if(Math.abs(dx)>Math.abs(dy)*1.45 && (dx>0 || d.x>innerWidth-54 || d.layer))d.dir="x";
      else if(d.down && dy>Math.abs(dx)*1.45)d.dir="y";
      else return clearBack();
    }
    if(e.cancelable)e.preventDefault();
  },{capture:true,passive:false});
  window.addEventListener("touchcancel",clearBack,true);
  window.addEventListener("touchend",e=>{
    const d=backTouch;
    clearBack();
    if(!d?.dir || !e.changedTouches.length || e.touches.length || d.route!==S.route || d.layer!==backLayer())return;
    const p=e.changedTouches[0],dx=p.clientX-d.x,dy=p.clientY-d.y;
    const distance=d.dir==="x"?Math.abs(dx):dy;
    const threshold=d.dir==="x"?Math.min(96,innerWidth*.22):95;
    if(distance<threshold && !(distance>=45 && distance/(performance.now()-d.at)>.55))return;
    if(e.cancelable)e.preventDefault();
    e.stopImmediatePropagation();
    window.waveBack();
    syncTabs();
  },{capture:true,passive:false});


  /* ---------- long press = right click ---------- */
  let lp = null;
  document.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      const target = e.target;
      clearTimeout(lp?.timer);
      if (target.closest("[data-seek],[data-vol],input[type=range],#ly-text")) { lp = null; return; }
      lp = {
        x: t.clientX,
        y: t.clientY,
        fired: false,
        timer: setTimeout(() => {
          lp.fired = true;
          if (navigator.vibrate) navigator.vibrate(12);
          target.dispatchEvent(
            new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: lp.x, clientY: lp.y, button: 2 }),
          );
        }, 520),
      };
    },
    { passive: true },
  );
  document.addEventListener(
    "touchmove",
    (e) => {
      if (!lp) return;
      const t = e.touches[0];
      if (Math.hypot(t.clientX - lp.x, t.clientY - lp.y) > 10) clearTimeout(lp.timer);
    },
    { passive: true },
  );
  document.addEventListener("touchend", (e) => {
    if (!lp) return;
    clearTimeout(lp.timer);
    // the click after a long press must not also open / play the row
    if (lp.fired) {
      e.preventDefault();
      const stop = (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      document.addEventListener("click", stop, { capture: true, once: true });
      setTimeout(() => document.removeEventListener("click", stop, true), 400);
    }
    lp = null;
  });
  document.addEventListener("touchcancel", () => {
    if (lp) clearTimeout(lp.timer);
    lp = null;
  });

  /* A tap on a mobile track row starts playback. Artist links and actions keep their own handlers. */
  document.addEventListener("click", (e) => {
    const row = e.target.closest(".tr[data-l]");
    if (!row || !hasS() || e.target.closest("[data-act], [data-artist], input, .drag")) return;
    const list = S.lists && S.lists[row.dataset.l], i = +row.dataset.i, t = list && list[i];
    if (!t) return;
    e.stopPropagation(); e.preventDefault();
    if (S.current?.id === t.id) {
      if (audio.paused || S.pendingResume) togglePlay();
    } else if (row.dataset.l === "q") playAt(i);
    else playFromRow(list, i, row.dataset.l);
  }, true);

  // …so the track panel («О треке») gets its own item in the track menu
  if (typeof trackMenu === "function" && typeof openTrackPanel === "function") {
    const orig = trackMenu;
    window.trackMenu = function (e, t, ...rest) {
      const r = orig.call(this, e, t, ...rest);
      const m = document.getElementById("menu");
      if (m && !m.hidden && t && !m.querySelector(".m-info")) {
        const b = document.createElement("button");
        b.className = "m-info";
        b.innerHTML = `${ico("info")}<span class="mi-l">О треке</span>`;
        const row = e.target?.closest?.(".tr[data-l]");
        const ctx = row ? { list: S.lists?.[row.dataset.l], i: +row.dataset.i, lid: row.dataset.l } : {};
        b.onclick = () => {
          m.hidden = true;
          openTrackPanel(t, ctx);
        };
        m.insertBefore(b, m.firstChild);
      }
      return r;
    };
  }

  /* ---------- the sound panel: the equalizer curve is measured from the slider positions — measured while the panel
     still slides in (scaled by its animation) it came out tiny and was stretched across the whole panel. It is drawn
     again once the panel stands still, and whenever the screen size changes. ---------- */
  if (typeof openSound === "function" && typeof drawCurve === "function") {
    const origOpen = openSound;
    window.openSound = function (...a) {
      const r = origOpen.apply(this, a);
      for (const ms of [60, 260, 520, 900]) setTimeout(() => drawCurve(), ms);
      return r;
    };
    addEventListener("resize", () => setTimeout(() => drawCurve(), 120));
    document.addEventListener(
      "animationend",
      (e) => e.target && e.target.id === "sndp" && drawCurve(),
      true,
    );
    document.addEventListener(
      "transitionend",
      (e) => e.target && e.target.id === "sndp" && drawCurve(),
      true,
    );
  }

  /* ---------- «Моя волна»: a tap on the cover opens the full player (text, equalizer, queue…); the artist name keeps
     opening the artist ---------- */
  document.addEventListener(
    "click",
    (e) => {
      const c = e.target.closest("#wv-now .wv-cover, #wv-now .wpill, #wv-now .station-caption");
      if (!c || !hasS() || !S.current || typeof openFull !== "function") return;
      if (Date.now() < swipeUntil) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      e.stopPropagation();
      e.preventDefault();
      openFull();
    },
    true,
  );

  /* ---------- sound: straight from the <audio> element unless something needs Web Audio ----------
     Through Web Audio (MediaElementSource → equalizer → limiter) Android WebView crackles and stutters whenever the
     page is busy drawing. The PC interface plays elements without CORS directly anyway (AX.failed / noCorsHosts) —
     here that path is the normal one, and the graph is used only while the equalizer is on, a «Микс» plays or the
     wave reacts to the music. Turning the equalizer on restarts the track at the same second through the graph. */
  const needGraph = () => {
    try {
      const fx = (S.settings && S.settings.waveFx) || {};
      return !!(SND.eq.on || (typeof mixCfg === "function" && mixCfg()) || +fx.react > 0 || +fx.shake > 0);
    } catch {
      return false;
    }
  };
  let lastGraphWant = null;
  setInterval(() => {
    if (!hasS() || typeof AX === "undefined" || typeof SND === "undefined") return;
    const want = needGraph();
    if (want === lastGraphWant || seekDrag != null || audio.seeking || (manualSeek.id === S.current?.id && Date.now() < manualSeek.until)) return;
    lastGraphWant = want;
    if (AX.failed === !want) return;
    AX.failed = !want;
    const a = el();
    if (want && S.current && a && !a.hasAttribute("crossorigin") && !a.paused && typeof playAt === "function") {
      S.startAt = { id: S.current.id, t: a.currentTime };
      playAt(S.index);
    }
  }, 700);

  // the sound panel of the PC says «Обработка звука недоступна… эквалайзер не работает» whenever the sound bypasses
  // Web Audio — here that is a choice, not a failure: with the equalizer off the note is not shown (turning it on
  // switches the track to the graph, see above)
  if (typeof sndNote === "function") {
    const origNote = sndNote;
    window.sndNote = function (...a) {
      const r = origNote.apply(this, a);
      const n = document.querySelector("#sndp #snd-note");
      if (n && typeof SND !== "undefined" && !needGraph()) n.hidden = true;
      return r;
    };
  }

  /* ---------- nothing in the player yet: no mini player ---------- */
  setInterval(() => body.classList.toggle("m-nocur", !(hasS() && S.current)), 300);

  /* ---------- «Коллекция» of the phone: «Мне нравится» with its first tracks, «Ещё у вас в Коллекции» (playlists,
     albums, the «Микс», books and podcasts, history) and the favourite artists. The lists open as sub-pages
     collection:pl / collection:al / collection:mix — the same cards and dialogs as on the PC. ---------- */
  function likesArtwork(url){
    return '<span class="likes-live">'+icon("heart")+(url?'<img alt="" src="'+esc(url)+'">':"")+'</span>';
  }
  document.addEventListener("error",event=>{
    if(event.target?.matches?.(".likes-live img"))event.target.remove();
  },true);
  if (typeof gCollection === "function") {
    const coverOf = (list) => (list.find((p) => p.cover) || {}).cover || "";
    const names = (list) =>
      list
        .slice(0, 3)
        .map((p) => p.title)
        .join(", ");
    /* 4.20.1: every tile of «Коллекция» can have its own cover (long press → «Выбрать обложку…») */
    const tileKey = (go) => String(go).replace(/^collection:/, "c:");
    const mTile = (go, cover, iconId, title, sub) => {
      const own = S.tileCovers?.[tileKey(go)];
      if (own) cover = own;
      return `<button class="m-tile" data-go="${go}" data-tile="${esc(tileKey(go))}"><span class="m-tc${cover ? "" : " ic"}${own ? " own" : ""}" ${cover ? lbg(cover, "s") : ""}>${
        cover ? "" : icon(iconId)
      }</span><span class="m-tt"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span></button>`;
    };
    if (!S.tileCovers) {
      S.tileCovers = {};
      api("tile-covers").then((c) => {
        S.tileCovers = c || {};
        if (Object.keys(S.tileCovers).length && String(S.route || "") === "collection") reroute();
      }).catch(() => {});
    }
    document.addEventListener("contextmenu", (e) => {
      const tile = e.target.closest(".m-coll .m-tile[data-tile]");
      if (!tile) return;
      e.preventDefault();
      e.stopPropagation();
      const k = tile.dataset.tile;
      const pick = async (remove) => {
        try {
          const url = await api("playlist-cover", { id: "tile:" + k, remove });
          if (remove || url) {
            if (url) S.tileCovers[k] = url;
            else delete S.tileCovers[k];
            reroute();
            if (!remove) toast("Обложка обновлена", 1800);
          }
        } catch (err) {
          toast(err.message);
        }
      };
      const items = [["Выбрать обложку…", "image", () => pick(false)]];
      if (S.tileCovers[k]) items.push(["Вернуть стандартную обложку", "close", () => pick(true)]);
      menu(e, items);
    }, true);

  // Only repair visible preview rows. Do not assign a late result to a reused row.
  const previewCovers=new Map();
  async function repairPreview(cell,t){
    if(!cell||!t?.id)return;
    const lid=cell.closest(".tr")?.dataset.l;
    const valid=()=>cell.isConnected&&cell.closest(".tr")?.dataset.l===lid;
    const tried=new Set();
    async function show(url){
      if(!url||typeof url!=="string"||tried.has(url)||!valid())return false;
      tried.add(url);
      const img=new Image();
      const ok=await new Promise(resolve=>{
        const finish=v=>{clearTimeout(timer);img.onload=img.onerror=null;resolve(v)};
        const timer=setTimeout(()=>finish(false),3000);
        img.onload=()=>finish(true);img.onerror=()=>finish(false);img.src=url;
      });
      if(!ok||!valid())return false;
      cell.style.backgroundImage=cssUrl(url);
      cell.querySelector(":scope > svg")?.remove();
      previewCovers.set(t.id,url);
      if(previewCovers.size>64)previewCovers.delete(previewCovers.keys().next().value);
      return true;
    }
    const same=S.current?.id===t.id?stationCover(S.current):null;
    for(const url of [t.coverLocal,previewCovers.get(t.id),thumb(t.cover,"s"),t.cover,t.coverOriginal,same,TRACKS.get(t.id)?.cover]){
      if(!valid()||await show(url))return;
    }
    if(!valid()||!navigator.onLine||!t.artist||!t.title||t.id.startsWith("lf:"))return;
    const q=(t.artist+" "+t.title).replace(/[-_]+/g," ");
    for(const source of [...new Set([t.source,undefined])]){
      if(!valid())return;
      try{
        const r=await api("search",{q,source});
        const hits=(r?.tracks||[]).filter(x=>x.cover);
        const exact=hits.find(x=>x.id===t.id)||hits.find(x=>nKey(x.title)===nKey(t.title)&&
          nKey(x.artist)===nKey(t.artist)&&(!x.duration||!t.duration||Math.abs(x.duration-t.duration)<6));
        if(exact&&(await show(thumb(exact.cover,"s"))||await show(exact.cover)))return;
      }catch{}
    }
  }
    window.gCollection = function () {
      if (!S.settings.ymToken) S.ymTop = null;
      const sub = String(S.route || "").split(":")[1] || "";
      const mine = S.playlists.filter((p) => !p.source && p.kind !== "album");
      const liked = S.playlists.filter((p) => p.source && p.kind !== "album");
      const albums = S.playlists.filter((p) => p.kind === "album");
      if (sub === "pl" || sub === "al") {
        return WavePcMobile.collection(sub, sub === "pl" ? [...mine, ...liked] : albums);
      }
      if (sub === "mix") {
        setContent(`<div class="mx-tab m-sub">${mixCardsHtml()}</div>`);
        return lazyScan();
      }
      const lid = reg(S.likes);
      const prev = S.likes.slice(0, 3);
      const arts = favArtists();
      const lc = S.likesCover;
      setContent(`<div class="m-coll">
        <button class="m-likes" data-go="likes"><span class="m-heart" data-live-likes>${likesArtwork(lc)}</span>
          <span class="m-lt"><b>${isSpotify() ? "Любимые треки" : "Мне нравится"}<i>›</i></b><small>${plural(S.likes.length, "трек", "трека", "треков")}</small></span></button>
        ${prev.length ? `<div class="tracks m-ltracks">${prev.map((t, i) => trackRow(t, lid, i)).join("")}</div>` : '<p class="m-hint">Нажмите ♡ у трека — он появится здесь</p>'}
        <h2 class="m-h2">Ещё у вас в Коллекции</h2>
        <div class="m-tiles">
          ${mTile("collection:pl", coverOf([...mine, ...liked]), "list", "Плейлисты", names([...mine, ...liked]) || "Создать плейлист")}
          ${mTile("collection:al", "", "album", "Альбомы", names(albums))}
          ${mTile("mix:@all", "", "mix", "Микс", "Переходы между треками")}
          ${mTile("history", "", "hist", "История", "")}
          ${mTile("concerts", "", "ticket", "Концерты", "Афиша и билеты")}
          ${mTile("offline", "", "dl", "Скачанное", "Треки без интернета")}
        </div>
        ${
          arts.length || S.settings.ymToken
            ? `<section class="section" id="fav-sec"${arts.length || S.ymTop?.length ? "" : " hidden"}><div class="sec-head"><h2><button data-go="favartists">Любимые исполнители<i class="arr">›</i></button></h2></div><div class="ytop${S.ymTop?.length ? " ym" : ""}" id="fav-arts">${topArtistsHtml(S.ymTop?.length ? S.ymTop : localTop())}</div></section>`
            : ""
        }
      </div>`);
      document.querySelectorAll(".m-ltracks .tr .c").forEach((cell,i)=>repairPreview(cell,prev[i]));
      if (arts.length && !S.ymTop?.length) loadAvatars(arts.slice(0, TOP_N));
      loadTopArtists();
      lazyScan();
    };
  }

  /* ---------- «Что послушать»: «Вы недавно слушали» — two small tiles («Мне нравится · N треков», «История») and the
     recently played tracks under them (on the PC: a big «Мне нравится» card next to two columns of tracks) ---------- */
  if (typeof likesHistoryBlock === "function") {
    window.likesHistoryBlock = function () {
      const recent = S.history.slice(0, 5);
      if (!S.likes.length && !recent.length) return "";
      const lid = reg(recent);
      const lc = S.likesCover;
      return `<section class="section m-lh">
        <div class="m-lh-tiles">
          <button class="m-lht" data-go="likes"><span class="m-lhi likes" data-live-likes>${likesArtwork(lc)}</span>
            <span class="m-lhx"><b>Мне нравится</b><small>${plural(S.likes.length, "трек", "трека", "треков")}</small></span></button>
          <button class="m-lht" data-go="history"><span class="m-lhi hist">${icon("hist")}</span>
            <span class="m-lhx"><b>История</b><small>${plural(S.history.length, "трек", "трека", "треков")}</small></span></button>
        </div>
        ${
          recent.length
            ? `<div class="sec-head"><h2><button data-go="history">Вы недавно слушали<i class="arr">›</i></button></h2></div><div class="tracks">${recent.map((t, i) => trackRow(t, lid, i)).join("")}</div>`
            : ""
        }
      </section>`;
    };
  }

  /* ---------- the profile page: «Редактировать» → «Настройки» (it opens the settings) ---------- */
  if (typeof profile === "function") {
    const origProfile = profile;
    window.profile = function (...a) {
      const r = origProfile.apply(this, a);
      const b = document.querySelector('.phead .btn[data-go="settings"]');
      if (b) b.innerHTML = `${ico("settings")}Настройки`;
      return r;
    };
  }

  /* Mini-player: artwork and title follow the finger; controls and seek rail stay fixed. */
  let miniSwipe = null, miniSwipeClickUntil = 0, miniPending = null, miniTransition = false;
  let miniAnimations = [];
  const mini = $("#player");
  const miniParts = () => [$("#pl-cover"), $("#player .pl-meta")].filter(Boolean);
  const miniMotion = () => hasS() && S.settings?.animation !== false && !body.classList.contains("no-anim") &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches;
  const miniStopAnimations = () => { for (const a of miniAnimations) a.cancel(); miniAnimations = []; };
  const miniPaint = (x) => {
    for (const el of miniParts()) {
      el.style.transform = x ? `translate3d(${x}px, 0, 0)` : "";
      el.style.opacity = x ? String(Math.max(.4, 1 - Math.abs(x) / 240)) : "";
    }
  };
  const miniReturn = () => {
    const els = miniParts();
    const old = els.map(el => ({transform:el.style.transform || "translate3d(0, 0, 0)", opacity:el.style.opacity || "1"}));
    miniPaint(0); miniStopAnimations();
    if (miniMotion()) miniAnimations = els.filter(el => el.animate).map((el,i) => el.animate(
      [old[i], {transform:"translate3d(0, 0, 0)", opacity:1}],
      {duration:200, easing:"cubic-bezier(.2,.8,.2,1)"}));
  };
  const miniTrackUpdated = (track) => {
    if (!miniPending || !track || (track.id === miniPending.id && S.index === miniPending.index)) return;
    const dir = miniPending.dir; miniPending = null;
    if (!mini || !mini.getClientRects().length || !miniMotion()) return;
    miniPaint(0); miniStopAnimations();
    miniAnimations = miniParts().filter(el => el.animate).map(el => el.animate(
      [{transform:`translate3d(${-dir * 70}px, 0, 0)`,opacity:.4}, {transform:"translate3d(0, 0, 0)",opacity:1}],
      {duration:260,easing:"cubic-bezier(.18,.8,.2,1)"}));
  };
  if (mini) {
    mini.addEventListener("touchstart", (e) => {
      const t = e.touches[0], seek = e.target.closest("[data-seek]");
      const r = seek?.getBoundingClientRect();
      const insideSeek = r && t && t.clientX >= r.left && t.clientX <= r.right && t.clientY >= r.top && t.clientY <= r.bottom;
      if (e.touches.length !== 1 || insideSeek || e.target.closest("[data-vol],input,select,textarea") ||
          !hasS() || !S.current || miniTransition) { if (miniSwipe) miniReturn(); miniSwipe = null; return; }
      miniStopAnimations(); miniPaint(0);
      miniSwipe = {x:t.clientX,y:t.clientY,t:Date.now(),id:S.current.id,index:S.index,moving:false};
    }, {passive:true});
    mini.addEventListener("touchmove", (e) => {
      if (!miniSwipe) return;
      if (e.touches.length !== 1) { miniSwipe = null; miniReturn(); return; }
      const dx = e.touches[0].clientX - miniSwipe.x, dy = e.touches[0].clientY - miniSwipe.y;
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        miniSwipe.moving = true;
        if (e.cancelable) e.preventDefault();
        if (miniMotion()) miniPaint(Math.max(-110, Math.min(110, dx)));
      }
    }, {passive:false});
    mini.addEventListener("touchend", (e) => {
      if (!miniSwipe || !e.changedTouches.length) { miniSwipe = null; return; }
      const start = miniSwipe, touch = e.changedTouches[0]; miniSwipe = null;
      const dx = touch.clientX - start.x, dy = touch.clientY - start.y;
      if (Date.now() - start.t >= 1200 || Math.abs(dx) < 55 || Math.abs(dx) < Math.abs(dy) * 1.4 ||
          S.current?.id !== start.id || S.index !== start.index) { miniReturn(); return; }
      if (e.cancelable) e.preventDefault();
      miniSwipeClickUntil = Date.now() + 500;
      const dir = dx < 0 ? -1 : 1;
      if (dir > 0 && S.index <= 0) { miniReturn(); toast("Предыдущего трека в очереди нет",1800); return; }
      if (dir < 0 && S.index >= S.queue.length - 1 && S.repeat !== "all" && !S.wave) {
        miniReturn(); toast("Следующего трека в очереди нет",1800); return;
      }
      const switchTrack = () => {
        miniTransition = false; miniPaint(0); miniStopAnimations();
        if (!S.current || S.current.id !== start.id || S.index !== start.index || !mini.getClientRects().length) return;
        const pending = miniPending = {id:start.id,index:start.index,dir};
        setTimeout(() => { if (miniPending === pending) miniPending = null; }, 10000);
        if (dir < 0) next(); else playAt(S.index - 1);
      };
      if (!miniMotion()) return switchTrack();
      miniTransition = true;
      const els = miniParts(), current = els.map(el => ({transform:el.style.transform || "translate3d(0, 0, 0)",opacity:el.style.opacity || "1"}));
      miniPaint(0); miniStopAnimations();
      miniAnimations = els.filter(el => el.animate).map((el,i) => el.animate(
        [current[i],{transform:`translate3d(${dir * 140}px, 0, 0)`,opacity:0}],
        {duration:140,easing:"cubic-bezier(.4,0,1,1)",fill:"forwards"}));
      setTimeout(switchTrack,140);
    }, {passive:false});
    mini.addEventListener("touchcancel", () => { miniSwipe = null; miniReturn(); }, {passive:true});
    document.addEventListener("click", (e) => {
      if (Date.now() < miniSwipeClickUntil && e.target.closest("#player")) {
        e.preventDefault(); e.stopImmediatePropagation();
      }
    }, true);
  }

  /* ---------- the mini player: a tap opens the full player ---------- */
  document.addEventListener("click", (e) => {
    const pl = e.target.closest("#player");
    if (!pl || e.target.closest("button, [data-cmd], [data-seek]")) return;
    if (typeof openFull === "function" && hasS() && S.current) {
      e.preventDefault(); e.stopPropagation(); openFull();
    }
  }, true);

  /* ---------- the full player «Обложка»: the controls under the cover (on the PC they appear on hover) ---------- */
  function addFullControls() {
    const c = $("#fullplayer .fpa-center");
    if (!c || $(".m-fpctl", c)) return;
    const box = document.createElement("div");
    box.className = "m-fpctl";
    box.innerHTML =
      `<div class="m-row m-main"><button data-cmd="dislike" title="Не рекомендовать" aria-label="Не рекомендовать">${ico("dislike")}</button>` +
      `<button data-cmd="prev">${ico("prev")}</button><button class="m-play" data-cmd="play">${ico("play")}</button>` +
      `<button data-cmd="next">${ico("next")}</button><button data-cmd="like" title="Нравится" aria-label="Нравится">${ico("heart-o")}</button></div>` +
      `<div class="m-row m-sub"><button data-cmd="shuffle" title="Перемешать">${ico("shuffle")}</button>` +
      `<button data-cmd="lyrics" title="Текст песни">${ico("lyrics")}</button>` +
      `<button type="button" data-tune-wave title="Настроить Мою волну" aria-label="Настроить Мою волну">${ico("wave")}</button>` +
      `<button data-cmd="queue" title="Очередь">${ico("list")}</button>` +
      `<button data-cmd="cur-menu" title="Ещё" aria-label="Ещё">${ico("more")}</button>` +
      `<button data-cmd="sound" title="Настройки звука">${ico("eq")}</button>` +
      `<button data-cmd="repeat" title="Повтор">${ico("repeat")}<i class="one">1</i></button></div>`;
    c.appendChild(box);
    for(const host of document.querySelectorAll("#fullplayer .fpb-info,#fullplayer .fpc .fp-info")){
      const row=box.querySelector(".m-sub").cloneNode(true);
      row.className="tune-actions";
      if(host.classList.contains("fpb-info"))row.querySelectorAll('[data-cmd="repeat"],[data-cmd="shuffle"]').forEach(b=>b.remove());
      host.append(row);
    }
    if (typeof setPlayIcons === "function") setPlayIcons();
    if (typeof syncModes === "function") syncModes();
    if (typeof refreshLikeButtons === "function") refreshLikeButtons();
  }
  addFullControls();
  // Keep the queue independent of the chosen player variant (it was hidden inside .fpa).
  const mobileQueue = $("#fpq"), mobilePlayer = $("#fullplayer");
  if (mobileQueue && mobilePlayer && mobileQueue.parentElement !== mobilePlayer) mobilePlayer.appendChild(mobileQueue);
  mobileQueue?.addEventListener("click", event => {
    const tab = event.target.closest("[data-mobile-queue]");
    if (!tab || mobileQueue.dataset.view === tab.dataset.mobileQueue) return;
    mobileQueue.dataset.view = tab.dataset.mobileQueue;
    mobileQueue.querySelectorAll("[data-mobile-queue]").forEach(button => button.setAttribute("aria-pressed", String(button === tab)));
    renderQList(true);
  });

  /* ---------- «Моя волна»: the presets of the wheel as a horizontal strip under the stage ----------
     The wheel of the PC is a vertical loop made for the mouse wheel; the strip shows the same items (WAVE_ITEMS,
     same icons and marks) and runs the same actions. A long press opens the menu of the preset pill on top. */
  const WCOPIES = 5, WMID = 2;
  let stripSig = "", stripFrame = 0, stripTimer = 0, stripPrev = new Set(), stripSelection = null, wheelGeometry = null;
  function dropHue(x) {
    const key = String(x.k || "").toLowerCase();
    if (/likes|love/.test(key)) return 347;
    if (/sad/.test(key)) return 184;
    if (/rap/.test(key)) return 165;
    if (/road/.test(key)) return 128;
    if (/dream|sleep|calm/.test(key)) return 321;
    const c = x.color || x.c?.[1] || "";
    if (/^#[0-9a-f]{6}$/i.test(c)) {
      const r = parseInt(c.slice(1,3),16)/255, g = parseInt(c.slice(3,5),16)/255, b = parseInt(c.slice(5,7),16)/255;
      const hi = Math.max(r,g,b), lo = Math.min(r,g,b), d = hi-lo;
      if (d > .08) return Math.round(60*(hi===r ? (g-b)/d+(g<b?6:0) : hi===g ? (b-r)/d+2 : (r-g)/d+4));
    }
    let h = 0; for (const c of key) h = (h*31+c.charCodeAt(0)) >>> 0;
    return [24, 337, 182, 32, 273, 212, 133][h%7];
  }
  // Geometry is read together, never between style writes during a scroll frame.
  function measureWheel(strip) {
    if (!strip.isConnected || strip.children.length < 2) return wheelGeometry = null;
    const children = strip.children;
    return wheelGeometry = { strip, step: children[1].offsetLeft - children[0].offsetLeft,
      base: children[0].offsetLeft, itemWidth: children[0].offsetWidth, width: strip.clientWidth };
  }
  function paintWheel(strip, virtualLeft) {
    stripFrame = 0;
    const g = wheelGeometry && wheelGeometry.strip === strip ? wheelGeometry : measureWheel(strip);
    if (!g || g.step <= 0 || !strip.isConnected) return;
    const children = strip.children, left = virtualLeft == null ? strip.scrollLeft : virtualLeft;
    const center = left + g.width / 2;
    const first = Math.max(0, Math.floor((left-g.base)/g.step)-2);
    const last = Math.min(children.length-1, Math.ceil((left + g.width-g.base)/g.step)+2);
    const shelfHeight=strip.clientHeight;
    const active = new Set();
    for (let i=first; i<=last; i++) {
      const el=children[i]; active.add(el);
      const dist=Math.max(-1.6,Math.min(1.6,(g.base+i*g.step+g.itemWidth/2-center)/(g.width*.48)));

      if (!stripPrev.has(el)) el.style.willChange="transform";
      const lift=Math.min(1,Math.abs(dist)*1.48);
      const tf=`translate3d(0,${(lift*shelfHeight*.115).toFixed(1)}px,0) scale(${(1-lift*.085).toFixed(3)})`;
      el.style.setProperty("transform", tf, "important");
    }
    for (const el of stripPrev) if (!active.has(el)) {
      el.style.removeProperty("transform"); el.style.removeProperty("will-change");
    }
    stripPrev=active;
  }
  const requestWheelPaint = (strip) => { if (!stripFrame) stripFrame=requestAnimationFrame(()=>paintWheel(strip)); };
  // The station shelf uses the same SVG, artwork and click actions as the main wheel.
  const stripList = () => WAVE_ITEMS.filter(x=>x.k!=="back" && x.k!=="tune");
  function waveStrip() {
    const wv = $("#wv");
    if (!wv || typeof WAVE_ITEMS === "undefined") return;
    let strip=$("#m-wstrip",wv);
    if (!strip) {
      strip=document.createElement("div"); strip.id="m-wstrip";
      strip.setAttribute("aria-label","Подборки Моей волны"); wv.appendChild(strip);
      // Keep gestures local to the carousel. Visuals follow playback and app visibility.
      let touching=false;
      const settle=()=>{
        clearTimeout(stripTimer);
        stripTimer=setTimeout(()=>{
          if (touching) return;
          if (!strip.isConnected || strip.children.length<2) { strip.dataset.busy="0"; return; }
          const g=wheelGeometry || measureWheel(strip), span=(g?.step||0)*(+strip.dataset.count||0);
          if (!span) { strip.dataset.busy="0"; return; }
          if (strip.scrollLeft < span*WMID || strip.scrollLeft >= span*(WMID+1)) {
            // Prepare the identical copy before the instantaneous wrap, avoiding one untransformed frame.
            const target=span*WMID+((strip.scrollLeft%span)+span)%span;
            paintWheel(strip,target);
            strip.scrollLeft=target;
          }
          strip.dataset.busy="0";
        },200);
      };
      strip.addEventListener("click",(e)=>{
        const b=e.target.closest("[data-wi]");
        if (b) {
          e.stopPropagation();
          WAVE_ITEMS.find(x=>x.k===b.dataset.k)?.act?.();
        }
      });
      strip.addEventListener("touchstart",()=>{touching=true;strip.dataset.busy="1";clearTimeout(stripTimer);},{passive:true});
      const end=()=>{touching=false;settle();};
      strip.addEventListener("touchend",end,{passive:true}); strip.addEventListener("touchcancel",end,{passive:true});
      strip.addEventListener("scroll",()=>{strip.dataset.busy="1";requestWheelPaint(strip);if(!touching)settle();},{passive:true});
      stripSig=""; stripSelection=null; stripPrev=new Set(); wheelGeometry=null;
    }
    const ITEMS=stripList();
    const sig=document.documentElement.dataset.mobileLook+"|"+ITEMS.map(x=>x.k+(x.pinned?"p":"")+(x.liked?"l":"")).join("|");
    if (sig===stripSig) {
      if (stripSelection!==S.wavePreset) {
        stripSelection=S.wavePreset;
        for (const el of strip.children) {
          const selected = el.dataset.k === stripSelection;
          el.classList.toggle("on",selected);
          if (el.hasAttribute("aria-pressed")) el.setAttribute("aria-pressed", String(selected));
        }
      }
      return;
    }
    // Do not rebuild cards or lose finger momentum while the strip is being used.
    if (strip.dataset.busy==="1") return;
    const oldCount=+strip.dataset.count||0;
    const oldStep=strip.children.length>1 ? strip.children[1].offsetLeft-strip.children[0].offsetLeft : 0;
    const oldPosition=oldCount&&oldStep ? ((strip.scrollLeft/oldStep)%oldCount) : null;
    stripSig=sig; stripSelection=S.wavePreset; strip.dataset.count=String(ITEMS.length);

    if (!ITEMS.length) {strip.replaceChildren();return;}
    // SVG gradient names must not collide with desktop wheel or another carousel copy.
    strip.innerHTML=Array.from({length:WCOPIES},(_,c)=>c).map(copy=>ITEMS.map((x,i)=>{

      const suffix=`-mob-${copy}-${i}`;
      return wheelItemHtml(x,i).replace(/id="(g[fsh][^"]+)"/g,(all,id)=>`id="${id}${suffix}"`)
        .replace(/url\(#(g[fsh][^)]+)\)/g,(all,id)=>`url(#${id}${suffix})`);
    }).join("")).join("");
    for (let i=0;i<strip.children.length;i++) {
      const el=strip.children[i], x=ITEMS[i%ITEMS.length];
      el.style.setProperty("--drop-hue",String(dropHue(x)));
      el.setAttribute("aria-pressed",String(x.k===stripSelection));

      if (Math.floor(i/ITEMS.length)!==WMID) {el.setAttribute("aria-hidden","true");el.tabIndex=-1;}
    }
    if (strip.children.length<2) return;
    const g=measureWheel(strip), step=g.step, width=g.itemWidth;
    const active=Math.max(0,ITEMS.findIndex(x=>x.k===S.wavePreset));
    strip.scrollLeft=step*(ITEMS.length*WMID+(oldPosition??active))-(oldPosition==null?Math.max(0,(strip.clientWidth-width)/2):0);
    stripPrev=new Set(); requestWheelPaint(strip);
  }
  addEventListener("resize",()=>{const strip=$("#m-wstrip");if(strip){measureWheel(strip);requestWheelPaint(strip);}},{passive:true});
  // another skin → the cards take its sizes and motion at once
  new MutationObserver(()=>{const strip=$("#m-wstrip");if(strip){requestAnimationFrame(()=>{measureWheel(strip);paintWheel(strip);});}})
    .observe(document.documentElement,{attributes:true,attributeFilter:["data-skin"]});
  setInterval(() => {
    if (!hasS() || S.route !== "wave") return;
    waveStrip();
  }, 400);
  // The cover and artist follow the finger; controls and seek bar stay fixed and usable.
  let sw = null, swipeUntil = 0, pendingSwipe = null, switchingSwipe = false;
  const motionOK = () => S.settings?.animation !== false && !body.classList.contains("no-anim") &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches;
  const motionEls = () => [$("#wv-cover"), $("#wv-title")].filter(Boolean);
  let dragRaf = 0, dragX = 0;
  const dragPaint = (dx) => {
    if (!motionOK()) return;
    dragX = dx;
    if (dragRaf) return;
    dragRaf = requestAnimationFrame(() => {
      dragRaf = 0;
      const x = Math.max(-72, Math.min(72, dragX * 0.45));
      for (const el of motionEls()) {
        el.style.willChange = "translate, rotate, opacity";
        el.style.rotate = el.id === "wv-cover" ? `${x / 14}deg` : "0deg";
        el.style.translate = `${x}px 0`;
        el.style.opacity = String(1 - Math.abs(x) / 320);
      }
    });
  };
  const resetDrag = (animate) => {
    cancelAnimationFrame(dragRaf);
    dragRaf = 0;
    for (const el of motionEls()) {
      el.style.willChange = "";
      const translate = el.style.translate || "0px 0px", opacity = el.style.opacity || "1", rotate = el.style.rotate || "0deg";
      el.style.translate = ""; el.style.opacity = ""; el.style.rotate = "";
      if (animate && motionOK() && el.animate) el.animate([{translate, opacity, rotate}, {translate:"0px 0px", opacity:1, rotate:"0deg"}], {duration:180,easing:"cubic-bezier(.2,.8,.2,1)"});
    }
  };
  if (typeof renderWaveNow === "function") {
    const originalRender = renderWaveNow;
    window.renderWaveNow = function (...args) {
      const result = originalRender.apply(this, args);
      const pill = $("#wv-now .wpill[data-seek]");
      if (pill) { pill.removeAttribute("data-seek"); pill.setAttribute("role", "button"); pill.setAttribute("aria-label", "Открыть плеер"); }
      if (pendingSwipe && S.current?.id !== pendingSwipe.id && S.route === "wave") {
        const dir = pendingSwipe.dir;
        pendingSwipe = null;
        if (motionOK()) for (const el of motionEls()) if (el.animate)
          el.animate([{translate:`${-dir * 35}px 0`,rotate:el.id==="wv-cover"?`${-dir*7}deg`:"0deg",opacity:0.55},{translate:"0px 0px",rotate:"0deg",opacity:1}], {duration:260,easing:"cubic-bezier(.18,.8,.24,1)"});
      }
      return result;
    };
  }
  document.addEventListener("touchstart", (e) => {
    const target = e.target, stage = target.closest("#wv-stage");
    const excluded = target.closest("[data-seek],[data-vol],input,select,textarea,a,#m-wstrip,.wpill");
    const button = target.closest("button"), okButton = !button || button.classList.contains("wv-cover");
    sw = stage && !excluded && okButton && !switchingSwipe && e.touches.length === 1 && hasS() && S.current && S.route === "wave"
      ? { x:e.touches[0].clientX, y:e.touches[0].clientY, t:Date.now(), id:S.current.id, moving:false } : null;
  }, { passive:true });
  document.addEventListener("touchmove", (e) => {
    if (!sw || e.touches.length !== 1) return;
    const dx=e.touches[0].clientX-sw.x, dy=e.touches[0].clientY-sw.y;
    if (Math.abs(dx)>10 && Math.abs(dx)>Math.abs(dy)*1.4) { sw.moving=true; dragPaint(dx); }
  }, {passive:true});
  document.addEventListener("touchend", (e) => {
    if (!sw || !e.changedTouches.length) { sw=null; return; }
    const t=e.changedTouches[0], dx=t.clientX-sw.x, dy=t.clientY-sw.y, initial=sw;
    sw=null;
    if (!initial.moving || Date.now()-initial.t>=900 || Math.abs(dx)<55 || Math.abs(dx)<Math.abs(dy)*1.4 || initial.id!==S.current?.id) { resetDrag(true); return; }
    e.preventDefault(); swipeUntil=Date.now()+700;
    if (dx>0 && S.index<=0) { resetDrag(true); toast("Предыдущего трека в очереди нет",1800); return; }
    const dir=dx<0 ? -1 : 1;
    switchingSwipe=true;
    const goNext=() => {
      resetDrag(false);
      switchingSwipe=false;
      if (S.route !== "wave" || S.current?.id !== initial.id) return;
      pendingSwipe={id:initial.id,dir};
      setTimeout(() => { if (pendingSwipe?.id===initial.id) pendingSwipe=null; }, 10000);
      if (dir<0) next(); else playAt(S.index-1);
    };
    if (!motionOK()) return goNext();
    const outgoing = motionEls().filter(el => el.animate).map(el => el.animate([
      {translate:el.style.translate || "0px 0px",opacity:el.style.opacity || "1"},
      {translate:`${dir*60}px 0`,opacity:.55}
    ],{duration:120,easing:"ease-in",fill:"forwards"}));
    Promise.all(outgoing.map(animation => animation.finished.catch(() => {}))).then(() => { for (const animation of outgoing) animation.cancel(); goNext(); });
  }, {passive:false});
  document.addEventListener("touchcancel", () => { sw=null; resetDrag(true); }, {passive:true});
  document.addEventListener("click", (e) => {
    if (Date.now()<swipeUntil && e.target.closest("#wv-stage")) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  /* Swipe on the full-player cover: same queue rules as on the wave screen. */
  let fullSwipe=null, fullPending=null, fullGuard=0;
  const fullArt=()=>typeof fpArt === "function" ? fpArt() : null;
  const clearFullDrag=(animate)=>{
    const el=fullSwipe?.el;
    if (!el) return;
    const old=el.style.transform || "translateX(0)";
    el.style.transform=""; el.style.opacity=""; el.style.willChange="";
    if (fullSwipe.raf) cancelAnimationFrame(fullSwipe.raf);
    if (animate && motionOK() && el.animate) el.animate([{transform:old},{transform:"translateX(0)"}],{duration:180,easing:"ease-out"});
  };
  if (typeof updateNow === "function") {
    const originalUpdateNow=updateNow;
    window.updateNow=function(t,...args) {
      const result=originalUpdateNow.call(this,t,...args);
      miniTrackUpdated(t);
      if (fullPending && t?.id !== fullPending.id && !$("#fullplayer").hidden) {
        const dir=fullPending.dir, el=fullArt(); fullPending=null;
        if (el && motionOK() && el.animate) el.animate([{transform:`translateX(${-dir*90}px) scale(.96)`,opacity:0},{transform:"translateX(0) scale(1)",opacity:1}],{duration:300,easing:"cubic-bezier(.2,.8,.2,1)"});
      }
      return result;
    };
  }
  document.addEventListener("touchstart",e=>{
    const fp=$("#fullplayer"), art=e.target.closest("#fullplayer .fp-art");
    if (backLayer() || !art || fp.hidden || fp._closing || e.touches[0]?.clientX >= innerWidth-24 || fp.classList.contains("q") || e.target.closest("button,[data-seek],[data-vol]") || e.touches.length!==1 || !S.current || Date.now()<fullGuard) return;
    fullSwipe={el:art,x:e.touches[0].clientX,y:e.touches[0].clientY,t:Date.now(),id:S.current.id,moving:false};
  },{passive:true});
  document.addEventListener("touchmove",e=>{
    if (!fullSwipe || e.touches.length!==1) return;
    const dx=e.touches[0].clientX-fullSwipe.x,dy=e.touches[0].clientY-fullSwipe.y;
    if (!fullSwipe.moving && Math.abs(dy)>=9 && Math.abs(dy)>=Math.abs(dx)*.71) {fullSwipe=null;return;}
    if (Math.abs(dx)>10 && Math.abs(dx)>Math.abs(dy)*1.4) {
      fullSwipe.moving=true;
      if (motionOK()) {
        fullSwipe.dx=dx;
        if (!fullSwipe.raf) fullSwipe.raf=requestAnimationFrame(()=>{
          const s=fullSwipe; if (!s) return; s.raf=0;
          const x=Math.max(-72,Math.min(72,s.dx*.45));
          s.el.style.willChange="transform, opacity";
          s.el.style.transform=`translateX(${x}px)`;s.el.style.opacity=String(1-Math.abs(x)/320);
        });
      }
    }
  },{passive:true});
  document.addEventListener("touchend",e=>{
    if (!fullSwipe || !e.changedTouches.length) return;
    const t=e.changedTouches[0], dx=t.clientX-fullSwipe.x,dy=t.clientY-fullSwipe.y, initial=fullSwipe;
    if (!initial.moving || Date.now()-initial.t>=900 || Math.abs(dx)<55 || Math.abs(dx)<Math.abs(dy)*1.4 || initial.id!==S.current?.id) {clearFullDrag(true);fullSwipe=null;return;}
    e.preventDefault(); fullGuard=Date.now()+700;
    if (initial.raf) cancelAnimationFrame(initial.raf);
    if (dx>0 && S.index<=0) { clearFullDrag(true); fullSwipe=null; return void toast("Предыдущего трека в очереди нет",1800); }
    if (dx<0 && S.index>=S.queue.length-1 && S.repeat!=="all" && !S.wave && !window.WaveSocial?.inRoom()) {
      clearFullDrag(true); fullSwipe=null; return void toast("Следующего трека в очереди нет",1800);
    }
    fullSwipe=null;
    const dir=dx<0?-1:1, el=initial.el;
    const go=()=>{
      el.style.transform=""; el.style.opacity=""; el.style.willChange="";
      if (S.current?.id !== initial.id || $("#fullplayer").hidden) return;
      const pending = fullPending = {id:initial.id,dir};
      setTimeout(() => { if (fullPending === pending) fullPending = null; }, 10000);
      if (dx<0) next(); else playAt(S.index-1);
    };
    // the old cover keeps going the way the finger threw it, then the next one comes in from the other side
    if (motionOK() && el.animate) {
      const a=el.animate([{transform:el.style.transform||"translateX(0)",opacity:el.style.opacity||1},{transform:`translateX(${dir*110}px)`,opacity:0}],{duration:150,easing:"cubic-bezier(.4,0,1,1)",fill:"forwards"});
      a.finished.then(() => {
        go();
        requestAnimationFrame(() => a.cancel());
      }, () => {});
    } else go();
  },{passive:false});
  document.addEventListener("touchcancel",()=>{clearFullDrag(true);fullSwipe=null;},{passive:true});
  document.addEventListener("click",e=>{if(Date.now()<fullGuard && e.target.closest("#fullplayer .fp-art")){e.preventDefault();e.stopImmediatePropagation();}},true);

  /* 4.20: a swipe down anywhere on the full player closes it, like the ‹ arrow. The player follows the finger; a long
     enough pull (or a quick flick) closes it, a short one springs back. Horizontal swipes on the cover (next /
     previous track), the seek and volume bars, the queue and lists that are scrolled down are left alone. */
  let fpDown = null, fpDownGuard = 0;
  const scrolledInside = (el, fp) => {
    for (let n = el; n && n !== fp; n = n.parentElement) if (n.scrollTop > 0 && n.scrollHeight > n.clientHeight + 2) return true;
    return false;
  };
  /* 4.20.1: once the full player has opened, everything under it (the wave, its glow, the station strip, the
     ambient light) stops being drawn — it is covered by the opaque player anyway, and on phones with a weaker GPU
     (Pixel 6 Pro: ~10 fps) those animated, blurred layers were composited on every frame. Shown again while the
     player is dragged down and when it closes. */
  let stillTimer = 0;
  function fpStill(on) {
    clearTimeout(stillTimer);
    const b = document.body, open = () => b.classList.contains("fp-open") && !$("#fullplayer")?.hidden && !fpDown?.active && !b.classList.contains("fp-reveal");
    if (!on) return b.classList.remove("fp-still");
    stillTimer = setTimeout(() => b.classList.toggle("fp-still", open()), 380);
  }
  new MutationObserver(() => {
    const open = document.body.classList.contains("fp-open");
    if (open !== document.body.classList.contains("fp-still")) fpStill(open);
  }).observe(document.body, { attributes: true, attributeFilter: ["class"] });

  /* 4.20.1: the light mode for a slow GPU — measured, not guessed. Each time the full player opens, the frames of
     its first second are counted; under ~20 fps once, or under 35 fps twice, the heavy blurs of the player (the
     blurred cover behind it, the frosted buttons) are replaced with plain ones and the setting is remembered. */
  const LOWFX = "wave.lowfx";
  let slowOpens = 0;
  try {
    if (localStorage.getItem(LOWFX) === "1") document.documentElement.dataset.lowfx = "1";
    slowOpens = +localStorage.getItem(LOWFX + ".slow") || 0;
  } catch {}
  let probing = false;
  function probeFps() {
    if (probing || document.documentElement.dataset.lowfx === "1" || document.hidden) return;
    probing = true;
    let n = 0;
    const t0 = performance.now();
    const tick = (t) => {
      if (t - t0 < 1000) { n++; return requestAnimationFrame(tick); }
      probing = false;
      if (document.hidden || !document.body.classList.contains("fp-open")) return;
      const fps = (n * 1000) / (t - t0);
      if (fps < 35) slowOpens++;
      const low = fps < 20 || slowOpens >= 2;
      try { localStorage.setItem(LOWFX + ".slow", String(slowOpens)); if (low) localStorage.setItem(LOWFX, "1"); } catch {}
      if (low) document.documentElement.dataset.lowfx = "1";
    };
    requestAnimationFrame(tick);
  }
  new MutationObserver(() => { if (document.body.classList.contains("fp-open") && !document.body.classList.contains("fp-still")) probeFps(); })
    .observe(document.body, { attributes: true, attributeFilter: ["class"] });

  // 4.21.8b: the drag looks like the iOS sheet: follows the finger, shrinks a little, rounds the corners;
  // released — slides down with the speed of the finger or springs back
  // One owner for the handle, cover and sheet. Lock the axis until release.
  const slide = (d, n) => d.left ? "translate3d("+(-n)+"px,0,0)" : "translate3d(0,"+n+"px,0)";
  function revealWave(on) {
    document.body.classList.toggle("fp-reveal",on);
    if (!lyOpen()) WaveFx.setPaused(!on && !$("#fullplayer").hidden);
  }
  let settling = null;
  function releaseSheet(cancelled) {
    const d = fpDown;
    fpDown = null;
    if (!d?.active) return;
    cancelAnimationFrame(d.raf);
    fpDownGuard = Date.now() + 420;
    const fp = d.fp;
    const close = !cancelled && !backLayer() && (d.distance > (d.left ? Math.min(110,innerWidth*.26) : Math.min(148,innerHeight*.2)) ||
      (d.distance > 38 && performance.now()-d.last < 100 && d.velocity > .48));
    const reset = () => {
      fp.style.transform = "";
      fp.style.willChange = "";
      revealWave(false);
      fp.style.transition = "";
    };
    if (fp.hidden || fp._closing || !motionOK()) {
      reset();
      if (close) closeFull(true); else fpStill(true);
      return;
    }
    fp._closing = close;
    const anim = settling = fp.animate([
      {transform: slide(d,d.drawn)}, {transform: close ? (d.left ? "translate3d(-100%,0,0)" : "translate3d(0,100%,0)") : slide(d,0)}
    ], {duration: close ? 290 : 230, easing:"cubic-bezier(.22,.68,.28,1)", fill:"both"});
    anim.finished.then(() => {
      if (settling !== anim) return;
      settling = null;
      if (close) closeFull(true); else fpStill(true);
      reset();
      anim.cancel();
    }, () => {
      if (settling === anim) { settling = null; reset(); }
    });
  }
  document.addEventListener("touchstart", e => {
    if (fpDown) releaseSheet(true);
    const fp = $("#fullplayer"), target = e.target, point = e.touches[0];
    if (backLayer() || !fp || fp.hidden || fp._closing || e.touches.length !== 1 || !fp.contains(target) || fp.classList.contains("q")) return;
    if (target.closest("[data-seek],[data-vol],input,select,textarea,#fpq,#sndp,.menu") || scrolledInside(target, fp)) return;
    fpDown = {fp, x:point.clientX, y:point.clientY, last:performance.now(), velocity:0,
      allowLeft: !target.closest(".fp-art") || point.clientX >= innerWidth-24};
  }, {passive:true});
  document.addEventListener("touchmove", e => {
    const d = fpDown;
    if (!d) return;
    if (e.touches.length !== 1 || fullSwipe?.moving || d.fp.hidden || d.fp._closing) return releaseSheet(true);
    const dx = d.x-e.touches[0].clientX, dy = e.touches[0].clientY-d.y;
    if (!d.active) {
      if (Math.max(Math.abs(dx),Math.abs(dy)) < 9) return;
      d.left = dx > Math.abs(dy)*1.4 && d.allowLeft;
      if (!d.left && (dy < 0 || dy < Math.abs(dx)*.71)) { fpDown=null; return; }
      fullSwipe = null;
      d.active = true;
      const fp = d.fp, matrix = getComputedStyle(fp).transform;
      const pos = matrix === "none" ? null : new DOMMatrixReadOnly(matrix);
      d.start = d.drawn = d.distance = pos ? (d.left ? -pos.m41 : pos.m42) : 0;
      fp.style.transition = "none";
      fp.style.willChange = "transform";
      fp.style.transform = slide(d,d.start);
      settling = null;
      fp.getAnimations().forEach(a => a.cancel());
      fpStill(false);
      revealWave(true);
    }
    if (e.cancelable) e.preventDefault();
    const y = Math.max(0,d.start + (d.left ? dx : dy)-8), now = performance.now();
    d.velocity = (y-d.distance)/Math.max(8,now-d.last);
    d.last = now;
    d.distance = y;
    if (!d.raf && motionOK()) d.raf = requestAnimationFrame(() => {
      d.raf = 0;
      if (fpDown === d && !d.fp.hidden) d.fp.style.transform = slide(d,d.drawn = d.distance);
    });
  }, {passive:false});
  document.addEventListener("touchend", () => releaseSheet(false), {passive:true});
  document.addEventListener("touchcancel", () => releaseSheet(true), {passive:true});
  document.addEventListener("click", (e) => {
    if (Date.now() < fpDownGuard && e.target.closest("#fullplayer")) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  /* ---------- the media notification / lock screen ---------- */
  const el = () => document.getElementById("audio");
  let lastSend = 0;
  /* 4.20.1: the cover of the system player / the status-bar island goes through Wave's own local server
     (http://127.0.0.1/px/…, the same proxy the interface uses) instead of being fetched by Java directly: on a Pixel
     the direct download gave nothing and the island showed a blank disc. The server fetches it with its own client
     and the Java side accepts http://127.0.0.1 addresses. Unknown CDNs keep the direct address. */
  const PX_HOSTS = /(^|\.)(sndcdn\.com|soundcloud\.cloud|audius\.co|audius\.org|audius\.network|yandex\.net|yandex\.ru|ytimg\.com|googleusercontent\.com|ggpht\.com|scdn\.co|spotifycdn\.com|deezer\.com|dzcdn\.net)$/i;
  function nativeCover(raw) {
    if (!raw || !/^https:/.test(raw)) return "";
    const u = typeof thumb === "function" ? thumb(raw, "l") : raw;
    if (u.startsWith("/px/")) return location.origin + u;
    let host = "";
    try { host = new URL(u).hostname; } catch { return ""; }
    const key = NATIVE && NATIVE.key ? NATIVE.key() : "";
    if (!key || !PX_HOSTS.test(host) || !/^http:\/\/127\.0\.0\.1(:\d+)?$/.test(location.origin)) return u;
    return `${location.origin}/px/${key}/?u=${encodeURIComponent(u)}`;
  }
  function sendMedia(force) {
    if (!NATIVE || !hasS()) return;
    const now = Date.now();
    if (!force && now - lastSend < 900) return;
    lastSend = now;
    const t = S.current;
    const a = el();
    if (!t || !a) return NATIVE.media(JSON.stringify({ state: "stopped" }));
    const loading = a.readyState < 3 && !a.paused;
    NATIVE.media(
      JSON.stringify({
        trackID: t.id,
        wave: !!S.wave,
        state: loading ? "loading" : a.paused ? "paused" : "playing",
        title: t.title || "",
        artist: t.artist || "",
        cover: nativeCover(stationCover(t)),
        trimPadding: !t.pod && !t.live && !S.ctx?.orderedAlbum && !S.ctx?.preview && !S.stream?.preview &&
          !window.WaveSocial?.inRoom() && !!(S.wave || S.index<S.queue.length-1),
        duration: isFinite(a.duration) ? a.duration : t.duration || 0,
        position: a.currentTime || 0,
        rate: a.playbackRate || 1,
        liked: !!(S.likeSet && S.likeSet.has(t.id)),
      }),
    );
  }
  for (const ev of ["play", "playing", "pause", "ended", "seeked", "loadedmetadata", "waiting"])
    document.addEventListener(ev, (e) => e.target && e.target.tagName === "AUDIO" && sendMedia(true), true);
  setInterval(() => {
    const a = el();
    if (a && !a.paused) sendMedia(true);
  }, 10000);
  window.__waveSendMedia = sendMedia;
  window.waveRemote = (a, arg) => {
    if (!hasS()) return;
    const au = el();
    if (a === "play") {
      if (au?.paused && !(window.__waveNA && audioBuffering())) togglePlay();
    }
    else if (a === "pause" && window.__waveNA) pauseNativePlayback();
    else if (a === "pause" && au && !au.paused) {
      if (audioBuffering()) au.pause();
      else togglePlay();
    }
    else if (a === "next") next();
    else if (a === "prev") prev();
    else if (a === "seek" && au) au.currentTime = (arg || 0) / 1000;
  };

  /* ---------- «Моя волна» before the first track: only the title and the big ▶ (body.m-started after the first sound) */
  /* ---------- the next track is resolved as soon as the current one plays (the PC does it 25 s before the end):
     «следующий» then starts at once instead of waiting for the network (takePre in playAt uses it) ---------- */
  let preT = 0;
  document.addEventListener(
    "playing",
    (e) => {
      if (!e.target || e.target.tagName !== "AUDIO") return;
      const firstSound=!body.classList.contains("m-started");
      body.classList.add("m-started");
      if(firstSound && typeof waveTitle==="function")waveTitle();
      clearTimeout(preT);
      preT = setTimeout(() => {
        try {
          if (typeof prefetchNext === "function") prefetchNext();
        } catch {}
      }, 1200);
    },
    true,
  );
  // a prefetched link is used for 4 minutes (signed CDN links expire) — refresh it while a long track plays
  setInterval(() => {
    const a = el();
    if (!a || a.paused || !hasS() || typeof XF === "undefined" || !XF.pre) return;
    if (Date.now() - XF.pre.at > 3.5 * 60e3) {
      XF.pre = null;
      try {
        prefetchNext();
      } catch {}
    }
  }, 30000);

  /* ---------- the «Моя волна» animation: ~20 frames a second on phones (the PC draws up to 70 — every frame is
     computed in JavaScript, which made the whole interface slow on phones). The motion is slow, it looks the same. */
  if (typeof setWinState === "function") setWinState(false, true);

  document.addEventListener("keydown",event=>{
    if(!event.target.matches?.(".station-rail") || !S.current)return;
    const duration=curDur();
    if(!(duration>0))return;
    const next={ArrowLeft:audio.currentTime-5,ArrowRight:audio.currentTime+5,Home:0,End:duration}[event.key];
    if(next===undefined)return;
    event.preventDefault();event.stopPropagation();
    stopFades();audio.currentTime=Math.max(0,Math.min(duration,next));
  },true);
  // the first ▶ of «Моя волна» starts the wave (not the track left in the player from last time)
  document.addEventListener(
    "click",
    (e) => {
      const b = e.target.closest('.wv-ctl [data-cmd="wave-play"], #wv-now .station-launch');
      if (!b || body.classList.contains("m-started") || !hasS() || typeof startWave !== "function") return;
      if (S.wave && S.current) {
        if (b.classList.contains("station-launch")) {
          e.stopPropagation();
          if (audio.paused) togglePlay();
        }
        return;
      }
      e.stopPropagation();
      e.preventDefault();
      startWave(S.waveOpts || {});
    },
    true,
  );

  /* ---------- the keyboard is open: the tab bar and the mini player step aside ---------- */
  const vv = window.visualViewport;
  let fullH = Math.max(innerHeight, vv ? vv.height : 0);
  const kb = () => {
    const h = vv ? vv.height : innerHeight;
    fullH = Math.max(fullH, h);
    const open = fullH - h > 140 && document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName);
    body.classList.toggle("m-kb", !!open);
  };
  (vv || window).addEventListener("resize", kb);
  document.addEventListener("focusin", () => setTimeout(kb, 250));
  document.addEventListener("focusout", () => setTimeout(kb, 250));

  /* ---------- smooth page changes: the new page fades and rises in ---------- */
  const content = $("#content");
  if (content && window.MutationObserver) {
    let lastR = null;
    new MutationObserver(() => {
      const r = hasS() ? S.route : "";
      if (r === lastR) return;
      lastR = r;
      content.classList.remove("m-enter");
      // Artist/track pages already have a dedicated page-enter animation.
      if (content.dataset.pageEnter) return;
      animateRoute(content);
    }).observe(content, { childList: true });
  }

  /* ---------- first start on the phone: the light look of the glass (the heavy effects are for PC video cards).
     Saved once like any setting — «Настройки → Кастомизация» turns them back on. ---------- */
  (async () => {
    let done = false;
    try {
      done = localStorage.getItem("wave.m.fx") === "1";
    } catch {}
    if (done || typeof api !== "function") return;
    try {
      S.settings = await api("settings", { glassFx: "lite", liquid: { on: false } });
      if (typeof applySettings === "function") applySettings();
      localStorage.setItem("wave.m.fx", "1");
    } catch {}
  })();

  /* 4.20: the «Производительность» card (low-resource mode) is gone — the Rust backend left enough headroom. A mode
     switched on by an older version is switched off, so the animated background is never stuck without a toggle. */
  try {
    if (localStorage.getItem("wave.m.economy") === "1") {
      localStorage.setItem("wave.m.economy", "0");
      if (typeof WaveFx !== "undefined") WaveFx.resume();
    }
  } catch {}
  document.documentElement.dataset.waveEconomy = "0";

  /* 4.20.1: the settings on the phone go from the most needed to the least: what everybody changes first, the
     accounts and the wave next, looks and fine-tuning after, «О программе» (a bug report, updates) at the very end.
     Rows that only make sense on a PC are hidden. */
  const SET_ORDER = {
    main: ["Оформление", "Качество звука", "*more", "О программе"],
    more: ["Яндекс Музыка", "Моя волна", "Источники музыки", "Оффлайн", "Импорт плейлистов", "Профиль", "Приватность профиля",
      "Анимация Моей волны", "Интерфейс", "Жидкое стекло", "Spotify"],
  };
  const PC_ROWS = ["Ширина боковой панели", "Аппаратное ускорение", "Блик за курсором"];
  function orderSettings() {
    const box = document.querySelector(".settings");
    if (!box) return;
    const cards = [...box.querySelectorAll(":scope > .scard")];
    const nameOf = (c) => (c.querySelector("h2")?.textContent || "").trim();
    for (const [tab, order] of Object.entries(SET_ORDER)) {
      const mine = cards.filter((c) => c.dataset.tab === tab);
      if (!mine.length) continue;
      const anchor = mine[mine.length - 1].nextSibling;
      const ranked = [...mine].sort((a, b) => {
        const ia = order.indexOf(nameOf(a) || (a.querySelector(".m-more-row") ? "*more" : ""));
        const ib = order.indexOf(nameOf(b) || (b.querySelector(".m-more-row") ? "*more" : ""));
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
      });
      // only when the order differs (the move itself triggers the observer again)
      if (ranked.some((c, i) => c !== mine[i])) for (const c of ranked) box.insertBefore(c, anchor);
    }
    for (const row of box.querySelectorAll(".row")) {
      const b = (row.querySelector(".lbl b")?.textContent || "").trim();
      if (PC_ROWS.includes(b) && !row.hidden) row.hidden = true;
    }
  }
  new MutationObserver(() => orderSettings()).observe(document.body, { childList: true, subtree: true });

  /* 4.20.1: search — while something is typed the mood chips step aside and the results take the screen */
  document.addEventListener("input", (e) => {
    if (e.target?.id !== "sq") return;
    e.target.closest(".content")?.classList.toggle("m-sq-on", !!e.target.value.trim());
  }, true);
  new MutationObserver(() => {
    const q = document.querySelector(".content #sq");
    if (q) q.closest(".content")?.classList.toggle("m-sq-on", !!q.value.trim());
  }).observe(document.body, { childList: true, subtree: true });

  /* 4.20.1: going to another page (from the «⋯» menu of the full player: «Перейти к исполнителю», «к альбому»…)
     closes the full player — the page opened behind it, so the menu looked broken */
  if (typeof go === "function") {
    const goOrig = go;
    window.go = function (...args) {
      if (document.body.classList.contains("fp-open") && typeof closeFull === "function") closeFull(true);
      const result=goOrig.apply(this, args);
      syncTabs();
      return result;
    };
  }
  // the track panel lives in the page layer, under the full player: «О треке» from the player collapses it first
  if (typeof openTrackPanel === "function") {
    const tpOrig = openTrackPanel;
    window.openTrackPanel = function (...args) {
      if (document.body.classList.contains("fp-open") && typeof closeFull === "function") closeFull(true);
      return tpOrig.apply(this, args);
    };
  }

  /* ---------- the app went to the background / came back ---------- */
  // in the background nothing is drawn at all (the music plays on): the animation, lyrics and progress loops stop
  window.waveVisible = (v) => {
    body.classList.toggle("m-bg", !v);
    if (typeof setWinState === "function") setWinState(!v, true);
    // 4.20.1: also when going to the background — the app is still in the foreground during onPause, so Android
    // still lets the playback service start; once in the background (Pixel: frozen without it) it would be too late
    sendMedia(true);
  };
  window.waveLoginResult = () => {};
})();
