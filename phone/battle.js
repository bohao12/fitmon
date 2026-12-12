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
 * Skills: every pet has a passive and an active skill (SKILLS); rarer pets have stronger ones.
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
    { id: 'b3', pet: 'kuma', stats: { sta: 13, pow: 10, spd: 7 } },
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
   * Rarer pets have stronger skills; the 3-star's are the strongest.
   */
  var SKILLS = {
    mochi: {
      passive: { id: 'bouncy', name: 'Light Feet', desc: '+6% chance to dodge.' },
      active: { id: 'moonhop', name: 'Rice Ball Rush', desc: 'A flying dash: 1.8x damage that can\'t be dodged.' }
    },
    kumo: {
      passive: { id: 'headstart', name: 'Head Start', desc: 'Starts every battle with a half-full skill meter.' },
      active: { id: 'blitz', name: 'Pearl Pop', desc: 'Two quick pearl shots of 1.1x damage each.' }
    },
    kuma: {
      passive: { id: 'thickfur', name: 'Thick Crust', desc: 'Takes 6% less damage.' },
      active: { id: 'honeyslam', name: 'Butter Slam', desc: '1.5x damage that cannot be dodged, then heals 5% HP.' }
    },
    kitsu: {
      passive: { id: 'sly', name: 'Ninja Focus', desc: '+6% critical chance; critical hits deal 1.7x instead of 1.5x.' },
      active: { id: 'emberfeint', name: 'Pod Feint', desc: '1.4x damage that cannot be dodged, and the foe loses its next turn.' }
    },
    pistachio: {
      passive: { id: 'regen', name: 'Cool Down', desc: 'Heals 1.2% HP after each of its own actions.' },
      active: { id: 'mistbreath', name: 'Brain Freeze', desc: '1.7x damage that cannot be dodged, then heals 6% HP.' }
    },
    luna: {
      passive: { id: 'starlight', name: 'Sugar Rush', desc: 'Once per battle, below 30% HP: heals 20% HP and fills the skill meter.' },
      active: { id: 'shootingstar', name: 'Hawthorn Barrage', desc: 'Three candied strikes of 0.8x damage that cannot be dodged.' }
    },
    bao: {
      passive: { id: 'deepbreath', name: 'Deep Breath', desc: 'Every third normal attack heals 2% HP.' },
      active: { id: 'steamblanket', name: 'Steam Blanket', desc: '1.2x damage that can\'t be dodged, then a steam shield that blocks 8% of max HP.' }
    },
    kueh: {
      passive: { id: 'splittime', name: 'Split Time', desc: 'Every third action adds 30 to the skill meter.' },
      active: { id: 'layerdash', name: 'Layer Dash', desc: 'Three quick strikes of 0.65x damage that can\'t be dodged.' }
    },
    yolk: {
      passive: { id: 'earlybird', name: 'Early Bird', desc: 'Starts every battle with the skill meter 40% full.' },
      active: { id: 'sunrise', name: 'Sunrise Sprint', desc: '1.9x damage that can\'t be dodged, and acts again sooner.' }
    },
    taro: {
      passive: { id: 'quietstrength', name: 'Quiet Strength', desc: 'Each hit taken stores strength (up to 3): +0.25x on the next skill each.' },
      active: { id: 'tarotoss', name: 'Taro Toss', desc: '1.8x damage that can\'t be dodged, plus stored strength.' }
    },
    ebi: {
      passive: { id: 'springtail', name: 'Spring Tail', desc: 'Dodging an attack adds 30 to the skill meter.' },
      active: { id: 'hurdlehop', name: 'Hurdle Hop', desc: '2.1x damage that can\'t be dodged; +25% chance to dodge the next attack.' }
    },
    duri: {
      passive: { id: 'spikyguard', name: 'Spiky Guard', desc: 'Returns 10% of the damage it takes to the attacker.' },
      active: { id: 'goldengloves', name: 'Golden Gloves', desc: 'Two heavy punches of 1x damage that can\'t be dodged.' }
    },
    kopi: {
      passive: { id: 'secondwind', name: 'Second Wind', desc: 'Once per battle, when dropping below half HP: heals 12% HP.' },
      active: { id: 'kopikick', name: 'Kopi Kick', desc: '1.4x damage that can\'t be dodged, and its next two actions come faster.' }
    },
    yue: {
      passive: { id: 'moonphase', name: 'Moon Phase', desc: 'Before each of its actions, alternately gains a 3% HP shield or 10 skill meter.' },
      active: { id: 'lunarwaltz', name: 'Lunar Waltz', desc: '1.9x damage that can\'t be dodged, healing 30% of the damage dealt.' }
    }
  };
  var NO_SKILLS = { passive: { id: '', name: '', desc: '' }, active: { id: 'basic', name: 'Power Hit', desc: '2x damage that can\'t be dodged.' } };
  function skillsOf(pet) { return SKILLS[pet] || NO_SKILLS; }

  function fighter(spec) {
    var stats = cleanStats(spec.stats);
    var hp = maxHp(stats), sk = skillsOf(spec.pet);
    return {
      name: spec.name || '', pet: spec.pet, stats: stats, hp: hp, maxHp: hp, next: interval(stats),
      passive: sk.passive.id, active: sk.active.id, activeName: sk.active.name, passiveName: sk.passive.name,
      meter: sk.passive.id === 'headstart' ? METER_MAX / 2 : sk.passive.id === 'earlybird' ? 40 : 0,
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
  function strike(b, A, T, mult, canDodge) {
    var dodge = dodgeChance(A.stats, T.stats) + (T.passive === 'bouncy' ? 0.06 : 0) + (T.hop ? 0.25 : 0);
    if (canDodge) T.hop = false;
    if (canDodge && nextRandom(b) < dodge) {
      if (T.passive === 'springtail') T.meter = Math.min(METER_MAX, T.meter + 30);
      return { dodged: true, crit: false, dmg: 0 };
    }
    var roll = 1 - TUNE.dmgRoll + 2 * TUNE.dmgRoll * nextRandom(b);
    var sly = A.passive === 'sly';
    var crit = nextRandom(b) < critChance(A.stats) + (sly ? 0.06 : 0);
    var dmg = baseDamage(A.stats) * roll * mult * (crit ? (sly ? 1.7 : 1.5) : 1) * (T.passive === 'thickfur' ? 0.94 : 1);
    dmg = Math.max(1, Math.round(dmg));
    var blocked = Math.min(T.shield, dmg);
    T.shield -= blocked;
    dmg -= blocked;
    T.hp = Math.max(0, T.hp - dmg);
    T.meter = Math.min(METER_MAX, T.meter + METER_PER_HIT);
    if (T.passive === 'quietstrength' && dmg > 0) T.stored = Math.min(3, T.stored + 1);
    // Spiky Guard hurts the attacker back, but never knocks it out.
    if (T.passive === 'spikyguard' && dmg > 0 && A.hp > 1) A.hp = Math.max(1, A.hp - Math.max(1, Math.round(dmg * 0.1)));
    return { dodged: false, crit: crit, dmg: dmg, blocked: blocked };
  }

  function heal(F, share) {
    var before = F.hp;
    F.hp = Math.min(F.maxHp, F.hp + Math.round(F.maxHp * share));
    return F.hp - before;
  }

  function useActive(b, A, T, hits) {
    var i;
    switch (A.active) {
      case 'moonhop': hits.push(strike(b, A, T, 1.8, false)); return 0;
      case 'blitz': hits.push(strike(b, A, T, 1.1, true)); if (T.hp > 0) hits.push(strike(b, A, T, 1.1, true)); return 0;
      case 'honeyslam': hits.push(strike(b, A, T, 1.5, false)); return heal(A, 0.05);
      case 'emberfeint': hits.push(strike(b, A, T, 1.4, false)); T.stunned = true; return 0;
      case 'mistbreath': hits.push(strike(b, A, T, 1.7, false)); return heal(A, 0.06);
      case 'shootingstar': for (i = 0; i < 3 && T.hp > 0; i++) hits.push(strike(b, A, T, 0.8, false)); return 0;
      case 'steamblanket': hits.push(strike(b, A, T, 1.2, false)); A.shield += Math.round(A.maxHp * 0.08); return 0;
      case 'layerdash': for (i = 0; i < 3 && T.hp > 0; i++) hits.push(strike(b, A, T, 0.65, false)); return 0;
      case 'sunrise': hits.push(strike(b, A, T, 1.9, false)); A.next -= interval(A.stats) * 0.5; return 0;
      case 'tarotoss': hits.push(strike(b, A, T, 1.8 + 0.25 * A.stored, false)); A.stored = 0; return 0;
      case 'hurdlehop': hits.push(strike(b, A, T, 2.1, false)); A.hop = true; return 0;
      case 'goldengloves': hits.push(strike(b, A, T, 1, false)); if (T.hp > 0) hits.push(strike(b, A, T, 1, false)); return 0;
      case 'kopikick': hits.push(strike(b, A, T, 1.4, false)); A.fast = 2; return 0;
      case 'lunarwaltz': var h = strike(b, A, T, 1.9, false); hits.push(h); return heal(A, h.dmg * 0.3 / A.maxHp);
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

    if (!A.stunned) {
      A.count++;
      if (A.passive === 'splittime' && A.count % 3 === 0) A.meter = Math.min(METER_MAX, A.meter + 30);
      if (A.passive === 'moonphase') {
        if (A.count % 2) A.shield += Math.round(A.maxHp * 0.03);
        else A.meter = Math.min(METER_MAX, A.meter + 10);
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
    } else {
      A.meter = Math.min(METER_MAX, A.meter + METER_PER_ACTION);
      kind = 'attack';
      hits.push(strike(b, A, T, 1, true));
      if (A.passive === 'deepbreath' && ++A.stored % 3 === 0 && A.hp > 0) healed[actor] += heal(A, 0.02);
    }

    if (A.passive === 'regen' && kind !== 'stunned' && A.hp > 0) healed[actor] += heal(A, 0.012);
    if (T.passive === 'secondwind' && !T.windUsed && T.hp > 0 && T.hp < T.maxHp * 0.5) {
      T.windUsed = true;
      healed[target] += heal(T, 0.12);
      passive = { side: target, name: T.passiveName };
    }
    if (T.passive === 'starlight' && !T.starUsed && T.hp > 0 && T.hp < T.maxHp * 0.3) {
      T.starUsed = true;
      healed[target] += heal(T, 0.2);
      T.meter = METER_MAX;
      passive = { side: target, name: T.passiveName };
    }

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
    TUNE: TUNE, SKILLS: SKILLS, skillsOf: skillsOf, BOTS: BOTS, FIRST_WIN_ENERGY: FIRST_WIN_ENERGY, METER_MAX: METER_MAX, MAX_ACTIONS: MAX_ACTIONS,
    createBattle: createBattle, step: step, simulate: simulate, winChance: winChance,
    skillReady: skillReady, fireSkill: fireSkill, runToEnd: runToEnd,
    maxHp: maxHp, power: power
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PulseBattle = api;
})(this);
