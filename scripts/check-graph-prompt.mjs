// Render only the graph's read-only prompt. No server or live board required.
import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const tests = await build({
  absWorkingDir: root,
  bundle: true,
  platform: "node",
  packages: "external",
  format: "esm",
  jsx: "automatic",
  write: false,
  stdin: {
    loader: "tsx",
    sourcefile: "graph-prompt-tests.tsx",
    resolveDir: root,
    contents: String.raw`
      import assert from "node:assert/strict";
      import { renderToStaticMarkup } from "react-dom/server";
      import GraphPrompt from "./components/GraphPrompt";
      const tick = String.fromCharCode(96);
      const code = (value) => tick + value + tick;
      const sample = {
        seq: 2, at: new Date(2020, 11, 20, 18, 11).getTime(),
        from: "coordinator", to: ["fleet-probe", "sota-safety"],
      };
      const show = (text, post = sample) =>
        renderToStaticMarkup(<GraphPrompt post={{...post, text}} zh={true} />);
      const html = show([
        "@fleet-probe **保留证据** " + code("status") + " *注意*",
        "- 第一行",
        "- 第二行",
        "  续行",
        "3. 提交给 @coordinator",
        "4. 联系 user@example.org",
        "| 结果 | 备注 |",
        "| :--- | ---: |",
        "| " + code("a|b") + " | a\\|b |",
        tick.repeat(3) + "html",
        "<img src='x' onerror='run()'>",
        "**不加粗** @verifier",
        tick.repeat(3),
        "[link](https://example.org) <script>alert()</script>",
        "中".repeat(3000) + "末尾",
      ].join("\r\n"));
      assert.match(html, /coordinator.*→.*@fleet-probe @sota-safety/);
      assert.match(html, /12月20日 18:11/);
      assert.ok(html.includes('<span class="sg-mention">@fleet-probe</span>'));
      assert.ok(html.includes("<strong>保留证据</strong> <code>status</code> <em>注意</em>"));
      assert.ok(html.includes("<ul><li>第一行</li><li>第二行\n续行</li></ul>"));
      assert.ok(html.includes('<ol><li value="3">'));
      assert.ok(html.includes("user@example.org"));
      assert.ok(html.includes("<th>结果</th><th>备注</th>"));
      assert.ok(html.includes("<td><code>a|b</code></td><td>a|b</td>"));
      assert.ok(html.includes("<pre><code>&lt;img"));
      assert.ok(html.includes("**不加粗** @verifier</code></pre>"));
      assert.ok(html.includes("中".repeat(3000) + "末尾"));
      assert.doesNotMatch(html, /<(?:script|img|a|button|details|summary|iframe)\b/i);
      const empty = show("plain", {...sample, to: []});
      assert.doesNotMatch(empty, /→|@/);
      assert.ok(show("~~~\n@worker\nopen fence").includes("<pre><code>@worker\nopen fence</code></pre>"));
      console.log("PASS · Graph prompt recipients, time, lists, mentions, code, tables, literal HTML and full text");
    `,
  },
});
const run = spawnSync(process.execPath, ["--input-type=module"], {
  cwd: root,
  input: tests.outputFiles[0].contents,
  stdio: ["pipe", "inherit", "inherit"],
});
if (run.error) throw run.error;
process.exitCode = run.status ?? 1;
