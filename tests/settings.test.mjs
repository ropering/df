import test from "node:test";
import assert from "node:assert/strict";
import { createSettings, optionPrefix, legacyKey, settingsChanged } from "../scripts/settings.js";

function memory(initial = {}) {
  const rows = structuredClone(initial);
  const writes = [];
  const storage = {
    async get(keys) { return Object.fromEntries(keys.filter(k => k in rows).map(k => [k, structuredClone(rows[k])])); },
    async set(change) { writes.push(structuredClone(change)); Object.assign(rows, change); },
  };
  return {storage, rows, writes};
}
const get = {query: "get options"};
const visibility = (component, value) => ({query: "set visibility", component, value});

test("defaults, partial legacy profiles and modern overrides load without writing", async () => {
  const {storage, writes, rows} = memory();
  const service = createSettings(storage);
  assert.equal((await service.request(get)).visibility.hideSidebar, true);
  rows[legacyKey] = {active: false, visibility: {hideRecommended: true, hideFeed: true}, dfTubeViewTime: {}};
  rows[optionPrefix + "visibility.hideFeed"] = false;
  const options = await service.request(get);
  assert.equal(options.active, false);
  assert.equal(options.visibility.hideRecommended, true);
  assert.equal(options.visibility.hideFeed, false);
  assert.equal("dfTubeViewTime" in options, false);
  await service.request(visibility("hideFeed", false));
  await service.request({query: "set alert", alert: false});
  assert.deepEqual(writes, []);
});

test("changes from two devices persist in independent keys without rewriting legacy data", async () => {
  const {storage, writes, rows} = memory({[legacyKey]: {visibility: {hideRecommended: true}}});
  const first = createSettings(storage), second = createSettings(storage);
  await Promise.all([first.request(visibility("hideFeed", true)), second.request(visibility("hideComments", true))]);
  assert.deepEqual(writes.map(w => Object.keys(w)[0]).sort(), [optionPrefix+"visibility.hideComments",optionPrefix+"visibility.hideFeed"]);
  const prefs = await first.request(get);
  assert.ok(prefs.visibility.hideFeed && prefs.visibility.hideComments && prefs.visibility.hideRecommended);
  delete rows[optionPrefix+"visibility.hideFeed"];
  assert.equal((await first.request(get)).visibility.hideFeed, false);
  assert.ok(settingsChanged({[legacyKey]: {}}, "sync"));
  assert.equal(settingsChanged({other: {}}, "sync"), false);
  assert.equal(settingsChanged({[legacyKey]: {}}, "local"), false);
});

test("a sync event received during a pending read discards its stale snapshot", async () => {
  const {storage,rows} = memory();
  let release, started;
  const reading = new Promise(resolve => { started = resolve; });
  const original = storage.get;
  storage.get = async keys => {
    const snapshot = await original(keys);
    storage.get = original;
    started();
    await new Promise(resolve => { release = resolve; });
    return snapshot;
  };
  const service = createSettings(storage);
  const pending = service.request(get);
  await reading;
  rows[optionPrefix + "active"] = false;
  service.invalidate(); release();
  assert.equal((await pending).active, false);
});

test("successful writes remain confirmed when the follow-up refresh fails", async () => {
  const {storage, rows, writes} = memory({[legacyKey]: {visibility: {hideRecommended: true}}});
  const originalGet = storage.get;
  let reads = 0;
  storage.get = async keys => {
    if (++reads === 2) throw new Error("refresh unavailable");
    return originalGet(keys);
  };
  const service = createSettings(storage);
  const confirmed = await service.request(visibility("hideFeed", true));
  assert.equal(reads, 2);
  assert.equal(confirmed.visibility.hideFeed, true);
  assert.equal(confirmed.visibility.hideRecommended, true);
  assert.equal(rows[optionPrefix + "visibility.hideFeed"], true);
  assert.equal(writes.length, 1);
  assert.deepEqual(await service.request(get), confirmed);
});

test("batch set options writes only changed valid keys in one storage call", async () => {
  const {storage, rows, writes} = memory();
  const service = createSettings(storage);
  const updated = await service.request({
    query: "set options",
    values: { active: true, disableAutoplay: false, "visibility.hideFeed": true, "visibility.hideSidebar": true },
  });
  assert.equal(updated.disableAutoplay, false);
  assert.equal(updated.visibility.hideFeed, true);
  assert.equal(writes.length, 1);
  assert.deepEqual(rows, {
    [optionPrefix + "disableAutoplay"]: false,
    [optionPrefix + "visibility.hideFeed"]: true,
  });
  await assert.rejects(
    service.request({ query: "set options", values: { "visibility.unknown": true } }),
    /Invalid setting/,
  );
});
