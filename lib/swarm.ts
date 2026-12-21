import { z } from "zod/v4";
import {
  kinds,
  mentioned,
  type Member,
  type Post,
  type Snapshot,
} from "./types";

const slug = z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/);
const name = z.string().regex(/^[a-z][a-z0-9_-]{0,30}$/);
const brief = z.string().trim().min(1).max(1200);
const model = z.string().trim().min(1).max(100).describe("Actual model reported by the host, never a guessed model.");
const availableModels = z.array(z.string().trim().min(1).max(100)).min(1).max(100)
  .describe("Selection offered by the current host at launch or coordinator overview refresh.");
const thread = z.object({
  id: name,
  title: z.string().trim().min(1).max(140),
  description: z.string().trim().max(500).optional(),
}).strict();
const actor = z
  .object({
    name,
    role: z.enum(["worker", "verifier", "narrator"]),
    brief: brief.describe(
      "Owner scope, exclusions, dependencies and acceptance criteria.",
    ),
    group: name.optional().describe("Delivery group. For each worker use its thread ID as the group, distinct from all member names."),
    model: model.optional(),
    task: z.string().trim().min(1).max(180).optional(),
    thread: name.optional().describe("The declared workstream ID for this worker. Workers sharing a thread share one Hive cell."),
    depends_on: z.array(name).max(40).optional(),
  })
  .strict();
const names = z
  .array(name)
  .min(1)
  .max(40)
  .describe("Member names, group names or all, without @.");
const key = z
  .string()
  .min(1)
  .max(96)
  .describe("Unique per event in this run. Reuse only on retry.");
const text = z.string().trim().min(1).max(3000);
const start = z
  .object({
    run: slug,
    title: z.string().trim().min(1).max(100),
    goal: text,
    model: model.optional(),
    overview: text.optional(),
    available_models: availableModels.optional(),
    threads: z.array(thread).max(30).optional().describe("Ordered startup plan. Declare one thread per actual work group, including groups scheduled for later."),
    members: z.array(actor).min(2).max(40),
  })
  .strict();
const add = z.object({
  run: slug, key, member: actor.optional(), members: z.array(actor).min(1).max(40).optional(),
}).strict();
const channel = name.describe("main or a declared thread ID");
const post = z
  .object({
    run: slug,
    key,
    from: name,
    to: names,
    kind: z.enum(kinds),
    channel: channel.optional(),
    available_models: availableModels.optional(),
    agent_id: z.string().trim().min(1).max(180).regex(/^[a-zA-Z0-9_./:-]+$/)
      .describe("Non-secret public host agent ID or task path, only for working after launch.").optional(),
    model: model.optional(),
    reports: z.record(z.string(), z.number().int().positive())
      .describe("For pass/return, map each worker name to its current reportSeq.").optional(),
    text,
    ack: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("For coordinator ack only, the user message sequence number."),
  })
  .strict();
const steer = z.object({ run: slug, key, to: names, text, channel: channel.optional() }).strict();
const filter = { run: slug, channel: channel.optional(), member: name.optional() };
const after = z.number().int().nonnegative();
const read = z
  .object({
    ...filter,
    after: after.optional(),
    seq: z.number().int().positive().optional(),
    limit: z.number().int().min(1).max(100).optional(),
  })
  .strict();
const list = z
  .object({ offset: z.number().int().nonnegative().optional() })
  .strict();
