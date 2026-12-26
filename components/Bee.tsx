import { useId } from "react";
import {
  ACTION_FRAME_INDEX,
  AVATAR_METRICS,
  actionStripAsset,
  avatarAsset,
  avatarIndex,
  useRecoloredAvatar,
  type ActionPose,
  type AvatarAppearance,
} from "../lib/pixel-palette";

// NeuraMates avatars keep the existing Bee/Tile API so the board, members,
// feed and graph share one consistent sprite and skin-preserving palette swap.
const COMPACT_VIEW_TOP = 48;
const COMPACT_VIEW_HEIGHT = 326;

type AvatarCrop = "full" | "compact" | "portrait";
export type AvatarMotion = "idle" | "work" | "message" | "phone";

// Small roster tiles use a head-and-shoulders window. The source rows have
// different transparent top margins, so each cell gets a baseline of its own
// while sharing one window height.
const PORTRAIT_VIEW_TOPS = [65, 82, 84, 88, 40, 35, 45, 40, 8, 12, 8, 10];
const PORTRAIT_VIEW_HEIGHT = 230;

export function avatarViewBox(index: number, crop: AvatarCrop) {
  const metric = AVATAR_METRICS[index] ?? AVATAR_METRICS[0];
  if (crop === "full") {
    const [left, top, right, bottom] = metric.box;
    const padX = 6;
    const padTop = 6;
    const x = Math.max(0, left - padX);
    const rightClamped = Math.min(metric.cellW, right + padX);
    const y = Math.max(0, top - padTop);
    const height = Math.max(1, bottom - y);
    return { x, y, width: Math.max(1, rightClamped - x), height };
  }
  const y = crop === "portrait" ? PORTRAIT_VIEW_TOPS[index] ?? 40 : COMPACT_VIEW_TOP;
  const height = crop === "portrait" ? PORTRAIT_VIEW_HEIGHT : COMPACT_VIEW_HEIGHT;
  return { x: 0, y, width: metric.cellW, height };
}

function useSpriteState(
  name: string,
  crop: AvatarCrop,
  appearance?: AvatarAppearance,
  pose: ActionPose = "idle",
) {
  const index = appearance?.index ?? avatarIndex(name);
  const variant = appearance?.variant ?? 0;
  const useStrip = crop === "full" && pose !== "idle";
  const frameIdx = useStrip ? ACTION_FRAME_INDEX[pose] : 0;
  const metric = AVATAR_METRICS[index] ?? AVATAR_METRICS[0];
  const view = avatarViewBox(index, crop);
  const sourceUrl = useStrip ? actionStripAsset(index) : avatarAsset(index);
  const href = useRecoloredAvatar(sourceUrl, variant);
  return { index, variant, metric, view, href, useStrip, frameIdx };
}

// Standalone SVG sprite helper for the walking handoff overlay. Intentionally
// does not carry the `.bee` class so seated-node counts stay 1:1 with desks.
export function SvgWalkerSprite({
  name,
  height = 56,
  appearance,
  flipX = false,
  pose = "walk1",
}: {
  name: string;
  height?: number;
  appearance?: AvatarAppearance;
  flipX?: boolean;
  pose?: ActionPose;
}) {
  const { index, variant, metric, view, href, useStrip, frameIdx } = useSpriteState(
    name,
    "full",
    appearance,
    pose,
  );
  const clipId = "walk-clip-" + useId().replace(/[^a-z0-9_-]/gi, "");
  // Strip frames are square 128x128 with feet anchored at y=122.
  const renderedWidth = useStrip ? height : (height * view.width) / view.height;
  const renderedHeight = height;
  const innerTransform = flipX
    ? `translate(${renderedWidth / 2} 0) scale(-1 1) translate(${-renderedWidth / 2} 0)`
    : undefined;

  return (
    <g
      aria-hidden="true"
      className={`nm-walker-sprite pixel-avatar walker-avatar-${index}`}
      data-variant={variant}
      data-pose={pose}
      transform={innerTransform}
    >
      <defs>
        <clipPath id={clipId} clipPathUnits="userSpaceOnUse">
          <rect x="0" y="0" width={renderedWidth} height={renderedHeight} />
        </clipPath>
      </defs>
      {useStrip ? (
        <image
          href={href}
          x={-frameIdx * renderedWidth}
          y={0}
          width={renderedWidth * 8}
          height={renderedHeight}
          preserveAspectRatio="none"
          clipPath={`url(#${clipId})`}
          style={{ imageRendering: "pixelated" }}
        />
      ) : (
        <image
          href={href}
          x={-view.x * (renderedWidth / view.width)}
          y={-view.y * (renderedWidth / view.width)}
          width={metric.cellW * (renderedWidth / view.width)}
          height={metric.cellH * (renderedWidth / view.width)}
          preserveAspectRatio="none"
          clipPath={`url(#${clipId})`}
          style={{ imageRendering: "pixelated" }}
        />
      )}
    </g>
  );
}

