import { useEffect, useMemo, useRef, useState } from "react";
import {
  Search,
  ListFilter,
  X,
  ChevronDown,
  Send,
  ArrowRight,
  Check,
  AtSign,
} from "lucide-react";
import type { Board, Post, Member } from "../lib/types";
import { mentioned, labels } from "../lib/types";
import { stamp, threadsFor, visibleTeam, role, state } from "../lib/groups";
import { Tile } from "./Bee";
import { assignRosterAppearance } from "../lib/pixel-palette";

export type Query = {
  name?: string;
  seq?: number;
  thread?: string;
  write?: string;
};
type Props = {
  board: Board;
  zh: boolean;
  q: Query;
  onMember: (name: string) => void;
  onSteer: (args: object) => Promise<void>;
};
function Message({
  p,
  jump,
  zh,
}: {
  p: Post;
  jump: (seq: number) => void;
  zh: boolean;
}) {
  const el = useRef<HTMLDivElement>(null);
  const [expanded, expand] = useState(false),
    [long, mark] = useState(false);
  useEffect(() => {
    if (!el.current) return;
    const check = () => mark((el.current?.scrollHeight || 0) > 109);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el.current);
    return () => observer.disconnect();
  }, [p.text]);
  function inline(s: string) {
    return s
      .split(/(\*\*[^*]+\*\*|`[^`]+`|#\d+\b|\[done\]|\[stall\]|\[R[12]\]|\[裁决\]|\[Decision\])/gi)
      .map((token, i) => {
        if (i % 2 === 0) return token;
        if (token.startsWith("**"))
          return <strong key={i}>{token.slice(2, -2)}</strong>;
        if (token.startsWith("`"))
          return <code key={i}>{token.slice(1, -1)}</code>;
        if (token.startsWith("#"))
          return (
            <button
              key={i}
              className="ref"
              onClick={() => jump(Number(token.slice(1)))}
            >
              {token}
            </button>
          );
        return (
          <span key={i} className="marker">
            {token}
          </span>
        );
      });
  }
  return (
    <div className="message">
      <div ref={el} className={"msgText " + (long && !expanded ? "clamp" : "")}>
        {p.text
          .split("```")
          .map((s, i) =>
            i % 2 ? (
              <pre key={i}>{s.replace(/^[a-z0-9]+\n/i, "").trimEnd()}</pre>
            ) : (
              <span key={i}>{inline(s.replace(/^[-*] /gm, "• "))}</span>
            ),
          )}
      </div>
      {long && (
        <button
          className="expand"
          onClick={() => expand(!expanded)}
          aria-expanded={expanded}
        >
          {expanded ? (zh ? "收起" : "Less") : zh ? "展开全文" : "Read more"}
          <ChevronDown />
        </button>
      )}
    </div>
  );
}
const recipient = (p: Post, m: Member) =>
  mentioned(p, m) || !!p.invalidated?.includes(m.name);
const participant = (p: Post, m: Member) =>
  m.name === p.from || recipient(p, m);
