import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";

test("the worker serves settings and updates its icon with only the storage permission", async t => {
  let receive, onChanged, failRead = true;
  t.mock.method(console, "error", () => {});
  const rows = {}, icons = [];
  globalThis.chrome = {
    runtime: {
      getURL: path => "chrome-extension://example/" + path,
      onMessage: { addListener(listener) { receive = listener; } },
    },
    storage: {
      sync: {
        async get() {
          if (failRead) { failRead = false; throw Error("storage unavailable"); }
          return { ...rows };
        },
        async set(values) { Object.assign(rows, values); },
      },
      onChanged: { addListener(listener) { onChanged = listener; } },
    },
    action: { async setIcon({ path }) { icons.push(path); } },
  };
  t.after(() => { delete globalThis.chrome; });
  await import("../scripts/background.js");
  await setImmediate();
  const request = message => new Promise(resolve => {
    assert.equal(receive(message, {}, resolve), true);
  });
  assert.deepEqual(icons, []);
  await request({ query: "get options" });
  assert.match(icons.at(-1), /icon_active_32\.png$/);
  const response = await request({ query: "set active", active: false });
  assert.equal(response.options.active, false);
  onChanged({ "dfTube.option.active": { newValue: false } }, "sync");
  await setImmediate();
  assert.match(icons.at(-1), /icon_inactive_32\.png$/);
  rows.dfYoutubeOptions = { alert: true };
  onChanged({ dfYoutubeOptions: { newValue: rows.dfYoutubeOptions } }, "sync");
  await setImmediate();
  assert.match(icons.at(-1), /icon_alert_32\.png$/);
  onChanged({ "dfTube.option.disableAutoplay": {} }, "sync");
  await setImmediate();
  assert.equal(icons.length, 3);
  assert.equal(receive({ query: "unknown" }, {}, () => assert.fail()), undefined);
  assert.equal(typeof (await request({ query: "set active", active: 4 })).error, "string");
});