// SVG does not lay out an HTML span reliably. The studio and mention graph are
// SVG scenes, so paint the sprite directly in the parent coordinate system
// when `embedded` is true so requested dimensions match on-screen pixels.
export function SvgBee({
  name,
  size = 32,
  resting = false,
  crop = "compact",
  embedded = false,
  motion = "idle",
  appearance,
  flipX = false,
  pose = "idle",
}: {
  name: string;
  size?: number;
  resting?: boolean;
  crop?: AvatarCrop;
  embedded?: boolean;
  motion?: AvatarMotion;
  appearance?: AvatarAppearance;
  flipX?: boolean;
  pose?: ActionPose;
}) {
  const { index, variant, metric, view, href, useStrip, frameIdx } = useSpriteState(
    name,
    crop,
    appearance,
    pose,
  );
  // For full-body action strips, `size` is the square frame dimension (128x128 -> size x size);
  // for static full-body, `size` is the standing height; for portrait/compact, `size` is width.
  const renderedWidth = useStrip
    ? size
    : crop === "full"
      ? (size * view.width) / view.height
      : size;
  const renderedHeight = useStrip
    ? size
    : crop === "full"
      ? size
      : (size * view.height) / view.width;
  const clipId = "bee-clip-" + useId().replace(/[^a-z0-9_-]/gi, "");
  const avatarClass = `bee pixel-avatar bee-avatar-${index} bee-motion-${motion}`;
  if (embedded) {
    const scale = renderedWidth / view.width;
    const flipTransform = flipX
      ? `translate(${renderedWidth} 0) scale(-1 1)`
      : undefined;
    return (
      <g
        aria-hidden="true"
        className={avatarClass + (resting ? " resting" : "")}
        data-variant={variant}
        data-pose={pose}
      >
        <defs>
          <clipPath id={clipId} clipPathUnits="userSpaceOnUse">
            <rect x="0" y="0" width={renderedWidth} height={renderedHeight} />
          </clipPath>
        </defs>
        <g transform={flipTransform}>
          {useStrip ? (
            <image
              href={href}
              x={-frameIdx * renderedWidth}
              y={0}
              width={renderedWidth * 8}
              height={renderedHeight}
              preserveAspectRatio="none"
              clipPath={`url(#${clipId})`}
              style={{ imageRendering: "pixelated", opacity: resting ? 0.82 : 1 }}
            />
          ) : (
            <image
              href={href}
              x={-view.x * scale}
              y={-view.y * scale}
              width={metric.cellW * scale}
              height={metric.cellH * scale}
              preserveAspectRatio="none"
              clipPath={`url(#${clipId})`}
              style={{ imageRendering: "pixelated", opacity: resting ? 0.82 : 1 }}
            />
          )}
        </g>
      </g>
    );
  }
  const height = Math.round(renderedHeight);
  const width = Math.round(renderedWidth);
  return (
    <svg
      aria-hidden="true"
      className={avatarClass + (resting ? " resting" : "")}
      data-variant={variant}
      width={width}
      height={height}
      viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}
      preserveAspectRatio="xMidYMid meet"
      style={{
        width: `${width}px`,
        height: `${height}px`,
        imageRendering: "pixelated",
        opacity: resting ? 0.78 : 1,
        transform: flipX ? "scaleX(-1)" : undefined,
      }}
    >
      <image
        href={href}
        x="0"
        y="0"
        width={metric.cellW}
        height={metric.cellH}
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
  appearance,
  flipX = false,
}: {
  name: string;
  size?: number;
  resting?: boolean;
  crop?: AvatarCrop;
  appearance?: AvatarAppearance;
  flipX?: boolean;
}) {
  return (
    <SvgBee
      name={name}
      size={size}
      resting={resting}
      crop={crop}
      appearance={appearance}
      flipX={flipX}
    />
  );
}

export function Tile({
  name,
  size = 44,
  resting = false,
  crop = "portrait",
  appearance,
}: {
  name: string;
  size?: number;
  resting?: boolean;
  crop?: AvatarCrop;
  appearance?: AvatarAppearance;
}) {
  const captain = name === "coordinator";
  return (
    <span
      className={"tile" + (captain ? " captain" : "")}
      style={{
        width: size,
        height: size,
        backgroundColor: captain ? "#1c1c22" : appearance?.matColor || "#242338",
        borderRadius: Math.round(size * 0.21),
      }}
    >
      {resting && (
        <span aria-hidden="true" className="rest-mark">z</span>
      )}
      <SvgBee
        name={name}
        size={Math.round(size * 0.82)}
        resting={resting}
        crop={crop}
        appearance={appearance}
      />
    </span>
  );
}
