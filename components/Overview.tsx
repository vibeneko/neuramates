import { useState, useEffect } from "react";
import {
  ChevronDown,
  ChevronRight,
  Check,
  MessagesSquare,
} from "lucide-react";
import { Bee, Tile } from "./Bee";
import { assignRosterAppearance, type AvatarAppearance } from "../lib/pixel-palette";
import {
  visibleTeam,
  activityFor,
  role,
  state,
  plain,
} from "../lib/groups";
import type { Board, Member } from "../lib/types";
type Props = {
  board: Board;
  zh: boolean;
  onMember: (name: string) => void;
  onThread: (id: string) => void;
  onPost: (p: number) => void;
  onFilter: (name: string, seq?: number) => void;
};
type Task = ReturnType<typeof activityFor>["tasks"][number];
function TaskMark({ task }: { task: Task }) {
  const { member, attention } = task;
  return (
    <span className={"task-mark " + (attention ? "warn" : member.state)}>
      {member.state === "passed" && <Check />}
    </span>
  );
}
type Actions = Pick<Props, "zh" | "onMember" | "onFilter"> & {
  appearances?: Map<string, AvatarAppearance>;
};
function Owner({ member, onMember, appearance }: { member: Member; onMember: Props["onMember"]; appearance?: AvatarAppearance }) {
  return (
    <button className="owner-chip" title={"@" + member.name}
      aria-label={"@" + member.name} onClick={() => onMember(member.name)}>
      <Bee size={16} name={member.name} appearance={appearance} />
      <span className="crop">{member.name}</span>
    </button>
  );
}
function TaskRow({ task, zh, onMember, onFilter, appearances, completed = false }: Actions & {
  task: Task; completed?: boolean;
}) {
  const { member, report, status } = task;
  const seq = report?.seq || member.reportSeq || task.latest || undefined;
  const summary = report ? plain(report.text) : member.reportSeq
    ? (zh ? "验收报告 #" : "Report #") + member.reportSeq : task.note;
  const title = member.task || member.brief || member.name;
  const review = member.state === "review";
  return (
    <div className="taskRow">
      <button className="task-link" title={title + " · " + (completed ? summary : status)}
        onClick={() => onFilter(member.name, seq)}>
        <TaskMark task={task} />
        <span className="grow">
          {completed ? (
            <>
              <strong className="crop">{title}</strong>
              <small className="crop">{summary}</small>
            </>
          ) : (
            <>
              <span className="task-title">{title}</span>
              {task.attention && <small className="warn">{status}</small>}
            </>
          )}
        </span>
        {review && <span className="review-pill" title={status}>{zh ? "待验收" : "In review"}</span>}
      </button>
      <Owner member={member} onMember={onMember} appearance={appearances?.get(member.name)} />
    </div>
  );
}
export function CompletedTasks({ tasks, ...actions }: Actions & { tasks: Task[] }) {
  return (
    <div className="tasks completed-list">
      {tasks.filter((task) => task.member.state === "passed").map((task) => (
        <TaskRow key={task.member.name} task={task} {...actions} completed />
      ))}
    </div>
  );
}

