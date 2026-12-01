const vm = require("node:vm");

function eventTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    emit(type, event = {}) {
      for (const fn of listeners.get(type) || []) fn(event);
    },
    listenerCount(type) { return listeners.get(type)?.size || 0; },
  };
}

function fixture(source, initial = {}) {
  const frames = new Map();
  const observers = new Set();
  const attributes = new Set();
  let sequence = 0;
  let receiver;
  let respond;
  const window = eventTarget();
  const root = {
    toggleAttribute(name, on) { if (on) attributes.add(name); else attributes.delete(name); },
  };
  const document = Object.assign(eventTarget(), {
    documentElement: root,
    title: "YouTube",
    baseURI: "https://www.youtube.com/",
    querySelector: () => null,
    querySelectorAll: () => [],
  });
  const defaults = { active: true, disableAutoplay: true, disablePlaylists: false, visibility: {}, ...initial };
  const runtime = {
    lastError: undefined,
    sendMessage(_message, callback) { respond = callback; },
    onMessage: { addListener(callback) { receiver = callback; } },
  };
  const commitOptions = overrides => receiver({ query: "update view", options: { ...defaults, ...overrides } });
  const location = new URL("https://www.youtube.com/");
  class Observer {
    constructor(callback) { this.callback = callback; }
    observe() { observers.add(this); }
    disconnect() { observers.delete(this); }
  }
  vm.runInNewContext(source, {
    chrome: { runtime }, document, window, location, URL, MutationObserver: Observer,
    requestAnimationFrame(fn) { frames.set(++sequence, fn); return sequence; },
    cancelAnimationFrame(id) { frames.delete(id); },
  });
  return {
    document, window, attributes, frames, observers, runtime, location,
    start() { respond({ options: defaults }); },
    respond(value) { respond(value); },
    update: commitOptions,
    flush() {
      const callbacks = [...frames.values()];
      frames.clear();
      callbacks.forEach(fn => fn());
    },
    mutate(record) {
      for (const observer of observers) observer.callback([record]);
    },
  };
}

module.exports = { fixture };
