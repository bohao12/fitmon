// Turns an SVG drawing into crisp pixel art: render at 1 px per grid cell, snap every pixel
// to the nearest colour that appears in the drawing (no blurry in-between shades), then scale up.
const zlib = require('zlib');
const { Resvg } = require('@resvg/resvg-js');

function hexColours(svg) {
  const set = new Set((svg.match(/#[0-9a-fA-F]{6}\b/g) || []).map(h => h.toLowerCase()));
  return [...set].map(h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
}

// -> { w, h, px: Uint8Array RGBA } at grid resolution, alpha only 0 or 255
function pixelate(svg, gridW) {
  const img = new Resvg(svg, { fitTo: { mode: 'width', value: gridW } }).render();
  const w = img.width, h = img.height, src = img.pixels, pal = hexColours(svg);
  const px = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const a = src[i * 4 + 3];
    if (a < 110) continue;
    const r = src[i * 4] * 255 / a, g = src[i * 4 + 1] * 255 / a, b = src[i * 4 + 2] * 255 / a;
    let best = pal[0], bd = Infinity;
    for (const c of pal) {
      const d = (c[0] - r) ** 2 * 0.3 + (c[1] - g) ** 2 * 0.59 + (c[2] - b) ** 2 * 0.11;
      if (d < bd) { bd = d; best = c; }
    }
    px.set([best[0], best[1], best[2], 255], i * 4);
  }
  return { w, h, px };
}

function scale(img, k) {
  const w = img.w * k, h = img.h * k, px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = ((Math.floor(y / k) * img.w) + Math.floor(x / k)) * 4;
    px.set(img.px.subarray(s, s + 4), (y * w + x) * 4);
  }
  return { w, h, px };
}

// Place several images side by side (sprite sheet).
function strip(imgs) {
  const w = imgs.reduce((a, i) => a + i.w, 0), h = imgs[0].h, px = new Uint8Array(w * h * 4);
  let ox = 0;
  for (const im of imgs) {
    for (let y = 0; y < h; y++) px.set(im.px.subarray(y * im.w * 4, (y + 1) * im.w * 4), (y * w + ox) * 4);
    ox += im.w;
  }
  return { w, h, px };
}

const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
function crc32(buf) { let c = -1; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(img) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(img.w, 0); ihdr.writeUInt32BE(img.h, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const raw = Buffer.alloc((img.w * 4 + 1) * img.h);
  for (let y = 0; y < img.h; y++) Buffer.from(img.px.buffer, y * img.w * 4, img.w * 4).copy(raw, y * (img.w * 4 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

module.exports = { pixelate, scale, strip, png };
