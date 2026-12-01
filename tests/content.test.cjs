const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const source = fs.readFileSync(path.join(root, "scripts/content.js"), "utf8");
const styles = fs.readFileSync(path.join(root, "css/content.css"), "utf8");

test("manifest injects the readable content entry points directly", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json")));
  assert.equal(manifest.background.service_worker, "scripts/background.js");
  const [entry] = manifest.content_scripts;
  assert.deepEqual(entry.js, ["scripts/content.js"]);
  assert.deepEqual(entry.css, ["css/content.css"]);
  assert.doesNotMatch(source, /\b(?:import|export)\b/);
  for (const [, flag] of source.matchAll(/setFilter\("([a-z-]+)"/g)) {
    assert.ok(styles.includes("data-dftube-" + flag), flag);
  }
  for (const selector of ["#player-ads", "ytd-ad-slot-renderer", "#comments", ".ytp-endscreen-content"]) {
    assert.ok(styles.includes(selector), selector);
  }
});

const { fixture } = require("./helpers/content-fixture.cjs");

test("tabs subscribe before reading and reload after restoring a cached page", () => {
  const page = fixture(source);
  assert.deepEqual(page.requests, [{ query: "get options", subscribed: true }]);
  page.start();
  page.storageChanged({ unrelated: {} }, "sync");
  page.storageChanged({ dfYoutubeOptions: {} }, "local");
  assert.equal(page.requests.length, 1);
  page.storageChanged({ "dfTube.option.active": {} }, "sync");
  assert.equal(page.requests.length, 2);
  page.window.emit("pagehide", { persisted: true });
  page.window.emit("pageshow", { persisted: true });
  assert.equal(page.requests.length, 3);
  page.respond({ options: { active: false, visibility: {} } });
  assert.equal(page.attributes.has("data-dftube-active"), false);
});

test("SPA updates and DOM changes share one observer and one cancellable task", () => {
  const page = fixture(source);
  page.start();
  for (let index = 0; index < 15; index++) {
    page.document.emit("yt-navigate-finish");
    page.window.emit("popstate");
    page.mutate({ type: "childList", addedNodes: [{ nodeType: 1 }] });
  }
  assert.equal(page.tasks.size, 1);
  assert.equal(page.observers.size, 1);
  assert.equal(page.document.listenerCount("yt-navigate-finish"), 1);
  page.update({ active: false });
  assert.equal(page.tasks.size, 0);
  assert.equal(page.observers.size, 0);
  page.update({ active: true });
  page.window.emit("pagehide");
  assert.equal(page.tasks.size + page.observers.size, 0);
  page.window.emit("pageshow");
  page.flush();
  assert.equal(page.tasks.size, 0);
  assert.equal(page.observers.size, 1);
});

test("a late initial response cannot override newer options", () => {
  const page = fixture(source, { active: false });
  page.update({ active: true });
  page.start();
  assert.equal(page.attributes.has("data-dftube-active"), true);
});

function anchor(initial) {
  let href = initial;
  return {
    nodeType: 1, isConnected: true,
    matches: selector => selector === "a" || selector === "a[href]",
    getAttribute: name => name === "href" ? href : null,
    setAttribute(name, value) { if (name === "href") href = value; },
    querySelectorAll: () => [],
  };
}

test("playlist rewrites only local watch URLs and restores exact relative attributes", () => {
  const page = fixture(source, { disablePlaylists: true });
  const originals = [
    "/watch?index=2&list=PL&v=abc&t=50&start_radio=1&si=q#time",
    "/playlist?list=PL", "/watch?list=PL", "https://example.com/watch?v=abc&list=q", "/watch?v=plain",
  ];
  const links = originals.map(anchor);
  page.document.querySelectorAll = selector => selector === "a[href]" ? links : [];
  page.start();
  page.flush();
  assert.equal(links[0].getAttribute("href"), "https://www.youtube.com/watch?v=abc&t=50&si=q#time");
  assert.deepEqual(links.slice(1).map(link => link.getAttribute("href")), originals.slice(1));
  page.update({ active: false });
  assert.deepEqual(links.map(link => link.getAttribute("href")), originals);
});

test("playlist processing follows recycled and dynamically added links without restoring stale URLs", () => {
  const page = fixture(source, { disablePlaylists: true });
  page.start();
  page.flush();
  const link = anchor("/watch?v=old&list=p");
  page.mutate({ type: "childList", addedNodes: [link] });
  page.flush();
  link.setAttribute("href", "/watch?v=new&list=q&t=14");
  page.mutate({ type: "attributes", target: link });
  page.flush();
  assert.equal(link.getAttribute("href"), "https://www.youtube.com/watch?v=new&t=14");
  link.setAttribute("href", "/watch?v=newest");
  page.update({ disablePlaylists: false });
  assert.equal(link.getAttribute("href"), "/watch?v=newest");
});

