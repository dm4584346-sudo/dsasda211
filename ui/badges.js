"use strict";
// Wave 4.18.6 (значки kind=icon — у ника, бейджи kind=badge — раздел), ранее 4.18.3: бейджи — карточки в отдельном разделе профиля + шторка с описанием (вместо нашивок у ника).
(function () {
  const isBadge = (b) => !!b && typeof b === "object" && b.kind === "badge";
  const isIcon = (b) => !!b && typeof b === "object" && b.kind !== "badge";
  const E = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const HEX = /^#[a-f0-9]{6}$/i;
  const DESC = { "wave-developer": "Создатель Wave.", "android-developer": "Делает Wave для Android.", headphones: "Для тех, кто всегда на своей волне. Кстати, её зовут Лилит.", "early-listener": "Один из первых пользователей, зарегистрированных в Wave.", contributor: "Помогает развивать Wave.", curator: "Собирает музыку, которую хочется слушать." };
  const safeImg = (u) => (typeof u === "string" && /^https:\/\//.test(u) && u.length <= 600 ? u : "");
  const color = (b) => (HEX.test(b.color) ? b.color : "#a78bfa");
  const date = (v) => { if(!v)return ""; const d = new Date(v); return isNaN(d) ? "" : d.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" }).replace(/\s*г\.?$/, ""); };
  function art(b) {if(b.code==="verified-dev")return "<svg class=\"official-check\" viewBox=\"0 0 24 24\"><path fill=\"currentColor\" d=\"M12 0l3 2 3.6-.2 1.6 3.3L23 7l-.5 3.5L24 14l-2.6 2.6-.8 3.6-3.6.7L14 24l-3.4-1.6L7 23l-2-3-3.5-1.4.2-3.7L0 12l1.8-3.1L1.7 5.4 5 4l2-3 3.1.6Z\"/><path d=\"m6.8 12.2 3.2 3.2 7.1-7\" fill=\"none\" stroke=\"var(--tick-ink,#fff)\" stroke-width=\"2.35\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>";
    if(b.code==="nexus-wife")return '<img class="wb-img" src="nexus-wife.jpg" alt="жинка разраба">';if(b.code==="nexus-lime")return '<img class="wb-img" src="nexus.gif" alt="Nexus">';
    const img = safeImg(b.image || b.image_url);
    if (img) return '<img data-art-label="' + E(b.label || '') + '" class="wb-img" alt="" draggable="false" decoding="async" src="' + E(img) + '"><span class="wb-ico" hidden>' + E(String(b.icon || "✦").slice(0, 16)) + "</span>";
    if (b.asset === "girl-headphones") return '<picture><source media="(prefers-reduced-motion: reduce)" srcset="assets/badge-girl-still.png"><img class="wb-img wb-gif" alt="" draggable="false" src="assets/badge-girl.gif"></picture>';
    return '<span class="wb-ico">' + E(String(b.icon || "✦").slice(0, 16)) + "</span>";
  }
  const iconTile = (b, i) => '<button type="button" class="wave-badge" data-wb-icon="' + i + '" style="--wb:' + color(b) + '" title="' + E(b.label || "Значок") + '" aria-label="' + E(b.label || "Значок") + '">' + art(b) + '</button>';
  const tile = (b, i) => '<button type="button" class="wb-tile" data-wb="' + i + '" style="--wb:' + color(b) + '" title="' + E(b.label || "Бейдж") + '" aria-label="' + E(b.label || "Бейдж") + '">' + art(b) + "</button>";
  function section(list) {
    if (!list.length) return null;
    const s = document.createElement("section");
    s.className = "wb-section";
    s.innerHTML = '<h2 class="wb-title">Бейджи</h2><div class="wb-sub">Список полученных пользователем наград</div><div class="wb-grid">' + list.map(tile).join("") + "</div>";
    s._wb = list;
    return s;
  }
  function close() {
    const o = document.querySelector(".wb-sheet-wrap");
    if (!o) return;
    o.classList.remove("on");
    setTimeout(() => o.remove(), 220);
  }
  function open(b) {
    document.querySelectorAll(".wb-sheet-wrap").forEach((n) => n.remove());
    const o = document.createElement("div");
    o.className = "wb-sheet-wrap";
    const when = date(b.at);
    o.innerHTML = '<div class="wb-sheet" role="dialog" aria-modal="true" aria-label="' + E(b.label || "Бейдж") + '"><div class="wb-handle"></div><div class="wb-head"><div class="wb-name">' + E(b.label || "Бейдж") + '</div><div class="wb-tile wb-big" style="--wb:' + color(b) + '">' + art(b) + '</div></div><p class="wb-desc">' + E(b.description || DESC[b.code] || "") + "</p>" + (when ? '<div class="wb-date-l">Дата получения:</div><div class="wb-date">' + E(when) + "</div>" : "") + '<button type="button" class="wb-ok">Понял</button></div>';
    if(isBadge(b)&&(b.title||b.albumId||b.trackId)){
      const openMusic=()=>{
        close();
        const album=/^\d{1,15}$/.test(b.albumId)?String(b.albumId):"";
        const id=/^\d{1,15}$/.test(b.trackId)?"ym:"+b.trackId:"";
        if(id&&TRACKS.has(id))return go("track:"+id);
        if(album){
          const route="rplaylist:yma:"+album;
          if(id)S.hlTrack={route,id,t:{id,source:"yandex",artist:b.artist||"",title:b.title||b.label}};
          return go(route);
        }
        go("search:"+encodeURIComponent([b.artist,b.title||b.label].filter(Boolean).join(" ")));
      };
      for(const node of o.querySelectorAll(".wb-name,.wb-big")){
        node.tabIndex=0;node.setAttribute("role","link");node.setAttribute("aria-label","Открыть "+(b.title||b.label));
        node.onclick=openMusic;node.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();openMusic();}};
      }
    }
    document.body.append(o);
    requestAnimationFrame(() => o.classList.add("on"));
    o.addEventListener("click", (e) => { if (e.target === o || e.target.closest(".wb-ok")) close(); });
    o.querySelector(".wb-ok").focus();
  }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && document.querySelector(".wb-sheet-wrap")) close(); });
  // шторка открывается только по нажатию на значок у ника или на бейдж в разделе
  document.addEventListener("click", (e) => {
    const p = e.target.closest && e.target.closest(".wave-badges[data-wb-list] .wave-badge");
    if (p) {
      const w = p.closest(".wave-badges");
      let l = [];
      try { l = JSON.parse(w.dataset.wbList || "[]"); } catch {}
      const i = Number(p.dataset.wbIcon);
      if (l[i]) { e.preventDefault(); e.stopPropagation(); open(l[i]); }
      return;
    }
    const t = e.target.closest && e.target.closest(".wb-section .wb-tile");
    if (!t) return;
    const s = t.closest(".wb-section"), b = s && s._wb && s._wb[+t.dataset.wb];
    if (b) open(b);
  });
  // обложка не загрузилась: пробуем .png, потом показываем значок
  document.addEventListener("error", (e) => {
    const im = e.target;
    if (!im || !im.classList || !im.classList.contains("wb-img") || im.classList.contains("wb-gif")) return;
    if (im._artJob && !im.dataset.artDone) return;
    if (/\.jpg$/.test(im.src) && !im.dataset.retry) { im.dataset.retry = "1"; im.src = im.src.replace(/\.jpg$/, ".png"); return; }
    const ico = im.parentNode && im.parentNode.querySelector(".wb-ico");
    im.remove();
    if (ico) ico.hidden = false;
  }, true);

  function mount(scope) {
    (scope || document).querySelectorAll("template.wave-badges-src").forEach((t) => {
      let list = [];
      try { list = JSON.parse(t.dataset.badges || "[]"); } catch {}
      const anchor = t.closest(".phead") || t;
      const old = anchor.parentNode && anchor.parentNode.querySelector(":scope > .wb-section");
      if (old) old.remove();
      const s = section(Array.isArray(list) ? list.filter((b) => b && typeof b === "object") : []);
      if (s) { anchor.after(s); }
      let patches=[];
      if(t.closest("[data-own-badges]")) patches=window.WaveRewards.shown();
      else try{patches=JSON.parse(t.dataset.patches||"[]");}catch{}
      const own=t.closest("[data-own-badges]");
      const slot=own && anchor.parentElement.parentElement.querySelector("#profile-rewards");
      if(slot){
        if(!slot.firstElementChild)slot.append(document.createElement("span"));
        window.WaveRewards.mount(slot.firstElementChild,patches);
        window.WaveRewards.settings(slot);
      }else window.WaveRewards.mount(s||anchor,patches);
    });
  }
  window.WaveBadges = {
    html(list,patches=[]) {
      const all = Array.isArray(list) ? list : [];
      const icons = all.filter(isIcon), badges = all.filter(isBadge);
      const shown = icons.slice(0, 8);
      const nick = shown.length ? '<span class="wave-badges" data-wb-list="' + E(JSON.stringify(shown)) + '">' + shown.map(iconTile).join("") + '</span>' : "";
      return nick + '<template class="wave-badges-src" data-patches="' + E(JSON.stringify(patches)) + '" data-badges="' + E(JSON.stringify(badges.slice(0, 40))) + '"></template>';
    },
    label(b) { return (b && b.label) || (isBadge(b) ? "Бейдж" : "Значок"); },
    mount,
    open,
  };
  try { mount(document.getElementById("content")); } catch {}
})();