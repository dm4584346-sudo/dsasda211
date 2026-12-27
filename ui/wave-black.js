/* Wave 4.20.6 — «Black»: banner editor by hand (drag + pinch), full-width short banner, clean showcase search. */
(function () {
  "use strict";
  const root = document.documentElement;
  const MH_DEF = 170;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const getMh = (L) => {
    const ls = +localStorage.getItem("wave.bannerMh");
    return clamp(+(L && L.mh) || ls || MH_DEF, 110, 280);
  };
  const layout = () => {
    try { return bannerLayout(); } catch { return { height: 300, x: 50, y: 50, zoom: 100 }; }
  };

  /* ---------- the profile banner: from the very top, edge to edge, a short rectangle ---------- */
  function scrollParent(el) {
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const oy = getComputedStyle(n).overflowY;
      if ((oy === "auto" || oy === "scroll") && n.scrollHeight > n.clientHeight) return n;
    }
    return null;
  }
  function fitBanner(force) {
    if (!root.hasAttribute("data-mobile")) return;
    const b = document.querySelector(".content > .pbanner");
    if (!b || (b.dataset.wbfit && !force)) return;
    const set = (k, v) => b.style.setProperty(k, v, "important");
    set("height", `calc(${getMh(layout())}px + var(--m-head-top, 0px))`);
    set("width", "auto");
    set("margin-top", "0px");
    set("margin-left", "0px");
    set("margin-right", "0px");
    const r = b.getBoundingClientRect();
    const sc = scrollParent(b);
    const scTop = sc ? Math.max(0, sc.getBoundingClientRect().top) : 0;
    const scroll = sc ? sc.scrollTop : window.scrollY;
    set("margin-top", -Math.round(r.top - scTop + scroll) + "px");
    // left edge without page-transition transforms (offset chain), then exactly one screen wide
    let left = 0;
    for (let n = b; n; n = n.offsetParent) left += n.offsetLeft - (n !== b && n.scrollLeft ? n.scrollLeft : 0);
    const vw = document.documentElement.clientWidth || window.innerWidth;
    set("width", vw + "px");
    set("max-width", "none");
    set("margin-left", -Math.round(left) + "px");
    set("margin-right", "0px");
    if (!b.dataset.wbfit) setTimeout(() => fitBanner(true), 450);
    b.dataset.wbfit = "1";
  }
  window.addEventListener("resize", () => requestAnimationFrame(() => fitBanner(true)));

  /* ---------- banner editor ---------- */
  const fitKey = src => "wave.bannerFit."+ (window.WaveSocial?.accountId?.()||"local")+"."+String(src).split("?")[0].slice(-90);
  window.waveFitBanner = src => localStorage.getItem(fitKey(src))==="1";
  async function editor(replace = false) {
    const p = S.settings.profile;
    let draft;
    try {
      if ((replace || !p.banner) && window.WaveBannerFiles) {
        draft = await window.WaveBannerFiles.choose();
        if (!draft) return;
      } else if (!p.banner && !await pickProfileImage("banner")) return;
    } catch (error) {
      console.warn("Wave banner picker", error);
      toast(error.message?.includes("GIF") ? error.message : "Не удалось открыть выбранное фото");
      return;
    }
    const banner = draft?.url || S.settings.profile.banner;
    const L = { ...(draft ? BL_DEF : layout()) };
    dialog(
      `<div class="wb-be"><h3>Баннер</h3><p class="wb-hint">Двигайте фото пальцем, двумя пальцами — приближайте. Двойное нажатие — сброс.</p>
      <div class="wb-stage" id="wb-stage">${bannerImg(banner, L)}</div>
      <label class="wb-fit"><input type="checkbox" id="wb-fit"> Показать целиком</label>
      <div class="wb-label"><span>Высота</span><b id="wb-height-v"></b></div>
      <input type="range" id="wb-height" min="226" max="580" step="1">
      <div class="wb-label"><span>Масштаб</span><b id="wb-zoom-v"></b></div>
      <input type="range" id="wb-zoom" min="100" max="400" step="1">
      <div class="wb-acts"><button class="btn acc wb-save" id="wb-save">Сохранить</button><button class="btn" id="wb-pick">Фото или GIF</button>${p.banner && !draft ? '<button class="btn" id="wb-rm">Убрать</button>' : ""}<button class="btn" data-close>Отмена</button></div></div>`,
      (d) => {
        d.classList.add("wide");
        if (draft) d.addEventListener("close", () => URL.revokeObjectURL(draft.url), { once:true });
        const stage = d.querySelector("#wb-stage"),
          img = stage.querySelector("img"),
          zoom = d.querySelector("#wb-zoom");
        const height=d.querySelector("#wb-height"),fit=d.querySelector("#wb-fit");
        fit.checked=!draft && window.waveFitBanner(banner);
        height.oninput=()=>{L.height=+height.value;draw()};
        fit.onchange=()=>{L.zoom=100;L.x=L.y=50;draw()};
        const draw = () => {
          const w = stage.clientWidth || 320;
          const measured = document.querySelector("#content.edge-profile .pbanner");
          const vw = measured?.clientWidth || document.documentElement.clientWidth;
          const h = clamp(Math.round(L.height*.62),140,360);
          height.value=L.height;
          d.querySelector("#wb-height-v").textContent=h+" px";
          img.style.setProperty("object-fit",fit.checked?"contain":"cover","important");
          stage.style.height = Math.round(w * h / Math.max(1,vw)) + "px";
          img.style.objectPosition = `${L.x}% ${L.y}%`;
          img.style.transformOrigin = `${L.x}% ${L.y}%`;
          img.style.transform = `scale(${L.zoom / 100})`;
          zoom.value = L.zoom;
          d.querySelector("#wb-zoom-v").textContent = Math.round(L.zoom) + "%";
        };
        zoom.oninput = () => { L.zoom = +zoom.value; draw(); };

        /* gestures: one finger moves, two fingers zoom (and move), double tap resets */
        const pts = new Map();
        let pinch = null, lastTap = 0;
        const pan = (dx, dy) => {
          const w = stage.clientWidth, h = stage.clientHeight, z = L.zoom / 100;
          const ratio = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : w / h;
          const size=fit.checked?Math.min:Math.max;
          const rx=size(w,h*ratio)*z-w || 1,ry=size(h,w/ratio)*z-h || 1;
          L.x = clamp(L.x - (dx / rx) * 100, 0, 100);
          L.y = clamp(L.y - (dy / ry) * 100, 0, 100);
        };
        const pinchState = () => {
          const [a, b] = [...pts.values()];
          return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
        };
        stage.addEventListener("pointerdown", (e) => {
          e.preventDefault();
          try { stage.setPointerCapture(e.pointerId); } catch {}
          pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
          stage.classList.add("drag");
          if (pts.size === 2) { const s = pinchState(); pinch = { ...s, z: L.zoom }; }
          if (pts.size === 1) {
            const now = performance.now();
            if (now - lastTap < 300) { L.x = 50; L.y = 50; L.zoom = 100; draw(); }
            lastTap = now;
          }
        });
        stage.addEventListener("pointermove", (e) => {
          const prev = pts.get(e.pointerId);
          if (!prev) return;
          const cur = { x: e.clientX, y: e.clientY };
          if (pts.size >= 2 && pinch) {
            pts.set(e.pointerId, cur);
            const s = pinchState();
            L.zoom = clamp((pinch.z * s.d) / pinch.d, 100, 400);
            pan(s.mx - pinch.mx, s.my - pinch.my);
            pinch.mx = s.mx; pinch.my = s.my;
          } else {
            pan(cur.x - prev.x, cur.y - prev.y);
            pts.set(e.pointerId, cur);
          }
          draw();
        });
        const up = (e) => {
          pts.delete(e.pointerId);
          if (pts.size < 2) pinch = null;
          if (!pts.size) stage.classList.remove("drag");
        };
        stage.addEventListener("pointerup", up);
        stage.addEventListener("pointercancel", up);
        stage.addEventListener("wheel", (e) => { e.preventDefault(); L.zoom = clamp(L.zoom - Math.sign(e.deltaY) * 10, 100, 400); draw(); }, { passive: false });

        const after = () => {
          try { applySettings(); } catch {}
          if (S.route === "profile" || S.route === "settings") reroute();
        };
        d.querySelector("#wb-pick").onclick = () => { d.close(); void editor(true); };
        const remove = d.querySelector("#wb-rm");
        if (remove) remove.onclick = async () => {
          try {
            if (typeof profileImageRevision === "number") profileImageRevision++;
            S.settings = await api("settings", { profile: { banner: null } });
            d.close();
            after();
          } catch (error) {
            console.warn("Wave banner removal", error);
            toast("Не удалось убрать баннер");
          }
        };
        d.querySelector("#wb-save").onclick = async event => {
          const button = event.currentTarget;
          button.disabled = true;
          const out = { height: L.height || 300, x: Math.round(L.x * 10) / 10, y: Math.round(L.y * 10) / 10, zoom: Math.round(L.zoom), mh: Math.round(L.height*.62) };
          try {
            if (typeof profileImageRevision === "number") profileImageRevision++;
            if (draft) {
              const stored = await window.WaveBannerFiles.save(draft);
              if (!stored) throw Error("Empty banner result");
              window.WaveSocial?.editMedia?.("banner");
              Object.assign(S.settings.profile,{banner:stored,bannerRemoved:false});
            }
            S.settings = await api("settings", { profile: { bannerLayout: out } });
            localStorage.setItem(fitKey(S.settings.profile.banner),fit.checked?"1":"0");
            localStorage.setItem("wave.bannerMh", String(out.mh));
            if (S.settings?.profile) S.settings.profile.bannerLayout = { ...(S.settings.profile.bannerLayout || {}), ...out };
            d.close();
            after();
            window.WaveSocial?.scheduleProfileSync();
          } catch (error) {
            console.warn("Wave banner save", error);
            toast("Не удалось сохранить баннер");
          } finally { button.disabled = false; }
        };
        requestAnimationFrame(draw);
        img.onload = draw;
        window.addEventListener("resize", draw);
        d.addEventListener("close", () => window.removeEventListener("resize", draw), { once:true });
      },
    );
  }
  try { window.bannerEditor = editor; } catch {}

  /* ---------- showcase search: live, focused, cleaner ---------- */
  function initShowcase(q) {
    q.dataset.wb = "1";
    const d = q.closest("dialog, .dialog") || q.parentElement;
    d.classList.add("wb-sc");
    const h = d.querySelector("h3");
    if (h && /исполнителя/.test(h.textContent)) d.classList.add("wb-artist");
    q.placeholder = d.classList.contains("wb-artist") ? "Имя исполнителя" : "Название или исполнитель";
    q.setAttribute("autocomplete", "off");
    q.setAttribute("enterkeyhint", "search");
    const form = q.form;
    let t = 0;
    q.addEventListener("input", () => {
      clearTimeout(t);
      if (q.value.trim().length < 2) return;
      t = setTimeout(() => { try { form.requestSubmit(); } catch { form.dispatchEvent(new Event("submit", { cancelable: true })); } }, 380);
    });
    const hint = d.querySelector("#showcase-results > p");
    if (hint) hint.textContent = "Начните печатать — результаты появятся сразу";
    setTimeout(() => q.focus(), 120);
  }

  /* ---------- watch the page ---------- */
  let queued = false;
  const tick = () => {
    queued = false;
    fitBanner(false);
    const q = document.getElementById("showcase-query");
    if (q && !q.dataset.wb) initShowcase(q);
  };
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(tick);
  }).observe(document.body, { childList: true, subtree: true });
  tick();
})();
