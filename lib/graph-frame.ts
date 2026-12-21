import { kinds, type Board, type Member, type Post } from "./types";

// start and add are roster events outside the post API. Of the accepted
// posts, retire also names members for administration, not delivery.
const messageKinds = new Set<string>([...kinds.filter(k => k !== "retire"), "steer"]);

type Link = {
  from: string;
  to: string;
  count: number;
  viaAll: boolean;
  seq: number;
};
export type Frame = {
  last?: Post;
  members: Member[];
  seen: Set<string>;
  introduced: Set<string>;
  passed: Set<string>;
  waiting: Map<string, string[]>;
  edges: Link[];
  active: Set<string>;
  solo: Set<string>;
  broadcasts: number;
  recipients: string[];
  hasUser: boolean;
};

// Whitelist assignment metadata. In particular a worker may have switched
// agents since this frame, so even the current model cannot be copied back.
function initial(m: Member, joined?: number): Member {
  const { name, role, brief, task, color, thread, group, depends_on } = m;
  return {
    name, role, brief, task, color, thread, group, depends_on, joined,
    state: role === "coordinator" ? "working" : role === "monitor" ? "waiting" : "assigned",
    note: "", last: 0,
  };
}

function clearReview(m: Member) {
  delete m.checkedBy;
  delete m.reportSeq;
  delete m.reviewers;
}

/** index counts displayed posts. Only the event sequence determines membership
 * and report identity, including in runs with gaps in their history. */
