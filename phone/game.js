/*
 * PulsePal phone game: the save data and every action a player can take.
 * Each action checks its cost, applies the cost and the reward together, and returns what happened,
 * so the screens only animate a result that is already decided (and saved by the caller).
 *
 * Works in Node (module.exports) and the browser (window.PulseGame).
 * Needs pet.js (ROSTER), gacha.js, battle.js and leaders.js loaded first in the browser.
 */
(function (root) {
  'use strict';

  var node = typeof module !== 'undefined' && module.exports;
  var Pet = node ? require('./pet.js') : root.PulsePet;
  var Gacha = node ? require('./gacha.js') : root.PulseGacha;
  var Battle = node ? require('./battle.js') : root.PulseBattle;
  var Leaders = node ? require('./leaders.js') : root.PulseLeaders;
  var ROSTER = Pet.ROSTER;

  var VERSION = 2;
  var STATS = ['sta', 'pow', 'spd'];
  var FEED_MAX = 20;

  function look(id) { return ROSTER.filter(function (p) { return p.id === id; })[0] || null; }
  function int(v, lo, hi, dflt) {
    v = Math.floor(Number(v));
    if (!isFinite(v)) return dflt;
    return Math.min(hi, Math.max(lo, v));
  }

  function newSave() {
    return {
      v: VERSION,
      energy: 240,      // starter energy: enough for a first summon
      carry: 0,         // energy below 1 from watch workouts, kept until it adds up to a whole point
      partner: 'mochi',
      owned: { mochi: { sta: 9, pow: 7, spd: 8, rank: 1 } },
      feed: [],
      gacha: { pity: 0, shards: 0, pulls: 0, history: [] },
      battle: { cleared: 0, wins: 0, losses: 0 },
      leaders: { wins: 0, losses: 0 },
      areas: {},        // areas you lead: areaId -> { at, score, effortByMin, from }
      challenge: null,  // an open leader challenge waiting for your next workout
      daily: { day: '', done: 0, streak: 0, last: '' }, // daily training
      seen: []          // ids of synced workouts, so a retried sync never pays twice
    };
  }

  // Repair anything a stale or hand-edited save could hold, so the screens never meet a bad shape.
  function sanitize(raw) {
    var s = newSave();
    if (!raw || typeof raw !== 'object') return s;
    s.energy = int(raw.energy, 0, 1e7, s.energy);
    s.carry = typeof raw.carry === 'number' && raw.carry >= 0 && raw.carry < 1 ? raw.carry : 0;
    if (raw.owned && typeof raw.owned === 'object') {
      var owned = {};
      Object.keys(raw.owned).forEach(function (id) {
        var o = raw.owned[id];
        if (!Object.prototype.hasOwnProperty.call(raw.owned, id) || !look(id) || !o || typeof o !== 'object') return;
        var b = Gacha.baseStats(id);
        owned[id] = {
          sta: int(o.sta, 1, 999, b.sta), pow: int(o.pow, 1, 999, b.pow), spd: int(o.spd, 1, 999, b.spd),
          rank: int(o.rank, 1, Gacha.MAX_RANK, 1)
        };
      });
      if (Object.keys(owned).length) s.owned = owned;
    }
    var hasOwn = Object.prototype.hasOwnProperty;
    s.partner = typeof raw.partner === 'string' && hasOwn.call(s.owned, raw.partner) ? raw.partner : Object.keys(s.owned)[0];
    if (Array.isArray(raw.feed)) {
      s.feed = raw.feed.filter(function (w) { return w && typeof w === 'object'; }).slice(0, FEED_MAX).map(function (w) {
        var f = { t: String(w.t || ''), kind: String(w.kind || 'Workout'), min: int(w.min, 0, 1440, 0), hr: int(w.hr, 0, 250, 0), e: int(w.e, 0, 1e5, 0) };
        if (w.at) f.at = int(w.at, 0, 9e15, 0);
        if (w.demo) f.demo = true;
        if (w.leader) f.leader = true;
        return f;
      });
    }
    var g = raw.gacha || {};
    s.gacha = {
      pity: int(g.pity, 0, Gacha.PITY, 0), shards: int(g.shards, 0, 1e7, 0), pulls: int(g.pulls, 0, 1e7, 0),
      history: Array.isArray(g.history) ? g.history.filter(function (h) { return h && typeof h.id === 'string' && look(h.id); }).slice(0, 30)
        .map(function (h) { return { id: h.id, rarity: look(h.id).rarity, isNew: h.isNew === true }; }) : []
    };
    var bt = raw.battle || {};
    s.battle = { cleared: int(bt.cleared, 0, Battle.BOTS.length, 0), wins: int(bt.wins, 0, 1e7, 0), losses: int(bt.losses, 0, 1e7, 0) };
    var ld = raw.leaders || {};
    s.leaders = { wins: int(ld.wins, 0, 1e7, 0), losses: int(ld.losses, 0, 1e7, 0) };
    if (raw.areas && typeof raw.areas === 'object') {
      Object.keys(raw.areas).slice(0, 500).forEach(function (id) {
        var a = raw.areas[id];
        if (AREA_ID.test(id) && a && typeof a === 'object') s.areas[id] = cleanRecord(a);
      });
    }
    var c = raw.challenge;
    var since = c && int(c.since, 0, 9e15, -1);
    if (c && typeof c === 'object' && typeof c.id === 'string' && AREA_ID.test(c.id) && typeof c.pet === 'string' && look(c.pet) &&
        since > 0 && since <= Date.now() + 60000) {
      s.challenge = {
        id: c.id, name: typeof c.name === 'string' ? c.name.slice(0, 40) : 'Leader', pet: c.pet, tier: int(c.tier, 1, 5, 1),
        reward: int(c.reward, 0, 1000, 0), since: since, record: cleanRecord(c.record && typeof c.record === 'object' ? c.record : {})
      };
    }
    if (Array.isArray(raw.seen)) s.seen = raw.seen.filter(function (x) { return typeof x === 'string'; }).slice(0, SEEN_MAX);
    var d = raw.daily || {};
    s.daily = { day: typeof d.day === 'string' ? d.day : '', done: int(d.done, 0, 1e6, 0), streak: int(d.streak, 0, 1e6, 0), last: typeof d.last === 'string' ? d.last : '' };
    return s;
  }

  var AREA_ID = /^L-?\d+_-?\d+$/;
  function cleanEffort(arr) {
    return (Array.isArray(arr) ? arr : []).slice(0, 240).map(function (x) {
      x = Number(x); return isFinite(x) && x > 0 ? Math.min(5, Math.round(x * 100) / 100) : 0;
    });
  }
  function cleanRecord(r) {
    var mins = cleanEffort(r.effortByMin);
    return { at: int(r.at, 0, 9e15, 0), effortByMin: mins, score: Leaders.bestWindow(mins).score, from: typeof r.from === 'string' ? r.from.slice(0, 40) : '' };
  }

  function level(st) { return Math.floor((st.sta + st.pow + st.spd) / 4); }
  function trainCost(v) { return 10 + v * 2; }

  // ---- training -----------------------------------------------------------------------------
  // Daily training: the first DAILY_BONUS drills each day give +2 instead of +1, and training on
  // consecutive days builds a streak.
  var DAILY_BONUS = 3;
  // Day keys are local 'Y-M-D'; dayNum makes them comparable. Moving the clock back never resets the bonus.
  function dayNum(k) { var p = String(k).split('-'); return p.length === 3 ? (+p[0]) * 10000 + (+p[1]) * 100 + (+p[2]) : 0; }
  function dailyState(S, now) {
    var today = Leaders.dayKey(now ? new Date(now) : new Date());
    if (dayNum(today) > dayNum(S.daily.day)) { S.daily.day = today; S.daily.done = 0; }
    return S.daily.day;
  }
  function yesterdayOf(now) { var d = now ? new Date(now) : new Date(); d.setDate(d.getDate() - 1); return Leaders.dayKey(d); }
  function dailyLeft(S, now) { dailyState(S, now); return Math.max(0, DAILY_BONUS - S.daily.done); }

  function train(S, stat, now) {
    if (STATS.indexOf(stat) < 0) return { ok: false, reason: 'stat' };
    var pet = S.partner, st = S.owned[pet];
    var cost = trainCost(st[stat]);
    if (S.energy < cost) return { ok: false, reason: 'energy', need: cost - S.energy };
    var today = dailyState(S, now);
    var gain = S.daily.done < DAILY_BONUS ? 2 : 1;
    S.energy -= cost;
    st[stat] += gain;
    S.daily.done++;
    if (dayNum(today) > dayNum(S.daily.last)) {
      S.daily.streak = S.daily.last === yesterdayOf(now) ? S.daily.streak + 1 : 1;
      S.daily.last = today;
    }
    return { ok: true, pet: pet, stat: stat, value: st[stat], gain: gain, cost: cost, streak: S.daily.streak, bonusLeft: Math.max(0, DAILY_BONUS - S.daily.done) };
  }

  // ---- summons ------------------------------------------------------------------------------
  function summon(S, count, rng) {
    var cost = Gacha.COST[count];
    if (!cost) return { ok: false, reason: 'count' };
    if (S.energy < cost) return { ok: false, reason: 'energy', need: cost - S.energy };
    S.energy -= cost;
    return { ok: true, cost: cost, results: Gacha.summon(S, ROSTER, count, rng || Math.random) };
  }

  function shopBuy(S, id) { return Gacha.shopBuy(S, ROSTER, id); }

  function setPartner(S, id) {
    if (!S.owned[id]) return false;
    S.partner = id;
    return true;
  }

  // ---- workouts (sample data until the server sync exists) ------------------------------------
  // A workout from the watch: { at, kind, min, hr, e, effortByMin }. If a leader challenge is open and
  // this workout was done after it started, it settles the challenge too.
  var SEEN_MAX = 1000; // ~15 KB of ids: a workout can't be scanned twice for years of normal use
  var LATE_SYNC_MS = 24 * 3600000; // a workout started in time may sync up to a day later
  var FUTURE_MS = 10 * 60000; // watch and phone clocks may differ a little
  function addWorkout(S, w, now) {
    now = now || Date.now();
    var id = typeof w.id === 'string' && w.id ? w.id : '';
    var at = int(w.at, 0, 9e15, 0), demo = !!w.demo;
    if (at > now + FUTURE_MS) return { entry: null, duel: null, future: true };
    if (id && S.seen.indexOf(id) >= 0) return { entry: null, duel: null, duplicate: true };
    if (id) { S.seen.unshift(id); if (S.seen.length > SEEN_MAX) S.seen.length = SEEN_MAX; }
    // A demo workout (fake heart rate) never pays. Watch workouts carry exact energy (w.energy, e.g. 12.75):
    // whole points go to the wallet and the rest waits in S.carry, so nothing is lost or made up.
    var e;
    if (demo) e = 0;
    else if (typeof w.energy === 'number' && isFinite(w.energy) && w.energy >= 0) {
      var total = S.carry + Math.min(w.energy, 1e5);
      e = Math.floor(total + 1e-9);
      S.carry = Math.max(0, Math.round((total - e) * 1000) / 1000);
    } else e = int(w.e, 0, 1e5, 0);
    S.energy += e;
    var entry = { t: w.t || '', kind: w.kind || 'Run', min: int(w.min, 0, 1440, 0), hr: int(w.hr, 0, 250, 0), e: e, at: at || now };
    if (demo) entry.demo = true;
    S.feed.unshift(entry);
    if (S.feed.length > FEED_MAX) S.feed.length = FEED_MAX;
    var out = { entry: S.feed[0], duel: null, demo: demo };
    // It settles the challenge only if it's real, started after Challenge was tapped, before the window
    // closed, not in the future, and carries minute-by-minute effort (older workouts without it don't count).
    // A workout with no effort at all (resting heart rate) doesn't use up the challenge either.
    var c = S.challenge, mins = cleanEffort(w.effortByMin);
    var windowEnd = c ? c.since + Leaders.CHALLENGE_HOURS * 3600000 : 0;
    if (c && now > windowEnd + LATE_SYNC_MS) { S.challenge = null; c = null; }
    var effort = mins.reduce(function (a, x) { return a + x; }, 0);
    if (c && !demo && at >= c.since && at <= windowEnd && at <= now + FUTURE_MS && effort > 0) out.duel = settleChallenge(S, mins, at);
    return out;
  }

  // Effort per minute for each zone is EFFORT_PER_MIN; energy per minute matches the watch rules.
  var ENERGY_PER_MIN = [0, 0.5, 1, 2, 3, 3];
  function sampleWorkout(rng, level, now) {
    rng = rng || Math.random;
    level = level == null ? 1.5 + rng() * 2.5 : level; // average zone
    var min = 15 + Math.floor(rng() * 25), mins = [], energy = 0;
    for (var k = 0; k < min; k++) {
      var z = k < 2 ? 1 : Math.max(0, Math.min(5, level + (rng() - 0.5) * 1.6));
      mins.push(Math.round(z * 100) / 100);
      energy += ENERGY_PER_MIN[Math.round(z)];
    }
    var hr = Math.round(198 * (0.45 + level * 0.09));
    var at = now || Date.now();
    return { id: 'w' + at.toString(36) + Math.floor(rng() * 1e9).toString(36), at: at, kind: rng() < 0.7 ? 'Run' : 'Gym', min: min, hr: hr, e: Math.round(energy), effortByMin: mins };
  }

  // ---- area leaders --------------------------------------------------------------------------
  // Areas you lead replace the generated leader; your record is what others must beat.
  function areaLeader(S, L) {
    var a = S.areas[L.id];
    if (!a) return L;
    return Object.assign({}, L, { mine: true, name: 'You', pet: S.partner, record: { effortByMin: a.effortByMin, score: a.score } });
  }

  // Step 1: tap Challenge near the leader. Step 2: do a fresh workout within CHALLENGE_HOURS.
  function startChallenge(S, L, opts) {
    opts = opts || {};
    if (!L || !L.id || !AREA_ID.test(L.id)) return { ok: false, reason: 'unknown' };
    if (S.areas[L.id]) return { ok: false, reason: 'mine' };
    if (!opts.here && !Leaders.canChallenge(L)) return { ok: false, reason: 'far', distanceM: L.distanceM };
    S.challenge = {
      id: L.id, name: L.name, pet: L.pet, tier: L.tier, reward: L.reward,
      since: opts.now || Date.now(), record: cleanRecord(L.record || {})
    };
    return { ok: true, challenge: S.challenge };
  }
  // Open = you can still start the workout. After that the challenge waits LATE_SYNC_MS for a late sync.
  function challengeOpen(S, now) {
    var c = S.challenge;
    return !!c && (now || Date.now()) - c.since <= Leaders.CHALLENGE_HOURS * 3600000;
  }
  function challengeStale(S, now) {
    var c = S.challenge;
    return !!c && (now || Date.now()) - c.since > Leaders.CHALLENGE_HOURS * 3600000 + LATE_SYNC_MS;
  }
  function cancelChallenge(S) { S.challenge = null; }

  function settleChallenge(S, myEffort, at) {
    var c = S.challenge;
    var d = Leaders.duel(myEffort, c.record.effortByMin);
    var reward = 0;
    if (d.won) {
      S.leaders.wins++;
      reward = c.reward;
      S.energy += reward;
      S.areas[c.id] = { at: at, effortByMin: myEffort.slice(0, 240), score: d.mine.score, from: c.name };
    } else S.leaders.losses++;
    S.challenge = null;
    return { won: d.won, mine: d.mine, theirs: d.theirs, events: d.events, reward: reward, leader: c };
  }

  // ---- bot battles ------------------------------------------------------------------------------
  function fighterSpec(id, stats) { var p = look(id); return { name: p ? p.name : id, pet: id, stats: stats }; }
  function botSpec(i) { var b = Battle.BOTS[i]; return fighterSpec(b.pet, b.stats); }
  function botUnlocked(S, i) { return i >= 0 && i < Battle.BOTS.length && i <= S.battle.cleared; }

  // Semi-auto: startBotFight gives a live battle (battle.js) that the screen steps through, with the
  // player firing the skill; finishBotFight records the result. Leaving mid-fight counts as a loss.
  function startBotFight(S, i, seed) {
    if (!botUnlocked(S, i)) return { ok: false, reason: 'locked' };
    var me = fighterSpec(S.partner, S.owned[S.partner]);
    var battle = Battle.createBattle(me, botSpec(i), seed == null ? Date.now() : seed, { manual: true });
    return { ok: true, battle: battle, me: me, bot: botSpec(i) };
  }
  function finishBotFight(S, i, won) {
    if (!botUnlocked(S, i)) return { ok: false, reason: 'locked' };
    var firstWin = !!won && i === S.battle.cleared, reward = 0;
    if (won) S.battle.wins++; else S.battle.losses++;
    if (firstWin) {
      S.battle.cleared = i + 1;
      reward = Battle.FIRST_WIN_ENERGY[i] || 0;
      S.energy += reward;
    }
    return { ok: true, won: !!won, firstWin: firstWin, reward: reward };
  }
  // A whole fight with the skill fired automatically (used by tests and quick results).
  function fightBot(S, i, seed) {
    var st = startBotFight(S, i, seed);
    if (!st.ok) return st;
    var events = Battle.runToEnd(st.battle);
    var res = finishBotFight(S, i, st.battle.winner === 0);
    return Object.assign(res, { me: st.me, bot: st.bot, events: events });
  }

  function winChance(S, i, n) {
    return Battle.winChance(fighterSpec(S.partner, S.owned[S.partner]), botSpec(i), n || 200);
  }

  var api = {
    VERSION: VERSION, STATS: STATS, ROSTER: ROSTER,
    DAILY_BONUS: DAILY_BONUS,
    look: look, newSave: newSave, sanitize: sanitize, level: level, trainCost: trainCost,
    train: train, dailyLeft: dailyLeft, summon: summon, shopBuy: shopBuy, setPartner: setPartner,
    addWorkout: addWorkout, sampleWorkout: sampleWorkout,
    botSpec: botSpec, botUnlocked: botUnlocked, startBotFight: startBotFight, finishBotFight: finishBotFight,
    fightBot: fightBot, winChance: winChance,
    areaLeader: areaLeader, startChallenge: startChallenge, challengeOpen: challengeOpen, challengeStale: challengeStale, cancelChallenge: cancelChallenge
  };
  if (node) module.exports = api;
  else root.PulseGame = api;
})(this);
