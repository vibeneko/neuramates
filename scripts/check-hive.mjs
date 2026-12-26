// Offline render regression for the Hive. No browser, API, or database.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const root = fileURLToPath(new URL("../", import.meta.url));
const bundle = await build({
  absWorkingDir: root, bundle: true, write: false, platform: "node", format: "esm", jsx: "automatic",
  // The renderer and bundled components must share the same hook dispatcher.
  plugins: [{
    name: "shared-react",
    setup(builder) {
      builder.onResolve({filter: /^react(\/.*)?$/}, ({path}) =>
        ({path: import.meta.resolve(path), external: true}));
    },
  }],
  stdin: {
    resolveDir: root,
    contents: [
      'export { Hive, Mentions } from "./components/GraphScene";',
      'export { graphFrame } from "./lib/graph-frame";',
      'export { sampleBoard } from "./lib/example";',
    ].join("\n"),
  },
});
const { Hive, Mentions, graphFrame, sampleBoard } = await import(
  "data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].contents).toString("base64")
);

// Match balanced SVG groups, including the nested sprite groups. Read both
// SVG transforms and CSS transforms from the rendered node positions.
function groups(svg) {
  const stack = [], result = [];
  for (const match of svg.matchAll(/<g\b[^>]*>|<\/g>/g)) {
    if (match[0] !== "</g>") {
      stack.push(match);
      continue;
    }
    const start = stack.pop();
    const tag = start[0];
    const body = svg.slice(start.index + tag.length, match.index);
    const roomAttr = tag.match(/data-room="([-.\d]+),([-.\d]+),([-.\d]+),([-.\d]+)"/);
    if (!tag.includes("data-name=") && !roomAttr) continue;
    if (roomAttr) {
      result.push({
        name: undefined,
        classes: tag.match(/class="([^"]+)"/)?.[1].split(" ") || [],
        body,
        x: Number(roomAttr[1]),
        y: Number(roomAttr[2]),
        w: Number(roomAttr[3]),
        h: Number(roomAttr[4]),
      });
      continue;
    }
    const move = tag.match(/translate\(([-.\d]+)(?:px)?[,\s]+([-.\d]+)/);
    assert.ok(move, "Missing position on " + tag);
    result.push({
      name: tag.match(/data-name="([^"]+)"/)?.[1],
      classes: tag.match(/class="([^"]+)"/)?.[1].split(" ") || [],
      body, x: Number(move[1]), y: Number(move[2]),
    });
  }
  return result;
}

// Each studio room exposes its exact bounding box via data-room="x,y,w,h".
function inside(cell, node) {
  return (
    node.x >= cell.x &&
    node.x <= cell.x + cell.w &&
    node.y >= cell.y &&
    node.y <= cell.y + cell.h
  );
}