test("corrected links bypass the cached SPA command without cancelling browser navigation", () => {
  const page = fixture(source, { disablePlaylists: true });
  page.start();
  const link = anchor("/watch?v=1&list=x");
  for (const [type, extra] of [["click", {button: 0}], ["click", {button: 0, ctrlKey: true}],
    ["auxclick", {button: 1}], ["keydown", {key: "Enter"}], ["keyup", {key: "Enter"}]]) {
    let stopped = false;
    page.window.emit(type, { type, ...extra, composedPath: () => [link], stopImmediatePropagation() { stopped = true; },
      preventDefault() { assert.fail("the native link action must be preserved"); } });
    assert.ok(stopped, type);
  }
  assert.equal(link.getAttribute("href"), "https://www.youtube.com/watch?v=1");
  const plain = anchor("/watch?v=2");
  page.window.emit("click", { type: "click", button: 0, composedPath: () => [plain],
    stopImmediatePropagation() { assert.fail("normal links must remain native YouTube links"); } });
});


test("Shorts and subscriptions independently enable reversible path-based styles", () => {
  const page = fixture(source, { visibility: { hideShortVideos: true } });
  page.start();
  page.flush();
  assert.ok(page.attributes.has("data-dftube-hide-short-videos"));
  assert.ok(!page.attributes.has("data-dftube-hide-shorts-tab"));
  page.update({ visibility: { hideShorts: true, hideSubBar: true } });
  assert.ok(!page.attributes.has("data-dftube-hide-short-videos"));
  assert.ok(page.attributes.has("data-dftube-hide-shorts-tab"));
  assert.ok(page.attributes.has("data-dftube-hide-subbar"));
  page.update({ active: false });
  assert.ok(!page.attributes.has("data-dftube-hide-shorts-tab"));
  assert.ok(!page.attributes.has("data-dftube-hide-subbar"));
  assert.ok(styles.includes('[href^="/shorts/"]'));
  assert.ok(styles.includes('[href="/feed/subscriptions"]'));
  assert.doesNotMatch(styles, /\[href\*="shorts"\]|data-dftube-hide-(shorts-tab|subbar)[^{}]*:nth-child/);
  assert.doesNotMatch(source, /\.remove\(\)/);
});

function addPlayer(page, initial) {
  let value = initial, clicks = 0;
  const button = {
    isConnected: true,
    hasAttribute: name => name === "aria-checked",
    getAttribute: () => value,
    click() { clicks++; value = value === "true" ? "false" : "true"; },
  };
  const player = { nodeType: 1, closest: () => player, querySelector: () => button };
  page.document.querySelector = selector => selector === "#movie_player" ? player : null;
  return { button, player, clicks: () => clicks, value: () => value };
}

test("autoplay leaves personal off and unknown states untouched, restores only an owned change", () => {
  for (const value of ["false", "mixed", null]) {
    const page = fixture(source);
    const control = addPlayer(page, value);
    page.start(); page.flush(); page.update({ active: false });
    assert.equal(control.clicks(), 0);
  }
  const page = fixture(source, { disableAutoplay: false });
  const control = addPlayer(page, "true");
  page.start(); page.flush();
  assert.equal(control.clicks(), 0);
  page.update({ disableAutoplay: true }); page.flush();
  assert.equal(control.value(), "false");
  page.update({ disableAutoplay: false }); page.flush();
  assert.equal(control.value(), "true");
});

test("late autoplay control is handled once and a trusted manual choice wins", () => {
  const page = fixture(source);
  page.start(); page.flush();
  const control = addPlayer(page, "true");
  page.mutate({ type: "childList", addedNodes: [control.player] }); page.flush();
  assert.equal(control.clicks(), 1);
  page.window.emit("click", {type: "click", isTrusted: true, composedPath: () => [control.button]});
  control.button.click();
  page.document.emit("yt-navigate-finish"); page.flush();
  page.update({ active: false }); page.flush();
  assert.equal(control.clicks(), 2);
  assert.equal(control.value(), "true");
});

test("notification prefix follows YouTube title mutations and restores only the owned title", () => {
  const page = fixture(source, { visibility: { hideNotificationBell: true } });
  page.document.title = "(4) Music (2025) - YouTube";
  page.start();
  assert.equal(page.document.title, "Music (2025) - YouTube");
  page.document.title = "(9+) 새 영상 (2026)";
  page.mutate({ type: "characterData", target: { parentNode: { nodeName: "TITLE" } } });
  assert.equal(page.document.title, "새 영상 (2026)");
  page.update({ active: false });
  assert.equal(page.document.title, "(9+) 새 영상 (2026)");
  page.update({ active: true });
  page.document.title = "YouTube has renamed this tab (2026)";
  page.update({ active: false });
  assert.equal(page.document.title, "YouTube has renamed this tab (2026)");
});

test("notification title restoration does not cross a navigation", () => {
  const page = fixture(source, { visibility: { hideNotificationBell: true } });
  page.document.title = "(3) Original";
  page.start();
  page.location.pathname = "/watch";
  page.update({ active: false });
  assert.equal(page.document.title, "Original");
  assert.doesNotMatch(styles, /ytd-notification-topbar-button-renderer:nth-child/);
});

