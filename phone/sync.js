/*
 * Reading a workout from the watch's QR code. The format is written by watch/src/common/rules.js
 * (encodeWorkout); keep the two in step. A cross-test in watch/test checks they agree.
 *   PP1.<id>.<start ms b36>.<seconds b36>.<avg hr b36>.<energy x1000 b36>.<kind 0|1|2>.<best>.<check>
 * best: the workout's best 10 minutes of effort, 2 characters a minute (effort x100, two B64 digits).
 * The code may also arrive as a link ending in #w=<code> or ?w=<code>.
 * The check only catches misreads and casual edits: anyone can read the format. Real anti-cheat needs a server.
 * UMD: Node (module.exports) and the browser (window.PulseSync).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PulseSync = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var PREFIX = 'PP1';
  var WINDOW_MIN = 10;
  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  var MAX_ENERGY_PER_MIN = 3; // zone 4-5 on the watch

  function checkOf(body) {
    var h = 0x811c9dc5, s = 'pulsepal|' + body;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = (h + (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) >>> 0;
    }
    return h.toString(36);
  }

  // Pull the code out of whatever the scanner returned (plain code or a link).
  function extract(text) {
    text = String(text || '').trim();
    var m = /[#?&]w=([^&#\s]+)/.exec(text);
    if (m) { try { text = decodeURIComponent(m[1]); } catch (e) { text = m[1]; } }
    return text;
  }

  function looksLikeCode(text) { return extract(text).indexOf(PREFIX + '.') === 0; }

  function num36(s) { return /^[0-9a-z]{1,11}$/.test(s) ? parseInt(s, 36) : NaN; }

  // Returns { ok: true, workout } or { ok: false, reason: 'format' | 'version' | 'check' | 'values' }.
  // workout: { id, at, kind, min, hr, e, effortByMin, demo } ready for Game.addWorkout.
  function decode(text) {
    var code = extract(text);
    var parts = code.split('.');
    if (parts[0] !== PREFIX) return { ok: false, reason: /^PP\d+$/.test(parts[0]) ? 'version' : 'format' };
    if (parts.length !== 9) return { ok: false, reason: 'format' };
    var check = parts.pop();
    if (checkOf(parts.join('.')) !== check) return { ok: false, reason: 'check' };
    var id = parts[1], at = num36(parts[2]), sec = num36(parts[3]), hr = num36(parts[4]), e1000 = num36(parts[5]);
    // kind: 0 a workout, 1 a demo, 2 or more a workout that opened the watch's daily capsule, drawn
    // from capsule pool (kind - 1), so the phone adds the pet that watch showed (gacha.js CAPSULE_POOLS).
    var kind = /^[0-9]$/.test(parts[6]) ? +parts[6] : -1, demo = kind === 1, capsule = kind >= 2, best = parts[7];
    if (!/^[0-9a-z]{1,24}$/i.test(id) || kind < 0) return { ok: false, reason: 'format' };
    if (![at, sec, hr, e1000].every(isFinite) || best.length % 2 || best.length > WINDOW_MIN * 2) return { ok: false, reason: 'format' };
    var effort = [];
    for (var i = 0; i < best.length; i += 2) {
      var hi = B64.indexOf(best.charAt(i)), lo = B64.indexOf(best.charAt(i + 1)), v = hi * 64 + lo;
      if (hi < 0 || lo < 0 || v > 500) return { ok: false, reason: 'format' };
      effort.push(v / 100);
    }
    var minutes = sec / 60, energy = e1000 / 1000;
    // Numbers the watch could never produce: more energy than 3 a minute, effort for minutes that didn't happen.
    if (sec > 24 * 3600 || hr > 250 || energy > Math.ceil(minutes) * MAX_ENERGY_PER_MIN + 0.5 ||
        effort.length > Math.ceil(minutes) + 1) return { ok: false, reason: 'values' };
    return {
      ok: true,
      workout: {
        id: 'q' + id, at: at, kind: 'Workout', min: Math.round(minutes), sec: sec, hr: hr,
        energy: demo ? 0 : energy, effortByMin: effort, demo: demo, capsule: capsule, capsulePool: capsule ? kind - 1 : 0
      }
    };
  }

  return { PREFIX: PREFIX, WINDOW_MIN: WINDOW_MIN, checkOf: checkOf, extract: extract, looksLikeCode: looksLikeCode, decode: decode };
});