export default function Feed({ board: b, zh, q, onMember, onSteer }: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en);
  const [filter, F] = useState(Boolean(q.name || q.thread)),
    [who, W] = useState(q.name || ""),
    [dir, D] = useState("both"),
    [channel, C] = useState(q.thread || ""),
    [query, Q] = useState(""),
    [kind, K] = useState("");
  const sample = b.run === "__example__",
    live = b.status === "running";
  const [focus, setFocus] = useState(q.seq || 0),
    [follow, H] = useState(live && !q.seq && !q.name && !q.thread);
  const [to, T] = useState(q.write || q.name || "coordinator"),
    [body, B] = useState(""),
    [error, E] = useState(""),
    [busy, P] = useState(false),
    [reply, replyTo] = useState(b.threads?.some(a => a.id === q.thread) ? q.thread : "main");
  const [notice, N] = useState("");
  const box = useRef<HTMLDivElement>(null),
    field = useRef<HTMLTextAreaElement>(null),
    eventKey = useRef("");
  const members = visibleTeam(b),
    named = members.find((m) => m.name === who);
  const threads = threadsFor(b, zh);
  const chooseThread = threads.find((g) => g.id === channel);
  const actual = b.threads || [];
  const channels = [
    { id: "main", title: t("主频道", "Main") },
    ...actual,
    ...threads.filter(
      (g) => g.id !== "main" && !actual.some((a) => a.id === g.id),
    ),
  ];
  const match = query.toLowerCase().trim().replace(/^@/, "");
  const filtered = b.posts.filter((p) => {
    if (who === "user" && p.from !== "user") return false;
    if (
      named &&
      !(
        (dir !== "to" && p.from === who) ||
        (dir !== "from" && recipient(p, named))
      )
    )
      return false;
    if (kind && kind !== p.kind) return false;
    if (
      channel &&
      (p.channel || "main") !== channel &&
      !(
        chooseThread &&
        !actual.some((c) => c.id === channel) &&
        chooseThread.members.some((m) => participant(p, m))
      )
    )
      return false;
    return [
      p.text,
      p.from,
      ...p.to,
      p.channel,
      "#" + p.seq,
      labels[p.kind],
      p.kind,
    ]
      .join(" ")
      .toLowerCase()
      .includes(match);
  });
  const key = "swarm2-seen:" + b.run;
  const [seen] = useState(() => {
    try {
      return sample ? 0 : Number(localStorage.getItem(key) || 0);
    } catch {
      return 0;
    }
  });
  useEffect(() => {
    if (!sample && !who && !channel && !query && !kind) {
      try {
        localStorage.setItem(key, String(b.posts.at(-1)?.seq || 0));
      } catch {}
    }
  }, [b.posts, key, sample, who, channel, query, kind]);
  useEffect(() => {
    if (follow && box.current) {
      box.current.scrollTop = box.current.scrollHeight;
    }
  }, [follow, b.posts.length]);
  useEffect(() => {
    if (q.write) field.current?.focus();
  }, [q.write]);
  useEffect(() => {
    if (!focus) return;
    document
      .getElementById("post-" + focus)
      ?.scrollIntoView({ block: "center" });
  }, [focus, b.posts.length]);
  function reset() {
    Q("");
    C("");
    D("both");
    W("");
    K("");
    N("");
    setFocus(0);
  }
  function jump(seq: number) {
    if (!b.posts.some((p) => p.seq === seq)) {
      N(t("未找到消息", "Post unavailable") + " #" + seq);
      return;
    }
    reset();
    H(false);
    F(false);
    setFocus(seq);
    requestAnimationFrame(() =>
      document
        .getElementById("post-" + seq)
        ?.scrollIntoView({ block: "center", behavior: "smooth" }),
    );
  }
  const submit = async () => {
    if (!body.trim() || busy) return;
    P(true);
    E("");
    try {
      eventKey.current ||= crypto.randomUUID();
      await onSteer({
        run: b.run,
        key: eventKey.current,
        text: body.trim(),
        to: [to],
        channel: reply || "main",
      });
      eventKey.current = "";
      B("");
      reset();
      H(true);
    } catch (e) {
      E((e as Error).message);
    } finally {
      P(false);
    }
  };
  const choices = [
    ...new Set([
      "coordinator",
      "all",
      ...members
        .filter((m) => m.state !== "retired")
        .flatMap((m) => [m.name, m.group])
        .filter(Boolean),
    ]),
  ];
  const appearances = useMemo(() => assignRosterAppearance(b.members), [b.members]);
  return (
    <div className="boardPane">
      <div className="toolbar">
        <label className="search">
          <Search />
          <input
            type="search"
            aria-label={t("搜索消息", "Search")}
            placeholder={t("搜索消息", "Search")}
            value={query}
            onChange={(e) => {
              Q(e.target.value);
              H(false);
              N("");
              setFocus(0);
            }}
          />
          {query && (
            <button aria-label={t("清空", "Clear")} onClick={() => Q("")}>
              <X />
            </button>
          )}
        </label>
        <button
          aria-label={t("筛选消息", "Filters")}
          className={"iconBtn " + (who || channel || kind ? "active" : "")}
          aria-expanded={filter}
          onClick={() => F(!filter)}
        >
          <ListFilter />
        </button>
      </div>
      {filter && (
        <div className="filters">
          <label className="select">
            <select
              aria-label={t("成员筛选", "Member filter")}
              value={who}
              onChange={(e) => {
                W(e.target.value);
                H(false);
                D("both");
              }}
            >
              <option value="">{t("全部成员", "All members")}</option>
              {members.map((m) => (
                <option key={m.name} value={m.name}>
                  @{m.name}
                </option>
              ))}
              {b.posts.some((p) => p.from === "user") && (
                <option value="user">{t("我的留言", "My notes")}</option>
              )}
            </select>
            <ChevronDown />
          </label>
          {named && (
            <label className="select">
              <select
                aria-label={t("方向", "Direction")}
                value={dir}
                onChange={(e) => D(e.target.value)}
              >
                <option value="both">{t("收发", "Both")}</option>
                <option value="from">{t("发出", "Sent")}</option>
                <option value="to">{t("收到", "Received")}</option>
              </select>
              <ChevronDown />
            </label>
          )}
          <label className="select">
            <select
              aria-label={t("选择频道", "Channel")}
              value={channel}
              onChange={(e) => {
                C(e.target.value);
                H(false);
              }}
            >
              <option value="">{t("全部频道", "All channels")}</option>
              {channels.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
            </select>
            <ChevronDown />
          </label>
          <label className="select">
            <select
              aria-label={t("消息类型", "Message type")}
              value={kind}
              onChange={(e) => K(e.target.value)}
            >
              <option value="">{t("所有类型", "All types")}</option>
              {[...new Set(b.posts.map((p) => p.kind))].map((k) => (
                <option key={k} value={k}>
                  {zh ? labels[k] || k : k}
                </option>
              ))}
            </select>
            <ChevronDown />
          </label>
          <button
            className="check-btn"
            aria-pressed={follow}
            onClick={() => H(!follow)}
          >
            <span>{follow && <Check />}</span>
            {t("跟随", "Follow")}
          </button>
          <button className="text-link" onClick={reset}>
            {t("重置", "Reset")}
          </button>
        </div>
      )}
      {named && <button className="conversationHead" onClick={() => onMember(named.name)}>
        <Tile name={named.name} size={27} appearance={appearances.get(named.name)} />
        <span className="grow"><strong className="crop">@{named.name} · {role(named,zh)} · {state(named, zh)}</strong>
          <small className="crop">{named.task || named.brief}</small></span>
        <span>{t("成员详情","Profile")} ›</span>
      </button>}
      {notice && (
        <div className="error">
          {notice}
          <button aria-label="×" onClick={() => N("")}>
            <X />
          </button>
        </div>
      )}
      <div
        className="post-scroll"
        ref={box}
        onWheel={(e) => {
          if (e.deltaY < 0) H(false);
        }}
        onTouchMove={() => H(false)}
      >
        {filtered.map((p) => (
          <div key={p.seq}>
            {seen > 0 && seen + 1 === p.seq && (
              <div className="new-line">{t("新消息", "New")}</div>
            )}
            <article
              className={"post " + (focus === p.seq ? "highlight" : "")}
              id={"post-" + p.seq}
            >
              <button
                disabled={p.from === "user"}
                aria-label={p.from}
                onClick={() => onMember(p.from)}
              >
                <Tile name={p.from} size={28} appearance={appearances.get(p.from)} />
              </button>
              <div className="grow">
                <div className="metaLine">
                  <button
                    className="author"
                    disabled={p.from === "user"}
                    onClick={() => onMember(p.from)}
                  >
                    {p.from === "user" ? t("你", "You") : "@" + p.from}
                  </button>
                  {!!p.to.length && (
                    <>
                      <ArrowRight />
                      <span className="target">
                        {p.to.map((n) => "@" + n).join(", ")}
                      </span>
                    </>
                  )}
                  <time
                    title={
                      sample
                        ? t("示例时间", "Example")
                        : new Date(p.at).toLocaleString()
                    }
                  >
                    #{p.seq} · {stamp(p.at, sample, zh)}
                  </time>
                </div>
                <Message p={p} jump={jump} zh={zh} />
                {p.reports && Object.entries(p.reports).map(([author, seq]) =>
                  <button className="text-link" key={author} onClick={() => jump(seq)}>
                    {p.kind === "pass" ? t("通过","Passed") : t("退回","Returned")} · @{author} #{seq}
                  </button>)}
                {p.kind === "steer" && (
                  <small>
                    {b.pending.includes(p.seq)
                      ? t("待协调者响应", "Pending acknowledgement")
                      : b.dismissed?.includes(p.seq)
                        ? t(
                            "已取消，未处理",
                            "Cancelled without acknowledgement",
                          )
                        : t("已响应", "Acknowledged")}
                  </small>
                )}
                {p.invalidated?.length ? (
                  <small>
                    {t("依赖已变动，需复核", "Recheck dependencies")}{" "}
                    {p.invalidated.join(", ")}
                  </small>
                ) : null}
              </div>
            </article>
          </div>
        ))}
        {!filtered.length && (
          <div className="empty">
            {b.posts.length
              ? t("没有匹配的消息", "No matching posts")
              : t("等待第一条消息…", "Waiting for the first post…")}
            {!!b.posts.length && (
              <button className="text-link" onClick={reset}>
                {t("清除筛选", "Reset filters")}
              </button>
            )}
          </div>
        )}
      </div>
      {live && !sample && (
        <div className="composer">
          <div className="composeBody">
            <div className="composeSettings">
              <label className="select">
                <AtSign />
                <select
                  aria-label={t("收件人", "Recipient")}
                  disabled={busy}
                  value={to}
                  onChange={(e) => {
                    T(e.target.value);
                    eventKey.current = "";
                  }}
                >
                  {choices.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
                <ChevronDown />
              </label>
              {actual.length > 0 && (
                <label className="select">
                  <select
                    aria-label={t("发送到频道", "Send to channel")}
                    disabled={busy}
                    value={reply || "main"}
                    onChange={(e) => {
                      replyTo(e.target.value);
                      eventKey.current = "";
                    }}
                  >
                    <option value="main">#main</option>
                    {actual.map((a) => (
                      <option key={a.id} value={a.id}>
                        #{a.id}
                      </option>
                    ))}
                  </select>
                  <ChevronDown />
                </label>
              )}
            </div>
            <textarea
              ref={field}
              value={body}
              rows={1}
              maxLength={3000}
              disabled={busy}
              placeholder={t("给团队留言…", "Message the team…")}
              aria-label={t("给团队留言", "Message the team")}
              onChange={(e) => {
                B(e.target.value);
                eventKey.current = "";
              }}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") submit();
              }}
            />
            <button
              className="send"
              disabled={busy || !body.trim()}
              aria-label={t("发送", "Send")}
              onClick={submit}
            >
              <Send />
            </button>
          </div>
          <small className={error ? "warn" : ""} role="status">
            {error ||
              (b.pending.length
                ? b.pending.length + t(" 条留言待确认", " pending")
                : t(
                    "由运行中的协调者读取并转达。",
                    "A running coordinator must read and relay your note.",
                  ))}
          </small>
        </div>
      )}
    </div>
  );
}

