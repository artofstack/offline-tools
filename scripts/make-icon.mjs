// assets/icon.ico 와 assets/icon.png 를 만든다. 어두운 타일 위에 주황색 다운로드 화살표와 받침.
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const ICO_SIZES = [16, 20, 24, 32, 40, 48, 64, 256];
const TILE = [0x0a, 0x09, 0x08];
const EDGE = [0x3a, 0x2c, 0x24];
const GLYPH = [0xf0, 0x80, 0x5a];
const SAMPLES = 4;
const OUT_DIR = new URL('../assets/', import.meta.url);

function segmentDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function roundedRectDistance(px, py, inset, radius) {
  const qx = Math.abs(px - 0.5) - (0.5 - inset - radius);
  const qy = Math.abs(py - 0.5) - (0.5 - inset - radius);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
}

// 한 점의 색과 불투명도. 좌표는 타일 기준 0..1.
function shade(px, py, size) {
  const tile = roundedRectDistance(px, py, 0.03, 0.2);
  if (tile > 0) return null;
  const half = Math.max(0.05, 0.85 / size);
  const glyph = Math.min(
    segmentDistance(px, py, 0.5, 0.22, 0.5, 0.58),
    segmentDistance(px, py, 0.33, 0.43, 0.5, 0.6),
    segmentDistance(px, py, 0.67, 0.43, 0.5, 0.6),
    segmentDistance(px, py, 0.26, 0.76, 0.74, 0.76),
  );
  if (glyph <= half) return GLYPH;
  if (tile > -Math.max(0.025, 0.7 / size)) return EDGE;
  return TILE;
}

function render(size) {
  const rgba = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, hits = 0;
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const color = shade((x + (sx + 0.5) / SAMPLES) / size, (y + (sy + 0.5) / SAMPLES) / size, size);
          if (!color) continue;
          r += color[0]; g += color[1]; b += color[2]; hits++;
        }
      }
      const i = (y * size + x) * 4;
      if (hits) rgba.set([r / hits, g / hits, b / hits, (255 * hits) / SAMPLES ** 2], i);
    }
  }
  return rgba;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function png(size, rgba) {
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) rgba.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// 작은 항목은 BMP 로 담는다. PNG 로 담으면 읽지 못하는 Windows 로더가 있다.
function dib(size, rgba) {
  const header = Buffer.alloc(40);
  const maskRow = Math.ceil(size / 32) * 4;
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const from = (y * size + x) * 4;
      const to = ((size - 1 - y) * size + x) * 4;
      pixels.set([rgba[from + 2], rgba[from + 1], rgba[from], rgba[from + 3]], to);
    }
  }
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(size, 4);
  header.writeInt32LE(size * 2, 8);
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  header.writeUInt32LE(pixels.length + maskRow * size, 20);
  return Buffer.concat([header, pixels, Buffer.alloc(maskRow * size)]);
}

function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const entries = images.map(({ size, data }) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size % 256, 0);
    entry.writeUInt8(size % 256, 1);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += data.length;
    return entry;
  });
  return Buffer.concat([header, ...entries, ...images.map((image) => image.data)]);
}

const images = ICO_SIZES.map((size) => {
  const rgba = render(size);
  return { size, data: size === 256 ? png(size, rgba) : dib(size, rgba) };
});
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(new URL('icon.ico', OUT_DIR), ico(images));
writeFileSync(new URL('icon.png', OUT_DIR), images.at(-1).data);
console.log(`assets/icon.ico (${ICO_SIZES.join(', ')}px), assets/icon.png (256px)`);
