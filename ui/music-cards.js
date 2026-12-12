"use strict";
(() => {
  const titleOf = t => [t.artist, t.title].filter(Boolean).join(" — ");
  const keyOf = s => String(s || "").trim().toLowerCase();
  const catalogKey = /^(ym|sp|sc|au|yt):[a-z0-9_:-]+$/i;

  function encodeCard(card) {
    const bytes = new TextEncoder().encode(JSON.stringify(card));
    return "WAVE1:" + btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(""))
      .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function decodeCard(input) {
    if (input.startsWith("{")) return JSON.parse(input);
    const configured = window.WaveCardPage;
    const link = configured && input.split(/\s+/).reverse().find(word => word.startsWith(configured + "#"));
    const code = link ? [null, link.slice(configured.length + 1)] : input.match(/\bWAVE1:([a-z0-9_-]+)/i);
    if (!code) return JSON.parse(input);
    if (!/^[A-Za-z0-9_-]{1,4000}$/.test(code[1])) throw new SyntaxError("Invalid card token");
    const bytes = Uint8Array.from(atob(code[1].replace(/-/g,"+").replace(/_/g,"/")), c => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  function shareText(card) {
    const minutes = Math.floor(card.start / 60), seconds = Math.floor(card.start % 60);
    const encoded = encodeCard(card);
    const link = window.WaveCardPage ? window.WaveCardPage + "#" + encoded.slice(6) : encoded;
    return ["🎧 " + titleOf(card), "С " + minutes + ":" + String(seconds).padStart(2,"0"),
      card.note.trim(), link].filter(Boolean).join("\n");
  }

  function openCard() {
    dialog(`<div class="wf-music-dialog"><h2>Музыкальная открытка</h2>
      <label>Трек в Wave<input id="card-query" type="search" placeholder="Название или исполнитель" autocomplete="off"></label>
      <div id="card-tracks" class="wf-card-tracks"></div>
      <div id="card-edit" hidden><p>Выбранный трек<br><b id="card-selected"></b></p>
        <label>Начало, секунды<input id="card-start" type="number" inputmode="numeric" min="0" step="1" value="0"></label>
        <label>Подпись<input id="card-note" maxlength="240" placeholder="Можно оставить пустой"></label>
        <button class="btn acc" id="card-share">Поделиться</button>
      </div>
      <details><summary>Открыть полученную открытку</summary>
        <textarea id="card-code" rows="2" placeholder="Вставь сообщение из Telegram или код"></textarea>
        <button class="btn" id="card-open">Найти трек</button>
      </details><p id="card-status" role="status"></p><button class="btn" data-close>Закрыть</button></div>`, d => {
      const field = id => d.querySelector("#card-" + id);
      const query = field("query"), tracks = field("tracks"), status = field("status");
      const source = [S.current, ...S.likes, ...S.history].filter(Boolean);
      let selected, timer, request = 0;
      const select = track => {
        selected = {...track};
        status.textContent = "";
        field("edit").hidden = false;
        field("selected").textContent = titleOf(track);
        field("start").value = "0";
        field("edit").scrollIntoView?.({block:"nearest"});
        for (const button of tracks.children) button.setAttribute("aria-pressed", String(button.dataset.trackId === track.id));
      };
      const list = rows => {
        tracks.replaceChildren();
        const unique = new Map();
        for (const track of rows) {
          if (catalogKey.test(track?.id) && !unique.has(track.id)) unique.set(track.id, track);
        }
        for (const track of Array.from(unique.values()).slice(0, 12)) {
          const button = document.createElement("button");
          button.className = "btn";
          button.type = "button";
          button.dataset.trackId = track.id;
          button.setAttribute("aria-pressed", String(selected?.id === track.id));
          button.textContent = titleOf(track);
          button.onclick = () => select(track);
          tracks.append(button);
        }
      };
      list(source);

      query.oninput = () => {
        clearTimeout(timer);
        const turn = ++request, q = query.value.trim();
        selected = null;
        field("edit").hidden = true;
        const local = q ? source.filter(t => keyOf(titleOf(t)).includes(keyOf(q))) : source;
        list(local);
        status.textContent = "";
        if (q.length < 2) return;
        const current = () => turn === request && query.isConnected && d.open;
        timer = setTimeout(async () => {
          if (!current()) return;
          try {
            const result = await api("search", { q });
            if (!current()) return;
            list([...local, ...(result.tracks || [])]);
            if (!selected) status.textContent = tracks.children.length ? "" : "Треки не найдены";
          } catch (error) {
            if (current()) status.textContent = local.length
              ? "Каталог недоступен. Можно выбрать трек из своей коллекции."
              : error.message;
          }
        }, 330);
      };
      field("share").onclick = () => {
        if (!selected) return;
        const start = Number(field("start").value);
        const duration = Number(selected.duration);
        if (!Number.isInteger(start) || start < 0 || start > 86400 || (duration > 0 && start >= duration)) {
          status.textContent = "Проверь позицию начала";
          return;
        }
        const card = {format:"wavecard", version:1, id:selected.id, title:selected.title, artist:selected.artist || "", start, note:field("note").value};
        window.webkit.messageHandlers.wave.postMessage({t:"share-card", v:shareText(card)});
      };
      field("open").onclick = () => resolveCard(field("code").value.trim(), source, status);
    });
  }
  let incomingSequence = 0;
  async function resolveCard(input, source, status) {
    const sequence = ++incomingSequence;
    try {
      if (input.length > 5000) throw Error("Слишком длинный код открытки");
      const card = decodeCard(input);
      if (card?.format !== "wavecard" || card.version !== 1 || typeof card.title !== "string" ||
          typeof card.artist !== "string" || !Number.isFinite(card.start) || card.start < 0 || card.start > 86400)
        throw Error("Проверь код открытки");
      status.textContent = "Ищу песню…";
      const local = source.find(t => t.id === card.id);
      const r = local ? {tracks:[]} : await api("search", {q:[card.artist, card.title].filter(Boolean).join(" ")});
      if (sequence !== incomingSequence || !status.isConnected || !status.closest("dialog")?.open) return;
      const track = local || r.tracks?.find(t => t.id === card.id) ||
        r.tracks?.find(t => keyOf(t.title) === keyOf(card.title) && keyOf(t.artist) === keyOf(card.artist));
      if (!track) throw Error("Трек не найден в доступных каталогах");
      const button = document.createElement("button");
      button.className = "btn";
      button.textContent = "Слушать «" + track.title + "»";
      status.textContent = typeof card.note === "string" ? card.note.slice(0,240) + " " : "";
      status.append(button);
      button.onclick = () => {
        if (window.WaveSocial && !window.WaveSocial.canPlay()) return;
        S.startAt = {id:track.id, t:card.start};
        playList([track], 0, {go:"search"});
        status.closest("dialog")?.close();
      };
    } catch (error) {
      if (sequence !== incomingSequence) return;
      status.textContent = error instanceof SyntaxError ? "Вставь полный код открытки" : error.message;
    }
  }


  window.openWaveCard = token => {
    const source = [S.current, ...S.likes, ...S.history].filter(Boolean);
    dialog('<div class="wf-music-dialog"><h2>Музыкальная открытка</h2><p role="status"></p><button class="btn" data-close>Закрыть</button></div>',
      d => resolveCard("WAVE1:" + token, source, d.querySelector("[role=status]")));
  };
  function signalReady() {
    window.webkit?.messageHandlers?.wave?.postMessage({t:"card-ready"});
  }
  if (SPL.ready) signalReady();
  else document.addEventListener("wave:ready", signalReady, {once:true});
  document.addEventListener("click", e => {
    if (e.target.closest("[data-music-card]")) openCard();
  });
})();
