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
