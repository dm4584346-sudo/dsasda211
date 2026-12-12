"use strict";

(() => {
  let active;
  function dismiss(element) {
    if (!element.open || element.dataset.closing) return;
    element.dataset.closing = "true";
    const finish = () => { if (element.open) element.close(); };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) finish();
    else setTimeout(finish, 160);
  }

  function swipe(handle, close) {
    if (!handle || handle.dataset.waveSwipe) return;
    handle.dataset.waveSwipe = "1";
    let origin;
    handle.addEventListener("pointerdown", event => {
      if (event.button !== 0 || event.target.closest("button")) return;
      origin = event.clientY;
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener("pointerup", event => {
      if (origin != null && event.clientY - origin > 46) close();
      origin = null;
    });
    handle.addEventListener("pointercancel", () => { origin = null; });
  }

  function sheet({ title, description = "", body = "", className = "" }, mount) {
    if (active?.open) active.close();
    const opener = document.activeElement;
    const element = document.createElement("dialog");
    element.className = "wave-sheet " + className;
    element.innerHTML = `<header class="wave-sheet-head"><span class="wave-grab" aria-hidden="true"></span>
      <div><h2 id="wave-sheet-title">${esc(title)}</h2><button class="wave-icon-button" type="button" aria-label="Закрыть" data-sheet-close>${icon("close")}</button></div>
      ${description ? `<p>${esc(description)}</p>` : ""}</header><div class="wave-sheet-body">${body}</div>`;
    element.setAttribute("aria-labelledby", "wave-sheet-title");
    document.body.append(element);
    active = element;
    const close = () => dismiss(element);
    element.querySelector("[data-sheet-close]").onclick = close;
    swipe(element.querySelector(".wave-sheet-head"), close);
    element.addEventListener("cancel", event => { event.preventDefault(); close(); });
    let startedOutside = false;
    element.addEventListener("pointerdown", event => { startedOutside = event.target === element; });
    element.addEventListener("click", event => { if (startedOutside && event.target === element) close(); });
    element.addEventListener("close", () => {
      element.remove();
      if (active === element) {
        active = null;
        if (opener?.isConnected) opener.focus({ preventScroll: true });
      }
    }, { once: true });
    element.showModal();
    mount?.(element.querySelector(".wave-sheet-body"), close, element);
    return element;
  }

  const row = ({ label, value, id, note = "" }) =>
    `<button class="wave-choice-row" type="button" id="${esc(id)}" aria-haspopup="dialog">
      <span><b>${esc(label)}</b>${note ? `<small>${esc(note)}</small>` : ""}</span>
      <span class="wave-choice-value" data-wave-value>${esc(value)}</span>${icon("right")}</button>`;

  const state = ({ title, description = "", emblem = "note", action = "", actionId = "" }) =>
    `<div class="wave-state"><div class="wave-state-icon" aria-hidden="true">${icon(emblem)}</div>
      <strong>${esc(title)}</strong>${description ? `<p>${esc(description)}</p>` : ""}
      ${action ? `<button class="wave-button" type="button" id="${esc(actionId)}">${esc(action)}</button>` : ""}</div>`;

  const toggle = ({ label, description = "", id }) =>
    `<button type="button" id="${esc(id)}" class="wave-switch-row" role="switch" aria-checked="false">
      <span><b>${esc(label)}</b>${description ? `<small>${esc(description)}</small>` : ""}</span><i aria-hidden="true"></i></button>`;

  function choices({ title, description, options, value, searchable = false }, commit) {
    const list = options.map(([key, label]) => `<button class="wave-option" type="button" data-choice="${esc(key)}"
      aria-pressed="${key === value}"><span>${esc(label)}</span>${key === value ? '<span aria-hidden="true">✓</span>' : ""}</button>`).join("");
    return sheet({ title, description, body: `${searchable ? '<input class="wave-input" aria-label="Найти вариант" placeholder="Найти">' : ""}
      <div class="wave-option-list">${list}</div><p class="wave-form-error" role="alert" hidden></p>` }, (host, close) => {
      const buttons = [...host.querySelectorAll("[data-choice]")];
      const input = host.querySelector("input");
      if (input) input.oninput = () => buttons.forEach(button => {
        button.hidden = !button.textContent.toLowerCase().includes(input.value.toLowerCase().trim());
      });
      host.addEventListener("click", async event => {
        const option = event.target.closest("[data-choice]");
        if (!option) return;
        buttons.forEach(button => button.disabled = true);
        try {
          await commit(option.dataset.choice);
          close();
        } catch (error) {
          console.warn("Wave choice", error);
          const feedback = host.querySelector("[role=alert]");
          feedback.hidden = false;
          feedback.textContent = "Не удалось сохранить выбор. Попробуйте ещё раз.";
          buttons.forEach(button => button.disabled = false);
        }
      });
    });
  }

  function time(title, value, commit) {
    const unit = (key, name, max) => `<div class="wave-clock-unit" data-unit="${key}" data-limit="${max}">
      <button class="wave-icon-button" type="button" data-step="1" aria-label="${name}: прибавить">${icon("down")}</button>
      <label><input class="wave-input" aria-label="${name}" inputmode="numeric" maxlength="2"><small>${name}</small></label>
      <button class="wave-icon-button" type="button" data-step="-1" aria-label="${name}: убавить">${icon("down")}</button></div>`;
    sheet({ title, body: `<div class="wave-clock">${unit("h","Часы",24)}<span aria-hidden="true">:</span>${unit("m","Минуты",60)}</div>
      <p class="wave-form-error" role="alert" hidden></p><button class="wave-button wave-primary" type="button">Сохранить</button>` }, (host, close) => {
      const values = value.split(":");
      const units = [...host.querySelectorAll("[data-unit]")];
      units.forEach((unit, i) => {
        const input = unit.querySelector("input"), limit = +unit.dataset.limit;
        input.value = values[i];
        input.oninput = () => { input.value = input.value.replace(/\D/g, "").slice(0, 2); };
        unit.querySelectorAll("[data-step]").forEach(button => button.onclick = () => {
          input.value = String(((+input.value || 0) + +button.dataset.step + limit) % limit).padStart(2, "0");
        });
      });
      host.querySelector(".wave-primary").onclick = async event => {
        const button = event.currentTarget;
        const inputs = units.map(unit => unit.querySelector("input").value);
        const error = host.querySelector("[role=alert]");
        if (inputs.some((item, i) => !item || +item >= +units[i].dataset.limit)) {
          error.textContent = "Проверьте часы и минуты.";
          error.hidden = false;
          return;
        }
        button.disabled = true;
        try {
          await commit(inputs.map(item => item.padStart(2, "0")).join(":"));
          close();
        } catch (failure) {
          console.warn("Wave time", failure);
          error.hidden = false;
          error.textContent = "Не удалось сохранить время. Попробуйте ещё раз.";
          button.disabled = false;
        }
      };
    });
  }

  window.WaveUI = { sheet, row, state, toggle, choices, time, swipe, dismissActive() {
    if (!active?.open) return false;
    dismiss(active);
    return true;
  } };
})();
