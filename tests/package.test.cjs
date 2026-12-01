const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));

test("a fresh unpacked checkout has all manifest and settings-page resources", () => {
  const entries = [
    manifest.background.service_worker, manifest.options_page, manifest.action.default_popup,
    manifest.action.default_icon, ...Object.values(manifest.icons),
    ...manifest.content_scripts.flatMap(group => [...group.js, ...group.css]),
  ];
  for (const page of new Set([manifest.options_page, manifest.action.default_popup])) {
    const html = fs.readFileSync(path.join(root, page), "utf8");
    for (const match of html.matchAll(/<(?:link|script)\b[^>]*\b(?:href|src)="([^"]+)"/g)) {
      entries.push(path.join(path.dirname(page), match[1]));
    }
  }
  for (const file of new Set(entries)) {
    assert.ok(fs.statSync(path.join(root, file)).isFile(), file);
  }
});

test("all three toolbar icon variants exist", () => {
  for (const state of ["active", "inactive", "alert"]) {
    const icon = fs.readFileSync(path.join(root, "images", `df_youtube_icon_${state}_32.png`));
    assert.equal(icon.toString("ascii", 1, 4), "PNG");
    assert.equal(icon.readUInt32BE(16), 32);
    assert.equal(icon.readUInt32BE(20), 32);
  }
});