const show = z.object({ run: slug.optional() }).strict();
const status = z.object({
  run: slug,
  stall_seconds: z.number().int().min(1).max(86400).optional(),
}).strict();
const wait = z.object({
  ...filter, after, timeout_ms: z.number().int().min(100).max(10000).optional(),
}).strict();
export const specs = {
  swarm_status: [
    status,
    "检查团队进度和停滞",
    "Read progress, pending notes, dependencies, and idle time. A stall after 300 seconds without events is a candidate only. Verify the host before contacting members.",
  ],
  swarm_wait: [
    wait,
    "等待新消息",
    "Wait for new messages after a cursor (default 3000 ms, maximum 10000). Returns reason new, timeout or closed. Does not wake a host conversation.",
  ],
  swarm_list: [
    list,
    "任务列表",
    "List your recent Swarm runs, newest first, 30 at a time.",
  ],
  swarm_read: [
    read,
    "读取共享看板",
    "Read an exact post by seq, or ordered posts after a cursor (30 by default). Optionally filter by channel or member. Continue with cursor and the same filters while more.",
  ],
  swarm_show: [
    show,
    "Swarm 看板",
    "Open the live Swarm board in chat. Include the run slug to select a specific task.",
  ],
  swarm_start: [
    start,
    "建立协作任务",
    "Plan groups for this run and register each as a thread. Assign workers matching thread and group IDs, public briefs and a separate verifier. Supply available_models and a unique run slug. Send each worker a directed info post before actual host launch. Include agent_id on first working.",
  ],
  swarm_add: [
    add,
    "添加成员",
    "Assign one member or a batch of members on the board. Launch separately in the host.",
  ],
  swarm_post: [
    post,
    "记录协作进展",
    "Record real public events only. A worker enters the Hive on first direct or group delivery in to. Send individual info briefs before launch. Use working with host agent_id and confirmed model after launch. Workers report to named verifiers. Verify using reports with the exact sequence for each author. Coordinator handles overview, ack, retire, done or cancel. Monitor can report stall. Never include secrets or private reasoning.",
  ],
  swarm_steer: [
    steer,
    "向团队留言",
    "Queue an explicit user instruction on this board. A running coordinator must read and relay it. Does not wake a session.",
  ],
} as const;
export const toolsList = Object.entries(specs).map(
  ([name, [schema, title, description]]) => {
    const inputSchema = z.toJSONSchema(schema, { target: "draft-7" });
    delete inputSchema.$schema;
    const ro = ["swarm_list", "swarm_read", "swarm_show", "swarm_status", "swarm_wait"].includes(name);
    return {
      name,
      title,
      description,
      inputSchema,
      annotations: {
        readOnlyHint: ro,
        destructiveHint: false,
        openWorldHint: false,
        idempotentHint: name !== "swarm_start",
      },
      ...(name === "swarm_show"
        ? {
            _meta: {
              ui: { resourceUri: "ui://swarm/board-v3-2-2" },
              "openai/ui": { entrypoints: [{ type: "thread" }] },
            },
          }
        : {}),
    };
  },
);

