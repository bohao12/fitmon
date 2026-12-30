// Run from pulsepal/: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const Battle = require('../battle.js');
const Gacha = require('../gacha.js');
const Game = require('../game.js');
const { ROSTER } = require('../pet.js');
const Leaders = require('../leaders.js');

// Seeded random numbers for repeatable tests.
function seeded(seed) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
}
const always = v => () => v;

// ---------------------------------------------------------------- battle
test('battle: same seed gives the same fight', () => {
  const a = { stats: { sta: 9, pow: 7, spd: 8 } }, b = { stats: Battle.BOTS[1].stats };
  assert.deepEqual(Battle.simulate(a, b, 42), Battle.simulate(a, b, 42));
});

test('battle: always ends, HP never negative, winner matches the last event', () => {
  for (let seed = 0; seed < 300; seed++) {
    const r = Battle.simulate({ pet: 'mochi', stats: { sta: 1, pow: 1, spd: 1 } }, { pet: 'pistachio', stats: { sta: 999, pow: 1, spd: 1 } }, seed);
    assert.ok(r.events.length <= Battle.MAX_ACTIONS);
    for (const e of r.events) { assert.ok(e.hp[0] >= 0 && e.hp[1] >= 0); assert.ok(Number.isFinite(e.dmg)); }
    assert.equal(r.events[r.events.length - 1].winner, r.winner);
  }
});

test('battle: every pet has a passive and an active skill, and skills fire', () => {
  for (const p of ROSTER) {
    const sk = Battle.skillsOf(p.id);
    assert.ok(sk.passive.name && sk.active.name, p.id);
    const r = Battle.simulate({ pet: p.id, stats: { sta: 30, pow: 10, spd: 10 } }, { pet: 'mochi', stats: { sta: 30, pow: 10, spd: 10 } }, 3);
    assert.ok(r.events.some(e => e.actor === 0 && e.kind === 'skill' && e.skill === sk.active.name), p.id + ' never used its skill');
  }
});

test('battle: skill mechanics', () => {
  const st = { sta: 40, pow: 10, spd: 10 };
  const run = (a, b, seed) => Battle.simulate({ pet: a, stats: st }, { pet: b, stats: st }, seed).events;
  // Rice Ball Rush cannot be dodged; Pearl Pop is four shots; Double Dip is two (Tang, then Pip)
  // (Loaf's Toasty Wall may block one hit, so only dodges are checked for Tri.)
  assert.ok(run('mochi', 'kuma', 1).filter(e => e.actor === 0 && e.kind === 'skill').every(e => !e.dodged && e.hits.length === 1));
  assert.ok(run('kumo', 'kuma', 1).some(e => e.actor === 0 && e.kind === 'skill' && e.hits.length === 4));
  assert.ok(run('luna', 'kuma', 1).some(e => e.actor === 0 && e.kind === 'skill' && e.hits.length === 2));
  // Ember Feint makes the foe lose its next turn
  const ev = run('kitsu', 'kuma', 2);
  const i = ev.findIndex(e => e.actor === 0 && e.kind === 'skill');
  assert.ok(i >= 0);
  assert.equal(ev.slice(i + 1).find(e => e.actor === 1).kind, 'stunned');
  // Head Start: Kumo begins with a half-full meter
  assert.equal(Battle.createBattle({ pet: 'kumo', stats: st }, { pet: 'mochi', stats: st }, 1).f[0].meter, Battle.METER_MAX / 2);
  // Regenerate and Honey Slam heal
  assert.ok(run('pistachio', 'kuma', 4).some(e => e.heal[0] > 0));
  assert.ok(run('kuma', 'mochi', 4).some(e => e.actor === 0 && e.kind === 'skill' && e.heal[0] > 0));
  // Starlight triggers once at most
  for (let seed = 0; seed < 50; seed++) {
    assert.ok(run('mochi', 'luna', seed).filter(e => e.passive && e.passive.side === 1).length <= 1);
  }
});

test('battle: every skill set is about as strong at equal stats; rarity only gives a stat head start', () => {
  const st = { sta: 30, pow: 30, spd: 30 };
  const ids = ROSTER.map(p => p.id);
  for (const a of ids) {
    let sum = 0;
    for (const b of ids) if (a !== b) sum += Battle.winChance({ pet: a, stats: st }, { pet: b, stats: st }, 60, 11);
    const avg = sum / (ids.length - 1);
    assert.ok(avg > 0.3 && avg < 0.7, a + ' wins ' + avg.toFixed(2) + ' at equal stats');
  }
  // Fresh pets: the 3-star's higher starting stats win; a 1-star trained a few points more wins back.
  const fresh = (id, extra) => { const b = Gacha.baseStats(id); return { sta: b.sta + extra, pow: b.pow + extra, spd: b.spd + extra }; };
  assert.ok(Battle.winChance({ pet: 'luna', stats: fresh('luna', 4) }, { pet: 'mochi', stats: fresh('mochi', 4) }, 200) > 0.7);
  assert.ok(Battle.winChance({ pet: 'mochi', stats: fresh('mochi', 14) }, { pet: 'luna', stats: fresh('luna', 4) }, 200) > 0.7);
});

test('battle: Auto in the arena, Skip and the win-chance simulation play the same fight', () => {
  const ids = ROSTER.map(p => p.id);
  for (let i = 0; i < ids.length; i++) {
    const me = { pet: ids[i], stats: { sta: 15, pow: 15, spd: 15 } }, bot = { pet: ids[(i + 5) % ids.length], stats: { sta: 15, pow: 15, spd: 15 } };
    for (const seed of [1, 2, 3]) {
      const sim = Battle.simulate(me, bot, seed).events;
      const auto = Battle.createBattle(me, bot, seed, { manual: true }), ev = [];
      while (!auto.over) ev.push(Battle.step(auto, true));
      const skip = Battle.runToEnd(Battle.createBattle(me, bot, seed, { manual: true }));
      const key = list => list.map(e => e.actor + e.kind + e.dmg).join(',');
      assert.equal(key(ev), key(sim), ids[i] + ' auto vs simulation, seed ' + seed);
      assert.equal(key(skip), key(sim), ids[i] + ' skip vs simulation, seed ' + seed);
    }
  }
});

test('battle: specialised builds stay in range and rarely time out', () => {
  const ids = ROSTER.map(p => p.id);
  for (const st of [{ sta: 40, pow: 5, spd: 8 }, { sta: 5, pow: 30, spd: 8 }, { sta: 8, pow: 5, spd: 30 }]) {
    let timeouts = 0, fights = 0;
    for (const a of ids) {
      let sum = 0;
      for (const b of ids) {
        if (a === b) continue;
        for (let k = 0; k < 6; k++) {
          const ev = Battle.simulate({ pet: a, stats: st }, { pet: b, stats: st }, 100 + k).events;
          const last = ev[ev.length - 1]; fights++;
          if (last.timeout) timeouts++;
          if (last.winner === 0) sum++;
        }
      }
      const avg = sum / ((ids.length - 1) * 6);
      assert.ok(avg > 0.15 && avg < 0.85, a + ' wins ' + avg.toFixed(2) + ' with ' + JSON.stringify(st));
    }
    assert.ok(timeouts / fights < 0.05, 'timeouts ' + timeouts + '/' + fights + ' with ' + JSON.stringify(st));
  }
});

test('battle: bad stats are cleaned up instead of producing NaN', () => {
  const r = Battle.simulate({ stats: { sta: 'x', pow: -5 } }, { stats: null }, 1);
  assert.ok(r.events.every(e => Number.isFinite(e.hp[0]) && Number.isFinite(e.hp[1])));
});

test('battle: the ladder gets harder step by step for a new player', () => {
  const me = { stats: { sta: 9, pow: 7, spd: 8 } };
  const odds = Battle.BOTS.map(b => Battle.winChance(me, { stats: b.stats }, 300));
  assert.ok(odds[0] > 0.8, 'first bot should be beatable: ' + odds[0]);
  assert.ok(odds[5] < 0.05, 'last bot should need training: ' + odds[5]);
  assert.ok(odds[3] <= odds[0]);
});

test('battle: no single stat dominates training', () => {
  function spend(stat, budget) { const s = { sta: 9, pow: 7, spd: 8 }; while (budget >= 10 + 2 * s[stat]) { budget -= 10 + 2 * s[stat]; s[stat]++; } return s; }
  const bot = { stats: Battle.BOTS[3].stats };
  const odds = ['sta', 'pow', 'spd'].map(k => Battle.winChance({ stats: spend(k, 600) }, bot, 1000));
  assert.ok(Math.max(...odds) - Math.min(...odds) < 0.15, odds.join(' '));
});

