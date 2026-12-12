// Draws the toolbar/store icon (a sea-glass ring with a gap, like a timer) as PNGs
// in public/icon/. No dependencies: 4x supersampled coverage, written with zlib.
// Run: node scripts/gen-icons.mjs
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const SEA = [0x1d, 0x84, 0x78];
const INK = [0x10, 0x20, 0x2a];

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (const b of buf) {
    c = (crc ^ b) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(size, pixel) {
  const rows = [];
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 4);
    for (let x = 0; x < size; x++) row.set(pixel(x, y), 1 + x * 4);
    rows.push(row);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Shape in unit coordinates (0..1): ring with a gap at the top right, and a centre dot. */
function sample(u, v) {
  const dx = u - 0.5, dy = v - 0.5;
  const r = Math.hypot(dx, dy);
  const angle = (Math.atan2(dx, -dy) + 2 * Math.PI) % (2 * Math.PI); // 0 at 12 o'clock, clockwise
  if (r >= 0.3 && r <= 0.44 && !(angle > 0.25 && angle < 1.0)) return SEA;
  if (r <= 0.11) return INK;
  return null;
}

for (const size of [16, 32, 48, 96, 128]) {
  const ss = 4;
  const file = png(size, (x, y) => {
    let hits = 0, rgb = SEA;
    for (let i = 0; i < ss; i++)
      for (let j = 0; j < ss; j++) {
        const c = sample((x + (i + 0.5) / ss) / size, (y + (j + 0.5) / ss) / size);
        if (c) { hits++; rgb = c; }
      }
    return [...rgb, Math.round((hits / (ss * ss)) * 255)];
  });
  writeFileSync(new URL(`../public/icon/${size}.png`, import.meta.url), file);
}
console.log('icons written to public/icon/');
