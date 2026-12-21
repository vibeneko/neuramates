// Run node scripts/widget.mjs && node scripts/check-widget.mjs. No server or browser required.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { setImmediate as flush } from "node:timers/promises";
import { Script } from "node:vm";

const html = await readFile(new URL("../work/board.html", import.meta.url), "utf8");
const source = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
assert.ok(source, "Expected a self-contained board script");
const script = new Script(source, { filename: "board.html" });

async function boot(version = "26.1215.41732", containerDimensions) {
  const sent = [], errors = [], timers = new Set();
  const parent = { postMessage(message) { sent.push(structuredClone(message)); } };
  const events = { addEventListener() {}, removeEventListener() {} };
  // Minimal DOM for the real bundled React root and the empty dashboard.
  const document = {
    ...events, nodeType: 9, createElement: element, createElementNS: (ns, tag) => element(tag, ns),
    createTextNode: (textContent) => ({ nodeType: 3, textContent }),
    getElementById: (id) => id === "root" ? root : null,
  };
  function element(tag, namespaceURI = "http://www.w3.org/1999/xhtml") {
    return {
      ...events, nodeType: 1, nodeName: tag.toUpperCase(), tagName: tag.toUpperCase(),
      namespaceURI, ownerDocument: document, style: { setProperty() {} }, children: [],
      setAttribute(k, v) { this[k] = v; },
      removeAttribute(k) { delete this[k]; },
      get firstChild() { return this.children[0]; },
      appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
      removeChild(c) { this.children.splice(this.children.indexOf(c), 1); return c; },
    };
  }
  const root = element("div");
  document.documentElement = element("html");
  document.body = document.activeElement = element("body");
  let receive;
  const frame = {
    parent, document, ...events, HTMLIFrameElement: class {}, innerHeight: 640, innerWidth: 470,
    navigator: { userAgent: "test" }, location: new URL("about:srcdoc"), URL, URLSearchParams,
    addEventListener(type, fn) { if (type === "message") receive = fn; },
    reportError(e) { errors.push(e); },
    performance: { now: () => 0 }, queueMicrotask,
    setTimeout(fn, ms = 0) { const task = { fn, ms }; timers.add(task); return task; },
    clearTimeout(task) { timers.delete(task); },
  };
  frame.window = frame.self = document.defaultView = frame;
  script.runInNewContext(frame, { timeout: 2000, contextCodeGeneration: { strings: false, wasm: false } });

  // Drain microtasks and React's zero-delay jobs. Advance bridge timers explicitly.
  async function settle() {
    await flush();
    let jobs = 0;
    for (const task of timers) {
      if (task.ms !== 0) continue;
      assert.ok(++jobs < 50, "React did not settle");
      timers.delete(task);
      task.fn();
      await flush();
    }
    assert.ifError(errors[0]);
  }
  async function reply(packet) {
    receive({ source: parent, data: { jsonrpc: "2.0", ...packet } });
    await settle();
  }
  assert.equal(sent[0]?.method, "ui/initialize");
  await settle();
  await reply({ id: sent[0].id, result: { hostInfo: { name: "Codex", version }, hostContext: {containerDimensions} } });
  assert.equal(sent[1]?.method, "ui/notifications/initialized");
  async function nextTimer() {
    const next = [...timers].sort((a, b) => a.ms - b.ms)[0];
    assert.ok(next, "Missing timer");
    timers.delete(next);
    next.fn();
    await settle();
  }
  return { root, timers, sent, reply, nextTimer };
}

test("the packaged sidebar fills both flexible and fixed host dimensions", async () => {
  assert.match(html, /<html[^>]+data-swarm-panel/);
  assert.match(html, /html\[data-swarm-panel\] #root\s*\{[^}]*width:\s*100vw/);
  for (const dims of [undefined, {width: 392, height: 924}]) {
    const { sent } = await boot(undefined, dims);
    const size = sent.find(m => m.method === "ui/notifications/size-changed");
    assert.deepEqual(size?.params, dims ?? {width: 470, height: 640});
  }
});

test("legacy Codex acknowledges initialization before showing an upgrade notice", async () => {
  const { root } = await boot("26.928.20709");
  assert.match(root.firstChild.textContent, /更新 Codex/);
});

test("current Codex uses the latest run and keeps a host result after fallback failure", async () => {
  const { root, sent, reply, nextTimer } = await boot();
  await nextTimer();
  const request = sent.find((message) => message.method === "tools/call");
  assert.deepEqual(request?.params, { name: "swarm_show", arguments: {} });
  await reply({
    method: "ui/notifications/tool-result",
    params: { structuredContent: { runs: [], more: false, board: null } },
  });
  const dashboard = root.firstChild;
  assert.equal(dashboard?.class, "app");
  await reply({ id: request.id, error: { code: -32000, message: "late error" } });
  assert.ok(root.firstChild === dashboard, "Late fallback failure replaced the dashboard");
});

test("fallback respects the run requested by the host", async () => {
  const { sent, reply, nextTimer } = await boot();
  const run = "test-board";
  await reply({ method: "ui/notifications/tool-input", params: { arguments: { run } } });
  await nextTimer();
  const request = sent.find((message) => message.method === "tools/call");
  assert.deepEqual(request?.params, { name: "swarm_show", arguments: { run } });
});

test("teardown acknowledges the host and cancels the pending fallback", async () => {
  const { sent, reply, timers, nextTimer } = await boot();
  await reply({ method: "ui/resource-teardown", id: 17, params: {} });
  assert.deepEqual(sent.at(-1), { jsonrpc: "2.0", id: 17, result: {} });
  const remaining = timers.size;
  for (let i = 0; i < remaining; i++) await nextTimer();
  assert.ok(!sent.some((message) => message.method === "tools/call"));
});
