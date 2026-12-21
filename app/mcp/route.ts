import { env } from "cloudflare:workers";
import { service, toolsList, explain } from "@/lib/swarm";
import html from "../../work/board.html?raw";

const resource = {
  uri: "ui://pixel-guild/board-v1-0-0",
  name: "Pixel Guild",
  mimeType: "text/html;profile=mcp-app",
};
// A pinned Codex side tab can outlive multiple releases. Echo the requested
// URI, but always serve the current self-contained board.
const boardUris = new Set([
  resource.uri,
  "ui://pixel-guild/board-v1-0-0",
  "ui://swarm/board-v3-1-1",
  "ui://swarm/board-v3-graph",
  "ui://swarm/board-v3",
  "ui://swarm/board-v1",
]);
// MCP 2026-07-28 validates cache fields on the JSON-RPC result. HTTP headers
// alone do not satisfy a per-request resource read.
const resourcePolicy = { resultType: "complete", ttlMs: 0, cacheScope: "private" };
const discoveryPolicy = { ...resourcePolicy, ttlMs: 60_000 };
const info = {
  serverInfo: { name: "pixel-guild", version: "1.0.0" },
  capabilities: { tools: {}, resources: {} },
};
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as {
    method: string;
    id?: number | string;
    params?: {
      uri?: string;
      name?: string;
      arguments?: unknown;
      protocolVersion?: string;
    };
  } | null;
  const respond = (payload: object) =>
    Response.json(
      { jsonrpc: "2.0", id: body?.id ?? null, ...payload },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  const ok = (result: object) => respond({ result });
  const fail = (code: number, message: string) =>
    respond({ error: { code, message } });
  if (!body?.method) return fail(-32600, "Invalid request");
  if (body.method.startsWith("notifications/"))
    return new Response(null, { status: 202 });
  const p = body.params || {};
  switch (body.method) {
    case "ping":
      return ok({});
    case "server/discover":
      return ok({ ...discoveryPolicy, ...info, supportedVersions: ["2026-07-28"] });
    case "initialize":
      return ok({
        ...info,
        protocolVersion: ["2025-06-18", "2025-03-26", "2024-11-05"].includes(
          p.protocolVersion || "",
        )
          ? p.protocolVersion
          : "2025-11-25",
      });
    case "tools/list":
      return ok({ ...discoveryPolicy, tools: toolsList });
    case "resources/list":
      return ok({ ...discoveryPolicy, resources: [resource] });
    case "resources/templates/list":
      return ok({ ...discoveryPolicy, resourceTemplates: [] });
    case "resources/read":
      return p.uri && boardUris.has(p.uri)
        ? ok({
            ...resourcePolicy,
            contents: [
              {
                ...resource,
                uri: p.uri,
                text: html,
                _meta: {
                  ui: {
                    prefersBorder: false,
                    preferredDisplayMode: "fullscreen",
                    availableDisplayModes: ["inline", "fullscreen"],
                  },
                },
              },
            ],
          })
        : fail(-32002, "Resource not found");
    case "tools/call": {
      const error = (text: string) =>
        ok({ resultType: "complete", isError: true, content: [{ type: "text", text }] });
      const owner = req.headers.get("oai-authenticated-user-id");
      if (!owner || !env.DB) return error("请登录并连接 Pixel Guild 插件");
      if (req.headers.get("sec-fetch-site") === "cross-site")
        return error("请从插件访问");
      try {
        const result = await service(
          env.DB,
          owner,
          new URL(req.url).origin,
        )(p.name || "", p.arguments ?? {});
        const text =
          p.name === "swarm_show" && "board" in result
            ? result.board
              ? result.board.title + " · " + result.board.url
              : "暂无任务，可查看示例或在对话中启动 Swarm。"
            : JSON.stringify(result);
        return ok({
          resultType: "complete",
          structuredContent: result,
          content: [{ type: "text", text }],
        });
      } catch (e) {
        return error(explain(e));
      }
    }
    default:
      return fail(-32601, "Method not found");
  }
}


