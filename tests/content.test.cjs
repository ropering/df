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