test('battle: more stats win more', () => {
  const bot = { stats: Battle.BOTS[3].stats };
  const weak = Battle.winChance({ stats: { sta: 11, pow: 11, spd: 11 } }, bot, 300);
  const strong = Battle.winChance({ stats: { sta: 16, pow: 16, spd: 16 } }, bot, 300);
  assert.ok(strong > weak + 0.3, `${weak} -> ${strong}`);
});

// ---------------------------------------------------------------- gacha
test('gacha: displayed odds add up to 100% and match the roll table', () => {
  const o = Gacha.odds(ROSTER);
  assert.equal(Math.round(o.reduce((s, t) => s + t.p, 0) * 1e9), 1e9);
  for (const t of o) assert.ok(t.pets.length > 0, 'every rarity needs at least one pet');
});

test('gacha: roll frequencies follow the odds', () => {
  const save = { owned: {} }, rng = seeded(7), n = 20000, count = { 1: 0, 2: 0, 3: 0 };
  for (let i = 0; i < n; i++) count[Gacha.summon(save, ROSTER, 1, rng)[0].rarity]++;
  // pity adds a little to 3-star, so allow a small margin
  assert.ok(Math.abs(count[1] / n - 0.70) < 0.03, 'one star ' + count[1] / n);
  assert.ok(Math.abs(count[2] / n - 0.25) < 0.03, 'two star ' + count[2] / n);
  assert.ok(count[3] / n >= 0.045 && count[3] / n < 0.08, 'three star ' + count[3] / n);
});

test('gacha: pity gives a 3-star on pull 40 at the latest', () => {
  const save = { owned: {} };
  const res = Gacha.summon(save, ROSTER, 40, always(0.99)); // 0.99 always rolls a one-star
  assert.equal(res[38].rarity, 1);
  assert.equal(res[39].rarity, 3);
  assert.equal(save.gacha.pity, 0);
});

test('gacha: a 10x pull always has a 2-star or better', () => {
  const save = { owned: {} };
  const res = Gacha.summon(save, ROSTER, 10, always(0.99));
  assert.ok(res.some(r => r.rarity >= 2));
  assert.equal(res[9].rarity, 2);
});

test('gacha: duplicates rank up with +1 stats, then turn into shards at max rank', () => {
  const save = { owned: {} };
  const mochi = ROSTER.find(p => p.id === 'mochi');
  Gacha.grant(save, mochi);
  const base = { ...save.owned.mochi };
  for (let i = 0; i < Gacha.MAX_RANK - 1; i++) assert.equal(Gacha.grant(save, mochi).rankUp, true);
  assert.equal(save.owned.mochi.rank, Gacha.MAX_RANK);
  assert.equal(save.owned.mochi.sta, base.sta + Gacha.MAX_RANK - 1);
  const shards = save.gacha.shards;
  const r = Gacha.grant(save, mochi);
  assert.equal(r.rankUp, false);
  assert.equal(save.gacha.shards, shards + Gacha.MAXED_SHARDS[1]);
  assert.equal(save.owned.mochi.rank, Gacha.MAX_RANK);
});

test('gacha: shard shop buys a chosen pet and refuses when short or maxed', () => {
  const save = { owned: {}, gacha: { shards: 10 } };
  assert.equal(Gacha.shopBuy(save, ROSTER, 'luna').ok, false);
  save.gacha.shards = Gacha.SHOP_PRICE[3];
  assert.deepEqual(Gacha.shopBuy(save, ROSTER, 'luna'), { ok: true, kind: 'new', price: Gacha.SHOP_PRICE[3] });
  assert.equal(save.gacha.shards, 0);
  save.owned.luna.rank = Gacha.MAX_RANK; save.gacha.shards = 9999;
  assert.equal(Gacha.shopBuy(save, ROSTER, 'luna').reason, 'maxed');
  assert.equal(Gacha.shopBuy(save, ROSTER, 'nobody').reason, 'unknown');
});

// ---------------------------------------------------------------- game actions
test('game: training charges and raises in one step, refuses without energy', () => {
  const S = Game.newSave(); S.energy = 30;
  const day = new Date(2026, 11, 4, 9).getTime();
  const cost = Game.trainCost(S.owned.mochi.pow);
  const r = Game.train(S, 'pow', day);
  assert.equal(r.ok, true);
  assert.equal(S.energy, 30 - cost);
  assert.equal(S.owned.mochi.pow, 9, 'daily bonus drill gives +2');
  assert.equal(Game.train(S, 'pow', day).reason, 'energy');
  assert.equal(Game.train(S, 'luck', day).reason, 'stat');
});

test('game: daily training gives +2 for the first 3 drills, then +1, and builds a streak', () => {
  const S = Game.newSave(); S.energy = 10000;
  const d1 = new Date(2026, 11, 4, 9).getTime(), d2 = new Date(2026, 11, 5, 9).getTime(), d4 = new Date(2026, 11, 7, 9).getTime();
  const gains = [1, 2, 3, 4].map(() => Game.train(S, 'sta', d1).gain);
  assert.deepEqual(gains, [2, 2, 2, 1]);
  assert.equal(S.daily.streak, 1);
  assert.equal(Game.dailyLeft(S, d1), 0);
  assert.equal(Game.dailyLeft(S, d2), 3, 'resets the next day');
  assert.equal(Game.train(S, 'sta', d2).streak, 2);
  assert.equal(Game.train(S, 'sta', d4).streak, 1, 'a missed day restarts the streak');
  const back = Game.sanitize(JSON.parse(JSON.stringify(S)));
  assert.deepEqual(back.daily, S.daily);
});

test('game: summon charges 100 / 900 and refuses without energy', () => {
  const S = Game.newSave(); S.energy = 1000;
  assert.equal(Game.summon(S, 10, seeded(1)).results.length, 10);
  assert.equal(S.energy, 100);
  assert.equal(Game.summon(S, 1, seeded(2)).ok, true);
  assert.equal(S.energy, 0);
  assert.equal(Game.summon(S, 1, seeded(3)).reason, 'energy');
  assert.equal(Game.summon(S, 5, seeded(3)).reason, 'count');
});

test('game: bots unlock one at a time, first win pays once', () => {
  const S = Game.newSave();
  assert.equal(Game.fightBot(S, 1, 1).reason, 'locked');
  S.owned.mochi = { sta: 99, pow: 99, spd: 99, rank: 1 };
  const e0 = S.energy;
  const r = Game.fightBot(S, 0, 1);
  assert.equal(r.won, true);
  assert.equal(r.firstWin, true);
  assert.equal(S.energy, e0 + Battle.FIRST_WIN_ENERGY[0]);
  assert.equal(S.battle.cleared, 1);
  const again = Game.fightBot(S, 0, 2);
  assert.equal(again.reward, 0);
  assert.equal(S.energy, e0 + Battle.FIRST_WIN_ENERGY[0]);
  assert.equal(Game.fightBot(S, 1, 3).ok, true);
});

test('game: sanitize repairs broken saves', () => {
  const bad = [null, 'x', {}, { owned: { mochi: null } }, { partner: 'kumo', owned: { kumo: { sta: 'a' } }, feed: 'no' },
    { owned: { ghost: { sta: 1 } } }, { energy: -5, gacha: { pity: 999, history: [null, { id: 'ghost' }] } }];
  for (const raw of bad) {
    const S = Game.sanitize(raw);
    assert.ok(S.owned[S.partner], JSON.stringify(raw));
    assert.ok(Array.isArray(S.feed));
    assert.ok(S.energy >= 0);
    assert.ok(S.gacha.pity <= Gacha.PITY);
    for (const id in S.owned) for (const k of ['sta', 'pow', 'spd']) assert.ok(Number.isInteger(S.owned[id][k]) && S.owned[id][k] >= 1);
  }
  assert.equal(Game.sanitize({ partner: 'kumo', owned: { kumo: { sta: 'a' } } }).owned.kumo.sta, Gacha.BASE.kumo[0]);
  assert.equal(Game.sanitize({ partner: ['mochi'], owned: { mochi: { sta: 3 } } }).partner, 'mochi');
  assert.equal(typeof Game.sanitize({ partner: ['mochi'] }).partner, 'string');
  assert.equal(Game.sanitize({ partner: 'toString' }).partner, 'mochi');
  const h = Game.sanitize({ gacha: { history: [{ id: 'kumo', rarity: { toString: 1 } }, { id: 'luna', isNew: 'yes' }] } }).gacha.history;
  assert.deepEqual(h, [{ id: 'kumo', rarity: 1, isNew: false }, { id: 'luna', rarity: 3, isNew: false }]);
});

