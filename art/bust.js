/*
 * PulsePal girl, retro pixel style: an original upper-body portrait on an 80x80 grid.
 * drawBust(pose, look) -> SVG string (viewBox 0 0 80 80). pixel.js snaps it to a pixel grid
 * using only the colours in the drawing, so the result reads as hand-placed pixel art.
 * makeAnim(name) -> list of poses for 'idle', 'run', 'cheer'.
 */
'use strict';

const OUT = '#2b3a8c'; // blue outlines, like late-90s Japanese pixel art
const SKIN = '#ffe6df';
const SKIN_SH = '#f7b6c4';
const BLUSH = '#ff8fbd';
const MOUTH = '#e0457a';
const SPARK = ['#ffffff', '#ffe066', '#ff8fc1', '#7fe6ff'];

const ROSTER = [
  { id: 'momo', name: 'Momo', rarity: 1, style: 'twintails', hair: '#ff8fc1', hairSh: '#df5c9f', hairHi: '#ffd3ea', eye: '#4fb6ff', eyeDk: '#2b5fd9', top: '#ffffff', topSh: '#cfe3ff', acc: '#43d3e8', acc2: '#ff6fa8', tag: 'Cheerful runner' },
  { id: 'sora', name: 'Sora', rarity: 1, style: 'ponytail', hair: '#6fd3ff', hairSh: '#3c97e0', hairHi: '#d4f5ff', eye: '#ff7fae', eyeDk: '#c23d7a', top: '#fff4fa', topSh: '#ffd0e6', acc: '#ff6fa8', acc2: '#ffd447', tag: 'Sprint queen' },
  { id: 'nao', name: 'Nao', rarity: 1, style: 'long', hair: '#5d5aa8', hairSh: '#3b3a7a', hairHi: '#a9a6f0', eye: '#9b7bff', eyeDk: '#5a37c9', top: '#e9fff8', topSh: '#bfeedd', acc: '#3fd0a8', acc2: '#ff8fc1', tag: 'Calm stamina' },
  { id: 'kiki', name: 'Kiki', rarity: 2, style: 'ponytail', hair: '#ffbf5c', hairSh: '#e08a2a', hairHi: '#ffe8bd', eye: '#4f8bff', eyeDk: '#2348c0', top: '#ffffff', topSh: '#d8e4ff', acc: '#ff6fa8', acc2: '#43d3e8', tag: 'Power hitter' },
  { id: 'yuzu', name: 'Yuzu', rarity: 2, style: 'twintails', hair: '#c4f56e', hairSh: '#86c23a', hairHi: '#efffc8', eye: '#ff6fb5', eyeDk: '#b52a74', top: '#fdf3ff', topSh: '#e6cdf5', acc: '#b37bff', acc2: '#ffd447', tag: 'Endless energy' },
  { id: 'luna', name: 'Luna', rarity: 3, style: 'long', hair: '#f3eeff', hairSh: '#bdb0ea', hairHi: '#ffffff', eye: '#b06bff', eyeDk: '#5d2a9e', top: '#3d3a8c', topSh: '#2b2a66', acc: '#ffd447', acc2: '#ff8fc1', tag: 'Moonlight marathoner' }
];

const n = v => (Math.round(v * 10) / 10).toString();

function sparkle(x, y, r, c) {
  return `<path d="M${n(x)} ${n(y - r)} L${n(x + r * 0.3)} ${n(y - r * 0.3)} L${n(x + r)} ${n(y)} L${n(x + r * 0.3)} ${n(y + r * 0.3)} L${n(x)} ${n(y + r)} L${n(x - r * 0.3)} ${n(y + r * 0.3)} L${n(x - r)} ${n(y)} L${n(x - r * 0.3)} ${n(y - r * 0.3)} Z" fill="${c}"/>`;
}
function heart(x, y, s, c) {
  return `<path d="M${n(x)} ${n(y + s * 0.9)} C${n(x - s * 1.4)} ${n(y)} ${n(x - s * 0.9)} ${n(y - s * 0.9)} ${n(x)} ${n(y - s * 0.3)} C${n(x + s * 0.9)} ${n(y - s * 0.9)} ${n(x + s * 1.4)} ${n(y)} ${n(x)} ${n(y + s * 0.9)} Z" fill="${c}" stroke="${OUT}" stroke-width="1"/>`;
}

