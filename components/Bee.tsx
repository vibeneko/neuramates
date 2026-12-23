import { useId } from "react";

// NeuraMates avatars keep the existing Bee/Tile API so the board, members,
// feed and graph can switch from the procedural bee without changing callers.
// The sprite sheet is a transparent 4x3 roster generated for this release.

const AVATAR_COUNT = 12;
const AVATAR_COLUMNS = 4;
const AVATAR_ROWS = 3;
const AVATAR_SHEET_WIDTH = 1086;
const AVATAR_SHEET_HEIGHT = 1448;
const AVATAR_CELL_WIDTH = AVATAR_SHEET_WIDTH / AVATAR_COLUMNS;
const AVATAR_CELL_HEIGHT = AVATAR_SHEET_HEIGHT / AVATAR_ROWS;
const COMPACT_VIEW_TOP = Math.round(AVATAR_CELL_HEIGHT * 0.1);
const COMPACT_VIEW_HEIGHT = Math.round(AVATAR_CELL_WIDTH * 1.2);

function avatarIndex(name: string) {
  const value = name.toLowerCase();
  if (value === "coordinator") return 1;
  if (value === "user") return 11;
  if (/deepseek|whale|token|fish|rice/.test(value)) return 0;
  if (/gpt|codex|openai|dragon/.test(value)) return 1;
  if (/claude|docs|review|writer/.test(value)) return 2;
  if (/gemini|google|research|exp-/.test(value)) return 3;
  if (/grok|safety|critic|arch/.test(value)) return 4;
  if (/glm|fox|zcode/.test(value)) return 5;
  if (/qwen|wenxin|chinese|build|repo/.test(value)) return 6;
  if (/kimi|moon|monitor|narrator/.test(value)) return 7;
  if (/minimax|director|prompt|media/.test(value)) return 8;
  if (/llama|cat|site-check|fleet/.test(value)) return 9;
  if (/mistral|mage|sota/.test(value)) return 10;
  if (/doubao|seed|spark|verif/.test(value)) return 11;
  let hash = 0;
  for (const char of value) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % AVATAR_COUNT;
}

type AvatarCrop = "full" | "compact";

function avatarViewBox(index: number, crop: AvatarCrop) {
  const column = index % AVATAR_COLUMNS;
  const row = Math.floor(index / AVATAR_COLUMNS);
  const x = column * AVATAR_CELL_WIDTH;
  const y = row * AVATAR_CELL_HEIGHT + (crop === "compact" ? COMPACT_VIEW_TOP : 0);
  const height = crop === "compact" ? COMPACT_VIEW_HEIGHT : AVATAR_CELL_HEIGHT;
  return { x, y, width: AVATAR_CELL_WIDTH, height };
}

// SVG does not lay out an HTML span reliably. The hive and mention graph are
// SVG scenes, so use a clipped nested SVG for those avatars instead of placing
// the CSS sprite span in the SVG namespace.
export function SvgBee({
  name,
  size = 32,
  resting = false,
  crop = "compact",
  embedded = false,
}: {
  name: string;
  size?: number;
  resting?: boolean;
  crop?: AvatarCrop;
  embedded?: boolean;
}) {
  const index = avatarIndex(name);
  const view = avatarViewBox(index, crop);
  const height = Math.round((size * view.height) / view.width);
  const clipId = "bee-clip-" + useId().replace(/[^a-z0-9_-]/gi, "");
  if (embedded) {
    // Nested SVG viewports are scaled by the browser when placed inside the
    // hive's root SVG. Paint the sprite directly in the parent coordinate
    // system so the requested size remains the actual on-screen size.
    const renderedWidth = size;
    const renderedHeight = (renderedWidth * view.height) / view.width;
    const scale = renderedWidth / view.width;
    return (
      <g aria-hidden="true" className={"bee pixel-avatar" + (resting ? " resting" : "")}>
        <defs>
          <clipPath id={clipId} clipPathUnits="userSpaceOnUse">
            <rect x="0" y="0" width={renderedWidth} height={renderedHeight} />
          </clipPath>
        </defs>
        <image
          href="/neuramates/avatar-sheet.webp"
          x={-view.x * scale}
          y={-view.y * scale}
          width={AVATAR_SHEET_WIDTH * scale}
          height={AVATAR_SHEET_HEIGHT * scale}
          preserveAspectRatio="none"
          clipPath={`url(#${clipId})`}
          style={{ imageRendering: "pixelated", opacity: resting ? 0.78 : 1 }}
        />
      </g>
    );
  }
  return (
    <svg
      aria-hidden="true"
      className={"bee pixel-avatar" + (resting ? " resting" : "")}
      width={size}
      height={height}
      viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}
      preserveAspectRatio="xMidYMid meet"
      style={{
        width: `${size}px`,
        height: `${height}px`,
        imageRendering: "pixelated",
        opacity: resting ? 0.78 : 1,
      }}
    >
      <image
        href="/neuramates/avatar-sheet.webp"
        x="0"
        y="0"
        width={AVATAR_SHEET_WIDTH}
        height={AVATAR_SHEET_HEIGHT}
        preserveAspectRatio="none"
      />
    </svg>
  );
}

export function Bee({
  name,
  size = 32,
  resting = false,
}: {
  name: string;
  size?: number;
  resting?: boolean;
}) {
  return <SvgBee name={name} size={size} resting={resting} crop="compact" />;
}

export function Tile({
  name,
  size = 44,
  resting = false,
}: {
  name: string;
  size?: number;
  resting?: boolean;
}) {
  const captain = name === "coordinator";
  return (
    <span
      className={"tile" + (captain ? " captain" : "")}
      style={{
        width: size,
        height: size,
        backgroundColor: captain ? "#1c1c22" : "#242338",
        borderRadius: Math.round(size * 0.21),
      }}
    >
      {resting && (
        <span aria-hidden="true" className="rest-mark">z</span>
      )}
      <SvgBee name={name} size={Math.round(size * 0.82)} resting={resting} crop="compact" />
    </span>
  );
}


