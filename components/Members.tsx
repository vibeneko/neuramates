import { useState } from "react";
import {
  Search,
  ChevronRight,
  X,
  MessagesSquare,
  AtSign,
  ChevronDown,
} from "lucide-react";
import { Tile } from "./Bee";
import { assignRosterAppearance } from "../lib/pixel-palette";
import { role, state, plain, visibleTeam } from "../lib/groups";
import type { Board, Member } from "../lib/types";
export default function Members({
  board: b,
  focus,
  zh,
  onFilter,
  onPost,
  onWrite,
}: {
  board: Board;
  focus: string;
  zh: boolean;
  onFilter: (m: string) => void;
  onPost: (seq: number) => void;
  onWrite: (n: string) => void;
}) {
  const t = (cn: string, en: string) => (zh ? cn : en);
  const [q, set] = useState(""),
    [current, pick] = useState(focus);
  const matches = (m: Member) =>
    [m.name, m.agent_id, m.note, m.model, m.brief, m.thread, m.group, role(m, zh), m.task]
      .join(" ")
      .toLowerCase()
      .includes(q.toLowerCase().replace(/^@/, "").trim());
  const team = visibleTeam(b).filter(matches);
  const appearances = assignRosterAppearance(b.members);
  const retired = team.filter((m) => m.state === "retired");
  const workers = team.filter(
    (m) => m.state !== "retired" && m.role !== "coordinator",
  );
  const active = workers.filter((m) => b.status === "running" && ["working","blocked","review","rework"].includes(m.state));
  const idle = workers.filter((m) => !active.includes(m));
  function row(m: Member) {
    const open = m.name === current;
    return (
      <article key={m.name} className="member">
        <button
          aria-expanded={open}
          className="memberRow"
          onClick={() => pick(open ? "" : m.name)}
        >
          <Tile name={m.name} size={46} appearance={appearances.get(m.name)} />
          <div className="grow">
            <div className="row">
              <b>@{m.name}</b>
              <span className={"memberState " + m.state}>{state(m, zh)}</span>
              <span className="desc crop">{m.task || role(m, zh)}</span>
              <span className="model crop">
                {m.model || t("未记录模型", "Model unreported")}
                {m.last ? " · #" + m.last : ""}
              </span>
            </div>
            <p className="crop">{plain(m.note || m.brief)}</p>
          </div>
        </button>
        {open && (
          <div className="memberDetail surface">
            <div className="row">
              <strong>{role(m, zh)}</strong>
              <span className={m.state}>{state(m, zh)}</span>
            </div>
            <p>{m.brief}</p>
            {m.reportSeq && <button className="text-link" onClick={() => onPost(m.reportSeq!)}>{t("提交报告","Report")} #{m.reportSeq}</button>}
            {m.checkedBy && <p>{t("验收人","Reviewed by")} · @{m.checkedBy}</p>}
            {m.agent_id && <p className="meta">{t("代理标识","Agent ID")} · {m.agent_id}</p>}
            <div className="meta">
              {m.model || t("模型未记录", "Model unreported")}
              {m.thread && " · #" + m.thread}
              {m.group && " · @" + m.group}
            </div>
            {m.depends_on?.length ? (
              <p>
                {t("依赖", "Depends on")}{" "}
                {m.depends_on.map((x) => "@" + x).join(", ")}
              </p>
            ) : null}
            {m.note && (
              <p className="note">
                {plain(b.posts.find((p) => p.seq === m.last)?.text || m.note)}
              </p>
            )}
            <div className="actions">
              <button className="text-link" onClick={() => onFilter(m.name)}>
                <MessagesSquare />
                {t("往来消息", "All messages")}
              </button>
              {m.last > 0 && (
                <button className="text-link" onClick={() => onPost(m.last)}>
                  #{m.last}
                  <ChevronRight />
                </button>
              )}
              {b.status === "running" && m.state !== "retired" && (
                <button className="text-link" onClick={() => onWrite(m.name)}>
                  <AtSign />
                  {t("留言", "Message")}
                </button>
              )}
            </div>
          </div>
        )}
      </article>
    );
  }
  return (
    <div className="members">
      <div className="toolbar">
        <label className="search">
          <Search />
          <input
            aria-label={t("搜索成员", "Search members")}
            type="search"
            placeholder={t("搜索成员", "Search members")}
            value={q}
            onChange={(e) => set(e.target.value)}
          />
          {q && (
            <button aria-label={t("清空", "Clear")} onClick={() => set("")}>
              <X />
            </button>
          )}
        </label>
      </div>
      {b.available_models?.length ? <details className="modelChoice">
        <summary>{t("启动时可用模型","Models at launch")} · {b.available_models.length}</summary>
        <ul>{b.available_models.map(m=><li key={m}>{m}</li>)}</ul>
      </details> : null}
      {team.filter((m) => m.role === "coordinator").map(row)}
      {[active, idle].map((list, i) => list.length > 0 && (
        <section key={i}>
          <h4 className="eyebrow">
            {i === 0 ? t("活跃","Active") : t("待命","Standing by")} <span>{list.length}</span>
          </h4>
          {list.map(row)}
        </section>
      ))}
      {retired.length > 0 && (
        <details open={retired.some((x) => x.name === current) || undefined}>
          <summary className="eyebrow">
            {t("已移除", "Retired")} {retired.length} <ChevronDown />
          </summary>
          {retired.map(row)}
        </details>
      )}
      {!team.length && (
        <div className="empty">
          {t("没有匹配的成员", "No matching members")}
        </div>
      )}
    </div>
  );
}