test('leaders: same place gives the same leaders; nearest first; all have valid stats', () => {
  const A = Leaders.leadersNear(1.2966, 103.7764), B2 = Leaders.leadersNear(1.2966, 103.7764);
  assert.deepEqual(A, B2);
  assert.ok(A.length > 5, 'a 5x5 area should hold several leaders: ' + A.length);
  for (let i = 1; i < A.length; i++) assert.ok(A[i].distanceM >= A[i - 1].distanceM);
  for (const L of A) {
    assert.ok(ROSTER.some(p => p.id === L.pet));
    for (const k of ['sta', 'pow', 'spd']) assert.ok(Number.isInteger(L.stats[k]) && L.stats[k] >= 1);
    assert.ok(L.tier >= 1 && L.tier <= 5 && L.reward > 0);
  }
  // leaders are tied to cells, so a short walk keeps the same leader ids
  const ids = new Set(A.map(L => L.id));
  assert.ok(Leaders.leadersNear(1.2970, 103.7770).filter(L => ids.has(L.id)).length >= A.length - 6);
});

test('leaders: distance and challenge range', () => {
  assert.ok(Math.abs(Leaders.distanceM(0, 0, 0, 0.001) - 111) < 2);
  assert.equal(Leaders.canChallenge({ distanceM: Leaders.RANGE_M }), true);
  assert.equal(Leaders.canChallenge({ distanceM: Leaders.RANGE_M + 1 }), false);
});

test('leaders: best 10 minutes and the duel', () => {
  assert.equal(Leaders.bestWindow([1, 1, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 1]).score, 50);
  assert.equal(Leaders.bestWindow([3, 3]).score, 6, 'short workouts count missing minutes as 0');
  const strong = Array(10).fill(3), weak = Array(10).fill(2);
  const d = Leaders.duel(strong, weak);
  assert.equal(d.won, true);
  const last = d.events[d.events.length - 1];
  assert.equal(last.over, true); assert.equal(last.winner, 0); assert.equal(last.hp[1], 0);
  for (const e of d.events) assert.ok(e.minute >= 1 && e.minute <= 10 && e.hp.every(h => h >= 0 && h <= 100));
  assert.equal(Leaders.duel(weak, strong).won, false);
  const tie = Leaders.duel(strong, strong);
  assert.equal(tie.won, false, 'a tie stays with the leader');
  assert.equal(tie.events[tie.events.length - 1].winner, 1);
});

test('game: leader challenge needs you nearby and a fresh workout that beats the record', () => {
  const S = Game.newSave();
  const t0 = new Date(2026, 11, 4, 9).getTime();
  const L = { ...Leaders.leadersNear(1.2966, 103.7764)[0], distanceM: 900 };
  assert.equal(Game.startChallenge(S, L, { now: t0 }).reason, 'far');
  assert.equal(Game.startChallenge(S, L, { here: true, now: t0 }).ok, true);
  // a workout from before the challenge does not count
  const old = Game.addWorkout(S, { at: t0 - 10 * 60000, e: 5, effortByMin: Array(20).fill(5) }, t0 + 1000);
  assert.equal(old.duel, null);
  assert.ok(S.challenge);
  // a weak fresh workout loses and closes the challenge
  const lost = Game.addWorkout(S, { at: t0 + 60000, e: 5, effortByMin: Array(20).fill(0.5) }, t0 + 60000);
  assert.equal(lost.duel.won, false);
  assert.equal(S.challenge, null);
  assert.equal(S.leaders.losses, 1);
  // try again: a strong workout wins, pays the reward and makes you the leader
  Game.startChallenge(S, L, { here: true, now: t0 + 120000 });
  const e0 = S.energy;
  const won = Game.addWorkout(S, { at: t0 + 180000, e: 7, effortByMin: Array(20).fill(5) }, t0 + 180000);
  assert.equal(won.duel.won, true);
  assert.equal(S.energy, e0 + 7 + L.reward);
  assert.equal(S.areas[L.id].score, 50);
  assert.equal(Game.areaLeader(S, L).mine, true);
  assert.equal(Game.startChallenge(S, L, { here: true }).reason, 'mine');
  // challenges expire
  const L2 = Leaders.leadersNear(1.2966, 103.7764)[1];
  Game.startChallenge(S, L2, { here: true, now: t0 });
  assert.equal(Game.challengeOpen(S, t0 + (Leaders.CHALLENGE_HOURS + 1) * 3600000), false);
  assert.equal(Game.addWorkout(S, { at: t0 + 4 * 3600000, effortByMin: Array(20).fill(5) }, t0 + 4 * 3600000).duel, null, 'started too late');
  assert.ok(S.challenge, 'kept for a day so a workout started in time can still sync');
  // a workout started inside the window but synced late still counts
  const late = Game.addWorkout(S, { at: t0 + 3600000, effortByMin: Array(20).fill(5) }, t0 + 10 * 3600000);
  assert.equal(late.duel.won, true);
  Game.startChallenge(S, L2.id === L.id ? Leaders.leadersNear(1.2966, 103.7764)[2] : Leaders.leadersNear(1.2966, 103.7764)[2], { here: true, now: t0 });
  Game.addWorkout(S, { at: t0 + 30 * 3600000, effortByMin: [1] }, t0 + 30 * 3600000);
  assert.equal(S.challenge, null, 'stale after the window plus a day');
  // the save round-trips and rejects junk
  const back = Game.sanitize(JSON.parse(JSON.stringify(S)));
  assert.deepEqual(back.areas, S.areas);
  assert.deepEqual(Game.sanitize({ areas: { evil: {}, L1_2: { effortByMin: ['x', 9, 2] } } }).areas, { L1_2: { at: 0, effortByMin: [0, 5, 2], score: 7, from: '' } });
});

test('game: sample workouts carry minute-by-minute effort that matches their energy', () => {
  const r = seeded(7);
  for (let k = 0; k < 20; k++) {
    const w = Game.sampleWorkout(r);
    assert.equal(w.effortByMin.length, w.min);
    assert.ok(w.e >= 0 && w.effortByMin.every(x => x >= 0 && x <= 5));
  }
  assert.ok(Leaders.bestWindow(Game.sampleWorkout(r, 4.5).effortByMin).score > Leaders.bestWindow(Game.sampleWorkout(r, 1.5).effortByMin).score);
});

test('battle: semi-auto waits for the player to fire the skill', () => {
  const me = { pet: 'mochi', sta: 10, pow: 10, spd: 10 }, bot = { pet: 'kuma', sta: 10, pow: 10, spd: 10 };
  const b = Battle.createBattle(me, bot, 3, { manual: true });
  let mineFired = 0, ready = false;
  for (let i = 0; i < 30 && !b.over; i++) {
    const e = Battle.step(b);
    if (e.actor === 0 && e.kind === 'skill') mineFired++;
    if (Battle.skillReady(b)) ready = true;
  }
  assert.ok(ready, 'meter fills');
  assert.equal(mineFired, 0, 'never fires on its own');
  if (!b.over) {
    assert.equal(Battle.fireSkill(b), true);
    let fired = null;
    while (!b.over && !fired) { const e = Battle.step(b); if (e.actor === 0 && e.kind !== 'stunned') fired = e; }
    if (fired) { assert.equal(fired.kind, 'skill'); assert.equal(fired.skillId, 'moonhop'); }
  }
  const b2 = Battle.createBattle(me, bot, 3, { manual: true });
  const ev = Battle.runToEnd(b2);
  assert.ok(b2.over && ev.some(e => e.actor === 0 && e.kind === 'skill'));
});

test('review fixes: duplicate syncs, future and effortless workouts, malformed challenges', () => {
  const S = Game.newSave(), t0 = new Date(2026, 11, 4, 9).getTime();
  const w = Game.sampleWorkout(seeded(3), 3, t0);
  const e0 = S.energy;
  Game.addWorkout(S, w, t0);
  assert.equal(Game.addWorkout(S, w, t0).duplicate, true);
  assert.equal(S.energy, e0 + w.e, 'a retried sync pays once (test samples earn no bonuses)');
  const L = Leaders.leadersNear(1.2966, 103.7764)[0];
  Game.startChallenge(S, L, { here: true, now: t0 });
  assert.equal(Game.addWorkout(S, { at: t0 + 3 * 3600000 - 1, effortByMin: Array(20).fill(5) }, t0 + 60000).duel, null, 'future-dated workout');
  assert.equal(Game.addWorkout(S, { at: t0 + 60000, e: 3 }, t0 + 60000).duel, null, 'no effort data: does not use up the challenge');
  assert.ok(S.challenge);
  for (const bad of [{ id: 'L1_2', pet: 'kumo', name: { toString: 1 }, since: t0 }, { id: 'L1_2', pet: 'kumo', since: Date.now() + 864e5 }, { id: 'L1_2', pet: 'kumo', since: 'abc', record: 'zz' }]) {
    const c = Game.sanitize({ challenge: bad }).challenge;
    assert.ok(c === null || (typeof c.name === 'string' && c.since <= Date.now() + 60000), JSON.stringify(bad));
  }
});

