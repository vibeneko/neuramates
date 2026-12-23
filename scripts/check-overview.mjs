// Offline checks for the five Overview layouts. No API or D1 access.
import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const result = await build({
  absWorkingDir: root,
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  packages: "external",
  jsx: "automatic",
  stdin: {
    loader: "tsx",
    resolveDir: root,
    sourcefile: "overview-fixtures.tsx",
    contents: String.raw`
      import { activityFor } from "./lib/groups";
      import Overview, { CompletedTasks } from "./components/Overview";
      import { renderToStaticMarkup } from "react-dom/server";
      import assert from "node:assert/strict";

      const worker = (name, thread, state) => ({
        name, thread, state, role: "worker", task: name + " task",
        brief: name + " brief", group: "", note: "", last: 0,
      });
      const fixtures = [
        worker("a", "one", "passed"), worker("b", "one", "passed"),
        worker("c", "two", "working"), worker("d", "three", "working"),
        worker("e", "four", "waiting"),
      ];
      const coordinator = { ...worker("coordinator", "", "waiting"), role: "coordinator" };
      const verifier = { ...worker("verifier", "", "waiting"), role: "verifier" };
      const board = {
        run: "fixture", title: "Test", goal: "Goal title\nDescription", updated: Date.now(),
        status: "running", members: [coordinator, verifier, ...fixtures],
        pending: [], posts: [{ seq: 14, from: "e", to: ["coordinator"],
          kind: "waiting", text: "Needs approval" }], seq: 14,
      };
      const show = (zh = false) => renderToStaticMarkup(<Overview board={board} zh={zh} />);
      function check(running, done, open) {
        const a = activityFor(board, false);
        assert.equal(a.active.length, running);
        assert.equal(a.done, done);
        assert.equal(a.open, open);
        const html = show();
        assert.equal((html.match(/class="running-task"/g) || []).length, running);
        assert.equal(html.includes("running-list"), !!running);
        return html;
      }

      // A directed wait is visible in Running, but marked separately from work.
      let html = check(3, 2, 3);
      assert.ok(html.includes("Waiting on @coordinator"));
      assert.ok(html.includes("waiting on @coordinator"));
      assert.ok(html.includes('class="thread thread-attention"><button class="threadButton" aria-expanded="true"'));
      assert.ok(show(true).includes("等待 @coordinator"));

      // Four running workers. Three receive a directed update, the new one
      // has no posts. The closed thread goes to the bottom.
      fixtures[4].state = "working";
      const f = worker("f", "two", "working");
      board.members.push(f);
      board.posts.push({ seq: 17, from: "coordinator", to: ["c", "d", "e"],
        kind: "info", text: "Review this" });
      board.seq = 17;
      html = check(4, 2, 3);
      assert.ok(html.includes("#17 from @coordinator: Review this"));
      assert.ok(html.includes("No posts yet"));
      assert.ok(html.includes("Now"));
      assert.ok(!html.includes("Waiting on @coordinator"));
      assert.equal(activityFor(board, false).threads.at(-1).id, "one");

      // A review remains visible, with its own blue pill. Completed rows
      // use the same worker's submitted report, not their later idle note.
      board.posts.unshift({ seq: 5, from: "a", to: ["verifier"], kind: "report", text: "A evidence" },
        { seq: 6, from: "b", to: ["verifier"], kind: "report", text: "B evidence" });
      board.posts.push({ seq: 18, from: "a", to: ["coordinator"], kind: "waiting", text: "Standby" },
        { seq: 19, from: "arch-critic", to: ["d", "verifier"], kind: "report", text: "Check tradeoffs" });
      board.seq = 19;
      f.name = "arch-critic";
      f.state = "review";
      f.reviewers = ["verifier"];
      html = check(4, 2, 3);
      assert.ok(html.includes("#19 from @arch-critic: Check tradeoffs"));
      assert.ok(html.includes('class="review-pill"'));
      assert.ok(html.includes("1 in review"));
      const focus = activityFor(board, false, "a");
      assert.equal(focus.done, 1);
      assert.equal(focus.tasks.length, 1);
      assert.equal(focus.open, 0);
      assert.equal(focus.threads.length, 1);
      assert.equal(focus.threads[0].tasks[0].report.seq, 5);
      assert.equal(focus.active.length, 0);
      assert.equal(activityFor(board, false, "verifier").inReview, 1);
      assert.equal(activityFor(board, false, "").tasks.length, 6);
      assert.ok(html.includes('class="more-members"'));
      assert.ok(html.includes('>+2</span>'));
      const rows = CompletedTasks({ tasks: activityFor(board, false).tasks, onMember: (who) => who,
        onFilter: (who, seq) => [who, seq], zh: false });
      const done = renderToStaticMarkup(rows);
      assert.equal((done.match(/class="taskRow"/g) || []).length, 2);
      assert.ok(done.includes("A evidence") && done.includes("B evidence"));
      assert.ok(!done.includes("Standby"));
      const row = rows.props.children[0];
      assert.deepEqual(row.type(row.props).props.children[0].props.onClick(), ["a", 5]);
      const owner = row.type(row.props).props.children[1];
      assert.equal(owner.type(owner.props).props.onClick(), "a");

      // Two independently expanded moving threads. Only the one with an
      // executing worker has a Now line. Completed threads can open too.
      fixtures[2].state = "passed";
      fixtures[1].thread = "three";
      fixtures[4].state = "passed";
      board.threads = ["two", "three", "one", "four"].map(id => ({ id }));
      const saved = new Map([["swarm:overview:fixture", JSON.stringify([
        ["thread:two", true], ["thread:three", true], ["thread:one", true],
      ])]]);
      globalThis.sessionStorage = { getItem: key => saved.get(key) };
      html = check(2, 4, 2);
      const cards = html.split('<section class="thread thread-').slice(1);
      assert.equal(cards.length, 4);
      assert.ok(cards[0].includes("Moving") && cards[0].includes("In review"));
      assert.ok(cards[0].includes('class="meter"><i class="passed"></i><i class="review"></i>'));
      assert.ok(!cards[0].includes("now-line"));
      assert.ok(cards[0].indexOf("task-mark review") < cards[0].indexOf("task-mark passed"));
      assert.ok(cards[1].includes("now-line") && !cards[1].includes("In review"));
      assert.ok(cards[2].includes("task-mark passed"));
      assert.equal((html.match(/threadButton" aria-expanded="true"/g) || []).length, 3);
      assert.equal((show().match(/threadButton" aria-expanded="true"/g) || []).length, 3);
      board.run = "another";
      assert.ok(!show().includes('threadButton" aria-expanded="true"'));
      delete globalThis.sessionStorage;
      board.run = "fixture";

      // An active run may have no active tasks. A wait following sign-off
      // cannot turn a finished task back into an active task.
      for (const m of fixtures) m.state = "passed";
      f.state = "assigned"; delete f.reviewers;
      fixtures[4].thread = "one"; fixtures[1].thread = "two"; f.thread = "four";
      board.posts.push({ seq: 20, from: "e", to: ["coordinator"],
        kind: "waiting", text: "Standing by after approval" });
      board.seq = 20;
      html = check(0, 5, 1);
      assert.ok(html.includes("Not started"));
      assert.ok(html.includes("1 thread open"));
      assert.ok(html.indexOf("Not started") < html.indexOf("Done"));
      assert.ok(html.includes("rest-mark"));
      assert.ok(!html.includes("now-line"));
      assert.ok(!html.includes("waiting on @coordinator"));

      f.state = "review";
      f.reviewers = ["verifier"];
      html = check(1, 5, 1);
      assert.ok(html.includes("Waiting on @verifier"));
      assert.ok(html.includes("thread-moving"));
      assert.ok(!html.includes("now-line"));
      f.state = "waiting";
      assert.ok(check(0, 5, 1).includes("Standby"));
      f.state = "passed";
      board.status = "done";
      board.updated -= 600000;
      html = check(0, 6, 0);
      assert.ok(html.includes("total-check"));
      assert.ok(!html.includes("quiet-warning"));
      assert.ok(!html.includes("thread open"));
      console.log("PASS · Overview running, mentions, waits, review, idle, completion, expansion, per-run restoration and archive");
    `,
  },
});
const test = spawnSync(process.execPath, ["--input-type=module"], {
  cwd: root,
  input: result.outputFiles[0].contents,
  stdio: ["pipe", "inherit", "inherit"],
});
if (test.error) throw test.error;
process.exitCode = test.status ?? 1;
