// Run with node scripts/check-upgrade.mjs against the local Worker and local D1 only.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";

const owner = "upgrade-" + randomUUID();
let id = 0;
const run = "pipeline";
const model = "qa-model";
const agents = { source: randomUUID(), build: randomUUID(), check: randomUUID() };

async function request(path, body, expected = 200) {
  const response = await fetch("http://127.0.0.1:8795" + path, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "oai-authenticated-user-id": owner,
      "oai-authenticated-user-email": owner + "@example.test",
    },
    body: JSON.stringify(body),
  });
  const raw = await response.text();
  assert.equal(response.status, expected, path + " " + raw.slice(0, 400));
  return JSON.parse(raw);
}

async function call(name, args = {}, denied = false) {
  const n = ++id;
  const label = [name, args.key, n].filter(Boolean).join(" ");
  const packet = await request("/mcp", {
    jsonrpc: "2.0",
    id: n,
    method: "tools/call",
    params: { name, arguments: { run, ...args } },
  });
  assert.equal(packet.id, n, label);
  assert.ok(!packet.error && packet.result, label + " " + JSON.stringify(packet.error));
  const { isError, content, structuredContent } = packet.result;
  assert.equal(isError === true, denied, label + " " + JSON.stringify(content ?? []).slice(0, 450));
  if (!denied) assert.ok(structuredContent, label + " missing result");
  return structuredContent;
}

const web = (name, args, expected) =>
  request("/api/board", { name, args: { run, ...args } }, expected);
const read = (args) => call("swarm_read", args);
const status = (args) => call("swarm_status", args);
const member = (board, name) => board.members.find((m) => m.name === name);
const post = (key, from, to, kind, extra = {}, denied = false) =>
  call("swarm_post", { key, from, to: [to], kind, text: key, ...extra }, denied);
const work = (key, from, denied = false, agent_id = agents[from]) =>
  post(key, from, "coordinator", "working", { agent_id, model }, denied);
const report = async (key, from) =>
  (await post(key, from, "check", "report")).post.seq;
const review = (key, worker, seq, kind = "pass", denied = false) =>
  post(key, "check", worker, kind, { reports: { [worker]: seq } }, denied);

const plan = {
  title: "本地依赖验收",
  goal: "先核对源数据，再构建产物。",
  model,
  available_models: [model],
  overview: "等待分工",
  threads: [
    { id: "data", title: "源数据", description: "核对输入" },
    { id: "release", title: "发布" },
  ],
  members: [
    { name: "source", role: "worker", task: "核对输入", thread: "data", brief: "核对源数据。", model },
    { name: "build", role: "worker", task: "构建产物", thread: "release", brief: "生成产物。", depends_on: ["source"] },
    { name: "check", role: "verifier", brief: "复核每项产物。" },
  ],
};
console.log("Local Swarm upgrade checks", owner);
const [source, build, check] = plan.members;
await call("swarm_start", {
  ...plan, members: [{ ...source, depends_on: ["build"] }, build, check],
}, true);
await call("swarm_start", plan);
const initial = await status();
assert.equal(initial.overview, plan.overview);
assert.equal(initial.progress.total, 2);
assert.equal(initial.progress.passed, 0);
assert.equal(initial.stalled, false);
assert.deepEqual(initial.waiting_on, [{ name: "build", needs: ["source"] }]);
assert.equal(member(initial, "source").task, source.task);
assert.equal(member(initial, "coordinator").model, model);
assert.deepEqual(initial.threads.map((t) => t.id), ["data", "release"]);
for (const [name, args] of [
  ["swarm_read", { channel: "missing" }],
  ["swarm_read", { member: "missing" }],
  ["swarm_read", { seq: 0 }],
  ["swarm_status", { stall_seconds: 0 }],
  ["swarm_wait", { after: 0, timeout_ms: 10001 }],
  ["swarm_add", {
    key: "invalid",
    member: { ...check, name: "extra" },
    members: [{ ...check, name: "spare" }],
  }],
]) await call(name, args, true);
await work("too-soon", "build", true);
await post("unbound", "source", "coordinator", "working", {}, true);
await post("unbound-check", "check", "coordinator", "working", {}, true);
await post("no-launch", "source", "check", "report", {}, true);
await post("drop-unfinished", "coordinator", "build", "retire", {}, true);
await post("blocked-report", "build", "check", "report", {}, true);
await post("invalid-overview", "source", "all", "overview", {}, true);
await post("invalid-stall", "source", "all", "stall", {}, true);
const unchanged = await read();
assert.equal(unchanged.seq, 1);
assert.deepEqual(unchanged.available_models, [model]);
console.log("PASS dependencies, invalid inputs and role restrictions");

await sleep(1100);
assert.equal((await status({ stall_seconds: 1 })).stalled, true);
const stall = () => post("idle", "monitor", "coordinator", "stall");
const first = await stall();
assert.equal((await stall()).post.seq, first.post.seq);
await post("repeat", "monitor", "coordinator", "stall", {}, true);
await sleep(1100);
assert.equal((await status({ stall_seconds: 1 })).stalled, false);
assert.equal((await read()).seq, first.post.seq);
console.log("PASS idle threshold, retry and suppression of consecutive alerts");

