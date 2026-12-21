/** Local GIF89a exporter for the self-contained Mentions SVG renderer. */
export const GRAPH_GIF_MAX_FRAMES = 240;
const MAX_BYTES = 32 * 1024 * 1024;
const TRANSPARENT = 255;

type Options = {
  count: number;
  render: (frame: number) => SVGSVGElement;
  progress: (value: number) => void;
  signal: AbortSignal;
};

// A fixed palette avoids changes in colour between frames. Supplement the RGB
// cube with greys, graph inks and the dark canvas colours. Reserve 255 for skips.
function makePalette() {
  const values: number[] = [];
  for (let r = 0; r <= 255; r += 51)
    for (let g = 0; g <= 255; g += 51)
      for (let b = 0; b <= 255; b += 51) values.push(r, g, b);
  for (let v = 10; v <= 230; v += 10) values.push(v, v, v);
  for (const rgb of [
    0x09090b, 0x141417, 0x17171b, 0x1d201d, 0x29292f, 0x40404b,
    0x71a6fa, 0xeac553, 0x7e8599, 0x83b968, 0xf5f5f7, 0x9898a4,
    0xffe584, 0xeda140, 0x351921, 0xafbdcf,
  ]) values.push(rgb >> 16, (rgb >> 8) & 255, rgb & 255);
  return Uint8Array.from([...values, 0, 0, 0]);
}
const palette = makePalette();

function nearest(r: number, g: number, b: number) {
  let best = Infinity, index = 0;
  for (let i = 0; i < TRANSPARENT * 3; i += 3) {
    const d = 3 * (r - palette[i]) ** 2 + 4 * (g - palette[i + 1]) ** 2 +
      2 * (b - palette[i + 2]) ** 2;
    if (d < best) {
      index = i / 3;
      best = d;
      if (!d) break;
    }
  }
  return index;
}

function header(w: number, h: number) {
  return new Uint8Array([
    71, 73, 70, 56, 57, 97, // GIF89a
    w, w >> 8, h, h >> 8, 0xf7, 0, 0, ...palette,
    0x21, 0xff, 11, ...new TextEncoder().encode("NETSCAPE2.0"), 3, 1, 0, 0, 0,
  ]);
}

// Encode one cropped image directly into GIF sub-blocks, in LSB-first order.
// An input pixel costs at most 12 bits plus occasional clears and block lengths.
function encode(pixels: Uint8Array, stride: number, x: number, y: number, w: number, h: number) {
  const out = new Uint8Array(w * h * 2 + 32);
  out.set([
    0x21, 0xf9, 4, 5, 12, 0, TRANSPARENT, 0, // Keep previous frame, 120 ms.
    0x2c, x, x >> 8, y, y >> 8, w, w >> 8, h, h >> 8, 0, 8,
  ]);
  let block = 19, pos = 20;
  function byte(value: number) {
    if (pos - block === 256) {
      out[block] = 255;
      block = pos++;
    }
    out[pos++] = value;
  }

  const clear = 256, end = 257;
  const dict = new Map<number, number>();
  let next = 258, width = 9, bits = 0, pending = 0;
  function emit(code: number) {
    pending |= code << bits;
    bits += width;
    while (bits >= 8) {
      byte(pending);
      pending >>>= 8;
      bits -= 8;
    }
    // The decoder adds the previous dictionary entry after reading this code.
    if (next === 1 << width && width < 12) width++;
  }
  emit(clear);
  let prefix = -1;
  for (let row = y; row < y + h; row++) {
    const start = row * stride + x;
    for (let i = start; i < start + w; i++) {
      const value = pixels[i];
      if (prefix < 0) { prefix = value; continue; }
      const key = (prefix << 8) | value;
      const found = dict.get(key);
      if (found !== undefined) {
        prefix = found;
        continue;
      }
      emit(prefix);
      if (next < 4096) dict.set(key, next++);
      else {
        emit(clear);
        dict.clear();
        next = 258;
        width = 9;
      }
      prefix = value;
    }
  }
  emit(prefix);
  emit(end);
  if (bits) byte(pending);
  out[block] = pos - block - 1;
  out[pos++] = 0;
  // Snapshot just the encoded bytes, allowing the full scratch buffer to be freed.
  return new Blob([out.subarray(0, pos)]);
}

