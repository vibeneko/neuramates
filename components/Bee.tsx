import { useId } from "react";

// NeuraMates avatars keep the existing Bee/Tile API so the board, members,
// feed and graph can switch from the procedural bee without changing callers.
// The sprite sheet is a transparent 4x3 roster generated for this release.

const AVATAR_COUNT = 12;
const AVATAR_COLUMNS = 4;
const AVATAR_ROWS = 3;
const AVATAR_CELL_WIDTHS = [272, 271, 271, 272];
const AVATAR_CELL_HEIGHTS = [483, 482, 483];
const COMPACT_VIEW_TOP = 48;
const COMPACT_VIEW_HEIGHT = 326;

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

type AvatarCrop = "full" | "compact" | "portrait";
export type AvatarMotion = "idle" | "work" | "message" | "phone";

// Small roster tiles use a head-and-shoulders window. The source rows have
// different transparent top margins, so each cell gets a baseline of its own
// while sharing one window height.
const PORTRAIT_VIEW_TOPS = [65, 82, 84, 88, 40, 35, 45, 40, 8, 12, 8, 10];
const PORTRAIT_VIEW_HEIGHT = 230;

function avatarViewBox(index: number, crop: AvatarCrop) {
  const row = Math.floor(index / AVATAR_COLUMNS);
  const width = AVATAR_CELL_WIDTHS[index % AVATAR_COLUMNS];
  const y = (
    crop === "portrait" ? PORTRAIT_VIEW_TOPS[index] : crop === "compact" ? COMPACT_VIEW_TOP : 0
  );
  const height = crop === "portrait"
    ? PORTRAIT_VIEW_HEIGHT
    : crop === "compact" ? COMPACT_VIEW_HEIGHT : AVATAR_CELL_HEIGHTS[row];
  return { x: 0, y, width, height };
}

function avatarAsset(index: number) {
  return `/neuramates/avatars/avatar-${String(index + 1).padStart(2, "0")}.webp`;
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
  motion = "idle",
}: {
  name: string;
  size?: number;
  resting?: boolean;
  crop?: AvatarCrop;
  embedded?: boolean;
  motion?: AvatarMotion;
}) {
  const index = avatarIndex(name);
  const view = avatarViewBox(index, crop);
  const height = Math.round((size * view.height) / view.width);
  const clipId = "bee-clip-" + useId().replace(/[^a-z0-9_-]/gi, "");
  const avatarClass = `bee pixel-avatar bee-avatar-${index} bee-motion-${motion}`;
  if (embedded) {
    // Nested SVG viewports are scaled by the browser when placed inside the
    // hive's root SVG. Paint the sprite directly in the parent coordinate
    // system so the requested size remains the actual on-screen size.
    const renderedWidth = size;
    const renderedHeight = (renderedWidth * view.height) / view.width;
    const scale = renderedWidth / view.width;
    return (
      <g aria-hidden="true" className={avatarClass + (resting ? " resting" : "")}>
        <defs>
          <clipPath id={clipId} clipPathUnits="userSpaceOnUse">
            <rect x="0" y="0" width={renderedWidth} height={renderedHeight} />
          </clipPath>
        </defs>
        <image
          href={avatarAsset(index)}
          x={-view.x * scale}
          y={-view.y * scale}
          width={view.width * scale}
          height={AVATAR_CELL_HEIGHTS[Math.floor(index / AVATAR_COLUMNS)] * scale}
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
      className={avatarClass + (resting ? " resting" : "")}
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
        href={avatarAsset(index)}
        x="0"
        y="0"
        width={view.width}
        height={AVATAR_CELL_HEIGHTS[Math.floor(index / AVATAR_COLUMNS)]}
        preserveAspectRatio="none"
      />
    </svg>
  );
}

export function Bee({
  name,
  size = 32,
  resting = false,
  crop = "portrait",
}: {
  name: string;
  size?: number;
  resting?: boolean;
  crop?: AvatarCrop;
}) {
  return <SvgBee name={name} size={size} resting={resting} crop={crop} />;
}

export function Tile({
  name,
  size = 44,
  resting = false,
  crop = "portrait",
}: {
  name: string;
  size?: number;
  resting?: boolean;
  crop?: AvatarCrop;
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
      <SvgBee name={name} size={Math.round(size * 0.82)} resting={resting} crop={crop} />
    </span>
  );
}


