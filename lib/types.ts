export type Role =
  "coordinator" | "worker" | "verifier" | "monitor" | "narrator";
export type State =
  | "working"
  | "waiting"
  | "blocked"
  | "review"
  | "passed"
  | "retired"
  | "assigned"
  | "rework";
export type Member = {
  name: string;
  role: Role;
  group: string;
  model?: string;
  agent_id?: string;
  startedSeq?: number;
  reviewers?: string[];
  brief: string;
  state: State;
  last: number;
  note: string;
  checkedBy?: string;
  thread?: string;
  task?: string;
  color?: string;
  joined?: number;
  retiredAtSeq?: number;
  reportSeq?: number;
  depends_on?: string[];
};
export type Post = {
  seq: number;
  at: number;
  from: string;
  to: string[];
  kind: string;
  text: string;
  channel?: string;
  invalidated?: string[];
  reports?: Record<string, number>;
  agent_id?: string;
  model?: string;
};
export type Summary = {
  run: string;
  title: string;
  status: "running" | "done" | "cancelled";
  seq: number;
  updated: number;
};
export type Snapshot = Summary & {
  goal: string;
  threads?: { id: string; title: string; description: string }[];
  overview?: string;
  members: Member[];
  pending: number[];
  dismissed?: number[];
  lastKind?: string;
  available_models?: string[];
  launchPolicy?: "recorded" | "bound";
};
export type Board = Snapshot & { posts: Post[]; url: string; more: boolean };
export const kinds = [
  "stall",
  "overview",
  "info",
  "working",
  "waiting",
  "blocked",
  "report",
  "return",
  "pass",
  "retire",
  "ack",
  "done",
  "cancel",
] as const;
export const roles = {
  coordinator: "协调者",
  worker: "执行者",
  verifier: "验收者",
  monitor: "监控者",
  narrator: "记录员",
};
export const states = {
  working: "执行中",
  waiting: "待命",
  blocked: "受阻",
  review: "待验收",
  passed: "已通过",
  retired: "已移除",
  assigned: "已分配",
  rework: "需返工",
};
export const labels: Record<string, string> = {
  start: "开始任务",
  overview: "进展摘要",
  stall: "停滞提醒",
  add: "加入成员",
  info: "消息",
  working: "开始执行",
  waiting: "待命",
  blocked: "阻塞",
  report: "提交验收",
  return: "退回修改",
  pass: "验收通过",
  retire: "移除成员",
  ack: "已响应",
  done: "任务完成",
  cancel: "已取消",
  steer: "用户指令",
};
export const statusText = {
  running: "进行中",
  done: "已完成",
  cancelled: "已取消",
};
export function mentioned(
  p: Pick<Post, "to"> & Partial<Pick<Post, "seq">>,
  m: Member,
) {
  if (
    p.seq != null &&
    (p.seq < (m.joined || 0) || p.seq > (m.retiredAtSeq || Infinity))
  )
    return false;
  return p.to.some(
    (v) => v === "all" || v === m.name || (!!m.group && v === m.group),
  );
}

