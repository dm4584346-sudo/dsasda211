"use strict";
(() => {
  const node = id => document.getElementById(id);
  const token = location.hash.slice(1);
  try {
    if (!/^[A-Za-z0-9_-]{1,4000}$/.test(token)) throw Error();
    const bytes = Uint8Array.from(atob(token.replace(/-/g,"+").replace(/_/g,"/")), c => c.charCodeAt(0));
    const card = JSON.parse(new TextDecoder().decode(bytes));
    if (card?.format !== "wavecard" || card.version !== 1 || typeof card.title !== "string" ||
        typeof card.artist !== "string" || !Number.isInteger(card.start) || card.start < 0 || card.start > 86400) throw Error();
    node("track").textContent = card.title.slice(0,200);
    node("artist").textContent = card.artist.slice(0,200);
    node("position").textContent = "С " + Math.floor(card.start / 60) + ":" + String(card.start % 60).padStart(2,"0");
    node("note").textContent = typeof card.note === "string" ? card.note.slice(0,240) : "";
    node("open").href = "wave-ios://card/" + token;
    node("open").hidden = false;
    node("help").textContent = "Открывается в Wave на iPhone.";
    node("code").value = "WAVE1:" + token;
    node("copy").onclick = async () => {
      try {
        await navigator.clipboard.writeText(node("code").value);
        node("copy").textContent = "Скопировано";
      } catch {
        node("code").focus();
        node("code").select();
      }
    };
    node("fallback").hidden = false;
  } catch {
    node("help").textContent = "Ссылка неполная или повреждена. Попроси отправить открытку ещё раз.";
  }
})();
