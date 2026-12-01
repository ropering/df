const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");

test("settings have named native controls for keyboard and screen readers", () => {
  const inputs = [...html.matchAll(/<label>\s*<input type="checkbox" name="([^"]+)"[^>]*>\s*([^<]+)<\/label>/g)];
  assert.equal(new Set(inputs.map(input => input[1])).size, 14);
  for (const input of inputs) assert.ok(input[2].trim());
  assert.match(html, /<button[^>]*id="active"/);
  assert.match(html, /<summary\b[^>]*>Options<\/summary>/);
  assert.match(html, /role="status"/);
});
