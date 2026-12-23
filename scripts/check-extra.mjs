// Local Worker only. Invoke separately with node check-extra.mjs.
import assert from "node:assert/strict";

const endpoint = "http://127.0.0.1:8795/mcp";
const owner =
  "extra-" +
  Date.now().toString(36) +
  "-" +
  Math.random().toString(36).slice(2, 8);
const edited = "changed";
const cancelled = "stopped";
let nextId = 0;

async function call(name, args, denied = false) {
  const id = ++nextId;
  const label = [name, args.run, args.key].filter(Boolean).join(" ");
  const response = await fetch(endpoint, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "oai-authenticated-user-id": owner,
      "oai-authenticated-user-email": owner + "@example.test",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id,
      method: "tools/call",
      params: { name, arguments: args },
    }),
  });
  const body = await response.text();
  assert.ok(
    response.ok,
    label + " HTTP " + response.status + " " + body.slice(0, 400),
  );
  const packet = JSON.parse(body);
  assert.equal(packet.id, id, label);
  assert.ok(!packet.error && packet.result, label + " " + body.slice(0, 400));
  const { isError, content, structuredContent } = packet.result;
  assert.equal(
    isError === true,
    denied,
    label + " " + JSON.stringify(content ?? []).slice(0, 500),
  );
  if (!denied)
    assert.ok(structuredContent, label + " missing structuredContent");
  return structuredContent;
}

const start = (run) =>
  call("swarm_start", {
    run,
    title: "用户调整验收范围 " + run,
    goal: "独立验收日期格式修改。",
    members: [
      { name: "dates", role: "worker", brief: "只检查日期格式。" },
      { name: "verifier", role: "verifier", brief: "独立复核日期用例。" },
    ],
  });
const read = (run = edited, options = {}) =>
  call("swarm_read", { run, ...options });
const actor = (board, name) =>
  board.members.find((member) => member.name === name);
const event = (
  key,
  from,
  to,
  kind,
  text,
  { run = edited, denied = false, ack } = {},
) => call("swarm_post", { run, key, from, to: [to], kind, text, ack }, denied);
const finish = (key, denied) =>
  event(key, "coordinator", "all", "done", "提交最终结果。", { denied });

console.log("Local Swarm steering and lifecycle", owner);
await start(edited);
await event("begin", "dates", "coordinator", "working", "开始检查日期。");
await event("report", "dates", "verifier", "report", "常规日期用例通过。");
await event(
  "verify",
  "verifier",
  "coordinator",
  "working",
  "独立复核常规日期。",
);
await event(
  "pass",
  "verifier",
  "dates",
  "pass",
  "完整运行常规日期测试，全部通过。",
);
assert.equal(actor(await read(), "dates").state, "passed");

const note = {
  run: edited,
  key: "new-scope",
  to: ["dates"],
  text: "请增加闰年和跨月检查。",
};
const { post: steer } = await call("swarm_steer", note);
assert.equal(steer.kind, "steer");
assert.equal(steer.from, "user");
assert.equal((await call("swarm_steer", note)).post.seq, steer.seq);
assert.deepEqual((await read()).pending, [steer.seq]);
await finish("pending-user", true);
await event("wrong-ack", "dates", "user", "ack", "执行者不得确认。", {
  ack: steer.seq,
  denied: true,
});
await event("missing-ack", "coordinator", "user", "ack", "不能响应无关消息。", {
  ack: 1,
  denied: true,
});
assert.deepEqual((await read()).pending, [steer.seq]);
await event("relay", "coordinator", "dates", "ack", "已转达新增范围。", {
  ack: steer.seq,
});
await event("duplicate-ack", "coordinator", "user", "ack", "不能重复确认。", {
  ack: steer.seq,
  denied: true,
});
assert.deepEqual((await read()).pending, []);
console.log(
  "PASS user steer, deduplication, completion guard and coordinator-only acknowledgement",
);

await event("revise", "dates", "coordinator", "working", "开始新增范围。");
const changed = actor(await read(), "dates");
assert.equal(changed.state, "working");
assert.equal(changed.checkedBy, undefined);
await finish("expired-pass", true);
await event("premature", "verifier", "dates", "pass", "尚未重新提交。", {
  denied: true,
});
await event("revised", "dates", "verifier", "report", "闰年和跨月用例已补充。");
await finish("awaiting-review", true);
await event("recheck", "verifier", "coordinator", "working", "复测新增范围。");
await event(
  "new-pass",
  "verifier",
  "dates",
  "pass",
  "新增范围与常规用例复测通过。",
);
assert.equal(actor(await read(), "dates").checkedBy, "verifier");
console.log(
  "PASS prior approval invalidated, resubmission required and independently rechecked",
);

const helper = { name: "backup", role: "worker", brief: "复核补充说明。" };
await call("swarm_add", { run: edited, key: "assign", member: helper });
assert.equal(actor(await read(), "backup").state, "assigned");
await finish("added-pending", true);
await event("handoff", "backup", "coordinator", "info", "补充说明已移交。");
await event("retire", "coordinator", "backup", "retire", "确认移交后移除。");
const retired = await read();
assert.equal(actor(retired, "backup").state, "retired");
assert.ok(retired.posts.some((post) => post.from === "backup"));
await event("retired-post", "backup", "coordinator", "working", "已退出。", {
  denied: true,
});
await event("retired-target", "coordinator", "backup", "info", "无效收件人。", {
  denied: true,
});
await call("swarm_add", { run: edited, key: "revive", member: helper }, true);
assert.equal((await read()).seq, retired.seq);
await finish("done", false);
const done = await read();
assert.equal(done.status, "done");
assert.equal(actor(done, "backup").state, "retired");
await call("swarm_steer", { ...note, key: "too-late" }, true);
console.log(
  "PASS add, retire, historical messages, rejected reuse and completed run",
);

await start(cancelled);
await event("blocked", "dates", "coordinator", "blocked", "输入缺失。", {
  run: cancelled,
});
await event("not-leader", "dates", "all", "cancel", "执行者无权取消。", {
  run: cancelled,
  denied: true,
});
await event("cancel", "coordinator", "all", "cancel", "取消第二项任务。", {
  run: cancelled,
});
await event("restart", "dates", "all", "working", "不可继续。", {
  run: cancelled,
  denied: true,
});
assert.equal((await read(cancelled)).status, "cancelled");
const list = await call("swarm_list", {});
assert.deepEqual(
  list.runs.map((item) => [item.run, item.status]),
  [
    [cancelled, "cancelled"],
    [edited, "done"],
  ],
);
assert.equal(list.more, false);
assert.deepEqual(
  (await call("swarm_list", { offset: 1 })).runs,
  list.runs.slice(1),
);
assert.equal((await call("swarm_show", {})).board.run, cancelled);
assert.deepEqual(
  (await call("swarm_show", { run: edited })).board.posts,
  done.posts,
);
const history = [];
for (;;) {
  const page = await read(edited, {
    after: history.at(-1)?.seq ?? 0,
    limit: 3,
  });
  assert.ok(page.posts.length > 0 && page.posts.length <= 3);
  history.push(...page.posts);
  assert.ok(history.length <= done.posts.length);
  if (!page.more) break;
}
assert.deepEqual(history, done.posts);
console.log(
  "PASS cancellation, isolation between runs, recent list, board selection and pagination",
);
