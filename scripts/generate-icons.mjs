// Generator ikon PWA sementara (tanpa dependensi):
//   node scripts/generate-icons.mjs
// Menghasilkan ikon 192/512/maskable + apple-touch-icon dengan latar gradien pink→biru.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "public", "icons");
mkdirSync(outDir, { recursive: true });

const PINK = [244, 143, 177];
const BLUE = [127, 179, 245];
const INK = [13, 15, 19];

function crc32(buf) {
  let c;
  const table = [];
  for (let n = 0; n < 256; n++) {
    c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  let crc = 0xffffffff;
  for (const b of buf) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/**
 * Gambar "dompet" sederhana: badan membulat, tutup, dan kancing.
 * Semua dalam koordinat ternormalisasi 0..1.
 */
function inRoundedRect(x, y, x0, y0, x1, y1, r) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

function drawIcon(size, { maskable = false } = {}) {
  const buf = Buffer.alloc(size * size * 4);
  const safe = maskable ? 0.62 : 0.72;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const x = px / size;
      const y = py / size;
      const t = (x + y) / 2;

      let r = Math.round(PINK[0] + (BLUE[0] - PINK[0]) * t);
      let g = Math.round(PINK[1] + (BLUE[1] - PINK[1]) * t);
      let b = Math.round(PINK[2] + (BLUE[2] - PINK[2]) * t);

      // Widget seperti kartu di tengah
      const w = safe;
      const x0 = (1 - w) / 2;
      const y0 = 0.36;
      const x1 = 1 - x0;
      const y1 = 0.36 + w * 0.55;
      const inside =
        inRoundedRect(x, y, x0, y0, x1, y1, 0.09) ||
        inRoundedRect(x, y, x0 + 0.06, y0 - 0.08, x1 - 0.2, y0 + 0.04, 0.06);
      if (inside) {
        r = INK[0];
        g = INK[1];
        b = INK[2];
      }

      // kancing
      if ((x - (x1 - 0.09)) ** 2 + (y - (y0 + (y1 - y0) / 2)) ** 2 <= 0.035 ** 2) {
        r = PINK[0];
        g = PINK[1];
        b = PINK[2];
      }
      // strip aksen di dalam kartu
      if (
        inRoundedRect(x, y, x0 + 0.06, y0 + 0.12, x0 + 0.3, y0 + 0.18, 0.02) ||
        inRoundedRect(x, y, x0 + 0.06, y0 + 0.24, x0 + 0.22, y0 + 0.3, 0.02)
      ) {
        r = BLUE[0];
        g = BLUE[1];
        b = BLUE[2];
      }

      const i = (py * size + px) * 4;
      buf[i] = r;
      buf[i + 1] = g;
      buf[i + 2] = b;
      buf[i + 3] = 255;
    }
  }
  return encodePng(size, size, buf);
}

writeFileSync(join(outDir, "icon-192.png"), drawIcon(192));
writeFileSync(join(outDir, "icon-512.png"), drawIcon(512));
writeFileSync(join(outDir, "maskable-512.png"), drawIcon(512, { maskable: true }));
writeFileSync(join(root, "public", "apple-icon.png"), drawIcon(180));
// Ikon native (Android mipmap & iOS AppIcon 1024x1024 butuh PNG tanpa alpha).
writeFileSync(join(outDir, "native-1024.png"), drawIcon(1024));
console.log("Ikon PWA & native dibuat di public/icons/ dan public/apple-icon.png");
