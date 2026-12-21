// Offline render test for the packaged MCP resource. Supply a standalone
// Chromium headless shell in CHROME_HEADLESS_SHELL. No account or server.
import assert from "node:assert/strict";
import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { sampleBoard } from "../lib/example.ts";

const shell = process.env.CHROME_HEADLESS_SHELL;
assert.ok(shell, "Set CHROME_HEADLESS_SHELL to the headless-shell executable");
const bundle = await readFile(new URL("../work/board.html", import.meta.url), "utf8");
const temp = await mkdtemp(resolve("work/layout-"));
const screen = process.env.SWARM_LAYOUT_SCREENSHOT;
const board = process.env.SWARM_LAYOUT_BOARD
  ? JSON.parse(await readFile(process.env.SWARM_LAYOUT_BOARD, "utf8"))
  : { ...sampleBoard(true), run: "layout-test", title: "长标题下的 Swarm 多智能体工作组布局与消息进展测试" };
const cases = screen ? [[470,"overview",true]] :
  [320,375,470,640,900].flatMap(width => ["overview","board","members","graph"]
    .map(tab => [width,tab,true])).concat([[470,"overview",false]]);
const js = value => JSON.stringify(value).replaceAll("<", "\\u003c");
const probe = String.raw`
window.addEventListener("error", e => parent.postMessage({failure: e.message}, "*"));
window.addEventListener("DOMContentLoaded", () => {
  const el = q => document.querySelector(q);
  const width = q => el(q)?.getBoundingClientRect().width || 0;
  const ready = setInterval(()=>{
    if (!el("main.wrap > *") || !el("nav")) return;
    clearInterval(ready);
    setTimeout(()=>{
      const scroller = el("#root");
      parent.postMessage({metrics:{
        header: width("header"), main: width("main"), goal:width(".goal"),
        body:width("body"), viewport:innerWidth,
        overflow: Math.max(0,scroller.scrollWidth - scroller.clientWidth,
          document.documentElement.scrollWidth - document.documentElement.clientWidth),
        bg: getComputedStyle(scroller).backgroundColor,
        nav: el("nav").scrollWidth - el("nav").clientWidth,
        words: width(".goal h2"),
        tab: el("nav button[aria-pressed=true]")?.textContent
      }}, "*");
    },90);
  },30);
});
`;
// Reproduce a narrow parent, a shrinking flex child, and a transparent host.
// The injected defaults are outside the application's normal web layout.
const host = "<style>html{background:transparent}body{display:flex;width:6px;background:transparent}#root{width:6px;min-width:0;flex:none}</style>";
const testHtml = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#fbefc5}iframe{border:0;display:block}</style>
<body><script>
const cases=${js(cases)}, board=${js(board)}, bundle=${js(bundle)}, probe=${js(probe)}, host=${js(host)};
const frames=[],metrics=[];
window.addEventListener("message",e=>{
  const index=frames.findIndex(frame=>frame.contentWindow===e.source);
  if(index<0)return;
  const packet=e.data;
  const send=p=>e.source.postMessage({jsonrpc:"2.0",...p},"*");
  if(packet.method==="ui/initialize"){
    send({id:packet.id,result:{hostInfo:{name:"Codex",version:"26.1215.5372"},hostContext:{containerDimensions:{width:cases[index][0],height:1050}}}});
  }
  if(packet.method==="ui/notifications/initialized"){
    send({method:"ui/notifications/tool-result",params:{structuredContent:{board,runs:[],more:false}}});
  }
  if(packet.failure) console.error("Widget failure", cases[index].join("/"), packet.failure);
  if(packet.metrics){
    metrics[index]=packet.metrics;
    if(metrics.filter(Boolean).length===cases.length && !${Boolean(screen)}){
      document.body.textContent="LAYOUT_RESULT"+JSON.stringify(metrics)+"END_RESULT";
    }
  }
});
for(const [w,tab,stress] of cases){
  const frame=document.createElement("iframe");
  frame.width=w;frame.height=1050;
  frame.setAttribute("sandbox","allow-scripts");
  frame.srcdoc=bundle.replace("</head>",(stress?host:"")+"<script>"+probe+"<\\/script></head>")
    .replace("<body>", "<body><script>location.hash="+JSON.stringify(tab)+"<\\/script>");
  frames.push(frame);
  document.body.appendChild(frame);
}
</script></body>`;
try {
  const file = join(temp,"layout.html");
  await writeFile(file,testHtml);
  const args = ["--no-first-run","--disable-background-networking","--disable-gpu",
    "--user-data-dir="+join(temp,"profile"),"--window-size=470,1050","--virtual-time-budget=3800",
    screen ? "--screenshot="+resolve(screen) : "--dump-dom",pathToFileURL(file).href];
  const r = spawnSync(shell,args,{encoding:"utf8",windowsHide:true,maxBuffer:12e6,timeout:45000});
  if (r.error) throw r.error;
  assert.equal(r.status,0,r.stderr.slice(-400));
  if (!screen) {
    const result=r.stdout.match(/LAYOUT_RESULT(\[\{.+?\}\])END_RESULT/);
    assert.ok(result,"The widget did not mount in every test frame. "+r.stderr.slice(-780));
    const measurements=JSON.parse(result[1]);
    assert.equal(measurements.length,cases.length);
    const errors=[];
    for (const [i,[width,tab]] of cases.entries()) {
      const m=measurements[i];
      if (m.viewport!==width || m.header<width-18 || m.main<Math.min(760,width-54) ||
          m.overflow>1 || !m.tab?.toLowerCase().startsWith(tab) ||
          (tab==="overview" && m.words<Math.min(width-88,720)) ||
          m.bg!=="rgb(8, 8, 10)") errors.push(m);
    }
    console.log("470px Overview",measurements[8]);
    assert.equal(errors.length,0,JSON.stringify(errors.slice(0,3)));
    console.log("PASS",cases.length,"embedded layouts, widths 320–900, four tabs");
  }
} finally {
  await rm(temp,{recursive:true,force:true,maxRetries:3,retryDelay:150});
}
