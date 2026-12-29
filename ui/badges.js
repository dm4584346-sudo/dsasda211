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
  function kindOf(b) {
    const i = String(b.icon || ""), l = String(b.label || "");
    if (b.asset === "girl-headphones") return "gif";
    if (/⌘/.test(i)) return "cmd";
    if (/🤖/.test(i) || /(^|[^а-яё])(бот|робот)([^а-яё]|$)|\brobot\b/i.test(l) && !i) return "robot";
    if (/🔷|🔹|💎|💠|◆|◇|♦/.test(i)) return "diamond";
    if (/🎵|🎶|♪|♫|🎼|🎧|🎹|🎸/.test(i) || /куратор|создател\S* музык|музык/i.test(l)) return "music";
    if (/⌘/.test(i)) return "cmd";
    if (/✦|⭐|★|☆|✨|🌟|✧|💫/.test(i) || !i) return "star";
    return "generic";
  }
  const DEF = { robot: "#38bdf8", diamond: "#3b82f6", music: "#a855f7", star: "#f5b301", cmd: "#ef4444", generic: "#a78bfa" };

  // Embroidered thread: a thick thread body plus a lighter dashed "stitch" line on top.
  const thread = (d, c = "#fff", w = 2.6) =>
    `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="${d}" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="${(w * 0.35).toFixed(2)}" stroke-dasharray="1.1 1.3" stroke-linecap="round"/>`;
  const fill = (d, c) =>
    `<path d="${d}" fill="${c}"/>` +
    `<path d="${d}" fill="none" stroke="rgba(0,0,0,.28)" stroke-width=".6"/>` +
    `<path d="${d}" fill="none" stroke="rgba(255,255,255,.35)" stroke-width=".5" stroke-dasharray=".8 1" transform="translate(.3 .3)"/>`;
  const texture = (clip) =>
    `<g opacity=".13" stroke="#000" stroke-width=".45">${Array.from({ length: 12 }, (_, k) => `<path d="M${k * 3 - 8} 32 L${k * 3 + 8} 0"/>`).join("")}</g>`;

  function shape(kind) {
    if (kind === "diamond") return "M16 1.8 L30.2 16 L16 30.2 L1.8 16 Z";
    if (kind === "music" || kind === "star" || kind === "generic") return "M16 1.8 A14.2 14.2 0 1 1 15.99 1.8 Z";
    if (kind === "robot") return "M6 2.5 H26 Q29.5 2.5 29.5 6 V22 Q29.5 26 26 27.5 L16 30.5 L6 27.5 Q2.5 26 2.5 22 V6 Q2.5 2.5 6 2.5 Z";
    return "M7 2.2 H25 Q29.8 2.2 29.8 7 V25 Q29.8 29.8 25 29.8 H7 Q2.2 29.8 2.2 25 V7 Q2.2 2.2 7 2.2 Z";
  }
  function inner(kind) {
    if (kind === "diamond") return "M16 5.2 L26.8 16 L16 26.8 L5.2 16 Z";
    if (kind === "music" || kind === "star" || kind === "generic") return "M16 5 A11 11 0 1 1 15.99 5 Z";
    if (kind === "robot") return "M7 5.6 H25 Q26.4 5.6 26.4 7 V21.6 Q26.4 24 24.4 24.8 L16 27.3 L7.6 24.8 Q5.6 24 5.6 21.6 V7 Q5.6 5.6 7 5.6 Z";
    return "M8 5.3 H24 Q26.7 5.3 26.7 8 V24 Q26.7 26.7 24 26.7 H8 Q5.3 26.7 5.3 24 V8 Q5.3 5.3 8 5.3 Z";
  }
  function icon(kind, b) {
    switch (kind) {
      case "robot":
        return thread("M16 6.6 V9.2", "#e0f2fe", 1.6) + `<circle cx="16" cy="6.4" r="1.3" fill="#fde047" stroke="rgba(0,0,0,.3)" stroke-width=".4"/>` +
          fill("M9.5 10 H22.5 Q24.5 10 24.5 12 V19 Q24.5 21 22.5 21 H9.5 Q7.5 21 7.5 19 V12 Q7.5 10 9.5 10 Z", "#f1f5f9") +
          `<circle cx="12.6" cy="14.6" r="1.7" fill="#0ea5e9"/><circle cx="19.4" cy="14.6" r="1.7" fill="#0ea5e9"/>` +
          thread("M12.8 18.3 H19.2", "#334155", 1.1) + thread("M7.5 14.5 H6 M24.5 14.5 H26", "#e0f2fe", 1.5);
      case "diamond":
        return fill("M16 8.6 L21.6 13 L16 23.6 L10.4 13 Z", "#bfdbfe") + thread("M10.4 13 H21.6 M13.4 13 L16 23.6 L18.6 13 M13.4 13 L16 8.6 L18.6 13", "#1d4ed8", .8);
      case "music":
        return thread("M13 21 V10.2 L22 8.4 V19.2", "#f5f3ff", 1.9) + thread("M13 12.6 L22 10.8", "#f5f3ff", 1.6) +
          fill("M13 21 m-3 0 a3 2.3 -20 1 0 6 0 a3 2.3 -20 1 0 -6 0", "#f5f3ff") + fill("M22 19.2 m-3 0 a3 2.3 -20 1 0 6 0 a3 2.3 -20 1 0 -6 0", "#f5f3ff");
      case "star":
        return fill("M16 6.8 L18.7 12.9 L25.2 13.4 L20.2 17.7 L21.8 24.2 L16 20.7 L10.2 24.2 L11.8 17.7 L6.8 13.4 L13.3 12.9 Z", "#fff7cc") +
          thread("M16 10.6 L17.2 14.4 L21 14.6 M16 10.6 L14.8 14.4 L11 14.6", "#f59e0b", .7);
      case "cmd":
        return thread("M13.5 11 V21 M18.5 11 V21 M11 13.5 H21 M11 18.5 H21 M13.5 13.5 A2.5 2.5 0 1 0 11 11 M18.5 13.5 A2.5 2.5 0 1 1 21 11 M13.5 18.5 A2.5 2.5 0 1 1 11 21 M18.5 18.5 A2.5 2.5 0 1 0 21 21", "#fff1f2", 1.7);
      default:
        return `<text x="16" y="21.2" text-anchor="middle" font-size="13" font-family="Segoe UI Emoji,Segoe UI,sans-serif">${E(String(b.icon || "✦").slice(0, 4))}</text>`;
    }
  }
  function patchSvg(kind, b, color) {
    const s = shape(kind), i = inner(kind);
    return `<svg class="wp-svg" viewBox="0 0 32 32" width="26" height="26" aria-hidden="true">` +
      `<path d="${s}" fill="rgba(0,0,0,.35)" transform="translate(.6 1.1)"/>` +
      `<path d="${s}" fill="${color}"/>` +
      `<path d="${s}" fill="none" stroke="rgba(0,0,0,.35)" stroke-width="2.6"/>` +
      `<path d="${s}" fill="none" stroke="rgba(255,255,255,.22)" stroke-width="1.2" stroke-dasharray=".5 .7"/>` +
      texture() +
      `<path d="${i}" fill="rgba(255,255,255,.08)" stroke="rgba(255,255,255,.8)" stroke-width=".9" stroke-dasharray="1.6 1.2" stroke-linecap="round"/>` +
      icon(kind, b) + `</svg>`;
  }
  function art(b) {if(b.code==="verified-dev")return "<svg class=\"official-check\" viewBox=\"0 0 24 24\"><path fill=\"currentColor\" d=\"M12 0l3 2 3.6-.2 1.6 3.3L23 7l-.5 3.5L24 14l-2.6 2.6-.8 3.6-3.6.7L14 24l-3.4-1.6L7 23l-2-3-3.5-1.4.2-3.7L0 12l1.8-3.1L1.7 5.4 5 4l2-3 3.1.6Z\"/><path d=\"m6.8 12.2 3.2 3.2 7.1-7\" fill=\"none\" stroke=\"var(--tick-ink,#fff)\" stroke-width=\"2.35\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>";
    if(b.code==="nexus-wife")return '<img class="wb-img" src="nexus-wife.jpg" alt="жинка разраба">';if(b.code==="nexus-lime")return '<img class="wb-img" src="nexus.gif" alt="Nexus">';
    const img = safeImg(b.image || b.image_url);
    if (img) return '<img data-art-label="' + E(b.label || '') + '" class="wb-img" alt="" draggable="false" decoding="async" src="' + E(img) + '"><span class="wb-ico" hidden>' + E(String(b.icon || "✦").slice(0, 16)) + "</span>";
    if (b.asset === "girl-headphones") return '<picture><source media="(prefers-reduced-motion: reduce)" srcset="assets/badge-girl-still.png"><img class="wb-img wb-gif" alt="" draggable="false" src="assets/badge-girl.gif"></picture>';
    if(isIcon(b)){
      const kind=kindOf(b);
      return patchSvg(kind,b,HEX.test(b.color)?b.color:DEF[kind]||DEF.generic);
    }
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