import { mentioned, roles, states, type Board, type Member } from "./types";
export function threadsFor(board: Board, zh = true, { includeEmpty = false } = {}) {
  const workers = board.members.filter(
    (m) => m.role === "worker" && m.state !== "retired",
  );
  const known = board.threads || [];
  const ids = [
    ...new Set([
      ...known.map((t) => t.id),
      ...workers.map((m) => m.thread || m.group || m.name),
    ]),
  ];
  return ids
    .map((id) => {
      const members = workers.filter(
        (m) => (m.thread || m.group || m.name) === id,
      );
      const t = known.find((t) => t.id === id);
      const first = members[0];
      return {
        id,
        title:
          t?.title ||
          (first && !first.group && !first.thread
            ? first.task || first.name || (zh ? "未命名任务" : "Untitled task")
            : id),
        description:
          t?.description ||
          members.map((m) => m.task || m.brief || m.name).join(" · "),
        members,
      };
    })
    .filter((t) => includeEmpty || t.members.length > 0);
}
export function visibleTeam(b: Board) {
  return b.members.filter(
    (m) =>
      !(
        m.role === "monitor" &&
        !m.last &&
        m.state === "waiting" &&
        !b.posts.some((p) => p.to.includes(m.name))
      ),
  );
}
export function plain(t: string) {
  return t
    .replace(/^\[(done|stall)\]\s*/i, "")
    .replace(/[`*]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
export function role(m: Member, zh: boolean) {
  return zh
    ? roles[m.role] || m.role
    : m.role.slice(0, 1).toUpperCase() + m.role.slice(1);
}
export function state(m: Member, zh: boolean) {
  return zh
    ? states[m.state] || m.state
    : {
        assigned: "Assigned",
        working: "Working",
        waiting: "Standby",
        review: "In review",
        passed: "Done",
        rework: "Needs changes",
        blocked: "Blocked",
        retired: "Retired",
      }[m.state] || m.state;
}
export const pct = (done: number, n: number) =>
  n ? (100 * done) / n + "%" : "0%";
export const stamp = (n: number, sample: boolean, zh: boolean) =>
  new Date(n).toLocaleTimeString(zh ? "zh-CN" : "en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    ...(sample ? { timeZone: "UTC" } : {}),
  });
// Presentation is derived only from published state and events. Assignment
// alone, or a message from someone else, does not indicate a running agent.
export function activityFor(board: Board, zh: boolean, owner = "") {
  const t = (cn: string, en: string) => (zh ? cn : en);
  const current = board.status === "running";
  const waits = new Map<string, Board["posts"][number]>();
  const recent = board.posts.slice().reverse();
  for (const p of board.posts) {
    if (p.kind === "waiting" || p.kind === "blocked") waits.set(p.from, p);
  }
  const focus = owner && board.members.find(m => m.name === owner && m.state !== "retired");
  const threads = threadsFor(board, zh).map(thread => ({
    ...thread,
    members: !focus ? thread.members : thread.members.filter(m =>
      m.name === owner || (focus.role === "verifier" &&
      (m.checkedBy === owner || m.reviewers?.includes(owner))))
  })).filter(thread => thread.members.length).map((thread) => {
    const tasks = thread.members.map((member) => {
      const waiting = member.state === "blocked" || member.state === "waiting";
      const wait = current && waiting ? waits.get(member.name) : undefined;
      const needs = (member.depends_on || []).filter((name) =>
        board.members.some((m) => m.name === name && m.state !== "passed"),
      );
      const target = wait?.kind === member.state
        ? wait.to.find((to) => to === "coordinator") ||
          wait.to.find((to) => to !== "all" && to !== member.name)
        : undefined;
      const dependency = current && member.state === "assigned" ? needs[0] : undefined;
      const post = recent.find((p) => p.kind !== "start" && p.kind !== "add" &&
        (p.from === member.name || mentioned(p, member)));
      const note = post
        ? (post.from === member.name ? "" : "#" + post.seq + t(" 来自 @", " from @") + post.from + ": ") + plain(post.text)
        : plain(member.note) || t("暂无消息", "No posts yet");
      const report = member.state === "passed" || member.state === "review"
        ? recent.find((p) => p.from === member.name && p.kind === "report" &&
            (!member.reportSeq || member.reportSeq === p.seq))
        : undefined;
      const reviewer = member.state === "review" && current
        ? board.members.find((peer) => peer.role === "verifier" && peer.state !== "retired" &&
            member.reviewers?.includes(peer.name))?.name
        : undefined;
      const who = target || dependency;
      const attention = current && (!!who || member.state === "blocked" || member.state === "rework");
      const status = who
        ? t("等待 @" + who, "Waiting on @" + who)
        : member.state === "review"
          ? reviewer ? t("等待验收 @", "Waiting on @") + reviewer : t("等待验收", "Waiting for review")
          : member.state === "assigned" ? t("未开始", "Not started") : state(member, zh);
      return {
        member, status, attention, who, report,
        note, latest: post?.seq || 0,
        // A worker may wait after submitting or completing work. A new
        // "waiting" post must never override a passed/review snapshot.
        active: current && (member.state === "working" || member.state === "review" || !!target || member.state === "blocked"),
      };
    });
    // Keep unfinished tasks above signed-off work within each thread.
    tasks.sort((a, b) => Number(a.member.state === "passed") - Number(b.member.state === "passed"));
    const complete = tasks.every(({ member }) => member.state === "passed");
    const attention = tasks.find((task) => task.attention);
    const moving = tasks.filter(({ member }) => member.state === "working").sort((a, b) => b.latest - a.latest)[0];
    const review = tasks.find(({ member }) => member.state === "review");
    const waiting = tasks.some(({ member }) => member.state === "waiting");
    const status = board.status === "cancelled" ? t("已取消", "Cancelled")
      : complete ? t("已完成", "Done")
      : attention?.status || (moving || review ? t("进行中", "Moving")
        : waiting ? t("待命", "Standby") : t("未开始", "Not started"));
    const mode = board.status === "cancelled" ? "idle"
      : complete ? "done" : attention ? "attention" : moving || review ? "moving" : "idle";
    return { ...thread, tasks, complete, status, mode, now: current ? moving?.note : undefined };
  });
  const order: Record<string, number> = { attention: 0, moving: 1, idle: 2, done: 3 };
  threads.sort((a, b) => order[a.mode] - order[b.mode]);
  const tasks = threads.flatMap((g) => g.tasks);
  return {
    threads, tasks,
    open: threads.filter((g) => !g.complete).length,
    done: tasks.filter((a) => a.member.state === "passed").length,
    inReview: tasks.filter((a) => current && a.member.state === "review").length,
    active: tasks.filter((a) => a.active).sort((a, b) =>
      Number(a.member.state === "review") - Number(b.member.state === "review") || b.latest - a.latest),
    awaiting: tasks.filter((a) => a.who === "coordinator").length,
  };
}

