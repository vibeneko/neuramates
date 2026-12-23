// Offline regression tests for graph playback. No database or browser required.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const result = await build({
  absWorkingDir: root,
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  stdin: {
    resolveDir: root,
    contents: 'export { graphFrame } from "./lib/graph-frame"; export { sampleBoard } from "./lib/example";',
  },
});
const { graphFrame, sampleBoard } = await import(
  "data:text/javascript;base64," + Buffer.from(result.outputFiles[0].contents).toString("base64")
);
const sample = sampleBoard(false);
const original = structuredClone(sample);
const at = i => graphFrame(sample, i, false);
const member = (f, name) => f.members.find(m => m.name === name);
const edge = (f, from, to) => f.edges.find(e => e.from === from && e.to === to);

assert.deepEqual([...at(0).seen], ["coordinator"]);
assert.equal(at(0).introduced.size, 0);
assert.deepEqual([...at(1).introduced], ["build-check"]);
assert.equal(at(-1).last, undefined);
assert.equal(at(0).members.length, 5);
assert.equal(at(0).passed.size, 0);
assert.equal(at(0).waiting.size, 0);
assert.deepEqual([...at(2).seen], ["coordinator", "build-check", "site-check"]);
assert.deepEqual([...at(2).active], ["coordinator", "site-check"]);
assert.equal(member(at(2), "build-check").note, "");
assert.equal(member(at(2), "build-check").model, undefined);
assert.equal(member(at(2), "build-check").state, "assigned");
assert.deepEqual(at(4).waiting.get("build-check"), ["verifier"]);
assert.equal(at(6).waiting.size, 3);
assert.equal(at(6).passed.size, 0);
assert.equal(at(7).passed.size, 3);
assert.equal(at(7).waiting.size, 0);
assert.deepEqual(at(8).members, sample.members);
assert.deepEqual([...at(99).solo], ["coordinator"]);
assert.deepEqual(sample, original);

const c = "coordinator";
const roster = (name, role, fields = {}) => ({
  name, role, group: "", brief: name, last: 0, note: "", state: "assigned", ...fields,
});
const post = (seq, from, to, kind, fields = {}) => ({
  seq, at: seq * 1000, from, to, kind, text: kind, ...fields,
});
const board = {
  ...sample, seq: 140, status: "cancelled",
  members: [
    roster(c, c), roster("monitor", "monitor", { state: "waiting" }),
    roster("a", "worker", { group: "team", joined: 1, model: "future", agent_id: "next" }),
    roster("b", "worker", { group: "team", depends_on: ["a"] }),
    roster("v", "verifier", { group: "qa" }),
    roster("late", "worker", { group: "team", state: "retired", retiredAtSeq: 100 }),
  ],
  posts: [
    post(1, c, ["all"], "start"),
    post(4, c, ["a", "team", "team"], "info"),
    post(7, c, ["monitor"], "info"),
    post(12, "a", ["a", "team"], "working", { model: "first", agent_id: "original" }),
    post(18, "a", ["qa", c], "report"),
    post(25, "a", [c], "waiting"),
    post(31, "v", ["a"], "return"),
    post(35, "a", [], "working"),
    post(41, "a", ["all"], "report"),
    post(42, "v", ["a"], "pass"),
    post(44, "a", [c], "waiting"),
    post(55, "b", ["v"], "report"),
    post(56, "v", ["b"], "pass"),
    post(58, "a", ["b"], "working", { agent_id: "next", invalidated: ["b"] }),
    post(59, "b", [c], "blocked"),
    post(60, c, ["late"], "add"),
    post(69, "user", ["team"], "steer"),
    post(85, c, ["user"], "ack"),
    post(90, c, ["all", "a"], "info"),
    post(100, c, ["late"], "retire"),
    post(140, c, [], "cancel"),
  ],
};
const read = (seq, expand = false) => graphFrame(board, board.posts.findIndex(p => p.seq === seq) + 1, expand);
assert.equal(read(1).broadcasts, 1);
assert.equal(read(1).edges.length, 0);
assert.equal(read(1).solo.size, 0);
assert.deepEqual(read(1, true).recipients, ["a", "b", "v"]);
assert.deepEqual(read(4).recipients, ["a", "b"]);
assert.deepEqual(read(4).waiting.get("b"), ["a"]);
assert.equal(member(read(7), "monitor"), undefined);
assert.equal(member(read(12), "a").model, "first");
assert.deepEqual(read(12).recipients, ["b"]);
assert.equal(edge(read(12), "a", "a"), undefined);
assert.deepEqual(read(18).waiting.get("a"), ["v"]);
assert.deepEqual(read(25).waiting.get("a"), ["v"]);
assert.equal(member(read(25), "a").reportSeq, 18);
assert.equal(member(read(31), "a").state, "rework");
assert.equal(read(31).waiting.has("a"), false);
assert.deepEqual([...read(35).solo], ["a"]);
assert.deepEqual(read(41).waiting.get("a"), ["v"]);
assert.equal(read(42).waiting.size, 0);
assert.deepEqual([...read(44).passed], ["a"]);
assert.deepEqual([...read(56).passed], ["a", "b"]);
assert.equal(read(58).passed.size, 0);
assert.equal(member(read(58), "a").model, undefined);
assert.equal(member(read(58), "b").reportSeq, undefined);
assert.deepEqual(read(58).waiting.get("b"), ["a"]);
assert.deepEqual(read(59).waiting.get("b"), [c]);
assert.equal(member(read(59), "late"), undefined);
assert.equal(member(read(60), "late").state, "assigned");
assert.equal(read(60).hasUser, false);
assert.equal(read(69).hasUser, true);
assert.deepEqual(read(69).recipients, ["a", "b", "late"]);
assert.deepEqual(read(85).recipients, ["user"]);
assert.ok(edge(read(85), "user", "late"));
assert.ok(edge(read(85), c, "user"));
assert.deepEqual(read(90).recipients, ["a"]);
assert.deepEqual(edge(read(90, true), c, "a"),
  { from: c, to: "a", count: 3, seq: 90, viaAll: false });
