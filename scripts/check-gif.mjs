// Run with node --experimental-strip-types scripts/check-gif.mjs. Uses an
// in-memory raster fixture, not a network, browser, or native graphics package.
import assert from "node:assert/strict";
import { exportGraphGif, GRAPH_GIF_MAX_FRAMES } from "../lib/graph-gif.ts";

let frame = 0, load = () => {}, cleanup = 0;
let raster;
globalThis.XMLSerializer = class {
  serializeToString() { return "<svg/>"; }
};
globalThis.Image = class {
  set src(url) {
    assert.ok(url.startsWith("blob:"));
    queueMicrotask(() => {
      load();
      this.onload?.();
    });
  }
  removeAttribute() { cleanup++; }
};
globalThis.document = {
  createElement(tag) {
    assert.equal(tag, "canvas");
    return {
      getContext() {
        return {
          canvas: this, fillRect() {}, drawImage() {},
          getImageData: () => ({ data: raster(frame, this.width, this.height) }),
        };
      },
    };
  },
};

function options(count, width = 160, height = 120) {
  const controller = new AbortController(), renders = [], updates = [];
  return {
    count, controller, signal: controller.signal, renders, updates,
    progress: value => updates.push(value),
    render(index) {
      renders.push(index);
      frame = index;
      return {
        viewBox: { baseVal: { width, height } },
        cloneNode: () => ({ setAttribute() {} }),
      };
    },
  };
}

// A simple, independent reader for our GIF subset, including variable-width
// LZW, concatenated sub-blocks, cropped rectangles and retained pixels.
function verify(bytes, samples, width, height) {
  let pos = 0;
  const read = n => bytes.subarray(pos, pos += n);
  const byte = () => bytes[pos++];
  const word = () => byte() | (byte() << 8);
  const ascii = n => new TextDecoder().decode(read(n));
  assert.equal(ascii(6), "GIF89a");
  assert.deepEqual([word(), word(), byte()], [width, height, 0xf7]);
  read(2);
  const table = read(768);
  read(3);
  assert.equal(ascii(11), "NETSCAPE2.0");
  assert.deepEqual([...read(5)], [3, 1, 0, 0, 0]);
  const image = new Uint8ClampedArray(width * height * 4);
  let clears = 0;
  const bounds = [];
  for (const expected of samples) {
    assert.deepEqual([...read(8)], [33, 249, 4, 5, 12, 0, 255, 0]);
    assert.equal(byte(), 44);
    const x = word(), y = word(), w = word(), h = word();
    bounds.push([x, y, w, h]);
    assert.deepEqual([byte(), byte()], [0, 8]);
    const compressed = [];
    for (let n = byte(); n; n = byte()) compressed.push(...read(n));
    let dict, size = 9, previous, count = 0, bit = 0;
    for (;;) {
      assert.ok(bit < compressed.length * 8);
      const offset = bit >> 3;
      const bits = compressed[offset] | (compressed[offset + 1] << 8) | (compressed[offset + 2] << 16);
      const code = (bits >> (bit % 8)) & ((1 << size) - 1);
      bit += size;
      if (code === 257) break;
      if (code === 256) {
        clears++;
        dict = Array.from({ length: 258 }, (_, i) => [i]);
        size = 9;
        previous = null;
        continue;
      }
      const values = code === dict.length ? previous.concat(previous[0]) : dict[code];
      assert.ok(values);
      for (const index of values) {
        const target = ((y + Math.floor(count / w)) * width + x + count % w) * 4;
        if (index !== 255) {
          image.set(table.subarray(index * 3, index * 3 + 3), target);
          image[target + 3] = 255;
        }
        count++;
      }
      if (previous && dict.length < 4096) {
        dict.push(previous.concat(values[0]));
        if (dict.length === 1 << size && size < 12) size++;
      }
      previous = values;
    }
    assert.equal(count, w * h);
    assert.deepEqual(image, expected);
  }
  assert.equal(byte(), 59);
  assert.equal(pos, bytes.length);
  return { clears, bounds };
}

const samples = [];
let seed = 19;
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return (seed >>> 16) % 216;
}
raster = (index, w, h) => {
  const pixels = index ? samples[index - 1].slice() : new Uint8ClampedArray(w * h * 4);
  if (index === 0 || index === 3) {
    for (let i = 0; i < w * h; i++) {
      const v = random();
      pixels.set([Math.floor(v / 36) * 51, (Math.floor(v / 6) % 6) * 51, (v % 6) * 51, 255], i * 4);
    }
  } else if (index === 1) {
    for (const [x, y] of [[37, 22], [44, 41]]) pixels[(y * w + x) * 4] ^= 255;
  }
  samples.push(pixels);
  return pixels;
};
const test = options(4);
const blob = await exportGraphGif(test);
assert.equal(blob.type, "image/gif");
assert.deepEqual(test.renders, [0, 1, 2, 3]);
assert.deepEqual(test.updates, [0, 0.25, 0.5, 0.75, 1]);
const buffer = new Uint8Array(await blob.arrayBuffer());
const { clears, bounds } = verify(buffer, samples, 320, 240);
assert.ok(clears > 4);
assert.deepEqual(bounds, [[0,0,320,240],[37,22,8,20],[0,0,1,1],[0,0,320,240]]);

raster = (_, w, h) => new Uint8ClampedArray(w * h * 4).fill(255);
const large = await exportGraphGif(options(1, 34000, 17000));
verify(new Uint8Array(await large.arrayBuffer()), [raster(0, 960, 480)], 960, 480);
const limit = options(GRAPH_GIF_MAX_FRAMES, 1, 1);
await exportGraphGif(limit);
assert.equal(limit.renders.length, GRAPH_GIF_MAX_FRAMES);
for (const count of [0, 1.5, GRAPH_GIF_MAX_FRAMES + 1])
  await assert.rejects(exportGraphGif(options(count)), RangeError);
await assert.rejects(exportGraphGif(options(1, 0)), RangeError);
const cancelled = options(4);
cancelled.controller.abort();
await assert.rejects(exportGraphGif(cancelled), { name: "AbortError" });
assert.deepEqual(cancelled.renders, []);
const partial = options(4);
load = () => { if (frame === 1) partial.controller.abort(); };
const before = cleanup;
await assert.rejects(exportGraphGif(partial), { name: "AbortError" });
assert.equal(cleanup, before + 2);
assert.deepEqual(partial.updates, [0, 0.25]);
assert.deepEqual(partial.renders, [0, 1]);
console.log("PASS GIF pixel round-trip, loop, timing, LZW resets, crop, repeated frames, limits, progress and cancellation.");
