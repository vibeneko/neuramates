// Run with node check-flow.mjs against the built local Worker and a local D1 database.
// Never send the synthetic identities to a deployed service or follow redirects.
import assert from "node:assert/strict";

const endpoint = "http://127.0.0.1:8795/mcp";
const run =
  "qa-" +
  Date.now().toString(36) +
  "-" +
  Math.random().toString(36).slice(2, 7);
const owner = "qa-owner";
const other = "qa-other";
let requestId = 0;

async function rpc(method, params = {}, user = owner) {
  const id = ++requestId;
  const label = method + " " + (params.name ?? "") + " #" + id;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "oai-authenticated-user-id": user,
      "oai-authenticated-user-email": user + "@example.test",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  const body = await response.text();
  assert.ok(
    response.ok,
    label + " HTTP " + response.status + " " + body.slice(0, 600),
  );
  const packet = JSON.parse(body);
  assert.equal(packet.jsonrpc, "2.0", label);
  assert.equal(packet.id, id, label);
  assert.ok(!packet.error, label + " " + JSON.stringify(packet.error));
  assert.ok(packet.result, label + " missing result");
  if (["server/discover", "tools/list", "resources/list", "resources/templates/list", "resources/read"].includes(method)) {
    assert.equal(packet.result.resultType, "complete", label);
    assert.equal(packet.result.cacheScope, "private", label);
    assert.ok(Number.isSafeInteger(packet.result.ttlMs) && packet.result.ttlMs >= 0, label);
  }
  if (method === "tools/call") assert.equal(packet.result.resultType, "complete", label);
  return packet.result;
}

async function call(name, args, { user = owner, denied = false } = {}) {
  const result = await rpc("tools/call", { name, arguments: args }, user);
  const label = name + " " + (args.key ?? run) + " as " + user;
  if (denied) {
    assert.equal(result.isError, true, label + " should have been refused");
    return;
  }
  assert.ok(
    !result.isError,
    label + " " + JSON.stringify(result.content ?? []).slice(0, 600),
  );
  return result.structuredContent;
}

async function read(after) {
  const board = await call(
    "swarm_read",
    after === undefined ? { run } : { run, after },
  );
  assert.ok(Array.isArray(board?.posts), "Missing structuredContent.posts");
  for (let i = 0; i < board.posts.length; i++) {
    const { seq } = board.posts[i];
    assert.ok(Number.isInteger(seq), "Post sequence must be an integer");
    if (after !== undefined)
      assert.ok(seq > after, "Cursor repeated an older post");
    if (i)
      assert.ok(
        seq > board.posts[i - 1].seq,
        "Post numbers must increase strictly",
      );
  }
  return board;
}

function post(key, from, to, kind, text, options) {
  return call("swarm_post", { run, key, from, to, kind, text }, options);
}

console.log("Local Swarm integration test", run);
const discovery = await rpc("server/discover");
assert.ok(discovery.supportedVersions.includes("2026-07-28"));
assert.ok(discovery.capabilities.tools);
const { tools } = await rpc("tools/list");
for (const name of ["swarm_start", "swarm_read", "swarm_post"]) {
  assert.ok(
    tools.find((tool) => tool.name === name)?.inputSchema,
    "Missing tool " + name,
  );
}
const { resources } = await rpc("resources/list");
const entry = tools.find(tool => tool.name === "swarm_show");
assert.ok(entry._meta["openai/ui"].entrypoints.some(e => e.type === "thread"));
const view = resources.find(resource => resource.uri === entry._meta.ui.resourceUri);
assert.ok(view, "Expected a board UI resource");
const { contents } = await rpc("resources/read", { uri: view.uri });
const html = contents.find((item) => item.uri === view.uri);
assert.equal(html?.mimeType, "text/html;profile=mcp-app");
assert.match(html.text, /<html\b|<!doctype html/i);
assert.deepEqual((await rpc("resources/templates/list")).resourceTemplates, []);
for (const uri of new Set([view.uri, "ui://swarm/board-v3", "ui://swarm/board-v3-graph",
    "ui://swarm/board-v3-1-1", "ui://swarm/board-v3-2-0", "ui://swarm/board-v1"])) {
  const result = await rpc("resources/read", { uri });
  assert.equal(result.ttlMs, 0);
  assert.equal(result.contents.length, 1);
  const [embedded] = result.contents;
  assert.equal(embedded.uri, uri);
  assert.equal(embedded.mimeType, html.mimeType);
  assert.equal(embedded.text, html.text);
  assert.ok(embedded._meta.ui.availableDisplayModes.includes("fullscreen"));
}
// Codex launches a thread entry with no arguments, even without any boards.
const emptyEntry = await call("swarm_show", {}, {user: run + "-new"});
assert.deepEqual(emptyEntry.runs, []);
assert.equal(emptyEntry.board, null);
console.log("PASS discovery, thread entry, legacy URIs and MCP resource cache policy");

