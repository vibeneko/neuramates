import { env } from "cloudflare:workers";
import { service, explain } from "@/lib/swarm";
export async function POST(req: Request) {
  const owner = req.headers.get("oai-authenticated-user-id");
  const send = (value: unknown, status = 200) =>
    Response.json(value, {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  if (!owner) return send({ error: "请登录后查看你的任务。" }, 401);
  if (!env.DB) return send({ error: "看板暂时不可用" }, 503);
  if (
    !req.headers.get("content-type")?.startsWith("application/json") ||
    ["cross-site", "same-site"].includes(
      req.headers.get("sec-fetch-site") ?? "",
    )
  )
    return send({ error: "请在看板内操作" }, 403);
  try {
    const { name, args } = (await req.json()) as {
      name: string;
      args: unknown;
    };
    if (
      !["swarm_show", "swarm_list", "swarm_read", "swarm_steer"].includes(name)
    )
      return send({ error: "不支持此操作" }, 400);
    return send(
      await service(env.DB, owner, new URL(req.url).origin)(name, args),
    );
  } catch (e) {
    return send({ error: explain(e) }, 400);
  }
}


