import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
const root = new URL("../", import.meta.url);
const result = await build({
  entryPoints: ["app/widget.tsx"],
  bundle: true,
  write: false,
  platform: "browser",
  target: "es2022",
  format: "iife",
  minify: true,
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
});
await mkdir(new URL("work", root), { recursive: true });
const css = (await Promise.all(["app/globals.css", "app/models.css", "app/graph.css", "app/graph-prompt.css", "app/widget.css"].map(path => readFile(new URL(path, root), "utf8")))).join("\n");
const js = result.outputFiles[0].text.replaceAll(/<\/script/gi, "<\\/script");
await writeFile(
  new URL("work/board.html", root),
  '<!doctype html><html lang="zh-CN" data-swarm-panel><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Swarm</title><style>' +
    css +
    '</style></head><body><div id="root"></div><script>' +
    js +
    "</script></body></html>",
);
