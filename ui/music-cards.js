"use strict";
(() => {
  const titleOf = t => [t.artist, t.title].filter(Boolean).join(" — ");
  const keyOf = s => String(s || "").trim().toLowerCase();
  const catalogKey = /^(ym|sp|sc|au|yt):[a-z0-9_:-]+$/i;

  function openCard() {
    dialog(`<div class="wf-music-dialog"><h2>Музыкальная открытка</h2>
      <label>Трек в Wave<input id="card-query" type="search" placeholder="Название или исполнитель" autocomplete="off"></label>
      <div id="card-tracks" class="wf-card-tracks"></div>
      <div id="card-edit" hidden><b id="card-selected"></b>
        <label>Начало, секунды<input id="card-start" type="number" min="0" value="0"></label>
        <label>Подпись<input id="card-note" maxlength="240" placeholder="Можно оставить пустой"></label>
        <button class="btn acc" id="card-share">Поделиться</button>
      </div>
      <details><summary>Открыть полученную открытку</summary>
        <textarea id="card-code" rows="2" placeholder="Вставь код открытки"></textarea>
        <button class="btn" id="card-open">Найти трек</button>
      </details><p id="card-status" role="status"></p><button class="btn" data-close>Закрыть</button></div>`, d => {
      const field = id => d.querySelector("#card-" + id);
      const query = field("query"), tracks = field("tracks"), status = field("status");
      const source = [S.current, ...S.likes, ...S.history].filter(Boolean);
      let selected, timer, request = 0;
      const select = track => {
        selected = track;
        field("edit").hidden = false;
        field("selected").textContent = titleOf(track);
        field("start").value = track.id === S.current?.id ? Math.floor(audio.currentTime || 0) : 0;
      };
      const list = rows => {
        tracks.replaceChildren();
        const unique = new Map(rows.filter(t => catalogKey.test(t.id)).map(t => [t.id, t]));
        for (const track of Array.from(unique.values()).slice(0, 12)) {
          const button = document.createElement("button");
          button.className = "btn";
          button.textContent = titleOf(track);
          button.onclick = () => select(track);
          tracks.append(button);
        }
      };
      list(source);
      if (catalogKey.test(S.current?.id || "")) select(S.current);
      query.oninput = () => {
        clearTimeout(timer);
        const turn = ++request, q = query.value.trim();
        list(q ? source.filter(t => keyOf(titleOf(t)).includes(keyOf(q))) : source);
        status.textContent = "";
        if (q.length < 2) return;
        timer = setTimeout(async () => {
          try {
            const result = await api("search", {q});
            if (turn !== request || !query.isConnected || !d.open) return;
            list(result.tracks || []);
            status.textContent = tracks.children.length ? "" : "Треки не найдены";
          } catch (error) {
            if (turn === request && query.isConnected) status.textContent = error.message;
          }
        }, 330);
      };
      field("share").onclick = () => {
        const start = Number(field("start").value);
        const duration = Number(selected.duration);
        if (!Number.isFinite(start) || start < 0 || start > 86400 || (duration > 0 && start >= duration)) {
          status.textContent = "Проверь позицию начала";
          return;
        }
        const card = {format:"wavecard", version:1, id:selected.id, title:selected.title, artist:selected.artist || "", start, note:field("note").value};
        window.webkit.messageHandlers.wave.postMessage({t:"share-card", v:JSON.stringify(card)});
      };
      field("open").onclick = async () => {
        try {
          const input = field("code").value.trim();
          if (input.length > 5000) throw Error("Слишком длинный код открытки");
          const card = JSON.parse(input);
          if (card?.format !== "wavecard" || card.version !== 1 || typeof card.title !== "string" ||
              typeof card.artist !== "string" || !Number.isFinite(card.start) || card.start < 0 || card.start > 86400)
            throw Error("Проверь код открытки");
          status.textContent = "Ищу песню…";
          const local = source.find(t => t.id === card.id);
          const r = local ? {tracks:[]} : await api("search", {q:[card.artist, card.title].filter(Boolean).join(" ")});
          if (!status.isConnected || !d.open) return;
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
            d.close();
          };
        } catch (error) {
          status.textContent = error instanceof SyntaxError ? "Вставь полный код открытки" : error.message;
        }
      };
    });
  }
  document.addEventListener("click", e => {
    if (e.target.closest("[data-music-card]")) openCard();
  });
})();
