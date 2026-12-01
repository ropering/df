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

test("SPA updates and DOM changes share one observer and one cancellable frame", () => {
  const page = fixture(source);
  page.start();
  for (let index = 0; index < 15; index++) {
    page.document.emit("yt-navigate-finish");
    page.window.emit("popstate");
    page.mutate({ type: "childList", addedNodes: [{ nodeType: 1 }] });
  }
  assert.equal(page.frames.size, 1);
  assert.equal(page.observers.size, 1);
  assert.equal(page.document.listenerCount("yt-navigate-finish"), 1);
  page.update({ active: false });
  assert.equal(page.frames.size, 0);
  assert.equal(page.observers.size, 0);
  page.update({ active: true });
  page.window.emit("pagehide");
  assert.equal(page.frames.size + page.observers.size, 0);
  page.window.emit("pageshow");
  page.flush();
  assert.equal(page.frames.size, 0);
  assert.equal(page.observers.size, 1);
});

test("a late initial response cannot override newer options", () => {
  const page = fixture(source, { active: false });
  page.update({ active: true });
  page.start();
  assert.equal(page.attributes.has("data-dftube-active"), true);
});
