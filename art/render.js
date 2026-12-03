// Renders the girl's animation frames to PNG for the watch app, plus a preview sheet.
//   node render.js            -> watch frames + app icon + preview sheet
//   node render.js preview    -> preview sheet only
const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');
const { drawGirl, makeAnim, ROSTER } = require('./character');

const WATCH_DIR = path.join(__dirname, '..', 'watch', 'src', 'common');
const OUT_DIR = path.join(__dirname, 'out');
const FRAME_W = 220; // on-watch size in design px (designWidth 480)

function png(svg, width) {
  return new Resvg(svg, { fitTo: { mode: 'width', value: width }, background: 'rgba(0,0,0,0)' }).render().asPng();
}

function innerOf(svg) {
  return svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
}

function previewSheet() {
  // Row per animation for Momo, then one idle pose per roster girl.
  const anims = ['idle', 'run', 'cheer'];
  const cell = 200, cellH = 260, cols = 16;
  let body = '';
  anims.forEach((name, row) => {
    makeAnim(name).forEach((pose, i) => {
      body += `<g transform="translate(${i * cell} ${row * cellH})">${innerOf(drawGirl(pose, ROSTER[0], `${name}${i}`))}</g>`;
    });
  });
  ROSTER.forEach((look, i) => {
    const pose = makeAnim(i % 2 ? 'run' : 'idle')[1];
    body += `<g transform="translate(${i * cell} ${3 * cellH})">${innerOf(drawGirl(pose, look, `r${i}`))}</g>`;
  });
  const W = cols * cell, H = 4 * cellH;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#1b1f2e"/>${body}</svg>`;
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, 'preview.png'), png(svg, 2400));
  // Big single pose for a close look at the face.
  fs.writeFileSync(path.join(OUT_DIR, 'closeup.png'), png(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 260" width="200" height="260"><rect width="200" height="260" fill="#1b1f2e"/>${innerOf(drawGirl(makeAnim('idle')[0], ROSTER[0], 'c'))}</svg>`, 600));
  console.log('preview ->', path.join(OUT_DIR, 'preview.png'));
}

function watchFrames() {
  const dir = path.join(WATCH_DIR, 'girl');
  fs.mkdirSync(dir, { recursive: true });
  let total = 0, count = 0;
  for (const name of ['idle', 'run', 'cheer']) {
    makeAnim(name).forEach((pose, i) => {
      const buf = png(drawGirl(pose, ROSTER[0], 'w'), FRAME_W);
      fs.writeFileSync(path.join(dir, `${name}${i}.png`), buf);
      total += buf.length; count++;
    });
  }
  // App icon: her face on a round mint badge.
  const face = innerOf(drawGirl(makeAnim('idle')[0], ROSTER[0], 'i'));
  const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200"><circle cx="100" cy="100" r="100" fill="#36c7b2"/><g transform="translate(-30 4) scale(1.3)">${face}</g></svg>`;
  fs.writeFileSync(path.join(WATCH_DIR, 'logo.png'), png(icon, 192));
  // Small UI icons for the watch screens.
  const heart = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><path d="M12 21 C3 14 1 9 4.5 5.5 C7 3 10.5 3.8 12 6.6 C13.5 3.8 17 3 19.5 5.5 C23 9 21 14 12 21 Z" fill="#ff5c7a"/></svg>';
  const bolt = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><path d="M13.5 1.5 L4 13.5 H11 L9.5 22.5 L20 9.5 H13 Z" fill="#ffd447"/></svg>';
  fs.writeFileSync(path.join(WATCH_DIR, 'heart.png'), png(heart, 40));
  fs.writeFileSync(path.join(WATCH_DIR, 'bolt.png'), png(bolt, 40));
  console.log(`${count} frames, ${(total / 1024).toFixed(0)} KB total -> ${dir}`);
}

previewSheet();
if (process.argv[2] !== 'preview') {
  watchFrames();
  // The phone prototype loads the same drawing code; keep its copy in step.
  fs.copyFileSync(path.join(__dirname, 'character.js'), path.join(__dirname, '..', 'phone', 'character.js'));
}
