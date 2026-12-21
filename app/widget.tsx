import { createRoot } from "react-dom/client";
import Dashboard, { type Responses } from "../components/Dashboard";
import type { Board, Summary } from "../lib/types";
const root = createRoot(document.getElementById("root")!);
type RpcReply = {
  hostContext?: { containerDimensions?: { width?: number; height?: number } };
  hostInfo?: { name?: string; version: string };
  isError?: boolean;
  structuredContent?: unknown;
  content?: {text?: string}[];
};
let seq = 0;
const calls = new Map<
  number,
  { resolve: (v: RpcReply) => void; reject: (e: Error) => void }
>();
function send(method: string, params: object, id?: number) {
  parent.postMessage(
    { jsonrpc: "2.0", method, params, ...(id ? { id } : {}) },
    "*",
  );
}
function rpc(method: string, params: object): Promise<RpcReply> {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    calls.set(id, { resolve, reject });
    send(method, params, id);
    setTimeout(() => {
      if (calls.delete(id)) reject(new Error("连接超时，请重新打开看板"));
    }, 14000);
  });
}
async function invoke<K extends keyof Responses>(name: K, args: object): Promise<Responses[K]> {
  const out = await rpc("tools/call", { name, arguments: args });
  if (out.isError || !out.structuredContent)
    throw new Error(out.content?.[0]?.text || "连接中断");
  return out.structuredContent as Responses[K];
}
function mount(value: { runs: Summary[]; more: boolean; board: Board | null }) {
  root.render(
    <Dashboard
      initial={value}
      bridge={invoke}
      key={value.board?.run || "demo"}
    />,
  );
}
let received = false;
let closed = false;
let fallback: ReturnType<typeof setTimeout> | undefined;
let requestedRun: string | undefined;
window.addEventListener("message", ({ source, data: m }) => {
  if (closed || source !== parent || m?.jsonrpc !== "2.0") return;
  if (m.method === "ui/notifications/tool-input") {
    const run = m.params?.arguments?.run;
    requestedRun = typeof run === "string" && run.length ? run : undefined;
    return;
  }
  if (
    m.method === "ui/notifications/tool-result" &&
    m.params?.structuredContent?.runs && "board" in m.params.structuredContent
  ) {
    received = true;
    clearTimeout(fallback);
    mount(m.params.structuredContent);
  } else if (m.method === "ui/resource-teardown") {
    closed = true;
    clearTimeout(fallback);
    calls.clear();
    root.unmount();
    parent.postMessage({ jsonrpc: "2.0", id: m.id, result: {} }, "*");
  } else if (m.id && calls.has(m.id)) {
    const item = calls.get(m.id)!;
    calls.delete(m.id);
    if (m.error) item.reject(new Error(m.error.message));
    else item.resolve(m.result);
  }
});
root.render(<p className="start">正在连接 Pixel Guild…</p>);
rpc("ui/initialize", {
  appInfo: { name: "pixel-guild", version: "1.0.0" },
  appCapabilities: { availableDisplayModes: ["inline", "fullscreen"] },
  protocolVersion: "2026-01-26",
})
  .then((res) => {
    if (closed) return;
    send("ui/notifications/initialized", {});
    const host = res?.hostInfo;
    if (
      host?.name?.toLowerCase().includes("codex") &&
      /^2[0-9]\.\d+\.\d+/.test(host.version)
    ) {
      const [y, m, d] = host.version.split(".").map(Number);
      if (y * 1e9 + m * 1e5 + d < 26 * 1e9 + 928 * 1e5 + 20710) {
        root.render(
          <p className="start">
            请更新 Codex 后重新打开，或使用网页版 Swarm 看板。
          </p>,
        );
        return;
      }
    }
    // A height-only request can leave a flexible host measuring the content's
    // intrinsic width before the board has mounted. Never request a zero width.
    const dimensions = res?.hostContext?.containerDimensions;
    const width = dimensions?.width || window.innerWidth;
    send("ui/notifications/size-changed", {
      ...(width > 0 ? { width } : {}),
      height: dimensions?.height || Math.min(760, Math.max(520, window.innerHeight)),
    });
    if (received) return;
    fallback = setTimeout(async () => {
      if (received || closed) return;
      try {
        const value = await invoke("swarm_show", requestedRun ? { run: requestedRun } : {});
        if (!received && !closed) mount(value);
      } catch {
        if (!received && !closed)
          root.render(<p className="start">请连接 Pixel Guild 后重新打开看板。</p>);
      }
    }, 2500);
  })
  .catch(() => {
    if (!received && !closed)
      root.render(<p className="start">请在支持 MCP Apps 的会话中打开看板。</p>);
  });