test("home hiding fails open on missing, invalid and failed settings responses", () => {
  for (const response of [undefined, {error: "storage failed"}, {options: {active: true, visibility: null}}]) {
    const page = fixture(source);
    assert.ok(!page.attributes.has("data-dftube-hide-feed"));
    page.respond(response);
    assert.ok(!page.attributes.has("data-dftube-hide-feed"));
    assert.equal(page.observers.size + page.tasks.size, 0);
  }
  assert.doesNotMatch(styles, /data-dftube-show-feed|html:not\(/);
});

test("home with query parameters hides on request, and navigation and inactive state restore native display", () => {
  const page = fixture(source, { visibility: { hideFeed: true, hideRecommended: true } });
  page.location.search = "?hl=ko";
  page.document.querySelectorAll = selector => {
    assert.ok(!selector.includes("#title"), "retired recommendation title logic should never run");
    return [];
  };
  page.start();
  assert.ok(page.attributes.has("data-dftube-hide-feed"));
  page.location.pathname = "/feed/subscriptions";
  page.document.emit("yt-navigate-finish");
  assert.ok(!page.attributes.has("data-dftube-hide-feed"));
  page.location.pathname = "/";
  page.window.emit("popstate");
  assert.ok(page.attributes.has("data-dftube-hide-feed"));
  page.update({ active: false });
  assert.equal(page.attributes.size, 0);
});

test("fragment-only and blank links keep native behavior on a base URL containing a playlist", () => {
  const page = fixture(source, { disablePlaylists: true });
  page.document.baseURI = "https://www.youtube.com/watch?v=abc&list=PL";
  const originals = ["#chapter", "  #chapter ", "#", "", "   "];
  const links = originals.map(anchor);
  page.document.querySelectorAll = selector => selector === "a[href]" ? links : [];
  page.start(); page.flush();
  for (const link of links) {
    page.window.emit("click", { type: "click", button: 0, composedPath: () => [link],
      stopImmediatePropagation() { assert.fail("fragment/blank link was intercepted"); } });
  }
  assert.deepEqual(links.map(link => link.getAttribute("href")), originals);
});

test("only owned anchors in a removed subtree are restored, and detached work is discarded", () => {
  const page = fixture(source, { disablePlaylists: true });
  const retained = anchor("/watch?v=r&list=p");
  const detached = anchor("/watch?v=d&list=p");
  page.document.querySelectorAll = selector => selector === "a[href]" ? [retained, detached] : [];
  page.start(); page.flush();
  Object.defineProperty(retained, "isConnected", { get() { assert.fail("scanned unrelated saved anchor"); } });
  page.mutate({ type: "attributes", target: detached });
  detached.isConnected = false;
  const subtree = { nodeType: 1, isConnected: false, matches: () => false,
    querySelectorAll: selector => selector === "a" ? [detached] : [] };
  page.mutate({ type: "childList", removedNodes: [subtree], addedNodes: [] });
  page.flush();
  assert.equal(detached.getAttribute("href"), "/watch?v=d&list=p");
  assert.equal(retained.getAttribute("href"), "https://www.youtube.com/watch?v=r");
});

test("CSS-only settings have no observer or timer, while title-only work is limited to the head", () => {
  const page = fixture(source, { disableAutoplay: false, visibility: { hideComments: true } });
  page.document.head = { nodeName: "HEAD" };
  page.start(); page.document.emit("yt-navigate-finish");
  assert.equal(page.observers.size + page.tasks.size, 0);
  assert.ok(page.attributes.has("data-dftube-hide-comments"));
  page.update({ visibility: { hideNotificationBell: true } });
  const [observer] = page.observers;
  assert.equal(observer.targets.get(page.document.head).characterData, true);
  assert.equal(observer.targets.get(page.document.documentElement).subtree, undefined);
  page.document.head = { nodeName: "HEAD" };
  page.document.title = "(4) Replacement";
  page.mutate({ type: "childList", target: page.document.documentElement, addedNodes: [page.document.head] });
  assert.equal(observer.targets.size, 2);
  assert.equal(observer.targets.get(page.document.head).characterData, true);
  assert.equal(page.document.title, "Replacement");
  assert.equal(page.tasks.size, 0);
  page.update({ visibility: { hideShorts: true } });
  assert.equal(page.observers.size + page.tasks.size, 0);
});

test("a hidden-tab burst merges into one document scan, without waiting for an animation frame", () => {
  const page = fixture(source, { disablePlaylists: true, disableAutoplay: false });
  let documentScans = 0, subtreeScans = 0;
  const link = anchor("/watch?v=n&list=p");
  page.document.querySelectorAll = selector => {
    if (selector !== "a[href]") return [];
    documentScans++;
    return [link];
  };
  page.start(); page.flush();
  documentScans = 0;
  link.setAttribute("href", "/watch?v=changed&list=p");
  for (let index = 0; index < 200; index++) {
    const node = { nodeType: 1, querySelectorAll() { subtreeScans++; return []; } };
    page.mutate({ type: "childList", addedNodes: [node] });
    if (index === 1) page.document.hidden = true;
  }
  assert.equal(page.tasks.size, 1);
  page.flush();
  assert.equal(subtreeScans, 0);
  assert.equal(documentScans, 1);
  assert.equal(link.getAttribute("href"), "https://www.youtube.com/watch?v=changed");
});
