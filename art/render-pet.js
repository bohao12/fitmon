// Renders the pets: watch frames (the starter, Tri), app icon, small UI icons, a preview sheet,
// and copies pet.js into phone/ so the phone prototype draws the same pets live.
const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');
const { drawPet, makeAnim, ROSTER } = require('./pet');

const WATCH = path.join(__dirname, '..', 'watch', 'src', 'common');
const OUTDIR = path.join(__dirname, 'out');
const ANIMS = ['idle', 'run', 'cheer'];
const png = (svg, w) => new Resvg(svg, { fitTo: { mode: 'width', value: w }, background: 'rgba(0,0,0,0)' }).render().asPng();
const place = (svg, x, y, size) => svg.replace('<svg ', `<svg x="${x}" y="${y}" width="${size}" height="${size}" `);
[path.join(WATCH, 'girl'), path.join(WATCH, 'pet'), OUTDIR].forEach(d => fs.mkdirSync(d, { recursive: true }));
for (const d of ['girl', 'pet']) for (const f of fs.readdirSync(path.join(WATCH, d))) fs.unlinkSync(path.join(WATCH, d, f));
fs.rmdirSync(path.join(WATCH, 'girl'));
if (fs.existsSync(path.join(WATCH, 'bg.png'))) fs.unlinkSync(path.join(WATCH, 'bg.png'));

// preview: Mochi's animations (the watch ones, then the phone battle ones), then every pet
const cell = 192, cols = 16, rows = [];
[...ANIMS, 'attack', 'hit', 'faint'].forEach(a => rows.push(makeAnim(a).map((p, i) => drawPet(p, ROSTER[0], `${a}${i}`))));
rows.push(ROSTER.map((L, i) => drawPet(makeAnim('idle')[0], L, `r${i}`)));
let body = '';
rows.forEach((r, y) => r.forEach((svg, x) => { body += place(svg, x * cell, y * cell, cell); }));
const W = cols * cell, H = rows.length * cell;
fs.writeFileSync(path.join(OUTDIR, 'pet-preview.png'), png(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#fff6f0"/>${body}</svg>`, W));
fs.writeFileSync(path.join(OUTDIR, 'pet-closeup.png'), png(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400"><rect width="400" height="400" fill="#fff6f0"/>${place(drawPet(makeAnim('idle')[0], ROSTER[0]), 8, 8, 384)}</svg>`, 400));

// watch frames
let bytes = 0;
for (const a of ANIMS) makeAnim(a).forEach((p, i) => {
  const b = png(drawPet(p, ROSTER[0], 'w'), 192); // 3x the 64 px grid: square pixels
  fs.writeFileSync(path.join(WATCH, 'pet', `${a}${i}.png`), b); bytes += b.length;
});

// icon and small UI icons
fs.writeFileSync(path.join(WATCH, 'logo.png'), png(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><circle cx="100" cy="100" r="100" fill="#ffe1ea"/>${place(drawPet(makeAnim('idle')[0], ROSTER[0]), 4, 4, 192)}</svg>`, 192));
fs.writeFileSync(path.join(WATCH, 'heart.png'), png('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><path d="M12 21 C3 14 1 9 4.5 5.5 C7 3 10.5 3.8 12 6.6 C13.5 3.8 17 3 19.5 5.5 C23 9 21 14 12 21 Z" fill="#ff5c7a"/></svg>', 40));
fs.writeFileSync(path.join(WATCH, 'bolt.png'), png('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><path d="M13.5 1.5 L4 13.5 H11 L9.5 22.5 L20 9.5 H13 Z" fill="#ffc531"/></svg>', 40));

// every pet, cheering, for the watch's daily capsule reveal (192 px = 3x)
fs.mkdirSync(path.join(WATCH, 'pets'), { recursive: true });
for (const f of fs.readdirSync(path.join(WATCH, 'pets'))) fs.unlinkSync(path.join(WATCH, 'pets', f));
ROSTER.forEach(L => fs.writeFileSync(path.join(WATCH, 'pets', `${L.id}.png`), png(drawPet(makeAnim('cheer')[3], L, 'c' + L.id), 192)));
// the capsule itself: a round two-tone capsule with a star, closed and cracked open
const capsule = open => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">` +
  `<ellipse cx="50" cy="90" rx="26" ry="5" fill="#000" opacity=".12"/>` +
  `<g transform="${open ? 'translate(-6 -10) rotate(-14 50 50)' : ''}"><path d="M14 50 A36 36 0 0 1 86 50 Z" fill="#ff7d9e" stroke="#4a2433" stroke-width="4"/><ellipse cx="36" cy="30" rx="9" ry="5" fill="#fff" opacity=".6"/></g>` +
  `<path d="M14 50 A36 36 0 0 0 86 50 Z" fill="#fff4ee" stroke="#4a2433" stroke-width="4"/>` +
  `<rect x="10" y="46" width="80" height="8" rx="4" fill="#ffd447" stroke="#4a2433" stroke-width="3"/>` +
  `<path d="M50 38 l4 8 9 1 -7 6 2 9 -8-5 -8 5 2-9 -7-6 9-1z" fill="#ffd447" stroke="#4a2433" stroke-width="2.5" transform="translate(0 10)"/>` +
  (open ? `<g fill="#ffd447"><circle cx="20" cy="22" r="3"/><circle cx="82" cy="18" r="4"/><circle cx="70" cy="8" r="2.5"/></g>` : '') + `</svg>`;
fs.writeFileSync(path.join(WATCH, 'capsule.png'), png(capsule(false), 180));
fs.writeFileSync(path.join(WATCH, 'capsule-open.png'), png(capsule(true), 180));

fs.copyFileSync(path.join(__dirname, 'pet.js'), path.join(__dirname, '..', 'phone', 'pet.js'));
console.log(`watch frames ${(bytes / 1024).toFixed(0)} KB`);
