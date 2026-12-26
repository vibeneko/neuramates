import { useEffect, useState } from "react";
import type { Member } from "./types";

// Exact cell geometry and content bounding boxes from /neuramates/avatars/index.json.
// Used to normalize full-body sprites so every character stands at a consistent
// visual height with their feet grounded on the same baseline.
export type AvatarMetric = {
  cellW: number;
  cellH: number;
  box: readonly [number, number, number, number]; // [left, top, right, bottom]
};

export const AVATAR_METRICS: readonly AvatarMetric[] = [
  { cellW: 272, cellH: 483, box: [43, 83, 260, 449] },
  { cellW: 271, cellH: 483, box: [23, 100, 260, 449] },
  { cellW: 271, cellH: 483, box: [35, 103, 222, 449] },
  { cellW: 272, cellH: 483, box: [32, 107, 230, 447] },
  { cellW: 272, cellH: 482, box: [31, 55, 262, 409] },
  { cellW: 271, cellH: 482, box: [13, 49, 246, 409] },
  { cellW: 271, cellH: 482, box: [13, 59, 230, 409] },
  { cellW: 272, cellH: 482, box: [8, 53, 245, 409] },
  { cellW: 272, cellH: 483, box: [30, 18, 258, 386] },
  { cellW: 271, cellH: 483, box: [23, 29, 238, 386] },
  { cellW: 271, cellH: 483, box: [7, 24, 249, 386] },
  { cellW: 272, cellH: 483, box: [13, 23, 243, 386] },
] as const;

export type PaletteVariant = {
  id: string;
  hueShift: number;
  satMul: number;
  lightShift: number;
  accent: string;
  matColor: string;
};

// 8 curated palette variants. Index 0 is untouched original artwork.
export const PALETTE_VARIANTS: readonly PaletteVariant[] = [
  { id: "original", hueShift: 0, satMul: 1, lightShift: 0, accent: "#80aafa", matColor: "#242838" },
  { id: "rose-sakura", hueShift: 145, satMul: 1.05, lightShift: 0.02, accent: "#f472b6", matColor: "#33202a" },
  { id: "mint-emerald", hueShift: -120, satMul: 0.96, lightShift: 0.01, accent: "#34d399", matColor: "#1a2e28" },
  { id: "cobalt-azure", hueShift: -42, satMul: 1.08, lightShift: -0.01, accent: "#60a5fa", matColor: "#1b273a" },
  { id: "amber-sunset", hueShift: 44, satMul: 1.1, lightShift: 0.02, accent: "#fbbf24", matColor: "#332818" },
  { id: "violet-twilight", hueShift: 96, satMul: 1.02, lightShift: -0.01, accent: "#a78bfa", matColor: "#272038" },
  { id: "coral-crimson", hueShift: 172, satMul: 1.04, lightShift: -0.02, accent: "#fb7185", matColor: "#351e24" },
  { id: "frost-cyan", hueShift: -82, satMul: 0.92, lightShift: 0.04, accent: "#22d3ee", matColor: "#172d33" },
] as const;

export type AvatarAppearance = {
  index: number;
  variant: number;
  accent: string;
  matColor: string;
};

const AVATAR_COUNT = AVATAR_METRICS.length;

function nameHash(value: string): number {
  let hash = 0;
  for (const char of value) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash;
}

export function avatarIndex(name: string): number {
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
  return nameHash(value) % AVATAR_COUNT;
}

export type ActionPose =
  | "idle"
  | "work1"
  | "work2"
  | "walk1"
  | "walk2"
  | "handoff1"
  | "handoff2"
  | "celebrate"
  | "blocked";

export const ACTION_FRAME_INDEX: Record<Exclude<ActionPose, "idle">, number> = {
  work1: 0,
  work2: 1,
  walk1: 2,
  walk2: 3,
  handoff1: 4,
  handoff2: 5,
  celebrate: 6,
  blocked: 7,
};

