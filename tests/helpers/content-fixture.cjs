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
  const tasks = new Map();
  const observers = new Set();
  const attributes = new Set();
  let sequence = 0;
  let receiver;
  let respond, initialReply;
  const requests = [];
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
    sendMessage(message, callback) {
      requests.push({ query: message.query, subscribed: Boolean(receiver) });
      respond = callback;
      initialReply ??= callback;
    },
  };
  const storage = { onChanged: { addListener(listener) { receiver = listener; } } };
  function commitOptions(overrides) {
    receiver({ dfYoutubeOptions: {} }, "sync");
    respond({ options: { ...defaults, ...overrides } });
  }
  const location = new URL("https://www.youtube.com/");
  class Observer {
    constructor(callback) { this.callback = callback; this.targets = new Map(); }
    observe(target, config) { observers.add(this); this.targets.set(target, config); }
    takeRecords() { return []; }
    disconnect() { observers.delete(this); this.targets.clear(); }
  }
  vm.runInNewContext(source, {
    chrome: { runtime, storage }, document, window, location, URL, MutationObserver: Observer,
    setTimeout(fn) { tasks.set(++sequence, fn); return sequence; },
    clearTimeout(id) { tasks.delete(id); },
  });
  return {
    document, window, attributes, tasks, observers, runtime, location, requests,
    storageChanged(changes, area) { receiver(changes, area); },
    start() { initialReply({ options: defaults }); },
    respond(value) { respond(value); },
    update: commitOptions,
    flush() {
      const callbacks = [...tasks.values()];
      tasks.clear();
      callbacks.forEach(fn => fn());
    },
    mutate(record) {
      for (const observer of observers) observer.callback([record]);
    },
  };
}

module.exports = { fixture };
