import { useMemo, type ReactNode } from "react";
import type { Post } from "../lib/types";

// Keep unrecognized Markdown and HTML literal. No element or attribute is
// supplied by the post, including when a URL or an image appears in its text.
function inline(text: string, emphasis = true): ReactNode[] {
  const token = emphasis
    ? /`[^`\n]+`|\*\*[^*\n]+\*\*|(?<!\w)__[^_\n]+__(?!\w)|\*[^*\n]+\*|(?<![\w.+-])@[a-z][\w-]*/gi
    : /`[^`\n]+`|(?<![\w.+-])@[a-z][\w-]*/gi;
  const nodes: ReactNode[] = [];
  let cursor = 0;
  for (const match of text.matchAll(token)) {
    const i = match.index;
    const value = match[0];
    if (i > cursor) nodes.push(text.slice(cursor, i));
    if (value.startsWith("`")) {
      nodes.push(<code key={i}>{value.slice(1, -1)}</code>);
    } else if (value.startsWith("@")) {
      nodes.push(<span key={i} className="sg-mention">{value}</span>);
    } else if (value.startsWith("**") || value.startsWith("__")) {
      nodes.push(<strong key={i}>{inline(value.slice(2, -2), false)}</strong>);
    } else {
      nodes.push(<em key={i}>{inline(value.slice(1, -1), false)}</em>);
    }
    cursor = i + value.length;
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

// A code span or an escaped pipe inside a cell is not a column separator.
function cells(line: string) {
  const raw = line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "");
  const values: string[] = [];
  let cursor = 0;
  for (const match of raw.matchAll(/`[^`]+`|\\\||\|/g)) {
    if (match[0] !== "|") continue;
    values.push(raw.slice(cursor, match.index));
    cursor = match.index + 1;
  }
  values.push(raw.slice(cursor));
  return values.map((value) => value.trim().replaceAll("\\|", "|"));
}

function tableHeader(line: string, divider?: string) {
  if (!line.includes("|") || !divider?.includes("|")) return;
  const columns = cells(divider);
  if (!columns.every((cell) => /^:?-{3,}:?$/.test(cell))) return;
  const heading = cells(line);
  return heading.length === columns.length ? heading : undefined;
}

const fence = /^ {0,3}(`{3,}|~{3,})/;
const item = /^\s*(?:[-*+] |(\d+)[.)] )\s*(.*)$/;
function blocks(text: string) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const result: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const key = i;
    const line = lines[i++];
    if (!line.trim()) continue;

    const marker = line.match(fence)?.[1];
    if (marker) {
      const start = i;
      const end = new RegExp("^ {0,3}" + marker[0] + "{" + marker.length + ",}\\s*$");
      while (i < lines.length && !end.test(lines[i])) i++;
      result.push(<pre key={key}><code>{lines.slice(start, i).join("\n")}</code></pre>);
      if (i < lines.length) i++;
      continue;
    }

    const heading = tableHeader(line, lines[i]);
    if (heading) {
      i++;
      const rows: ReactNode[] = [];
      while (i < lines.length && lines[i].includes("|")) {
        const row = cells(lines[i]);
        if (row.length !== heading.length) break;
        rows.push(<tr key={i}>{row.map((cell, j) => <td key={j}>{inline(cell)}</td>)}</tr>);
        i++;
      }
      result.push(
        <div key={key} className="sg-prompt-table">
          <table>
            <thead><tr>{heading.map((cell, j) => <th key={j}>{inline(cell)}</th>)}</tr></thead>
            <tbody>{rows}</tbody>
          </table>
        </div>,
      );
      continue;
    }

    const first = line.match(item);
    if (first) {
      const entries: ReactNode[] = [];
      let next: RegExpMatchArray | null = first;
      while (next && !!next[1] === !!first[1]) {
        const index = i - 1;
        let content = next[2];
        while (i < lines.length && /^\s+\S/.test(lines[i]) && !item.test(lines[i]) && !fence.test(lines[i])) {
          content += "\n" + lines[i++].trimStart();
        }
        entries.push(<li key={index} value={next[1] ? Number(next[1]) : undefined}>{inline(content)}</li>);
        next = lines[i]?.match(item) ?? null;
        if (next && !!next[1] === !!first[1]) i++;
      }
      result.push(first[1] ? <ol key={key}>{entries}</ol> : <ul key={key}>{entries}</ul>);
      continue;
    }

    while (i < lines.length && lines[i].trim() && !fence.test(lines[i]) &&
      !item.test(lines[i]) && !tableHeader(lines[i], lines[i + 1])) i++;
    result.push(<p key={key}>{inline(lines.slice(key, i).join("\n"))}</p>);
  }
  return result;
}

function sentTime(at: number, zh: boolean) {
  const date = new Date(at);
  if (!Number.isFinite(date.getTime())) return null;
  const clock = date.getHours() + ":" + String(date.getMinutes()).padStart(2, "0");
  const day = date.toDateString() === new Date().toDateString() ? "" :
    date.toLocaleDateString(zh ? "zh-CN" : undefined, { month: "short", day: "numeric" }) + " ";
  return <time dateTime={date.toISOString()}>{day}{clock}</time>;
}

export default function GraphPrompt({ post, zh }: { post: Post; zh: boolean }) {
  const content = useMemo(() => blocks(post.text), [post.text]);
  // Switching frames replaces the scroller, but polling the same post
  // preserves its scroll position and any text the reader selected.
  return (
    <article key={post.seq} className="sg-prompt">
      <div className="sg-prompt-meta">
        <span>
          <strong>{post.from}</strong>
          {post.to.length > 0 && <> <span>→</span> {post.to.map((to) => "@" + to).join(" ")}</>}
        </span>
        {sentTime(post.at, zh)}
      </div>
      <div className="sg-prompt-body">{content}</div>
    </article>
  );
}

