/*
 * PulsePal pets, RETIRED soft vector style (kept for reference; the game now uses the pixel pets in pet.js).
 * Each species has its own body shape and one signature detail, plus its own ears, tail and colours.
 * drawPet(pose, look, idPrefix) -> SVG string (viewBox 0 0 200 200)
 * makeAnim('idle' | 'run' | 'cheer' | 'attack' | 'hit' | 'faint') -> list of poses
 * Works in Node (module.exports) and the browser (window.PulsePet).
 */
(function (root) {
  'use strict';

  var OUT = '#5b3b45';

  var ROSTER = [
    { id: 'mochi', name: 'Mochi', kind: 'bunny', rarity: 1, body: '#ffc9d6', shade: '#f29db3', belly: '#fff3f6', inner: '#ff9bb5', eye: '#ff6f91', tag: 'Cheerful hopper' },
    { id: 'kumo', name: 'Kumo', kind: 'cat', rarity: 1, body: '#cdeaff', shade: '#93c8f0', belly: '#ffffff', inner: '#ffb3c7', eye: '#3f8cff', tag: 'Speedy paws' },
    { id: 'kuma', name: 'Kuma', kind: 'bear', rarity: 1, body: '#f5cf98', shade: '#dba765', belly: '#fff1d8', inner: '#c98d54', eye: '#8a5a2b', tag: 'Steady stamina' },
    { id: 'kitsu', name: 'Kitsu', kind: 'fox', rarity: 2, body: '#ffb27a', shade: '#ec8a4c', belly: '#fff4e8', inner: '#fff4e8', eye: '#e2572b', tag: 'Power pouncer' },
    { id: 'pistachio', name: 'Pista', kind: 'dragon', rarity: 2, body: '#aeeccf', shade: '#76cfa7', belly: '#f4fff9', inner: '#ffe08a', eye: '#1f9e74', tag: 'Endless energy' },
    { id: 'luna', name: 'Luna', kind: 'starcat', rarity: 3, body: '#d9cbff', shade: '#ab95f0', belly: '#fbf8ff', inner: '#ffd86b', eye: '#7a4fe0', tag: 'Moonlight marathoner' }
  ];

  function f(n) { return (Math.round(n * 10) / 10).toString(); }
  // Body silhouettes (the face sits around y 110-140 in all of them). paw: x of the left paw; belly: cx cy rx ry.
  var SHAPES = {
    // pear: narrow head, round bottom
    bunny: { body: 'M100 72 C124 72 140 90 146 112 C156 146 140 174 100 174 C60 174 44 146 54 112 C60 90 76 72 100 72 Z', paw: 48, belly: [100, 150, 31, 23] },
    // tall loaf with fluffy cheek tufts
    cat: { body: 'M100 70 C134 68 154 82 156 108 L166 116 L156 122 L163 130 L152 132 C148 160 130 174 100 174 C70 174 52 160 48 132 L37 130 L44 122 L34 116 L44 108 C46 82 66 68 100 70 Z', paw: 46, belly: [100, 152, 29, 21] },
    // wide and squat
    bear: { body: 'M100 74 C148 74 170 102 170 134 C170 162 142 176 100 176 C58 176 30 162 30 134 C30 102 52 74 100 74 Z', paw: 34, belly: [100, 156, 40, 20] },
    // slim with pointed cheek fluff
    fox: { body: 'M100 66 C128 66 146 84 150 106 L167 118 L150 124 C152 156 132 174 100 174 C68 174 48 156 50 124 L33 118 L50 106 C54 84 72 66 100 66 Z', paw: 50, belly: [100, 154, 25, 22] },
    // tall egg
    dragon: { body: 'M100 60 C134 60 154 96 156 128 C158 160 134 176 100 176 C66 176 42 160 44 128 C46 96 66 60 100 60 Z', paw: 46, belly: [100, 148, 30, 28] },
    // teardrop with a soft peak and fluffy cheeks
    starcat: { body: 'M100 62 C112 70 140 70 152 96 C160 112 160 124 156 132 L165 138 L152 142 C144 164 126 174 100 174 C74 174 56 164 48 142 L35 138 L44 132 C40 124 40 112 48 96 C60 70 88 70 100 62 Z', paw: 46, belly: [100, 154, 27, 20] }
  };
  function shapeOf(L) { return SHAPES[L.kind] || SHAPES.bunny; }

  // One signature detail per species, drawn on the body under the face.
  function details(L, p) {
    var o = 'stroke="' + OUT + '"';
    switch (L.kind) {
      case 'bear': // light muzzle
        return '<ellipse cx="100" cy="129" rx="19" ry="12" fill="' + L.belly + '"/>';
      case 'fox': // white face blaze
        return '<path d="M70 118 Q100 112 130 118 Q128 140 100 146 Q72 140 70 118 Z" fill="' + L.belly + '"/>';
      case 'dragon': // belly plates
        return '<path d="M80 138 Q100 132 120 138 M76 150 Q100 144 124 150 M80 162 Q100 156 120 162" fill="none" stroke="' + L.shade + '" stroke-width="2.6" stroke-linecap="round"/>';
      case 'cat':
      case 'starcat': // whiskers
        return '<path d="M62 124 L44 120 M62 130 L45 133 M138 124 L156 120 M138 130 L155 133" fill="none" ' + o + ' stroke-width="1.8" stroke-linecap="round" opacity=".7"/>';
      case 'bunny': // little buck tooth when smiling
        return (!p.mouth || p.mouth === 'smile') ? '<rect x="97" y="129" width="6" height="5" rx="1.5" fill="#ffffff" ' + o + ' stroke-width="1.4"/>' : '';
    }
    return '';
  }

  function mirrorG(inner) { return '<g transform="translate(200 0) scale(-1 1)">' + inner + '</g>'; }

  // ---- ears (behind the body) ------------------------------------------
  function ears(L, a) {
    var o = 'stroke="' + OUT + '" stroke-width="3" stroke-linejoin="round"';
    var one = '';
    switch (L.kind) {
      case 'bunny':
        one = '<g transform="rotate(' + f(-a) + ' 80 82)"><path d="M70 88 C58 54 60 18 76 13 C93 10 96 50 92 84 Z" fill="' + L.body + '" ' + o + '/>' +
          '<path d="M75 78 C68 52 69 30 77 25 C86 24 87 52 85 76 Z" fill="' + L.inner + '" opacity=".8"/></g>';
        break;
      case 'bear':
        one = '<g transform="rotate(' + f(-a * 0.4) + ' 66 84)"><circle cx="62" cy="76" r="17" fill="' + L.body + '" ' + o + '/><circle cx="62" cy="77" r="8.5" fill="' + L.inner + '"/></g>';
        break;
      case 'fox':
        one = '<g transform="rotate(' + f(-a * 0.6) + ' 72 82)"><path d="M50 100 L52 30 L96 70 Z" fill="' + L.body + '" ' + o + '/><path d="M58 88 L59 46 L84 70 Z" fill="' + L.inner + '"/></g>';
        break;
      case 'dragon':
        one = '<path d="M76 74 C72 60 74 46 82 38 C84 52 86 62 90 70 Z" fill="' + L.inner + '" ' + o + '/>';
        break;
      default: // cat, starcat
        one = '<g transform="rotate(' + f(-a * 0.6) + ' 72 82)"><path d="M54 98 L58 44 L96 72 Z" fill="' + L.body + '" ' + o + '/><path d="M62 88 L64 56 L84 72 Z" fill="' + L.inner + '"/></g>';
    }
    return one + mirrorG(one.replace('rotate(' + f(-a), 'rotate(' + f(-a)));
  }

  function wings(L, a) {
    if (L.kind !== 'dragon') return '';
    var w = '<g transform="rotate(' + f(-a * 2) + ' 50 112)"><path d="M50 112 C30 92 16 92 10 100 C20 102 22 110 18 116 C26 114 30 120 28 128 C36 122 44 122 50 128 Z" fill="' + L.shade + '" stroke="' + OUT + '" stroke-width="3" stroke-linejoin="round"/></g>';
    return w + mirrorG(w);
  }

  // ---- tail (behind the body, to the right) ----------------------------
  function tail(L, a) {
    var o = 'stroke="' + OUT + '" stroke-width="3" stroke-linejoin="round"';
    var t = '';
    switch (L.kind) {
      case 'bunny': t = '<circle cx="148" cy="160" r="14" fill="' + L.belly + '" ' + o + '/>'; break;
      case 'bear': t = '<circle cx="158" cy="156" r="10" fill="' + L.body + '" ' + o + '/>'; break;
      case 'fox': t = '<path d="M146 156 C170 160 192 140 188 108 C186 96 178 92 172 98 C178 122 164 138 146 140 Z" fill="' + L.body + '" ' + o + '/><path d="M188 108 C186 96 178 92 172 98 C176 104 180 108 188 112 Z" fill="' + L.belly + '"/>'; break;
      case 'dragon': t = '<path d="M150 150 C168 152 180 140 184 124 L192 130 L186 112 L174 122 C170 132 162 138 148 138 Z" fill="' + L.body + '" ' + o + '/>'; break;
      case 'starcat': t = '<path d="M150 152 C172 152 182 132 176 114" fill="none" stroke="' + OUT + '" stroke-width="11" stroke-linecap="round"/><path d="M150 152 C172 152 182 132 176 114" fill="none" stroke="' + L.body + '" stroke-width="6" stroke-linecap="round"/>' + star(176, 110, 9, L.inner); break;
      default: t = '<path d="M150 152 C172 152 182 132 176 112" fill="none" stroke="' + OUT + '" stroke-width="11" stroke-linecap="round"/><path d="M150 152 C172 152 182 132 176 112" fill="none" stroke="' + L.body + '" stroke-width="6" stroke-linecap="round"/>';
    }
    return '<g transform="rotate(' + f(a) + ' 150 150)">' + t + '</g>';
  }

  function star(x, y, r, c) {
    var p = '';
    for (var i = 0; i < 10; i++) {
      var ang = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r;
      p += (i ? 'L' : 'M') + f(x + rr * Math.cos(ang)) + ' ' + f(y + rr * Math.sin(ang));
    }
    return '<path d="' + p + 'Z" fill="' + c + '" stroke="' + OUT + '" stroke-width="2" stroke-linejoin="round"/>';
  }

  function sparkle(x, y, r, c) {
    return '<path d="M' + x + ' ' + (y - r) + ' Q' + (x + r * 0.2) + ' ' + (y - r * 0.2) + ' ' + (x + r) + ' ' + y + ' Q' + (x + r * 0.2) + ' ' + (y + r * 0.2) + ' ' + x + ' ' + (y + r) +
      ' Q' + (x - r * 0.2) + ' ' + (y + r * 0.2) + ' ' + (x - r) + ' ' + y + ' Q' + (x - r * 0.2) + ' ' + (y - r * 0.2) + ' ' + x + ' ' + (y - r) + ' Z" fill="' + c + '"/>';
  }

  // ---- face ---------------------------------------------------------------
  function eye(cx, cy, mode, L, id) {
    if (mode === 'closed') return '<path d="M' + (cx - 10) + ' ' + cy + ' Q' + cx + ' ' + (cy + 7) + ' ' + (cx + 10) + ' ' + cy + '" fill="none" stroke="' + OUT + '" stroke-width="3.6" stroke-linecap="round"/>';
    if (mode === 'squeeze') {
      // > < eyes: scrunched up from effort or a bump
      var d = cx < 100 ? 1 : -1;
      return '<path d="M' + (cx - 8 * d) + ' ' + (cy - 7) + ' L' + (cx + 6 * d) + ' ' + cy + ' L' + (cx - 8 * d) + ' ' + (cy + 7) + '" fill="none" stroke="' + OUT + '" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>';
    }
    if (mode === 'dizzy') {
      return '<path d="M' + cx + ' ' + cy + ' m-1 0 a1.5 1.5 0 1 1 3 0 a3 3 0 1 1 -6 0 a4.5 4.5 0 1 1 9 0 a6 6 0 1 1 -12 0" fill="none" stroke="' + OUT + '" stroke-width="2.6" stroke-linecap="round"/>';
    }
    if (mode === 'happy') return '<path d="M' + (cx - 10) + ' ' + (cy + 4) + ' Q' + cx + ' ' + (cy - 9) + ' ' + (cx + 10) + ' ' + (cy + 4) + '" fill="none" stroke="' + OUT + '" stroke-width="3.8" stroke-linecap="round"/>';
    return '<ellipse cx="' + cx + '" cy="' + cy + '" rx="9.5" ry="11.5" fill="url(#' + id + 'eye)"/>' +
      '<circle cx="' + (cx - 3) + '" cy="' + (cy - 4.5) + '" r="4" fill="#ffffff"/>' +
      '<circle cx="' + (cx + 3.5) + '" cy="' + (cy + 4.5) + '" r="1.9" fill="#ffffff"/>';
  }

  function mouth(m) {
    switch (m) {
      case 'open': return '<path d="M93 127 Q100 139 107 127 Z" fill="#d9536b" stroke="' + OUT + '" stroke-width="2.4" stroke-linejoin="round"/><path d="M96.5 133 Q100 136 103.5 133" fill="#ff9aac"/>';
      case 'grin': return '<path d="M89 125 Q100 144 111 125 Z" fill="#d9536b" stroke="' + OUT + '" stroke-width="2.6" stroke-linejoin="round"/><path d="M94 134 Q100 139 106 134" fill="#ff9aac"/>';
      case 'pant': return '<ellipse cx="100" cy="130" rx="4.2" ry="5" fill="#d9536b" stroke="' + OUT + '" stroke-width="2.2"/>';
      default: return '<path d="M92 126 Q96 131 100 127 Q104 131 108 126" fill="none" stroke="' + OUT + '" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>';
    }
  }

  // ---- paws & feet --------------------------------------------------------
  function paw(x, y, L) {
    return '<ellipse cx="' + f(x) + '" cy="' + f(y) + '" rx="10" ry="9" fill="' + L.body + '" stroke="' + OUT + '" stroke-width="3"/>' +
      '<path d="M' + f(x - 3.5) + ' ' + f(y + 3) + ' v-3 M' + f(x + 1) + ' ' + f(y + 3.5) + ' v-3" stroke="' + L.shade + '" stroke-width="1.8" stroke-linecap="round"/>';
  }
  function foot(x, lift, L) {
    var y = 172 - lift * 12;
    return '<ellipse cx="' + f(x) + '" cy="' + f(y) + '" rx="15" ry="9" fill="' + L.body + '" stroke="' + OUT + '" stroke-width="3"/>' +
      '<ellipse cx="' + f(x) + '" cy="' + f(y + 2) + '" rx="7" ry="4" fill="' + L.inner + '" opacity=".55"/>';
  }

  // ---- whole pet ------------------------------------------------------------
  function drawPet(p, L, id) {
    p = p || {};
    L = L || ROSTER[0];
    id = id || 'p';
    var SH = shapeOf(L), bob = p.bob || 0, sq = p.sq || 1, sx = 1 + (1 - sq) * 0.8, dx = p.dx || 0, rot = p.rot || 0;
    var s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">';
    s += '<defs><linearGradient id="' + id + 'eye" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a2632"/><stop offset=".55" stop-color="#3a2632"/><stop offset="1" stop-color="' + L.eye + '"/></linearGradient>' +
      '<clipPath id="' + id + 'clip"><path d="' + SH.body + '"/></clipPath></defs>';
    var shadow = Math.max(0.5, 1 + Math.min(0, bob) / 50);
    s += '<ellipse cx="100" cy="186" rx="' + f(52 * shadow) + '" ry="' + f(7 * shadow) + '" fill="#000" opacity=".14" transform="translate(' + f(dx) + ' 0)"/>';
    // dx moves the pet sideways (dashing in, being knocked back); rot tilts it around its feet.
    s += '<g transform="translate(' + f(dx) + ' ' + f(bob) + ') rotate(' + f(rot) + ' 100 174)">';
    s += '<g transform="translate(100 174) scale(' + f(sx * 100) / 100 + ' ' + f(sq * 100) / 100 + ') translate(-100 -174)">';
    s += tail(L, p.tailA || 0) + wings(L, p.earA || 0) + ears(L, p.earA || 0);
    // body with soft shading and a light belly
    s += '<path d="' + SH.body + '" fill="' + L.body + '"/>';
    s += '<g clip-path="url(#' + id + 'clip)"><ellipse cx="128" cy="150" rx="62" ry="44" fill="' + L.shade + '" opacity=".45"/>' +
      '<ellipse cx="' + SH.belly[0] + '" cy="' + SH.belly[1] + '" rx="' + SH.belly[2] + '" ry="' + SH.belly[3] + '" fill="' + L.belly + '"/>' + details(L, p) +
      '<ellipse cx="74" cy="84" rx="20" ry="9" fill="#ffffff" opacity=".55" transform="rotate(-24 74 84)"/>' +
      (p.flash ? '<rect width="200" height="200" fill="#ffffff" opacity="' + f(p.flash) + '"/>' : '') + '</g>';
    s += '<path d="' + SH.body + '" fill="none" stroke="' + OUT + '" stroke-width="3.2" stroke-linejoin="round"/>';
    if (L.kind === 'starcat') s += star(100, 84, 8, L.inner);
    if (L.kind === 'dragon') s += '<path d="M92 66 l4 -8 l4 6 l4 -8 l4 10" fill="' + L.inner + '" stroke="' + OUT + '" stroke-width="2.4" stroke-linejoin="round"/>';
    // face
    s += '<ellipse cx="68" cy="126" rx="10" ry="5.5" fill="#ff8fa8" opacity=".5"/><ellipse cx="132" cy="126" rx="10" ry="5.5" fill="#ff8fa8" opacity=".5"/>';
    s += eye(78, 110, p.eyes || 'open', L, id) + eye(122, 110, p.eyes || 'open', L, id);
    s += mouth(p.mouth || 'smile');
    if (p.sweat) s += '<path d="M150 74 Q157 85 150 89 Q143 85 150 74 Z" fill="#a9e2ff" stroke="' + OUT + '" stroke-width="2"/>';
    s += '</g>';
    // feet and paws stay round (not squashed) so they read as limbs
    s += foot(76, p.footL || 0, L) + foot(124, p.footR || 0, L);
    var pl = p.pawL || [0, 0], pr = p.pawR || [0, 0];
    s += paw(SH.paw + pl[0], 136 + pl[1], L) + paw(200 - SH.paw + pr[0], 136 + pr[1], L);
    s += '</g>';
    if (p.sparkles) {
      var k = p.sparkles;
      s += sparkle(26, 60 - k * 4, 7 + k * 2, '#ffd447') + sparkle(176, 46 + k * 2, 6 + k * 2, '#ff9bb5') + sparkle(172, 150 - k * 4, 5 + k, '#7cc4ff') + sparkle(24, 150 + k, 4 + k, '#ffd447');
    }
    return s + '</svg>';
  }

  // ---- animations -----------------------------------------------------------
  function makeAnim(name) {
    var fr = [], i, a, sn;
    if (name === 'idle') {
      // 12 frames: soft squish breathing, ear and tail wiggle, one blink.
      for (i = 0; i < 12; i++) {
        a = i / 12 * Math.PI * 2;
        fr.push({ sq: 1 + 0.035 * Math.sin(a), earA: 4 * Math.sin(a), tailA: 10 * Math.sin(a + 1), pawL: [0, 2 * Math.sin(a)], pawR: [0, -2 * Math.sin(a)], eyes: (i === 9 || i === 10) ? 'closed' : 'open' });
      }
    } else if (name === 'run') {
      // 8 frames: bouncy hop-run, squash on landing, feet and paws pumping, ears flapping behind.
      for (i = 0; i < 8; i++) {
        a = i / 8 * Math.PI * 2; sn = Math.sin(a);
        fr.push({
          bob: -12 * Math.abs(sn), sq: 1.05 - 0.13 * (1 - Math.abs(sn)),
          earA: -6 + 12 * Math.sin(a - 1.2), tailA: 16 * Math.sin(a - 0.8),
          footL: Math.max(0, sn), footR: Math.max(0, -sn),
          pawL: [4 * sn, -10 * sn], pawR: [4 * sn, 10 * sn],
          mouth: i % 4 < 2 ? 'open' : 'pant', sweat: i >= 4
        });
      }
    } else if (name === 'cheer') {
      // 10 frames: crouch, big jump with paws up and sparkles, squishy landing.
      var bobs = [3, -10, -24, -30, -28, -20, -8, 2, 1, 0];
      var sqs = [0.86, 1.08, 1.1, 1.04, 1.02, 1.04, 1.06, 0.88, 0.96, 1];
      for (i = 0; i < 10; i++) {
        var up = [0, 0.6, 1, 1, 1, 1, 0.7, 0.2, 0, 0][i];
        fr.push({
          bob: bobs[i], sq: sqs[i], earA: [0, 8, 12, 6, -4, -8, -4, 4, 2, 0][i], tailA: [0, 14, 20, 10, -6, -12, -6, 6, 2, 0][i],
          pawL: [-6 * up, -44 * up], pawR: [6 * up, -44 * up], footL: up * 0.5, footR: up * 0.5,
          eyes: 'happy', mouth: 'grin', sparkles: (i >= 2 && i <= 6) ? (i - 1) / 2 : 0
        });
      }
    } else if (name === 'attack') {
      // 8 frames: lean back, dash forward (to the right), bump with a paw, hop back home.
      var dxs = [-4, -8, 10, 34, 44, 40, 22, 6];
      for (i = 0; i < 8; i++) {
        var reach = [0, 0, 0.5, 0.9, 1, 0.8, 0.4, 0][i];
        fr.push({
          dx: dxs[i], rot: [-6, -10, 4, 10, 12, 8, 3, 0][i], bob: [0, 0, -8, -10, 0, 0, -4, 0][i],
          sq: [0.94, 0.9, 1.06, 1.04, 0.9, 0.95, 1.02, 1][i],
          earA: [4, 8, -8, -12, -6, 0, 4, 0][i], tailA: [10, 16, -10, -16, -8, 0, 6, 0][i],
          pawR: [16 * reach, -12 * reach], pawL: [6 * reach, -4 * reach],
          footL: i === 2 || i === 3 ? 0.6 : 0, footR: i === 3 ? 0.4 : 0,
          eyes: i === 4 ? 'squeeze' : 'open', mouth: i >= 3 && i <= 5 ? 'grin' : 'smile'
        });
      }
    } else if (name === 'hit') {
      // 6 frames: white flash, knocked back to the left, wobble, settle.
      for (i = 0; i < 6; i++) {
        fr.push({
          dx: [0, -14, -18, -12, -5, 0][i], rot: [0, -8, -10, -6, -2, 0][i], sq: [1, 0.88, 0.92, 0.97, 1.02, 1][i],
          flash: [0.8, 0.5, 0.25, 0, 0, 0][i], earA: [0, 10, 12, 8, 3, 0][i], tailA: [0, 12, 10, 4, 0, 0][i],
          pawL: [-4, -6], pawR: [4, -6],
          eyes: i <= 3 ? 'squeeze' : 'open', mouth: 'pant', sweat: i >= 1 && i <= 3
        });
      }
    } else if (name === 'faint') {
      // 8 frames: wobble, then flop down squished with dizzy eyes. Hold the last frame.
      for (i = 0; i < 8; i++) {
        fr.push({
          rot: [0, 8, -8, 10, -4, 0, 0, 0][i], sq: [1, 0.98, 0.96, 0.92, 0.84, 0.74, 0.7, 0.7][i],
          bob: [0, -6, -4, -2, 2, 4, 5, 5][i], earA: [-2, -6, -8, -10, -12, -14, -14, -14][i],
          tailA: [0, -6, -10, -14, -18, -20, -20, -20][i],
          pawL: [0, 4], pawR: [0, 4],
          eyes: i >= 2 ? 'dizzy' : 'squeeze', mouth: 'pant'
        });
      }
    }
    return fr;
  }

  var api = { drawPet: drawPet, makeAnim: makeAnim, ROSTER: ROSTER };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PulsePet = api;
})(this);