function tails(L, p) {
  const sw = p.sway || 0;
  if (L.style === 'twintails') {
    const t = 'M21 13 C7 12 1 28 3 44 C4 56 7 66 12 76 C11 64 12 52 18 40 C20 32 22 22 25 17 Z';
    return `<g transform="rotate(${n(sw)} 20 15)"><path d="${t}" fill="${L.hair}" stroke="${OUT}" stroke-width="1.2"/><path d="M9 26 C6 38 7 52 10 64" fill="none" stroke="${L.hairSh}" stroke-width="1.6"/></g>` +
      `<g transform="translate(80 0) scale(-1 1) rotate(${n(-sw)} 20 15)"><path d="${t}" fill="${L.hair}" stroke="${OUT}" stroke-width="1.2"/><path d="M9 26 C6 38 7 52 10 64" fill="none" stroke="${L.hairSh}" stroke-width="1.6"/></g>`;
  }
  if (L.style === 'ponytail') {
    const t = 'M56 10 C70 6 78 20 76 38 C73 52 70 60 66 68 C66 56 64 46 60 38 C60 28 58 20 52 16 Z';
    return `<g transform="rotate(${n(sw)} 58 10)"><path d="${t}" fill="${L.hair}" stroke="${OUT}" stroke-width="1.2"/><path d="M68 24 C70 36 69 48 67 58" fill="none" stroke="${L.hairSh}" stroke-width="1.6"/></g>`;
  }
  return ''; // long hair is part of the back hair
}

function backHair(L) {
  const low = L.style === 'long' ? 81 : 50;
  return `<path d="M17 34 C14 10 66 10 63 34 L64 ${low} L16 ${low} Z" fill="${L.hairSh}" stroke="${OUT}" stroke-width="1.2"/>`;
}

function body(L, p) {
  let s = '';
  s += `<path d="M36 52 L44 52 L44 62 L36 62 Z" fill="${SKIN_SH}"/>`;
  s += `<path d="M15 81 C16 70 23 63.5 33 61 L47 61 C57 63.5 64 70 65 81 Z" fill="${L.top}" stroke="${OUT}" stroke-width="1.2"/>`;
  s += `<path d="M19 81 C20 74 23 69 27 66" fill="none" stroke="${L.topSh}" stroke-width="3"/>`;
  // sailor-ish collar and sleeve stripes
  s += `<path d="M33 61 L40 70 L47 61" fill="none" stroke="${L.acc}" stroke-width="3"/>`;
  s += `<path d="M39 70 L40 72 L41 70" fill="${L.acc2}" stroke="${L.acc2}" stroke-width="2"/>`;
  s += `<path d="M18 74 L24 72 M62 74 L56 72" stroke="${L.acc}" stroke-width="2"/>`;
  s += heart(53, 73, 2.4, L.acc2);
  return s;
}

