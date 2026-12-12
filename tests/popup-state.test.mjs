import test from "node:test";
import assert from "node:assert/strict";
import {createPopupState} from "../scripts/popup-state.js";
import {createSettings, optionPrefix} from "../scripts/settings.js";

const initial = {active:true, visibility:{hideFeed:false}};
const changed = {active:true, visibility:{hideFeed:true}};
const change = {query:"set visibility",component:"hideFeed",value:true};

function popup(send) {
  const rendered=[], errors=[], busy=[];
  const state = createPopupState({send,render:o=>rendered.push(o),showError:e=>errors.push(e),setBusy:b=>busy.push(b)});
  return {state, rendered, errors, busy};
}

test("failed initial load and write can each be retried with confirmed state preserved", async () => {
  const replies = [new Error("worker asleep"), {options:initial}, {error:"quota"}, {options:changed}];
  const requests=[];
  const {state,rendered,errors,busy}=popup(async req=>{
    requests.push(req);
    const result=replies.shift();
    if (result instanceof Error) throw result;
    return result;
  });
  await state.refresh();
  assert.equal(errors.at(-1),"worker asleep");
  assert.deepEqual(rendered,[]);
  await state.retry();
  await state.set(change);
  assert.equal(errors.at(-1),"quota");
  assert.deepEqual(rendered.at(-1),initial);
  await state.retry();
  assert.deepEqual(rendered.at(-1),changed);
  assert.deepEqual(requests.map(r=>r.query),["get options","get options","set visibility","set visibility"]);
  assert.equal(busy.at(-1),false);
});

test("worker storage read and write rejections do not poison future requests", async () => {
  let brokenRead=true, brokenWrite=true;
  const rows={};
  const service=createSettings({
    async get() {
      if (brokenRead) { brokenRead=false; throw Error("read unavailable"); }
      return {...rows};
    },
    async set(update) {
      if (brokenWrite) { brokenWrite=false; throw Error("write unavailable"); }
      Object.assign(rows,update);
    },
  });
  await assert.rejects(service.request({query:"get options"}),/read unavailable/);
  assert.equal((await service.request({query:"get options"})).visibility.hideFeed,false);
  await assert.rejects(service.request(change),/write unavailable/);
  assert.equal(rows[optionPrefix+"visibility.hideFeed"],undefined);
  assert.equal((await service.request(change)).visibility.hideFeed,true);
  assert.deepEqual(rows,{[optionPrefix+"visibility.hideFeed"]:true});
});

test("multiple open windows refresh from sync and suppress out-of-date snapshots", async () => {
  const pending=[];
  const send=()=>new Promise(resolve=>pending.push(resolve));
  const first=popup(send), second=popup(send);
  const firstRefresh=first.state.refresh();
  const external = {[optionPrefix+"visibility.hideFeed"]:{newValue:true}};
  await first.state.storageChanged(external, "local");
  await first.state.storageChanged({other:{}}, "sync");
  await first.state.storageChanged(external, "sync");
  await first.state.storageChanged(external, "sync");
  const secondRefresh=second.state.storageChanged(external, "sync");
  assert.equal(pending.length,2);
  pending[0]({options:initial}); pending[1]({options:changed});
  await secondRefresh;
  assert.deepEqual(first.rendered,[]);
  assert.equal(pending.length,3);
  pending[2]({options:changed});
  await firstRefresh;
  assert.deepEqual(first.rendered,[changed]); assert.deepEqual(second.rendered,[changed]);
});

test("sync received during a write triggers one read and never replays the write", async () => {
  const requests=[], pending=[];
  const {state,rendered}=popup(q=>{requests.push(q.query);return new Promise(r=>pending.push(r));});
  const writing=state.set(change);
  await state.storageChanged({[optionPrefix+"active"]:{}}, "sync");
  pending[0]({options:changed});await Promise.resolve();
  assert.deepEqual(rendered,[]);
  assert.deepEqual(requests,["set visibility","get options"]);
  const latest={...changed,active:false};
  pending[1]({options:latest});await writing;
  assert.deepEqual(rendered,[latest]);
});

test("external refresh preserves failed write for explicit retry and disposal ignores late results", async () => {
  let next={error:"write unavailable"},last;
  const {state,rendered,errors}=popup(async req=>{last=req;return next;});
  await state.set(change);
  next={options:initial};
  await state.storageChanged({dfYoutubeOptions:{}}, "sync");
  assert.equal(errors.at(-1),"write unavailable");
  next={options:changed};await state.retry();assert.equal(last.query,"set visibility");
  assert.deepEqual(rendered.at(-1),changed);
  let release;
  const closing=popup(()=>new Promise(r=>release=r));
  const pending=closing.state.refresh();
  closing.state.dispose();release({options:initial});await pending;
  assert.deepEqual(closing.rendered,[]);
});

test("rapid optimistic writes queue sequentially and clear pending writes on failure", async () => {
  const requests = [], pending = [];
  const {state, rendered, errors, busy} = popup(req => {
    requests.push(req);
    return new Promise((resolve, reject) => pending.push({resolve, reject}));
  });
  const init = state.refresh();
  pending.shift().resolve({options: initial});
  await init;
  const first = state.set(change);
  const second = state.set({query: "set active", active: false});
  await second;
  assert.equal(requests.length, 2);
  pending.shift().resolve({options: changed});
  await Promise.resolve();
  assert.equal(requests.length, 3);
  assert.deepEqual(rendered.at(-1), initial);
  const final = {...changed, active: false};
  pending.shift().resolve({options: final});
  await first;
  assert.deepEqual(rendered.at(-1), final);
  assert.equal(busy.at(-1), false);

  const third = state.set({query: "set active", active: true});
  const fourth = state.set({query: "set visibility", component: "hideFeed", value: false});
  await fourth;
  pending.shift().reject(new Error("write failed"));
  await third;
  assert.equal(errors.at(-1), "write failed");
  assert.deepEqual(rendered.at(-1), final);
  assert.equal(requests.length, 4);
});
