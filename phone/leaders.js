/*
 * FitMon area leaders. In Singapore every MRT/LRT station is an area (the station nearest you is the
 * area you are in). Elsewhere the world is cut into a grid of areas about 1 km wide. An area's leader is
 * a player who defends it with one uploaded workout. To take the area you challenge them on the spot,
 * then do a fresh workout: if your best 10 minutes of effort beat theirs, you become the leader and
 * your workout is the record the next challenger must beat.
 *
 * Stars (tier 1-5): how strong the leader is. Higher tiers hold a harder record and pay more energy.
 * Interchange stations are a tier higher for every extra line.
 *
 * Until the server exists, each area's first leader is generated from the area's own seed, so everyone
 * sees the same leaders in the same places.
 *
 *   leadersNear(lat, lng)             -> leaders in the 5x5 areas around you, nearest first, each with distanceM
 *   distanceM(lat1, lng1, lat2, lng2) -> metres between two points
 *   canChallenge(leader)              -> true when the leader is within RANGE_M
 *   bestWindow(effortByMin)           -> { score, start, mins } for the best WINDOW_MIN minutes
 *   duel(myEffort, theirEffort)       -> { won, mine, theirs, events } played out as a pet battle
 *
 * Works in Node (module.exports) and the browser (window.PulseLeaders).
 */