type NewActor = z.infer<typeof actor>;
export class InputError extends Error {}
function check(ok: unknown, msg: string): asserts ok {
  if (!ok) throw new InputError(msg);
}
function register(members: Member[], data: NewActor, joined = 1) {
  const taken = ["all", "user", "demo", ...members.map((m) => m.name)];
  check(
    !taken.includes(data.name) && !members.some((m) => m.group === data.name),
    "成员名称重复或与组名冲突",
  );
  check(
    !data.group || (!taken.includes(data.group) && data.group !== data.name),
    "组名与保留名称或成员冲突",
  );
  check(members.length < 50, "单个团队最多支持 50 名成员");
  members.push({
    ...data,
    joined,
    group: data.group || "",
    state: "assigned",
    last: 0,
    note: "",
  });
}
type Threads = NonNullable<Snapshot["threads"]>;
function checkChannel(threads: Threads, value?: string) {
  check(!value || value === "main" || threads.some((t) => t.id === value), "频道不存在");
}
function checkRoster(members: Member[], threads: Threads) {
  const alive = members.filter((m) => m.state !== "retired");
  const checked = new Set<Member>(), stack = new Set<Member>();
  function visit(m: Member) {
    if (checked.has(m)) return;
    check(!stack.has(m), "执行者之间存在循环依赖");
    stack.add(m);
    checkChannel(threads, m.thread);
    if (m.depends_on?.length) {
      check(m.role === "worker", "仅执行者可声明依赖");
      for (const id of new Set(m.depends_on)) {
        const dependency = alive.find((d) => d.name === id && d.role === "worker");
        check(dependency, "依赖必须指向在队执行者");
        visit(dependency);
      }
    }
    stack.delete(m);
    checked.add(m);
  }
  alive.forEach(visit);
}
function needs(s: Snapshot, member: Member) {
  return (member.depends_on ?? []).filter(
    (id) => !s.members.some((m) => m.name === id && m.state === "passed"),
  );
}
function clearReview(m: Member) {
  delete m.checkedBy;
  delete m.reviewers;
  delete m.reportSeq;
}
function invalidate(s: Snapshot, source: string) {
  const changed = new Set([source]);
  // JS Set iteration includes newly appended names, propagating through the DAG.
  for (const id of changed) {
    for (const m of s.members) {
      if (m.depends_on?.includes(id) && ["working", "passed", "review"].includes(m.state)) {
        m.state = "rework";
        delete m.startedSeq;
        clearReview(m);
        changed.add(m.name);
      }
    }
  }
  changed.delete(source);
  return [...changed];
}
type Update = { snapshot: Snapshot; post: Post };
function first(input: z.infer<typeof start>): Update {
  check(input.run !== "demo", "请换一个任务标识");
  const threads = (input.threads ?? []).map((t) => ({ ...t, description: t.description ?? "" }));
  check(new Set(["main", ...threads.map((t) => t.id)]).size === threads.length + 1, "线程 ID 不得重复或使用 main");
  const at = Date.now();
  const members: Member[] = [
    {
      name: "coordinator",
      role: "coordinator",
      model: input.model,
      brief: "分配任务、转达消息、核对验收结果并汇总交付。",
      group: "",
      state: "working",
      last: 1,
      note: input.goal.slice(0, 200),
    },
    {
      name: "monitor",
      role: "monitor",
      brief: "任务停滞时检查阻塞，提醒下一位负责人。",
      group: "",
      state: "waiting",
      last: 0,
      note: "",
    },
  ];
  for (const m of input.members) register(members, m);
  checkRoster(members, threads);
  check(
    members.some((m) => m.role === "worker") &&
      members.some((m) => m.role === "verifier"),
    "至少需要一位执行者和一位独立验收者",
  );
  return {
    snapshot: {
      run: input.run,
      title: input.title,
      goal: input.goal,
      threads,
      overview: input.overview,
      available_models: input.available_models,
      // Legacy snapshots have no policy and may already be awaiting verification.
      launchPolicy: input.available_models ? "bound" : "recorded",
      lastKind: "start",
      members,
      pending: [],
      seq: 1,
      updated: at,
      status: "running",
    },
    post: {
      seq: 1,
      at,
      kind: "start",
      channel: "main",
      from: "coordinator",
      to: ["all"],
      text: input.goal,
    },
  };
}
type Action = Pick<Post, "from" | "to" | "text" | "kind" | "channel" | "reports" | "model" | "agent_id"> & {
  ack?: number;
  members?: NewActor[];
  available_models?: string[];
};
function change(s: Snapshot, action: Action): Update {
  check(s.status === "running", "此任务已结束，请新建任务");
  const { kind, from, text } = action;
  if (action.members) {
    for (const m of action.members) register(s.members, m, s.seq + 1);
    checkRoster(s.members, s.threads ?? []);
  }
  const alive = s.members.filter((m) => m.state !== "retired");
  const sender = alive.find((m) => m.name === from);
  check(sender || kind === "steer", "发件人不存在或已被移除");
  const to = Array.from(new Set(action.to));
  check(
    to.every(
      (n) =>
        n === "all" ||
        n === "user" ||
        alive.some((m) => m.name === n || m.group === n),
    ),
    "收件人不存在或已被移除",
  );
  const recipients = alive.filter((m) => mentioned({ to }, m));
  const seq = s.seq + 1,
    at = Date.now();
  const topic = action.channel ?? sender?.thread ?? "main";
  checkChannel(s.threads ?? [], topic);
  const p: Post = { kind, from, to, text, seq, at, channel: topic };
  if (kind === "steer") {
    check(recipients.length, "请选择在队成员");
    s.pending.push(seq);
  }
  if (sender) {
    const leader = sender.role === "coordinator";
    const wasPassed = sender.state === "passed";
    check(!action.reports || kind === "pass" || kind === "return", "仅验收时提供 reports");
    check(!action.ack || kind === "ack", "仅确认留言时提供 ack");
    check(!action.available_models || (kind === "overview" && leader), "只有协调者可在 overview 更新模型列表");
    check(!(action.agent_id || action.model) || kind === "working", "仅在真实启动后的 working 事件记录代理和模型");
    if (kind === "working" || kind === "report") {
      const missing = needs(s, sender);
      check(!missing.length, "请先验收依赖的任务 " + missing.join(", "));
    }
    switch (kind) {
      case "overview":
        check(leader || sender.role === "narrator", "只有协调者和记录员可更新摘要");
        s.overview = text;
        if (action.available_models) s.available_models = [...new Set(action.available_models)];
        break;
      case "stall":
        check(leader || sender.role === "monitor", "只有协调者或监控者可报告停滞");
        check(s.lastKind !== "stall", "本次停滞已提醒");
        break;
      case "ack":
        check(
          leader && action.ack && s.pending.includes(action.ack),
          "请指定未响应的用户留言序号 ack",
        );
        s.pending = s.pending.filter((i) => i !== action.ack);
        p.text = "#" + action.ack + " · " + text;
        break;
      case "retire":
        check(
          leader &&
            recipients.length === to.length &&
            recipients.every(
              (m) =>
                (m.role === "worker" || m.role === "verifier" || m.role === "narrator") &&
                to.includes(m.name),
            ),
          "仅协调者可以按名称移除执行者或验收者",
        );
        if (s.launchPolicy === "bound") {
          check(recipients.every((m) => m.role !== "worker" || m.state === "passed"),
            "已绑定宿主的任务不能移除未通过验收的执行者，请先重新分派同一职责或取消任务");
        }
        for (const m of recipients) {
          m.state = "retired";
          m.retiredAtSeq = seq;
        }
        checkRoster(s.members, s.threads ?? []);
        for (const m of s.members.filter((x) => x.state === "review")) {
          check(s.members.some((v) => v.role === "verifier" && v.state !== "retired" &&
            (!m.reviewers || m.reviewers.includes(v.name))), "请先移交待验收报告");
        }
        break;
      case "pass":
      case "return":
        check(
          sender.role === "verifier" &&
            recipients.length === to.length &&
            recipients.every(
              (m) =>
                m.role === "worker" &&
                to.includes(m.name) &&
                m.state === "review",
            ),
          "须由验收者逐一点名待验收的执行者",
        );
        if (s.launchPolicy) check(sender.startedSeq, "验收者须先记录 working");
        if (s.launchPolicy === "bound" || sender.agent_id || recipients.some((m) => m.agent_id))
          check(action.reports, "已绑定宿主的验收必须逐一引用 reports");
        if (action.reports) {
          check(Object.keys(action.reports).length === to.length &&
            recipients.every((m) => Object.hasOwn(action.reports!, m.name) &&
              action.reports![m.name] === m.reportSeq), "请引用每位收件人的最新报告序号");
        }
        p.reports = Object.fromEntries(recipients.flatMap((m) => m.reportSeq ? [[m.name, m.reportSeq]] : []));
        for (const m of recipients) {
          check(!m.reviewers || m.reviewers.includes(sender.name), "须由收件验收者复核");
          check(!needs(s, m).length, "请先验收依赖的任务");
          m.state = kind === "pass" ? "passed" : "rework";
          if (kind === "return") delete m.startedSeq;
          m.checkedBy = from;
        }
        sender.state = "waiting";
        break;
      case "report":
        if (s.launchPolicy) {
          check(sender.startedSeq && sender.state !== "passed", "执行者首次提交或返工前须记录 working");
        }
        check(
          sender.role === "worker" &&
            recipients.some((m) => m.role === "verifier"),
          "执行者需向在队验收者提交成果",
        );
        sender.state = "review";
        delete sender.checkedBy;
        sender.reviewers = recipients.filter((m) => m.role === "verifier").map((m) => m.name);
        sender.reportSeq = seq;
        break;
      case "working":
      case "blocked":
      case "waiting":
        if (kind === "working") {
          if (s.launchPolicy === "bound" && (sender.role === "worker" || sender.role === "verifier"))
            check(action.agent_id || sender.agent_id, "请提供宿主实际启动后分配的 agent_id");
        }
        if (
          sender.role === "worker" &&
          kind === "waiting" &&
          ["passed", "review", "rework"].includes(sender.state)
        )
          break;
        sender.state = kind;
        if (kind === "working") sender.startedSeq = seq;
        else if (wasPassed) delete sender.startedSeq;
        clearReview(sender);
        if (action.agent_id) {
          check(!s.members.some((m) => m !== sender && m.agent_id === action.agent_id), "代理 ID 已绑定其他成员");
          if (sender.agent_id && sender.agent_id !== action.agent_id) delete sender.model;
          sender.agent_id = p.agent_id = action.agent_id;
        }
        if (action.model) sender.model = p.model = action.model;
        break;
      case "cancel":
      case "done":
        check(leader, "只有协调者能结束任务");
        if (kind === "done") {
          check(!s.pending.length, "请先处理用户留言，并用 ack 逐条确认");
          const workers = alive.filter((m) => m.role === "worker");
          check(
            workers.length &&
              workers.every((m) => m.state === "passed") &&
              !alive.some(
                (m) =>
                  m.state === "blocked" ||
                  (m.role === "verifier" && m.state === "working"),
              ),
            "仍有工作未验收、正在验收或受阻",
          );
        }
        s.status = kind === "done" ? "done" : "cancelled";
        s.overview = text;
        if (kind === "cancel") {
          s.dismissed = s.pending;
          s.pending = [];
        }
        for (const m of alive) if (m.state !== "passed") m.state = "waiting";
        break;
    }
    if (wasPassed && sender.state !== "passed") {
      const invalidated = invalidate(s, sender.name);
      if (invalidated.length) p.invalidated = invalidated;
    }
    sender.last = seq;
    sender.note = p.text.slice(0, 200);
  }
  s.updated = at;
  s.lastKind = kind;
  s.seq = seq;
  return { snapshot: s, post: p };
}