const filter = { after: first.post.seq, member: "source", channel: "data" };
const note = { key: "scope", channel: "data", to: ["source"], text: "检查空行。" };
const [wake, silent, steer] = await Promise.all([
  call("swarm_wait", { ...filter, timeout_ms: 4000 }),
  call("swarm_wait", { ...filter, member: "check", timeout_ms: 700 }),
  (async () => {
    await sleep(100);
    await post("progress", "coordinator", "all", "overview", {
      available_models: [model, "qa-alternative"],
    });
    assert.equal((await status()).overview, "progress");
    return web("swarm_steer", note);
  })(),
]);
assert.equal(wake.reason, "new");
assert.equal(wake.cursor, steer.post.seq);
assert.equal(silent.reason, "timeout");
assert.equal(steer.post.channel, "data");
assert.equal(steer.post.from, "user");
const page = await web("swarm_read", filter);
assert.deepEqual(page.posts, [steer.post]);
assert.deepEqual(page.pending, [steer.post.seq]);
assert.deepEqual(page.available_models, [model, "qa-alternative"]);
assert.deepEqual((await read({ seq: steer.post.seq })).posts, page.posts);
assert.deepEqual((await read({ seq: steer.post.seq, channel: "release" })).posts, []);
await web("swarm_steer", { ...note, key: "bad", channel: "missing" }, 400);
await post("relay", "coordinator", "source", "ack", { ack: steer.post.seq, channel: "data" });
const part = await read({ ...filter, limit: 1 });
assert.equal(part.more, true);
assert.deepEqual(part.posts, page.posts);
const rest = await read({ ...filter, after: part.cursor });
assert.deepEqual(rest.posts.map((p) => p.kind), ["ack"]);
assert.equal(rest.more, false);
console.log("PASS concurrent waits, web steering, exact reads and filtered pagination");

const active = await work("start-source", "source");
assert.equal(active.post.channel, "data");
await work("duplicate", "check", true, agents.source);
assert.equal(member(await read(), "source").agent_id, agents.source);
const replacement = randomUUID();
await work("rotate-source", "source", false, replacement);
const old = await report("draft", "source");
await work("reuse-former-id", "check", true, agents.source);
const unbound = await read();
assert.equal(unbound.seq, old);
assert.equal(member(unbound, "source").agent_id, replacement);
assert.equal(member(unbound, "check").agent_id, undefined);
await review("unlaunched-check", "source", old, "pass", true);
await work("review-draft", "check");
await post("no-seq", "check", "source", "pass", {}, true);
await review("revise", "source", old, "return");
await post("skip-rework", "source", "check", "report", {}, true);
await work("edit", "source");
assert.equal(member(await read(), "source").agent_id, agents.source);
await work("reuse-replacement", "check", true, replacement);
const revised = await report("revised", "source");
await work("review-source", "check");
await review("old-pass", "source", old, "pass", true);
await review("old-return", "source", old, "return", true);
assert.equal(member(await read(), "source").reportSeq, revised);
await review("approve-source", "source", revised);
assert.deepEqual((await status()).waiting_on, []);
await work("start-build", "build");
const built = await report("built", "build");
// A verifier may review several reports after a single launch.
await review("approve-build", "build", built);
assert.equal((await status()).progress.passed, 2);
const reopened = await work("reopen", "source");
assert.deepEqual(reopened.post.invalidated, ["build"]);
const affected = await read({ member: "build", seq: reopened.post.seq });
assert.deepEqual(affected.posts, [reopened.post]);
assert.equal(member(affected, "build").state, "rework");
assert.equal(member(affected, "build").reportSeq, undefined);
assert.equal((await status()).progress.passed, 0);
await post("early", "coordinator", "all", "done", {}, true);
await work("still-blocked", "build", true);
for (const worker of ["source", "build"]) {
  if (worker === "build") {
    await post("stale-build", worker, "check", "report", {}, true);
    await work("rebuild", worker);
  }
  const seq = await report("final-" + worker, worker);
  await work("recheck-" + worker, "check");
  await review("accept-" + worker, worker, seq);
}
console.log("PASS agent identity, stale reviews, dependency invalidation and reapproval");

const done = await post("complete", "coordinator", "all", "done");
assert.equal((await status()).status, "done");
await web("swarm_steer", { ...note, key: "late" }, 400);
const stopped = "stopped";
await call("swarm_start", { ...plan, run: stopped });
const helpers = ["helper", "backup"].map((name) => ({ ...check, name }));
await call("swarm_add", { run: stopped, key: "add", members: helpers });
const expanded = await read({ run: stopped });
for (const { name } of helpers) assert.equal(member(expanded, name).state, "assigned");
const cancel = await post("cancel", "coordinator", "all", "cancel", { run: stopped });
assert.equal((await status({ run: stopped })).status, "cancelled");
for (const [name, { post: last }] of [[run, done], [stopped, cancel]]) {
  const wait = await call("swarm_wait", { run: name, after: last.seq, timeout_ms: 300 });
  assert.equal(wait.reason, "closed");
  assert.equal(wait.cursor, last.seq);
  await post("late", "coordinator", "all", "info", { run: name }, true);
  assert.equal((await read({ run: name })).seq, last.seq);
}
console.log("PASS batch add, completion and cancellation with closed waits");