function face(L, p) {
  let s = '';
  s += `<path d="M21 33 C21 16 59 16 59 33 C59 46 50 54.5 40 55 C30 54.5 21 46 21 33 Z" fill="${SKIN}" stroke="${OUT}" stroke-width="1.2"/>`;
  const eyes = p.eyes || 'open';
  [31, 49].forEach(cx => {
    const cy = 40;
    if (eyes === 'closed') {
      s += `<path d="M${cx - 5} ${cy} Q${cx} ${cy + 3.5} ${cx + 5} ${cy}" fill="none" stroke="${OUT}" stroke-width="1.5"/>`;
    } else if (eyes === 'happy') {
      s += `<path d="M${cx - 5} ${cy + 2} Q${cx} ${cy - 5} ${cx + 5} ${cy + 2}" fill="none" stroke="${OUT}" stroke-width="1.6"/>`;
    } else {
      s += `<ellipse cx="${cx}" cy="${cy}" rx="5.1" ry="6.1" fill="#ffffff"/>`;
      s += `<ellipse cx="${cx}" cy="${cy + 0.7}" rx="4.4" ry="5.5" fill="${L.eye}"/>`;
      s += `<ellipse cx="${cx}" cy="${cy - 2}" rx="4.4" ry="2.5" fill="${L.eyeDk}"/>`;
      s += `<ellipse cx="${cx}" cy="${cy + 1.2}" rx="2" ry="2.8" fill="${L.eyeDk}"/>`;
      s += `<rect x="${cx - 3.4}" y="${cy - 3.6}" width="2.6" height="2.6" fill="#ffffff"/>`;
      s += `<rect x="${cx + 1.4}" y="${cy + 2.4}" width="1.5" height="1.5" fill="#ffffff"/>`;
      s += `<path d="M${cx - 6} ${cy - 3.4} Q${cx} ${cy - 9.6} ${cx + 6} ${cy - 3.4}" fill="none" stroke="${OUT}" stroke-width="2"/>`;
    }
  });
  s += `<rect x="23" y="46.5" width="5" height="1.4" fill="${BLUSH}"/><rect x="52" y="46.5" width="5" height="1.4" fill="${BLUSH}"/>`;
  const m = p.mouth || 'smile';
  if (m === 'open') s += `<path d="M37.8 49 L42.2 49 L40 51.6 Z" fill="${MOUTH}" stroke="${OUT}" stroke-width="0.8"/>`;
  else if (m === 'grin') s += `<path d="M36.6 48.6 L43.4 48.6 Q40 53.5 36.6 48.6 Z" fill="${MOUTH}" stroke="${OUT}" stroke-width="0.9"/>`;
  else if (m === 'pant') s += `<ellipse cx="40" cy="50" rx="1.4" ry="1.5" fill="${MOUTH}" stroke="${OUT}" stroke-width="0.8"/>`;
  else s += `<path d="M38 49 Q40 50.8 42 49" fill="none" stroke="${OUT}" stroke-width="1"/>`;
  return s;
}

function frontHair(L) {
  let s = '';
  // straight-cut side locks (hime cut)
  s += `<path d="M17.5 28 L24 28 C24 38 25 46 27.5 55 L22 52 C19 44 17.5 36 17.5 28 Z" fill="${L.hair}" stroke="${OUT}" stroke-width="1.2"/>`;
  s += `<path d="M62.5 28 L56 28 C56 38 55 46 52.5 55 L58 52 C61 44 62.5 36 62.5 28 Z" fill="${L.hair}" stroke="${OUT}" stroke-width="1.2"/>`;
  // blunt bangs with a few soft points
  s += `<path d="M18.5 32 C16 10 64 10 61.5 32 L58.5 33.5 L56 27.5 L53 32.5 L48.5 27 L45 31.5 L40 27 L35 31.5 L31.5 27 L27 32.5 L24 27.5 L21.5 33.5 Z" fill="${L.hair}" stroke="${OUT}" stroke-width="1.2" stroke-linejoin="round"/>`;
  // angel ring shine
  s += `<path d="M27 17 Q40 12 53 17" fill="none" stroke="${L.hairHi}" stroke-width="1.8"/>`;
  return s;
}

function accessories(L) {
  let s = '';
  const tie = (x, y) => `<circle cx="${x}" cy="${y}" r="3.4" fill="${L.acc}" stroke="${OUT}" stroke-width="1"/><rect x="${x - 2}" y="${y - 0.6}" width="4" height="1.2" fill="#ffffff"/>`;
  if (L.style === 'twintails') s += tie(20, 15) + tie(60, 15);
  if (L.style === 'ponytail') s += tie(57, 11);
  // star clip
  s += `<path d="M25 20 l1.2 2.4 2.6 .3 -1.9 1.8 .5 2.6 -2.4 -1.3 -2.4 1.3 .5 -2.6 -1.9 -1.8 2.6 -.3 Z" fill="#ffe066" stroke="${OUT}" stroke-width="0.8"/>`;
  return s;
}

