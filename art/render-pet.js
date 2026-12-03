// Renders the pets: watch frames (Mochi), app icon, small UI icons, a preview sheet,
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
const cell = 200, cols = 12, rows = [];
[...ANIMS, 'attack', 'hit', 'faint'].forEach(a => rows.push(makeAnim(a).map((p, i) => drawPet(p, ROSTER[0], `${a}${i}`))));
rows.push(ROSTER.map((L, i) => drawPet(makeAnim('idle')[0], L, `r${i}`)));
let body = '';
rows.forEach((r, y) => r.forEach((svg, x) => { body += place(svg, x * cell, y * cell, cell); }));
const W = cols * cell, H = rows.length * cell;
fs.writeFileSync(path.join(OUTDIR, 'pet-preview.png'), png(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#fff6f0"/>${body}</svg>`, W));
fs.writeFileSync(path.join(OUTDIR, 'pet-closeup.png'), png(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400"><rect width="400" height="400" fill="#fff6f0"/>${place(drawPet({}, ROSTER[0]), 0, 0, 400)}</svg>`, 400));

// watch frames
let bytes = 0;
for (const a of ANIMS) makeAnim(a).forEach((p, i) => {
  const b = png(drawPet(p, ROSTER[0], 'w'), 220);
  fs.writeFileSync(path.join(WATCH, 'pet', `${a}${i}.png`), b); bytes += b.length;
});

// icon and small UI icons
fs.writeFileSync(path.join(WATCH, 'logo.png'), png(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><circle cx="100" cy="100" r="100" fill="#ffe1ea"/>${place(drawPet({}, ROSTER[0]), 20, 14, 160)}</svg>`, 192));
fs.writeFileSync(path.join(WATCH, 'heart.png'), png('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><path d="M12 21 C3 14 1 9 4.5 5.5 C7 3 10.5 3.8 12 6.6 C13.5 3.8 17 3 19.5 5.5 C23 9 21 14 12 21 Z" fill="#ff5c7a"/></svg>', 40));
fs.writeFileSync(path.join(WATCH, 'bolt.png'), png('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><path d="M13.5 1.5 L4 13.5 H11 L9.5 22.5 L20 9.5 H13 Z" fill="#ffc531"/></svg>', 40));

fs.copyFileSync(path.join(__dirname, 'pet.js'), path.join(__dirname, '..', 'phone', 'pet.js'));
console.log(`watch frames ${(bytes / 1024).toFixed(0)} KB`);
