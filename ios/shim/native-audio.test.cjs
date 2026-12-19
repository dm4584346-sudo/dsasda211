"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

class Element extends EventTarget {
  constructor(tag) {
    super();
    this.tagName = tag.toUpperCase();
    this.attributes = new Map();
  }
  setAttribute(name, value) { this.attributes.set(name, value); }
  removeAttribute(name) { this.attributes.delete(name); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  hasAttribute(name) { return this.attributes.has(name); }
  remove() {}
}
class Document extends EventTarget {
  constructor() {
    super();
    this.readyState = "loading";
    this.documentElement = { classList: { add() {} } };
  }
  createElement(tag) { return new Element(tag); }
  getElementById() { return this.audio; }
}
const document = new Document();
const posts = [];
const context = {
  Event, Document, Element, DOMException, URL, performance, document, console,
  HTMLAudioElement: Element, MutationObserver: class { observe() {} },
  location: new URL("https://wave.test/ui"), setTimeout, setInterval() {},
  webkit: { messageHandlers: { waveAudio: { postMessage: message => posts.push(message) } } },
};
context.window = context;
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "native-audio.js"), "utf8"), context);

(async () => {
  const audio = new context.Audio("https://wave.test/audio/first");
  document.audio = audio;
  await audio.play();
  assert.equal(audio.paused, false);
  assert.equal(audio.__na.playing, false);
  assert.equal(posts.findLast(message => message.op === "active").id, audio.__na.id);
  audio.pause();
  assert.equal(posts.at(-1).op, "pause");
  assert.equal(audio.paused, true);
  const event = (e, s = {}, generation = audio.__na.generation) =>
    context.__waveNA.ev([{ id: audio.__na.id, e, s: { generation, ...s } }]);
  event("playing", { t: 1 });
  assert.equal(audio.__na.playing, false, "late playing cannot undo a pause");
  event("timeupdate", { t: 1, visualLevel: .4 });
  assert.equal(audio.__na.visualLevel, .4);
  const old = audio.__na.generation;
  audio.src = "https://wave.test/audio/next";
  await audio.play();
  event("ended", { t: 85 }, old);
  event("timeupdate", { t: 85, visualLevel: .8 }, old);
  assert.equal(audio.__na.visualLevel, 0, "a new deck cannot reuse old audio levels");
  assert.equal(audio.ended, false);
  event("playing", { t: 0.3 });
  assert.equal(audio.__na.playing, true);
  event("waiting", { t: 0.3 });
  assert.equal(audio.__na.playing, false);
  event("error", { code: 2 });
  assert.equal(audio.paused, true);
  assert.equal(audio.error.code, 2);
  context.__waveNA.select();
  assert.equal(posts.at(-1).op, "select");
  console.log("iOS audio bridge: start, active deck, pause, stale event, wait and error passed");
})().catch(error => { console.error(error); process.exitCode = 1; });