test('review fixes: the duel replay always ends with the declared winner landing the knockout', () => {
  const cases = [[Array(10).fill(2.99), Array(10).fill(3)], [Array(10).fill(3), Array(10).fill(2.99)], [Array(10).fill(3), Array(10).fill(3)],
    [[5, 5, 5, 0, 0, 0, 0, 0, 0, 0], [1, 1, 1, 1, 1, 1, 1, 1, 1, 1.6]], [[0, 0, 0, 0, 0, 0, 0, 0, 0, 1], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0.5]]];
  for (const [a, b] of cases) {
    const d = Leaders.duel(a, b), last = d.events[d.events.length - 1], w = d.won ? 0 : 1;
    assert.equal(last.actor, w, JSON.stringify([a[0], b[0]]));
    assert.equal(last.hp[1 - w], 0);
    assert.ok(last.hp[w] > 0);
    assert.equal(d.events.filter(e => e.over).length, 1);
    for (const e of d.events.slice(0, -1)) assert.ok(e.hp[0] > 0 && e.hp[1] > 0);
  }
});

test('review fixes: moving the clock back does not restore spent daily bonuses', () => {
  const S = Game.newSave(); S.energy = 1e5;
  const today = new Date(2026, 11, 4, 9).getTime(), yesterday = new Date(2026, 11, 3, 9).getTime();
  for (let i = 0; i < 3; i++) Game.train(S, 'pow', today);
  assert.equal(Game.train(S, 'pow', yesterday).gain, 1);
  assert.equal(Game.train(S, 'pow', today).gain, 1);
  assert.equal(S.daily.streak, 1);
});

// ---- workouts scanned from the watch ----
test('scanned demo workouts pay nothing and never settle a challenge; future ones are refused', () => {
  const G = require('../game.js'), LD = require('../leaders.js');
  const now = Date.UTC(2026, 11, 4, 10);
  const S = G.newSave();
  const L = LD.leadersNear(1.2966, 103.7764)[0];
  assert.equal(G.startChallenge(S, L, { here: true, now }).ok, true);
  const before = S.energy;
  const demo = { id: 'qdemo1', at: now + 60000, kind: 'Workout', min: 20, hr: 150, e: 40, effortByMin: Array(20).fill(5), demo: true };
  const r = G.addWorkout(S, demo, now + 30 * 60000);
  assert.equal(r.demo, true);
  assert.equal(r.duel, null);
  assert.equal(S.energy, before);
  assert.ok(S.challenge, 'challenge still open');
  assert.equal(S.feed[0].demo, true);
  const fut = G.addWorkout(S, { id: 'qfut', at: now + 3600000, e: 10, min: 5 }, now);
  assert.equal(fut.future, true);
  assert.equal(S.energy, before);
  // the same scan later (clock fixed) still counts: a refused future workout isn't marked seen
  assert.equal(G.addWorkout(S, { id: 'qfut', at: now + 3600000, e: 10, min: 5 }, now + 3600000).duplicate, undefined);
  assert.equal(S.energy, before + 10);
  // feed entries keep their start time through a save
  const back = G.sanitize(JSON.parse(JSON.stringify(S)));
  assert.equal(back.feed[0].at, now + 3600000);
  assert.equal(back.feed[1].demo, true);
});

test('the phone refuses QR codes with impossible numbers', () => {
  const SY = require('../sync.js');
  const mk = (sec, e1000, best) => { const b = ['PP1', 'abc123', (1.7e12).toString(36), sec.toString(36), (150).toString(36), e1000.toString(36), '0', best].join('.'); return b + '.' + SY.checkOf(b); };
  assert.equal(SY.decode(mk(600, 99900, 'AA')).reason, 'values'); // 99.9 energy in 10 minutes
  // two B64 digits per minute: H0 = 7*64+52 = 500 (effort 5.00, the most), H1 = 501 (impossible)
  assert.equal(SY.decode(mk(600, 20000, 'H1')).reason, 'format');
  assert.equal(SY.decode(mk(600, 20000, 'H')).reason, 'format'); // half a minute
  const ok = SY.decode(mk(600, 20500, 'H0Hz'));
  assert.equal(ok.ok, true);
  assert.equal(ok.workout.energy, 20.5);
  assert.deepEqual(ok.workout.effortByMin, [5, 4.99]);
});

test('watch energy fractions add up on the phone instead of being lost or rounded up', () => {
  const G = require('../game.js');
  const S = G.newSave(), start = S.energy, now = Date.UTC(2026, 11, 4, 10);
  G.addWorkout(S, { id: 'qa', at: now - 9e5, energy: 0.5, min: 1, effortByMin: [1] }, now);
  assert.equal(S.energy, start);
  G.addWorkout(S, { id: 'qb', at: now - 8e5, energy: 0.5, min: 1, effortByMin: [1] }, now);
  assert.equal(S.energy, start + 1);
  G.addWorkout(S, { id: 'qc', at: now - 7e5, energy: 1.96, min: 1, effortByMin: [1] }, now);
  assert.equal(S.energy, start + 2);
  assert.ok(Math.abs(S.carry - 0.96) < 1e-9);
  assert.ok(Math.abs(G.sanitize(JSON.parse(JSON.stringify(S))).carry - 0.96) < 1e-9);
});

test('a resting workout or a challenge long past its deadline settles nothing', () => {
  const G = require('../game.js'), LD = require('../leaders.js');
  const now = Date.UTC(2026, 11, 4, 10);
  const S = G.newSave();
  const L = LD.leadersNear(1.2966, 103.7764)[0];
  G.startChallenge(S, L, { here: true, now });
  const rest = G.addWorkout(S, { id: 'qr', at: now + 60000, energy: 0, min: 5, effortByMin: [0, 0, 0] }, now + 6 * 60000);
  assert.equal(rest.duel, null);
  assert.ok(S.challenge, 'still open after a resting workout');
  // in time, but synced more than a day after the window closed: too late, and the challenge ends
  const late = G.addWorkout(S, { id: 'ql', at: now + 60000, energy: 10, min: 10, effortByMin: Array(10).fill(5) }, now + (3 + 25) * 3600000);
  assert.equal(late.duel, null);
  assert.equal(S.challenge, null);
});

// ---------------------------------------------------------------- iteration 1d: audit fixes and workout rewards
const workoutAt = (at, min, zone, id) => ({ id: id || 'q' + at.toString(36), at, kind: 'Workout', min, hr: 140, energy: min * 2, effortByMin: Array(min).fill(zone) });

test('1d: an old QR code never pays again, even after its id is forgotten', () => {
  const S = Game.newSave(), t0 = new Date(2026, 0, 5, 8).getTime();
  const first = workoutAt(t0, 5, 2, 'qfirst');
  Game.addWorkout(S, first, t0);
  for (let i = 1; i <= Game.SEEN_MAX + 5; i++) Game.addWorkout(S, workoutAt(t0 + i * 60000, 5, 2, 'q' + i), t0 + i * 60000);
  const e = S.energy;
  const again = Game.addWorkout(S, first, t0 + 2e8);
  assert.equal(again.tooOld, true, 'refused, but not claimed as a confirmed duplicate');
  assert.equal(S.energy, e);
  // Saves from before 1d kept plain id strings; they still block repeats.
  const old = Game.sanitize({ seen: ['qabc'] });
  assert.equal(Game.addWorkout(old, workoutAt(t0, 5, 2, 'qabc'), t0).duplicate, true);
});

test('1d: leader scores compare exactly, so 30.04 beats 30.00', () => {
  const mine = [3, 3, 3, 3, 3, 3, 3, 3, 3, 3.04], theirs = Array(10).fill(3);
  const d = Leaders.duel(mine, theirs);
  assert.equal(d.won, true);
  assert.equal(d.mine.score, 30.04);
  assert.equal(Leaders.duel(theirs, theirs).won, false, 'a tie stays with the leader');
});

