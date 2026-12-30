/*
 * FitMon battle engine: a pet against a bot, decided by Stamina, Power and Speed.
 * The pets fight on their own. Pure and seeded: the same seed always gives the same fight.
 *
 *   var b = createBattle(playerSpec, botSpec, seed)   // spec: { name, pet, stats: { sta, pow, spd } }
 *   step(b)           -> one action (see the event shape in step()), or null once the fight is over
 *   simulate(a, b, seed)       -> { winner, events }
 *   winChance(a, b, n, seed)   -> share of n simulated fights the player wins (0..1)
 *
 * Stats:  Stamina -> max HP.  Power -> damage.  Speed -> acts more often, dodges and crits more.
 * Skills: every pet has its own passive, active and signature skill (SKILLS), balanced to be equally strong.
 * Fighter 0 is always the player, fighter 1 the bot.
 * Works in Node (module.exports) and the browser (window.PulseBattle).
 */
(function (root) {
  'use strict';

  var METER_MAX = 100;
  var METER_PER_ACTION = 25;
  var METER_PER_HIT = 12;
  var MAX_ACTIONS = 80;
  var SHIELD_CAP = 0.15; // a shield never holds more than this share of max HP // a fight that runs this long is decided on remaining HP

  // The bot ladder, easiest first. A new player's Tri (9/7/8) wins about 9 in 10 against b1,
  // 4 in 10 against b2 and b3, and needs roughly 12 more stat points per step after that.
  var BOTS = [
    { id: 'b1', pet: 'mochi', stats: { sta: 6, pow: 5, spd: 5 } },
    { id: 'b2', pet: 'kumo', stats: { sta: 8, pow: 7, spd: 10 } },
    { id: 'b3', pet: 'kuma', stats: { sta: 11, pow: 8, spd: 7 } },
    { id: 'b4', pet: 'kitsu', stats: { sta: 13, pow: 13, spd: 12 } },
    { id: 'b5', pet: 'pistachio', stats: { sta: 15, pow: 14, spd: 13 } },
    { id: 'b6', pet: 'luna', stats: { sta: 17, pow: 16, spd: 16 } }
  ];

  // One-time energy for beating a bot the first time: about one drill each, so a win visibly pays for training.
  // Still small next to exercise, which stays the main source of energy.
  var FIRST_WIN_ENERGY = [25, 30, 35, 40, 50, 80];

  // Every balance number lives here so tests and tuning scripts can read (or tweak) them.
  var TUNE = {
    hpBase: 74, hpPerSta: 5,
    dmgBase: 7, dmgPerPow: 0.35, dmgRoll: 0.5,      // damage x (1 +- dmgRoll)
    tempo: 60, tempoBase: 24,                        // time between actions = tempo / (tempoBase + spd)
    dodgeBase: 0.08, dodgePerSpd: 0.004, dodgeMin: 0.03, dodgeMax: 0.25,
    critBase: 0.1, critPerSpd: 0.002, critMax: 0.25
  };

  function maxHp(s) { return Math.round(TUNE.hpBase + TUNE.hpPerSta * s.sta); }
  function baseDamage(s) { return TUNE.dmgBase + TUNE.dmgPerPow * s.pow; }
  function interval(s) { return TUNE.tempo / (TUNE.tempoBase + s.spd); }
  function dodgeChance(att, def) { return clamp(TUNE.dodgeBase + TUNE.dodgePerSpd * (def.spd - att.spd), TUNE.dodgeMin, TUNE.dodgeMax); }
  function critChance(s) { return clamp(TUNE.critBase + TUNE.critPerSpd * s.spd, 0, TUNE.critMax); }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  // mulberry32: small seeded random generator; its whole state is one number, so a battle stays plain data.
  function nextRandom(b) {
    b.seed = (b.seed + 0x6d2b79f5) | 0;
    var t = b.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function cleanStats(s) {
    s = s || {};
    var out = {};
    ['sta', 'pow', 'spd'].forEach(function (k) {
      var v = Math.floor(Number(s[k]));
      out[k] = isFinite(v) ? clamp(v, 1, 999) : 1; // the save layer's range, so huge numbers can't overflow
    });
    return out;
  }

  /*
   * Every pet has one passive (always on) and one active skill (fires when its meter is full).
   * Each pet also has a third, signature skill that is always on. Every pet's set is its own, and the
   * sets are balanced to be about equally strong whatever the rarity: rarity only sets the starting
   * stats, so a well trained 1-star can beat a 3-star and every pet stays worth using. Each skill's
   * numbers come from its `v()`; its description is a template filled with them ({a}, {b}, {n}).
   */
  var SKILLS = {
    mochi: {
      passive: { id: 'bouncy', name: 'Steady Pace', desc: 'After each turn, damage rises by {a}% (up to 10 times).', v: function () { return { a: 3.5 }; } },
      active: { id: 'moonhop', name: 'Rice Ball Rush', desc: 'Deals {a}× damage, plus up to {b}× more the more HP Tri has left. Can\'t be dodged.', v: function () { return { a: 1.4, b: 0.8 }; } },
      third: { id: 'secondlap', name: 'Second Lap', desc: 'Once per battle, a hit that would knock Tri out leaves it at 1 HP instead.', v: function () { return {}; } }
    },
    kumo: {
      passive: { id: 'headstart', name: 'Head Start', desc: 'Starts every battle with the skill meter {a}% full.', v: function () { return { a: 50 }; } },
      active: { id: 'blitz', name: 'Pearl Pop', desc: 'Fires {n} pearls for 0.75× damage each.', v: function () { return { n: 4 }; } },
      third: { id: 'sugarhigh', name: 'Sugar High', desc: 'Each pearl that hits adds 10 points to the skill meter.', v: function () { return {}; } }
    },
    kuma: {
      passive: { id: 'thickfur', name: 'Thick Crust', desc: 'Takes {a}% less damage.', v: function () { return { a: 5 }; } },
      active: { id: 'honeyslam', name: 'Butter Slam', desc: 'Deals 1.2× damage plus a heavy extra slam, then heals a little. Can\'t be dodged.', v: function () { return { a: 8 }; } },
      third: { id: 'toastywall', name: 'Toasty Wall', desc: 'The first hit Loaf takes in each battle does no damage.', v: function () { return {}; } }
    },
    bao: {
      passive: { id: 'deepbreath', name: 'Deep Breath', desc: 'Every third normal attack heals a little HP.', v: function () { return { a: 2 }; } },
      active: { id: 'steamblanket', name: 'Steam Blanket', desc: 'Deals 1.2× damage, then gains a steam shield. Can\'t be dodged.', v: function () { return { a: 10 }; } },
      third: { id: 'steamvent', name: 'Steam Vent', desc: 'When its steam shield breaks, it bursts for 0.8× damage on the attacker.', v: function () { return {}; } }
    },
    kueh: {
      passive: { id: 'splittime', name: 'Split Time', desc: 'Every third turn adds {a} points to the skill meter.', v: function () { return { a: 30 }; } },
      active: { id: 'layerdash', name: 'Layer Dash', desc: 'Strikes {n} times for 0.65× damage each. Can\'t be dodged.', v: function () { return { n: 4 }; } },
      third: { id: 'negativesplit', name: 'Negative Split', desc: 'Every third turn, Kueh\'s next turn also comes 30% sooner.', v: function () { return {}; } }
    },
    kitsu: {
      passive: { id: 'sly', name: 'Ninja Focus', desc: '+{a}% critical hit chance, and critical hits deal 1.7× instead of 1.5×.', v: function () { return { a: 8 }; } },
      active: { id: 'emberfeint', name: 'Pod Feint', desc: 'Deals {a}× damage and the foe loses its next turn. Can\'t be dodged.', v: function () { return { a: 1.4 }; } },
      third: { id: 'shadowstep', name: 'Shadow Step', desc: 'After a critical hit, gets a 25% dodge bonus against the next attack.', v: function () { return {}; } }
    },
    pistachio: {
      passive: { id: 'regen', name: 'Cool Down', desc: 'Heals a little HP after each of its turns.', v: function () { return { a: 0.8 }; } },
      active: { id: 'mistbreath', name: 'Brain Freeze', desc: 'Deals {a}× damage, then heals a little. Can\'t be dodged.', v: function () { return { a: 1.7 }; } },
      third: { id: 'brainchill', name: 'Brain Chill', desc: 'Brain Freeze also slows the foe\'s next turn.', v: function () { return {}; } }
    },
    yolk: {
      passive: { id: 'earlybird', name: 'Early Bird', desc: 'Its first normal attack adds {a} points to the skill meter.', v: function () { return { a: 40 }; } },
      active: { id: 'sunrise', name: 'Sunrise Sprint', desc: 'Deals {a}× damage and takes its next turn sooner. Can\'t be dodged.', v: function () { return { a: 2.0 }; } },
      third: { id: 'sunbeam', name: 'Sunbeam', desc: 'Each Sunrise Sprint raises Sunny\'s damage by 5% for the rest of the battle (up to 25%).', v: function () { return {}; } }
    },
    taro: {
      passive: { id: 'quietstrength', name: 'Quiet Strength', desc: 'Each hit taken stores 1 stack (up to {n}). Each stack adds 0.25× damage to Taro Toss.', v: function () { return { n: 3 }; } },
      active: { id: 'tarotoss', name: 'Taro Toss', desc: 'Deals {a}× damage plus the stored strength. Can\'t be dodged.', v: function () { return { a: 2.0 }; } },
      third: { id: 'unshakable', name: 'Unshakable', desc: 'Each stored stack also cuts damage taken by 4%.', v: function () { return {}; } }
    },
    ebi: {
      passive: { id: 'springtail', name: 'Spring Tail', desc: 'Dodging an attack adds {a} points to the skill meter.', v: function () { return { a: 30 }; } },
      active: { id: 'hurdlehop', name: 'Hurdle Hop', desc: 'Deals {a}× damage, then gets a 25% dodge bonus against the next attack. Can\'t be dodged.', v: function () { return { a: 2.4 }; } },
      third: { id: 'tailcounter', name: 'Tail Counter', desc: 'After dodging an attack, flicks back for 0.6× damage.', v: function () { return {}; } }
    },
    duri: {
      passive: { id: 'spikyguard', name: 'Spiky Guard', desc: 'Returns {a}% of the damage it takes to the attacker.', v: function () { return { a: 10 }; } },
      active: { id: 'goldengloves', name: 'Golden Gloves', desc: 'Two punches of {a}× damage. The second adds half the damage Duri has returned since its last Golden Gloves. Can\'t be dodged.', v: function () { return { a: 1.05 }; } },
      third: { id: 'thornburst', name: 'Thorn Burst', desc: 'Below 40% HP, Spiky Guard returns twice as much.', v: function () { return {}; } }
    },
    kopi: {
      passive: { id: 'secondwind', name: 'Second Wind', desc: 'The first time Kopi drops below half HP, it heals {a}% of max HP.', v: function () { return { a: 13 }; } },
      active: { id: 'kopikick', name: 'Kopi Kick', desc: 'Deals {a}× damage, and Kopi\'s next two turns come faster. Can\'t be dodged.', v: function () { return { a: 1.4 }; } },
      third: { id: 'refill', name: 'Refill', desc: 'Second Wind works again below a quarter of HP.', v: function () { return {}; } }
    },
    luna: {
      passive: { id: 'starlight', name: 'Sugar Rush', desc: 'Once per battle, below 30% HP: heals {a}% of max HP and fills the skill meter.', v: function () { return { a: 15 }; } },
      active: { id: 'shootingstar', name: 'Double Dip', desc: 'Tang strikes for {a}× damage, then Pip follows for 0.95×. With a shield up, Pip also adds 10 points to the skill meter. Can\'t be dodged.', v: function () { return { a: 0.95 }; } },
      third: { id: 'twinbond', name: 'Twin Bond', desc: 'Sugar Rush also gives a shield worth 10% of max HP.', v: function () { return {}; } }
    },
    yue: {
      passive: { id: 'moonphase', name: 'Moon Phase', desc: 'Odd turns give a small shield; even turns add {b} points to the skill meter.', v: function () { return { a: 2, b: 8 }; } },
      active: { id: 'lunarwaltz', name: 'Lunar Waltz', desc: 'Deals {a}× damage and heals 30% of the damage dealt. Can\'t be dodged.', v: function () { return { a: 1.7 }; } },
      third: { id: 'fullmoon', name: 'Full Moon', desc: 'Every sixth turn heals a little HP.', v: function () { return {}; } }
    }
  };
  var NO_SKILLS = { passive: { id: '', name: '', desc: '', v: function () { return {}; } }, active: { id: 'basic', name: 'Power Hit', desc: 'Deals 2× damage. Can\'t be dodged.', v: function () { return {}; } } };
  function fillDesc(d, v) { return String(d).replace(/\{(\w+)\}/g, function (m, k) { return v[k] != null ? v[k] : m; }); }
  // A pet's skills with their numbers and filled-in descriptions.
  function skillsOf(pet) {
    var sk = Object.prototype.hasOwnProperty.call(SKILLS, pet) ? SKILLS[pet] : NO_SKILLS;
    function one(x) { var v = x.v(); return { id: x.id, name: x.name, desc: fillDesc(x.desc, v), v: v }; }
    return { passive: one(sk.passive), active: one(sk.active), third: sk.third ? one(sk.third) : null };
  }

  function fighter(spec) {
    var stats = cleanStats(spec.stats);
    var hp = maxHp(stats), sk = skillsOf(spec.pet);
    return {
      name: spec.name || '', pet: spec.pet, stats: stats, hp: hp, maxHp: hp, next: interval(stats),
      passive: sk.passive.id, active: sk.active.id, activeName: sk.active.name, passiveName: sk.passive.name,
      pv: sk.passive.v, av: sk.active.v, // this fighter's skill numbers
      meter: sk.passive.id === 'headstart' ? sk.passive.v.a : 0,
      pace: 0,     // Steady Pace stacks
      third: sk.third ? sk.third.id : '', thirdName: sk.third ? sk.third.name : '',
      lapUsed: false, wall: !!(sk.third && sk.third.id === 'toastywall'), sun: 0, winds: 0,
      stunImmune: false, earlyDone: false, breaths: 0, reflected: 0,
      stunned: false, starUsed: false,
      shield: 0,   // HP of damage blocked before HP is lost (Steam Blanket, Moon Phase)
      count: 0,    // own actions so far (Split Time, Moon Phase) / normal attacks (Deep Breath)
      stored: 0,   // Quiet Strength stacks
      hop: false,  // Hurdle Hop: dodge bonus against the next attack
      fast: 0      // Kopi Kick: faster actions left
    };
  }

  // opts.manual: the player's skill fires only after fireSkill(b) (semi-auto). The bot always fires its own.
  function createBattle(playerSpec, botSpec, seed, opts) {
    var b = {
      manual: !!(opts && opts.manual),
      fire: false,
      f: [fighter(playerSpec), fighter(botSpec)],
      seed: (seed == null ? Date.now() : seed) | 0,
      actions: 0,
      over: false,
      winner: -1
    };
    // The bot starts a beat later so the player usually opens the fight on equal speed.
    b.f[1].next += 0.01;
    return b;
  }

  function sideOf(b, F) { return F === b.f[0] ? 0 : 1; }
  // Repeated heals and shields are worked out from this, not max HP alone, so a pet that trained only
  // Stamina can't become unbeatable: it still needs damage to win.
  function sustain(F) { return Math.min(F.maxHp, 12 * baseDamage(F.stats)); }
  function addShield(F, amount) { F.shield = Math.min(Math.round(F.maxHp * SHIELD_CAP), F.shield + Math.max(0, Math.round(amount))); }
  function note(b, F, name, type, amount) {
    var e = { type: type || 'skill', side: sideOf(b, F), name: name || '', amount: amount || 0 };
    b.ev.effects.push(e);
    if (name) b.ev.passive = { side: e.side, name: name };
  }
  function heal(F, share, base) {
    var before = F.hp;
    F.hp = Math.min(F.maxHp, F.hp + Math.round((base == null ? F.maxHp : base) * share));
    return F.hp - before;
  }
  function healNote(b, F, share, base, name) {
    var got = heal(F, share, base);
    b.ev.healed[sideOf(b, F)] += got;
    if (name) note(b, F, name, 'heal', got);
    return got;
  }
  // Emergency effects run right after each hit, so a multi-hit attack can't skip them.
  function thresholds(b, F) {
    if (F.hp <= 0) return;
    if (F.passive === 'secondwind' && ((F.winds === 0 && F.hp < F.maxHp * 0.5) || (F.winds === 1 && F.third === 'refill' && F.hp < F.maxHp * 0.25))) {
      F.winds++;
      healNote(b, F, F.pv.a / 100, null, F.winds === 1 ? F.passiveName : F.thirdName);
    }
    if (F.passive === 'starlight' && !F.starUsed && F.hp < F.maxHp * 0.3) {
      F.starUsed = true;
      healNote(b, F, F.pv.a / 100, null, F.passiveName);
      F.meter = METER_MAX;
      if (F.third === 'twinbond') addShield(F, F.maxHp * 0.1);
    }
  }
  // Damage to F after its shield; never more than the HP it has. nonlethal: leaves at least 1 HP
  // (returned damage, so counters can't win a fight or bounce forever). Returns { dmg, blocked }.
  function hurt(b, F, amount, nonlethal) {
    amount = Math.max(0, Math.round(amount));
    var blocked = Math.min(F.shield, amount);
    F.shield -= blocked;
    var dmg = amount - blocked;
    if (!nonlethal && F.third === 'secondlap' && !F.lapUsed && dmg >= F.hp) { F.lapUsed = true; dmg = F.hp - 1; note(b, F, F.thirdName, 'save'); }
    if (nonlethal) dmg = Math.min(dmg, Math.max(0, F.hp - 1));
    dmg = Math.min(dmg, F.hp);
    F.hp -= dmg;
    thresholds(b, F);
    return { dmg: dmg, blocked: blocked };
  }
  function counter(b, F, amount, name) {
    if (F.hp <= 1 || amount <= 0) return 0;
    var r = hurt(b, F, amount, true);
    b.ev.effects.push({ type: 'counter', side: sideOf(b, F), name: name || '', amount: r.dmg, blocked: r.blocked });
    return r.dmg;
  }

  // One strike from A to T. Returns { dodged, crit, dmg, blocked }; dmg is the HP T really lost.
  // flat: extra damage before T's defences (Butter Slam's share of max HP, Golden Gloves' payback).
  function strike(b, A, T, mult, canDodge, flat) {
    var dodge = dodgeChance(A.stats, T.stats) + (T.hop ? 0.25 : 0);
    if (canDodge) T.hop = false;
    if (canDodge && nextRandom(b) < dodge) {
      if (T.passive === 'springtail') T.meter = Math.min(METER_MAX, T.meter + T.pv.a);
      if (T.third === 'tailcounter') counter(b, A, baseDamage(T.stats) * 0.6, T.thirdName);
      return { dodged: true, crit: false, dmg: 0, blocked: 0 };
    }
    var roll = 1 - TUNE.dmgRoll + 2 * TUNE.dmgRoll * nextRandom(b);
    var sly = A.passive === 'sly';
    var crit = nextRandom(b) < critChance(A.stats) + (sly ? A.pv.a / 100 : 0);
    var pace = (A.passive === 'bouncy' ? 1 + A.pace * A.pv.a / 100 : 1) * (1 + A.sun);
    var guard = (T.passive === 'thickfur' ? 1 - T.pv.a / 100 : 1) * (T.third === 'unshakable' ? 1 - 0.04 * T.stored : 1);
    var raw = Math.max(1, Math.round((baseDamage(A.stats) * roll * mult * pace * (crit ? (sly ? 1.7 : 1.5) : 1) + (flat || 0)) * guard));
    if (T.wall) { T.wall = false; note(b, T, T.thirdName, 'block', raw); return { dodged: false, crit: crit, dmg: 0, blocked: raw }; }
    var had = T.shield > 0;
    var r = hurt(b, T, raw, false);
    if (had && T.shield <= 0 && T.third === 'steamvent') counter(b, A, baseDamage(T.stats) * 0.8, T.thirdName);
    if (crit && A.third === 'shadowstep') A.hop = true;
    T.meter = Math.min(METER_MAX, T.meter + METER_PER_HIT);
    if (T.passive === 'quietstrength' && r.dmg > 0) T.stored = Math.min(T.pv.n, T.stored + 1);
    if (T.passive === 'spikyguard' && r.dmg > 0) {
      var back = r.dmg * T.pv.a / 100 * (T.third === 'thornburst' && T.hp < T.maxHp * 0.4 ? 2 : 1);
      T.reflected += counter(b, A, Math.max(1, back), T.passiveName);
    }
    return { dodged: false, crit: crit, dmg: r.dmg, blocked: r.blocked };
  }

  function useActive(b, A, T, hits) {
    var i, p, v = A.av;
    switch (A.active) {
      case 'moonhop': hits.push(strike(b, A, T, v.a + v.b * A.hp / A.maxHp, false)); return;
      case 'blitz':
        for (i = 0; i < v.n && T.hp > 0; i++) {
          p = strike(b, A, T, 0.75, true); hits.push(p);
          if (A.third === 'sugarhigh' && !p.dodged) A.meter = Math.min(METER_MAX, A.meter + 10);
        }
        return;
      case 'honeyslam': hits.push(strike(b, A, T, 1.2, false, sustain(A) * v.a / 100)); healNote(b, A, 0.05, sustain(A)); return;
      case 'emberfeint':
        hits.push(strike(b, A, T, v.a, false));
        // A fighter that just lost a turn can't be stunned again until it has acted.
        if (T.hp > 0 && !T.stunImmune) T.stunned = true;
        return;
      case 'mistbreath': hits.push(strike(b, A, T, v.a, false)); if (A.third === 'brainchill') T.next += interval(T.stats) * 0.4; healNote(b, A, 0.06, sustain(A)); return;
      case 'shootingstar':
        hits.push(strike(b, A, T, v.a, false));
        if (T.hp > 0) { var shielded = A.shield > 0; hits.push(strike(b, A, T, 0.95, false)); if (shielded) A.meter = Math.min(METER_MAX, A.meter + 10); }
        return;
      case 'steamblanket': hits.push(strike(b, A, T, 1.2, false)); addShield(A, sustain(A) * v.a / 100); return;
      case 'layerdash': for (i = 0; i < v.n && T.hp > 0; i++) hits.push(strike(b, A, T, 0.65, false)); return;
      case 'sunrise': hits.push(strike(b, A, T, v.a, false)); A.next -= interval(A.stats) * 0.5; return;
      case 'tarotoss': hits.push(strike(b, A, T, v.a + 0.25 * A.stored, false)); A.stored = 0; return;
      case 'hurdlehop': hits.push(strike(b, A, T, v.a, false)); A.hop = true; return;
      case 'goldengloves':
        hits.push(strike(b, A, T, v.a, false));
        if (T.hp > 0) hits.push(strike(b, A, T, v.a, false, Math.min(A.reflected * 0.5, baseDamage(A.stats) * 0.6)));
        A.reflected = 0;
        return;
      case 'kopikick': hits.push(strike(b, A, T, v.a, false)); A.fast = 2; return;
      case 'lunarwaltz': p = strike(b, A, T, v.a, false); hits.push(p); healNote(b, A, p.dmg * 0.3 / A.maxHp); return;
      default: hits.push(strike(b, A, T, 2, false)); return;
    }
  }

  /*
   * One action. auto: the player's skill fires as soon as it is ready (Auto, Skip, simulations), checked
   * after start-of-turn effects so all modes play the same fight. Returns:
   * { actor, target, kind: 'attack' | 'skill' | 'stunned', skill, skillId, hits: [{ dodged, crit, dmg, blocked }],
   *   dmg (total HP lost), dodged (every strike missed), crit (any strike), heal: [p, b] (HP healed),
   *   passive: { side, name } (the last named effect), effects: [{ type, side, name, amount }],
   *   hp: [p, b], meter: [p, b], shield: [p, b], over, winner, timeout }
   */
  function step(b, auto) {
    if (b.over) return null;
    var actor = b.f[0].next <= b.f[1].next ? 0 : 1;
    var target = 1 - actor;
    var A = b.f[actor], T = b.f[target];
    var hits = [], kind, skill = '';
    b.ev = { effects: [], healed: [0, 0], passive: null };

    if (!A.stunned) {
      A.count++;
      if (A.passive === 'splittime' && A.count % 3 === 0) {
        A.meter = Math.min(METER_MAX, A.meter + A.pv.a);
        if (A.third === 'negativesplit') A.next -= interval(A.stats) * 0.3;
      }
      if (A.passive === 'moonphase') {
        if (A.count % 2) addShield(A, sustain(A) * A.pv.a / 100);
        else A.meter = Math.min(METER_MAX, A.meter + A.pv.b);
      }
    }
    if (A.stunned) {
      A.stunned = false;
      A.stunImmune = true;
      kind = 'stunned';
    } else if (A.meter >= METER_MAX && (actor === 1 || !b.manual || auto || b.fire)) {
      A.meter = 0;
      if (actor === 0) b.fire = false;
      kind = 'skill';
      skill = A.activeName;
      useActive(b, A, T, hits);
      if (A.third === 'sunbeam') A.sun = Math.min(0.25, A.sun + 0.05);
    } else {
      A.meter = Math.min(METER_MAX, A.meter + METER_PER_ACTION);
      kind = 'attack';
      hits.push(strike(b, A, T, 1, true));
      if (A.passive === 'earlybird' && !A.earlyDone) { A.earlyDone = true; A.meter = Math.min(METER_MAX, A.meter + A.pv.a); }
      if (A.passive === 'deepbreath' && ++A.breaths % 3 === 0 && A.hp > 0) healNote(b, A, A.pv.a / 100, sustain(A));
    }

    if (kind !== 'stunned' && A.hp > 0) {
      A.stunImmune = false;
      if (A.passive === 'regen') healNote(b, A, A.pv.a / 100, sustain(A));
      if (A.passive === 'bouncy' && A.pace < 10) A.pace++;
      if (A.third === 'fullmoon' && A.count % 6 === 0) healNote(b, A, 0.06, sustain(A), A.thirdName);
    }

    var fast = A.fast > 0;
    A.next += interval(A.stats) * (fast ? 0.75 : 1);
    if (fast) A.fast--;
    b.actions++;

    var timeout = false;
    if (T.hp <= 0) { b.over = true; b.winner = actor; }
    else if (b.actions >= MAX_ACTIONS) {
      // Decide on the share of HP left; an exact tie goes to the player.
      timeout = true;
      b.over = true;
      b.winner = b.f[0].hp / b.f[0].maxHp >= b.f[1].hp / b.f[1].maxHp ? 0 : 1;
    }

    var dmg = 0, crit = false, dodged = hits.length > 0;
    hits.forEach(function (h) { dmg += h.dmg; crit = crit || h.crit; dodged = dodged && h.dodged; });
    return {
      actor: actor, target: target, kind: kind, skill: skill, skillId: kind === 'skill' ? A.active : '', hits: hits, dmg: dmg, dodged: dodged, crit: crit,
      heal: b.ev.healed, passive: b.ev.passive, effects: b.ev.effects,
      hp: [b.f[0].hp, b.f[1].hp], meter: [b.f[0].meter, b.f[1].meter], shield: [b.f[0].shield, b.f[1].shield],
      over: b.over, winner: b.winner, timeout: timeout
    };
  }

  // Points a passive will add at the start of this fighter's next turn (the same rules as in step).
  function nextBonus(F) {
    var turn = F.count + 1;
    if (F.stunned) return 0;
    return F.passive === 'splittime' && turn % 3 === 0 ? F.pv.a : F.passive === 'moonphase' && turn % 2 === 0 ? F.pv.b : 0;
  }
  // Semi-auto: the player taps to fire their skill once the meter is full, or will be when their turn comes.
  function skillReady(b) { return !b.over && b.f[0].meter + nextBonus(b.f[0]) >= METER_MAX; }
  function fireSkill(b) {
    if (!skillReady(b) || b.fire) return false;
    b.fire = true;
    return true;
  }
  // Finish a battle with the player's skill fired as soon as it is ready (used for Skip and tests).
  function runToEnd(b) {
    var events = [];
    while (!b.over) events.push(step(b, true));
    return events;
  }

  function simulate(playerSpec, botSpec, seed) {
    var b = createBattle(playerSpec, botSpec, seed), events = [], e;
    while (!b.over) {
      e = step(b);
      events.push(e);
    }
    return { winner: b.winner, events: events };
  }

  function winChance(playerSpec, botSpec, n, seed) {
    n = Math.max(1, Math.min(5000, Math.floor(Number(n)) || 200));
    seed = seed == null ? 1 : seed;
    var wins = 0;
    for (var i = 0; i < n; i++) if (simulate(playerSpec, botSpec, seed + i * 7919).winner === 0) wins++;
    return wins / n;
  }

  function power(stats) { var s = cleanStats(stats); return s.sta + s.pow + s.spd; }

  var api = {
    TUNE: TUNE, SKILLS: SKILLS, skillsOf: skillsOf, NO_SKILLS: NO_SKILLS, BOTS: BOTS, FIRST_WIN_ENERGY: FIRST_WIN_ENERGY, METER_MAX: METER_MAX, MAX_ACTIONS: MAX_ACTIONS,
    createBattle: createBattle, step: step, simulate: simulate, winChance: winChance,
    skillReady: skillReady, fireSkill: fireSkill, runToEnd: runToEnd,
    maxHp: maxHp, power: power
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PulseBattle = api;
})(this);
