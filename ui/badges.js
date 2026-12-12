"use strict";
// Wave 4.18.6 (значки kind=icon — у ника, бейджи kind=badge — раздел), ранее 4.18.3: бейджи — карточки в отдельном разделе профиля + шторка с описанием (вместо нашивок у ника).
(function () {
  const PREV = window.WaveBadges; // значки у ника из patches.js
  const isBadge = (b) => !!b && typeof b === "object" && b.kind === "badge";
  const isIcon = (b) => !!b && typeof b === "object" && b.kind !== "badge";
  const E = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const HEX = /^#[a-f0-9]{6}$/i;
  const DESC = { "wave-developer": "Создатель Wave.", "android-developer": "Делает Wave для Android.", headphones: "Для тех, кто всегда на своей волне. Кстати, её зовут Лилит.", "early-listener": "Один из первых пользователей, зарегистрированных в Wave.", contributor: "Помогает развивать Wave.", curator: "Собирает музыку, которую хочется слушать." };
  const safeImg = (u) => (typeof u === "string" && /^https:\/\//.test(u) && u.length <= 600 ? u : "");
  const color = (b) => (HEX.test(b.color) ? b.color : "#a78bfa");
  const date = (v) => { if(!v)return ""; const d = new Date(v); return isNaN(d) ? "" : d.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" }).replace(/\s*г\.?$/, ""); };
  function art(b) {
    const img = safeImg(b.image || b.image_url);
    if (img) return '<img data-art-label="' + E(b.label || '') + '" class="wb-img" alt="" draggable="false" decoding="async" src="' + E(img) + '"><span class="wb-ico" hidden>' + E(String(b.icon || "✦").slice(0, 16)) + "</span>";
    return '<span class="wb-ico">' + E(String(b.icon || "✦").slice(0, 16)) + "</span>";
  }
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
      const i = Array.prototype.indexOf.call(w.querySelectorAll(".wave-badge"), p);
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
    });
  }
  window.WaveBadges = {
    // У ника больше ничего не рисуется — только данные; раздел «Бейджи» строит mount()
    html(list) {
      const all = Array.isArray(list) ? list : [];
      const icons = all.filter(isIcon), badges = all.filter(isBadge);
      let nick = "";
      try { nick = icons.length && PREV && typeof PREV.html === "function" ? PREV.html(icons) : "";
        if (nick) nick = nick.replace('<span class="wave-badges"', '<span class="wave-badges" data-wb-list="' + E(JSON.stringify(icons.slice(0, 8))) + '"'); } catch { nick = ""; }
      return nick + '<template class="wave-badges-src" data-badges="' + E(JSON.stringify(badges.slice(0, 40))) + '"></template>';
    },
    label(b) { return isBadge(b) ? (b.label || "Бейдж") : PREV && PREV.label ? PREV.label(b) : (b && b.label) || "Значок"; },
    mount,
    open,
  };
  try { mount(document.getElementById("content")); } catch {}
})();