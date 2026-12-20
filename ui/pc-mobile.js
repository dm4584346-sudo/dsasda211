"use strict";

window.WavePcMobile = (() => {
  const nameOrder = new Intl.Collator("ru", { sensitivity: "base", numeric: true });
  const normalize = value => String(value ?? "").normalize("NFC").toLocaleLowerCase("ru").replaceAll("ё", "е").trim();
  const validDuration = value => Number.isFinite(Number(value)) && Number(value) > 0 && Number(value) <= 86400;

  function durationSuffix(tracks, matches = {}) {
    if (!tracks.length) return "";
    let total = 0;
    let known = 0;
    for (const track of tracks) {
      const fallback = matches?.[track.id]?.duration;
      const duration = validDuration(track.duration) ? track.duration : fallback;
      if (!validDuration(duration)) continue;
      total += Number(duration);
      known++;
    }
    if (!known) return " · Длительность уточняется";
    return " · "+durationLabel(total)+(known<tracks.length ? " · Без длительности: "+(tracks.length-known) : "");
  }
  function durationLabel(total){
    total = Math.round(total);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor(total / 60) % 60;
    const seconds = total % 60;
    const label = hours ? `${hours} ч${minutes ? ` ${minutes} мин` : ""}` :
      minutes ? `${minutes} мин${seconds ? ` ${seconds} с` : ""}` : `${seconds} с`;
    return label;
  }

  function playlistSubtitle(p) {
    const list=Array.isArray(p.tracks)?p.tracks:null;
    const count=list ? list.length : Number.isInteger(p.count) && p.count>=0 ? p.count : null;
    let text=count===null ? "" : plural(count,"трек","трека","треков");
    if(list?.length) text+=durationSuffix(list,p.matched);
    else if(!list && validTotal(p.totalDuration)) {
      text+=" · "+durationLabel(Number(p.totalDuration));
      if(Number.isInteger(p.durationUnknown)&&p.durationUnknown>0) text+=" · Без длительности: "+p.durationUnknown;
    }
    return [text.replace(/^ · /,""),p.owner].filter(Boolean).join(" · ");
  }
  function validTotal(value){return Number.isFinite(Number(value))&&Number(value)>0;}
  function orderCollection(items, query, sort) {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    const result = items.filter(item => {
      const key = normalize(`${item.title ?? ""} ${item.owner ?? ""}`);
      return words.every(word => key.includes(word));
    });
    if (sort === "name") result.sort((a, b) => nameOrder.compare(a.title, b.title));
    if (sort === "count") result.sort((a, b) => (Number(b.count) || 0) - (Number(a.count) || 0));
    return result;
  }

  function collection(kind, items) {
    const playlists = kind === "pl";
    const label = playlists ? "плейлисты" : "альбомы";
    const key = `wave.collection.${kind}`;
    const preferences = { sort: "default", layout: "grid" };
    try { Object.assign(preferences, JSON.parse(localStorage.getItem(key) || "{}")); } catch {}
    if (!["default", "name", "count"].includes(preferences.sort)) preferences.sort = "default";
    if (preferences.layout !== "list") preferences.layout = "grid";
    setContent(`<section class="pc-library" aria-label="${playlists ? "Плейлисты" : "Альбомы"}">
      <div class="pc-library-toolbar"><label class="pc-library-filter">${icon("search")}<input type="search" aria-label="Найти ${label}" placeholder="Найти ${label}" autocomplete="off"></label>
      ${playlists ? `<button type="button" class="pc-library-new" aria-label="Создать плейлист" title="Создать плейлист">${icon("plus")}</button>` : ""}</div>
      <div class="pc-library-controls"><label><span>Сортировка</span><select><option value="default">По умолчанию</option><option value="name">По названию</option><option value="count">По числу треков</option></select></label>
      <button type="button" class="pc-library-layout" aria-pressed="false">${icon("list")}<span>Список</span></button></div>
      <div class="grid m-sub pc-library-results"></div><p class="empty pc-library-empty" role="status" hidden></p></section>`);
    const panel = $(".pc-library");
    const input = panel.querySelector("input");
    const sort = panel.querySelector("select");
    const layout = panel.querySelector(".pc-library-layout");
    const results = panel.querySelector(".pc-library-results");
    const empty = panel.querySelector(".pc-library-empty");
    sort.value = preferences.sort;
    function update() {
      const list = orderCollection(items, input.value, sort.value);
      const compact = preferences.layout === "list";
      results.classList.toggle("as-list", compact);
      layout.setAttribute("aria-pressed", String(compact));
      results.innerHTML = list.map(plCard).join("");
      empty.hidden = Boolean(list.length);
      if (!list.length) empty.textContent = input.value.trim() ? "Ничего не найдено" :
        playlists ? "Здесь будут ваши плейлисты" : "Нет сохранённых альбомов";
      lazyScan();
    }
    function save() {
      preferences.sort = sort.value;
      try { localStorage.setItem(key, JSON.stringify(preferences)); } catch {}
      update();
    }
    input.addEventListener("input", update);
    sort.addEventListener("change", save);
    layout.addEventListener("click", () => {
      preferences.layout = preferences.layout === "grid" ? "list" : "grid";
      save();
    });
    panel.querySelector(".pc-library-new")?.addEventListener("click", () => newPlaylistDialog());
    update();
  }

  const labelsKey = "wave.mobile.trackLabels.v1";
  const supportedTrack = track => typeof track?.id === "string" && /^(sc|ym|sp|au|yt|vk|zvuk|lf):/.test(track.id);
  const appearanceKey = "wave.mobile.appearance.v1";
  const appearances = [["liquid", "Wave Glass"], ["noir", "WaveNoir"], ["noir423", "Винил"]];
  const validLook = look => appearances.some(([value]) => value === look);
  let appearancePreference;
  function appearance(skin) {
    return appearancePreference || (skin === "yandex" ? "noir423" : "liquid");
  }
  async function saveAppearance(look) {
    if (!validLook(look)) return;
    await api("kv-set", { set: { [appearanceKey]: look } });
    appearancePreference = look;
  }
  let labels = {};
  let labelLoad;
  let labelWrite = Promise.resolve();
  function loadLabels() {
    if (!labelLoad) labelLoad = api("kv-all").then(data => {
      if (["studio","wave"].includes(data?.[appearanceKey])) appearancePreference = "liquid";
      else if (data?.[appearanceKey] === "warm") appearancePreference = "noir423";
      else if (validLook(data?.[appearanceKey])) appearancePreference = data[appearanceKey];
      const stored = JSON.parse(data?.[labelsKey] || "{}");
      if (stored && typeof stored === "object" && !Array.isArray(stored)) labels = stored;
    }).catch(() => { labelLoad = null; });
    return labelLoad;
  }
  function display(track) {
    if (!supportedTrack(track) || !Object.hasOwn(labels, track.id)) return track;
    const label = labels[track.id];
    if (typeof label?.title !== "string" || typeof label?.artist !== "string") return track;
    return { ...track, title: label.title, artist: label.artist };
  }
  function editLabel(track) {
    dialog(`<h3>Название и исполнитель</h3><div class="pc-label-fields"><label>Название<input name="title" maxlength="300" required></label>
      <label>Исполнитель<input name="artist" maxlength="300" required></label></div><p class="muted" role="status" data-label-status></p>
      <div class="acts"><button type="button" class="btn" data-label-reset>Сбросить</button><button type="button" class="btn acc" data-label-save>Сохранить</button></div>`, modal => {
      const title = modal.querySelector('[name="title"]');
      const artist = modal.querySelector('[name="artist"]');
      const save = modal.querySelector('[data-label-save]');
      const reset = modal.querySelector('[data-label-reset]');
      const status = modal.querySelector('[data-label-status]');
      const current = display(track);
      title.value = current.title || "";
      artist.value = current.artist || "";
      reset.hidden = current === track;
      const clean = value => value.replace(/[\x00-\x1f\x7f]/g, " ").trim();
      async function submit(original) {
        if (save.disabled) return;
        const titleText = clean(title.value), artistText = clean(artist.value);
        if (!original && (!titleText || !artistText || titleText.length > 300 || artistText.length > 300)) {
          status.textContent = "Укажите название и исполнителя, до 300 символов в каждом поле.";
          return;
        }
        save.disabled = reset.disabled = true;
        try {
          const write = labelWrite.then(async () => {
            await loadLabels();
            const next = { ...labels };
            if (original || (titleText === track.title && artistText === track.artist)) delete next[track.id];
            else next[track.id] = { title: titleText, artist: artistText };
            const json = JSON.stringify(next);
            if (new TextEncoder().encode(json).length > 512 * 1024) throw Error("Сбросьте несколько ранее изменённых подписей и повторите попытку.");
            await api("kv-set", { set: { [labelsKey]: json } });
            labels = next;
          });
          labelWrite = write.catch(() => {});
          await write;
          if (modal.open && modal.querySelector('[data-label-save]') === save) {
            modal.close();
            if (S.current?.id === track.id) updateNow(S.current, S.stream);
            renderQueue();
            closeTrackPanel(true);
            reroute();
            toast(original ? "Исходная подпись восстановлена" : "Подпись сохранена");
          }
        } catch (error) {
          status.textContent = error.message || "Не удалось сохранить подпись.";
        } finally {
          save.disabled = reset.disabled = false;
        }
      }
      save.addEventListener("click", () => submit(false));
      reset.addEventListener("click", () => submit(true));
      for (const field of [title, artist]) field.addEventListener("keydown", event => {
        if (event.key === "Enter" && !event.isComposing) { event.preventDefault(); submit(false); }
      });
    });
  }

  function artworkSource(raw) {
    const url = new URL(raw, location.href);
    if (url.protocol === "blob:" && url.origin === location.origin) return url.href;
    if (url.protocol === "data:" && /^data:image\/(png|jpe?g|gif|webp|avif);base64,/i.test(raw)) return raw;
    if (url.origin === location.origin && /^\/(?:m|px|ui\/assets)\//.test(url.pathname)) return url.href;
    if (url.protocol !== "https:" || url.username || url.password) throw Error("Адрес обложки недоступен для отправки.");
    const key = window.WaveAndroid?.key?.() || new URLSearchParams(location.search).get("k");
    if (key && location.hostname === "127.0.0.1") return `/px/${encodeURIComponent(key)}/?u=${encodeURIComponent(url.href)}`;
    return url.href;
  }
  async function artworkBlob(response) {
    const limit = 8 * 1024 * 1024;
    if (!response.ok || !response.body?.getReader) throw Error("Не удалось загрузить обложку.");
    const mime = response.headers.get("content-type")?.split(";")[0] || "";
    if (!/^image\/(?:png|jpe?g|gif|webp|avif)$/i.test(mime)) throw Error("Этот формат обложки не поддерживается.");
    const reader = response.body.getReader(), chunks = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return new Blob(chunks, { type: mime });
        size += value.byteLength;
        if (size > limit) throw Error("Обложка больше 8 МБ.");
        chunks.push(value);
      }
    } finally { reader.cancel().catch(() => {}); }
  }
  async function shareCover(image, button) {
    const stamp = image?.dataset.u;
    const raw = stamp ? thumb(stamp, "l") : image?.currentSrc || image?.src;
    if (!raw || button.disabled) return;
    button.disabled = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    let objectURL;
    try {
      const resource = await fetch(artworkSource(raw), { signal: controller.signal, credentials: "omit", referrerPolicy: "no-referrer" });
      objectURL = URL.createObjectURL(await artworkBlob(resource));
      const decoded = new Image();
      decoded.src = objectURL;
      await decoded.decode();
      if (!button.isConnected || button.closest(".lbox")?.hidden || image.dataset.u !== stamp) return;
      const width = decoded.naturalWidth, height = decoded.naturalHeight;
      if (!width || !height || width * height > 32_000_000) throw Error("Слишком большое изображение.");
      const scale = Math.min(1, 960 / Math.max(width, height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      canvas.getContext("2d").drawImage(decoded, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/png");
      const base64 = data.slice(data.indexOf(",") + 1);
      if (!base64 || base64.length > 5_000_000) throw Error("Изображение слишком большое для отправки.");
      if (window.webkit?.messageHandlers?.wave) window.webkit.messageHandlers.wave.postMessage({ t: "share-artwork", v: base64 });
      else if (window.WavePlaybackEnvironment?.shareArtwork) {
        if (!window.WavePlaybackEnvironment.shareArtwork(base64)) throw Error("Не удалось открыть меню отправки.");
      } else {
        const link = document.createElement("a");
        link.href = data;
        link.download = "Wave-обложка.png";
        link.click();
      }
    } catch (error) {
      if (button.isConnected) toast(error.name === "AbortError" ? "Обложка загружается слишком долго." : (error.message || "Обложка недоступна."));
    } finally {
      clearTimeout(timeout);
      if (objectURL) URL.revokeObjectURL(objectURL);
      button.disabled = false;
    }
  }

  return { playlistSubtitle, durationSuffix, orderCollection, collection, loadLabels, display, supportedTrack, editLabel, shareCover, appearance, appearances, saveAppearance };
})();
