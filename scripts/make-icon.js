// Generates the app icons: a rounded square with the Ukrainian flag.
//   electron/icon.png      1024px, full-bleed (Windows, window icon, favicon)
//   electron/icon-mac.png  1024px on Apple's icon grid (824px body, transparent margin), converted to .icns at build time
//   public/icon-192.png, icon-512.png       phone web app icons (rounded)
//   public/icon-maskable-512.png             full-bleed square: Android crops it to its own shape
//   public/apple-touch-icon.png             180px full-bleed square: iOS rounds the corners itself
// Run: node scripts/make-icon.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const BLUE = [0, 87, 183], YELLOW = [255, 215, 0];

// Rounded square of side `size` at offset `pad`, corner radius `r`, with 1px anti-aliasing.
function render(S, pad, size, r) {
  const coverage = (x, y) => {
    if (x < pad || y < pad || x > pad + size || y > pad + size) return 0;
    const cx = Math.min(Math.max(x, pad + r), pad + size - r), cy = Math.min(Math.max(y, pad + r), pad + size - r);
    return Math.max(0, Math.min(1, r - Math.hypot(x - cx, y - cy) + 0.5));
  };
  const raw = Buffer.alloc((S * 4 + 1) * S);
  for (let y = 0; y < S; y++) {
    raw[y * (S * 4 + 1)] = 0; // filter: none
    for (let x = 0; x < S; x++) {
      const c = y < pad + size / 2 ? BLUE : YELLOW;
      const o = y * (S * 4 + 1) + 1 + x * 4;
      raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2]; raw[o + 3] = Math.round(coverage(x + 0.5, y + 0.5) * 255);
    }
  }
  return raw;
}

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = buf => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
}
// Square PNG of side S; pad, size and r are fractions of S.
function png(S, pad, size, r) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(S, 0); ihdr.writeUInt32BE(S, 4); ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(render(S, pad * S, size * S, r * S))), chunk('IEND', Buffer.alloc(0)),
  ]);
}
const dir = path.join(__dirname, '..', 'electron');
const pub = path.join(__dirname, '..', 'public');
fs.writeFileSync(path.join(dir, 'icon.png'), png(1024, 0, 1, 192 / 1024));
fs.writeFileSync(path.join(dir, 'icon-mac.png'), png(1024, 100 / 1024, 824 / 1024, 185 / 1024));
fs.copyFileSync(path.join(dir, 'icon.png'), path.join(pub, 'icon.png'));
for (const n of [192, 512]) fs.writeFileSync(path.join(pub, `icon-${n}.png`), png(n, 0, 1, 192 / 1024));
fs.writeFileSync(path.join(pub, 'icon-maskable-512.png'), png(512, 0, 1, 0));
fs.writeFileSync(path.join(pub, 'apple-touch-icon.png'), png(180, 0, 1, 0));
console.log('wrote electron/icon.png, electron/icon-mac.png and the web app icons in public/');