assert.equal(edge(read(90, true), c, "late").count, 2);
assert.equal(edge(read(90, true), c, "v").viaAll, true);
assert.equal(member(read(100), "late"), undefined);
assert.equal(read(140).waiting.size, 0);

// Hive introductions use explicit deliveries at the current playhead. A late
// joiner misses the earlier group mail, even after seeking past their add.
assert.deepEqual([...read(60).introduced], ["a", "b"]);
assert.deepEqual([...read(69).introduced], ["a", "b", "late"]);
assert.deepEqual([...read(100).introduced], ["a", "b"]);
assert.deepEqual([...read(60, true).introduced], ["a", "b"]);
const incoming = {
  ...board, seq: 8,
  members: board.members.filter(m => m.name !== "late"),
  posts: [
    post(1, c, ["a"], "start"),
    post(2, "a", ["a", c], "working"),
    post(3, c, ["all"], "info", { text: "@team @a" }),
    post(4, "a", ["team"], "blocked"),
    post(5, c, ["all", "a"], "info"),
  ],
};
const hive = i => graphFrame(incoming, i, true);
assert.ok(hive(3).seen.has("a"));
assert.equal(hive(3).introduced.size, 0);
assert.deepEqual([...hive(4).introduced], ["b"]);
assert.deepEqual([...hive(5).introduced], ["b", "a"]);
assert.equal(hive(3).introduced.size, 0);

// Snapshot reconciliation is restricted to the genuine final event.
const legacy = { ...sample, posts: sample.posts.slice(0, 3), seq: 3 };
const reportsOnly = graphFrame({ ...sample, posts: sample.posts.slice(3, 6), seq: 6 }, 3, false);
assert.equal(reportsOnly.passed.size, 3);
assert.equal(reportsOnly.introduced.size, 0);
assert.equal(graphFrame(legacy, 3, false).passed.size, 3);
assert.equal(graphFrame({ ...legacy, more: true }, 3, false).passed.size, 0);
assert.equal(graphFrame({ ...legacy, seq: 8 }, 3, false).passed.size, 0);
const monitored = {
  ...board, posts: [...board.posts.slice(0, 3), post(8, "monitor", [c], "stall")],
};
assert.equal(member(graphFrame(monitored, 3, false), "monitor"), undefined);
assert.equal(member(graphFrame(monitored, 4, false), "monitor").last, 8);
console.log("PASS graph frames: playback, Hive introductions, mentions, waits, reviews, invalidation, roster and legacy snapshots");
