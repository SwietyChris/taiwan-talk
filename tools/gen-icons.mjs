// tools/gen-icons.mjs — generates PWA PNG icons without any dependencies.
// Draws a dark rounded square with a white chat bubble + pink dots (the
// 台灣Talk mark). Run: node tools/gen-icons.mjs

import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";

function crc32(buf) {
  let table = crc32.table;
  if (!table) {
    table = crc32.table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
  }
  let crc = -1;
  for (let i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ table[(crc ^ buf[i]) & 0xff];
  return (crc ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function png(width, height, rgba) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (edge, dist) => clamp01((edge - dist) * 1.5); // ~antialias

function lerp(a, b, t) { return a + (b - a) * t; }

function sdRoundRect(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - (hw - r);
  const dy = Math.abs(py - cy) - (hh - r);
  const ax = Math.max(dx, 0), ay = Math.max(dy, 0);
  return Math.hypot(ax, ay) + Math.min(Math.max(dx, dy), 0) - r;
}

function drawIcon(size, { maskable = false } = {}) {
  const px = Buffer.alloc(size * size * 4);
  const S = (v) => (v / 512) * size; // scale helper
  // content scale: maskable icons need the logo inside the 80% safe zone
  const k = maskable ? 0.68 : 1.0;
  const cx = size / 2, cy = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      // background: vertical gradient dark indigo
      const t = y / size;
      let r = lerp(29, 43, t), g = lerp(33, 36, t), b = lerp(48, 64, t);
      let a = 255;
      // background rounded square (full bleed for maskable; inset for others)
      if (!maskable) {
        const d = sdRoundRect(x + 0.5, y + 0.5, cx, cy, size * 0.487, size * 0.487, size * 0.104);
        const inside = smooth(0, d);
        a = Math.round(inside * 255);
      }
      // chat bubble: white circle
      const bx = x + 0.5, by = y + 0.5;
      const bubbleR = S(150) * k;
      const bubbleCy = cy - S(6) * k;
      const dBubble = Math.hypot(bx - cx, by - bubbleCy) - bubbleR;
      // tail: triangle from bubble bottom going down-left (like LINE's logo)
      const t1 = { x: cx - S(62) * k, y: bubbleCy + S(120) * k };
      const t2 = { x: cx + S(8) * k, y: bubbleCy + S(205) * k };
      const t3 = { x: cx + S(66) * k, y: bubbleCy + S(122) * k };
      const dTail = sdTriangle(bx, by, t1, t2, t3);
      const white = Math.max(smooth(0, dBubble), smooth(0, dTail));
      if (white > 0) {
        r = lerp(r, 255, white); g = lerp(g, 255, white); b = lerp(b, 255, white);
      }
      // three dots: accent pink #ff5d73
      const dotR = S(19) * k;
      const dots = [-S(66), 0, S(66)].map((dx) => ({ x: cx + dx * k, y: bubbleCy }));
      let dotA = 0;
      for (const d of dots) dotA = Math.max(dotA, smooth(0, Math.hypot(bx - d.x, by - d.y) - dotR));
      if (dotA > 0) {
        r = lerp(r, 255, dotA); g = lerp(g, 93, dotA); b = lerp(b, 115, dotA);
      }
      px[i] = Math.round(r); px[i + 1] = Math.round(g); px[i + 2] = Math.round(b); px[i + 3] = a;
    }
  }
  return png(size, size, px);
}

// signed distance to triangle (iq's formula)
function sdTriangle(px, py, p0, p1, p2) {
  const e = [
    [p2.x - p1.x, p2.y - p1.y],
    [p0.x - p2.x, p0.y - p2.y],
    [p1.x - p0.x, p1.y - p0.y],
  ];
  const v = [
    [px - p1.x, py - p1.y],
    [px - p2.x, py - p2.y],
    [px - p0.x, py - p0.y],
  ];
  let d = Infinity;
  for (let i = 0; i < 3; i++) {
    const dot = v[i][0] * e[i][0] + v[i][1] * e[i][1];
    const len2 = e[i][0] ** 2 + e[i][1] ** 2;
    const t = clamp01(dot / len2);
    const dx = v[i][0] - t * e[i][0], dy = v[i][1] - t * e[i][1];
    d = Math.min(d, dx * dx + dy * dy);
  }
  const cross = (v[0][0] * e[0][1] - v[0][1] * e[0][0]) < 0 ||
    (v[1][0] * e[1][1] - v[1][1] * e[1][0]) < 0 ||
    (v[2][0] * e[2][1] - v[2][1] * e[2][0]) < 0;
  return cross ? -Math.sqrt(d) : Math.sqrt(d);
}

mkdirSync(new URL("../icons/", import.meta.url), { recursive: true });
const base = new URL("../icons/", import.meta.url);
writeFileSync(new URL("icon-192.png", base), drawIcon(192));
writeFileSync(new URL("icon-512.png", base), drawIcon(512));
writeFileSync(new URL("icon-512-maskable.png", base), drawIcon(512, { maskable: true }));
console.log("icons written: icon-192.png, icon-512.png, icon-512-maskable.png");