// Store only manual choices. Unseen threads still follow the live waiting state.
function useExpansion(run: string) {
  const key = "swarm:overview:" + run;
  const [choices, set] = useState(() => {
    let entries: [string, boolean][] = [];
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) || "[]");
      if (Array.isArray(saved)) entries = saved.filter((pair) =>
        Array.isArray(pair) && typeof pair[0] === "string" && typeof pair[1] === "boolean");
    } catch { /* Embedded boards may have storage disabled. */ }
    return new Map(entries);
  });
  function change(id: string, open: boolean) {
    const next = new Map(choices).set(id, open);
    set(next);
    try {
      sessionStorage.setItem(key, JSON.stringify([...next]));
    } catch { /* Keep the in-memory selection. */ }
  }
  return { choices, change };
}
export default function Overview(props: Props) {
  return <RunOverview key={props.board.run} {...props} />;
}
function RunOverview({
  board: b,
  zh,
  onMember,
  onThread,
  onPost,
  onFilter,
}: Props) {
  const { choices, change } = useExpansion(b.run);
  const expand = choices.get("completed") ?? false;
  const t = (cn: string, en: string) => (zh ? cn : en);
  const team = visibleTeam(b);
  const appearances = assignRosterAppearance(b.members);
  const chosen = team.find((m) => m.role === "coordinator") || team[0];
  const liveRank = (m: Member) => Number(["working","review","blocked","rework"].includes(m.state));
  const others = team.filter(
    (m) => m.role !== "coordinator" && m.state !== "retired",
  ).sort((a,b) => liveRank(b)-liveRank(a) || a.name.localeCompare(b.name));
  const [filter, select] = useState("");
  const [fullTeam, showTeam] = useState(false);
  const selected = others.find(m => m.name === filter)?.name || "";
  const {threads,tasks,active,done,open,awaiting,inReview} = activityFor(b, zh, selected);
  const collapsed = !fullTeam && others.length > 6;
  const displayed = collapsed ? others.slice(0,5) : others;
  if (collapsed && selected && !displayed.some(m => m.name === selected)) {
    displayed[4] = others.find(m => m.name === selected)!;
  }
  const n = tasks.length;
  const cancelled = b.status === "cancelled";
  const live = b.status === "running";
  const resting = (m: Member) =>
    !live || m.state === "assigned" || m.state === "passed" || m.state === "waiting";
  const [quietSince, setQuietSince] = useState<number | null>(null);
  const quiet = quietSince === b.updated;
  useEffect(() => {
    if (!live) return;
    const delay = b.updated + 300_000 - Date.now();
    const timer = window.setTimeout(() => setQuietSince(b.updated), Math.max(0, delay));
    return () => window.clearTimeout(timer);
  }, [live, b.updated]);
  const lead = team.find((m) => m.role === "coordinator");
  const stuck = live && lead?.state === "blocked";
  const warning = stuck ? t("协调者受阻", "Coordinator blocked")
    : t("已超过 5 分钟没有新消息", "No new posts for 5 minutes");
  const firstAttention = threads.find((g) => g.mode === "attention")?.id;
  const colors = tasks.map(({ member, attention }) => member.state === "passed"
    ? "var(--green)" : attention ? "var(--amber)" : member.state === "review" ? "var(--blue)" : member.state === "working"
      ? "var(--activity)" : "#52525c");
  const segments = colors.map((c, i) =>
    c + " " + (i * 100 / n) + "% " + ((i + 1) * 100 / n) + "%").join(",");
  const [goal, ...rest] = b.goal.split("\n");
  const closing = b.posts.at(-1);
  const report =
    closing && ["done", "cancel"].includes(closing.kind)
      ? closing.text
      : b.overview;
  const summary = plain(
    report ||
      b.posts.find((p) => p.seq === chosen.last)?.text ||
      chosen.note ||
      chosen.brief,
  );
  return (
    <div className="overview">
      <section className="goal surface">
        <div className="eyebrow">{t("任务目标", "Goal")}</div>
        <h2>{goal}</h2>
        {rest.join("").trim() && <p>{rest.join("\n")}</p>}
      </section>
      {live && (quiet || stuck) && (
        <button className="quiet-warning surface" onClick={() => onPost(stuck ? lead.last : b.seq)}>
          <strong>{warning}</strong>
          <span className="crop">{stuck ? lead.note : t("查看最新消息", "View latest post")}</span>
          <ChevronRight />
        </button>
      )}
      {active.length > 0 && (
        <section className="running-list surface">
          <h3><i className="light progressing" />{t("进行中", "Running")} <small>{active.length}</small></h3>
          {active.map((task) => {
            const { member, note, status } = task;
            const title = member.task || member.brief || member.name;
            return (
              <div key={member.name} className="running-task">
                <TaskMark task={task} />
                <button className="running-link"
                  title={title + " · " + status + (note ? " · " + note : "")}
                  onClick={() => onFilter(member.name, task.latest || undefined)}>
                  <strong className="crop">{title}</strong>
                </button>
                <span className="running-owner">
                  {member.state === "review" && (
                    <span className="review-pill" title={status}>{t("待验收", "In review")}</span>
                  )}
                  <Owner member={member} onMember={onMember} appearance={appearances.get(member.name)} />
                </span>
                <small className="crop">
                  {task.attention && <span className="warn">{status} · </span>}
                  {note || status}
                </small>
              </div>
            );
          })}
        </section>
      )}
      {!!n && <section className="progress surface">
        <button className="region" disabled={!done} onClick={() => change("completed", !expand)} aria-expanded={!!done && expand}>
          {done === n ? <span className="task-mark passed total-check"><Check /></span> :
          <span className="count-ring" style={{ background: segments ? "conic-gradient(" + segments + ")" : undefined }} />}
          <span className="task-count">
            {cancelled ? t("任务已取消", "Cancelled") : zh
              ? <>已完成 <b>{done} / {n}</b> 项任务</>
              : <><b>{done}</b> of <b>{n}</b> tasks done</>}
          </span>
          <span className="task-counts">
            {inReview > 0 && (
              <span className="review-count"><i className="light progressing" />{inReview} {t("项待验收", "in review")}</span>
            )}
            {awaiting > 0 && (
              <span className="notice"><i className="light blocked" />{awaiting} {t("项等待 @coordinator", "waiting on @coordinator")}</span>
            )}
            {b.pending.length > 0 && (
              <span className="notice">{b.pending.length} {t("条待响应", "pending")}</span>
            )}
            {live && open > 0 && <span>{open} {t("条未完成线程", open === 1 ? "thread open" : "threads open")}</span>}
          </span>
          {!!done && (expand ? <ChevronDown /> : <ChevronRight />)}
        </button>
        {expand && !!done && <CompletedTasks tasks={tasks} onFilter={onFilter} onMember={onMember} zh={zh} appearances={appearances} />}
      </section>}
      {!!n && <h3>{t("工作线程", "Threads")}</h3>}
      {!n && selected && <button className="surface role-inbox" onClick={() => onFilter(selected)}>
        <MessagesSquare /> @{selected} · {t("往来消息", "All messages")} <ChevronRight />
      </button>}
      <div className="threads">
        {threads.map((g) => {
          const completed = g.tasks.filter((a) => a.member.state === "passed").length;
          const key = "thread:" + g.id;
          const expanded = choices.get(key) ?? (g.id === firstAttention);
          return (
            <section key={g.id} className={"thread thread-" + g.mode}>
              <button
                className="threadButton"
                onClick={() => change(key, !expanded)}
                aria-expanded={expanded}
              >
                <span className="light" />
                <span className="headline">
                  <strong>{g.title}</strong>
                  <small>{g.status}</small>
                </span>
                <span className="numbers">
                  <span className="meter">
                    {g.tasks.slice().reverse().map(({ member, attention }) => (
                      <i key={member.name} className={attention ? "warn" : member.state} />
                    ))}
                  </span>
                  {completed}/{g.tasks.length}
                  {expanded ? <ChevronDown /> : <ChevronRight />}
                </span>
                <span className="thread-description">{g.description}</span>
                {g.now && (
                  <span className="now-line" title={g.now}>
                    <b>{t("当前", "Now")}</b> {g.now}
                  </span>
                )}
              </button>
              {expanded && (
                <div className="tasks">
                  {g.tasks.map((task) => (
                    <TaskRow key={task.member.name} task={task} zh={zh}
                      onFilter={onFilter} onMember={onMember} appearances={appearances} />
                  ))}
                  <button className="thread-messages" title={t("查看线程消息", "View thread messages")}
                    aria-label={t("查看线程消息", "View thread messages")} onClick={() => onThread(g.id)}>
                    <MessagesSquare />
                  </button>
                </div>
              )}
            </section>
          );
        })}
      </div>
      <h3 className="team-label">{t("协作团队", "The team")}</h3>
      <section className="surface focus-team">
        <button className="focus-card" onClick={() => onMember(chosen.name)}>
          <Tile size={72} name={chosen.name} resting={resting(chosen)} crop="compact" appearance={appearances.get(chosen.name)} />
          <div className="grow">
            <div className="headline">
              <strong>{role(chosen, zh)}</strong>
            </div>
            <p className="crop" title={summary}>{summary}</p>
          </div>
        </button>
      </section>
      <div className="team-strip">
        <button
          aria-label={t("全部成员", "All members")}
          aria-pressed={!selected}
          onClick={() => select("")}
        >
          <span className="team-mix">
            {others.slice(0, 3).map((m) => (
              <span className="team-mix-avatar" key={m.name}>
                <Bee size={20} name={m.name} crop="portrait" appearance={appearances.get(m.name)} />
              </span>
            ))}
          </span>
          <span>{t("全部", "All")}</span>
        </button>
        {displayed.map((m) => (
          <button
            key={m.name}
            title={"@" + m.name + " · " + state(m, zh)}
            aria-label={"@" + m.name + " · " + state(m, zh)}
            aria-pressed={m.name === selected}
            onClick={() => select(m.name === selected ? "" : m.name)}
          >
            <span className="team-avatar">
              <Tile name={m.name} resting={resting(m)} appearance={appearances.get(m.name)} />
              {live && m.state === "working" && <i className="light go" />}
              {live && (m.state === "blocked" || m.state === "rework") && <i className="light blocked" />}
              {live && m.state === "review" && <i className="light review" />}
            </span>
            <span>@{m.name}</span>
          </button>
        ))}
        {others.length > 6 && <button className="more-members"
          aria-label={fullTeam ? t("收起成员", "Show fewer members") : t("展开其他成员", "Show more members")}
          aria-expanded={fullTeam} onClick={() => showTeam(!fullTeam)}>
          <span>{fullTeam ? "−" : "+" + (others.length - displayed.length)}</span>
        </button>}
      </div>
    </div>
  );
}

