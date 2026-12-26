import { useId, useRef, useEffect, useState } from "react";
import { SvgBee, SvgWalkerSprite } from "./Bee";
import type { Board } from "../lib/types";
import type { Frame } from "../lib/graph-frame";
import { threadsFor } from "../lib/groups";
import {
  assignRosterAppearance,
  type ActionPose,
  type AvatarAppearance,
} from "../lib/pixel-palette";
import {
  at,
  clipLabel,
  corridorRoute,
  mentionSlots,
  route,
  samplePolyline,
  studioLayout,
  type Anchor,
  type DoorSide,
  type Point,
  type Route,
  type StudioLayout,
  type StudioRoom,
} from "../lib/graph-layout";

type SceneProps = {
  frame: Frame;
  small: boolean;
  zh: boolean;
  onMember?: (name: string) => void;
  lit: boolean;
  duration: number;
  paused: boolean;
  still?: number;
};

type VisualState = "working" | "review" | "blocked" | "rework" | "passed" | "waiting" | "assigned";

type RoomTheme = {
  floor: string;
  plank: string;
  wallTop: string;
  wallBase: string;
  rug: string;
  wall: string;
  trim: string;
  accent: string;
};

const HUB_THEME: RoomTheme = {
  floor: "#241d29",
  plank: "#2c2433",
  wallTop: "#1f1a28",
  wallBase: "#2e2638",
  rug: "#3a2d1d",
  wall: "#3e354d",
  trim: "#f59e0b",
  accent: "#fbbf24",
};

const ROOM_THEMES: readonly RoomTheme[] = [
  { floor: "#1c2430", plank: "#232d3b", wallTop: "#171f2b", wallBase: "#243040", rug: "#223449", wall: "#314154", trim: "#60a5fa", accent: "#93c5fd" },
  { floor: "#1b2722", plank: "#22312a", wallTop: "#16201c", wallBase: "#22332c", rug: "#203b2e", wall: "#2f4a3f", trim: "#34d399", accent: "#6ee7b7" },
  { floor: "#251d30", plank: "#2e253b", wallTop: "#1e1728", wallBase: "#2f243d", rug: "#38284a", wall: "#433457", trim: "#a78bfa", accent: "#c4b5fd" },
  { floor: "#2b211a", plank: "#352920", wallTop: "#231b15", wallBase: "#35281f", rug: "#422f22", wall: "#4c392b", trim: "#f59e0b", accent: "#fcd34d" },
  { floor: "#2a1c24", plank: "#34232d", wallTop: "#22171e", wallBase: "#36232e", rug: "#402433", wall: "#4d2f3f", trim: "#fb7185", accent: "#fda4af" },
  { floor: "#192529", plank: "#202f34", wallTop: "#151f23", wallBase: "#213136", rug: "#203840", wall: "#2e464e", trim: "#22d3ee", accent: "#67e8f9" },
] as const;

const FURN = "/neuramates/furniture";

function handoffLabel(kind: string, zh: boolean): string {
  if (kind === "report") return zh ? "汇报" : "Report";
  if (kind === "pass") return zh ? "通过" : "Pass";
  if (kind === "return") return zh ? "返工" : "Rework";
  if (kind === "blocked") return zh ? "受阻" : "Blocked";
  if (kind === "ack") return zh ? "确认" : "Ack";
  return zh ? "派工" : "Assign";
}

function interactive(name: string, click?: SceneProps["onMember"]) {
  if (!click || name === "user") return {};
  return {
    role: "button",
    tabIndex: 0,
    "aria-label": "@" + name,
    onClick: () => click(name),
    onKeyDown: (e: React.KeyboardEvent<SVGGElement>) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        click(name);
      }
    },
  };
}

