// Genera le icone PNG dell'app senza dipendenze: `npm run icons`.
// Disegno: sfondo verde scuro con un anello bianco "a indicatore" (quanto resta del mese).
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function png(size, pixel) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixel(x, y);
      const i = y * (size * 3 + 1) + 1 + x * 3;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const TOP = [15, 107, 88];
const BOTTOM = [9, 66, 55];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function draw(size, scale) {
  const c = size / 2;
  const rOut = size * 0.3 * scale;
  const rIn = size * 0.205 * scale;
  const rMid = (rOut + rIn) / 2;
  const capR = (rOut - rIn) / 2;
  // Arco pieno da ore 12 in senso orario per 250°
  const start = -Math.PI / 2;
  const sweep = (250 / 360) * Math.PI * 2;
  const end = start + sweep;
  const capA = [c + rMid * Math.cos(start), c + rMid * Math.sin(start)];
  const capB = [c + rMid * Math.cos(end), c + rMid * Math.sin(end)];
  const S = 4;

  return (x, y) => {
    let full = 0;
    let faint = 0;
    for (let sy = 0; sy < S; sy++) {
      for (let sx = 0; sx < S; sx++) {
        const px = x + (sx + 0.5) / S;
        const py = y + (sy + 0.5) / S;
        const dx = px - c;
        const dy = py - c;
        const d = Math.hypot(dx, dy);
        let inArc = false;
        if (d >= rIn && d <= rOut) {
          let a = Math.atan2(dy, dx) - start;
          while (a < 0) a += Math.PI * 2;
          if (a <= sweep) inArc = true;
          else faint++;
        }
        if (!inArc && (Math.hypot(px - capA[0], py - capA[1]) <= capR || Math.hypot(px - capB[0], py - capB[1]) <= capR)) inArc = true;
        if (inArc) full++;
      }
    }
    const bg = mix(TOP, BOTTOM, y / size);
    const withFaint = mix(bg, [255, 255, 255], (faint / (S * S)) * 0.28);
    return mix(withFaint, [255, 255, 255], full / (S * S)).map(Math.round);
  };
}

const out = new URL('../public/icons/', import.meta.url);
mkdirSync(out, { recursive: true });
const files = [
  ['icon-192.png', 192, 1],
  ['icon-512.png', 512, 1],
  ['apple-touch-icon.png', 180, 1],
  ['icon-maskable-512.png', 512, 0.82],
];
for (const [name, size, scale] of files) {
  writeFileSync(new URL(name, out), png(size, draw(size, scale)));
  console.log('ok', name);
}
