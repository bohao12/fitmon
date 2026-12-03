/*
 * PulsePal pets: original 32x32 pixel-art creatures, built from shapes snapped to the pixel grid.
 * Every part gets 3-tone shading (light top-left rim, dark bottom-right rim), the silhouette gets a
 * 1 px dark outline, and faces are placed pixel by pixel.
 *
 * drawPet(pose, look)  -> SVG string, viewBox 0 0 40 40 (the pet's 32x32 grid sits at x 4, y 6)
 * makeAnim('idle' | 'run' | 'cheer' | 'attack' | 'hit' | 'faint') -> list of poses
 * SIZE = 40. Draw it at a whole multiple of 40 px (200 on the watch) for perfectly square pixels.
 * Works in Node (module.exports) and the browser (window.PulsePet).
 */
(function (root) {
  'use strict';

  var SIZE = 40, OX = 4, OY = 6, G = 32; // canvas, where the pet's grid starts, pet grid size

  var ROSTER = [
    { id: 'mochi', name: 'Mochi', kind: 'bunny', rarity: 1, tag: 'Cheerful hopper' },
    { id: 'kumo', name: 'Kumo', kind: 'cat', rarity: 1, tag: 'Speedy paws' },
    { id: 'kuma', name: 'Kuma', kind: 'bear', rarity: 1, tag: 'Steady stamina' },
    { id: 'kitsu', name: 'Kitsu', kind: 'fox', rarity: 2, tag: 'Power pouncer' },
    { id: 'pistachio', name: 'Pista', kind: 'dragon', rarity: 2, tag: 'Endless energy' },
    { id: 'luna', name: 'Luna', kind: 'starcat', rarity: 3, tag: 'Moonlight marathoner' }
  ];

  var EYE = '#2b1b24', SHINE = '#ffffff', BLUSH = '#ff9eb5';

  // ---- a sprite: parts (shaded, outlined) plus flat detail pixels, all in pet-grid coordinates ----
  function Sprite(pal) {
    var part = [], flat = [], x, y;
    for (y = 0; y < SIZE; y++) { part.push(new Array(SIZE).fill(null)); flat.push(new Array(SIZE).fill(null)); }
    function inside(x, y) { return x >= 0 && y >= 0 && x < SIZE && y < SIZE; }
    function set(x, y, p) { if (inside(x, y)) { part[y][x] = p; flat[y][x] = null; } }
    var S = {
      ell: function (cx, cy, rx, ry, p) {
        cx += OX; cy += OY;
        for (var y = Math.floor(cy - ry); y <= cy + ry; y++) for (var x = Math.floor(cx - rx); x <= cx + rx; x++) {
          var a = (x + 0.5 - cx) / rx, b = (y + 0.5 - cy) / ry;
          if (a * a + b * b <= 1) set(x, y, p);
        }
        return S;
      },
      poly: function (pts, p) {
        pts = pts.map(function (q) { return [q[0] + OX, q[1] + OY]; });
        for (var y = 0; y < SIZE; y++) for (var x = 0; x < SIZE; x++) {
          var px = x + 0.5, py = y + 0.5, inPoly = false;
          for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
            var xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
            if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) inPoly = !inPoly;
          }
          if (inPoly) set(x, y, p);
        }
        return S;
      },
      px: function (list, color) {
        list.forEach(function (q) { var x = q[0] + OX, y = q[1] + OY; if (inside(x, y)) flat[y][x] = color; });
        return S;
      },
      // the same pixels mirrored across the pet's centre line as well
      pxm: function (list, color) { return S.px(list.concat(list.map(function (q) { return [G - 1 - q[0], q[1]]; })), color); },
      render: function () {
        var out = [], x, y;
        function same(x, y, p) { return inside(x, y) && part[y][x] === p; }
        for (y = 0; y < SIZE; y++) {
          out.push(new Array(SIZE).fill(null));
          for (x = 0; x < SIZE; x++) {
            var p = part[y][x];
            if (!p) { if (flat[y][x]) out[y][x] = flat[y][x]; continue; }
            var c = pal[p], col = c[1];
            if (!same(x, y + 1, p) || !same(x + 1, y + 1, p)) col = c[2];
            else if (!same(x - 1, y - 1, p) && !same(x, y - 1, p)) col = c[0];
            out[y][x] = flat[y][x] || col;
          }
        }
        // 1 px outline around the silhouette of the parts
        var line = [];
        for (y = 0; y < SIZE; y++) {
          line.push(new Array(SIZE).fill(false));
          for (x = 0; x < SIZE; x++) {
            if (part[y][x]) continue;
            if ((inside(x + 1, y) && part[y][x + 1]) || (inside(x - 1, y) && part[y][x - 1]) || (inside(x, y + 1) && part[y + 1][x]) || (inside(x, y - 1) && part[y - 1][x])) line[y][x] = true;
          }
        }
        for (y = 0; y < SIZE; y++) for (x = 0; x < SIZE; x++) if (line[y][x]) out[y][x] = pal.outline;
        return out;
      }
    };
    return S;
  }
  function tone(a, b, c) { return [a, b, c]; }

  // ---- faces ----
  // f: { ex: left eye column, ey: eye top row, h: eye height, iris, nose: [color, y] | null, my: mouth row, ink: mouth colour, blush: [[x,y]] }
  function face(s, P, f) {
    var hy = P.hy, ey = f.ey + hy, h = f.h, L = f.ex, R = G - 2 - f.ex, ink = f.ink;
    var e = P.eyes || 'open';
    [L, R].forEach(function (x0, side) {
      if (e === 'open') {
        var col = [];
        for (var k = 0; k < h; k++) col.push([x0, ey + k], [x0 + 1, ey + k]);
        s.px(col, EYE).px([[x0, ey]], SHINE).px([[x0 + 1, ey + h - 1]], f.iris);
      } else if (e === 'closed') s.px([[x0, ey + h - 1], [x0 + 1, ey + h - 1]], EYE);
      else if (e === 'happy') s.px([[x0, ey + 1], [x0 + 1, ey + 1], [x0 - 1, ey + 2], [x0 + 2, ey + 2]], EYE);
      else if (e === 'squeeze') s.px(side === 0 ? [[x0, ey], [x0 + 1, ey + 1], [x0, ey + 2]] : [[x0 + 1, ey], [x0, ey + 1], [x0 + 1, ey + 2]], EYE);
      else if (e === 'x') { var a = side === 0 ? x0 : x0 - 1; s.px([[a, ey], [a + 2, ey], [a + 1, ey + 1], [a, ey + 2], [a + 2, ey + 2]], EYE); }
    });
    if (f.blush && e !== 'x') s.pxm(f.blush.map(function (q) { return [q[0], q[1] + hy]; }), BLUSH);
    if (f.nose) s.px(f.nose[2] || [[15, f.nose[1] + hy], [16, f.nose[1] + hy]], f.nose[0]);
    var my = f.my + hy, m = P.mouth || 'smile';
    // f.smile: the resting mouth as [x, row offset from my] pixels (default: a small U)
    if (m === 'smile') s.px((f.smile || [[14, 0], [17, 0], [15, 1], [16, 1]]).map(function (q) { return [q[0], my + q[1]]; }), ink);
    else if (m === 'open') s.px([[15, my], [16, my], [15, my + 1]], ink).px([[16, my + 1]], '#ff7d9e');
    else if (m === 'grin') s.px([[13, my], [18, my], [14, my + 1], [17, my + 1]], ink).px([[15, my + 1], [16, my + 1]], '#ff7d9e');
    else if (m === 'flat') s.px([[15, my], [16, my]], ink);
  }
  function sweat(s, P) { if (P.sweat) s.px([[27, 7 + P.hy], [26, 8 + P.hy], [27, 8 + P.hy], [27, 9 + P.hy]], '#8fd6ff'); }
  function arms(s, P, lx, rx, y) {
    s.ell(lx + P.aL[0], y + P.aL[1], 1.8, 1.7, 'arm').ell(rx + P.aR[0], y + P.aR[1], 1.8, 1.7, 'arm');
  }
  function feet(s, P, pal, lx, rx, rx2) {
    s.ell(lx, 29.6 - P.fL, rx2 || 2.6, 1.7, 'paw').ell(rx, 29.6 - P.fR, rx2 || 2.6, 1.7, 'paw');
  }
  function catEars(s, P, inner) {
    var y = P.hy + P.ey;
    s.poly([[6, 13 + y], [8, 2.5 + y], [14, 9 + y]], 'head').poly([[26, 13 + y], [24, 2.5 + y], [18, 9 + y]], 'head');
    s.poly([[8, 10 + y], [8.6, 5 + y], [11.5, 8.5 + y]], inner).poly([[24, 10 + y], [23.4, 5 + y], [20.5, 8.5 + y]], inner);
  }

  // ---- the six pets ----
  var PINK = tone('#ffe0ea', '#ffc2d4', '#f09ab4'), SKY = tone('#d8eeff', '#a9d6ff', '#76aee6'), TAN = tone('#f0c690', '#d9a46a', '#b07a43');
  var FOX = tone('#ffb070', '#f08a3c', '#c9622a'), MINT = tone('#c8f5da', '#8fe0b0', '#55b884'), LILAC = tone('#ece4ff', '#c9b6ff', '#9b84ea');
  var KINDS = {
    bunny: function (P) {
      var s = Sprite({ outline: '#4a2433', head: PINK, body: PINK, arm: PINK, inner: tone('#ff9ab8', '#ff8aac', '#ef7299'),
        belly: tone('#ffffff', '#fff6f0', '#f5dfe0'), paw: tone('#ffffff', '#fff0f4', '#f2cdd8'), tail: tone('#ffffff', '#fff6f8', '#f0d6de') });
      var y = P.hy + P.ey;
      s.ell(24.5 + P.tw, 26, 2.4, 2.4, 'tail');
      // ears lean out a little: a lower and an upper oval each
      s.ell(11.2, 8.5 + y, 2.5, 5, 'head').ell(10.4, 4.6 + y, 2.2, 3.4, 'head').ell(20.8, 8.5 + y, 2.5, 5, 'head').ell(21.6, 4.6 + y, 2.2, 3.4, 'head');
      s.ell(11.2, 8.8 + y, 1, 3.6, 'inner').ell(10.5, 5.4 + y, 0.9, 2.2, 'inner').ell(20.8, 8.8 + y, 1, 3.6, 'inner').ell(21.5, 5.4 + y, 0.9, 2.2, 'inner');
      s.ell(16, 24.5, 7.6, 6, 'body').ell(16, 25.5, 4.6, 4, 'belly');
      s.ell(16, 15.6 + P.hy, 9.6, 7.6, 'head');
      feet(s, P, null, 12.5, 19.5); arms(s, P, 9.2, 22.8, 23.6);
      face(s, P, { ex: 11, ey: 14, h: 3, iris: '#a05a78', nose: ['#e0607f', 17], my: 19, smile: [[14, 0], [15, 1], [16, 1], [17, 0]], ink: '#9c3f5f', blush: [[9, 18], [10, 18]] });
      sweat(s, P);
      return s;
    },
    cat: function (P) {
      var s = Sprite({ outline: '#20304a', head: SKY, body: SKY, arm: SKY, tail: SKY, inner: tone('#ffb3c8', '#ff9fba', '#f087a6'),
        belly: tone('#ffffff', '#f6fbff', '#dceaf6'), paw: tone('#ffffff', '#f2f8ff', '#d2e2f2') });
      var t = P.tw;
      // a curled tail rising behind the right side
      s.ell(24.6, 27.4, 2.2, 1.6, 'tail').ell(27 + t * 0.5, 25, 1.6, 2.2, 'tail').ell(28 + t, 21.4, 1.5, 2.2, 'tail').ell(27.4 + t, 18.2, 1.7, 1.7, 'tail');
      catEars(s, P, 'inner');
      s.ell(16, 24.5, 7.2, 6, 'body').ell(16, 25.5, 4.2, 4, 'belly');
      s.ell(16, 15.6 + P.hy, 9.8, 7.2, 'head');
      feet(s, P, null, 12.5, 19.5, 2.5); arms(s, P, 9.4, 22.6, 23.6);
      face(s, P, { ex: 11, ey: 14, h: 3, iris: '#3f8cff', nose: ['#ff8fae', 17], my: 19, smile: [[14, 0], [15, 1], [16, 1], [17, 0]], ink: '#3d5a80', blush: [[9, 18]] });
      s.pxm([[15, 9 + P.hy], [14, 10 + P.hy]], '#76aee6');
      s.pxm([[3, 16 + P.hy], [4, 16 + P.hy], [3, 18 + P.hy], [4, 18 + P.hy]], '#20304a');
      sweat(s, P);
      return s;
    },
    bear: function (P) {
      var s = Sprite({ outline: '#3d2614', head: TAN, body: TAN, arm: TAN, inner: tone('#c98f5a', '#b98050', '#a06c40'),
        muzzle: tone('#fff1da', '#f7dfb8', '#e6c595'), paw: tone('#fff1da', '#f2d9b0', '#dcbb8a') });
      var y = P.hy + P.ey;
      s.ell(8.5, 8.5 + y, 3.3, 3.3, 'head').ell(23.5, 8.5 + y, 3.3, 3.3, 'head').ell(8.5, 8.5 + y, 1.6, 1.6, 'inner').ell(23.5, 8.5 + y, 1.6, 1.6, 'inner');
      s.ell(16, 25, 8.6, 5.6, 'body').ell(16, 26, 5, 3.6, 'muzzle');
      s.ell(16, 15.6 + P.hy, 10.4, 8, 'head');
      s.ell(16, 19 + P.hy, 4.2, 2.9, 'muzzle');
      feet(s, P, null, 12, 20, 2.8); arms(s, P, 8.2, 23.8, 24.2);
      face(s, P, { ex: 10, ey: 13, h: 3, iris: '#8a5a2b', nose: ['#3d2614', 17, [[15, 17 + P.hy], [16, 17 + P.hy], [15, 18 + P.hy], [16, 18 + P.hy]]], my: 20, smile: [[14, 0], [15, 1], [16, 1], [17, 0]], ink: '#7a4a26', blush: [[8, 17]] });
      s.px([[15, 17 + P.hy]], '#8a6040'); // nose shine
      sweat(s, P);
      return s;
    },
    fox: function (P) {
      var s = Sprite({ outline: '#3e1c10', head: FOX, body: FOX, arm: FOX, tail: FOX, cream: tone('#ffffff', '#fff3e3', '#f2d6bc'),
        tip: tone('#ffffff', '#fff3e3', '#f2d6bc'), inner: tone('#6b3522', '#5a2c1c', '#4a2216'), paw: tone('#8a4a30', '#6b3522', '#4e2618') });
      var y = P.hy + P.ey;
      s.ell(25 + P.tw * 0.5, 22.5, 4.4, 7, 'tail').ell(26 + P.tw, 15.5, 2.8, 2.8, 'tip');
      s.poly([[5, 13 + y], [7.5, 1.5 + y], [14, 9 + y]], 'head').poly([[27, 13 + y], [24.5, 1.5 + y], [18, 9 + y]], 'head');
      s.poly([[7.5, 10 + y], [8, 4.5 + y], [11.5, 8.6 + y]], 'inner').poly([[24.5, 10 + y], [24, 4.5 + y], [20.5, 8.6 + y]], 'inner');
      s.ell(16, 25, 6.8, 5.6, 'body').ell(16, 23.6, 3.2, 3.8, 'cream');
      s.ell(16, 14.5 + P.hy, 10, 7, 'head');
      s.ell(10.5, 18.5 + P.hy, 4.2, 2.6, 'cream').ell(21.5, 18.5 + P.hy, 4.2, 2.6, 'cream').ell(16, 19 + P.hy, 3, 2.2, 'cream');
      feet(s, P, null, 12.5, 19.5, 2.3); arms(s, P, 9.8, 22.2, 24);
      face(s, P, { ex: 11, ey: 13, h: 3, iris: '#3e8f3a', nose: ['#2b1b24', 17], my: 19, smile: [[14, 0], [15, 1], [16, 1], [17, 0]], ink: '#8a4a30', blush: [[8, 16]] });
      sweat(s, P);
      return s;
    },
    dragon: function (P) {
      var s = Sprite({ outline: '#1d3b2a', head: MINT, body: MINT, arm: MINT, tail: MINT, wing: tone('#9ee8c0', '#6cc79a', '#3f9c70'),
        horn: tone('#fff6cc', '#ffe08a', '#e0b84a'), belly: tone('#fffbe6', '#fff3c4', '#ead79a'), paw: tone('#c8f5da', '#a6e8c2', '#6fc796') });
      var y = P.hy + P.ey, w = P.ey; // wings flap with the ears
      s.poly([[2, 16 + w], [8, 18], [7, 26]], 'wing').poly([[30, 16 + w], [24, 18], [25, 26]], 'wing');
      s.ell(24.5 + P.tw * 0.5, 28.2, 4.5, 1.9, 'tail').poly([[27 + P.tw, 26], [29.5 + P.tw, 24], [29 + P.tw, 27.5]], 'horn');
      s.poly([[10, 9 + y], [10.5, 2.5 + y], [13.5, 8 + y]], 'horn').poly([[22, 9 + y], [21.5, 2.5 + y], [18.5, 8 + y]], 'horn');
      s.ell(16, 24.5, 7.4, 6, 'body').ell(16, 25.5, 4.4, 4.2, 'belly');
      s.ell(16, 14.8 + P.hy, 9.4, 7.8, 'head');
      feet(s, P, null, 12.5, 19.5, 2.5); arms(s, P, 9.4, 22.6, 23.4);
      face(s, P, { ex: 11, ey: 13, h: 3, iris: '#1f9e74', my: 18, smile: [[14, 0], [15, 1], [16, 1], [17, 0]], ink: '#2f6b4c', blush: [[9, 17]] });
      if (!P.mouth || P.mouth === 'smile') s.px([[17, 19 + P.hy]], '#ffffff'); // tiny fang
      s.pxm([[13, 17 + P.hy]], '#55b884');
      s.px([[13, 24], [14, 24], [15, 24], [16, 24], [17, 24], [18, 24], [13, 27], [14, 27], [15, 27], [16, 27], [17, 27], [18, 27]], '#ead79a');
      s.px([[15, 6 + P.hy], [16, 6 + P.hy], [16, 5 + P.hy]], '#3f9c70');
      sweat(s, P);
      return s;
    },
    starcat: function (P) {
      var s = Sprite({ outline: '#2c1f52', head: LILAC, body: LILAC, arm: LILAC, tail: LILAC, inner: tone('#ffd27a', '#ffc531', '#e0a400'),
        belly: tone('#ffffff', '#f7f3ff', '#e0d8f6'), paw: tone('#ffffff', '#f4efff', '#dcd2f4'), star: tone('#fff2a8', '#ffd447', '#e8ac00') });
      var t = P.tw;
      s.ell(24.6, 27.4, 2.2, 1.6, 'tail').ell(27 + t * 0.5, 25, 1.6, 2.2, 'tail').ell(28 + t, 21.6, 1.5, 2.2, 'tail');
      s.poly([[28 + t, 12], [29.2 + t, 15], [32 + t, 15.4], [29.9 + t, 17.2], [30.6 + t, 20.2], [28 + t, 18.6], [25.4 + t, 20.2], [26.1 + t, 17.2], [24 + t, 15.4], [26.8 + t, 15]], 'star');
      catEars(s, P, 'inner');
      s.ell(16, 24.5, 7.2, 6, 'body').ell(16, 25.5, 4.2, 4, 'belly');
      s.ell(16, 15.6 + P.hy, 9.8, 7.2, 'head');
      feet(s, P, null, 12.5, 19.5, 2.5); arms(s, P, 9.4, 22.6, 23.6);
      face(s, P, { ex: 11, ey: 14, h: 3, iris: '#7a4fe0', nose: ['#ff9ec4', 17], my: 19, smile: [[14, 0], [15, 1], [16, 1], [17, 0]], ink: '#5a46a0', blush: [[9, 18]] });
      var hy = P.hy;
      s.px([[15, 9 + hy], [16, 9 + hy], [14, 10 + hy], [15, 10 + hy], [16, 10 + hy], [17, 10 + hy], [15, 11 + hy], [16, 11 + hy]], '#ffd447').px([[15, 9 + hy]], '#fff2a8');
      s.pxm([[3, 16 + hy], [4, 16 + hy], [3, 18 + hy], [4, 18 + hy]], '#2c1f52');
      sweat(s, P);
      return s;
    }
  };

  // ---- drawing ----
  function norm(p) {
    p = p || {};
    return {
      bob: p.bob | 0, dx: p.dx | 0, hy: p.hy | 0, ey: p.ey | 0, tw: p.tw | 0, fL: p.fL | 0, fR: p.fR | 0,
      aL: p.aL || [0, 0], aR: p.aR || [0, 0], eyes: p.eyes, mouth: p.mouth, sweat: !!p.sweat,
      sparkles: p.sparkles | 0, flash: !!p.flash, lie: !!p.lie
    };
  }
  function grid(P, look) {
    var g = (KINDS[look.kind] || KINDS.bunny)(P).render(), x, y, out = [];
    if (P.lie) { // knocked over: turn the sprite on its side and drop it to the ground
      var r = [];
      for (y = 0; y < SIZE; y++) { r.push([]); for (x = 0; x < SIZE; x++) r[y].push(g[SIZE - 1 - x][y]); }
      var low = 0;
      for (y = 0; y < SIZE; y++) for (x = 0; x < SIZE; x++) if (r[y][x]) low = y;
      g = r.slice(0);
      var drop = 37 - low;
      for (y = SIZE - 1; y >= 0; y--) g[y] = y - drop >= 0 ? r[y - drop] : new Array(SIZE).fill(null);
    }
    for (y = 0; y < SIZE; y++) {
      out.push(new Array(SIZE).fill(null));
      for (x = 0; x < SIZE; x++) {
        var sy = y - P.bob, sx = x - P.dx;
        if (sy >= 0 && sx >= 0 && sy < SIZE && sx < SIZE) out[y][x] = g[sy][sx];
      }
    }
    return out;
  }
  function sparkle(rects, cx, cy, k, color) {
    var n = k >= 2 ? 2 : 1;
    rects.push([cx, cy, 1, 1, color]);
    for (var i = 1; i <= n; i++) rects.push([cx - i, cy, 1, 1, color], [cx + i, cy, 1, 1, color], [cx, cy - i, 1, 1, color], [cx, cy + i, 1, 1, color]);
  }
  var cache = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
  function drawPet(pose, look) {
    look = look || ROSTER[0];
    var memo = cache && pose && typeof pose === 'object' ? (cache.get(pose) || (cache.set(pose, {}), cache.get(pose))) : null;
    if (memo && memo[look.kind]) return memo[look.kind];
    var P = norm(pose), g = grid(P, look), rects = [], x, y;
    // ground shadow, smaller while in the air
    var sw = Math.max(5, (P.lie ? 13 : 10) + Math.min(0, P.bob));
    rects.push([20 - sw + P.dx, 38, sw * 2, 1, 'rgba(60,30,40,.18)'], [20 - sw + 2 + P.dx, 39, sw * 2 - 4, 1, 'rgba(60,30,40,.12)']);
    for (y = 0; y < SIZE; y++) {
      for (x = 0; x < SIZE; x++) {
        var c = g[y][x];
        if (!c) continue;
        if (P.flash && !/^#[0-4]/.test(c)) c = '#ffffff'; // outlines and eyes stay dark
        var run = 1;
        while (x + run < SIZE && g[y][x + run] === g[y][x]) run++;
        rects.push([x, y, run, 1, c]);
        x += run - 1;
      }
    }
    if (P.sparkles) {
      var k = P.sparkles;
      sparkle(rects, 3, 10 - k, k, '#ffd447'); sparkle(rects, 36, 7 + k, k, '#ff9bb5'); sparkle(rects, 35, 26 - k, k, '#7cc4ff'); sparkle(rects, 4, 27, k, '#ffd447');
    }
    var s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" shape-rendering="crispEdges">';
    for (var i = 0; i < rects.length; i++) { var q = rects[i]; s += '<rect x="' + q[0] + '" y="' + q[1] + '" width="' + q[2] + '" height="' + q[3] + '" fill="' + q[4] + '"/>'; }
    s += '</svg>';
    if (memo) memo[look.kind] = s;
    return s;
  }

  // ---- animations: whole-pixel moves only, so the art stays crisp ----
  function makeAnim(name) {
    var fr = [], i;
    if (name === 'idle') {
      // 12 frames: a slow breath (head dips one pixel), ears and tail sway, one blink.
      for (i = 0; i < 12; i++) {
        var down = i >= 3 && i <= 6;
        fr.push({ hy: down ? 1 : 0, ey: i >= 4 && i <= 6 ? 1 : 0, tw: i < 6 ? 0 : 1, aL: [0, down ? 1 : 0], aR: [0, down ? 1 : 0], eyes: i === 9 || i === 10 ? 'closed' : 'open' });
      }
    } else if (name === 'run') {
      // 8 frames: bouncy hop-run, feet and arms pumping, ears flapping, sweat after a while.
      var bob = [0, -2, -3, -2, 0, -2, -3, -2];
      for (i = 0; i < 8; i++) {
        var left = i < 4;
        fr.push({
          bob: bob[i], hy: bob[i] === 0 ? 1 : 0, ey: bob[i] === -3 ? 1 : bob[i] === 0 ? -1 : 0, tw: left ? 1 : -1,
          fL: left && bob[i] < 0 ? 1 : 0, fR: !left && bob[i] < 0 ? 1 : 0,
          aL: [0, left ? -2 : 1], aR: [0, left ? 1 : -2], mouth: i % 4 < 2 ? 'open' : 'smile', sweat: i >= 4
        });
      }
    } else if (name === 'cheer') {
      // 10 frames: crouch, big jump with paws up and sparkles, landing squish.
      var cb = [1, -1, -4, -5, -5, -4, -2, 1, 0, 0], up = [0, 1, 1, 1, 1, 1, 1, 0, 0, 0];
      for (i = 0; i < 10; i++) {
        fr.push({
          bob: cb[i], hy: cb[i] > 0 ? 1 : 0, ey: [0, -1, -1, 0, 1, 1, 0, 1, 0, 0][i],
          aL: up[i] ? [-1, -8] : [0, 0], aR: up[i] ? [1, -8] : [0, 0], fL: up[i], fR: up[i],
          eyes: 'happy', mouth: 'grin', sparkles: i >= 2 && i <= 6 ? (i <= 3 ? 1 : 2) : 0
        });
      }
    } else if (name === 'attack') {
      // 8 frames: lean back, spring forward (to the right) with a paw strike, come back.
      var dx = [-1, -2, 1, 3, 4, 3, 1, 0];
      for (i = 0; i < 8; i++) {
        var reach = i >= 2 && i <= 5;
        fr.push({
          dx: dx[i], bob: i === 2 || i === 3 ? -1 : 0, hy: i <= 1 ? 1 : 0, ey: i <= 1 ? 1 : i >= 3 && i <= 4 ? -1 : 0, tw: i <= 1 ? -1 : 1,
          aR: reach ? [3, -2] : [0, 0], aL: reach ? [1, 0] : [0, 0], fL: i === 3 ? 1 : 0,
          eyes: i === 4 ? 'squeeze' : 'open', mouth: i >= 3 && i <= 5 ? 'grin' : 'smile'
        });
      }
    } else if (name === 'hit') {
      // 6 frames: white flash, knocked back to the left, wobble, settle.
      var hx = [0, -2, -3, -2, -1, 0];
      for (i = 0; i < 6; i++) {
        fr.push({ dx: hx[i], hy: i >= 1 && i <= 3 ? 1 : 0, ey: i >= 1 && i <= 3 ? 1 : 0, flash: i <= 1, aL: [0, -1], aR: [0, -1], eyes: i <= 3 ? 'squeeze' : 'open', mouth: 'open', sweat: i >= 1 && i <= 3 });
      }
    } else if (name === 'faint') {
      // 8 frames: wobble with dizzy eyes, then topple onto its side. Hold the last frame.
      for (i = 0; i < 8; i++) {
        fr.push({ dx: [0, 1, -1, 1, 0, 0, 0, 0][i], hy: i >= 2 ? 1 : 0, ey: i >= 2 ? 1 : 0, eyes: i < 2 ? 'squeeze' : 'x', mouth: 'flat', lie: i >= 5, bob: i === 4 ? 1 : 0 });
      }
    }
    return fr;
  }

  var api = { drawPet: drawPet, makeAnim: makeAnim, ROSTER: ROSTER, SIZE: SIZE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PulsePet = api;
})(this);