test('1d: first real workout gives a free summon; tickets are used before energy', () => {
  const S = Game.newSave(), t0 = new Date(2026, 0, 5, 8).getTime();
  const short = Game.addWorkout(S, workoutAt(t0, 5, 3), t0);
  assert.equal(short.bonus.first, false, 'under 10 minutes earns no bonus');
  const demo = Game.addWorkout(S, Object.assign(workoutAt(t0 + 1e6, 20, 3), { demo: true }), t0 + 1e6);
  assert.equal(demo.bonus.first, false, 'demo workouts earn no bonus');
  const r = Game.addWorkout(S, workoutAt(t0 + 2e6, 20, 3), t0 + 2e6);
  assert.equal(r.bonus.first, true);
  assert.equal(S.tickets, 1);
  const e = S.energy, s = Game.summon(S, 1, seeded(1));
  assert.equal(s.ok, true); assert.equal(s.ticket, true); assert.equal(S.energy, e); assert.equal(S.tickets, 0);
  Game.addWorkout(S, workoutAt(t0 + 3e6, 20, 3), t0 + 3e6);
  assert.equal(S.tickets, 0, 'only the first workout ever');
});

test('1d: daily workout bonus once per day; three days in a week earn a free summon', () => {
  const S = Game.newSave();
  S.bonus.first = true; // isolate the weekly goal
  const mon = new Date(2026, 0, 5, 7).getTime(), day = 864e5; // Monday 5 Jan 2026
  const a = Game.addWorkout(S, workoutAt(mon, 15, 2), mon);
  assert.equal(a.bonus.daily, Game.DAILY_WORKOUT_BONUS);
  const b = Game.addWorkout(S, workoutAt(mon + 3600000, 15, 2), mon + 3600000);
  assert.equal(b.bonus.daily, 0, 'second workout the same day');
  Game.addWorkout(S, workoutAt(mon + 2 * day, 15, 2), mon + 2 * day);
  assert.equal(S.tickets, 0);
  const c = Game.addWorkout(S, workoutAt(mon + 4 * day, 15, 2), mon + 4 * day);
  assert.equal(c.bonus.week, true); assert.equal(S.tickets, 1);
  Game.addWorkout(S, workoutAt(mon + 5 * day, 15, 2), mon + 5 * day);
  assert.equal(S.tickets, 1, 'the weekly goal pays once a week');
  const next = Game.addWorkout(S, workoutAt(mon + 7 * day, 15, 2), mon + 7 * day);
  assert.equal(next.bonus.weekDays, 1, 'a new week starts on Monday');
});

test('1d: beating your own best 10 minutes pays a bonus', () => {
  const S = Game.newSave(), t0 = new Date(2026, 0, 5, 8).getTime();
  const a = Game.addWorkout(S, workoutAt(t0, 20, 2), t0);
  assert.equal(a.bonus.pb.score, 20); assert.equal(a.bonus.pb.bonus, 0, 'the first best is just recorded');
  const b = Game.addWorkout(S, workoutAt(t0 + 1e6, 20, 3), t0 + 1e6);
  assert.equal(b.bonus.pb.bonus, Game.PB_BONUS);
  assert.equal(Game.addWorkout(S, workoutAt(t0 + 2e6, 20, 1), t0 + 2e6).bonus.pb, null);
  assert.equal(Game.sanitize(JSON.parse(JSON.stringify(S))).best.score, 30);
});

test('1d: stats stop at the save limit, so a reload never takes progress away', () => {
  const S = Game.newSave();
  S.energy = 1e6; S.owned.mochi.pow = 998;
  const r = Game.train(S, 'pow');
  assert.equal(r.ok, true); assert.equal(S.owned.mochi.pow, 999);
  assert.equal(Game.train(S, 'pow').reason, 'max');
  assert.equal(Game.sanitize(JSON.parse(JSON.stringify(S))).owned.mochi.pow, 999);
});

test('1d: a bot fight left by closing the page counts as a loss on the next launch', () => {
  const S = Game.newSave();
  assert.equal(Game.startBotFight(S, 0, 1).ok, true);
  const L = Game.sanitize(JSON.parse(JSON.stringify(S)));
  assert.ok(L.battle.active);
  assert.equal(Game.abandonedFight(L), true);
  assert.equal(L.battle.losses, 1); assert.equal(L.battle.active, null);
  assert.equal(Game.abandonedFight(L), false);
  Game.startBotFight(S, 0, 1); Game.finishBotFight(S, 0, true);
  assert.equal(S.battle.active, null, 'a finished fight leaves nothing to settle');
});

test('1d: the streak shown drops to 0 after a missed day', () => {
  const S = Game.newSave(), d0 = new Date(2026, 0, 5, 9).getTime();
  S.energy = 1000;
  Game.train(S, 'sta', d0);
  assert.equal(Game.streakNow(S, d0 + 864e5), 1);
  assert.equal(Game.streakNow(S, d0 + 3 * 864e5), 0);
});

test('1d: old workouts synced late earn no daily bonus or weekly goal', () => {
  const S = Game.newSave(), now = new Date(2026, 0, 20, 9).getTime(), day = 864e5;
  S.bonus.first = true;
  for (let k = 3; k <= 6; k++) assert.equal(Game.addWorkout(S, workoutAt(now - k * day, 15, 2), now).bonus.daily, 0);
  assert.equal(S.tickets, 0);
  assert.equal(Game.addWorkout(S, workoutAt(now - day, 15, 2), now).bonus.daily, Game.DAILY_WORKOUT_BONUS, 'yesterday still counts');
});

test('1d review: legacy ids never expire; samples and effortless or short workouts earn no rewards', () => {
  const S = Game.sanitize({ seen: ['qlegacy'] }), t0 = Date.now() - 1e9;
  for (let i = 0; i < Game.SEEN_MAX; i++) Game.addWorkout(S, workoutAt(t0 + i * 1000, 5, 2, 'q' + i), Date.now());
  assert.equal(Game.addWorkout(S, workoutAt(t0 + 5e8, 5, 2, 'qlegacy'), Date.now()).duplicate, true);
  const T = Game.newSave(), now = Date.now();
  assert.equal(Game.addWorkout(T, Game.sampleWorkout(seeded(2), 3, now), now).bonus.first, false, 'sample');
  assert.equal(Game.addWorkout(T, { id: 'qa', at: now, min: 10, sec: 600, energy: 0, effortByMin: [] }, now).bonus.first, false, 'no heart rate');
  assert.equal(Game.addWorkout(T, Object.assign(workoutAt(now, 10, 3, 'qb'), { sec: 570 }), now).bonus.first, false, '9:30 rounds to 10 min but is short');
  assert.equal(Game.addWorkout(T, Object.assign(workoutAt(now, 10, 3, 'qc'), { sec: 600 }), now).bonus.first, true);
  assert.equal(T.best.score, 30);
});

test('1d review: reward days use the save\'s own time zone', () => {
  const S = Game.newSave(); S.bonus.first = true; S.tz = 480; // UTC+8
  const sunLateUtc = Date.UTC(2026, 0, 11, 20); // Sunday 20:00 UTC = Monday 04:00 in UTC+8
  const r = Game.addWorkout(S, workoutAt(sunLateUtc, 15, 2), sunLateUtc);
  assert.equal(r.bonus.daily, Game.DAILY_WORKOUT_BONUS);
  assert.equal(S.bonus.days[0], '2026-1-12');
  assert.equal(Game.addWorkout(S, workoutAt(sunLateUtc + 1000, 15, 2), sunLateUtc + 1000).bonus.daily, 0, 'same reward day');
});

test('1d review: one fight gives one result, even across tabs', () => {
  const S = Game.newSave();
  const st = Game.startBotFight(S, 0, 1);
  Game.abandonedFight(S); // another tab counted it as left
  assert.equal(Game.finishBotFight(S, 0, true, st.id).ok, false);
  assert.equal(S.battle.wins, 0); assert.equal(S.battle.losses, 1);
  const st2 = Game.startBotFight(S, 0, 2);
  assert.equal(Game.finishBotFight(S, 0, true, st2.id).ok, true);
  assert.equal(Game.finishBotFight(S, 0, true, st2.id).ok, false, 'never twice');
});

test('1d round 3: a test sample only plays a practice duel; the reward zone is fixed by the first reward', () => {
  const S = Game.newSave(), t0 = Date.now();
  const L = Leaders.leadersNear(1.2966, 103.7764)[0];
  Game.startChallenge(S, L, { here: true, now: t0 });
  const e = S.energy, w = Game.sampleWorkout(seeded(4), 4.5, t0 + 60000);
  const r = Game.addWorkout(S, w, t0 + 60000);
  assert.equal(r.duel.practice, true);
  assert.equal(S.energy, e + w.e, 'energy only, no leader reward');
  assert.ok(S.challenge, 'challenge stays open');
  assert.deepEqual(S.areas, {}); assert.equal(S.leaders.wins + S.leaders.losses, 0);
  const T = Game.newSave();
  Game.weekDays(T); Game.rewardToday(T);
  assert.equal(T.tz, null, 'showing the screens does not fix the zone');
  Game.addWorkout(T, workoutAt(t0, 15, 2), t0);
  assert.equal(typeof T.tz, 'number');
});