function renderFrame(board, index, small, expandAll = false) {
  const frame = graphFrame(board, index, expandAll);
  const scene = {board, frame, small, zh: false, lit: true, duration: 800, paused: true};
  const svg = renderToStaticMarkup(createElement(Hive, scene));
  const mentions = renderToStaticMarkup(createElement(Mentions, {...scene, hide: true}));
  assert.equal(svg.match(/NaN|Infinity|sg-support|sg-pill|@(?:verifier|monitor|scribe|user)\b/)?.[0],
    undefined, "invalid geometry or non-worker label in Hive frame " + index);
  const nodes = groups(svg);
  const cells = nodes.filter(n => !n.name);
  const hub = cells.filter(n => n.body.startsWith("<title>Coordinator · "));
  const bees = nodes.filter(n => n.classes.includes("sg-person"));
  const names = list => list.map(n => n.name).sort();
  assert.equal(hub.length, 1, "one coordinator cell");
  assert.deepEqual(names(nodes.filter(n => n.name)), names(bees));
  assert.deepEqual(names(bees.filter(n => inside(hub[0], n))), ["coordinator"]);
  assert.equal(svg.match(/class="bee(?:\s|\")/g)?.length, bees.length);
  for (const bee of bees) {
    assert.match(bee.body, /class="bee(?:\s|\")/);
    assert.equal(cells.filter(c => inside(c, bee)).length, 1, bee.name + " belongs to one cell");
  }
  return {svg, frame, mentions, cells, hub, bees};
}

function check(board, index, workers, others, done, pending, small = false) {
  const {svg, frame, mentions, cells, hub, bees} = renderFrame(board, index, small);
  const expected = ["coordinator", ...workers].sort();
  assert.equal(cells.length, 3, "only two worker threads plus the hub");
  assert.ok(hub[0].body.includes("Coordinator · " + done + " of 3 done"), "only workers contribute to progress");
  assert.deepEqual(bees.map(n => n.name).sort(), expected);

  // Reviewers and other endpoints remain intact in the data and Mentions.
  // Do not reroute a hidden endpoint to the coordinator in the Hive.
  for (const name of others) {
    assert.ok(mentions.includes("<title>@" + name + "</title>"), "missing mention node " + name);
    assert.ok(name === "user" ? frame.hasUser : frame.members.some(m => m.name === name));
  }
  if (!others.includes("monitor")) {
    assert.doesNotMatch(mentions, /@monitor\b/);
    assert.ok(!frame.members.some(m => m.role === "monitor"));
  }
  assert.equal(frame.waiting.size, pending);
  const visible = new Set(expected);
  const links = [];
  for (const [from, targets] of frame.waiting) {
    for (const to of targets) if (visible.has(from) && visible.has(to)) links.push([from, to]);
  }
  assert.equal(svg.match(/class="sg-wait"/g)?.length || 0, links.length);
  const sends = visible.has(frame.last?.from)
    ? frame.recipients.filter(name => visible.has(name)).map(name => [frame.last.from, name]) : [];
  assert.equal(svg.match(/class="sg-send"/g)?.length || 0, sends.length);
  for (const [from, to] of links.concat(sends)) {
    assert.ok(svg.includes("<title>@" + from + " → @" + to + "</title>"));
  }
  return {svg, frame, mentions};
}

const sample = sampleBoard(false);
const workers = ["build-check", "site-check", "docs-check"];
check(sample, 0, [], [], 0, 0);
check(sample, 1, workers.slice(0, 1), [], 0, 0);
const review = check(sample, 6, workers, ["verifier"], 0, 3);
assert.deepEqual(review.frame.recipients, ["verifier"]);
assert.match(review.mentions, /@docs-check → @verifier/);
assert.doesNotMatch(review.svg, /sg-send|sg-wait|sg-flight/);
check(sample, 7, workers, ["verifier"], 3, 0);
check(sample, 8, workers, ["verifier"], 3, 0);

const helper = (name, role, last) => ({name, role, last, group: "", brief: "", note: "", state: "waiting"});
const post = (seq, from, to, kind) => ({seq, from, to, kind, text: kind, at: seq * 1000});
const board = {
  ...sample, seq: 12,
  members: [...sample.members, helper("monitor", "monitor", 10), helper("scribe", "narrator", 8)],
  posts: [
    ...sample.posts.slice(0, 6),
    post(7, "coordinator", ["monitor"], "info"),
    post(8, "scribe", ["coordinator"], "overview"),
    post(9, "user", ["coordinator"], "steer"),
    post(10, "monitor", ["coordinator"], "stall"),
    {...sample.posts[6], seq: 11}, {...sample.posts[7], seq: 12},
  ],
};
const active = ["verifier", "scribe", "user", "monitor"];
for (const small of [false, true]) {
  // Later activity must not reveal the monitor before its first post.
  check(board, 7, workers, ["verifier"], 0, 3, small);
  check(board, 9, workers, active.slice(0, 3), 0, 3, small);
  check(board, 10, workers, active, 0, 3, small);
  check(board, 12, workers, active, 3, 0, small);
}
const waiting = structuredClone(sample);
waiting.posts[3] = post(4, "build-check", ["coordinator"], "waiting");
assert.match(check(waiting, 4, workers, [], 0, 1).svg, /class="sg-wait"/);
console.log("PASS · Coordinator-only hub, worker counts, historical visibility, Mentions roles and visible-only Hive routes");

// Thread declarations reserve cells independently of assignment or activity.
// A group address can reach several workers inside a single declared thread.
const coordinator = "coordinator";
const worker = (name, last = 0) => ({
  ...helper(name, "worker", last), thread: "t1", group: "team", state: last ? "working" : "assigned",
});
const replay = {
  ...sample, status: "running", seq: 7,
  members: [
    helper(coordinator, coordinator, 7), worker("alpha", 2), worker("beta"),
    {...worker("late"), joined: 4}, {...worker("quiet", 1), group: ""},
  ],
  posts: [
    post(1, coordinator, ["all"], "start"),
    post(2, "alpha", [coordinator], "working"),
    {...post(3, coordinator, [], "info"), text: "@alpha @team @quiet", channel: "t1"},
    post(4, coordinator, ["late"], "add"),
    post(5, coordinator, ["beta"], "info"),
    post(6, coordinator, ["team"], "info"),
    post(7, coordinator, ["all"], "info"),
  ],
};
const label = cell => cell.body.slice("<title>".length).split(" · ")[0];
function checkCells(board, index, titles, expected, expandAll = false) {
  const {cells, bees, mentions, svg} = renderFrame(board, index, false, expandAll);
  const context = "Hive at frame " + index + " with " + titles.length + " threads";
  assert.equal(cells.length, titles.length + 1, context);
  assert.deepEqual(cells.map(label).sort(), ["Coordinator", ...titles].sort(), context);
  assert.equal(new Set(cells.map(c => [c.x, c.y].join())).size, cells.length, context);
  assert.deepEqual(bees.map(n => n.name).sort(), [coordinator, ...expected].sort(), context);
  const first = cells.find(c => label(c) === titles[0]);
  const seated = bees.filter(n => inside(first, n));
  assert.deepEqual(seated.map(n => n.name).sort(), [...expected].sort(), context);
  assert.equal(new Set(seated.map(n => [n.x, n.y].join())).size, expected.length, context);
  return {mentions, svg};
}
const team = ["alpha", "beta", "late"];
for (const count of [1, 2, 4, 6, 8]) {
  const threads = Array.from({length: count}, (_, i) => ({
    id: "t" + (i + 1), title: "Task " + (i + 1), description: "",
  }));
  const run = {...replay, threads};
  const titles = threads.map(t => t.title);
  const seek = (index, expected, expand = false) => checkCells(run, index, titles, expected, expand);
  seek(0, []);
  assert.match(seek(1, [], true).mentions, /@coordinator → @alpha/);
  const outgoing = seek(2, []);
  assert.match(outgoing.mentions, /@alpha → @coordinator/);
  assert.doesNotMatch(outgoing.svg, /sg-send|sg-flight/);
  seek(3, []);
  seek(4, []);
  seek(5, ["beta"]);
  seek(6, team);
  // The latest snapshot has activity for quiet, but no directed delivery.
  assert.match(seek(7, team).mentions, /<title>@quiet<\/title>/);
  seek(5, ["beta"]);
  seek(1, []);

  // Populate every reserved thread, assigning one newly addressed worker each.
  const assigned = threads.map(({id}) => ({...worker("w-" + id), thread: id, group: ""}));
  const full = {
    ...run, seq: 1, members: [run.members[0], ...assigned],
    posts: [post(1, coordinator, assigned.map(m => m.name), "info")],
  };
  const {cells, bees} = renderFrame(full, 1, true);
  assert.equal(cells.length, count + 1);
  for (const [i, title] of titles.entries()) {
    const cell = cells.find(c => label(c) === title);
    assert.ok(cell, title);
    assert.deepEqual(bees.filter(n => inside(cell, n)).map(n => n.name), [assigned[i].name]);
  }
}
const legacy = {
  ...replay, threads: undefined,
  members: replay.members.filter(m => m.name !== "quiet").map(m => ({...m, thread: undefined})),
};
checkCells(legacy, 0, ["team"], []);
checkCells(legacy, 6, ["team"], team);
console.log("PASS · Reserved thread cells, directed introductions, shared seating, seeking and legacy groups");

// Large 6-room / 36-worker studio layout + palette diversity + walking handoff tests.
const bigThreads = Array.from({length: 6}, (_, i) => ({
  id: "T0" + i, title: "Team " + i, description: "",
}));
const bigWorkers = bigThreads.flatMap((t, ti) =>
  Array.from({length: 6}, (_, wi) => ({
    ...helper(`t${ti}-w${wi}`, "worker", 1),
    thread: t.id,
    group: "",
    state: wi === 0 ? "working" : wi === 1 ? "review" : wi === 2 ? "blocked" : wi === 3 ? "passed" : "waiting",
  })),
);
const bigBoard = {
  ...sample,
  status: "running",
  seq: 3,
  threads: bigThreads,
  members: [helper(coordinator, coordinator, 3), ...bigWorkers],
  posts: [
    post(1, coordinator, bigWorkers.map(m => m.name), "info"),
    post(2, "t0-w0", ["t1-w0"], "report"),
    post(3, coordinator, ["t0-w0", "t2-w0"], "info"),
  ],
};
const bigOne = renderFrame(bigBoard, 2, false);
assert.equal(bigOne.cells.length, 7);
assert.equal(bigOne.bees.length, 37);
const avatarKey = (body) => {
  const idx = body.match(/bee-avatar-(\d+)/)?.[1];
  const variant = body.match(/data-variant="(\d+)"/)?.[1];
  assert.ok(idx !== undefined && variant !== undefined, "Missing avatar index/variant");
  return { idx, variant };
};
const allVariants = new Set();
for (const cell of bigOne.cells) {
  if (cell.body.startsWith("<title>Coordinator · ")) continue;
  const seated = bigOne.bees.filter(n => inside(cell, n));
  assert.equal(seated.length, 6);
  assert.equal(new Set(seated.map(n => `${n.x},${n.y}`)).size, 6, "No overlapping desk slots");
  const baseIndices = seated.map(n => avatarKey(n.body).idx);
  assert.equal(new Set(baseIndices).size, 6, "No duplicate base sprite in a 6-worker room");
  for (const n of seated) allVariants.add(Number(avatarKey(n.body).variant));
}
assert.ok(allVariants.size >= 3, "Expected multiple skin-preserving palette variants across 36 workers");
assert.match(bigOne.svg, /class="sg-send"/, "1-to-1 handoff renders corridor send path");
assert.match(bigOne.svg, /class="nm-handoff-actor"/, "1-to-1 handoff renders walking actor");
assert.match(bigOne.svg, /class="nm-prop"/, "1-to-1 handoff renders carryable pixel prop");

const bigMulti = renderFrame(bigBoard, 3, false);
assert.match(bigMulti.svg, /class="sg-send"/, "Multi-recipient handoff renders corridor send paths");
assert.match(bigMulti.svg, /class="nm-handoff-courier"/, "Multi-recipient handoff renders courier");
console.log("PASS · 6-room 36-worker studio, room-unique sprites, palette variants, walking & courier handoffs");