await call("swarm_start", {
  run,
  title: "并行测试与返工",
  goal: "两项用例分别通过，再由验收者复测。",
  members: [
    {
      name: "a",
      role: "worker",
      group: "checks",
      brief: "只检查日期格式，验证月末用例。",
    },
    {
      name: "b",
      role: "worker",
      group: "checks",
      brief: "只检查金额格式，验证小数用例。",
    },
    {
      name: "verifier",
      role: "verifier",
      brief: "独立复测日期和金额格式，退回失败项。",
    },
  ],
});
const initial = await read();
assert.equal(initial.status, "running");
for (const name of ["coordinator", "monitor", "a", "b", "verifier"]) {
  assert.ok(
    initial.members.some((member) => member.name === name),
    "Missing member " + name,
  );
}
await call("swarm_read", { run }, { user: other, denied: true });
await post("foreign", "coordinator", ["all"], "info", "不得跨账号写入", {
  user: other,
  denied: true,
});
assert.deepEqual(
  (await read()).posts,
  initial.posts,
  "Foreign user modified the board",
);
console.log("PASS roster and owner isolation");

await post("everyone", "coordinator", ["all"], "info", "同步验收条件。");
const cursor = (await read()).posts.at(-1).seq;
const grouped = () =>
  post(
    "grouped",
    "coordinator",
    ["checks"],
    "info",
    "请两名执行者分别提交结果。",
  );
await grouped();
await grouped();
const workingA = "开始日期用例。";
const workingB = "开始金额用例。";
await Promise.all([
  post("work-a", "a", ["coordinator"], "working", workingA),
  post("work-b", "b", ["coordinator"], "working", workingB),
]);
const delta = await read(cursor);
for (const text of ["请两名执行者分别提交结果。", workingA, workingB]) {
  assert.equal(
    delta.posts.filter((post) => post.text === text).length,
    1,
    "Missing or duplicated post " + text,
  );
}
assert.ok(!delta.posts.some((post) => post.text === "同步验收条件。"));
console.log(
  "PASS group and broadcast, idempotent retry, concurrent writes and cursor",
);

await post(
  "report-a",
  "a",
  ["verifier"],
  "report",
  "日期常规测试通过，月末用例待复核。",
);
await post(
  "report-b",
  "b",
  ["verifier"],
  "report",
  "金额测试通过，包含两位小数。",
);
await post(
  "review",
  "verifier",
  ["coordinator"],
  "working",
  "开始独立复测两项结果。",
);
await post(
  "rework",
  "verifier",
  ["a"],
  "return",
  "二月月末显示错误，请修复并复测。",
);
await post("early", "coordinator", ["all"], "done", "不应提前结束。", {
  denied: true,
});
const pending = await read();
assert.equal(pending.status, "running");
assert.ok(!pending.posts.some((post) => post.text === "不应提前结束。"));
await post("fix", "a", ["coordinator"], "working", "正在修复月末日期。");
await post(
  "fixed",
  "a",
  ["verifier"],
  "report",
  "月末日期已修复，二月和闰年用例通过。",
);
await post(
  "recheck",
  "verifier",
  ["coordinator"],
  "working",
  "重新运行完整测试。",
);
await post(
  "passed",
  "verifier",
  ["a", "b"],
  "pass",
  "独立复测通过，日期与金额共 8 个用例全部通过。",
);
await post("finish", "coordinator", ["all"], "done", "两项任务均已独立验收。");
const finished = await read();
assert.equal(finished.status, "done");
await post("late", "a", ["coordinator"], "info", "不应写入已结束的任务。", {
  denied: true,
});
const closed = await read();
assert.equal(closed.status, "done");
assert.deepEqual(
  closed.posts,
  finished.posts,
  "Closed board changed after a late write",
);
console.log(
  "PASS verifier return, blocked completion, repair, approval and closed board",
);