test('1d round 4: a workout under 10 minutes leaves the leader challenge open', () => {
  const S = Game.newSave(), t0 = Date.now();
  Game.startChallenge(S, Leaders.leadersNear(1.2966, 103.7764)[0], { here: true, now: t0 });
  const r = Game.addWorkout(S, { id: 'qs', at: t0 + 1000, sec: 30, energy: 0.5, effortByMin: [1] }, t0 + 60000);
  assert.equal(r.duel, null); assert.equal(r.challengeWaits, 'short'); assert.ok(S.challenge);
  assert.equal(S.leaders.losses, 0);
  const r2 = Game.addWorkout(S, Object.assign(workoutAt(t0 + 2000, 12, 4, 'ql'), { sec: 720 }), t0 + 60000);
  assert.ok(r2.duel); assert.equal(S.challenge, null);
  // A long workout with no heart-rate effort doesn't use the challenge up either, and says why.
  const T = Game.newSave();
  Game.startChallenge(T, Leaders.leadersNear(1.2966, 103.7764)[0], { here: true, now: t0 });
  const r3 = Game.addWorkout(T, { id: 'qr', at: t0 + 1000, sec: 900, energy: 0, effortByMin: Array(15).fill(0) }, t0 + 60000);
  assert.equal(r3.duel, null); assert.equal(r3.challengeWaits, 'rest'); assert.ok(T.challenge);
});

test('Singapore: every MRT/LRT station is an area with a fixed leader', () => {
  const near = Leaders.leadersNear(1.2966, 103.7764); // NUS
  assert.equal(near[0].id, 'S_CC24'); assert.equal(near[0].station, 'Kent Ridge');
  assert.ok(near.every(L => /^S_/.test(L.id) && L.tier >= 1 && L.tier <= 5));
  assert.deepEqual(near.map(L => L.distanceM), near.map(L => L.distanceM).slice().sort((a, b) => a - b));
  assert.deepEqual(Leaders.leadersNear(1.2966, 103.7764)[0], near[0], 'same leader every time');
  assert.equal(Leaders.areaAt(1.2935, 103.7846).name, 'Kent Ridge');
  assert.equal(Leaders.areaAt(51.5, -0.12), null);
  // Interchanges are a tier higher per extra line (Dhoby Ghaut has three lines).
  const dg = Leaders.leaderAtStation(Leaders.STATIONS.find(r => r[1] === 'Dhoby Ghaut'));
  assert.ok(dg.tier >= 3);
  // Outside Singapore the grid areas still work.
  assert.ok(Leaders.leadersNear(51.5, -0.12).every(L => /^L/.test(L.id)));
});

test('a station area can be challenged, won, saved and reloaded', () => {
  const S = Game.newSave(), t0 = Date.now(), L = Leaders.leadersNear(1.2966, 103.7764)[0];
  assert.ok(Game.startChallenge(S, L, { here: true, now: t0 }).ok);
  const r = Game.addWorkout(S, Object.assign(workoutAt(t0 + 1000, 15, 5, 'st1'), { sec: 900 }), t0 + 60000);
  assert.ok(r.duel && r.duel.won);
  const back = Game.sanitize(JSON.parse(JSON.stringify(S)));
  assert.ok(back.areas.S_CC24, 'station area kept after reload');
  assert.equal(Game.areaLeader(back, L).mine, true);
  // A saved challenge on a station survives a reload too.
  const T = Game.newSave(); Game.startChallenge(T, Leaders.leadersNear(1.2966, 103.7764)[1], { here: true, now: t0 });
  assert.equal(Game.sanitize(JSON.parse(JSON.stringify(T))).challenge.id, T.challenge.id);
});

test('watch capsule: the phone adds exactly the pet the watch showed, once a day', async () => {
  const R = await import('../../watch/src/common/rules.js');
  for (let i = 0; i < 300; i++) assert.deepEqual(Gacha.capsulePet('w' + i), R.capsulePet('w' + i), 'watch and phone agree');
  const Sync = require('../sync.js');
  const t0 = Date.now() - 3600e3;
  const ww = { id: 'capw1', at: t0, sec: 900, avgHr: 130, energy: 20, effortByMin: Array(15).fill(2), demo: false };
  const st = R.addWorkout({}, ww);
  const dec = Sync.decode(R.encodeWorkout(st.workouts[0]));
  assert.ok(dec.ok && dec.workout.capsule === true);
  const S = Game.newSave(), pity = S.gacha.pity;
  const r = Game.addWorkout(S, dec.workout, Date.now());
  const want = R.capsulePet('capw1');
  assert.equal(r.bonus.capsule.id, want.id);
  assert.ok(S.owned[want.id]);
  assert.equal(S.gacha.pity, pity, 'capsules do not count for pity');
  // A second capsule the same day is refused (one a day), and so is one synced too late.
  const w2 = Object.assign({}, dec.workout, { id: 'qcapw2', at: t0 + 60e3 });
  assert.equal(Game.addWorkout(S, w2, Date.now()).bonus.capsuleMissed, 'used');
  const old = Object.assign({}, dec.workout, { id: 'qcapw3', at: Date.now() - 5 * 864e5 });
  assert.equal(Game.addWorkout(S, old, Date.now()).bonus.capsuleMissed, 'late');
  assert.deepEqual(Game.sanitize(JSON.parse(JSON.stringify(S))).bonus.caps, S.bonus.caps);
});

test('capsule pools: the QR kind says which pet list the watch drew from', () => {
  const Sync = require('../sync.js');
  // Unknown (newer) pools fall back to the newest list this phone knows.
  assert.deepEqual(Gacha.capsulePet('x1', 99), Gacha.capsulePet('x1', Gacha.CAPSULE_POOL));
  const body = ['PP1', 'oldw1', (Date.now() - 3600e3).toString(36), (900).toString(36), (130).toString(36), (20000).toString(36), '2', 'BkBkBkBkBkBkBkBkBkBk'].join('.');
  const dec = Sync.decode(body + '.' + Sync.checkOf(body));
  assert.ok(dec.ok && dec.workout.capsule && dec.workout.capsulePool === 1);
  const S = Game.newSave();
  const r = Game.addWorkout(S, dec.workout, Date.now());
  assert.equal(r.bonus.capsule.id, Gacha.capsulePet('oldw1', 1).id);
});

test('area levels: stations -> region (N/S/E/W/Central) -> country', () => {
  assert.equal(Leaders.regionAt(1.3331, 103.7423).id, 'R_SG_W');  // Jurong East
  assert.equal(Leaders.regionAt(1.3532, 103.9452).id, 'R_SG_E');  // Tampines
  assert.equal(Leaders.regionAt(1.2966, 103.7764).id, 'R_SG_C');  // NUS
  assert.equal(Leaders.regionAt(31.2304, 121.4737).id, 'R_SH_C'); // Shanghai People's Square
  assert.equal(Leaders.regionAt(39.99, 116.31).id, 'R_BJ_N');     // Beijing, Haidian
  assert.equal(Leaders.regionAt(51.5, -0.12), null);
  const t0 = Date.now(), S = Game.newSave();
  const [region, country] = Leaders.bigLeaders(1.3331, 103.7423);
  assert.equal(region.id, 'R_SG_W'); assert.equal(country.id, 'C_SG');
  assert.ok(region.record.score > 36 && country.record.score > region.record.score, 'harder records up the ladder');
  assert.equal(Game.startChallenge(S, region, { here: true, now: t0 }).reason, 'locked');
  // Win three West stations, then the West region opens.
  const west = Leaders.leadersNear(1.3331, 103.7423).filter(L => L.region === 'R_SG_W').slice(0, 3);
  assert.equal(west.length, 3);
  let n = 0;
  const win = L => {
    assert.ok(Game.startChallenge(S, L, { here: true, now: t0 }).ok, L.id);
    const r = Game.addWorkout(S, Object.assign(workoutAt(t0 + 1000, 15, 5, 'lv' + n++), { sec: 900 }), t0 + 60000);
    assert.ok(r.duel && r.duel.won, L.id);
  };
  west.forEach(win);
  assert.deepEqual(Game.unlockOf(S, region), { need: 3, have: 3 });
  win(region);
  assert.equal(S.areas.R_SG_W.country, 'C_SG');
  assert.deepEqual(Game.unlockOf(S, country), { need: 2, have: 1 });
  assert.equal(Game.startChallenge(S, country, { here: true, now: t0 }).reason, 'locked');
  // Areas, regions and countries survive a reload.
  const back = Game.sanitize(JSON.parse(JSON.stringify(S)));
  assert.equal(back.areas.R_SG_W.region, 'R_SG_W'); assert.equal(back.areas[west[0].id].region, 'R_SG_W');
});

