"use strict";

(() => {
  function parseLines(value) {
    const lines = value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const entries = new Map();
    const invalid = [];
    for (const [index, line] of lines.entries()) {
      const match = line.match(/^(.+?)(?:\t+|\s+[—–-]\s+)(.+)$/);
      if (!match || !match[1].trim() || !match[2].trim()) {
        invalid.push(index + 1);
        continue;
      }
      const [, left, right] = match;
      const artist = left.trim(), title = right.trim();
      const key = (artist + "\t" + title).toLocaleLowerCase();
      entries.set(key, { artist, title });
    }
    return { entries: [...entries.values()], invalid };
  }

  window.WaveTrackImport = {
    open() {
      dialog(
        '<h3>Импорт списка треков</h3>' +
        '<p class="muted">Вставьте названия из VK Музыки или другого сервиса. Один трек на строку в формате «Артист — Трек».</p>' +
        '<label class="wave-import-field">Название плейлиста<input name="playlist" maxlength="80" placeholder="Импорт музыки"></label>' +
        '<label class="wave-import-field">Список треков<textarea name="tracks" rows="6" maxlength="60000" placeholder="Артист — Трек" spellcheck="false"></textarea></label>' +
        '<p class="wave-import-status muted" role="status"></p><details class="wave-import-missing" hidden><summary>Пропущенные треки</summary><ul></ul></details>' +
        '<div class="acts"><button class="btn" data-close>Закрыть</button><button type="button" class="btn acc" data-import-find>Найти треки</button></div>',
        d => {
          const field = d.querySelector("textarea");
          const title = d.querySelector("input");
          const status = d.querySelector("[role=status]");
          const missing = d.querySelector("details");
          const button = d.querySelector("[data-import-find]");
          let revision = 0;
          let busy = false;
          let saving = false;
          let found = [];
          function reset() {
            revision++;
            busy = false;
            found = [];
            field.readOnly = false;
            missing.hidden = true;
            status.textContent = "";
            button.textContent = "Найти треки";
          }
          field.addEventListener("input", reset);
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
              button.disabled = true;
              try {
                const result = await api("playlist-create", { title: title.value.trim() || "Импорт музыки", tracks: found });
                await reloadLib();
                if (d.querySelector("[data-import-find]") === button) d.close();
                go("playlist:" + result.id);
              } catch (error) {
                if (d.querySelector("[data-import-find]") === button) status.textContent = "Плейлист не удалось открыть. Проверьте медиатеку.";
                console.warn("Wave playlist import", error);
              } finally {
                saving = false;
                button.disabled = false;
              }
              return;
            }
            const { entries, invalid } = parseLines(field.value);
            if (invalid.length || !entries.length || entries.length > 500) {
              status.textContent = invalid.length ? "Проверьте формат строк: " + invalid.slice(0, 10).join(", ") :
                entries.length > 500 ? "За один раз можно перенести до 500 треков." : "Добавьте хотя бы один трек.";
              return;
            }
            const request = ++revision;
            busy = true;
            field.readOnly = true;
            missing.hidden = true;
            button.textContent = "Остановить поиск";
            const seen = new Set(), skipped = [];
            const matches = [];
            for (const [i, entry] of entries.entries()) {
              status.textContent = "Проверено " + i + " из " + entries.length + ". Найдено " + matches.length + ".";
              let track;
              try {
                track = await api("import-find-track", entry);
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
            if (skipped.length) {
              const list = missing.querySelector("ul");
              list.replaceChildren(...skipped.map(entry => {
                const item = document.createElement("li");
                item.textContent = entry.artist + " — " + entry.title;
                return item;
              }));
              missing.hidden = false;
            }
            button.textContent = found.length ? "Сохранить плейлист" : "Найти треки";
          };
        }
      );
    }
  };
})();

