// Draws a labelled design sheet: every pet with its name and rarity, then Mochi's key poses for each animation.
// node render-sheet.js  ->  art/out/pet-sheet.png
const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');
const { drawPet, makeAnim, ROSTER } = require('./pet');

const place = (svg, x, y, size) => svg.replace('<svg ', `<svg x="${x}" y="${y}" width="${size}" height="${size}" `);
const W = 1500, CELL = 250;
let body = '', y = 0;
const text = (x, yy, s, size, weight, color) =>
  `<text x="${x}" y="${yy}" font-family="Segoe UI, Arial, sans-serif" font-size="${size}" font-weight="${weight}" fill="${color || '#5b3b45'}" text-anchor="middle">${s}</text>`;

body += text(W / 2, 64, 'PulsePal pets', 44, 800);
body += text(W / 2, 100, '32×32 pixel pets, each with its own shape, built pixel by pixel in code (art/pet.js)', 22, 500, '#9a7f88');
y = 130;

// roster
const RAR = ['', '#36c7b2', '#7cc4ff', '#ffc531'];
ROSTER.forEach((L, i) => {
  const x = i * CELL;
  body += `<rect x="${x + 12}" y="${y}" width="${CELL - 24}" height="330" rx="28" fill="#ffffff" stroke="${RAR[L.rarity]}" stroke-width="5"/>`;
  body += place(drawPet(makeAnim('idle')[0], L), x + 25, y + 10, 200);
  body += text(x + CELL / 2, y + 245, L.name, 32, 800);
  body += text(x + CELL / 2, y + 278, '★'.repeat(L.rarity) + '  ' + L.kind, 22, 700, '#e6a100');
  body += text(x + CELL / 2, y + 310, L.tag, 18, 500, '#9a7f88');
});
y += 380;

// Mochi's animations: a few key frames each
const ANIMS = [
  ['idle', [0, 4, 9], 'idle (watch + phone)'],
  ['run', [0, 2, 4], 'run (watch workout)'],
  ['cheer', [0, 3, 7], 'cheer'],
  ['attack', [1, 3, 4], 'attack (phone battle)'],
  ['hit', [0, 2, 4], 'hit (phone battle)'],
  ['faint', [0, 3, 7], 'faint (phone battle)']
];
const small = 160;
ANIMS.forEach(([name, frames, label], k) => {
  const i0 = k;
  const col = k % 2, row = Math.floor(k / 2);
  const x0 = col * (W / 2), y0 = y + row * 230;
  body += `<rect x="${x0 + 12}" y="${y0}" width="${W / 2 - 24}" height="210" rx="24" fill="#ffffff"/>`;
  body += `<text x="${x0 + 36}" y="${y0 + 40}" font-family="Segoe UI, Arial, sans-serif" font-size="24" font-weight="800" fill="#5b3b45">${label} · ${ROSTER[k % ROSTER.length].name}</text>`;
  const all = makeAnim(name);
  frames.forEach((f, j) => {
    body += place(drawPet(all[f], ROSTER[i0 % ROSTER.length]), x0 + 150 + j * 190, y0 + 44, small);
  });
});
y += 3 * 230 + 20;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${y}" viewBox="0 0 ${W} ${y}"><rect width="${W}" height="${y}" fill="#fff4ee"/>${body}</svg>`;
fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
const out = path.join(__dirname, 'out', 'pet-sheet.png');
fs.writeFileSync(out, new Resvg(svg, { fitTo: { mode: 'width', value: W }, font: { loadSystemFonts: true } }).render().asPng());
console.log(out);