export function service(db: D1Database, owner: string, origin: string) {
  const url = (run: string) => origin + "/?run=" + encodeURIComponent(run);
  const query = (sql: string, ...values: (string | number)[]) =>
    db.prepare(sql).bind(owner, ...values);
  const last = async (run: string) => {
    const data = await query(
      "SELECT snapshot FROM events WHERE owner=? AND run=? ORDER BY seq DESC LIMIT 1",
      run,
    ).first<string>("snapshot");
    if (!data) throw new InputError("未找到该任务");
    return JSON.parse(data) as Snapshot;
  };
  const recent = async (offset = 0) => {
    const { results } = await query(
      `SELECT e.run,e.seq,e.stamp AS updated,json_extract(e.snapshot,'$.title') AS title,json_extract(e.snapshot,'$.status') AS status
    FROM events e WHERE e.owner=? AND e.seq=(SELECT max(a.seq) FROM events a WHERE a.owner=e.owner AND a.run=e.run)
    ORDER BY e.stamp DESC,e.run LIMIT 31 OFFSET ?`,
      offset,
    ).all<{
      run: string;
      seq: number;
      title: string;
      updated: number;
      status: string;
    }>();
    return {
      runs: results.slice(0, 30).map((r) => ({ ...r, url: url(r.run) })),
      more: results.length > 30,
    };
  };
  async function readRun({ run, after = 0, seq, limit = 30, channel, member }: z.infer<typeof read>) {
    const snapshot = await last(run);
    checkChannel(snapshot.threads ?? [], channel);
    const target = snapshot.members.find((m) => m.name === member);
    check(!member || target, "未找到指定成员");
    const from = Math.max(seq ? seq - 1 : after, (target?.joined ?? 1) - 1);
    const until = Math.min(seq ?? snapshot.seq, target?.retiredAtSeq ?? snapshot.seq, snapshot.seq);
    // Filter in D1 before limiting, so a large quiet channel never needs an unbounded scan in JS.
    const { results } = until <= from ? { results: [] } : await query(
      `SELECT post FROM events WHERE owner=? AND run=? AND seq>? AND seq<=?
        AND (?='' OR coalesce(json_extract(post,'$.channel'),'main')=?)
        AND (?='' OR EXISTS (SELECT 1 FROM json_each(post,'$.to') WHERE value IN ('all',?,?))
          OR EXISTS (SELECT 1 FROM json_each(post,'$.invalidated') WHERE value=?))
        ORDER BY seq LIMIT ?`,
      run, from, until, channel ?? "", channel ?? "", member ?? "", member ?? "", target?.group ?? "", member ?? "", limit + 1,
    ).all<{ post: string }>();
    const posts = results.slice(0, limit).map((r) => JSON.parse(r.post) as Post);
    const more = results.length > limit;
    return {
      ...snapshot,
      url: url(run),
      posts,
      more,
      cursor: more ? posts.at(-1)!.seq : Math.min(seq ?? snapshot.seq, snapshot.seq),
    };
  }
  async function waitFor(a: z.infer<typeof wait>) {
    const deadline = Date.now() + (a.timeout_ms ?? 3000);
    let after = a.after;
    // Sleep outside D1 operations. Bound reads even if the host clock is paused.
    for (let i = 0; ; i++) {
      const board = await readRun({ run: a.run, after, member: a.member, channel: a.channel });
      check(after <= board.seq, "after 超过已有消息序号");
      const { run, cursor, more, posts, status } = board;
      const left = deadline - Date.now();
      if (posts.length || status !== "running" || left <= 0 || i >= 20) {
        const reason = posts.length ? "new" : status !== "running" ? "closed" : "timeout";
        return { run, cursor, more, posts, status, reason };
      }
      after = cursor;
      await new Promise((resolve) => setTimeout(resolve, Math.min(left, 500)));
    }
  }
  async function getStatus({ run, stall_seconds = 300 }: z.infer<typeof status>) {
    const s = await last(run);
    const tasks = s.members.filter((m) => m.role === "worker" && m.state !== "retired");
    const count = (state: Member["state"]) => tasks.filter((m) => m.state === state).length;
    const idle_seconds = Math.max(0, Math.floor((Date.now() - s.updated) / 1000));
    return {
      ...s, url: url(run), idle_seconds, stall_seconds,
      stalled: s.status === "running" && idle_seconds >= stall_seconds && s.lastKind !== "stall",
      progress: {
        total: tasks.length, passed: count("passed"), working: count("working"),
        review: count("review"), blocked: count("blocked"), rework: count("rework"),
        assigned: count("assigned"), waiting: count("waiting"),
      },
      waiting_on: tasks.map((m) => ({ name: m.name, needs: needs(s, m) })).filter((d) => d.needs.length),
      last_seq: s.seq,
    };
  }
  async function append(run: string, key: string, make: () => Promise<Update>) {
    const prior = async () =>
      query(
        "SELECT post FROM events WHERE owner=? AND run=? AND token=?",
        run,
        key,
      ).first<string>("post");
    for (let i = 0; i < 8; i++) {
      const existing = await prior();
      if (existing) {
        check(
          key !== "$start",
          "此任务标识已使用。请先读取原任务，或换一个唯一标识。",
        );
        const priorPost = JSON.parse(existing) as Post;
        return {
          run,
          url: url(run),
          duplicate: true,
          seq: priorPost.seq,
          reportSeq: priorPost.kind === "report" ? priorPost.seq : undefined,
          post: priorPost,
        };
      }
      let updated: Update;
      try {
        updated = await make();
      } catch (err) {
        if (i < 7 && (await prior())) continue;
        throw err;
      }
      const { snapshot: s, post: p } = updated;
      const out = await query(
        "INSERT OR IGNORE INTO events(owner,run,seq,token,stamp,post,snapshot) VALUES(?,?,?,?,?,?,?)",
        run,
        p.seq,
        key,
        p.at,
        JSON.stringify(p),
        JSON.stringify(s),
      ).run();
      if (out.meta.changes)
        return {
          run,
          url: url(run),
          status: s.status,
          seq: p.seq,
          reportSeq: p.kind === "report" ? p.seq : undefined,
          agents_launched: p.kind === "start" || p.kind === "add" ? false : undefined,
          post: p,
          pending: s.pending,
        };
    }
    throw new InputError("看板正在更新，请使用同一 key 重试");
  }
  return async function execute(tool: string, args: unknown) {
    switch (tool) {
      case "swarm_list":
        return recent(list.parse(args).offset);
      case "swarm_read":
        return readRun(read.parse(args));
      case "swarm_status":
        return getStatus(status.parse(args));
      case "swarm_wait":
        return waitFor(wait.parse(args));
      case "swarm_show": {
        const { run } = show.parse(args);
        const history = await recent();
        const selected = run || history.runs[0]?.run;
        return {
          ...history,
          board: selected ? await readRun({ run: selected, limit: 100 }) : null,
        };
      }
      case "swarm_start": {
        const a = start.parse(args);
        return append(a.run, "$start", async () => first(a));
      }
      case "swarm_post": {
        const a = post.parse(args);
        return append(a.run, "event:" + a.key, async () => {
          const snapshot = await last(a.run);
          const updated = change(snapshot, a);
          if (a.agent_id) {
            // The append-only event log already stores all bindings, including retired
            // and superseded IDs. Do not copy that growing history into every snapshot.
            // Repeat the ownership check on every sequence conflict before inserting.
            const conflict = await query(
              `SELECT seq FROM events WHERE owner=? AND run=?
               AND json_extract(post,'$.agent_id')=? AND json_extract(post,'$.from')<>?
               LIMIT 1`,
              a.run, a.agent_id, a.from,
            ).first<number>("seq");
            check(!conflict, "同一任务中代理 ID 已由其他成员使用，不能跨成员复用");
          }
          return updated;
        });
      }
      case "swarm_steer": {
        const a = steer.parse(args);
        return append(a.run, "user:" + a.key, async () =>
          change(await last(a.run), { ...a, kind: "steer", from: "user" }),
        );
      }
      case "swarm_add": {
        const a = add.parse(args);
        check(!!a.member !== !!a.members, "请提供 member 或 members 其中一项");
        const members = a.members ?? [a.member!];
        return append(a.run, "add:" + a.key, async () =>
          change(await last(a.run), {
            from: "coordinator",
            to: members.map((m) => m.name),
            text: a.member?.brief ?? members.map((m) => "@" + m.name + " " + (m.task || m.brief).slice(0, 60)).join("\n"),
            kind: "add",
            members,
          }),
        );
      }
      default:
        throw new InputError("未知的工具");
    }
  };
}
export function explain(error: unknown) {
  if (error instanceof InputError) return error.message;
  if (error instanceof z.ZodError)
    return (
      "参数错误 " +
      error.issues
        .map((i) => i.path.join(".") + " " + i.message)
        .join(" / ")
        .slice(0, 600)
    );
  return "看板暂时无法连接，请稍后重试";
}

