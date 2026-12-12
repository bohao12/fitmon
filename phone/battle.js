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
  var MAX_ACTIONS = 80; // a fight that runs this long is decided on remaining HP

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
      out[k] = isFinite(v) && v > 0 ? v : 1;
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
      passive: { id: 'bouncy', name: 'Steady Pace', desc: 'Every action adds +{a}% damage, building up to 10 times.', v: function () { return { a: 3.5 }; } },
      active: { id: 'moonhop', name: 'Rice Ball Rush', desc: '{a}x damage that can\'t be dodged, plus up to {b}x more the healthier Tri is.', v: function () { return { a: 1.4, b: 0.8 }; } },
      third: { id: 'secondlap', name: 'Second Lap', desc: 'Once per battle, a hit that would knock Tri out leaves it at 1 HP instead.', v: function () { return {}; } }
    },
    kumo: {
      passive: { id: 'headstart', name: 'Head Start', desc: 'Starts every battle with the skill meter {a}% full.', v: function () { return { a: 50 }; } },
      active: { id: 'blitz', name: 'Pearl Pop', desc: '{n} quick pearl shots of 0.7x damage each.', v: function () { return { n: 4 }; } },
      third: { id: 'sugarhigh', name: 'Sugar High', desc: 'Each pearl shot that lands refills 10 of the skill meter.', v: function () { return {}; } }
    },
    kuma: {
      passive: { id: 'thickfur', name: 'Thick Crust', desc: 'Takes {a}% less damage.', v: function () { return { a: 5 }; } },
      active: { id: 'honeyslam', name: 'Butter Slam', desc: '1.2x damage that can\'t be dodged plus {a}% of Loaf\'s max HP, then heals 5% HP.', v: function () { return { a: 6 }; } },
      third: { id: 'toastywall', name: 'Toasty Wall', desc: 'The first hit Loaf takes in each battle does no damage.', v: function () { return {}; } }
    },
    bao: {
      passive: { id: 'deepbreath', name: 'Deep Breath', desc: 'Every third normal attack heals {a}% HP.', v: function () { return { a: 2 }; } },
      active: { id: 'steamblanket', name: 'Steam Blanket', desc: '1.2x damage that can\'t be dodged, then a steam shield that blocks {a}% of max HP.', v: function () { return { a: 10 }; } },
      third: { id: 'steamvent', name: 'Steam Vent', desc: 'When its steam shield breaks, it bursts for 0.8x damage on the attacker.', v: function () { return {}; } }
    },
    kueh: {
      passive: { id: 'splittime', name: 'Split Time', desc: 'Every third action adds {a} to the skill meter.', v: function () { return { a: 30 }; } },
      active: { id: 'layerdash', name: 'Layer Dash', desc: '{n} quick strikes of 0.65x damage that can\'t be dodged.', v: function () { return { n: 4 }; } },
      third: { id: 'negativesplit', name: 'Negative Split', desc: 'Whenever Split Time fills the meter, Kueh also acts sooner.', v: function () { return {}; } }
    },
    kitsu: {
      passive: { id: 'sly', name: 'Ninja Focus', desc: '+{a}% critical chance; critical hits deal 1.7x instead of 1.5x.', v: function () { return { a: 6 }; } },
      active: { id: 'emberfeint', name: 'Pod Feint', desc: '{a}x damage that can\'t be dodged, and the foe loses its next turn.', v: function () { return { a: 1.4 }; } },
      third: { id: 'shadowstep', name: 'Shadow Step', desc: 'After a critical hit, +25% chance to dodge the next attack.', v: function () { return {}; } }
    },
    pistachio: {
      passive: { id: 'regen', name: 'Cool Down', desc: 'Heals {a}% HP after each of its own actions.', v: function () { return { a: 0.8 }; } },
      active: { id: 'mistbreath', name: 'Brain Freeze', desc: '{a}x damage that can\'t be dodged, then heals 6% HP.', v: function () { return { a: 1.7 }; } },
      third: { id: 'brainchill', name: 'Brain Chill', desc: 'Brain Freeze also slows the foe\'s next action.', v: function () { return {}; } }
    },
    yolk: {
      passive: { id: 'earlybird', name: 'Early Bird', desc: 'Starts every battle with the skill meter {a}% full.', v: function () { return { a: 40 }; } },
      active: { id: 'sunrise', name: 'Sunrise Sprint', desc: '{a}x damage that can\'t be dodged, and acts again sooner.', v: function () { return { a: 1.9 }; } },
      third: { id: 'sunbeam', name: 'Sunbeam', desc: 'Every skill use adds +10% damage for the rest of the battle.', v: function () { return {}; } }
    },
    taro: {
      passive: { id: 'quietstrength', name: 'Quiet Strength', desc: 'Each hit taken stores strength (up to {n}): +0.25x on the next skill each.', v: function () { return { n: 3 }; } },
      active: { id: 'tarotoss', name: 'Taro Toss', desc: '{a}x damage that can\'t be dodged, plus stored strength.', v: function () { return { a: 2.0 }; } },
      third: { id: 'unshakable', name: 'Unshakable', desc: 'Each stack of stored strength also cuts damage taken by 4%.', v: function () { return {}; } }
    },
    ebi: {
      passive: { id: 'springtail', name: 'Spring Tail', desc: 'Dodging an attack adds {a} to the skill meter.', v: function () { return { a: 30 }; } },
      active: { id: 'hurdlehop', name: 'Hurdle Hop', desc: '{a}x damage that can\'t be dodged; +25% chance to dodge the next attack.', v: function () { return { a: 2.4 }; } },
      third: { id: 'tailcounter', name: 'Tail Counter', desc: 'After dodging an attack, flicks back for 0.6x damage.', v: function () { return {}; } }
    },
    duri: {
      passive: { id: 'spikyguard', name: 'Spiky Guard', desc: 'Returns {a}% of the damage it takes to the attacker.', v: function () { return { a: 12 }; } },
      active: { id: 'goldengloves', name: 'Golden Gloves', desc: 'Two heavy punches of {a}x damage that can\'t be dodged.', v: function () { return { a: 1.15 }; } },
      third: { id: 'thornburst', name: 'Thorn Burst', desc: 'Below 40% HP, Spiky Guard returns twice as much.', v: function () { return {}; } }
    },
    kopi: {
      passive: { id: 'secondwind', name: 'Second Wind', desc: 'Once per battle, when dropping below half HP: heals {a}% HP.', v: function () { return { a: 12 }; } },
      active: { id: 'kopikick', name: 'Kopi Kick', desc: '{a}x damage that can\'t be dodged, and its next two actions come faster.', v: function () { return { a: 1.35 }; } },
      third: { id: 'refill', name: 'Refill', desc: 'Second Wind can happen twice (the second time below a quarter of HP).', v: function () { return {}; } }
    },
    luna: {
      passive: { id: 'starlight', name: 'Sugar Rush', desc: 'Once per battle, below 30% HP: heals {a}% HP and fills the skill meter.', v: function () { return { a: 15 }; } },
      active: { id: 'shootingstar', name: 'Hawthorn Barrage', desc: 'Three candied strikes of {a}x damage that can\'t be dodged.', v: function () { return { a: 0.65 }; } },
      third: { id: 'twinbond', name: 'Twin Bond', desc: 'Sugar Rush also gives a shield of 10% of max HP.', v: function () { return {}; } }
    },
    yue: {
      passive: { id: 'moonphase', name: 'Moon Phase', desc: 'Before each of its actions, alternately gains a {a}% HP shield or {b} skill meter.', v: function () { return { a: 2, b: 8 }; } },
      active: { id: 'lunarwaltz', name: 'Lunar Waltz', desc: '{a}x damage that can\'t be dodged, healing 30% of the damage dealt.', v: function () { return { a: 1.7 }; } },
      third: { id: 'fullmoon', name: 'Full Moon', desc: 'Every sixth action heals 6% HP.', v: function () { return {}; } }
    }
  };
  var NO_SKILLS = { passive: { id: '', name: '', desc: '', v: function () { return {}; } }, active: { id: 'basic', name: 'Power Hit', desc: '2x damage that can\'t be dodged.', v: function () { return {}; } } };
  function fillDesc(d, v) { return String(d).replace(/\{(\w+)\}/g, function (m, k) { return v[k] != null ? v[k] : m; }); }
  // A pet's skills with their numbers and filled-in descriptions.
  function skillsOf(pet) {
    var sk = SKILLS[pet] || NO_SKILLS;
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
      meter: sk.passive.id === 'headstart' || sk.passive.id === 'earlybird' ? sk.passive.v.a : 0,
      pace: 0,     // Steady Pace stacks
      third: sk.third ? sk.third.id : '', thirdName: sk.third ? sk.third.name : '',
      lapUsed: false, wall: !!(sk.third && sk.third.id === 'toastywall'), sun: 0, winds: 0, moons: 0,
      stunned: false, starUsed: false,
      shield: 0,   // HP of damage blocked before HP is lost (Steam Blanket, Moon Phase)
      count: 0,    // own actions so far (Split Time, Moon Phase) / normal attacks (Deep Breath)
      stored: 0,   // Quiet Strength stacks
      hop: false,  // Hurdle Hop: dodge bonus against the next attack
      fast: 0,     // Kopi Kick: faster actions left
      windUsed: false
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

  // One strike from A to T. Returns { dodged, crit, dmg }.
  // flat: extra damage on top (Butter Slam's share of max HP).
  function strike(b, A, T, mult, canDodge, flat) {
    var dodge = dodgeChance(A.stats, T.stats) + (T.hop ? 0.25 : 0);
    if (canDodge) T.hop = false;
    if (canDodge && nextRandom(b) < dodge) {
      if (T.passive === 'springtail') T.meter = Math.min(METER_MAX, T.meter + T.pv.a);
      if (T.third === 'tailcounter' && A.hp > 1) { A.hp = Math.max(1, A.hp - Math.max(1, Math.round(baseDamage(T.stats) * 0.6))); b.note = { side: T === b.f[0] ? 0 : 1, name: T.thirdName }; }
      return { dodged: true, crit: false, dmg: 0 };
    }
    var roll = 1 - TUNE.dmgRoll + 2 * TUNE.dmgRoll * nextRandom(b);
    var sly = A.passive === 'sly';
    var crit = nextRandom(b) < critChance(A.stats) + (sly ? A.pv.a / 100 : 0);
    var pace = (A.passive === 'bouncy' ? 1 + A.pace * A.pv.a / 100 : 1) * (1 + A.sun) * (T.third === 'unshakable' ? 1 - 0.04 * T.stored : 1);
    var dmg = baseDamage(A.stats) * roll * mult * pace * (crit ? (sly ? 1.7 : 1.5) : 1) * (T.passive === 'thickfur' ? 1 - T.pv.a / 100 : 1) + (flat || 0);
    dmg = Math.max(1, Math.round(dmg));
    var blocked = Math.min(T.shield, dmg), had = T.shield > 0;
    if (T.wall) { blocked = dmg; T.wall = false; b.note = { side: T === b.f[0] ? 0 : 1, name: T.thirdName }; }
    else T.shield -= blocked;
    dmg -= blocked;
    if (had && T.shield <= 0 && T.third === 'steamvent' && A.hp > 1) A.hp = Math.max(1, A.hp - Math.max(1, Math.round(baseDamage(T.stats) * 0.8)));
    if (T.third === 'secondlap' && !T.lapUsed && dmg >= T.hp) { T.lapUsed = true; dmg = T.hp - 1; b.note = { side: T === b.f[0] ? 0 : 1, name: T.thirdName }; }
    T.hp = Math.max(0, T.hp - dmg);
    if (crit && A.third === 'shadowstep') A.hop = true;
    T.meter = Math.min(METER_MAX, T.meter + METER_PER_HIT);
    if (T.passive === 'quietstrength' && dmg > 0) T.stored = Math.min(T.pv.n, T.stored + 1);
    // Spiky Guard hurts the attacker back, but never knocks it out.
    if (T.passive === 'spikyguard' && dmg > 0 && A.hp > 1) A.hp = Math.max(1, A.hp - Math.max(1, Math.round(dmg * T.pv.a / 100 * (T.third === 'thornburst' && T.hp < T.maxHp * 0.4 ? 2 : 1))));
    return { dodged: false, crit: crit, dmg: dmg, blocked: blocked };
  }

  function heal(F, share) {
    var before = F.hp;
    F.hp = Math.min(F.maxHp, F.hp + Math.round(F.maxHp * share));
    return F.hp - before;
  }

  function useActive(b, A, T, hits) {
    var i;
    var v = A.av;
    switch (A.active) {
      case 'moonhop': hits.push(strike(b, A, T, v.a + v.b * A.hp / A.maxHp, false)); return 0;
      case 'blitz':
        for (i = 0; i < v.n && T.hp > 0; i++) {
          var p = strike(b, A, T, 0.7, true); hits.push(p);
          if (A.third === 'sugarhigh' && !p.dodged) A.meter = Math.min(METER_MAX, A.meter + 10);
        }
        return 0;
      case 'honeyslam': hits.push(strike(b, A, T, 1.2, false, A.maxHp * v.a / 100)); return heal(A, 0.05);
      case 'emberfeint': hits.push(strike(b, A, T, v.a, false)); T.stunned = true; return 0;
      case 'mistbreath': hits.push(strike(b, A, T, v.a, false)); if (A.third === 'brainchill') T.next += interval(T.stats) * 0.4; return heal(A, 0.06);
      case 'shootingstar': for (i = 0; i < 3 && T.hp > 0; i++) hits.push(strike(b, A, T, v.a, false)); return 0;
      case 'steamblanket': hits.push(strike(b, A, T, 1.2, false)); A.shield += Math.round(A.maxHp * v.a / 100); return 0;
      case 'layerdash': for (i = 0; i < v.n && T.hp > 0; i++) hits.push(strike(b, A, T, 0.65, false)); return 0;
      case 'sunrise': hits.push(strike(b, A, T, v.a, false)); A.next -= interval(A.stats) * 0.5; return 0;
      case 'tarotoss': hits.push(strike(b, A, T, v.a + 0.25 * A.stored, false)); A.stored = 0; return 0;
      case 'hurdlehop': hits.push(strike(b, A, T, v.a, false)); A.hop = true; return 0;
      case 'goldengloves': hits.push(strike(b, A, T, v.a, false)); if (T.hp > 0) hits.push(strike(b, A, T, v.a, false)); return 0;
      case 'kopikick': hits.push(strike(b, A, T, v.a, false)); A.fast = 2; return 0;
      case 'lunarwaltz': var h = strike(b, A, T, v.a, false); hits.push(h); return heal(A, h.dmg * 0.3 / A.maxHp);
      default: hits.push(strike(b, A, T, 2, false)); return 0;
    }
  }

  /*
   * One action. Returns:
   * { actor, target, kind: 'attack' | 'skill' | 'stunned', skill, hits: [{ dodged, crit, dmg }],
   *   dmg (total), dodged (every strike missed), crit (any strike), heal: [p, b] (HP healed this action),
   *   passive: { side, name } when a passive visibly triggered, hp: [p, b], meter: [p, b], over, winner, timeout }
   */
  function step(b) {
    if (b.over) return null;
    var actor = b.f[0].next <= b.f[1].next ? 0 : 1;
    var target = 1 - actor;
    var A = b.f[actor], T = b.f[target];
    var hits = [], healed = [0, 0], kind, skill = '', passive = null;
    b.note = null;

    if (!A.stunned) {
      A.count++;
      if (A.passive === 'splittime' && A.count % 3 === 0) {
        A.meter = Math.min(METER_MAX, A.meter + A.pv.a);
        if (A.third === 'negativesplit') A.next -= interval(A.stats) * 0.3;
      }
      if (A.passive === 'moonphase') {
        if (A.count % 2) A.shield += Math.round(A.maxHp * A.pv.a / 100);
        else A.meter = Math.min(METER_MAX, A.meter + A.pv.b);
      }
    }
    if (A.stunned) {
      A.stunned = false;
      kind = 'stunned';
    } else if (A.meter >= METER_MAX && (actor === 1 || !b.manual || b.fire)) {
      A.meter = 0;
      if (actor === 0) b.fire = false;
      kind = 'skill';
      skill = A.activeName;
      healed[actor] += useActive(b, A, T, hits);
      if (A.third === 'sunbeam') A.sun += 0.1;
    } else {
      A.meter = Math.min(METER_MAX, A.meter + METER_PER_ACTION);
      kind = 'attack';
      hits.push(strike(b, A, T, 1, true));
      if (A.passive === 'deepbreath' && ++A.stored % 3 === 0 && A.hp > 0) healed[actor] += heal(A, A.pv.a / 100);
    }

    if (A.passive === 'regen' && kind !== 'stunned' && A.hp > 0) healed[actor] += heal(A, A.pv.a / 100);
    if (A.passive === 'bouncy' && kind !== 'stunned' && A.pace < 10) A.pace++;
    if (A.third === 'fullmoon' && kind !== 'stunned' && A.count % 6 === 0 && A.hp > 0) { healed[actor] += heal(A, 0.06); passive = { side: actor, name: A.thirdName }; }
    if (T.passive === 'secondwind' && T.hp > 0 && (T.winds === 0 ? T.hp < T.maxHp * 0.5 : T.third === 'refill' && T.winds === 1 && T.hp < T.maxHp * 0.25)) {
      T.winds++;
      healed[target] += heal(T, T.pv.a / 100);
      passive = { side: target, name: T.passiveName };
    }
    if (T.passive === 'starlight' && !T.starUsed && T.hp > 0 && T.hp < T.maxHp * 0.3) {
      T.starUsed = true;
      healed[target] += heal(T, T.pv.a / 100);
      T.meter = METER_MAX;
      if (T.third === 'twinbond') T.shield += Math.round(T.maxHp * 0.1);
      passive = { side: target, name: T.passiveName };
    }

    if (!passive && b.note) passive = b.note;
    A.next += interval(A.stats) * (A.fast > 0 ? 0.75 : 1);
    if (A.fast > 0 && kind !== 'skill') A.fast--;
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
      heal: healed, passive: passive,
      hp: [b.f[0].hp, b.f[1].hp], meter: [b.f[0].meter, b.f[1].meter],
      over: b.over, winner: b.winner, timeout: timeout
    };
  }

  // Semi-auto: the player taps to fire their skill once the meter is full.
  function skillReady(b) { return !b.over && b.f[0].meter >= METER_MAX; }
  function fireSkill(b) {
    if (!skillReady(b) || b.fire) return false;
    b.fire = true;
    return true;
  }
  // Finish a battle with the player's skill fired as soon as it is ready (used for Skip and tests).
  function runToEnd(b) {
    var events = [];
    while (!b.over) { if (b.manual) fireSkill(b); events.push(step(b)); }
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
    n = n || 200;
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