test('stations found at run time (any city) become areas', () => {
  Leaders.addStations([['n468916502', 'East Nanjing Road', '南京东路', 31.2381, 121.4787], ['bad'], null]);
  const near = Leaders.leadersNear(31.2304, 121.4737);
  assert.equal(near[0].id, 'S_n468916502'); assert.equal(near[0].region, 'R_SH_C');
  assert.ok(near.every(L => L.distanceM <= 6000), 'no far-away stations listed');
  const S = Game.newSave(), t0 = Date.now();
  assert.ok(Game.startChallenge(S, near[0], { here: true, now: t0 }).ok);
  assert.equal(Game.sanitize(JSON.parse(JSON.stringify(S))).challenge.id, 'S_n468916502');
});

test('a perfect record can be taken by matching it; other ties stay with the leader', () => {
  const perfect = Array(10).fill(5), good = Array(10).fill(4);
  assert.equal(Leaders.duel(perfect, perfect).won, true);
  assert.equal(Leaders.duel(good, good).won, false);
  assert.equal(Leaders.duel(good, perfect).won, false);
});

test('a late-scanned old workout is forgotten first, so newer unscanned workouts still add', () => {
  const S = Game.newSave(), now = 1.9e12;
  // 1000 recent workouts, then one from long ago scanned last.
  for (let i = 0; i < Game.SEEN_MAX; i++) Game.addWorkout(S, { id: 'r' + i, at: now - 1e8 + i * 1000, min: 1, e: 0 }, now);
  Game.addWorkout(S, { id: 'old', at: now - 9e8, min: 1, e: 0 }, now);
  assert.equal(S.seen.length, Game.SEEN_MAX);
  assert.equal(S.seenFloor, now - 9e8);
  // A workout between the oldest kept and the newest was never scanned: it must still be added.
  const res = Game.addWorkout(S, { id: 'mid', at: now - 1e8 + 500, min: 1, e: 0 }, now);
  assert.ok(res.entry && !res.tooOld);
  // The save keeps that order after a reload.
  const R = Game.sanitize(JSON.parse(JSON.stringify(S)));
  for (let i = 1; i < R.seen.length; i++) assert.ok(R.seen[i - 1].at >= R.seen[i].at);
});

test('the personal best bonus does not depend on scan order', () => {
  const now = 1.9e12, day = 864e5;
  const strongOld = { id: 'a', at: now - 2 * day, min: 20, energy: 10, effortByMin: Array(20).fill(4) };
  const weakNew = { id: 'b', at: now - day, min: 20, energy: 10, effortByMin: Array(20).fill(2) };
  const pbPaid = order => {
    const S = Game.newSave();
    S.best = { score: 10, at: now - 3 * day };
    let paid = 0;
    order.forEach(w => { const r = Game.addWorkout(S, Object.assign({}, w), now); if (r.bonus && r.bonus.pb) paid += r.bonus.pb.bonus; });
    return { paid, best: S.best.score };
  };
  const a = pbPaid([strongOld, weakNew]), b = pbPaid([weakNew, strongOld]);
  assert.equal(a.best, 40); assert.equal(b.best, 40);
  assert.equal(a.paid, b.paid);
});

test('every pet has skills, starting stats, a capsule slot, Chinese text and a watch name', async () => {
  const R = await import('../../watch/src/common/rules.js');
  const fs = require('fs'), path = require('path');
  const zhSrc = fs.readFileSync(path.join(__dirname, '..', 'i18n.js'), 'utf8');
  const watchEn = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'watch', 'src', 'i18n', 'defaults.json'), 'utf8')).pets;
  const watchZh = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'watch', 'src', 'i18n', 'zh-CN.json'), 'utf8')).pets;
  const Lines = require('../battle-lines.js');
  assert.deepEqual(R.CAPSULE_PETS, Gacha.CAPSULE_PETS);
  assert.equal(ROSTER.length, 14);
  assert.deepEqual([1, 2, 3].map(r => ROSTER.filter(p => p.rarity === r).length), [5, 7, 2]);
  for (const p of ROSTER) {
    const sk = Battle.skillsOf(p.id);
    assert.ok(sk.passive.id && sk.active.id !== 'basic', p.id + ' skills');
    assert.ok(zhSrc.includes(sk.passive.id + ": ['") && zhSrc.includes(sk.active.id + ": ['"), p.id + ' skill zh');
    assert.ok(zhSrc.includes(' ' + p.id + ": ['"), p.id + ' name zh');
    assert.notDeepEqual(Gacha.baseStats(p.id), { sta: 4, pow: 4, spd: 4, rank: 1 }, p.id + ' stats');
    assert.ok(Gacha.CAPSULE_PETS.some(c => c[0] === p.id && c[1] === p.rarity), p.id + ' capsule');
    assert.ok(watchEn[p.id] && watchZh[p.id], p.id + ' watch names');
    assert.equal(Lines.attack[p.kind].length, 3, p.kind + ' shouts');
    assert.ok(fs.existsSync(path.join(__dirname, '..', '..', 'watch', 'src', 'common', 'pets', p.id + '.png')), p.id + ' watch picture');
  }
});

test('a challenge allows for a watch clock a few minutes behind the phone, like the server does', () => {
  const S = Game.newSave(), t0 = Date.now(), L = Leaders.leadersNear(1.2966, 103.7764)[0];
  Game.startChallenge(S, L, { here: true, now: t0 });
  // Started a minute after tapping Challenge, on a watch that is three minutes slow.
  const r = Game.addWorkout(S, Object.assign(workoutAt(t0 - 2 * 60000, 12, 5, 'qslow'), { sec: 720 }), t0 + 15 * 60000);
  assert.ok(r.duel, 'it settles the challenge');
  assert.equal(r.duel.won, true);
});

test('a workout outside the challenge window says why it did not count', () => {
  const S = Game.newSave(), t0 = Date.now() - 5 * 3600000, L = Leaders.leadersNear(1.2966, 103.7764)[0];
  Game.startChallenge(S, L, { here: true, now: t0 });
  const early = Game.addWorkout(S, Object.assign(workoutAt(t0 - 3600000, 12, 5, 'qearly'), { sec: 720 }), t0 + 60000);
  assert.equal(early.duel, null); assert.equal(early.challengeWaits, 'early');
  const late = Game.addWorkout(S, Object.assign(workoutAt(t0 + 4 * 3600000, 12, 5, 'qlate'), { sec: 720 }), t0 + 5 * 3600000);
  assert.equal(late.duel, null); assert.equal(late.challengeWaits, 'late');
  assert.ok(S.challenge, 'a workout started in time can still arrive');
});

// Every English sentence the screens can show, taken from the source itself.
function phoneTexts() {
  const fs = require('fs'), path = require('path'), read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const out = new Set(), js = read('app.js');
  for (const m of js.matchAll(/(?<![\w$.])t\(/g)) {
    // The first argument only: up to its comma or closing bracket, with the string literals inside it.
    let i = m.index + 2, depth = 0, lits = [], quoted = false;
    for (; i < js.length; i++) {
      const c = js[i];
      if (c === "'" || c === '"') {
        let k = i + 1, text = '';
        while (js[k] !== c) { if (js[k] === '\\') k++; text += js[k++]; }
        // x === 'max' is a condition and x + ', {time}' half a sentence: neither is a text of its own
        if (!/([=!]==|\+)\s*$/.test(js.slice(m.index, i))) lits.push(text);
        i = k; quoted = true; continue;
      }
      if (c === '(' || c === '[') depth++;
      if (c === ')' || c === ']') { if (!depth) break; depth--; }
      if (c === ',' && !depth) break;
    }
    if (quoted) lits.forEach(x => out.add(x));
  }
  const html = read('index.html').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->|<svg[\s\S]*?<\/svg>/g, '<x>');
  for (const m of html.slice(html.indexOf('<body')).matchAll(/>([^<>]+)</g)) out.add(m[1].replace(/&amp;/g, '&').trim());
  for (const m of html.matchAll(/(?:title|aria-label|placeholder)="([^"]+)"/g)) out.add(m[1]);
  // Names and numbers that are the same in every language, and placeholders the app fills before showing them.
  const same = /^(|Tri|Bot|VS|中|FitMon.*|Lv 6|[\d\s+×★☆.·:/-]*)$/;
  return [...out].filter(x => !same.test(x));
}
test('every text on the phone has a Chinese version', () => {
  const vm = require('vm'), fs = require('fs'), path = require('path');
  const w = { localStorage: { getItem: () => 'zh' }, navigator: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'i18n.js'), 'utf8'), w);
  const texts = phoneTexts();
  assert.ok(texts.length > 200, 'found the texts: ' + texts.length);
  assert.deepEqual(texts.filter(x => w.PulseI18n.ZH[x] == null), []);
});