export function avatarAsset(index: number): string {
  const safe = ((index % AVATAR_COUNT) + AVATAR_COUNT) % AVATAR_COUNT;
  return `/neuramates/avatars/avatar-${String(safe + 1).padStart(2, "0")}.webp`;
}

export function actionStripAsset(index: number): string {
  const safe = ((index % AVATAR_COUNT) + AVATAR_COUNT) % AVATAR_COUNT;
  return `/neuramates/actions/avatar-${String(safe + 1).padStart(2, "0")}-actions.webp`;
}

// Deterministically assigns room-unique sprites (for rooms up to 12 members) and
// skin-preserving palette variants so large swarms stay visually distinct across
// timeline scrubs.
export function assignRosterAppearance(
  members: readonly Pick<Member, "name" | "role" | "thread" | "group">[],
): Map<string, AvatarAppearance> {
  const result = new Map<string, AvatarAppearance>();
  const sorted = [...members].sort((a, b) => {
    const rank = (m: Pick<Member, "name" | "role">) =>
      m.name === "coordinator" || m.role === "coordinator" ? 0 : m.name === "user" ? 2 : 1;
    const diff = rank(a) - rank(b);
    return diff !== 0 ? diff : a.name.localeCompare(b.name);
  });

  const usedInRoom = new Map<string, Set<number>>();
  const globalCounts = new Array<number>(AVATAR_COUNT).fill(0);

  for (const m of sorted) {
    if (m.name === "coordinator" || m.role === "coordinator") {
      result.set(m.name, { index: 1, variant: 0, accent: "#fbbf24", matColor: "#332814" });
      continue;
    }
    if (m.name === "user") {
      result.set(m.name, { index: 11, variant: 0, accent: "#34d399", matColor: "#142c24" });
      continue;
    }

    const roomKey = m.thread || m.group || "";
    let used = usedInRoom.get(roomKey);
    if (!used) {
      used = new Set<number>();
      usedInRoom.set(roomKey, used);
    }

    const preferred = avatarIndex(m.name);
    let chosen = preferred;
    if (used.has(preferred) && used.size < AVATAR_COUNT) {
      const h = nameHash(m.name.toLowerCase());
      let bestScore = Infinity;
      let bestTie = Infinity;
      for (let i = 0; i < AVATAR_COUNT; i++) {
        if (used.has(i)) continue;
        const count = globalCounts[i];
        const tie = (i - (h % AVATAR_COUNT) + AVATAR_COUNT) % AVATAR_COUNT;
        if (count < bestScore || (count === bestScore && tie < bestTie)) {
          bestScore = count;
          bestTie = tie;
          chosen = i;
        }
      }
    }

    used.add(chosen);
    const variant = globalCounts[chosen] % PALETTE_VARIANTS.length;
    globalCounts[chosen]++;
    const palette = PALETTE_VARIANTS[variant];
    result.set(m.name, {
      index: chosen,
      variant,
      accent: palette.accent,
      matColor: palette.matColor,
    });
  }

  return result;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
  else if (max === gn) h = ((bn - rn) / d + 2) * 60;
  else h = ((rn - gn) / d + 4) * 60;
  return [h, s, l];
}