function delta(rgba: Uint8ClampedArray, previous: Uint8Array, cache: Uint8Array, w: number, h: number) {
  const pixels = new Uint8Array(previous.length);
  let left = w, top = h, right = -1, bottom = -1;
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
      const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      let index = cache[key];
      if (index === TRANSPARENT) cache[key] = index = nearest(r, g, b);
      if (previous[i] === index) {
        pixels[i] = TRANSPARENT;
        continue;
      }
      previous[i] = pixels[i] = index;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  }
  // A one-pixel transparent image retains the duration of a stationary frame.
  if (right < 0) return encode(pixels, w, 0, 0, 1, 1);
  return encode(pixels, w, left, top, right - left + 1, bottom - top + 1);
}

async function draw(svg: SVGSVGElement, ctx: CanvasRenderingContext2D, signal: AbortSignal) {
  const { width, height } = ctx.canvas;
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.setAttribute("width", String(width));
  copy.setAttribute("height", String(height));
  copy.setAttribute("preserveAspectRatio", "xMidYMid meet");
  const source = new XMLSerializer().serializeToString(copy);
  const image = new Image();
  const url = URL.createObjectURL(new Blob([source], { type: "image/svg+xml" }));
  let cleanup: (() => void) | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      const abort = () => reject(signal.reason);
      const fail = () => reject(new Error("Cannot rasterize graph SVG"));
      const timer = setTimeout(fail, 15000);
      signal.addEventListener("abort", abort, { once: true });
      cleanup = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
      };
      image.onload = () => resolve();
      image.onerror = fail;
      image.src = url;
    });
    signal.throwIfAborted();
    ctx.fillStyle = "#09090b";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height);
  } finally {
    cleanup?.();
    image.onload = image.onerror = null;
    image.removeAttribute("src");
    URL.revokeObjectURL(url);
  }
}

export async function exportGraphGif({ count, render, progress, signal }: Options): Promise<Blob> {
  if (!Number.isInteger(count) || count < 1 || count > GRAPH_GIF_MAX_FRAMES)
    throw new RangeError("GIF frame count must be between 1 and " + GRAPH_GIF_MAX_FRAMES);
  signal.throwIfAborted();
  progress(0);
  signal.throwIfAborted();
  const first = render(0);
  const { width, height } = first.viewBox.baseVal;
  if (!(width > 0 && height > 0 && Number.isFinite(width + height)))
    throw new RangeError("Invalid SVG viewBox");
  const scale = Math.min(2, 960 / Math.max(width, height));
  const canvas = document.createElement("canvas");
  const w = canvas.width = Math.max(1, Math.round(width * scale));
  const h = canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
  if (!ctx) throw new Error("Canvas 2D is unavailable");
  const previous = new Uint8Array(w * h).fill(TRANSPARENT);
  const cache = new Uint8Array(32768).fill(TRANSPARENT);
  const start = header(w, h);
  const parts: BlobPart[] = [start];
  let size = start.length + 1;
  try {
    for (let frame = 0; frame < count; frame++) {
      signal.throwIfAborted();
      const svg = frame ? render(frame) : first;
      signal.throwIfAborted();
      await draw(svg, ctx, signal);
      const encoded = delta(ctx.getImageData(0, 0, w, h).data, previous, cache, w, h);
      size += encoded.size;
      if (size > MAX_BYTES) throw new RangeError("GIF exceeds 32 MiB");
      parts.push(encoded);
      progress((frame + 1) / count);
      signal.throwIfAborted();
    }
    parts.push(new Uint8Array([0x3b]));
    return new Blob(parts, { type: "image/gif" });
  } finally {
    canvas.width = canvas.height = 0;
  }
}

