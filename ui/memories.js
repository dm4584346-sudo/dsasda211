"use strict";

(() => {
  const periods = [
    ["recent", "Последние 7 дней", 0],
    ["week", "Неделю назад", 0],
    ["month", "Месяц назад", 1],
    ["quarter", "Три месяца назад", 3],
    ["half", "Полгода назад", 6],
    ["year", "Год назад", 12],
    ["day", "В этот день", 0],
  ];
  const repeatChoices = [
    ["off", "Выключено"], ["10", "Последние 10 треков"], ["25", "Последние 25 треков"],
    ["50", "Последние 50 треков"], ["100", "Последние 100 треков"], ["24h", "Последние 24 часа"],
  ];
  const dateFormat = new Intl.DateTimeFormat("ru", { day: "numeric", month: "long", year: "numeric" });

  function interval(key, months, now = new Date()) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (key === "recent") {
      const start = new Date(day), end = new Date(day);
      start.setDate(start.getDate() - 6);
      end.setDate(end.getDate() + 1);
      return [[+start, +end]];
    }
    if (key === "day") {
      const prior = new Date(day.getFullYear() - 1, day.getMonth(), day.getDate());
      if (prior.getMonth() !== day.getMonth()) return [];
      const next = new Date(prior);
      next.setDate(next.getDate() + 1);
      return [[+prior, +next]];
    }
    const center = new Date(day);
    if (key === "week") center.setDate(center.getDate() - 7);
    else {
      center.setDate(1);
      center.setMonth(center.getMonth() - months);
      const last = new Date(center.getFullYear(), center.getMonth() + 1, 0).getDate();
      center.setDate(Math.min(day.getDate(), last));
    }
    const start = new Date(center), end = new Date(center);
    start.setDate(start.getDate() - 3);
    end.setDate(end.getDate() + 4);
    return [[+start, +end]];
  }

  let selected = "recent";
  function view() {
    setContent(`<article class="wf-memories">
      <header class="wf-memories-header"><div class="wf-memories-art" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
        <div><h1>Музыкальная<br>машина времени</h1><p>Вернитесь к музыке, которая звучала в Wave.</p></div></header>
      <div class="wave-period-bar">${WaveUI.row({label:"Период", value:periods.find(([id]) => id === selected)[1], id:"wf-memory-period"})}
        <p id="wf-memory-dates" class="wave-secondary"></p></div>
      <section id="wf-memories-results" aria-live="polite"></section>
    </article>`);
    const host = $("#wf-memories-results");
    const period = $("#wf-memory-period");
    let sequence = 0;
    async function render() {
      const request = ++sequence;
      const [key, name, months] = periods.find(([id]) => id === selected);
      const ranges = interval(key, months);
      const dates = ranges.map(([a, b]) => key === "day" ? dateFormat.format(a) :
        dateFormat.format(a) + " — " + dateFormat.format(b - 1)).join(", ");
      $("#wf-memory-dates").textContent = dates || "В прошлом году такой даты не было";
      host.innerHTML = skel(3);
      try {
        const data = await api("listen-memories", { ranges });
        if (!host.isConnected || request !== sequence) return;
        const tracks = data.tracks.map(row => row.track);
        const covers = [...new Set(tracks.map(track => track.cover).filter(Boolean))].slice(0, 4);
        $(".wf-memories-art").classList.toggle("has-covers", !!covers.length);
        $$(".wf-memories-art i").forEach((el, i) => {
          el.style.backgroundImage = covers[i] ? cssUrl(thumb(covers[i], "m")) : "";
        });
        if (!tracks.length) {
          host.innerHTML = WaveUI.state({ title:"За этот период нет истории", emblem:"clock",
            description:"Прослушивания появятся здесь после воспроизведения музыки в Wave. Можно выбрать другой период." });
          return;
        }
        const lid = reg(tracks);
        const counts = (rows) => rows.map(([label, count]) => `<li>${esc(label)} <small>${count}</small></li>`).join("");
        host.innerHTML = `<p class="wave-secondary">${plural(data.total, "прослушивание", "прослушивания", "прослушиваний")}</p>
          <div class="wf-memory-actions"><button class="btn acc" data-memory-play>Слушать</button>
            <button class="btn" data-memory-shuffle>Перемешать</button><button class="btn" data-memory-save>Сохранить как плейлист</button></div>
          <div class="wf-memory-taste">${data.artists.length ? `<section><h2>Исполнители</h2><ol>${counts(data.artists)}</ol></section>` : ""}
            ${data.genres.length ? `<section><h2>Жанры</h2><ol>${counts(data.genres)}</ol></section>` : ""}</div>
          <h2>Самые прослушиваемые</h2>
          <div class="wf-memory-tracks">${data.tracks.map((row, i) => `<div class="wf-memory-track">
            ${trackRow(row.track, lid, i)}<span aria-label="Прослушиваний">${row.count}</span></div>`).join("")}</div>`;
        host.querySelector("[data-memory-play]").onclick = () => playList(tracks, 0, { title: "Музыкальная машина времени", go: "memories" });
        host.querySelector("[data-memory-shuffle]").onclick = () => {
          S.shuffle = true;
          syncModes();
          playList(tracks, shuffleStart(tracks), { title: "Музыкальная машина времени", go: "memories" });
        };
        host.querySelector("[data-memory-save]").onclick = async event => {
          const button = event.currentTarget;
          button.disabled = true;
          try {
            const saved = await api("playlist-create", { title: "Машина времени · " + name, tracks });
            await reloadLib();
            toast("Подборка сохранена");
            if (host.isConnected && saved?.id) go("playlist:" + saved.id);
          } catch (error) {
            toast(error.message, 5000);
          } finally {
            button.disabled = false;
          }
        };

      } catch (error) {
        console.warn("Wave memories", error);
        if (host.isConnected && request === sequence) {
          host.innerHTML = WaveUI.state({title:"Не удалось открыть историю", action:"Повторить", actionId:"wf-memory-retry"});
          host.querySelector("button").onclick = render;
        }
      }
    }
    period.onclick = () => WaveUI.choices({title:"Период", options:periods, value:selected}, next => {
      selected = next;
      period.querySelector("[data-wave-value]").textContent = periods.find(([key]) => key === next)[1];
      void render();
    });
    void render();
  }

  function settings(container) {
    if (!container || container.querySelector("[data-anti-repeat]")) return;
    const card = document.createElement("section");
    card.className = "scard";
    card.dataset.tab = "play";
    const label = value => repeatChoices.find(([id]) => id === value)?.[1] || repeatChoices[0][1];
    card.innerHTML = `<h2>Антиповтор</h2>${WaveUI.row({id:"wf-anti-repeat", label:"Избегать повторов",
      value:label(S.settings.antiRepeat), note:"Моя волна, рекомендации и перемешивание"})}`;
    container.appendChild(card);
    const button = card.querySelector("button");
    button.dataset.antiRepeat = "";
    button.onclick = () => WaveUI.choices({title:"Антиповтор",
      description:"Wave отдаёт приоритет свежим трекам. Если выбор небольшой, музыка продолжит играть.",
      options:repeatChoices, value:S.settings.antiRepeat || "off"}, async antiRepeat => {
      S.settings = await api("settings", { antiRepeat });
      button.querySelector("[data-wave-value]").textContent = label(S.settings.antiRepeat);
      preferNextUnheard();
      syncModes();
    });
  }
  window.WaveMemories = { view, settings };
})();
