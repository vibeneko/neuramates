import { useState, useEffect, useRef, useMemo } from "react";
import {
  ChevronDown,
  Check,
  X,
  Plus,
  Languages,
  Copy,
  RotateCw,
  MessageCircle,
} from "lucide-react";
import { sampleBoard } from "../lib/example";
import { visibleTeam } from "../lib/groups";
import type { Board, Summary } from "../lib/types";
import Overview from "./Overview";
import Feed, { type Query } from "./Feed";
import Members from "./Members";
import Network from "./Network";

const params = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
const demoId = "__example__";
const readLang = () => {
  try {
    return params.has("lang") ? params.get("lang") !== "en" : localStorage.getItem("swarm-lang") === "zh";
  } catch { return false; }
};
const tabKeys = ["overview", "board", "members", "graph"];
export type Responses = {
  swarm_list: Omit<Seed,"board">;
  swarm_show: Seed;
  swarm_read: Board;
  swarm_steer: unknown;
};
async function requestBoard<K extends keyof Responses>(name: K, args: object): Promise<Responses[K]> {
  const response = await fetch("/api/board", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, args }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw new TypeError();
  const json = await response.json() as {error?: string};
  if (!response.ok) throw Error(json.error);
  return json as Responses[K];
}
function Brief({ zh, close, models }: { zh: boolean; close: () => void; models: string[] }) {
  const ref = useRef<HTMLDialogElement>(null);
  const t = (cn: string, en: string) => (zh ? cn : en);
  const [text, set] = useState(
    t(
      "使用 Pixel Guild，先列出所有可选子代理模型。只读检查本项目的构建流程、关键页面和发布文档。根据本次目标与依赖确定工作组，每组登记一个线程。逐人点名派工，并行执行，独立验收，按真实进展更新云端看板并返回链接。",
      "Use Pixel Guild. List all available agent models before launch. Review the build, key pages and release notes without editing the project. Form groups based on the goal and dependencies. Register one thread per group, address each worker individually, run independent work in parallel and verify separately. Update the cloud board with real progress and return its URL.",
    ),
  );
  const [worker, setWorker] = useState("");
  const [verifier, setVerifier] = useState("");
  const [debate, setDebate] = useState(false);
  const instructions = debate ? t(
    "启用 A/B 对抗辩论。两组先独立提交证据，互相质询并回应反例。指派首席对抗审校官 @arch-critic 按消息编号逐项裁决，另设独立验收者复查。按真实进展在看板记录各轮。",
    "Use A/B debate. Collect independent evidence, then cross-examine and respond to counterexamples. Have @arch-critic adjudicate each issue citing post numbers, followed by a separate verifier. Log each actual round on the board."
  ) : "";
  const prompt = [text, instructions, worker && t("执行者模型选用 ", "Use this worker model: ") + worker,
    verifier && t("验收者模型选用 ", "Use this verifier model: ") + verifier].filter(Boolean).join("\n");
  const [copied, C] = useState("");
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      C(t("已复制", "Copied"));
    } catch {
      set(prompt); setDebate(false); setWorker(""); setVerifier(""); requestAnimationFrame(() => ref.current?.querySelector("textarea")?.select());
      C(t("已选中，请手动复制", "Selected, copy manually"));
    }
  }
  return (
    <dialog
      ref={ref}
      onClose={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="modal">
        <div className="row">
          <h2>{t("在 Codex 中发起任务", "Start a task in Codex")}</h2>
          <button
            className="iconBtn"
            aria-label={t("关闭", "Close")}
            onClick={close}
          >
            <X />
          </button>
        </div>
        <p>
          {t(
            "在 Codex 会话选择「Pixel Guild」，发送下方指令。",
            "Select Pixel Guild in your Codex conversation and send the prompt below.",
          )}
        </p>
        <div className="modeChoice" role="group" aria-label={t("协作方式","Workflow")}>
          {[t("并行分工", "Parallel"), t("A/B 对抗辩论","A/B debate")].map((title,i) =>
            <button key={title} aria-pressed={debate === !!i} onClick={() => {setDebate(!!i); C("")}}>{title}</button>)}
        </div>
        {debate && <p>{instructions}</p>}
        {models.length > 0 && <fieldset className="modelChoice">
          <legend>{t("当前任务启动时的模型列表","Model snapshot from this run")}</legend>
          <p>{t("新会话会重新核对可用性。","Availability is checked again before launch.")}</p>
          {[t("执行者","Workers"),t("验收者","Verifier")].map((label,i)=><label key={i}>{label}
            <select value={i ? verifier : worker} onChange={e=>{(i ? setVerifier : setWorker)(e.target.value); C("")}}>
              <option value="">{t("继承当前模型","Inherit session model")}</option>
              {models.map(m=><option key={m}>{m}</option>)}
            </select>
          </label>)}
        </fieldset>}
        <textarea
          value={text}
          onChange={(e) => {
            set(e.target.value);
            C("");
          }}
          rows={5}
          aria-label={t("任务指令", "Task prompt")}
        />
        <p className="hint">
          {t("启动前会先列出当前会话可选模型。请在 Codex 中发送指令，网页不会自行启动代理。","Codex will list available models before launch. Send the prompt in chat to start agents.")}
        </p>
        <button className="primary" onClick={copy} disabled={!text.trim()}>
          {copied ? <Check /> : <Copy />}
          {copied || t("复制任务指令", "Copy task prompt")}
        </button>
      </div>
    </dialog>
  );
}
type Seed = { board: Board | null; runs: Summary[]; more: boolean };
export default function Dashboard({initial, bridge}: {
  initial?: Seed;
  bridge?: typeof requestBoard;
}) {
  const invoke = bridge || requestBoard;
  const offline = !bridge && params.get("preview") === "1";
  const [zh, Z] = useState(readLang);
  const t = (cn: string, en: string) => (zh ? cn : en);
  const [selected, pick] = useState(initial?.board?.run || (offline ? demoId : params.get("run") || ""));
  const [data, store] = useState<Board | null>(initial?.board ?? null);
  const [runs, R] = useState<Summary[]>(initial?.runs || []),
    [more, M] = useState(initial?.more || false);
  const [menu, U] = useState(false),
    [brief, A] = useState(false);
  const [error, E] = useState(""),
    [tick, refresh] = useState(0);
  const [page, P] = useState(
    Math.max(0, tabKeys.indexOf(params.get("tab") || location.hash.slice(1))),
  );
  const [query, Q] = useState<Query>({});
  const [focus, F] = useState("");
  const [remember, reset] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);
  const current = useRef<Board | null>(initial?.board ?? null);
  const sample = useMemo(() => sampleBoard(zh), [zh]);
  const board = selected === demoId ? sample : data;
  const example = board?.run === demoId;
  const [loaded, L] = useState(Boolean(initial) || offline || selected === demoId);
  const offlineError = t(
    "云端连接中断，请检查登录状态并重试。",
    "Check your connection and sign-in, then retry.",
  );
  function changeTab(index: number, opts: Query = {}, member = "") {
    P(index);
    Q(opts);
    F(member);
    reset((n) => n + 1);
    if (!bridge) {
      const url = new URL(location.href);
      url.searchParams.set("tab", tabKeys[index]);
      window.history.replaceState(null, "", url);
    }
  }
  const member = (name: string) => changeTab(2, {}, name);
  const post = (seq: number) => changeTab(1, { seq });
  const team = board ? visibleTeam(board) : [];
  const tabs = [
    t("总览", "Overview"),
    t("消息板", "Board"),
    t("成员", "Members"),
    t("协作图", "Graph"),
  ];
  useEffect(() => {
    document.documentElement.lang = zh ? "zh-CN" : "en";
    document.title =
      (board?.title || (zh ? "云端看板" : "Cloud board")) + " · Swarm";
    const close = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) U(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") U(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [zh, board?.title]);
  async function history(offset = 0) {
    if (offline && selected === demoId) return;
    try {
      const r = await invoke("swarm_list", { offset });
      R((old) => (offset ? [...old, ...r.runs] : r.runs));
      M(r.more);
    } catch (e) {
      E(e instanceof TypeError ? offlineError : (e as Error).message);
    }
  }
  useEffect(() => {
    if (selected === demoId) return;
    let lastList = Date.now();
    let live = true,
      timer: number;
    async function sync(): Promise<void> {
      let delay = 2000;
      try {
        const prev = current.current;
        let next: Board | null;
        if (!prev) {
          const r = await invoke(
            "swarm_show",
            selected ? { run: selected } : {},
          );
          if (!live) return;
          R(r.runs);
          M(r.more);
          next = r.board;
        } else if (!selected && !prev.more && (prev.status !== "running" || Date.now() - lastList > 10000)) {
          const r = await invoke("swarm_list", {});
          if (!live) return;
          lastList = Date.now();
          if (r.runs[0]?.run === prev.run) {
            if (r.runs[0].seq !== prev.seq) {
              current.current = null;
              return await sync();
            }
            next = prev;
            delay = prev.status === "running" ? 2000 : 4500;
          } else {
            current.current = null;
            return await sync();
          }
        } else {
          const r: Board = await invoke("swarm_read", {
            run: prev.run,
            after: prev.posts.at(-1)?.seq || 0,
            limit: 100,
          });
          next = { ...r, posts: [...prev.posts, ...r.posts] };
        }
        if (!live) return;
        if (next) next.posts = next.posts.filter((p) => p.seq > 0);
        if (next?.more) delay = 50;
        if (next && selected && next.status !== "running" && !next.more)
          delay = 0;
        if (
          !prev ||
          prev.run !== next?.run ||
          prev.posts.length !== next?.posts.length ||
          prev.status !== next?.status
        ) {
          current.current = next;
          store(next);
        }
        E("");
        L(true);
      } catch (e) {
        if (live) {
          L(true);
          E(e instanceof TypeError ? offlineError : (e as Error).message);
        }
        delay = 5000;
      }
      if (live && delay) timer = window.setTimeout(sync, delay);
    }
    sync();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [selected, tick, offlineError, invoke]);
  function choose(run: string) {
    U(false);
    current.current = null;
    store(null);
    pick(run);
    E("");
    L(run === demoId);
    changeTab(0);
    refresh((n) => n + 1);
    if (!bridge) {
      const url = new URL(location.href);
      url.searchParams.delete("preview");
      url.searchParams.delete("tab");
      if (run) url.searchParams.set("run", run);
      else url.searchParams.delete("run");
      window.history.replaceState(null, "", url);
    }
  }
  async function send(args: object) {
    try {
      await invoke("swarm_steer", args);
      refresh((n) => n + 1);
    } catch (e) {
      throw Error(e instanceof TypeError ? offlineError : (e as Error).message);
    }
  }
  return (
    <div className="app">
      <header>
        <div className="wrap">
          <div className="top">
            <div ref={menuRef} className="picker">
              <button
                className="pickerButton"
                title={t("切换任务", "Switch task")}
                aria-expanded={menu}
                onClick={() => {
                  if (!menu) history();
                  U(!menu);
                }}
              >
                <span className="crop">
                  {loaded ? board?.title || t("任务记录", "History") : "Swarm"}
                </span>
                <ChevronDown />
              </button>
              {menu && (
                <div className="menu surface">
                  <button onClick={() => {U(false); A(true);}}>
                    <Plus />{t("新建任务", "New task")}
                  </button>
                  <button onClick={() => {
                    U(false);
                    Z(!zh);
                    try {
                      localStorage.setItem("swarm-lang", zh ? "en" : "zh");
                    } catch {}
                  }}>
                    <Languages />{t("English", "中文")}
                  </button>
                  <div className="eyebrow">{t("任务记录", "Task history")}</div>
                  {runs.map((r) => (
                    <button key={r.run} onClick={() => choose(r.run)}>
                      <div className="grow">
                        <b>{r.title}</b>
                        <small>
                          {r.run} ·{" "}
                          {new Date(r.updated).toLocaleDateString(
                            zh ? "zh-CN" : "en-GB",
                          )}
                        </small>
                      </div>
                      {board?.run === r.run && <Check />}
                    </button>
                  ))}
                  {more && (
                    <button onClick={() => history(runs.length)}>
                      {t("加载更多", "Load more")}
                    </button>
                  )}
                  {!offline && (
                    <button onClick={() => choose("")}>
                      {t("跟踪最近的任务", "Follow recent activity")}
                    </button>
                  )}
                  <button onClick={() => choose(demoId)}>
                    {sample.title} · {t("示例", "Demo")}
                    {example && <Check />}
                  </button>

                </div>
              )}
            </div>
            <div className="controls">
              {board?.pending.length ? (
                <button
                  className="notice"
                  title={t("查看留言", "View notes")}
                  onClick={() => post(board.pending[0])}
                >
                  <MessageCircle />
                  {board.pending.length}
                </button>
              ) : null}
              <span className="liveState">
                <i
                  className={
                    "light " +
                    (error
                      ? "blocked"
                      : !loaded || example || board?.status !== "running"
                        ? "idle"
                        : "go")
                  }
                />
                {error
                  ? t("离线", "Offline")
                  : !loaded
                    ? "…"
                    : example
                      ? t("示例", "Demo")
                      : !board ? t("就绪", "Ready") : board.status === "running"
                        ? "Live"
                        : board?.status === "cancelled"
                          ? t("已取消", "Cancelled")
                          : t("已归档", "Archived")}
              </span>
            </div>
          </div>
          <nav aria-label={t("视图", "Views")}>
            {tabs.map((title, i) => (
              <button
                key={i}
                aria-pressed={i === page}
                onClick={() => changeTab(i)}
              >
                {title}
                {loaded && board && i === 1 && <span>{board.seq}</span>}
                {loaded && i === 2 && <span>{team.length}</span>}
              </button>
            ))}
          </nav>
        </div>
      </header>
      {error && (
        <div className="wrap error" role="alert">
          {error}
          <button onClick={() => refresh((n) => n + 1)}>
            <RotateCw />
            {t("重试", "Retry")}
          </button>
        </div>
      )}
      <main className="wrap" key={(board?.run || "none") + remember}>
        {loaded && board ? (
          <>
            {page === 0 && (
              <Overview
                board={board}
                zh={zh}
                onMember={member}
                onFilter={(name, seq) => changeTab(1, { name, seq })}
                onThread={(thread) => changeTab(1, { thread })}
                onPost={post}
              />
            )}
            {page === 1 && (
              <Feed
                board={board}
                zh={zh}
                q={query}
                onMember={member}
                onSteer={send}
              />
            )}
            {page === 2 && (
              <Members
                board={board}
                zh={zh}
                focus={focus}
                onFilter={(name) => changeTab(1, { name })}
                onPost={post}
                onWrite={(write) => changeTab(1, { write })}
              />
            )}
            {page === 3 && (
              <Network board={board} zh={zh} onMember={member} />
            )}
          </>
        ) : (
          <div className="empty">
            {error
              ? t(
                  "请检查登录状态或重新选择任务",
                  "Check your sign-in or switch tasks",
                )
              : loaded ? <button className="text-link" onClick={() => A(true)}>{t("还没有任务，创建第一个 Swarm","No tasks yet. Start a Swarm")}</button> : t("正在读取云端任务…", "Loading cloud activity…")}
          </div>
        )}
      </main>
      {brief && <Brief models={board?.available_models || []} zh={zh} close={() => A(false)} />}
    </div>
  );
}