function Flight({ line, color, r, scene }: { line: Route; color: string; r: number; scene: SceneProps }) {
  const dot = useRef<SVGCircleElement>(null);
  const progress = useRef(scene.paused ? 0.55 : 0);
  const { duration, paused, still } = scene;
  const { x: ax, y: ay } = line.start;
  const { x: cx, y: cy } = line.c;
  const { x: bx, y: by } = line.end;
  useEffect(() => {
    const el = dot.current;
    if (!el || still != null || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let handle = 0;
    let previous = performance.now();
    const tick = (now: number) => {
      if (!paused) progress.current = Math.min(1, progress.current + Math.max(0, now - previous) / duration);
      previous = now;
      const point = at({ x: ax, y: ay }, { x: cx, y: cy }, { x: bx, y: by }, progress.current);
      el.setAttribute("cx", String(point.x));
      el.setAttribute("cy", String(point.y));
      if (!paused && progress.current < 1) handle = requestAnimationFrame(tick);
    };
    tick(previous);
    return () => cancelAnimationFrame(handle);
  }, [duration, paused, still, ax, ay, cx, cy, bx, by]);
  const p = at(line.start, line.c, line.end, scene.still ?? 0.62);
  if (scene.still != null) return <circle cx={p.x} cy={p.y} r={r} fill={color} />;
  return (
    <g>
      <circle ref={dot} className="sg-flight" cx={ax} cy={ay} r={r} fill={color} stroke="#08080a" strokeWidth={0.8} />
      <circle className="sg-still" cx={p.x} cy={p.y} r={r} fill={color} />
    </g>
  );
}

function marker(id: string, fill: string) {
  return (
    <marker
      id={id}
      viewBox="0 0 8 8"
      markerWidth="7"
      markerHeight="7"
      markerUnits="userSpaceOnUse"
      refX="7"
      refY="4"
      orient="auto"
    >
      <path d="M0 0L8 4L0 8L1.5 4Z" fill={fill} />
    </marker>
  );
}

function breakTitle(text: string, limit: number) {
  const rows: string[] = [];
  let row = "";
  let units = 0;
  for (const ch of text) {
    const n = ch.charCodeAt(0) > 255 ? 1 : 0.55;
    if (units + n > limit) {
      if (rows.length) {
        row = row.slice(0, -1) + "…";
        break;
      }
      rows.push(row);
      row = "";
      units = 0;
    }
    row += ch;
    units += n;
  }
  return [...rows, row];
}

// ---------------------------------------------------------------------------
// Pixel-art props, room decor, depth-layered desks & emotes
// ---------------------------------------------------------------------------

function PixelProp({ kind, x, y, size = 14 }: { kind: string; x: number; y: number; size?: number }) {
  const s = size / 14;
  if (kind === "report") {
    return (
      <g className="nm-prop" transform={`translate(${Math.round(x - 7 * s)} ${Math.round(y - 7 * s)}) scale(${s})`} shapeRendering="crispEdges">
        <rect x="2" y="2" width="10" height="11" fill="#0f172a" />
        <rect x="3" y="3" width="8" height="9" fill="#38bdf8" />
        <rect x="4" y="4" width="6" height="7" fill="#e0f2fe" />
        <rect x="5" y="1" width="4" height="3" fill="#94a3b8" />
        <rect x="5" y="6" width="4" height="1" fill="#0284c7" />
        <rect x="5" y="8" width="3" height="1" fill="#0284c7" />
      </g>
    );
  }
  if (kind === "pass") {
    return (
      <g className="nm-prop" transform={`translate(${Math.round(x - 7 * s)} ${Math.round(y - 7 * s)}) scale(${s})`} shapeRendering="crispEdges">
        <rect x="3" y="1" width="8" height="10" fill="#052e16" />
        <rect x="2" y="2" width="10" height="8" fill="#10b981" />
        <rect x="3" y="3" width="8" height="6" fill="#34d399" />
        <rect x="5" y="5" width="1" height="2" fill="#052e16" />
        <rect x="6" y="6" width="1" height="2" fill="#052e16" />
        <rect x="7" y="4" width="2" height="2" fill="#052e16" />
        <rect x="4" y="10" width="2" height="3" fill="#059669" />
        <rect x="8" y="10" width="2" height="3" fill="#059669" />
      </g>
    );
  }
  if (kind === "return" || kind === "blocked") {
    return (
      <g className="nm-prop" transform={`translate(${Math.round(x - 7 * s)} ${Math.round(y - 7 * s)}) scale(${s})`} shapeRendering="crispEdges">
        <rect x="1" y="3" width="12" height="8" fill="#450a0a" />
        <rect x="2" y="4" width="10" height="6" fill="#f43f5e" />
        <rect x="3" y="5" width="8" height="4" fill="#ffe4e6" />
        <rect x="6" y="5" width="2" height="2" fill="#e11d48" />
        <rect x="6" y="8" width="2" height="1" fill="#e11d48" />
      </g>
    );
  }
  if (kind === "info" || kind === "start" || kind === "steer") {
    return (
      <g className="nm-prop" transform={`translate(${Math.round(x - 7 * s)} ${Math.round(y - 7 * s)}) scale(${s})`} shapeRendering="crispEdges">
        <rect x="1" y="2" width="12" height="3" fill="#92400e" />
        <rect x="2" y="3" width="10" height="8" fill="#fde68a" />
        <rect x="1" y="9" width="12" height="3" fill="#92400e" />
        <rect x="3" y="4" width="8" height="6" fill="#fef3c7" />
        <rect x="6" y="3" width="2" height="8" fill="#3b82f6" />
        <rect x="5" y="6" width="4" height="2" fill="#2563eb" />
      </g>
    );
  }
  return (
    <g className="nm-prop" transform={`translate(${Math.round(x - 7 * s)} ${Math.round(y - 7 * s)}) scale(${s})`} shapeRendering="crispEdges">
      <rect x="1" y="3" width="12" height="8" fill="#27272a" />
      <rect x="2" y="4" width="10" height="6" fill="#f5f5f4" />
      <rect x="3" y="5" width="2" height="1" fill="#a8a29e" />
      <rect x="9" y="5" width="2" height="1" fill="#a8a29e" />
      <rect x="5" y="6" width="4" height="1" fill="#a8a29e" />
      <rect x="6" y="7" width="2" height="1" fill="#f59e0b" />
    </g>
  );
}

function PixelEmote({ state, x, y, resting }: { state: VisualState; x: number; y: number; resting: boolean }) {
  // Position via an outer static <g transform> so inner CSS transform animations
  // (translateY / scale) never overwrite the bubble coordinates.
  if (state === "working") {
    return (
      <g transform={`translate(${Math.round(x)} ${Math.round(y)})`} shapeRendering="crispEdges">
        <g className="nm-bubble nm-bubble-work">
          <rect x="-11" y="-12" width="22" height="12" rx="2" fill="#0f172a" stroke="#38bdf8" strokeWidth="1" />
          <rect x="-2" y="0" width="4" height="2" fill="#38bdf8" />
          <rect className="nm-dot-1" x="-7" y="-8" width="3" height="3" fill="#38bdf8" />
          <rect className="nm-dot-2" x="-1.5" y="-8" width="3" height="3" fill="#34d399" />
          <rect className="nm-dot-3" x="4" y="-8" width="3" height="3" fill="#fbbf24" />
        </g>
      </g>
    );
  }
  if (state === "review") {
    return (
      <g transform={`translate(${Math.round(x)} ${Math.round(y)})`} shapeRendering="crispEdges">
        <g className="nm-bubble nm-bubble-review">
          <rect x="-9" y="-12" width="18" height="12" rx="2" fill="#172554" stroke="#818cf8" strokeWidth="1" />
          <rect x="-2" y="0" width="4" height="2" fill="#818cf8" />
          <rect x="-4" y="-10" width="8" height="8" fill="#e0e7ff" />
          <rect x="-2" y="-8" width="4" height="1" fill="#4f46e5" />
          <rect x="-2" y="-5" width="3" height="1" fill="#4f46e5" />
        </g>
      </g>
    );
  }
  if (state === "blocked" || state === "rework") {
    return (
      <g transform={`translate(${Math.round(x)} ${Math.round(y)})`} shapeRendering="crispEdges">
        <g className="nm-bubble nm-bubble-alert">
          <rect x="-8" y="-13" width="16" height="13" rx="2" fill="#450a0a" stroke="#f43f5e" strokeWidth="1" />
          <rect x="-2" y="0" width="4" height="2" fill="#f43f5e" />
          <rect x="-1" y="-10" width="2" height="5" fill="#fecdd3" />
          <rect x="-1" y="-3" width="2" height="2" fill="#fecdd3" />
        </g>
      </g>
    );
  }
  if (state === "passed") {
    return (
      <g transform={`translate(${Math.round(x)} ${Math.round(y)})`} shapeRendering="crispEdges">
        <g className="nm-bubble nm-bubble-pass">
          <rect x="-8" y="-12" width="16" height="12" rx="2" fill="#052e16" stroke="#34d399" strokeWidth="1" />
          <rect x="-3.5" y="-6" width="2" height="2" fill="#6ee7b7" />
          <rect x="-1.5" y="-4" width="2" height="2" fill="#6ee7b7" />
          <rect x="0.5" y="-8" width="2.5" height="4.5" fill="#6ee7b7" />
        </g>
      </g>
    );
  }
  if (resting) {
    return (
      <g transform={`translate(${Math.round(x + 14)} ${Math.round(y + 4)})`} shapeRendering="crispEdges">
        <g className="nm-bubble nm-bubble-zzz">
          <text fontSize="9" fontWeight="700" fill="#8b8ba0" fontFamily="monospace">z</text>
          <text x="6" y="-6" fontSize="7" fontWeight="700" fill="#66667a" fontFamily="monospace">z</text>
        </g>
      </g>
    );
  }
  return null;
}

function DoorThreshold({ room, side, color }: { room: StudioRoom; side: DoorSide; color: string }) {
  const dw = 36;
  if (side === "top") {
    return (
      <g shapeRendering="crispEdges">
        <rect x={room.cx - dw / 2} y={room.y - 2} width={dw} height={7} fill="#181622" />
        <rect x={room.cx - dw / 2 + 2} y={room.y} width={dw - 4} height={3} fill={color} opacity={0.55} />
      </g>
    );
  }
  if (side === "bottom") {
    return (
      <g shapeRendering="crispEdges">
        <rect x={room.cx - dw / 2} y={room.y + room.h - 5} width={dw} height={7} fill="#181622" />
        <rect x={room.cx - dw / 2 + 2} y={room.y + room.h - 3} width={dw - 4} height={3} fill={color} opacity={0.55} />
      </g>
    );
  }
  if (side === "left") {
    return (
      <g shapeRendering="crispEdges">
        <rect x={room.x - 2} y={room.cy - dw / 2} width={7} height={dw} fill="#181622" />
        <rect x={room.x} y={room.cy - dw / 2 + 2} width={3} height={dw - 4} fill={color} opacity={0.55} />
      </g>
    );
  }
  return (
    <g shapeRendering="crispEdges">
      <rect x={room.x + room.w - 5} y={room.cy - dw / 2} width={7} height={dw} fill="#181622" />
      <rect x={room.x + room.w - 3} y={room.cy - dw / 2 + 2} width={3} height={dw - 4} fill={color} opacity={0.55} />
    </g>
  );
}

// Crisp golden pixel RPG floor selection corner brackets (shown only on hover/focus)
function PixelSelectBracket({ w, h }: { w: number; h: number }) {
  const hw = w / 2;
  const hh = h / 2;
  const len = 7;
  return (
    <g className="nm-select-ring" shapeRendering="crispEdges" fill="none" stroke="#fde047" strokeWidth="2">
      <path d={`M${-hw} ${-hh + len} V${-hh} H${-hw + len}`} />
      <path d={`M${hw - len} ${-hh} H${hw} V${-hh + len}`} />
      <path d={`M${-hw} ${hh - len} V${hh} H${-hw + len}`} />
      <path d={`M${hw - len} ${hh} H${hw} V${hh - len}`} />
    </g>
  );
}

function RoomBackWallDecor({ room }: { room: StudioRoom }) {
  const topY = room.y + 39;
  const px = { imageRendering: "pixelated" as const };
  if (room.isHub) {
    return (
      <g className="nm-room-decor" pointerEvents="none">
        <image href={`${FURN}/bookshelf.webp`} x={room.x + 14} y={topY - 2} width={34} height={44} style={px} />
        <image href={`${FURN}/window.webp`} x={room.cx - 32} y={topY + 2} width={64} height={42} style={px} />
        <image href={`${FURN}/whiteboard.webp`} x={room.x + room.w - 64} y={topY + 4} width={50} height={32} style={px} />
        <image href={`${FURN}/plant.webp`} x={room.x + 12} y={room.y + room.h - 38} width={26} height={32} style={px} />
        <image href={`${FURN}/plant.webp`} x={room.x + room.w - 38} y={room.y + room.h - 38} width={26} height={32} style={px} />
      </g>
    );
  }
  const variant = ((room.themeIndex % 4) + 4) % 4;
  if (variant === 0) {
    return (
      <g className="nm-room-decor" pointerEvents="none">
        <image href={`${FURN}/whiteboard.webp`} x={room.x + 16} y={topY + 4} width={52} height={32} style={px} />
        <image href={`${FURN}/window.webp`} x={room.cx - 24} y={topY + 2} width={54} height={35} style={px} />
        <image href={`${FURN}/server-rack.webp`} x={room.x + room.w - 44} y={topY - 2} width={28} height={42} style={px} />
        <image href={`${FURN}/plant.webp`} x={room.x + room.w - 34} y={room.y + room.h - 36} width={24} height={30} style={px} />
      </g>
    );
  }
  if (variant === 1) {
    return (
      <g className="nm-room-decor" pointerEvents="none">
        <image href={`${FURN}/bookshelf.webp`} x={room.x + 14} y={topY - 2} width={34} height={44} style={px} />
        <image href={`${FURN}/window.webp`} x={room.cx - 26} y={topY + 2} width={56} height={36} style={px} />
        <image href={`${FURN}/coffee-bar.webp`} x={room.x + room.w - 58} y={topY + 6} width={44} height={38} style={px} />
        <image href={`${FURN}/plant.webp`} x={room.x + 12} y={room.y + room.h - 36} width={24} height={30} style={px} />
      </g>
    );
  }
  if (variant === 2) {
    return (
      <g className="nm-room-decor" pointerEvents="none">
        <image href={`${FURN}/server-rack.webp`} x={room.x + 14} y={topY - 2} width={28} height={42} style={px} />
        <image href={`${FURN}/whiteboard.webp`} x={room.cx - 28} y={topY + 4} width={56} height={35} style={px} />
        <image href={`${FURN}/bookshelf.webp`} x={room.x + room.w - 46} y={topY - 2} width={32} height={42} style={px} />
        <image href={`${FURN}/plant.webp`} x={room.x + room.w - 34} y={room.y + room.h - 36} width={24} height={30} style={px} />
      </g>
    );
  }
  return (
    <g className="nm-room-decor" pointerEvents="none">
      <image href={`${FURN}/coffee-bar.webp`} x={room.x + 14} y={topY + 6} width={44} height={38} style={px} />
      <image href={`${FURN}/window.webp`} x={room.cx - 24} y={topY + 2} width={54} height={35} style={px} />
      <image href={`${FURN}/whiteboard.webp`} x={room.x + room.w - 64} y={topY + 4} width={50} height={32} style={px} />
      <image href={`${FURN}/plant.webp`} x={room.x + 12} y={room.y + room.h - 36} width={24} height={30} style={px} />
    </g>
  );
}

// Foreground pixel desk drawn cleanly in front of lower waist + live screen status glow
function ForegroundDesk({
  x,
  y,
  state,
  isHub,
  compact,
}: {
  x: number;
  y: number;
  state: VisualState;
  isHub?: boolean;
  compact?: boolean;
}) {
  const dw = isHub ? 108 : compact ? 50 : 66;
  const dh = isHub ? 49 : compact ? 32 : 42;
  const deskX = Math.round(x - dw / 2);
  const deskY = Math.round(y - (isHub ? 11 : compact ? 7 : 9));
  return (
    <g className={`nm-desk nm-desk-${state}`} pointerEvents="none">
      <image
        href={`${FURN}/${isHub ? "hub-desk" : "desk"}.webp`}
        x={deskX}
        y={deskY}
        width={dw}
        height={dh}
        style={{ imageRendering: "pixelated" }}
      />
      {/* Live animated screen overlays */}
      {isHub ? (
        <g shapeRendering="crispEdges">
          <rect
            className="nm-screen-code"
            x={deskX + Math.round(dw * 0.11)}
            y={deskY + Math.round(dh * 0.13)}
            width={Math.round(dw * 0.12)}
            height={2}
            fill={state === "working" ? "#38bdf8" : state === "blocked" ? "#f43f5e" : "#34d399"}
          />
          <rect
            className="nm-screen-code nm-delay-1"
            x={deskX + Math.round(dw * 0.75)}
            y={deskY + Math.round(dh * 0.13)}
            width={Math.round(dw * 0.11)}
            height={2}
            fill={state === "working" ? "#34d399" : "#fbbf24"}
          />
        </g>
      ) : (
        <g shapeRendering="crispEdges">
          {state === "working" && (
            <>
              <rect
                className="nm-screen-code"
                x={deskX + Math.round(dw * 0.68)}
                y={deskY + Math.round(dh * 0.12)}
                width={Math.round(dw * 0.14)}
                height={1.8}
                fill="#38bdf8"
              />
              <rect
                className="nm-screen-code nm-delay-1"
                x={deskX + Math.round(dw * 0.68)}
                y={deskY + Math.round(dh * 0.19)}
                width={Math.round(dw * 0.18)}
                height={1.8}
                fill="#34d399"
              />
              <rect className="nm-spark" x={deskX + Math.round(dw * 0.34)} y={deskY + Math.round(dh * 0.34)} width={2.5} height={2.5} fill="#fde047" />
              <rect className="nm-spark nm-delay-1" x={deskX + Math.round(dw * 0.56)} y={deskY + Math.round(dh * 0.30)} width={2.5} height={2.5} fill="#38bdf8" />
            </>
          )}
          {(state === "blocked" || state === "rework") && (
            <rect
              className="nm-screen-alert"
              x={deskX + Math.round(dw * 0.66)}
              y={deskY + Math.round(dh * 0.08)}
              width={Math.round(dw * 0.22)}
              height={Math.round(dh * 0.22)}
              fill="#ef4444"
              opacity={0.75}
            />
          )}
          {state === "passed" && (
            <g transform={`translate(${deskX + Math.round(dw * 0.72)} ${deskY + Math.round(dh * 0.11)})`}>
              <rect x="0" y="0" width={Math.round(dw * 0.16)} height={Math.round(dh * 0.17)} fill="#052e16" />
              <rect x="2" y="4" width="2" height="2" fill="#6ee7b7" />
              <rect x="4" y="6" width="2" height="2" fill="#6ee7b7" />
              <rect x="6" y="2" width="2" height="4" fill="#6ee7b7" />
            </g>
          )}
        </g>
      )}
    </g>
  );
}

// ---------------------------------------------------------------------------
// Walking handoff choreography engine (walk1 / walk2 / handoff1)
// ---------------------------------------------------------------------------

function HandoffWalk({
  senderName,
  senderAppearance,
  recipientName,
  recipientPos,
  handoffRoute,
  kind,
  zh,
  scene,
}: {
  senderName: string;
  senderAppearance?: AvatarAppearance;
  recipientName: string;
  recipientPos: Point;
  handoffRoute: { points: Point[]; path: string; length: number; meetingPoint: Point };
  kind: string;
  zh: boolean;
  scene: SceneProps;
}) {
  const actorRef = useRef<SVGGElement>(null);
  const flipRef = useRef<SVGGElement>(null);
  const walk1Ref = useRef<SVGGElement>(null);
  const walk2Ref = useRef<SVGGElement>(null);
  const handoffRef = useRef<SVGGElement>(null);
  const propRef = useRef<SVGGElement>(null);
  const burstRef = useRef<SVGGElement>(null);
  const pillRef = useRef<SVGGElement>(null);
  const dustRef = useRef<SVGRectElement>(null);
  const progressRef = useRef(0.54);

  const { duration, paused, still } = scene;
  const spriteH = 56;
  const staticMode = still != null || paused;
  const points = handoffRoute.points;
  const meet = handoffRoute.meetingPoint;

  const setPoseLayer = (which: "walk1" | "walk2" | "handoff1") => {
    if (walk1Ref.current) walk1Ref.current.style.display = which === "walk1" ? "inline" : "none";
    if (walk2Ref.current) walk2Ref.current.style.display = which === "walk2" ? "inline" : "none";
    if (handoffRef.current) handoffRef.current.style.display = which === "handoff1" ? "inline" : "none";
  };

  const applyPhase = (p: number) => {
    const actorEl = actorRef.current;
    if (!actorEl) return;
    let x = meet.x;
    let y = meet.y;
    let hop = 0;
    let facingLeft = recipientPos.x < meet.x;
    let propX = 0;
    let propY = -20;
    let showProp = false;
    let showBurst = false;
    let showPill = false;
    let showDust = false;
    let activePose: "walk1" | "walk2" | "handoff1" = "handoff1";

    if (p < 0.42) {
      const sample = samplePolyline(points, p / 0.42);
      x = sample.x;
      y = sample.y;
      hop = Math.abs(Math.sin(sample.dist * 0.22)) * 2.5;
      facingLeft = sample.dx < -0.5;
      activePose = Math.floor(sample.dist / 14) % 2 === 0 ? "walk1" : "walk2";
      propX = facingLeft ? -18 : 18;
      propY = -20 - hop * 0.4;
      showProp = true;
      showDust = true;
    } else if (p < 0.68) {
      const exchangeT = (p - 0.42) / 0.26;
      x = meet.x;
      y = meet.y;
      hop = Math.sin(exchangeT * Math.PI) * 1.5;
      facingLeft = recipientPos.x < meet.x;
      activePose = "handoff1";
      // Arc prop cleanly between sender and recipient during exchange
      const startX = meet.x + (facingLeft ? -16 : 16);
      const startY = meet.y - 20;
      const endX = recipientPos.x;
      const endY = recipientPos.y - 18;
      propX = startX + (endX - startX) * exchangeT - x;
      propY = startY + (endY - startY) * exchangeT - Math.sin(exchangeT * Math.PI) * 14 - y;
      showProp = true;
      showBurst = exchangeT > 0.22;
      showPill = true;
    } else if (p < 0.96) {
      const sample = samplePolyline([...points].reverse(), (p - 0.68) / 0.28);
      x = sample.x;
      y = sample.y;
      hop = Math.abs(Math.sin(sample.dist * 0.22)) * 2.5;
      facingLeft = sample.dx < -0.5;
      activePose = Math.floor(sample.dist / 14) % 2 === 0 ? "walk1" : "walk2";
      showDust = true;
    } else {
      const home = points[0] ?? meet;
      x = home.x;
      y = home.y;
      activePose = "handoff1";
    }

    setPoseLayer(activePose);
    actorEl.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    if (flipRef.current) {
      flipRef.current.setAttribute(
        "transform",
        `translate(0 ${(-hop).toFixed(1)}) scale(${facingLeft ? -1 : 1} 1)`,
      );
    }
    if (propRef.current) {
      propRef.current.style.opacity = showProp ? "1" : "0";
      propRef.current.setAttribute("transform", `translate(${propX.toFixed(1)} ${propY.toFixed(1)})`);
    }
    if (burstRef.current) {
      burstRef.current.style.opacity = showBurst ? "1" : "0";
    }
    if (pillRef.current) {
      pillRef.current.style.opacity = showPill ? "1" : "0";
    }
    if (dustRef.current) {
      dustRef.current.style.opacity = showDust ? "0.7" : "0";
      dustRef.current.setAttribute("x", String(facingLeft ? 12 : -16));
    }
  };

  useEffect(() => {
    const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (staticMode || reduced) {
      applyPhase(0.54);
      return;
    }
    progressRef.current = 0;
    applyPhase(0);
    let handle = 0;
    let prev = performance.now();
    const tick = (now: number) => {
      progressRef.current = Math.min(1, progressRef.current + Math.max(0, now - prev) / duration);
      prev = now;
      applyPhase(progressRef.current);
      if (progressRef.current < 1) handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [duration, staticMode, still, handoffRoute.path, recipientPos.x, recipientPos.y]);

  const initialFacingLeft = recipientPos.x < meet.x;
  const initPropX = initialFacingLeft ? -14 : 14;
  const burstX = (meet.x + recipientPos.x) / 2;
  const burstY = (meet.y + recipientPos.y) / 2 - 20;
  const badge = handoffLabel(kind, zh);

  return (
    <g className="nm-handoff-group">
      <title>{"@" + senderName + " → @" + recipientName}</title>
      <path
        d={handoffRoute.path}
        fill="none"
        stroke="#6c99de"
        opacity={0.85}
        strokeWidth={2}
        strokeDasharray="4 5"
        className="sg-send"
      />
      {/* Burst sparkle ring at handoff exchange point */}
      <g transform={`translate(${Math.round(burstX)} ${Math.round(burstY)})`} shapeRendering="crispEdges">
        <g ref={burstRef} className="nm-handoff-burst">
          <circle r="15" fill="none" stroke="#fde047" strokeWidth="1.5" opacity="0.9" />
          <rect x="-14" y="-1" width="3" height="2" fill="#fde047" />
          <rect x="11" y="-1" width="3" height="2" fill="#fde047" />
          <rect x="-1" y="-14" width="2" height="3" fill="#38bdf8" />
          <rect x="-1" y="11" width="2" height="3" fill="#38bdf8" />
        </g>
      </g>
      {/* Walking / presenting character overlay */}
      <g ref={actorRef} className="nm-handoff-actor" transform={`translate(${meet.x} ${meet.y})`}>
        <ellipse cx="0" cy="6" rx="14" ry="4.2" fill="#000" opacity="0.48" />
        <rect ref={dustRef} x={initialFacingLeft ? 12 : -16} y="2" width="4" height="3" fill="#d4d4d8" opacity="0" shapeRendering="crispEdges" />
        <g ref={flipRef} transform={`translate(0 0) scale(${initialFacingLeft ? -1 : 1} 1)`}>
          <g transform={`translate(${-spriteH / 2} ${-Math.round((spriteH * 122) / 128) + 6})`}>
            <g ref={walk1Ref} style={{ display: "none" }}>
              <SvgWalkerSprite name={senderName} height={spriteH} appearance={senderAppearance} pose="walk1" />
            </g>
            <g ref={walk2Ref} style={{ display: "none" }}>
              <SvgWalkerSprite name={senderName} height={spriteH} appearance={senderAppearance} pose="walk2" />
            </g>
            <g ref={handoffRef} style={{ display: "inline" }}>
              <SvgWalkerSprite name={senderName} height={spriteH} appearance={senderAppearance} pose="handoff1" />
            </g>
          </g>
        </g>
        <g ref={propRef} transform={`translate(${initPropX} -20)`}>
          <PixelProp kind={kind} x={0} y={0} size={16} />
        </g>
      </g>
      {/* Compact pixel action pill above exchange */}
      <g ref={pillRef} className="nm-handoff-pill" transform={`translate(${Math.round(burstX)} ${Math.round(Math.min(meet.y, recipientPos.y) - spriteH - 4)})`}>
        <rect x="-18" y="-12" width="36" height="15" rx="3" fill="#0f172a" stroke="#fbbf24" strokeWidth="1" />
        <text y="-2" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#fef08a">{badge}</text>
      </g>
    </g>
  );
}

function HandoffCourier({
  senderName,
  recipientName,
  handoffRoute,
  kind,
  scene,
}: {
  senderName: string;
  recipientName: string;
  handoffRoute: { points: Point[]; path: string; length: number; meetingPoint: Point };
  kind: string;
  scene: SceneProps;
}) {
  const carrierRef = useRef<SVGGElement>(null);
  const progressRef = useRef(0.62);
  const { duration, paused, still } = scene;
  const staticMode = still != null || paused;

  useEffect(() => {
    const el = carrierRef.current;
    if (!el) return;
    const place = (p: number) => {
      const sample = samplePolyline(handoffRoute.points, p);
      const bob = Math.abs(Math.sin(sample.dist * 0.2)) * 4;
      el.setAttribute("transform", `translate(${sample.x.toFixed(1)} ${(sample.y - 12 - bob).toFixed(1)})`);
    };
    const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (staticMode || reduced) {
      place(still ?? 0.65);
      return;
    }
    progressRef.current = 0;
    place(0);
    let handle = 0;
    let prev = performance.now();
    const tick = (now: number) => {
      progressRef.current = Math.min(1, progressRef.current + Math.max(0, now - prev) / (duration * 0.78));
      prev = now;
      place(progressRef.current);
      if (progressRef.current < 1) handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [duration, staticMode, still, handoffRoute.path]);

  const init = samplePolyline(handoffRoute.points, still ?? 0.65);
  return (
    <g className="nm-handoff-courier-group">
      <title>{"@" + senderName + " → @" + recipientName}</title>
      <path
        d={handoffRoute.path}
        fill="none"
        stroke="#6c99de"
        opacity={0.78}
        strokeWidth={1.75}
        strokeDasharray="4 5"
        className="sg-send"
      />
      <g ref={carrierRef} className="nm-handoff-courier" transform={`translate(${init.x} ${init.y - 12})`}>
        <circle r="11" fill="#0c1a2a" stroke="#80aafa" strokeWidth="1.2" opacity="0.9" />
        <PixelProp kind={kind} x={0} y={0} size={14} />
      </g>
    </g>
  );
}

// ---------------------------------------------------------------------------
// Pixel Workshop Town (cozy 2.5D pixel office studio)
// ---------------------------------------------------------------------------

type SeatedNode = {
  name: string;
  x: number;
  y: number;
  spriteH: number;
  label: string;
  done: boolean;
  visualState: VisualState;
  room: StudioRoom;
  appearance?: AvatarAppearance;
  compact: boolean;
  orderIdx: number;
};

export function Hive(scene: SceneProps & { board: Board }) {
  const { frame: f, zh, board, lit, small, onMember, paused, still } = scene;
  const id = "wait" + useId().replace(/[^a-z0-9_-]/gi, "");
  const tilePatternId = "nm-tile-" + useId().replace(/[^a-z0-9_-]/gi, "");
  const woodPatternId = "nm-wood-" + useId().replace(/[^a-z0-9_-]/gi, "");
  const lampGlowId = "nm-lamp-" + useId().replace(/[^a-z0-9_-]/gi, "");

  // Lightweight 2-beat animation timer for working typing frames (work1 <-> work2)
  const [animBeat, setAnimBeat] = useState(0);
  useEffect(() => {
    if (paused || still != null) return;
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setAnimBeat((b) => (b === 0 ? 1 : 0)), 280);
    return () => window.clearInterval(timer);
  }, [paused, still]);

  const appearances = assignRosterAppearance(board.members);
  const groups = threadsFor({ ...board, members: f.members }, zh, { includeEmpty: true });
  const visibleGroupMembers = groups.map((g) => ({
    id: g.id,
    members: g.members.filter((m) => f.introduced.has(m.name)),
  }));
  const layout: StudioLayout = studioLayout(
    visibleGroupMembers.map((g) => ({ id: g.id, memberCount: g.members.length })),
  );

  const workers = groups.flatMap((g) => g.members);
  const memberByName = new Map(f.members.map((m) => [m.name, m]));

  const nodes: SeatedNode[] = [];
  const hubSlot = layout.hub.deskSlots[0];
  const coordMember = memberByName.get("coordinator");
  const coordState: VisualState =
    coordMember?.state === "blocked"
      ? "blocked"
      : lit && f.active.has("coordinator")
        ? "working"
        : coordMember?.state === "working"
          ? "working"
          : "waiting";

  nodes.push({
    name: "coordinator",
    x: hubSlot.x,
    y: hubSlot.y,
    spriteH: hubSlot.spriteH,
    label: "",
    done: false,
    visualState: coordState,
    room: layout.hub,
    appearance: appearances.get("coordinator"),
    compact: false,
    orderIdx: 0,
  });

  groups.forEach((g, j) => {
    const room = layout.rooms[j];
    const seated = visibleGroupMembers[j].members;
    const compact = seated.length > 6;
    seated.forEach((member, i) => {
      const slot = room.deskSlots[i] ?? { x: room.cx, y: room.cy, spriteH: 42 };
      const done = f.passed.has(member.name);
      const isWaiting = f.waiting.has(member.name);
      let visualState: VisualState = "waiting";
      if (done) visualState = "passed";
      else if (member.state === "blocked") visualState = "blocked";
      else if (member.state === "rework") visualState = "rework";
      else if (member.state === "review") visualState = "review";
      else if (member.state === "working" || (lit && f.active.has(member.name))) visualState = "working";
      else if (isWaiting) visualState = "waiting";
      else if (member.state === "assigned") visualState = "assigned";

      nodes.push({
        name: member.name,
        x: slot.x,
        y: slot.y,
        spriteH: slot.spriteH,
        label: seated.length <= 6 ? clipLabel(member.name, 12) : "",
        done,
        visualState,
        room,
        appearance: appearances.get(member.name),
        compact,
        orderIdx: i + 1,
      });
    });
  });

  const byName = new Map(nodes.map((n) => [n.name, n]));

  // Active handoff routes for the current post
  const sendRoutes: Array<{
    from: SeatedNode;
    to: SeatedNode;
    route: ReturnType<typeof corridorRoute>;
  }> = [];
  if (lit && f.last) {
    const senderNode = byName.get(f.last.from);
    if (senderNode) {
      for (const recName of f.recipients) {
        const recNode = byName.get(recName);
        if (!recNode || recNode === senderNode) continue;
        sendRoutes.push({
          from: senderNode,
          to: recNode,
          route: corridorRoute(
            { x: senderNode.x, y: senderNode.y },
            senderNode.room,
            { x: recNode.x, y: recNode.y },
            recNode.room,
            layout,
          ),
        });
      }
    }
  }

  const singleWalker = sendRoutes.length === 1 ? sendRoutes[0] : null;
  const activeWalkerName = singleWalker?.from.name ?? null;
  const activeRecipientName = singleWalker?.to.name ?? null;
  const handoffKind = f.last?.kind ?? "info";

  const poseForNode = (d: SeatedNode): ActionPose => {
    if (activeRecipientName === d.name) return "handoff2";
    if (d.visualState === "working") {
      return (animBeat + d.orderIdx) % 2 === 0 ? "work1" : "work2";
    }
    if (d.visualState === "review") return "handoff1";
    if (d.visualState === "blocked" || d.visualState === "rework") return "blocked";
    if (d.visualState === "passed") return "celebrate";
    return "idle";
  };

  const canvasStyle = small
    ? { width: Math.max(layout.width, 540), maxWidth: "none" }
    : { width: "100%", maxWidth: layout.width };

  return (
    <svg
      className="sg-map sg-hive nm-studio"
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      style={canvasStyle}
      aria-label={zh ? "像素工坊" : "Pixel workshop"}
      role="group"
    >
      <defs>
        {marker(id, "#e9c548")}
        <pattern id={tilePatternId} width="16" height="16" patternUnits="userSpaceOnUse">
          <rect width="16" height="16" fill="#0d0d13" />
          <path d="M16 0H0V16" fill="none" stroke="#15151f" strokeWidth="1" />
        </pattern>
        <pattern id={woodPatternId} width="24" height="12" patternUnits="userSpaceOnUse">
          <rect width="24" height="12" fill="none" />
          <path d="M0 11.5H24M12 0V12" stroke="#ffffff" strokeOpacity="0.04" strokeWidth="1" />
        </pattern>
        <radialGradient id={lampGlowId} cx="50%" cy="35%" r="55%">
          <stop offset="0%" stopColor="#fde68a" stopOpacity="0.13" />
          <stop offset="100%" stopColor="#fde68a" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Studio campus ground */}
      <rect width={layout.width} height={layout.height} rx="8" fill={`url(#${tilePatternId})`} />

      {/* Lit pixel corridors connecting rooms */}
      <g className="nm-corridors" shapeRendering="crispEdges">
        {layout.corridors.map((c, idx) => (
          <g key={idx}>
            <rect x={c.x - 2} y={c.y - 2} width={c.w + 4} height={c.h + 4} fill="#09090d" />
            <rect x={c.x} y={c.y} width={c.w} height={c.h} fill="#2b293b" />
            <rect x={c.x + 2} y={c.y + 2} width={Math.max(0, c.w - 4)} height={Math.max(0, c.h - 4)} fill="#1d1b28" />
            {c.w >= c.h ? (
              <line x1={c.x + 4} y1={c.y + c.h / 2} x2={c.x + c.w - 4} y2={c.y + c.h / 2} stroke="#45415e" strokeWidth="2" strokeDasharray="4 6" />
            ) : (
              <line x1={c.x + c.w / 2} y1={c.y + 4} x2={c.x + c.w / 2} y2={c.y + c.h - 4} stroke="#45415e" strokeWidth="2" strokeDasharray="4 6" />
            )}
          </g>
        ))}
      </g>

      {/* Rooms & Central Coordinator Command Deck */}
      {[layout.hub, ...layout.rooms].map((room, i) => {
        const group = groups[i - 1];
        const members = i ? group.members : workers;
        const num = members.filter((m) => f.passed.has(m.name)).length;
        const n = members.length;
        const percent = n ? num / n : 0;
        const theme = i === 0 ? HUB_THEME : ROOM_THEMES[(room.themeIndex + ROOM_THEMES.length) % ROOM_THEMES.length];
        const title = i ? group.title : zh ? "协调者" : "Coordinator";
        const count = !n
          ? zh ? "暂无执行者" : "No workers"
          : i ? `${num}/${n}` : zh ? `已完成 ${num} / ${n}` : `${num} of ${n} done`;
        const lines = breakTitle(title, 18);
        const headerColor = percent === 1 && n > 0 ? "#81bc69" : theme.trim;

        return (
          <g
            key={i ? "thread-" + group.id : "hub"}
            data-room={`${room.x},${room.y},${room.w},${room.h}`}
            className={room.isHub ? "nm-room nm-hub" : "nm-room"}
          >
            <title>{title + " · " + count}</title>
            {/* Outer drop shadow */}
            <rect x={room.x + 2} y={room.y + 4} width={room.w} height={room.h} rx="4" fill="#040407" opacity={0.68} />
            {/* Wall outer frame */}
            <rect x={room.x} y={room.y} width={room.w} height={room.h} rx="3" fill={theme.wall} />
            {/* Interior pixel wood-plank floor */}
            <rect x={room.x + 5} y={room.y + 84} width={room.w - 10} height={room.h - 89} fill={theme.floor} shapeRendering="crispEdges" />
            <rect x={room.x + 5} y={room.y + 84} width={room.w - 10} height={room.h - 89} fill={`url(#${woodPatternId})`} shapeRendering="crispEdges" />
            {/* Cozy center rug */}
            <rect x={room.x + 18} y={room.y + 98} width={room.w - 36} height={room.h - 116} rx="3" fill={theme.rug} opacity={0.62} />
            <rect x={room.x + 21} y={room.y + 101} width={room.w - 42} height={room.h - 122} rx="2" fill="none" stroke={theme.accent} strokeOpacity={0.18} strokeDasharray="3 3" />
            {/* Warm overhead lamp glow */}
            <rect x={room.x + 5} y={room.y + 38} width={room.w - 10} height={room.h - 43} fill={`url(#${lampGlowId})`} pointerEvents="none" />

            {/* Architectural back wall + wainscoting baseboard */}
            <rect x={room.x + 5} y={room.y + 36} width={room.w - 10} height={48} fill={theme.wallTop} shapeRendering="crispEdges" />
            <rect x={room.x + 5} y={room.y + 66} width={room.w - 10} height={18} fill={theme.wallBase} shapeRendering="crispEdges" />
            <rect x={room.x + 5} y={room.y + 65} width={room.w - 10} height={2} fill={theme.wall} shapeRendering="crispEdges" />
            <rect x={room.x + 5} y={room.y + 82} width={room.w - 10} height={3} fill="#14111a" shapeRendering="crispEdges" />

            {/* Room header bar */}
            <rect x={room.x + 5} y={room.y + 5} width={room.w - 10} height={31} fill="#101018" shapeRendering="crispEdges" />
            <rect x={room.x + 5} y={room.y + 35} width={room.w - 10} height={2} fill={headerColor} opacity={0.7} shapeRendering="crispEdges" />
            <rect x={room.x + 5} y={room.y + 5} width={4} height={4} fill={headerColor} shapeRendering="crispEdges" />
            <rect x={room.x + room.w - 9} y={room.y + 5} width={4} height={4} fill={headerColor} shapeRendering="crispEdges" />

            {/* Room title & status counter */}
            <text x={room.x + 14} y={room.y + 20} fontSize={11.5} fontWeight="600" fill="#f5f5f8">
              {lines[0]}
            </text>
            <text x={room.x + room.w - 12} y={room.y + 20} textAnchor="end" fontSize={10} fill={percent === 1 && n > 0 ? "#86efac" : "#a1a1b2"} fontWeight="500">
              {count}
            </text>
            {/* Pixel progress bar inside header */}
            <rect x={room.x + 14} y={room.y + 27} width={room.w - 28} height={4} fill="#1f1f29" shapeRendering="crispEdges" />
            <rect
              className="sg-perimeter"
              x={room.x + 14}
              y={room.y + 27}
              width={Math.round((room.w - 28) * percent)}
              height={4}
              fill={percent === 1 ? "#81bc69" : theme.accent}
              opacity={percent > 0 ? 1 : 0}
              shapeRendering="crispEdges"
            />

            {/* Handcrafted pixel wall furniture & corner plants */}
            <RoomBackWallDecor room={room} />

            {/* Doorway thresholds */}
            {room.isHub ? (
              <>
                <DoorThreshold room={room} side="top" color={theme.trim} />
                <DoorThreshold room={room} side="bottom" color={theme.trim} />
                <DoorThreshold room={room} side="left" color={theme.trim} />
                <DoorThreshold room={room} side="right" color={theme.trim} />
              </>
            ) : (
              <DoorThreshold room={room} side={room.doorSide} color={theme.trim} />
            )}
          </g>
        );
      })}

      {/* Waiting dependency corridor routes */}
      <g className="nm-wait-lines">
        {Array.from(f.waiting, ([from, targets]) =>
          targets.map((to) => {
            const a = byName.get(from);
            const b = byName.get(to);
            if (!a || !b || a === b) return null;
            const r = corridorRoute({ x: a.x, y: a.y }, a.room, { x: b.x, y: b.y }, b.room, layout);
            return (
              <g key={`${from}-${to}-wait`}>
                <title>{"@" + from + " → @" + to}</title>
                <path
                  d={r.path}
                  fill="none"
                  stroke="#e9c548"
                  opacity={0.78}
                  strokeWidth={1.6}
                  strokeDasharray="5 4"
                  className="sg-wait"
                  markerEnd={`url(#${id})`}
                />
              </g>
            );
          }),
        )}
      </g>

      {/* Depth Layer 1: Underfoot accent mats & office chairs behind characters */}
      <g className="nm-chairs" pointerEvents="none">
        {nodes.map((d) => {
          const isHub = d.name === "coordinator";
          const cw = isHub ? 34 : d.compact ? 22 : 28;
          const ch = isHub ? 42 : d.compact ? 27 : 34;
          return (
            <g key={"chair-" + d.name}>
              <ellipse
                cx={d.x}
                cy={d.y + (isHub ? 22 : 16)}
                rx={isHub ? 48 : d.compact ? 24 : 32}
                ry={isHub ? 10 : 7}
                fill={d.appearance?.matColor ?? "#242838"}
                opacity={0.65}
              />
              <image
                href={`${FURN}/chair.webp`}
                x={Math.round(d.x - cw / 2)}
                y={Math.round(d.y - ch + (isHub ? 14 : 10))}
                width={cw}
                height={ch}
                style={{ imageRendering: "pixelated" }}
              />
            </g>
          );
        })}
      </g>

      {/* Depth Layer 2: Seated characters (with real multi-pose action frames!) */}
      <g className="nm-people">
        {nodes.map((d) => {
          const isWalkingAway = activeWalkerName === d.name;
          const resting = d.visualState === "waiting" || d.visualState === "assigned";
          const isHub = d.name === "coordinator";
          const pose = poseForNode(d);
          const useStrip = pose !== "idle";
          const spriteSize = d.spriteH;
          const spriteDrawX = useStrip
            ? -Math.round(spriteSize / 2)
            : -Math.round((spriteSize * 0.64) / 2);
          const spriteDrawY = useStrip
            ? -Math.round((spriteSize * 122) / 128) + (isHub ? 18 : 13)
            : -spriteSize + (isHub ? 16 : 12);
          const motion: "idle" | "work" | "message" | "phone" =
            d.visualState === "working"
              ? "work"
              : d.visualState === "blocked" || d.visualState === "rework"
                ? "phone"
                : lit && f.active.has(d.name)
                  ? "message"
                  : "idle";

          return (
            <g
              key={d.name}
              className={`sg-person nm-state-${d.visualState}`}
              data-name={d.name}
              style={{ transform: `translate(${d.x}px,${d.y}px)` }}
              {...interactive(d.name, onMember)}
            >
              <title>{"@" + d.name}</title>
              {/* Invisible generous hit area — never draws an ugly white circle */}
              <rect
                className="sg-hit"
                x={-(isHub ? 48 : d.compact ? 24 : 32)}
                y={-spriteSize + 6}
                width={isHub ? 96 : d.compact ? 48 : 64}
                height={spriteSize + 36}
                fill="transparent"
              />
              {/* Crisp pixel RPG floor selection bracket shown on hover/focus */}
              <g transform={`translate(0 ${isHub ? 10 : 6})`}>
                <PixelSelectBracket w={isHub ? 98 : d.compact ? 48 : 64} h={isHub ? 62 : d.compact ? 42 : 52} />
              </g>
              <g style={isWalkingAway ? { opacity: 0.16 } : undefined}>
                <g className={"sg-sprite" + (!resting ? " sg-awake" : "")}>
                  <g className="nm-body">
                    <g transform={`translate(${spriteDrawX} ${spriteDrawY})`}>
                      <SvgBee
                        name={d.name}
                        size={spriteSize}
                        resting={resting}
                        crop="full"
                        motion={motion}
                        appearance={d.appearance}
                        pose={pose}
                        embedded
                      />
                    </g>
                  </g>
                </g>
              </g>
            </g>
          );
        })}
      </g>

      {/* Depth Layer 3: Foreground pixel desks overlapping character lower waist */}
      <g className="nm-desks">
        {nodes.map((d) => (
          <ForegroundDesk
            key={"desk-" + d.name}
            x={d.x}
            y={d.y}
            state={d.visualState}
            isHub={d.name === "coordinator"}
            compact={d.compact}
          />
        ))}
      </g>

      {/* Depth Layer 4: Emote bubbles, labels & away badges (always readable above desks) */}
      <g className="nm-overlays" pointerEvents="none">
        {nodes.map((d) => {
          const isWalkingAway = activeWalkerName === d.name;
          const resting = d.visualState === "waiting" || d.visualState === "assigned";
          const isHub = d.name === "coordinator";
          return (
            <g key={"ov-" + d.name} transform={`translate(${d.x} ${d.y})`}>
              {!isWalkingAway && activeRecipientName !== d.name && (
                <PixelEmote
                  state={d.visualState}
                  x={0}
                  y={-Math.round(d.spriteH * 0.78)}
                  resting={resting}
                />
              )}
              {d.label && (
                <text
                  textAnchor="middle"
                  y={isHub ? 46 : d.compact ? 32 : 41}
                  fontSize={9}
                  fontWeight="500"
                  fill="#d4d4e0"
                  stroke="#0c0c12"
                  strokeWidth={2.8}
                  paintOrder="stroke"
                >
                  {d.label}
                </text>
              )}
              {isWalkingAway && (
                <g transform="translate(0 -16)">
                  <rect x="-18" y="-10" width="36" height="14" rx="2" fill="#0f172a" stroke="#60a5fa" strokeWidth="1" />
                  <text y="0" textAnchor="middle" fontSize="8" fontWeight="700" fill="#93c5fd">
                    {zh ? "交接中" : "away"}
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </g>

      {/* Depth Layer 5: walking handoff choreography & multi-recipient couriers */}
      <g className="nm-handoff-layer">
        {singleWalker ? (
          <HandoffWalk
            key={`${f.last?.seq}-${singleWalker.from.name}-${singleWalker.to.name}`}
            senderName={singleWalker.from.name}
            senderAppearance={singleWalker.from.appearance}
            recipientName={singleWalker.to.name}
            recipientPos={{ x: singleWalker.to.x, y: singleWalker.to.y }}
            handoffRoute={singleWalker.route}
            kind={handoffKind}
            zh={zh}
            scene={scene}
          />
        ) : (
          sendRoutes.map((sr) => (
            <HandoffCourier
              key={`${f.last?.seq}-${sr.from.name}-${sr.to.name}`}
              senderName={sr.from.name}
              recipientName={sr.to.name}
              handoffRoute={sr.route}
              kind={handoffKind}
              scene={scene}
            />
          ))
        )}
      </g>
    </svg>
  );
}

export function Mentions(scene: SceneProps & { hide: boolean }) {
  const { frame: f, small, zh, hide, lit, still, onMember } = scene;
  const id = "tip" + useId().replace(/[^a-z0-9_-]/gi, "");
  const appearances = assignRosterAppearance(f.members);
  const names = f.members.map((m) => m.name).filter((n) => n !== "coordinator").sort();
  names.unshift("coordinator");
  if (f.hasUser) names.push("user");
  const { width, height, nodes } = mentionSlots(hide ? names.filter((n) => f.seen.has(n)) : names, small);
  const byName = new Map(nodes.map((n) => [n.name, n]));
  const labels: Point[] = [];
  const lines = f.edges
    .map((e) => {
      const a = byName.get(e.from);
      const b = byName.get(e.to);
      if (!a || !b) return null;
      const line = route(a, b, false, nodes);
      const fresh = lit && e.seq === f.last?.seq;
      const label =
        e.count > 1 &&
        [0.5, 0.37, 0.63, 0.24, 0.76]
          .map((t) => at(line.start, line.c, line.end, t))
          .find(
            (p) =>
              !labels.some((l) => Math.abs(l.x - p.x) < 20 && Math.abs(l.y - p.y) < 16) &&
              !nodes.some((n) => Math.abs(n.x - p.x) < n.rx + 4 && Math.abs(n.y - p.y) < n.ry + 7),
          );
      if (label) labels.push(label);
      return { e, line, fresh, label };
    })
    .filter((x) => x !== null)
    .sort((a, b) => Number(a.fresh) - Number(b.fresh));

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="sg-map sg-mentions"
      fontFamily="Segoe UI,Arial,sans-serif"
      role="group"
      aria-label={zh ? "提及关系" : "Mentions"}
      viewBox={"0 0 " + width + " " + height}
      width={width}
      height={height}
    >
      <rect width={width} height={height} fill="#08080a" />
      <defs>{marker(id, "#78787e")}{marker(id + "on", "#eeeeef")}</defs>
      {lines.map(({ e, line, fresh }) => (
        <g key={e.from + "-" + e.to}>
          <title>{"@" + e.from + " → @" + e.to + " × " + e.count}</title>
          <path
            d={line.path}
            fill="none"
            stroke={fresh ? "#f4f4f5" : "#28282b"}
            strokeWidth={fresh ? 1.75 : Math.min(5, 1.1 + Math.log2(e.count) * 0.92)}
            strokeDasharray={e.viaAll ? "4 4" : undefined}
            markerEnd={"url(#" + id + (fresh ? "on" : "") + ")"}
          />
          {fresh && <Flight key={e.seq} scene={scene} line={line} color="#fff" r={4} />}
        </g>
      ))}
      {lines.map(
        ({ label, e }) =>
          label && (
            <text
              key={e.from + "-" + e.to}
              x={label.x}
              y={label.y + 3}
              fontSize={11}
              textAnchor="middle"
              fill="#a3a3ac"
              stroke="#08080a"
              strokeWidth={3.5}
              paintOrder="stroke"
            >
              {e.count}
            </text>
          ),
      )}
      {nodes.map((n) => {
        const visible = f.seen.has(n.name);
        const hot = lit && f.active.has(n.name);
        const w = n.rx * 2;
        const label = clipLabel(n.name, small ? 10 : 13);
        return (
          <g
            key={n.name}
            className="sg-pill"
            transform={"translate(" + n.x + " " + n.y + ")"}
            opacity={visible ? 1 : 0.22}
            {...interactive(n.name, still == null ? onMember : undefined)}
          >
            <title>{"@" + n.name}</title>
            {f.solo.has(n.name) && (
              <rect
                x={-n.rx - 4}
                y={-18}
                width={w + 8}
                height={36}
                rx="18"
                fill="none"
                stroke="#77777e"
                strokeDasharray="2 3"
              />
            )}
            <rect
              className="sg-hit"
              x={-n.rx}
              y={-14.5}
              width={w}
              height={29}
              rx={14.5}
              fill={hot ? "#1b1b1d" : "#08080a"}
              stroke={hot ? "#fff" : "#424247"}
              strokeWidth={hot ? 1.6 : 1.1}
            />
            <g transform={"translate(" + (-n.rx + 10) + " -6.5)"}>
              {n.name !== "user" && (
                <SvgBee
                  name={n.name}
                  size={16}
                  crop="portrait"
                  motion={hot ? "message" : "idle"}
                  appearance={appearances.get(n.name)}
                  embedded
                />
              )}
              <circle
                cx="19"
                cy="0"
                r="3"
                fill={f.passed.has(n.name) ? "#80b567" : "#08080a"}
                stroke="#737380"
                strokeWidth="1.15"
              />
            </g>
            <text x={10} y={4.5} textAnchor="middle" fontSize={small ? 11.8 : 13} fontWeight={600} fill="#f8f8fb">
              {label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
