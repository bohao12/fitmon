/*
 * FitMon phone game: the save data and every action a player can take.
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
  var STAT_MAX = 999;  // the save format's limit; training and rank-ups stop here
  var AREAS_MAX = 5000;

  // Rewards for exercising (iteration 1d). A workout counts for these when it's real (not a demo)
  // and at least BONUS_MIN minutes long.
  var BONUS_MIN = 10;
  var BONUS_EFFORT = 10;  // ... with at least this much effort in its best 10 minutes (10 minutes of warm-up),
                          // so time on the clock without a heart rate earns nothing
  var FIRST_WORKOUT_TICKETS = 1; // your first real workout: a free summon
  var DAILY_WORKOUT_BONUS = 10;  // the first real workout each day: extra energy
  var WEEK_GOAL_DAYS = 3;        // workout days in a week (Monday to Sunday) ...
  var WEEK_GOAL_TICKETS = 1;     // ... earn a free summon
  var PB_BONUS = 10;             // beating your own best 10 minutes
  var BONUS_LATE_MS = 2 * 864e5; // daily and weekly rewards: the workout must be synced within 2 days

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
      seen: [],         // { id, at } of synced workouts, newest first, so a retried sync never pays twice
      seenFloor: 0,     // workouts that started at or before this were forgotten from `seen`: they can't pay again
      seenOld: [],      // ids saved before 1d had no start time, so they are kept for good instead
      tz: null,         // minutes east of UTC fixed at the first reward, so reward days never move with the phone's time zone
      tickets: 0,       // free summons
      bonus: { first: false, days: [], weeks: [], caps: [] }, // days that got the daily workout bonus, weeks whose goal paid
      best: { score: 0, at: 0 } // your best 10 minutes of effort so far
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
          sta: int(o.sta, 1, STAT_MAX, b.sta), pow: int(o.pow, 1, STAT_MAX, b.pow), spd: int(o.spd, 1, STAT_MAX, b.spd),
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
        if (w.sample) f.sample = true;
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
    s.battle = { cleared: int(bt.cleared, 0, Battle.BOTS.length, 0), wins: int(bt.wins, 0, 1e7, 0), losses: int(bt.losses, 0, 1e7, 0), active: null };
    if (bt.active && typeof bt.active === 'object') s.battle.active = { bot: int(bt.active.bot, 0, Battle.BOTS.length - 1, 0), at: int(bt.active.at, 0, 9e15, 0), id: int(bt.active.id, 0, 9e18, 0) };
    var ld = raw.leaders || {};
    s.leaders = { wins: int(ld.wins, 0, 1e7, 0), losses: int(ld.losses, 0, 1e7, 0) };
    if (raw.areas && typeof raw.areas === 'object') {
      Object.keys(raw.areas).slice(0, AREAS_MAX).forEach(function (id) {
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
      placeOf(c, s.challenge);
      posOf(c, s.challenge);
      if (c.practice === true) s.challenge.practice = true;
    }
    // Older saves kept plain id strings with no start time: those move to seenOld and stay for good.
    if (Array.isArray(raw.seenOld)) s.seenOld = raw.seenOld.filter(function (x) { return typeof x === 'string'; }).slice(0, SEEN_MAX);
    if (Array.isArray(raw.seen)) raw.seen.slice(0, SEEN_MAX).forEach(function (x) {
      if (typeof x === 'string') { if (s.seenOld.indexOf(x) < 0) s.seenOld.push(x); }
      else if (x && typeof x === 'object' && typeof x.id === 'string') s.seen.push({ id: x.id, at: int(x.at, 0, 9e15, 0) });
    });
    s.seen.sort(function (x, y) { return y.at - x.at; }); // newest start first, so the oldest is forgotten first
    s.seenFloor = int(raw.seenFloor, 0, 9e15, 0);
    s.tz = raw.tz == null ? null : int(raw.tz, -900, 900, null);
    s.tickets = int(raw.tickets, 0, 1e4, 0);
    var bn = raw.bonus || {};
    var keys = function (a, n) { return Array.isArray(a) ? a.filter(function (x) { return typeof x === 'string'; }).slice(0, n) : []; };
    s.bonus = { first: bn.first === true, days: keys(bn.days, 21), weeks: keys(bn.weeks, 8), caps: keys(bn.caps, 21) };
    var be = raw.best || {};
    s.best = { score: typeof be.score === 'number' && be.score >= 0 && be.score <= 50 ? be.score : 0, at: int(be.at, 0, 9e15, 0) };
    var d = raw.daily || {};
    s.daily = { day: typeof d.day === 'string' ? d.day : '', done: int(d.done, 0, 1e6, 0), streak: int(d.streak, 0, 1e6, 0), last: typeof d.last === 'string' ? d.last : '' };
    return s;
  }

  // Area ids: grid areas (L<x>_<y>), station areas (S_<first line code>, e.g. S_CC24, or S_<OSM id>,
  // e.g. S_n468916502), regions (R_<city>_<C|N|E|S|W>, e.g. R_SG_E) and countries (C_<code>, e.g. C_SG).
  var REGION_ID = /^R_[A-Z]{2,3}_[CNESW]$/, COUNTRY_ID = /^C_[A-Z]{2}$/;
  var AREA_ID = /^(L-?\d+_-?\d+|S_(?:[A-Z]{2,3}\d{1,3}[A-Z]?|[nwr]\d{1,12})|R_[A-Z]{2,3}_[CNESW]|C_[A-Z]{2})$/;
  // Which region and country an area or challenge belongs to (kept only when well formed).
  function placeOf(src, out) {
    if (src && REGION_ID.test(src.region)) out.region = src.region;
    if (src && COUNTRY_ID.test(src.country)) out.country = src.country;
    return out;
  }
  // Where an area is and what it's called, for the online server (OSM stations are only known by position).
  function posOf(src, out) {
    if (src && Number.isFinite(src.lat) && Number.isFinite(src.lng) && Math.abs(src.lat) <= 90 && Math.abs(src.lng) <= 180) { out.lat = src.lat; out.lng = src.lng; }
    if (src && typeof src.title === 'string') out.title = src.title.replace(/[<>&"'`]/g, '').slice(0, 48);
    return out;
  }
  function cleanEffort(arr) {
    return (Array.isArray(arr) ? arr : []).slice(0, 240).map(function (x) {
      x = Number(x); return isFinite(x) && x > 0 ? Math.min(5, Math.round(x * 100) / 100) : 0;
    });
  }
  function cleanRecord(r) {
    var mins = cleanEffort(r.effortByMin);
    var out = placeOf(r, { at: int(r.at, 0, 9e15, 0), effortByMin: mins, score: Leaders.bestWindow(mins).score, from: typeof r.from === 'string' ? r.from.slice(0, 40) : '' });
    if (typeof r.title === 'string' && r.title) out.title = r.title.replace(/[<>&"'`]/g, '').slice(0, 48); // what you called it when you won it
    return out;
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

  // The streak to show: it's still alive if you last trained today or yesterday.
  function streakNow(S, now) {
    var today = Leaders.dayKey(now ? new Date(now) : new Date());
    return S.daily.last === today || S.daily.last === yesterdayOf(now) ? S.daily.streak : 0;
  }

  function train(S, stat, now) {
    if (STATS.indexOf(stat) < 0) return { ok: false, reason: 'stat' };
    var pet = S.partner, st = S.owned[pet];
    if (st[stat] >= STAT_MAX) return { ok: false, reason: 'max' };
    var cost = trainCost(st[stat]);
    if (S.energy < cost) return { ok: false, reason: 'energy', need: cost - S.energy };
    var today = dailyState(S, now);
    var gain = Math.min(STAT_MAX - st[stat], S.daily.done < DAILY_BONUS ? 2 : 1);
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
  // A single summon uses a free ticket first, when you have one.
  function summon(S, count, rng) {
    var cost = Gacha.COST[count];
    if (!cost) return { ok: false, reason: 'count' };
    var ticket = count === 1 && S.tickets > 0;
    if (ticket) cost = 0;
    if (S.energy < cost) return { ok: false, reason: 'energy', need: cost - S.energy };
    S.energy -= cost;
    if (ticket) S.tickets--;
    var results = Gacha.summon(S, ROSTER, count, rng || Math.random);
    capStats(S);
    return { ok: true, cost: cost, ticket: ticket, results: results };
  }

  function shopBuy(S, id) { var r = Gacha.shopBuy(S, ROSTER, id); capStats(S); return r; }
  // Rank-ups add +1 to every stat; never past what a save can hold.
  function capStats(S) {
    Object.keys(S.owned).forEach(function (id) { STATS.forEach(function (k) { if (S.owned[id][k] > STAT_MAX) S.owned[id][k] = STAT_MAX; }); });
  }

  function setPartner(S, id) {
    if (!S.owned[id]) return false;
    S.partner = id;
    return true;
  }

  // ---- workouts (sample data until the server sync exists) ------------------------------------
  // A workout from the watch: { at, kind, min, hr, e, effortByMin }. If a leader challenge is open and
  // this workout was done after it started, it settles the challenge too.
  var SEEN_MAX = 1000; // ~40 KB; older ids are forgotten but seenFloor still refuses them
  var LATE_SYNC_MS = 24 * 3600000; // a workout started in time may sync up to a day later
  var FUTURE_MS = 10 * 60000; // watch and phone clocks may differ a little
  var CLOCK_MS = 5 * 60000;   // same as server/api.mjs: a watch this far behind still settles a challenge
  function addWorkout(S, w, now) {
    now = now || Date.now();
    var id = typeof w.id === 'string' && w.id ? w.id : '';
    var at = int(w.at, 0, 9e15, 0), demo = !!w.demo;
    if (at > now + FUTURE_MS) return { entry: null, duel: null, future: true };
    if (id && (S.seen.some(function (x) { return x.id === id; }) || S.seenOld.indexOf(id) >= 0)) return { entry: null, duel: null, duplicate: true };
    // Older than every workout this phone still remembers: it may or may not have been added before, so it
    // can't be added now. This is not a confirmed duplicate, so the scanner must not say "tap Scanned".
    if (id && S.seenFloor && at <= S.seenFloor) return { entry: null, duel: null, tooOld: true };
    if (id) {
      // Kept newest start first (not scan order): a late-scanned old workout must be the first forgotten,
      // or the floor would jump past newer workouts that were never scanned.
      var k = 0;
      while (k < S.seen.length && S.seen[k].at > at) k++;
      S.seen.splice(k, 0, { id: id, at: at });
      while (S.seen.length > SEEN_MAX) S.seenFloor = Math.max(S.seenFloor, S.seen.pop().at, 1); // 1: a workout dated 0 is old too
    }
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
    if (w.sample) entry.sample = true; // from the test button, not the watch
    S.feed.unshift(entry);
    if (S.feed.length > FEED_MAX) S.feed.length = FEED_MAX;
    // Exact seconds from the watch's QR; older shapes fall back to minutes, then to the minutes of effort kept.
    var sec = typeof w.sec === 'number' && isFinite(w.sec) ? w.sec : entry.min ? entry.min * 60 : cleanEffort(w.effortByMin).length * 60;
    // A watch workout that opened the daily capsule: the pet inside comes from the watch's own id
    // (the phone's id is 'q' + the watch's id).
    var capsule = w.capsule === true && typeof w.id === 'string' ? w.id.replace(/^q/, '') : null;
    var pool = typeof w.capsulePool === 'number' ? w.capsulePool : 1; // older QR shapes only had pool 1
    var out = { entry: S.feed[0], duel: null, demo: demo, bonus: workoutBonus(S, entry, cleanEffort(w.effortByMin), sec, now, capsule, pool) };
    // It settles the challenge only if it's real, started after Challenge was tapped, before the window
    // closed, not in the future, and carries minute-by-minute effort (older workouts without it don't count).
    // Otherwise challengeWaits says why, and the challenge stays as it was.
    var c = S.challenge, mins = cleanEffort(w.effortByMin);
    var windowEnd = c ? c.since + Leaders.CHALLENGE_HOURS * 3600000 : 0;
    if (c && now > windowEnd + LATE_SYNC_MS) { S.challenge = null; c = null; }
    var effort = mins.reduce(function (a, x) { return a + x; }, 0);
    // A test-tool sample only plays a practice duel: no reward, no area, and the challenge stays open.
    // A workout under 10 minutes can't fill a best-10-minute window, so it leaves the challenge open
    // instead of using it up (a short walk to the leader shouldn't cost your attempt).
    if (c && !demo) {
      if (at < c.since - CLOCK_MS) out.challengeWaits = 'early';
      else if (at > windowEnd) out.challengeWaits = 'late';
      else if (sec < Leaders.WINDOW_MIN * 60) out.challengeWaits = 'short';
      else if (effort <= 0) out.challengeWaits = 'rest';
      else out.duel = settleChallenge(S, mins, at, !!w.sample || !!c.practice);
    }
    return out;
  }

  // Reward days use one time zone per save (the phone's zone at the first reward), so travelling or
  // changing the phone's zone can't turn one moment into two different reward days.
  // Until the first reward, screens use the phone's current zone without fixing it in the save.
  function rewardTz(S) { return S.tz == null ? -new Date().getTimezoneOffset() : S.tz; }
  function zoned(at, tz) { var d = new Date(at + tz * 60000); return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), wd: d.getUTCDay() }; }
  function rewardDay(at, tz) { var z = zoned(at, tz); return z.y + '-' + (z.m + 1) + '-' + z.d; }
  // Monday of the week, as a day key: the weekly goal resets every Monday.
  function rewardWeek(at, tz) { var z = zoned(at, tz); return rewardDay(Date.UTC(z.y, z.m, z.d - (z.wd + 6) % 7) - tz * 60000, tz); }
  function dayStart(k, tz) { var p = String(k).split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]) - tz * 60000; }
  function weekKey(S, at) { return rewardWeek(at || Date.now(), rewardTz(S)); }
  function weekDays(S, now) {
    var tz = rewardTz(S), wk = rewardWeek(now || Date.now(), tz);
    return S.bonus.days.filter(function (k) { return rewardWeek(dayStart(k, tz), tz) === wk; }).length;
  }
  function rewardToday(S, now) { return rewardDay(now || Date.now(), rewardTz(S)); }

  // The rewards a real workout earns on top of its energy: the first-ever workout's free summon, the
  // first workout of each day, the weekly goal, and beating your own best 10 minutes.
  // Days and weeks follow when the workout was done, so a late sync still counts for its own day.
  // Test-tool sample workouts pay their energy but no rewards, so they can't farm tickets or set records.
  function workoutBonus(S, entry, mins, sec, now, capsule, pool) {
    var b = { energy: 0, tickets: 0, first: false, daily: 0, week: false, weekDays: 0, pb: null };
    var effort = Leaders.bestWindow(mins).score;
    b.short = !entry.demo && !entry.sample && (sec < BONUS_MIN * 60 || effort < BONUS_EFFORT);
    b.sec = sec; b.effort = effort; // so the receipt can say exactly what was missing
    if (entry.demo || entry.sample || b.short) { b.weekDays = weekDays(S, now); return b; }
    if (!S.bonus.first) { S.bonus.first = true; S.tickets += FIRST_WORKOUT_TICKETS; b.tickets += FIRST_WORKOUT_TICKETS; b.first = true; }
    // The daily bonus and weekly goal count workouts synced within BONUS_LATE_MS, so a pile of old
    // workouts can't be cashed in for days and weeks that are long gone.
    if (S.tz == null) S.tz = -new Date().getTimezoneOffset(); // the first reward fixes the save's zone
    var tz = S.tz, day = rewardDay(entry.at, tz);
    // The watch's daily capsule: one a day, opened by a bonus workout, collected within BONUS_LATE_MS.
    // It gives exactly the pet the watch showed; it doesn't count for pity.
    if (capsule) {
      if (now - entry.at > BONUS_LATE_MS) b.capsuleMissed = 'late';
      else if (S.bonus.caps.indexOf(day) >= 0) b.capsuleMissed = 'used';
      else {
        S.bonus.caps.unshift(day);
        if (S.bonus.caps.length > 21) S.bonus.caps.length = 21;
        var cp = Gacha.capsulePet(capsule, pool), pet = look(cp.id), got = Gacha.grant(S, pet);
        S.gacha.history.unshift({ id: cp.id, rarity: cp.rarity, isNew: got.isNew });
        if (S.gacha.history.length > 50) S.gacha.history.length = 50;
        capStats(S);
        b.capsule = { id: cp.id, rarity: cp.rarity, isNew: got.isNew, rankUp: got.rankUp, shards: got.shards };
      }
    }
    if (now - entry.at <= BONUS_LATE_MS && S.bonus.days.indexOf(day) < 0) {
      S.bonus.days.unshift(day);
      if (S.bonus.days.length > 21) S.bonus.days.length = 21;
      S.energy += DAILY_WORKOUT_BONUS; b.energy += DAILY_WORKOUT_BONUS; b.daily = DAILY_WORKOUT_BONUS;
      var wk = rewardWeek(entry.at, tz), n = weekDays(S, entry.at);
      if (n >= WEEK_GOAL_DAYS && S.bonus.weeks.indexOf(wk) < 0) {
        S.bonus.weeks.unshift(wk);
        if (S.bonus.weeks.length > 8) S.bonus.weeks.length = 8;
        S.tickets += WEEK_GOAL_TICKETS; b.tickets += WEEK_GOAL_TICKETS; b.week = true;
      }
    }
    b.weekDays = weekDays(S, now);
    var score = effort;
    if (score > S.best.score) {
      var old = S.best.score, oldAt = S.best.at;
      S.best = { score: score, at: entry.at };
      // Only a workout newer than the old record pays: a strong old workout scanned late still sets the
      // record, but the bonus doesn't depend on the order the codes were scanned in.
      var pay = old > 0 && entry.at > oldAt ? PB_BONUS : 0;
      S.energy += pay; b.energy += pay;
      b.pb = { old: old, score: score, bonus: pay };
    }
    return b;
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
    return { id: 'w' + at.toString(36) + Math.floor(rng() * 1e9).toString(36), at: at, kind: rng() < 0.7 ? 'Run' : 'Gym', min: min, hr: hr, e: Math.round(energy), effortByMin: mins, sample: true };
  }

  // ---- area leaders --------------------------------------------------------------------------
  // Areas you lead replace the generated leader; your record is what others must beat.
  function areaLeader(S, L) {
    var a = S.areas[L.id];
    if (!a) return L;
    return Object.assign({}, L, { mine: true, name: 'You', pet: S.partner, record: { effortByMin: a.effortByMin, score: a.score } });
  }

  // Online: the server says which areas you lead. Areas with a win still being sent (keep) stay.
  // Returns the ids you no longer lead.
  function syncAreas(S, list, keep) {
    var next = {};
    (Array.isArray(list) ? list : []).slice(0, AREAS_MAX).forEach(function (a) {
      var had = a && S.areas[a.id];
      if (a && AREA_ID.test(a.id)) next[a.id] = placeOf(a, cleanRecord({ at: a.at, effortByMin: a.effort, from: had ? had.from : '', title: had ? had.title : '' }));
    });
    (keep || []).forEach(function (id) { if (S.areas[id] && !next[id]) next[id] = S.areas[id]; });
    var gone = Object.keys(S.areas).filter(function (id) { return !next[id]; });
    S.areas = next;
    return gone;
  }
  // Online: the challenged area got a new leader while you were on your way: their record is the one to beat.
  function updateChallenge(S, row) {
    var c = S.challenge;
    if (!c || !row || !Array.isArray(row.effort) || typeof row.name !== 'string') return false;
    var rec = cleanRecord({ effortByMin: row.effort });
    if (rec.score <= c.record.score && c.name === row.name) return false;
    c.record = rec;
    c.name = row.name.slice(0, 40);
    if (look(row.pet)) c.pet = row.pet;
    return true;
  }
  // A win the server didn't accept (someone set a higher record first): the area isn't yours.
  // The energy stays: the workout was real.
  function dropArea(S, id) {
    if (!S.areas[id]) return false;
    delete S.areas[id];
    if (S.leaders.wins > 0) { S.leaders.wins--; S.leaders.losses++; }
    return true;
  }

  // A region leader needs REGION_TIER.need station areas led in that region; a country leader needs
  // COUNTRY_TIER.need regions led in that country. Null for station and grid leaders (always open).
  function unlockOf(S, L) {
    if (!L || typeof L.id !== 'string') return null;
    var ids = Object.keys(S.areas);
    if (REGION_ID.test(L.id)) return { need: Leaders.REGION_TIER.need, have: ids.filter(function (k) { return /^S_/.test(k) && S.areas[k].region === L.id; }).length };
    if (COUNTRY_ID.test(L.id)) return { need: Leaders.COUNTRY_TIER.need, have: ids.filter(function (k) { return REGION_ID.test(k) && S.areas[k].country === L.id; }).length };
    return null;
  }

  // Step 1: tap Challenge near the leader. Step 2: do a fresh workout within CHALLENGE_HOURS.
  function startChallenge(S, L, opts) {
    opts = opts || {};
    if (!L || !L.id || !AREA_ID.test(L.id)) return { ok: false, reason: 'unknown' };
    if (S.areas[L.id]) return { ok: false, reason: 'mine' };
    // Region and country leaders open up once you lead enough of the areas below them.
    var u = unlockOf(S, L);
    if (u && u.have < u.need) return { ok: false, reason: 'locked', have: u.have, need: u.need };
    if (!opts.here && !Leaders.canChallenge(L)) return { ok: false, reason: 'far', distanceM: L.distanceM };
    S.challenge = placeOf(L, {
      id: L.id, name: L.name, pet: L.pet, tier: L.tier, reward: L.reward,
      since: opts.now || Date.now(), record: cleanRecord(L.record || {})
    });
    posOf(L, S.challenge);
    // Started from the sample area or "pretend I'm there": the duel is practice (no reward, no area).
    if (opts.practice) S.challenge.practice = true;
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

  function settleChallenge(S, myEffort, at, practice) {
    var c = S.challenge;
    var d = Leaders.duel(myEffort, c.record.effortByMin);
    if (practice) {
      // A practice challenge (not at the leader) is used up like a real one; a test workout leaves it open.
      if (c.practice) S.challenge = null;
      return { won: d.won, mine: d.mine, theirs: d.theirs, events: d.events, reward: 0, leader: c, practice: true };
    }
    var reward = 0;
    if (d.won) {
      S.leaders.wins++;
      reward = c.reward;
      S.energy += reward;
      S.areas[c.id] = placeOf(c, { at: at, effortByMin: myEffort.slice(0, 240), score: d.mine.score, from: c.name });
      if (c.title) S.areas[c.id].title = c.title;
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
  // The fight is marked as running in the save, so closing the page mid-fight still counts as a loss
  // (settled by abandonedFight the next time the app opens).
  function startBotFight(S, i, seed) {
    if (!botUnlocked(S, i)) return { ok: false, reason: 'locked' };
    var me = fighterSpec(S.partner, S.owned[S.partner]);
    var battle = Battle.createBattle(me, botSpec(i), seed == null ? Date.now() : seed, { manual: true });
    // A fight id: only the fight that is still marked as running can record a result.
    var fid = Date.now() * 1000 + Math.floor(Math.random() * 1000);
    S.battle.active = { bot: i, at: Date.now(), id: fid };
    return { ok: true, battle: battle, me: me, bot: botSpec(i), id: fid };
  }
  function abandonedFight(S) {
    var a = S.battle.active;
    if (!a) return false;
    S.battle.active = null;
    S.battle.losses++;
    return true;
  }
  // fid: the id startBotFight gave. If that fight was already settled (left, or counted as abandoned by
  // another tab), this one records nothing, so one fight never gives both a win and a loss.
  function finishBotFight(S, i, won, fid) {
    if (!botUnlocked(S, i)) return { ok: false, reason: 'locked' };
    if (fid != null && !(S.battle.active && S.battle.active.id === fid)) return { ok: false, reason: 'settled' };
    S.battle.active = null;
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
    DAILY_BONUS: DAILY_BONUS, STAT_MAX: STAT_MAX, BONUS_MIN: BONUS_MIN, DAILY_WORKOUT_BONUS: DAILY_WORKOUT_BONUS,
    WEEK_GOAL_DAYS: WEEK_GOAL_DAYS, PB_BONUS: PB_BONUS, FIRST_WORKOUT_TICKETS: FIRST_WORKOUT_TICKETS, SEEN_MAX: SEEN_MAX, BONUS_EFFORT: BONUS_EFFORT,
    rewardToday: rewardToday,
    look: look, newSave: newSave, sanitize: sanitize, level: level, trainCost: trainCost,
    train: train, dailyLeft: dailyLeft, streakNow: streakNow, summon: summon, shopBuy: shopBuy, setPartner: setPartner,
    addWorkout: addWorkout, sampleWorkout: sampleWorkout, weekDays: weekDays, weekKey: weekKey,
    botSpec: botSpec, botUnlocked: botUnlocked, startBotFight: startBotFight, finishBotFight: finishBotFight, abandonedFight: abandonedFight,
    fightBot: fightBot, winChance: winChance,
    areaLeader: areaLeader, syncAreas: syncAreas, dropArea: dropArea, updateChallenge: updateChallenge, unlockOf: unlockOf, startChallenge: startChallenge, challengeOpen: challengeOpen, challengeStale: challengeStale, cancelChallenge: cancelChallenge
  };
  if (node) module.exports = api;
  else root.PulseGame = api;
})(this);
