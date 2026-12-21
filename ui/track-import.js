"use strict";

(() => {
  const artistHeader = /^(artist name\(s\)|artist names?|artists?|исполнител[ьи])$/i;
  const titleHeader = /^(track name|track title|track|title|название|трек)$/i;
  function readTable(text, separator) {
    const rows = [];
    let row = [], field = "", quoted = false;
    for (let i = 0; i <= text.length; i++) {
      const char = text[i];
      if (quoted) {
        if (char === undefined) throw Error("Проверьте кавычки в CSV.");
        if (char !== '"') field += char;
        else if (text[i + 1] === '"') { field += '"'; i++; }
        else quoted = false;
      } else if (char === '"' && !field) quoted = true;
      else if (char === separator || char === "\n" || char === undefined) {
        row.push(field.trim());
        field = "";
        if (char !== separator) { rows.push(row); row = []; }
      } else field += char;
    }
    return rows;
  }
  function parseTracks(text) {
    text = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim();
    if (/^[\[{]/.test(text)) {
      let data;
      try { data = JSON.parse(text); } catch { /* a plain artist can start with [ */ }
      if (data) {
        const payload = data.response ?? data;
        const rows = Array.isArray(payload) ? payload : payload.items ?? payload.tracks ?? payload.audios;
        if (!Array.isArray(rows) || rows.length > 1000) throw Error("Выберите список до 1000 треков.");
        text = rows.map(row => {
          const artist = row?.artist ?? row?.performer;
          const title = row?.title ?? row?.name;
          if (typeof artist !== "string" || typeof title !== "string" || !artist.trim() || !title.trim()) return "?";
          return artist.replace(/\s+/g," ").trim()+"\t"+title.replace(/\s+/g," ").trim();
        }).join("\n");
      }
    }
    const head = text.split("\n", 1)[0];
    let table;
    for (const separator of [",", ";", "\t"]) {
      if (!head.includes(separator)) continue;
      let header;
      try { [header] = readTable(head, separator); } catch { continue; }
      const artist = header.findIndex(name => artistHeader.test(name));
      const title = header.findIndex(name => titleHeader.test(name));
      if (artist < 0 || title < 0) continue;
      table = readTable(text, separator).slice(1).map(row => row.some(Boolean) ? [row[artist], row[title]] : null);
      break;
    }
    const rows = table || text.split("\n").map(line => !line.trim() ? null : line.match(/^(.+?)(?:\t+|\s+[—–-]\s+)(.+)$/)?.slice(1) || []);
    const entries = new Map(), invalid = [];
    for (const [index, row] of rows.entries()) {
      if (!row) continue;
      const artist = row[0]?.trim(), title = row[1]?.trim();
      if (!artist || !title || artist.length > 300 || title.length > 300) {
        invalid.push(index + (table ? 2 : 1));
        continue;
      }
      const key = (artist.normalize("NFC") + "\t" + title.normalize("NFC")).toLocaleLowerCase();
      entries.set(key, { artist, title });
    }
    return { entries: [...entries.values()], invalid };
  }

  // Older native bridges only provide search. Match conservatively and
  // never forward VK links, identifiers or session fields to a music provider.
  async function findVK(entry) {
    const norm = value => String(value || "").normalize("NFKC").toLowerCase()
      .replace(/ё/g,"е").replace(/[^\p{L}\p{N}]+/gu," ").trim();
    const artist = norm(entry.artist), title = norm(entry.title);
    if (!artist || !title) return;
    const result = await api("search", {q:entry.artist+" "+entry.title,source:"all"});
    const songs = (result.tracks || []).filter(t => t.id && !t.id.startsWith("sp:") &&
      t.streamable !== false && !t.preview && t.q !== "drm" &&
      norm(t.artist) === artist && norm(t.title) === title);
    return songs.find(t=>t.explicit) || songs[0];
  }

  window.WaveTrackImport = {
    open(source) {
      const fromVK = source === "vk";
      const defaultTitle = fromVK ? "Моя музыка · VK" : "Импорт музыки";
      dialog(
        (fromVK ? '<h3>Импорт из VK Музыки</h3><p class="muted">Выберите JSON, CSV или TXT со списком из VK либо вставьте строки «Исполнитель — Трек». До 1000 треков за раз. Переносятся совпадения из каталога Wave.</p>' :
          '<h3>Импорт списка треков</h3><p class="muted">Вставьте список «Артист — Трек» или выберите CSV со столбцами «Исполнитель» и «Название».</p>') +
        '<label class="wave-import-field">Куда добавить<select name="destination"><option value="">Новый плейлист</option></select></label>' +
        '<label class="wave-import-field" data-import-title>Название плейлиста<input name="playlist" maxlength="80"></label>' +
        '<label class="wave-import-field">Файл со списком<input type="file" accept=".json,application/json,.csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"></label>' +
        '<label class="wave-import-field">Список треков<textarea name="tracks" rows="6" maxlength="60000" placeholder="Артист — Трек" spellcheck="false"></textarea></label>' +
        '<details class="wave-import-preview" hidden><summary>Найденные треки</summary><ul></ul></details><p class="wave-import-status muted" role="status"></p><details class="wave-import-missing" hidden><summary>Пропущенные треки</summary><ul></ul></details>' +
        '<div class="acts"><button class="btn" data-close>Закрыть</button><button type="button" class="btn acc" data-import-find>Найти треки</button></div>',
        d => {
          const field = d.querySelector("textarea");
          const title = d.querySelector('[name="playlist"]');
          const destination = d.querySelector('[name="destination"]');
          const titleRow = d.querySelector('[data-import-title]');
          title.placeholder = defaultTitle;
          for (const playlist of S.playlists) {
            if (!playlist.id?.startsWith("local:") || playlist.kind === "album" || playlist.source === "saved" || playlist.remote) continue;
            const option = document.createElement("option");
            option.value = playlist.id;
            option.textContent = playlist.title;
            destination.append(option);
          }
          const preview = d.querySelector(".wave-import-preview");
          const file = d.querySelector('[type="file"]');
          const status = d.querySelector("[role=status]");
          const missing = d.querySelector(".wave-import-missing");
          const button = d.querySelector("[data-import-find]");
          let revision = 0;
          let busy = false;
          let saving = false;
          let found = [];
          function updateDestination() {
            titleRow.hidden = Boolean(destination.value);
            if (found.length) button.textContent = destination.value ? "Добавить в плейлист" : "Сохранить плейлист";
          }
          destination.addEventListener("change", updateDestination);
          function showList(details, entries, limit) {
            details.hidden = entries.length === 0;
            const list = entries.slice(0, limit).map(entry => {
              const item = document.createElement("li");
              item.textContent = entry.artist + " — " + entry.title;
              return item;
            });
            if (entries.length > limit) {
              const item = document.createElement("li");
              item.textContent = "Ещё " + (entries.length - limit);
              list.push(item);
            }
            details.querySelector("ul").replaceChildren(...list);
          }
          function reset() {
            revision++;
            busy = false;
            found = [];
            field.readOnly = false;
            missing.hidden = true;
            preview.hidden = true;
            status.textContent = "";
            button.textContent = "Найти треки";
          }
          field.addEventListener("input", reset);
          let fileRevision = 0;
          file.addEventListener("change", async () => {
            const selected = file.files?.[0];
            file.value = "";
            if (!selected || saving) return;
            const ticket = ++fileRevision;
            reset();
            field.value = "";
            if (selected.size > 1024 * 1024) { status.textContent = "Файл должен занимать не больше 1 МБ."; return; }
            const current = revision;
            button.disabled = true;
            try {
              const content = await selected.text();
              if (ticket === fileRevision && current === revision && d.open) {
                field.value = content;
                if (!title.value) title.value = selected.name?.replace(/\.[^.]+$/, "").slice(0, 80) || "";
              }
            } catch (_) {
              if (ticket === fileRevision && current === revision && d.open) status.textContent = "Не удалось прочитать файл.";
            } finally {
              if (ticket === fileRevision) button.disabled = false;
            }
          });
          d.addEventListener("close", () => { revision++; }, { once: true });
          button.onclick = async () => {
            if (saving) return;
            if (busy) {
              reset();
              status.textContent = "Поиск отменён.";
              return;
            }
            if (found.length) {
              saving = true;
              const route = S.route;
              button.disabled = true;
              try {
                let id = destination.value;
                if (id) await api("playlist-add", { id, tracks: found });
                else ({ id } = await api("playlist-create", { title: title.value.trim() || defaultTitle, tracks: found }));
                found = [];
                const dialogActive = d.open && d.querySelector("[data-import-find]") === button;
                if (dialogActive) d.close();
                await reloadLib().catch(error => console.warn("Wave collection refresh", error));
                if (dialogActive && S.route === route) go("playlist:" + id);
              } catch (error) {
                if (d.querySelector("[data-import-find]") === button) status.textContent = "Не удалось сохранить треки. Попробуйте ещё раз.";
                console.warn("Wave playlist import", error);
              } finally {
                saving = false;
                button.disabled = false;
              }
              return;
            }
            let parsed;
            try { parsed = parseTracks(field.value); }
            catch (error) { status.textContent = error.message; return; }
            const { entries, invalid } = parsed;
            if (invalid.length || !entries.length || entries.length > 1000) {
              status.textContent = invalid.length ? "Проверьте формат строк: " + invalid.slice(0, 10).join(", ") :
                entries.length > 1000 ? "За один раз можно перенести до 1000 треков." : "Добавьте хотя бы один трек.";
              return;
            }
            const request = ++revision;
            busy = true;
            field.readOnly = true;
            missing.hidden = true;
            preview.hidden = true;
            button.textContent = "Остановить поиск";
            const seen = new Set(), skipped = [];
            const matches = [];
            for (const [i, entry] of entries.entries()) {
              status.textContent = "Проверено " + i + " из " + entries.length + ". Найдено " + matches.length + ".";
              let track;
              try {
                track = fromVK ? await findVK(entry) : await api("import-find-track", entry);
              } catch (error) {
                if (revision !== request || !d.open) return;
                reset();
                status.textContent = "Поиск прервался. Проверьте подключение и повторите попытку.";
                return;
              }
              if (revision !== request || !d.open) return;
              if (track?.id) {
                if (!seen.has(track.id)) matches.push(track);
                seen.add(track.id);
              } else skipped.push(entry);
            }
            busy = false;
            field.readOnly = false;
            found = matches;
            status.textContent = "Найдено " + found.length + ". Пропущено " + skipped.length + ".";
            showList(preview, found, 20);
            showList(missing, skipped, 1000);
            if (found.length) updateDestination();
            else button.textContent = "Найти треки";
          };
        }
      );
    }
  };
})();

