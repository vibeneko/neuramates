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

function backgroundPosition(index: number) {
  const column = index % AVATAR_COLUMNS;
  const row = Math.floor(index / AVATAR_COLUMNS);
  const x = AVATAR_COLUMNS === 1 ? 0 : (column / (AVATAR_COLUMNS - 1)) * 100;
  const y = AVATAR_ROWS === 1 ? 0 : (row / (AVATAR_ROWS - 1)) * 100;
  return x + "% " + y + "%";
}

function avatarStyle(name: string, size: number, resting: boolean, tile: boolean) {
  const index = avatarIndex(name);
  return {
    width: size,
    height: tile ? size : Math.round((size * 16) / 22),
    backgroundImage: "url('/neuramates/avatar-sheet.webp')",
    backgroundSize: (AVATAR_COLUMNS * 100) + "% " + (AVATAR_ROWS * 100) + "%",
    backgroundPosition: backgroundPosition(index),
    backgroundRepeat: "no-repeat",
    imageRendering: "pixelated" as const,
    opacity: resting ? 0.78 : 1,
  };
}

function Sprite({ name, size, resting, tile }: {
  name: string;
  size: number;
  resting: boolean;
  tile: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={"bee pixel-avatar" + (resting ? " resting" : "")}
      style={avatarStyle(name, size, resting, tile)}
    />
  );
}

export function Bee({ name, size = 32, resting = false }: { name: string; size?: number; resting?: boolean }) {
  return <Sprite name={name} size={size} resting={resting} tile={false} />;
}

// SVG does not lay out an HTML span reliably. The hive and mention graph are
// SVG scenes, so use a clipped nested SVG for those avatars instead of placing
// the CSS sprite span in the SVG namespace.
export function SvgBee({ name, size = 32, resting = false }: { name: string; size?: number; resting?: boolean }) {
  const index = avatarIndex(name);
  const column = index % AVATAR_COLUMNS;
  const row = Math.floor(index / AVATAR_COLUMNS);
  const height = Math.round((size * 16) / 22);
  const viewBox = `${column * AVATAR_CELL_WIDTH} ${row * AVATAR_CELL_HEIGHT} ${AVATAR_CELL_WIDTH} ${AVATAR_CELL_HEIGHT}`;
  return (
    <svg
      aria-hidden="true"
      className={"bee pixel-avatar" + (resting ? " resting" : "")}
      width={size}
      height={height}
      viewBox={viewBox}
      preserveAspectRatio="xMidYMid meet"
      style={{ imageRendering: "pixelated", opacity: resting ? 0.78 : 1 }}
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
      <Sprite name={name} size={Math.round(size * 0.82)} resting={resting} tile />
    </span>
  );
}