function hueToRgb(p: number, q: number, t: number): number {
  let tt = t;
  if (tt < 0) tt += 1;
  if (tt > 1) tt -= 1;
  if (tt < 1 / 6) return p + (q - p) * 6 * tt;
  if (tt < 1 / 2) return q;
  if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
  return p;
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = (((h % 360) + 360) % 360) / 360;
  if (s <= 0) {
    const v = Math.round(Math.max(0, Math.min(1, l)) * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(Math.max(0, Math.min(1, hueToRgb(p, q, hn + 1 / 3))) * 255),
    Math.round(Math.max(0, Math.min(1, hueToRgb(p, q, hn))) * 255),
    Math.round(Math.max(0, Math.min(1, hueToRgb(p, q, hn - 1 / 3))) * 255),
  ];
}

function isProtectedSkinOrBlush(
  r: number,
  g: number,
  b: number,
  h: number,
  s: number,
  l: number,
): boolean {
  // Anime peach skin tones: warm hue, mid-high lightness, monotonic R > G > B.
  if (h >= 4 && h <= 46 && l >= 0.56 && l <= 0.95 && s >= 0.13 && s <= 0.78 && r > g && g > b) {
    return true;
  }
  // Soft warm blush cheeks.
  if ((h >= 340 || h <= 12) && l >= 0.68 && s <= 0.65) {
    return true;
  }
  return false;
}

const recolorCache = new Map<string, string>();
const inflight = new Map<string, Promise<string>>();

function renderRecoloredDataUrl(baseUrl: string, variant: number): Promise<string> {
  const key = `${baseUrl}#${variant}`;
  const cached = recolorCache.get(key);
  if (cached) return Promise.resolve(cached);
  const existing = inflight.get(key);
  if (existing) return existing;

  const palette = PALETTE_VARIANTS[variant];
  if (!palette || variant === 0) return Promise.resolve(baseUrl);

  const promise = new Promise<string>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve(baseUrl);
          return;
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          resolve(baseUrl);
          return;
        }
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, w, h);
        const data = imageData.data;

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 16) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const [hue, sat, light] = rgbToHsl(r, g, b);
          // Preserve dark pixel outlines/eyes and pure whites/neutrals.
          if (light < 0.22 || sat < 0.13) continue;
          // Preserve peach skin tones and warm blush cheeks.
          if (isProtectedSkinOrBlush(r, g, b, hue, sat, light)) continue;

          const newHue = (hue + palette.hueShift + 360) % 360;
          const newSat = Math.max(0.08, Math.min(0.95, sat * palette.satMul));
          const newLight = Math.max(0.18, Math.min(0.92, light + palette.lightShift));
          const [nr, ng, nb] = hslToRgb(newHue, newSat, newLight);
          data[i] = nr;
          data[i + 1] = ng;
          data[i + 2] = nb;
        }

        ctx.putImageData(imageData, 0, 0);
        const url = canvas.toDataURL("image/png");
        recolorCache.set(key, url);
        resolve(url);
      } catch {
        resolve(baseUrl);
      } finally {
        inflight.delete(key);
      }
    };
    img.onerror = () => {
      inflight.delete(key);
      resolve(baseUrl);
    };
    img.src = baseUrl;
  });

  inflight.set(key, promise);
  return promise;
}

// SSR-safe hook: returns baseUrl immediately during server rendering or for
// variant 0, and upgrades to the cached skin-preserving recolored data URL in
// the browser. Silently falls back to baseUrl if canvas recoloring is blocked.
export function useRecoloredAvatar(baseUrl: string, variant: number): string {
  const safeVariant = ((variant % PALETTE_VARIANTS.length) + PALETTE_VARIANTS.length) % PALETTE_VARIANTS.length;
  const key = `${baseUrl}#${safeVariant}`;
  const isBrowser = typeof window !== "undefined" && typeof document !== "undefined";
  const [resolved, setResolved] = useState<{ key: string; url: string }>(() => {
    if (safeVariant === 0 || !isBrowser) return { key, url: baseUrl };
    return { key, url: recolorCache.get(key) ?? baseUrl };
  });

  useEffect(() => {
    if (safeVariant === 0 || !isBrowser) return;
    const cached = recolorCache.get(key);
    if (cached) {
      if (resolved.key !== key || resolved.url !== cached) {
        setResolved({ key, url: cached });
      }
      return;
    }
    let active = true;
    renderRecoloredDataUrl(baseUrl, safeVariant).then((url) => {
      if (active) setResolved({ key, url });
    });
    return () => {
      active = false;
    };
  }, [baseUrl, safeVariant, key, isBrowser]);

  if (safeVariant === 0 || !isBrowser) return baseUrl;
  return resolved.key === key ? resolved.url : recolorCache.get(key) ?? baseUrl;
}
