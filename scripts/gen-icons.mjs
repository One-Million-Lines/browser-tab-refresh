// Generates brand PNG icons (no external deps): a rounded blue square with a
// white circular "refresh" arrow. Encodes PNG in pure Node.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(__dirname, '../public/icons');

const BLUE = [37, 99, 235]; // #2563eb
const WHITE = [255, 255, 255];

function makeIcon(size) {
  const buf = new Uint8Array(size * size * 4); // RGBA, transparent
  const radius = size * 0.22;

  const setPx = (x, y, [cr, cg, cb], a = 255) => {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = (y * size + x) * 4;
    buf[i] = cr;
    buf[i + 1] = cg;
    buf[i + 2] = cb;
    buf[i + 3] = a;
  };

  // Rounded-rectangle background.
  const inRounded = (x, y) => {
    const cx = Math.min(Math.max(x, radius), size - 1 - radius);
    const cy = Math.min(Math.max(y, radius), size - 1 - radius);
    const dx = x - cx;
    const dy = y - cy;
    return dx * dx + dy * dy <= radius * radius;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (inRounded(x, y)) setPx(x, y, BLUE, 255);
    }
  }

  // Circular refresh arrow: an annulus with a gap, plus an arrowhead.
  const cx = size / 2;
  const cy = size / 2;
  const rMid = size * 0.30;
  const band = Math.max(1.4, size * 0.075);
  // Gap centered near the top-right (open ring), in radians.
  const gapStart = -0.9;
  const gapEnd = 0.35;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (Math.abs(dist - rMid) > band) continue;
      let ang = Math.atan2(dy, dx); // -PI..PI, 0 = +x (right), grows clockwise (y down)
      if (ang > gapStart && ang < gapEnd) continue; // leave the gap open
      setPx(x, y, WHITE);
    }
  }

  // Arrowhead at the ring gap (top-right), pointing roughly downward/clockwise.
  const headAng = gapEnd;
  const hx = cx + rMid * Math.cos(headAng);
  const hy = cy + rMid * Math.sin(headAng);
  const headR = size * 0.14;
  for (let t = 0; t < headR; t += 0.5) {
    const half = (headR - t) * 0.85;
    for (let s = -half; s <= half; s += 0.5) {
      // Triangle pointing outward along the tangent.
      const px = hx + Math.cos(headAng + Math.PI / 2) * t + Math.cos(headAng) * s;
      const py = hy + Math.sin(headAng + Math.PI / 2) * t + Math.sin(headAng) * s;
      setPx(px, py, WHITE);
    }
  }

  return buf;
}

/* ----------------------------- PNG encoder ----------------------------- */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])), 0);
  return Buffer.concat([len, typeBytes, data, crcBuf]);
}

function encodePng(size, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    Buffer.from(rgba.buffer, y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

mkdirSync(OUT, { recursive: true });
for (const size of [16, 32, 48, 128]) {
  const png = encodePng(size, makeIcon(size));
  writeFileSync(resolve(OUT, `icon-${size}.png`), png);
  console.log(`icons/icon-${size}.png (${png.length} bytes)`);
}
console.log('Icons generated.');
