"use strict";
/* Wave 4.21.7 — liked tile cover, creator badge, recovery after an iOS WebView restart */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const body = document.body;

  /* ---------- 2. «Мне нравится»: the own (live) cover wins over the skin gradients ---------- */
  const LIKE_SEL = ".m-heart, .m-lhi.likes, .ctile.likes, .ylk-cover.likes, .pc.likes";
  const fixLikes = (root) => {
    let lc = null;
    try { lc = typeof S !== "undefined" ? S.likesCover : null; } catch {}
    for (const el of [ ...(root.matches(LIKE_SEL) ? [root] : []), ...root.querySelectorAll(LIKE_SEL) ]) {
      if(el.hasAttribute("data-live-likes"))continue;
      const src = lc || el.dataset.bg || "";
      if (!src) { if (el.classList.contains("wv-own")) { el.classList.remove("wv-own"); el.style.removeProperty("background-image"); } continue; }
      if (el.dataset.wvOwn === src && el.style.getPropertyPriority("background-image") === "important") continue;
      if (el.dataset.gifBg !== undefined) continue; // frozen while the window is hidden
      el.dataset.wvOwn = src;
      el.removeAttribute("data-bg");
      el.style.setProperty("background-image", `url("${String(src).replace(/["\\\n\r]/g, (c) => "\\" + c)}")`, "important");
      el.classList.add("wv-own");
    }
  };

  /* ---------- 3. Creator badge ---------- */
  const CREATORS = ["yota3301", "xantepxl"];
  const RX = new RegExp("@(" + CREATORS.join("|") + ")\\s*$", "i");
  const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#20A4F3"/><path d="M7 12.4l3.3 3.3L17.2 8.8" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const badge = () => {
    const b = document.createElement("span");
    b.className = "wv-verified";
    b.setAttribute("role", "img");
    b.setAttribute("aria-label", "Официальный профиль создателя Wave");
    b.innerHTML = CHECK;
    return b;
  };
  const scanBadges = (root) => {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.nodeValue && n.nodeValue.length < 60 && RX.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
    });
    const hits = [];
    while (w.nextNode()) hits.push(w.currentNode);
    for (const n of hits) {
      const p = n.parentElement;
      if (!p || p.closest("input, textarea, [contenteditable], .wv-vtip, script, style")) continue;
      if (n.nextSibling && n.nextSibling.classList?.contains("wv-verified")) continue;
      n.after(badge());
    }
  };
  let tip = null, tipTimer = 0;
  const hideTip = () => { clearTimeout(tipTimer); tip?.remove(); tip = null; };
  document.addEventListener("click", (e) => {
    const b = e.target.closest?.(".wv-verified");
    if (!b) { hideTip(); return; }
    e.preventDefault(); e.stopPropagation();
    hideTip();
    const r = b.getBoundingClientRect();
    tip = document.createElement("div");
    tip.className = "wv-vtip";
    tip.textContent = "Это официальный профиль создателя Wave";
    const x = Math.max(130, Math.min(innerWidth - 130, r.left + r.width / 2));
    tip.style.left = x + "px";
    tip.style.top = r.top - 8 + "px";
    body.append(tip);
    const arrowShift = r.left + r.width / 2 - x;
    if (arrowShift) tip.style.setProperty("--wv-shift", arrowShift + "px");
    tipTimer = setTimeout(hideTip, 2600);
  }, true);
  addEventListener("scroll", hideTip, { capture: true, passive: true });

  // Inspect changed parts only. A playback tick or a recycled track row must not rescan the whole page.
  let raf = 0;
  const roots = new Set([body]);
  const tick = () => {
    raf = 0;
    const pending = Array.from(roots);
    roots.clear();
    for (const root of pending) {
      if (!root.isConnected) continue;
      fixLikes(root);
      scanBadges(root);
    }
  };
  new MutationObserver(mutations => {
    for (const m of mutations) {
      if (m.target.closest?.(".vlist")) continue;
      for (const node of m.type === "characterData" ? [m.target] : m.addedNodes) {
        if (node.nodeType === 1) roots.add(node);
        else if (node.nodeType === 3 && node.parentElement && RX.test(node.nodeValue)) roots.add(node.parentElement);
      }
    }
    if (roots.size && !raf) raf = requestAnimationFrame(tick);
  }).observe(body, { childList: true, subtree: true, characterData: true });
  raf = requestAnimationFrame(tick);

  // «Нет связи с Wave» right after a restart / wake-up is usually a race: retry by itself with a backoff
  let tries = 0, retryTimer = 0;
  const autoRetry = (now) => {
    const btn = document.getElementById("soc-retry");
    if (!btn) { tries = 0; return; }
    if (retryTimer) return;
    if (!now && tries >= 5) return;
    const delay = now ? 300 : Math.min(8000, 1000 * 2 ** tries);
    retryTimer = setTimeout(() => { retryTimer = 0; tries++; document.getElementById("soc-retry")?.click(); }, delay);
  };
  new MutationObserver(() => autoRetry(false)).observe(body, { childList: true, subtree: true });
  addEventListener("online", () => { tries = 0; autoRetry(true); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { tries = 0; autoRetry(true); } });
})();
