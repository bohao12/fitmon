/*
 * PulsePal girl: an original chibi sporty girl drawn as SVG from code.
 * One source for every picture of her: the watch frames (render.js turns these into PNGs)
 * and the phone prototype (draws her live in the browser).
 *
 * drawGirl(pose, look, idPrefix) -> SVG string, viewBox 0 0 200 260.
 * Animations are lists of poses: ANIMS.idle / run / cheer, built by makeAnim(name, look).
 */
(function (root) {
  'use strict';

  var OUT = '#4a2c34';
  var SKIN = '#ffe8da';
  var SKIN_SH = '#f6c7b4';

  // Gacha roster. Each girl is the same body with a different hair style and colours.
  var ROSTER = [
    { id: 'momo', name: 'Momo', rarity: 1, style: 'ponytail', hair: '#ff9bb5', hairSh: '#e3718f', hairHi: '#ffd3df', eye: '#25b3a4', eyeDk: '#0f6b63', top: '#ffffff', acc: '#36c7b2', shorts: '#36c7b2', shoe: '#ffffff', sole: '#ff7d9e', band: '#ffd447', tag: 'Cheerful runner' },
    { id: 'rin', name: 'Rin', rarity: 1, style: 'twintails', hair: '#7cc4ff', hairSh: '#4f93d6', hairHi: '#d4ecff', eye: '#ff7a59', eyeDk: '#a23d24', top: '#fff6d6', acc: '#ff9f43', shorts: '#3b5bdb', shoe: '#ffffff', sole: '#ff9f43', band: '#ff6b6b', tag: 'Sprint queen' },
    { id: 'nao', name: 'Nao', rarity: 1, style: 'bob', hair: '#5a4a5f', hairSh: '#3a2f3f', hairHi: '#9c8aa3', eye: '#8f6bff', eyeDk: '#4b2fb3', top: '#e9fff4', acc: '#20c997', shorts: '#495057', shoe: '#ffffff', sole: '#20c997', band: '#20c997', tag: 'Calm stamina' },
    { id: 'kiki', name: 'Kiki', rarity: 2, style: 'ponytail', hair: '#ffb547', hairSh: '#e08a17', hairHi: '#ffe2ad', eye: '#3f8cff', eyeDk: '#1c4fa8', top: '#ffffff', acc: '#ff5c8a', shorts: '#ff5c8a', shoe: '#2b2d42', sole: '#ffd447', band: '#3f8cff', tag: 'Power hitter' },
    { id: 'yuzu', name: 'Yuzu', rarity: 2, style: 'twintails', hair: '#c3f26b', hairSh: '#8fc23a', hairHi: '#ecffc9', eye: '#ff5ca8', eyeDk: '#a8246a', top: '#2b2d42', acc: '#c3f26b', shorts: '#2b2d42', shoe: '#ffffff', sole: '#ff5ca8', band: '#ff5ca8', tag: 'Endless energy' },
    { id: 'luna', name: 'Luna', rarity: 3, style: 'ponytail', hair: '#f4f1ff', hairSh: '#bdb3e6', hairHi: '#ffffff', eye: '#b06bff', eyeDk: '#5d2a9e', top: '#3d2c6b', acc: '#ffd447', shorts: '#3d2c6b', shoe: '#ffffff', sole: '#b06bff', band: '#ffd447', tag: 'Moonlight marathoner' }
  ];

  function f(n) { return (Math.round(n * 10) / 10).toString(); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function lerpP(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]; }
  function mirror(p) { return [200 - p[0], p[1]]; }

  function limb(pts, w, color, cap) {
    var d = 'M' + pts.map(function (p) { return f(p[0]) + ' ' + f(p[1]); }).join(' L');
    cap = cap || 'round';
    return '<path d="' + d + '" fill="none" stroke="' + OUT + '" stroke-width="' + (w + 5) + '" stroke-linecap="' + cap + '" stroke-linejoin="round"/>' +
      '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="' + w + '" stroke-linecap="' + cap + '" stroke-linejoin="round"/>';
  }

  // ---- arms -------------------------------------------------------------
  // Left-arm key poses (shoulder fixed). Right arm is mirrored.
  var SHOULDER = [82, 143];
  var ARM = {
    rest: { e: [75, 162], h: [74, 180] },
    fwd: { e: [70, 161], h: [86, 151] },
    back: { e: [70, 157], h: [64, 173] },
    up: { e: [63, 133], h: [45, 117] }
  };

  function armPoints(a) {
    // a: { swing: -1..1 (running pump), up: 0..1 (raise) }
    var e, h;
    if (a.swing !== undefined) {
      var t = (a.swing + 1) / 2;
      e = lerpP(ARM.back.e, ARM.fwd.e, t);
      h = lerpP(ARM.back.h, ARM.fwd.h, t);
    } else {
      e = ARM.rest.e.slice(); h = ARM.rest.h.slice();
    }
    var u = a.up || 0;
    if (u) { e = lerpP(e, ARM.up.e, u); h = lerpP(h, ARM.up.h, u); }
    if (a.wave) { h = [h[0] + a.wave, h[1]]; }
    if (a.sway) { h = [h[0] + a.sway, h[1]]; e = [e[0] + a.sway * 0.4, e[1]]; }
    return [SHOULDER, e, h];
  }

  function drawArm(pts, look, side) {
    if (side === 'R') pts = pts.map(mirror);
    var s = pts[0], e = pts[1], h = pts[2];
    var sleeveEnd = lerpP(s, e, 0.5);
    return limb([s, e, h], 10, SKIN) +
      limb([s, sleeveEnd], 13, look.top) +
      '<circle cx="' + f(h[0]) + '" cy="' + f(h[1]) + '" r="6.4" fill="' + SKIN + '" stroke="' + OUT + '" stroke-width="2.4"/>';
  }

  // ---- legs -------------------------------------------------------------
  var HIP = [90, 192];
  function legPoints(lift, tuck) {
    var k = lerpP([89, 217], [85, 205], lift);
    var ft = lerpP([88, 241], [87, 226], lift);
    if (tuck) { k = lerpP(k, [84, 212], tuck); ft = lerpP(ft, [86, 233], tuck); }
    return [HIP, k, ft];
  }

  function drawLeg(pts, look, side) {
    if (side === 'R') pts = pts.map(mirror);
    var k = pts[1], ft = pts[2];
    var sockTop = lerpP(k, ft, 0.62);
    var out = side === 'L' ? -1.5 : 1.5;
    return limb(pts, 13.5, SKIN) +
      limb([sockTop, ft], 14, '#ffffff', 'butt') +
      '<ellipse cx="' + f(ft[0] + out) + '" cy="' + f(ft[1] + 6) + '" rx="10.8" ry="4.6" fill="' + look.sole + '" stroke="' + OUT + '" stroke-width="2.2"/>' +
      '<ellipse cx="' + f(ft[0] + out) + '" cy="' + f(ft[1] + 2.5) + '" rx="9.6" ry="6.2" fill="' + look.shoe + '" stroke="' + OUT + '" stroke-width="2.2"/>' +
      '<path d="M' + f(ft[0] + out - 4) + ' ' + f(ft[1] + 0.5) + ' l8 0" stroke="' + look.sole + '" stroke-width="1.8" stroke-linecap="round"/>';
  }

  // ---- hair -------------------------------------------------------------
  function tailPath(look) {
    // Ponytail hanging out to the right of the head, root at (128,38).
    return 'M120 40 C146 22 178 46 176 86 C175 110 166 128 154 140 C158 120 156 104 150 92 C146 106 140 114 132 120 C140 96 138 70 120 52 Z';
  }

  function drawTails(look, pose) {
    var a = pose.tail || 0;
    var out = '';
    if (look.style === 'ponytail') {
      out += '<g transform="rotate(' + f(a) + ' 128 40)">' +
        '<path d="' + tailPath(look) + '" fill="' + look.hair + '" stroke="' + OUT + '" stroke-width="2.6" stroke-linejoin="round"/>' +
        '<path d="M150 60 C162 76 164 98 156 120" fill="none" stroke="' + look.hairSh + '" stroke-width="3" stroke-linecap="round"/>' +
        '</g>';
    } else if (look.style === 'twintails') {
      var tl = 'M60 56 C34 60 22 96 28 132 C30 146 36 156 44 162 C40 146 42 130 48 118 C50 132 56 140 62 144 C56 118 60 90 72 66 Z';
      out += '<g transform="rotate(' + f(a) + ' 62 58)"><path d="' + tl + '" fill="' + look.hair + '" stroke="' + OUT + '" stroke-width="2.6" stroke-linejoin="round"/>' +
        '<path d="M44 84 C36 104 36 124 42 140" fill="none" stroke="' + look.hairSh + '" stroke-width="3" stroke-linecap="round"/></g>';
      out += '<g transform="translate(200 0) scale(-1 1) rotate(' + f(-a) + ' 62 58)"><path d="' + tl + '" fill="' + look.hair + '" stroke="' + OUT + '" stroke-width="2.6" stroke-linejoin="round"/>' +
        '<path d="M44 84 C36 104 36 124 42 140" fill="none" stroke="' + look.hairSh + '" stroke-width="3" stroke-linecap="round"/></g>';
    }
    return out;
  }

  function drawBackHair(look) {
    var low = look.style === 'bob' ? 134 : 118;
    return '<path d="M46 96 C36 44 72 28 100 28 C128 28 164 44 154 96 L156 ' + low + ' Q150 ' + (low + 8) + ' 140 ' + (low - 2) +
      ' L136 108 L64 108 L60 ' + (low - 2) + ' Q50 ' + (low + 8) + ' 44 ' + low + ' Z" fill="' + look.hairSh + '" stroke="' + OUT + '" stroke-width="2.6" stroke-linejoin="round"/>';
  }

  function drawFrontHair(look) {
    var s = '';
    // side locks framing the face
    var lockL = look.style === 'bob' ? 'M46 78 C40 104 44 124 56 138 C58 120 60 104 64 92 Z' : 'M47 78 C42 100 46 118 54 130 C57 114 59 102 63 92 Z';
    s += '<path d="' + lockL + '" fill="' + look.hair + '" stroke="' + OUT + '" stroke-width="2.4" stroke-linejoin="round"/>';
    s += '<g transform="translate(200 0) scale(-1 1)"><path d="' + lockL + '" fill="' + look.hair + '" stroke="' + OUT + '" stroke-width="2.4" stroke-linejoin="round"/></g>';
    // bangs: dome plus soft pointed strands
    s += '<path d="M46 90 C42 50 70 30 100 30 C130 30 158 50 154 90 ' +
      'Q150 80 145 72 Q144 84 140 92 Q138 74 134 64 Q130 66 127 71 Q120 64 114 60 Q108 74 100 86 Q92 74 86 60 Q80 64 73 71 Q70 66 66 64 Q62 74 60 92 Q56 84 55 72 Q50 80 46 90 Z" ' +
      'fill="' + look.hair + '" stroke="' + OUT + '" stroke-width="2.6" stroke-linejoin="round"/>';
    // shine
    s += '<path d="M70 46 Q84 38 98 38 Q88 44 82 52 Q76 48 70 46 Z" fill="' + look.hairHi + '" opacity="0.9"/>';
    s += '<path d="M112 40 Q122 40 130 46 Q122 46 116 50 Z" fill="' + look.hairHi + '" opacity="0.8"/>';
    return s;
  }

  function drawBand(look) {
    return '<path d="M47 66 Q100 38 153 66 L151 56 Q100 28 49 56 Z" fill="' + look.band + '" stroke="' + OUT + '" stroke-width="2.4" stroke-linejoin="round"/>' +
      '<path d="M52 59.5 Q100 34 148 59.5" fill="none" stroke="#ffffff" stroke-width="2" opacity="0.7"/>';
  }

  function drawScrunchies(look) {
    function sc(x, y) {
      return '<g><circle cx="' + x + '" cy="' + y + '" r="7.5" fill="' + look.band + '" stroke="' + OUT + '" stroke-width="2.2"/>' +
        '<circle cx="' + (x - 2) + '" cy="' + (y - 2) + '" r="2.2" fill="#ffffff" opacity="0.7"/></g>';
    }
    if (look.style === 'ponytail') return sc(128, 36);
    if (look.style === 'twintails') return sc(60, 56) + sc(140, 56);
    return '';
  }

  // ---- face -------------------------------------------------------------
  function drawEye(cx, cy, mode, look, id) {
    if (mode === 'closed') {
      return '<path d="M' + (cx - 10) + ' ' + (cy + 1) + ' Q' + cx + ' ' + (cy + 7) + ' ' + (cx + 10) + ' ' + (cy + 1) + '" fill="none" stroke="' + OUT + '" stroke-width="3.2" stroke-linecap="round"/>';
    }
    if (mode === 'happy') {
      return '<path d="M' + (cx - 10) + ' ' + (cy + 4) + ' Q' + cx + ' ' + (cy - 9) + ' ' + (cx + 10) + ' ' + (cy + 4) + '" fill="none" stroke="' + OUT + '" stroke-width="3.4" stroke-linecap="round"/>';
    }
    var s = '';
    s += '<ellipse cx="' + cx + '" cy="' + cy + '" rx="10.6" ry="13" fill="#ffffff"/>';
    s += '<ellipse cx="' + cx + '" cy="' + (cy + 1.4) + '" rx="9.2" ry="11.8" fill="url(#' + id + 'iris)"/>';
    s += '<ellipse cx="' + cx + '" cy="' + (cy + 2.8) + '" rx="4.6" ry="6.4" fill="' + look.eyeDk + '"/>';
    s += '<circle cx="' + (cx - 3.6) + '" cy="' + (cy - 4.2) + '" r="4" fill="#ffffff"/>';
    s += '<circle cx="' + (cx + 3.8) + '" cy="' + (cy + 5.6) + '" r="1.9" fill="#ffffff"/>';
    var outer = cx < 100 ? -1 : 1;
    // thick rounded upper lash, highest in the middle, plus a small upward flick at the outer corner
    s += '<path d="M' + (cx - 11.5) + ' ' + (cy - 3) + ' Q' + cx + ' ' + (cy - 19) + ' ' + (cx + 11.5) + ' ' + (cy - 3) + '" fill="none" stroke="' + OUT + '" stroke-width="3.8" stroke-linecap="round"/>';
    s += '<path d="M' + (cx + outer * 11) + ' ' + (cy - 3.5) + ' l' + (outer * 3) + ' -1.5" stroke="' + OUT + '" stroke-width="2.6" stroke-linecap="round"/>';
    return s;
  }

  function drawMouth(mode) {
    switch (mode) {
      case 'open':
        return '<path d="M94 111 Q100 121 106 111 Z" fill="#c8475a" stroke="' + OUT + '" stroke-width="2" stroke-linejoin="round"/>' +
          '<path d="M97 116.5 Q100 119 103 116.5" fill="#ff9aa8"/>';
      case 'grin':
        return '<path d="M91 109 Q100 125 109 109 Z" fill="#c8475a" stroke="' + OUT + '" stroke-width="2.2" stroke-linejoin="round"/>' +
          '<path d="M95 117 Q100 121.5 105 117" fill="#ff9aa8"/>';
      case 'pant':
        return '<ellipse cx="100" cy="114" rx="3.6" ry="4.6" fill="#c8475a" stroke="' + OUT + '" stroke-width="2"/>';
      default: // smile
        return '<path d="M94 111 Q97 115 100 112 Q103 115 106 111" fill="none" stroke="' + OUT + '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>';
    }
  }

  function drawFace(look, pose, id) {
    var s = '';
    s += '<path d="M52 86 C52 52 148 52 148 86 C148 113 128 133 100 134 C72 133 52 113 52 86 Z" fill="' + SKIN + '" stroke="' + OUT + '" stroke-width="2.6"/>';
    s += '<ellipse cx="70" cy="110" rx="8.5" ry="4.6" fill="#ff8fa8" opacity="0.45"/>';
    s += '<ellipse cx="130" cy="110" rx="8.5" ry="4.6" fill="#ff8fa8" opacity="0.45"/>';
    s += '<path d="M66 108 l-2 3 M71 108 l-2 3 M131 108 l-2 3 M136 108 l-2 3" stroke="#f07a95" stroke-width="1.3" stroke-linecap="round" opacity="0.8"/>';
    s += drawEye(79, 98, pose.eyes || 'open', look, id);
    s += drawEye(121, 98, pose.eyes || 'open', look, id);
    s += '<path d="M99.5 104.5 l1.4 1.8" stroke="' + SKIN_SH + '" stroke-width="1.6" stroke-linecap="round"/>';
    s += drawMouth(pose.mouth || 'smile');
    return s;
  }

  // ---- body -------------------------------------------------------------
  function drawTorso(look) {
    var s = '';
    s += '<path d="M95 124 L105 124 L105 140 L95 140 Z" fill="' + SKIN_SH + '"/>';
    s += '<path d="M84 137 Q100 142 116 137 L121 143 L123 181 Q100 185 77 181 L79 143 Z" fill="' + look.top + '" stroke="' + OUT + '" stroke-width="2.6" stroke-linejoin="round"/>';
    s += '<path d="M80 150 L84 180 M120 150 L116 180" stroke="' + look.acc + '" stroke-width="4" stroke-linecap="round"/>';
    s += '<path d="M92 139 Q100 146 108 139" fill="none" stroke="' + look.acc + '" stroke-width="2.6" stroke-linecap="round"/>';
    // little heart logo: the pulse theme
    s += '<path d="M100 166 C92 160 92 153 96.5 153 C98.5 153 100 155 100 156.5 C100 155 101.5 153 103.5 153 C108 153 108 160 100 166 Z" fill="' + look.acc + '" stroke="' + OUT + '" stroke-width="1.4"/>';
    return s;
  }

  function drawShorts(look) {
    return '<path d="M78 176 L122 176 L126 201 Q113 205 102 200 L100 193 L98 200 Q87 205 74 201 Z" fill="' + look.shorts + '" stroke="' + OUT + '" stroke-width="2.6" stroke-linejoin="round"/>' +
      '<path d="M78 181 L122 181" stroke="#ffffff" stroke-width="2" opacity="0.6"/>';
  }

  // ---- extras -----------------------------------------------------------
  function sparkle(x, y, r, color) {
    return '<path d="M' + x + ' ' + (y - r) + ' Q' + (x + r * 0.18) + ' ' + (y - r * 0.18) + ' ' + (x + r) + ' ' + y +
      ' Q' + (x + r * 0.18) + ' ' + (y + r * 0.18) + ' ' + x + ' ' + (y + r) + ' Q' + (x - r * 0.18) + ' ' + (y + r * 0.18) + ' ' + (x - r) + ' ' + y +
      ' Q' + (x - r * 0.18) + ' ' + (y - r * 0.18) + ' ' + x + ' ' + (y - r) + ' Z" fill="' + color + '"/>';
  }

  function sweat(x, y) {
    return '<path d="M' + x + ' ' + y + ' Q' + (x + 6) + ' ' + (y + 9) + ' ' + x + ' ' + (y + 12) + ' Q' + (x - 6) + ' ' + (y + 9) + ' ' + x + ' ' + y + ' Z" fill="#9fdcff" stroke="' + OUT + '" stroke-width="1.6"/>';
  }

  // ---- whole girl -------------------------------------------------------
  function drawGirl(pose, look, id) {
    pose = pose || {};
    look = look || ROSTER[0];
    id = id || 'g';
    var bob = pose.bob || 0;
    var tilt = pose.tilt || 0;
    var s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 260" width="200" height="260">';
    s += '<defs><linearGradient id="' + id + 'iris" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="' + look.eyeDk + '"/><stop offset="0.65" stop-color="' + look.eye + '"/><stop offset="1" stop-color="' + look.eye + '"/></linearGradient></defs>';
    var shadowScale = Math.max(0.55, 1 + Math.min(0, bob) / 40);
    s += '<ellipse cx="100" cy="252" rx="' + f(36 * shadowScale) + '" ry="' + f(5.5 * shadowScale) + '" fill="#000000" opacity="0.14"/>';
    s += '<g transform="translate(0 ' + f(bob) + ')">';
    // arms that swing behind the body are drawn first
    var armL = armPoints(pose.armL || {});
    var armR = armPoints(pose.armR || {});
    var legL = legPoints(pose.liftL || 0, pose.tuck || 0);
    var legR = legPoints(pose.liftR || 0, pose.tuck || 0);
    s += drawLeg(legL, look, 'L') + drawLeg(legR, look, 'R');
    s += drawShorts(look);
    s += drawTorso(look);
    var armsOver = (pose.armL && pose.armL.up > 0.3) || (pose.armR && pose.armR.up > 0.3);
    if (!armsOver) s += drawArm(armL, look, 'L') + drawArm(armR, look, 'R');
    s += '<g transform="rotate(' + f(tilt) + ' 100 132)">';
    s += drawTails(look, pose);
    s += drawBackHair(look);
    s += drawFace(look, pose, id);
    s += drawFrontHair(look);
    s += drawBand(look);
    s += drawScrunchies(look);
    if (pose.sweat) s += sweat(152, 74);
    s += '</g>';
    if (armsOver) s += drawArm(armL, look, 'L') + drawArm(armR, look, 'R');
    s += '</g>';
    if (pose.sparkles) {
      var k = pose.sparkles;
      s += sparkle(34, 70 - k * 4, 7 + k * 2, '#ffd447') + sparkle(168, 52 + k * 3, 6 + k * 2, '#ff9bb5') + sparkle(160, 150 - k * 5, 5 + k, '#7cc4ff') + sparkle(42, 160 + k * 2, 4 + k, '#ffd447');
    }
    s += '</svg>';
    return s;
  }

  // ---- animations -------------------------------------------------------
  function makeAnim(name) {
    var frames = [];
    var i, p;
    if (name === 'idle') {
      // 16 frames, about 2 s at 8 fps: breathing, gentle sway, one blink.
      for (i = 0; i < 16; i++) {
        p = i / 16 * Math.PI * 2;
        frames.push({
          bob: 1.6 * Math.sin(p),
          tilt: 1.8 * Math.sin(p + 0.6),
          tail: 4 * Math.sin(p - 0.8),
          armL: { sway: 1.2 * Math.sin(p) },
          armR: { sway: -1.2 * Math.sin(p) },
          eyes: (i === 12 || i === 13) ? 'closed' : 'open',
          mouth: 'smile'
        });
      }
    } else if (name === 'run') {
      // 8 frames: jogging in place, knees up, arms pumping, ponytail swinging.
      for (i = 0; i < 8; i++) {
        p = i / 8 * Math.PI * 2;
        var sn = Math.sin(p);
        frames.push({
          bob: 2 - 7 * Math.abs(sn),
          tilt: 2.5 * sn,
          tail: 13 * Math.sin(p - 0.9),
          liftL: Math.max(0, sn),
          liftR: Math.max(0, -sn),
          armL: { swing: -sn },
          armR: { swing: sn },
          eyes: 'open',
          mouth: (i % 4 < 2) ? 'open' : 'pant'
        });
      }
    } else if (name === 'cheer') {
      // 10 frames: crouch, jump with arms up and sparkles, land.
      var bobs = [4, -6, -15, -19, -19, -15, -6, 3, 1, 0];
      var ups = [0.1, 0.6, 1, 1, 1, 1, 0.8, 0.4, 0.2, 0];
      var tucks = [0.6, 0.3, 0.5, 0.6, 0.6, 0.5, 0.2, 0.6, 0.2, 0];
      for (i = 0; i < 10; i++) {
        frames.push({
          bob: bobs[i],
          tilt: [0, -2, -3, -2, 2, 3, 2, 0, 0, 0][i],
          tail: [0, -8, -14, -10, 6, 12, 8, -4, 2, 0][i],
          tuck: tucks[i],
          armL: { up: ups[i], wave: i >= 2 && i <= 5 ? (i % 2 ? 3 : -3) : 0 },
          armR: { up: ups[i], wave: i >= 2 && i <= 5 ? (i % 2 ? -3 : 3) : 0 },
          eyes: 'happy',
          mouth: 'grin',
          sparkles: (i >= 2 && i <= 6) ? (i - 1) / 2 : 0
        });
      }
    }
    return frames;
  }

  var api = { drawGirl: drawGirl, makeAnim: makeAnim, ROSTER: ROSTER };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PulseGirl = api;
})(this);
