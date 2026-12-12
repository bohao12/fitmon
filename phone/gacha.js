/*
 * FitMon summons (gacha). Pure rules: odds, pity, the 10x guarantee, duplicates, shards and the shard shop.
 * Functions change the save they are given; the caller saves it afterwards in one go.
 *
 *   summon(save, roster, count, rng) -> [{ id, rarity, isNew, rankUp, shards, pity }]
 *   shopBuy(save, roster, id)        -> { ok, kind: 'new' | 'rank', price } or { ok: false, reason }
 *   odds(roster)                     -> what the summon screen shows, built from the same table the roll uses
 *
 * save.owned: { petId: { sta, pow, spd, rank } }   save.gacha: { pity, shards, pulls, history }
 * rng: a function returning a number in [0, 1).
 * Works in Node (module.exports) and the browser (window.PulseGacha).
 */
(function (root) {
  'use strict';

  var COST = { 1: 100, 10: 900 };              // energy for one pull, and for ten (one free)
  var RATES = [{ rarity: 3, p: 0.05 }, { rarity: 2, p: 0.25 }, { rarity: 1, p: 0.70 }];
  var PITY = 40;                               // the 40th pull without a 3-star is a 3-star
  var MAX_RANK = 5;                            // duplicates rank a pet up to here, +1 all stats each time
  var DUP_SHARDS = { 1: 5, 2: 15, 3: 50 };     // shards for a duplicate that ranks a pet up
  var MAXED_SHARDS = { 1: 15, 2: 45, 3: 150 }; // shards for a duplicate of a pet already at max rank
  var SHOP_PRICE = { 1: 40, 2: 120, 3: 400 };  // shards to get a chosen pet, or rank one up
  var HISTORY = 30;

  // Starting stats per pet: sta, pow, spd. Rarer pets start stronger.
  var BASE = {
    mochi: [5, 4, 5], kumo: [3, 4, 7], kuma: [7, 4, 3],
    kitsu: [5, 8, 6], pistachio: [8, 5, 6],
    luna: [9, 9, 9],
    bao: [7, 3, 4], kueh: [4, 3, 7],
    yolk: [6, 4, 9], taro: [5, 10, 4], ebi: [5, 5, 9], duri: [6, 9, 4], kopi: [9, 5, 5],
    yue: [10, 8, 9]
  };

  function baseStats(id) {
    var b = BASE[id] || [4, 4, 4];
    return { sta: b[0], pow: b[1], spd: b[2], rank: 1 };
  }

  function ensure(save) {
    save.owned = save.owned || {};
    var g = save.gacha = save.gacha || {};
    if (!(g.pity >= 0)) g.pity = 0;
    if (!(g.shards >= 0)) g.shards = 0;
    if (!(g.pulls >= 0)) g.pulls = 0;
    if (!Array.isArray(g.history)) g.history = [];
    return g;
  }

  function rollRarity(rng, minRarity) {
    var r = rng(), acc = 0, rarity = 1;
    for (var i = 0; i < RATES.length; i++) {
      acc += RATES[i].p;
      if (r < acc) { rarity = RATES[i].rarity; break; }
    }
    return Math.max(rarity, minRarity || 1);
  }

  function pick(rng, list) { return list[Math.min(list.length - 1, Math.floor(rng() * list.length))]; }

  // Give a pet: new ones join at rank 1, duplicates rank up (or turn into shards at max rank).
  function grant(save, pet) {
    var g = ensure(save), own = save.owned[pet.id];
    if (!own) {
      save.owned[pet.id] = baseStats(pet.id);
      return { isNew: true, rankUp: false, shards: 0 };
    }
    if (!(own.rank >= 1)) own.rank = 1;
    if (own.rank < MAX_RANK) {
      own.rank++;
      own.sta++; own.pow++; own.spd++;
      g.shards += DUP_SHARDS[pet.rarity];
      return { isNew: false, rankUp: true, shards: DUP_SHARDS[pet.rarity] };
    }
    g.shards += MAXED_SHARDS[pet.rarity];
    return { isNew: false, rankUp: false, shards: MAXED_SHARDS[pet.rarity] };
  }

  function summon(save, roster, count, rng) {
    var g = ensure(save), out = [], highest = 0;
    for (var i = 0; i < count; i++) {
      var min = 1;
      if (g.pity + 1 >= PITY) min = 3;                               // pity
      else if (count === 10 && i === 9 && highest < 2) min = 2;      // 10x guarantee
      var rarity = rollRarity(rng, min);
      var pool = roster.filter(function (p) { return p.rarity === rarity; });
      var pet = pick(rng, pool);
      g.pity = rarity === 3 ? 0 : g.pity + 1;
      g.pulls++;
      highest = Math.max(highest, rarity);
      var res = grant(save, pet);
      var r = { id: pet.id, rarity: rarity, isNew: res.isNew, rankUp: res.rankUp, shards: res.shards, pity: g.pity };
      out.push(r);
      g.history.unshift({ id: pet.id, rarity: rarity, isNew: res.isNew });
    }
    if (g.history.length > HISTORY) g.history.length = HISTORY;
    return out;
  }

  function shopBuy(save, roster, id) {
    var g = ensure(save);
    var pet = roster.filter(function (p) { return p.id === id; })[0];
    if (!pet) return { ok: false, reason: 'unknown' };
    var own = save.owned[id];
    if (own && own.rank >= MAX_RANK) return { ok: false, reason: 'maxed' };
    var price = SHOP_PRICE[pet.rarity];
    if (g.shards < price) return { ok: false, reason: 'shards', price: price };
    g.shards -= price;
    if (own) { own.rank++; own.sta++; own.pow++; own.spd++; return { ok: true, kind: 'rank', price: price }; }
    save.owned[id] = baseStats(id);
    return { ok: true, kind: 'new', price: price };
  }

  function odds(roster) {
    return RATES.map(function (t) {
      var pets = roster.filter(function (p) { return p.rarity === t.rarity; });
      return { rarity: t.rarity, p: t.p, each: pets.length ? t.p / pets.length : 0, pets: pets.map(function (p) { return p.id; }) };
    });
  }

  // The watch's daily capsule: the pet comes from the workout's watch id, same odds as a summon.
  // Must give exactly what watch/src/common/rules.js capsulePet gives (a test checks they agree).
  // Keep in step with watch/src/common/rules.js (the watch shows the same pet the phone adds).
  var CAPSULE_PETS = [['mochi', 1], ['kumo', 1], ['kuma', 1], ['kitsu', 2], ['pistachio', 2], ['luna', 3],
    ['bao', 1], ['kueh', 1], ['yolk', 2], ['taro', 2], ['ebi', 2], ['duri', 2], ['kopi', 2], ['yue', 3]];
  // Every capsule list a watch has used, by number (the watch's QR says which). Never change an old one.
  // Pool 1 = the 14 pets (watch 0.1.7 onwards; older watches also sent kind 2 and get this list).
  var CAPSULE_POOLS = { 1: CAPSULE_PETS };
  var CAPSULE_POOL = 1;
  function capsulePet(id, poolNo) {
    var h = 0x811c9dc5, s = 'capsule:' + String(id || ''), i;
    for (i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    function next() { // mulberry32
      h = (h + 0x6d2b79f5) | 0;
      var t = Math.imul(h ^ (h >>> 15), h | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    var r = next(), rarity = r < 0.05 ? 3 : r < 0.30 ? 2 : 1;
    // A newer watch's pool this phone doesn't know yet: use the newest it knows.
    var list = CAPSULE_POOLS[poolNo] || CAPSULE_POOLS[CAPSULE_POOL];
    var pool = list.filter(function (p) { return p[1] === rarity; });
    var pet = pool[Math.min(pool.length - 1, Math.floor(next() * pool.length))];
    return { id: pet[0], rarity: rarity };
  }

  var api = {
    COST: COST, RATES: RATES, PITY: PITY, MAX_RANK: MAX_RANK, DUP_SHARDS: DUP_SHARDS, MAXED_SHARDS: MAXED_SHARDS,
    SHOP_PRICE: SHOP_PRICE, BASE: BASE, CAPSULE_PETS: CAPSULE_PETS, CAPSULE_POOLS: CAPSULE_POOLS, CAPSULE_POOL: CAPSULE_POOL,
    baseStats: baseStats, summon: summon, shopBuy: shopBuy, odds: odds, grant: grant, capsulePet: capsulePet
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PulseGacha = api;
})(this);