export function graphFrame(board: Board, index: number, expandAll: boolean): Frame {
  const posts = board.posts;
  const end = Math.min(posts.length, Math.max(0, Math.trunc(index))) || 0;
  const last = end ? posts[end - 1] : undefined;
  const latest = !!last && end === posts.length && !board.more && last.seq === board.seq;
  const seq = last?.seq ?? 0;
  // Old snapshots omit joined. An explicit add still limits who could have
  // received an earlier group message. Initial assignments reserve their seats.
  const added = new Map<string, number>();
  for (const p of posts) {
    if (p.kind === "add") for (const name of p.to) added.set(name, p.seq);
  }
  const roster = new Map<string, Member>();
  const seen = new Set<string>();
  const introduced = new Set<string>();
  for (const m of board.members) {
    if (m.name === "user") continue;
    const joined = m.joined ?? added.get(m.name);
    if ((joined ?? 0) > seq && (added.has(m.name) || joined !== 1)) continue;
    roster.set(m.name, initial(m, joined));
    if (m.role === "coordinator") seen.add(m.name);
  }

  const links = new Map<string, Link>();
  const solo = new Set<string>();
  const directed = new Map<string, string[]>();
  const active = new Set<string>();
  let recipients: string[] = [];
  let broadcasts = 0;
  let closed = latest && board.status !== "running";

  for (let i = 0; i < end; i++) {
    const p = posts[i];
    const { from, to, kind, seq } = p;
    const sender = roster.get(from);
    const all = to.includes("all");
    if (all) broadcasts++;
    if (!to.length) solo.add(from);
    seen.add(from);

    // Explicit/group delivery wins if the same post also targets @all.
    const direct = new Set<string>();
    const targets: Member[] = [];
    for (const m of roster.values()) {
      if (m.name === from || (m.joined ?? 0) > seq || m.state === "retired") continue;
      if (to.includes(m.name) || (m.group && to.includes(m.group))) {
        direct.add(m.name);
        // Hive requires an incoming address, independent of Mentions' broadcast toggle.
        if (m.role === "worker" && messageKinds.has(kind)) introduced.add(m.name);
      }
      if (all || direct.has(m.name)) targets.push(m);
    }
    if (from !== "user" && to.includes("user")) direct.add("user");
    const shown = new Set(direct);
    if (expandAll && all) for (const m of targets) shown.add(m.name);
    if (p === last) {
      recipients = [...shown];
      active.add(from);
    }
    for (const name of shown) {
      seen.add(name);
      if (p === last) active.add(name);
      const key = from + "\0" + name;
      const previous = links.get(key);
      links.set(key, {
        from, to: name, seq, count: (previous?.count ?? 0) + 1,
        viaAll: !direct.has(name) && (previous?.viaAll ?? true),
      });
    }

    if (sender) {
      sender.last = seq;
      sender.note = p.text.slice(0, 200);
      switch (kind) {
        case "report":
          sender.state = "review";
          sender.reportSeq = seq;
          delete sender.checkedBy;
          sender.reviewers = targets.filter(m => m.role === "verifier").map(m => m.name);
          directed.delete(from);
          break;
        case "pass":
        case "return":
          sender.state = "waiting";
          directed.delete(from);
          for (const m of targets) {
            m.state = kind === "pass" ? "passed" : "rework";
            if (kind === "return") delete m.startedSeq;
            m.checkedBy = from;
            directed.delete(m.name);
          }
          break;
        case "working":
        case "blocked":
        case "waiting":
          // A standby post doesn't withdraw a report or change its verdict.
          if (kind === "waiting" && sender.role === "worker" &&
            ["passed", "review", "rework"].includes(sender.state)) break;
          if (sender.state === "passed") delete sender.startedSeq;
          sender.state = kind;
          clearReview(sender);
          if (kind === "working") {
            directed.delete(from);
            sender.startedSeq = seq;
            if (p.agent_id) {
              if (sender.agent_id !== p.agent_id) delete sender.model;
              sender.agent_id = p.agent_id;
            }
            if (p.model) sender.model = p.model;
          } else directed.set(from, [...direct]);
          break;
        case "retire":
          for (const m of targets) m.state = "retired";
          break;
        case "done":
        case "cancel":
          closed = true;
          for (const m of roster.values())
            if (m.state !== "passed" && m.state !== "retired") m.state = "waiting";
          break;
      }
    }
    for (const name of p.invalidated ?? []) {
      const m = roster.get(name);
      if (!m) continue;
      m.state = "rework";
      delete m.startedSeq;
      clearReview(m);
      directed.delete(name);
    }
  }

  const members: Member[] = [];
  const passed = new Set<string>();
  for (const source of board.members) {
    const replayed = roster.get(source.name);
    if (!replayed) continue;
    const m = latest ? source : replayed;
    if (m.state === "retired" || (source.retiredAtSeq ?? Infinity) <= seq ||
        (m.role === "monitor" && !m.last && !replayed.last)) continue;
    members.push(m);
    if (m.state === "passed") passed.add(m.name);
    if (latest && (m.last || m.state === "passed")) seen.add(m.name);
  }
  const live = new Set(members.map(m => m.name));
  if (seen.has("user")) live.add("user");
  for (const set of [seen, introduced, active, solo])
    for (const name of set) if (!live.has(name)) set.delete(name);
  const waiting = new Map<string, string[]>();
  if (!closed && last) {
    for (const m of members) {
      if (passed.has(m.name) || !seen.has(m.name)) continue;
      let names: string[] = [];
      if (m.state === "review") {
        names = m.reviewers ?? roster.get(m.name)?.reviewers ?? [];
      } else if (m.state === "waiting" || m.state === "blocked") {
        names = directed.get(m.name) ?? [];
      }
      if (!names.length) names = (m.depends_on ?? []).filter(n => !passed.has(n));
      const pending = [...new Set(names.filter(n => n !== m.name && live.has(n)))];
      if (pending.length) waiting.set(m.name, pending);
    }
  }
  return {
    last, members, seen, introduced, passed, waiting, solo, active, broadcasts,
    edges: [...links.values()].filter(e => live.has(e.from) && live.has(e.to)),
    recipients: recipients.filter(n => live.has(n)),
    hasUser: seen.has("user"),
  };
}