function fist(x, y, L) {
  const bx = x + (x < 40 ? -6 : 6);
  return `<path d="M${bx} 82 L${x} ${y + 3}" stroke="${OUT}" stroke-width="8.4"/><path d="M${bx} 82 L${x} ${y + 3}" stroke="${L.top}" stroke-width="6"/>` +
    `<circle cx="${x}" cy="${y}" r="4.3" fill="${SKIN}" stroke="${OUT}" stroke-width="1.2"/><path d="M${x - 2} ${y - 1} h4" stroke="${SKIN_SH}" stroke-width="0.9"/>`;
}

function peace(L) {
  // raised hand making a V beside her face
  return `<path d="M70 82 L66 56" stroke="${OUT}" stroke-width="8.4"/><path d="M70 82 L66 56" stroke="${L.top}" stroke-width="6"/>` +
    `<path d="M63.6 47 L62.5 39.5 M67.6 47 L69.6 39.8" stroke="${OUT}" stroke-width="3.6" stroke-linecap="round"/>` +
    `<path d="M63.6 47 L62.5 39.5 M67.6 47 L69.6 39.8" stroke="${SKIN}" stroke-width="1.6" stroke-linecap="round"/>` +
    `<circle cx="66" cy="50" r="4.3" fill="${SKIN}" stroke="${OUT}" stroke-width="1.2"/>`;
}

function drawBust(p, L) {
  p = p || {};
  L = L || ROSTER[0];
  const bob = Math.round(p.bob || 0);
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80" width="80" height="80">`;
  s += `<g transform="translate(0 ${bob})">`;
  s += tails(L, p) + backHair(L) + body(L, p) + face(L, p) + frontHair(L) + accessories(L);
  if (p.sweat) s += `<path d="M62 24 Q65 29 62 31 Q59 29 62 24 Z" fill="#a8f0ff" stroke="${OUT}" stroke-width="0.9"/>`;
  s += `</g>`;
  if (p.fists) s += fist(24, p.fists[0], L) + fist(56, p.fists[1], L);
  if (p.peace) s += peace(L);
  (p.sparks || []).forEach(([x, y, r, c]) => { s += sparkle(x, y, r, SPARK[c % SPARK.length]); });
  (p.hearts || []).forEach(([x, y, k]) => { s += heart(x, y, k, '#ff6fa8'); });
  return s + '</svg>';
}

function makeAnim(name) {
  const f = [];
  if (name === 'idle') {
    // 12 frames: breathing, hair swaying, a blink, a twinkle on the hair.
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      f.push({
        bob: i % 6 < 3 ? 0 : 1,
        sway: 2.5 * Math.sin(a),
        eyes: i === 8 || i === 9 ? 'closed' : 'open',
        sparks: i >= 3 && i <= 5 ? [[63 - i, 14, 1.5 + (i === 4 ? 1.5 : 0), 0]] : []
      });
    }
  } else if (name === 'run') {
    // 8 frames: bouncing, fists pumping, tails flying, breathing hard.
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2, s = Math.sin(a);
      f.push({
        bob: -Math.round(2 * Math.abs(s)),
        sway: 9 * Math.sin(a - 0.9),
        fists: [68 - Math.round(8 * Math.max(0, s)), 68 - Math.round(8 * Math.max(0, -s))],
        mouth: i % 4 < 2 ? 'open' : 'pant',
        sweat: i >= 4
      });
    }
  } else if (name === 'cheer') {
    // 10 frames: hop, happy eyes, peace sign, sparkles and hearts popping.
    const bobs = [1, -2, -4, -4, -3, -2, 0, 1, 0, 0];
    for (let i = 0; i < 10; i++) {
      const k = Math.max(0, Math.min(3, i - 1));
      f.push({
        bob: bobs[i],
        sway: [0, -4, -6, -3, 3, 6, 3, -2, 1, 0][i],
        eyes: 'happy',
        mouth: 'grin',
        peace: i >= 1,
        sparks: i >= 2 && i <= 7 ? [[10, 18 - k, 1.5 + k * 0.6, 1], [70, 14 + k, 1.2 + k * 0.5, 0], [8, 46 + k, 1 + k * 0.4, 2]] : [],
        hearts: i >= 3 && i <= 8 ? [[14, 30 - (i - 3) * 2, 2.2]] : []
      });
    }
  }
  return f;
}

module.exports = { drawBust, makeAnim, ROSTER, OUT };