(function (root) {
  'use strict';

  var CELL = 0.01;   // degrees, ~1.1 km north-south
  var RADIUS = 2;    // cells around yours to look in
  var RANGE_M = 250; // how close you must be to challenge (stations are big, so a little generous)
  var NEAR_STATIONS = 10; // stations listed around you
  // Singapore, roughly: inside this box the areas are MRT/LRT stations.
  var SG = { s: 1.15, n: 1.48, w: 103.59, e: 104.1 };
  var STATIONS = root && root.PulseStations ? root.PulseStations : (typeof require === 'function' ? require('./stations.js') : []);
  var SPAWN = 0.6;   // share of cells that hold a leader
  var WINDOW_MIN = 10;               // leader fights compare the best 10 minutes of effort
  var EFFORT_PER_MIN = [0, 1, 2, 3, 4, 5]; // per heart-rate zone; same as watch/src/common/rules.js
  var CHALLENGE_HOURS = 3;           // the workout must be done within this long after tapping Challenge

  // Tiers: higher tiers are rarer and hold harder records (best-10-minute effort) and pay more.
  // 10 minutes all in zone 3 scores 30; all in zone 2 scores 20.
  var TIERS = [
    { tier: 1, weight: 40, total: 22, score: 14, reward: 25 },
    { tier: 2, weight: 30, total: 30, score: 19, reward: 35 },
    { tier: 3, weight: 18, total: 38, score: 24, reward: 50 },
    { tier: 4, weight: 9, total: 46, score: 30, reward: 70 },
    { tier: 5, weight: 3, total: 56, score: 36, reward: 100 }
  ];
  // Which pets leaders use, the stat shape each species leans towards (sta, pow, spd),
  // and the lowest tier that may use it (rarer pets only lead the stronger areas).
  var PETS = [
    { pet: 'kuma', w: 3, shape: [1.3, 1, 0.7], minTier: 1 }, { pet: 'kumo', w: 3, shape: [0.8, 0.9, 1.3], minTier: 1 },
    { pet: 'mochi', w: 3, shape: [1, 1, 1], minTier: 1 }, { pet: 'kitsu', w: 2, shape: [0.9, 1.3, 0.8], minTier: 2 },
    { pet: 'pistachio', w: 2, shape: [1.2, 0.9, 0.9], minTier: 2 }, { pet: 'luna', w: 1, shape: [1, 1, 1], minTier: 4 }
  ];
  var FIRST = ['Aki', 'Bea', 'Cai', 'Dev', 'Elo', 'Fen', 'Gia', 'Hal', 'Ivo', 'Jin', 'Kai', 'Lux', 'Mei', 'Nao', 'Oto', 'Pia', 'Quin', 'Rio', 'Suri', 'Tae', 'Uma', 'Vik', 'Wren', 'Yuki', 'Zed'];
  var TITLES = ['Park Ruler', 'Street Sprinter', 'Block Captain', 'Trail Boss', 'Corner Champ', 'Plaza Keeper', 'Riverside Ace', 'Hill Master'];
  var LINES = [
    { intro: 'This is my turf. Show me your training!', win: 'Come back stronger. I’ll be right here.', lose: 'You earned this spot today. Well run!' },
    { intro: 'You actually came all the way here? Respect.', win: 'Good legs, but not enough. Train and return!', lose: 'Wow. The area cheers for you today!' },
    { intro: 'Every runner around here knows my name.', win: 'Not today. Keep moving and come again.', lose: 'Okay, okay. You are the real deal.' },
    { intro: 'I ran here at sunrise. Did you?', win: 'Early laps win races. Set an alarm!', lose: 'Fine, the morning is yours too now.' },
    { intro: 'Coach mode on. Show me your best ten!', win: 'Good form. Now add two hard minutes.', lose: 'That is how you pace it. Proud of you!' },
    { intro: 'Shh, my pet is napping. Quick duel?', win: 'Yawn. Still mine. Come back rested!', lose: 'Wide awake now. Well raced!' },
    { intro: 'My heart beats for this hill. Yours?', win: 'The hill keeps its crown today.', lose: 'The hill bows to you. Take good care of it.' },
    { intro: 'Beat my record and lunch is on me.', win: 'More training, then we eat. Deal?', lose: 'You won. I owe you noodles!' },
    { intro: 'Um, hi. I train here every day…', win: 'Oh! I won? Thanks for the race!', lose: 'You were amazing. The spot is yours.' },
    { intro: 'Stage lights! Crowd! Our grand duel!', win: 'And the curtain falls on my victory!', lose: 'A new star rises. Take a bow!' }
  ];

  // Small seeded random number generator per cell.
  function rng(seed) {
    var s = seed | 0;
    return function () {
      s = (s + 0x6d2b79f5) | 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // Mix the cell coordinates well (murmur3 finaliser), so neighbouring cells get unrelated leaders.
  function cellSeed(cx, cy) {
    var h = (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663) ^ 0x5bd1e995) | 0;
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    return h | 0;
  }
  function pickWeighted(r, list, key) {
    var total = 0, i;
    for (i = 0; i < list.length; i++) total += list[i][key];
    var x = r() * total;
    for (i = 0; i < list.length; i++) { x -= list[i][key]; if (x < 0) return list[i]; }
    return list[list.length - 1];
  }

  function leaderInCell(cx, cy) {
    var r = rng(cellSeed(cx, cy));
    if (r() >= SPAWN) return null;
    var L = makeLeader(r, 0);
    L.id = 'L' + cx + '_' + cy;
    L.lat = (cy + 0.15 + 0.7 * r()) * CELL;
    L.lng = (cx + 0.15 + 0.7 * r()) * CELL;
    return L;
  }
  // A string's seed (FNV-1a), so a station's leader stays the same for everyone.
  function textSeed(s) {
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h | 0;
  }
  // Station row -> its leader. Id S_<first code>, e.g. S_CC24; the leader stands at the station.
  function leaderAtStation(row) {
    var codes = row[0].split('/');
    var r = rng(textSeed('mrt:' + codes[0]));
    var L = makeLeader(r, codes.length - 1);
    L.id = 'S_' + codes[0];
    L.lat = row[3]; L.lng = row[4];
    L.station = row[1]; L.codes = codes;
    L.title = row[1] + ' · ' + codes.join(' ');
    return L;
  }
  function inSingapore(lat, lng) { return lat >= SG.s && lat <= SG.n && lng >= SG.w && lng <= SG.e && STATIONS.length > 0; }
  // The station area you are in: the nearest station (null outside Singapore).
  function areaAt(lat, lng) {
    if (!inSingapore(lat, lng)) return null;
    var best = null, bd = Infinity;
    STATIONS.forEach(function (row) { var d = distanceM(lat, lng, row[3], row[4]); if (d < bd) { bd = d; best = row; } });
    return best ? { id: 'S_' + best[0].split('/')[0], name: best[1], codes: best[0].split('/'), distanceM: Math.round(bd) } : null;
  }
  // boost: extra tiers (an interchange's extra lines), capped at the top tier.
  function makeLeader(r, boost) {
    var t0 = pickWeighted(r, TIERS, 'weight'), t = TIERS[Math.min(TIERS.length - 1, t0.tier - 1 + (boost || 0))];
    var p = pickWeighted(r, PETS.filter(function (x) { return x.minTier <= t.tier; }), 'w');
    var sum = p.shape[0] + p.shape[1] + p.shape[2];
    var stats = {
      sta: Math.max(1, Math.round(t.total * p.shape[0] / sum)),
      pow: Math.max(1, Math.round(t.total * p.shape[1] / sum)),
      spd: Math.max(1, Math.round(t.total * p.shape[2] / sum))
    };
    var line = LINES[Math.floor(r() * LINES.length)];
    // Their defending workout: a warm-up, then minutes around the tier's level, then a cool-down.
    var level = t.score / WINDOW_MIN, mins = [], n = 16 + Math.floor(r() * 14), k;
    for (k = 0; k < n; k++) {
      var e = k < 3 ? 1 + r() : k >= n - 2 ? 1 + r() : level + (r() - 0.5) * 1.4;
      mins.push(Math.round(Math.max(0, Math.min(5, e)) * 100) / 100);
    }
    return {
      id: '',
      record: { effortByMin: mins, score: bestWindow(mins).score, min: n },
      lat: 0, lng: 0,
      name: FIRST[Math.floor(r() * FIRST.length)],
      title: TITLES[Math.floor(r() * TITLES.length)],
      tier: t.tier, reward: t.reward, pet: p.pet, stats: stats,
      intro: line.intro, win: line.win, lose: line.lose
    };
  }

  function distanceM(lat1, lng1, lat2, lng2) {
    var R = 6371000, toRad = Math.PI / 180;
    var dLat = (lat2 - lat1) * toRad, dLng = (lng2 - lng1) * toRad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  function leadersNear(lat, lng) {
    if (inSingapore(lat, lng)) {
      return STATIONS.map(function (row) { return { row: row, d: distanceM(lat, lng, row[3], row[4]) }; })
        .sort(function (a, b) { return a.d - b.d; }).slice(0, NEAR_STATIONS)
        .map(function (x) { var L = leaderAtStation(x.row); L.distanceM = Math.round(x.d); return L; });
    }
    var cx = Math.floor(lng / CELL), cy = Math.floor(lat / CELL), out = [];
    for (var dy = -RADIUS; dy <= RADIUS; dy++) {
      for (var dx = -RADIUS; dx <= RADIUS; dx++) {
        var L = leaderInCell(cx + dx, cy + dy);
        if (L) { L.distanceM = Math.round(distanceM(lat, lng, L.lat, L.lng)); out.push(L); }
      }
    }
    return out.sort(function (a, b) { return a.distanceM - b.distanceM; });
  }

  function canChallenge(L) { return !!L && L.distanceM <= RANGE_M; }

  // ---- comparing workouts ----------------------------------------------------------------------
  // Effort is kept to the hundredth (that's what the watch's QR code carries), and the score is summed
  // in whole hundredths, so 30.04 beats 30.00 and the comparison never rounds a win into a loss.
  function bestWindow(effortByMin) {
    var c = Array.isArray(effortByMin) ? effortByMin.map(function (x) { x = Number(x); return isFinite(x) && x > 0 ? Math.round(Math.min(5, x) * 100) : 0; }) : [];
    while (c.length < WINDOW_MIN) c.push(0);
    var best = -1, start = 0, sum = 0, i;
    for (i = 0; i < c.length; i++) {
      sum += c[i];
      if (i >= WINDOW_MIN) sum -= c[i - WINDOW_MIN];
      if (i >= WINDOW_MIN - 1 && sum > best) { best = sum; start = i - WINDOW_MIN + 1; }
    }
    return { score: best / 100, start: start, mins: c.slice(start, start + WINDOW_MIN).map(function (x) { return x / 100; }) };
  }

  /*
   * Plays two best-10-minute windows out as a pet battle: one round per minute, the challenger (side 0)
   * hits first with that minute's effort, then the leader (side 1). Both start at 100 HP and damage is
   * scaled so the higher total lands the final blow on the last round. A tie stays with the leader.
   * Events use the same shape as battle.js events, plus `minute`.
   */
  function duel(myEffort, theirEffort) {
    var a = bestWindow(myEffort), b = bestWindow(theirEffort);
    var won = a.score > b.score;
    var top = Math.max(a.score, b.score, 0.1);
    // In a tie the challenger's damage is scaled down a little so the leader wins the last exchange.
    var scale = [100 / (won || a.score < b.score ? top : top * 1.02), 100 / top];
    var hp = [100, 100], cum = [0, 0], dealt = [0, 0], events = [], over = false;
    for (var i = 0; i < WINDOW_MIN && !over; i++) {
      for (var side = 0; side < 2 && !over; side++) {
        var w = side === 0 ? a : b, t = 1 - side;
        cum[side] += w.mins[i];
        var winSide = won ? 0 : 1;
        // Only the winner can reach 100; the loser's damage stops at 99 so the replay matches the result.
        var total = Math.min(side === winSide ? 100 : 99, Math.round(cum[side] * scale[side]));
        var dmg = total - dealt[side];
        dealt[side] = total;
        hp[t] = Math.max(0, 100 - total);
        over = hp[t] <= 0;
        events.push({
          actor: side, target: t, kind: 'attack', skill: '', skillId: '', minute: i + 1, effort: w.mins[i],
          hits: [{ dodged: dmg <= 0, crit: w.mins[i] >= 4, dmg: dmg }], dmg: dmg, dodged: dmg <= 0, crit: w.mins[i] >= 4,
          heal: [0, 0], passive: null, hp: [hp[0], hp[1]], meter: [0, 0],
          over: over || (i === WINDOW_MIN - 1 && side === 1), winner: -1, timeout: false
        });
      }
    }
    var last = events[events.length - 1];
    if (!over) { // no knockout by the last round: the winner's final blow finishes it
      var fin = events.filter(function (e) { return e.actor === (won ? 0 : 1); }).pop();
      events = events.slice(0, events.indexOf(fin) + 1);
      fin.dmg += fin.hp[fin.target]; fin.hits[0].dmg = fin.dmg; fin.hits[0].dodged = fin.dodged = false;
      fin.hp[fin.target] = 0;
      last = fin;
    }
    last.over = true;
    events.forEach(function (e) { if (e.over) e.winner = won ? 0 : 1; });
    return { won: won, mine: a, theirs: b, events: events };
  }

  // Day key in local time, so a leader's daily reward resets at midnight.
  function dayKey(d) { d = d || new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }

  var api = {
    CELL: CELL, RANGE_M: RANGE_M, TIERS: TIERS, WINDOW_MIN: WINDOW_MIN, EFFORT_PER_MIN: EFFORT_PER_MIN, CHALLENGE_HOURS: CHALLENGE_HOURS,
    leadersNear: leadersNear, leaderInCell: leaderInCell, leaderAtStation: leaderAtStation, areaAt: areaAt, inSingapore: inSingapore,
    STATIONS: STATIONS, distanceM: distanceM, canChallenge: canChallenge, dayKey: dayKey,
    bestWindow: bestWindow, duel: duel,
    LINES: LINES, TITLES: TITLES // display text, swapped in place by the phone's translations
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PulseLeaders = api;
})(this);