test('the offline cache lists exactly the files of the site', () => {
  const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
  const files = /const FILES = (\[[\s\S]*?\]);/.exec(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'));
  const listed = Function('return ' + files[1])();
  const all = [];
  (function walk(dir) {
    for (const f of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      if (f.isDirectory()) { if (f.name !== 'test') walk(dir + f.name + '/'); } else all.push(dir + f.name);
    }
  })('');
  // Left out on purpose: the page itself is './', the worker, pictures only other sites show, licence texts.
  const skip = f => f === 'index.html' || f === 'sw.js' || f === 'og.png' || /\.txt$/.test(f);
  assert.deepEqual(listed.slice().sort(), ['./'].concat(all.filter(f => !skip(f))).sort());
});

test('every script and picture the page asks for exists, and links to it show a title and picture', () => {
  const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
  for (const page of ['index.html', 'privacy.html']) {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    const refs = [...html.matchAll(/(?:src|href)="([^"#]+)"/g)].map(m => m[1]).filter(u => !/^(https?:|data:)/.test(u) && u !== './');
    for (const u of refs) assert.ok(fs.existsSync(path.join(root, u)), page + ' asks for ' + u);
  }
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /<meta name="description" content="[^"]{50,}"/);
  assert.match(html, /<link rel="icon"/);
  for (const p of ['og:title', 'og:description', 'og:image']) assert.ok(html.includes('property="' + p + '"'), p);
  assert.ok(fs.existsSync(path.join(root, 'og.png')));
});

const Backup = require('../backup.js');
test('a backup keeps the game and the online account, and survives being pasted with line breaks', () => {
  const save = Game.newSave(); save.energy = 555;
  const online = { player: { id: 'a'.repeat(16), token: 'b'.repeat(64), pub: 'c'.repeat(12), name: '#0.1.42' }, claims: [], seen: 12 };
  const text = Backup.make({ save, online, at: 1766500000000 });
  assert.match(text, /^FM1\.[A-Za-z0-9_-]+\.[a-z0-9]+$/);
  const r = Backup.read(' ' + text.replace(/(.{60})/g, '$1\r\n') + '\n');
  assert.equal(r.ok, true); assert.equal(r.at, 1766500000000);
  assert.deepEqual(r.save, JSON.parse(JSON.stringify(save))); assert.deepEqual(r.online, online);
  // Chinese station names come back whole.
  save.areas = { x: { title: '金文泰 🏃' } };
  assert.equal(Backup.read(Backup.make({ save, online: null, at: 1 })).save.areas.x.title, '金文泰 🏃');
});

test('a wrong, cut or edited backup is refused, never half used', () => {
  const text = Backup.make({ save: Game.newSave(), online: null, at: 5 });
  assert.equal(Backup.read('').reason, 'format');
  assert.equal(Backup.read('hello').reason, 'format');
  assert.equal(Backup.read('FM2.abc.def').reason, 'version');
  assert.equal(Backup.read(text.slice(0, -4)).reason, 'check');
  assert.equal(Backup.read(text.slice(0, 80)).reason, 'check');
  assert.equal(Backup.read(text.replace(/^FM1\.(.{10})./, (m, a) => 'FM1.' + a + (m.slice(-1) === 'A' ? 'B' : 'A'))).reason, 'check');
  // A code that is whole but holds no game.
  assert.equal(Backup.read(Backup.make({ save: { hi: 1 }, online: null, at: 5 })).reason, 'format');
  // A broken online account is left out; the game still comes back.
  assert.equal(Backup.read(Backup.make({ save: Game.newSave(), online: { player: { id: 'x', token: 'y' } }, at: 5 })).online, null);
});

test('Second Lap saves Tri from any knockout, even at 1 HP, and is not spent on a hit that cannot knock out', () => {
  const st = (sta, pow, spd) => ({ sta, pow, spd });
  let landed = 0;
  for (let seed = 1; seed < 20; seed++) {
    const b = Battle.createBattle({ pet: 'mochi', stats: st(10, 10, 1) }, { pet: 'kuma', stats: st(10, 20, 50) }, seed);
    b.f[0].hp = 1; b.f[1].next = 0; b.f[0].next = 100;
    if (Battle.step(b, true).dodged) continue;
    landed++;
    assert.equal(b.f[0].hp, 1); assert.equal(b.f[0].lapUsed, true);
  }
  assert.ok(landed > 0);
  // Duri's spikes never knock out, so they don't use it up.
  const c = Battle.createBattle({ pet: 'mochi', stats: st(1, 200, 1) }, { pet: 'duri', stats: st(200, 1, 1) }, 42);
  c.f[0].hp = 3; c.f[0].next = 0; c.f[1].next = 100;
  Battle.step(c, true);
  assert.equal(c.f[0].hp, 1); assert.ok(!c.f[0].lapUsed);
});

test('a workout dated 0 (the watch lost its clock) pays once, not every time', () => {
  const S = Game.newSave(), now = 1.9e12, zero = { id: 'z', at: 0, min: 10, energy: 30, effortByMin: Array(10).fill(4) };
  for (let i = 0; i < Game.SEEN_MAX; i++) S.seen.push({ id: 'q' + i, at: now - (i + 1) * 60000 });
  assert.ok(Game.addWorkout(S, zero, now).entry);
  const after = S.energy;
  for (let i = 0; i < 3; i++) assert.equal(Game.addWorkout(S, zero, now).entry, null);
  assert.equal(S.energy, after);
});

test('a challenge without a position stays without one', () => {
  const near = Leaders.leadersNear(1.3331, 103.7423)[0], S = Game.newSave();
  Game.startChallenge(S, near, { here: true, now: Date.now() });
  for (const v of [null, '', '1.3', []]) {
    const raw = JSON.parse(JSON.stringify(S)); raw.challenge.lat = raw.challenge.lng = v;
    const c = Game.sanitize(raw).challenge;
    assert.deepEqual([c.lat, c.lng], [undefined, undefined]);
  }
});

test('the published page asks for its own version of every file, and the worker knows each file by its hash', async () => {
  const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
  const { buildSite } = await import('../../site.mjs');
  const made = buildSite(f => fs.readFileSync(path.join(root, f)), 'abc123'), html = made['index.html'].toString(), sw = made['sw.js'].toString();
  const refs = [...html.matchAll(/<script src="([^"]+)"|<link rel="stylesheet" href="([^"]+)"/g)].map(m => m[1] || m[2]).filter(u => !/^https?:/.test(u));
  assert.ok(refs.length > 10); assert.deepEqual(refs.filter(u => !u.endsWith('?v=abc123')), []);
  const hashes = JSON.parse(/const HASHES = (\{.*\});/.exec(sw)[1]), sha = b => require('crypto').createHash('sha256').update(b).digest('hex');
  assert.equal(hashes['./'], sha(made['index.html'])); assert.equal(hashes['app.js'], sha(fs.readFileSync(path.join(root, 'app.js'))));
  assert.match(sw, /VERSION = 'abc123'/);
});

test('tapping the skill as soon as the button lights up is as good as Auto, for every pet', () => {
  ROSTER.forEach(p => {
    for (let seed = 1; seed <= 60; seed++) {
      const me = { sta: 14, pow: 14, spd: 14, pet: p.id }, foe = { sta: 14, pow: 14, spd: 14, pet: seed % 2 ? 'mochi' : 'kitsu' };
      const b = Battle.createBattle(me, foe, seed, { manual: true });
      while (!b.over) { if (Battle.skillReady(b)) Battle.fireSkill(b); Battle.step(b, false); }
      const auto = Battle.runToEnd(Battle.createBattle(me, foe, seed, { manual: true }));
      assert.deepEqual([b.winner, b.actions], [auto[auto.length - 1].winner, auto.length], p.id + ' ' + seed);
    }
  });
});
