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
  // Moon Hop cannot be dodged; Whisker Blitz is two strikes; Shooting Star is up to three
  assert.ok(run('mochi', 'kuma', 1).filter(e => e.actor === 0 && e.kind === 'skill').every(e => !e.dodged && e.hits.length === 1));
  assert.ok(run('kumo', 'kuma', 1).some(e => e.actor === 0 && e.kind === 'skill' && e.hits.length === 2));
  assert.ok(run('luna', 'kuma', 1).some(e => e.actor === 0 && e.kind === 'skill' && e.hits.length === 3));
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

test('battle: rarer pets are stronger at equal stats, but not unbeatable', () => {
  const st = { stats: { sta: 14, pow: 14, spd: 14 } };
  const vs = (a, b) => (Battle.winChance({ pet: a, ...st }, { pet: b, ...st }, 400) + 1 - Battle.winChance({ pet: b, ...st }, { pet: a, ...st }, 400, 77)) / 2;
  const twoVsOne = vs('kitsu', 'mochi'), threeVsTwo = vs('luna', 'kitsu'), threeVsOne = vs('luna', 'mochi');
  assert.ok(twoVsOne > 0.6 && twoVsOne < 0.92, 'two vs one ' + twoVsOne);
  assert.ok(threeVsTwo > 0.55 && threeVsTwo < 0.85, 'three vs two ' + threeVsTwo);
  assert.ok(threeVsOne > threeVsTwo && threeVsOne < 0.97, 'three vs one ' + threeVsOne);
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
  const old = Game.addWorkout(S, { at: t0 - 1000, e: 5, effortByMin: Array(20).fill(5) }, t0 + 1000);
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
  assert.equal(S.energy, e0 + w.e, 'a retried sync pays once');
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
