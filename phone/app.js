/*
 * FitMon phone screens. Rules live in game.js / gacha.js / battle.js; this file only shows them.
 * Every action commits and saves its result first, then plays the animation for it.
 */
(function () {
  'use strict';
  const P = window.PulsePet, G = window.PulseGame, GA = window.PulseGacha, B = window.PulseBattle, L = window.PulseBattleLines, LD = window.PulseLeaders;
  const R = P.ROSTER;
  const I18N = window.PulseI18n, t = I18N ? I18N.t : (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => v && v[k] != null ? v[k] : m);
  const ZH = !!I18N && I18N.lang === 'zh';
  const $ = id => document.getElementById(id);
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const KEY = 'pulsepal-pet';
  const STATS = [['sta', t('Stamina'), '#36c7b2'], ['pow', t('Power'), '#ff7d9e'], ['spd', t('Speed'), '#7cc4ff']];
  const DRILLS = [
    { k: 'sta', name: t('Endurance laps'), desc: t('Long, steady effort.'), stat: t('Stamina') },
    { k: 'pow', name: t('Power intervals'), desc: t('Short, hard bursts.'), stat: t('Power') },
    { k: 'spd', name: t('Sprint starts'), desc: t('Fast feet off the line.'), stat: t('Speed') }
  ];
  const BOLT = '<svg viewBox="0 0 24 24"><path d="M13.5 1.5 4 13.5h7L9.5 22.5 20 9.5h-7z"/></svg>';
  const GEM = '<svg viewBox="0 0 24 24"><path d="M12 2 4 9l8 13 8-13z"/></svg>';
  const PULSE = '<svg viewBox="0 0 24 24"><path d="M2 13h4l2-5 4 10 3-8 2 3h5v2h-6l-1-1.5-3 8-4-10-1 2.5H2z"/></svg>';
  const CROWN = '<svg viewBox="0 0 24 24"><path d="M3 7l4.5 4L12 4l4.5 7L21 7l-2 12H5z"/></svg>';

  let S = G.newSave();
  let lastJson = null; // the save text this tab last read or wrote
  // Returns false when the browser refuses to store (private mode, storage full).
  const save = () => {
    try { const j = JSON.stringify(S); localStorage.setItem(KEY, j); lastJson = j; return true; }
    catch (e) { return false; }
  };
  // A save that can't be read (damaged, cut short) is copied aside before a new one replaces it, so it
  // can still be recovered by hand. Only the first damaged copy is kept.
  const loadLocal = () => {
    let j = null;
    try { j = localStorage.getItem(KEY); lastJson = j; return JSON.parse(j || 'null'); }
    catch (e) {
      try { if (j && !localStorage.getItem(KEY + '-damaged')) localStorage.setItem(KEY + '-damaged', j); } catch (e2) { /* no room */ }
      return null;
    }
  };
  // Another tab (or a QR link that opened a second tab) may have saved since this one last looked.
  // Every action starts from the latest save, so one tab can never write over another's progress.
  function refresh() {
    let j;
    try { j = localStorage.getItem(KEY); } catch (e) { return false; }
    if (!j || j === lastJson) return false;
    try { S = G.sanitize(JSON.parse(j)); lastJson = j; return true; } catch (e) { return false; }
  }
  // Runs one action on the latest save, then saves. If the browser won't save, the action is undone,
  // so the screen never shows a reward that a reload would take away. fn returns { ok, ... }.
  function commit(fn) {
    // Check ownership right now, not only when the other tab's storage event arrives.
    try { const owner = localStorage.getItem(TAB_KEY); if (owner && owner !== TAB) { away = true; $('away').hidden = false; setInert(); } } catch (e) { /* storage off */ }
    if (away) return { ok: false, away: true };
    refresh();
    const before = JSON.stringify(S);
    const r = fn(S) || { ok: false };
    if (!r.ok) return r;
    if (!save()) {
      S = G.sanitize(JSON.parse(before));
      toast(t('Couldn\'t save on this phone, so nothing changed. Free up space or leave private mode, then try again.'));
      return Object.assign({}, r, { ok: false, failed: true });
    }
    return r;
  }
  window.addEventListener('storage', e => { if (e.key === KEY && refresh()) render(); });
  // One tab plays at a time. Opening FitMon in another tab (or a QR link opening one) pauses this tab
  // until you choose to play here again, so two tabs can never both change the save.
  const TAB = Math.random().toString(36).slice(2), TAB_KEY = 'pulsepal-tab';
  let away = false;
  function claimTab() {
    try { localStorage.setItem(TAB_KEY, TAB); } catch (e) { /* storage off: this tab is the only one that matters */ }
    away = false;
    $('away').hidden = true; setInert();
    if (refresh()) render();
  }
  window.addEventListener('storage', e => {
    if (e.key !== TAB_KEY || !e.newValue || e.newValue === TAB) return;
    away = true;
    $('away').hidden = false; setInert();
  });
  // Test tools (sample workouts, "pretend I'm there") hand out energy, so ?test=1 shows them only on this
  // computer or the home network, never on the public site.
  const LOCAL = /^(localhost$|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname);
  const TEST = LOCAL && new URLSearchParams(location.search).get('test') === '1';
  window.claude?.hot?.snapshot?.(() => S);

  const stars = n => '★'.repeat(n);
  const rand = n => Math.floor(Math.random() * n);
  const pct = x => Math.round(x * 100) + '%';

  // ---- pet animation clips: one per element, drawn live from pet.js ----------------------------
  const clips = {};
  const STILL = { idle: 0, run: 2, cheer: 3, attack: 4, hit: 1, faint: 7 };
  function play(key, name, fps, opts) {
    opts = opts || {};
    const el = $(key);
    if (!el) return;
    const c = { el, key, look: G.look(opts.who || S.partner), frames: P.makeAnim(name), fps, i: 0, acc: 0, onEnd: opts.onEnd || null, hold: !!opts.hold, stopped: false };
    if (RM) c.i = STILL[name] || 0;
    clips[key] = c;
    draw(c);
    if (RM && c.onEnd) setTimeout(() => { if (clips[key] === c && c.onEnd) { const f = c.onEnd; c.onEnd = null; f(); } }, 400);
  }
  function draw(c) { c.el.innerHTML = P.drawPet(c.frames[c.i], c.look, c.key); }
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(100, now - last); last = now;
    if (!RM) for (const k in clips) {
      const c = clips[k];
      if (c.stopped || !c.el.isConnected || !c.el.offsetParent) continue;
      c.acc += dt;
      const step = 1000 / c.fps;
      if (c.acc < step) continue;
      c.acc %= step;
      if (++c.i >= c.frames.length) {
        if (c.hold) { c.i = c.frames.length - 1; c.stopped = true; continue; }
        if (c.onEnd) { const f = c.onEnd; c.onEnd = null; c.i = c.frames.length - 1; f(); continue; }
        c.i = 0;
      }
      draw(c);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  const idle = (key, who) => play(key, 'idle', 8, { who });
  const cheerThenIdle = (key, who) => play(key, 'cheer', 12, { who, onEnd: () => idle(key, who) });
  const still = (el, id) => { el.innerHTML = P.drawPet(P.makeAnim('idle')[0], G.look(id), 's' + el.id + id); };

  // Feed time: from the workout's start time when known, else the saved English text ("Today, 7:10").
  function when(w) {
    if (w.at) {
      const d = new Date(w.at), now = new Date(), time = d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
      const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
      if (days === 0) return t('Today, {time}', { time });
      if (days === 1) return t('Yesterday, {time}', { time });
      return t('{m}/{d}, {time}', { m: d.getMonth() + 1, d: d.getDate(), time });
    }
    const m = /^(Today|Yesterday), (.+)$/.exec(w.t || '');
    return m ? t(m[1] + ', {time}', { time: m[2] }) : t(w.t || 'Just now');
  }
  if (I18N) {
    I18N.apply();
    const lb = $('lang');
    if (lb) { lb.textContent = I18N.lang === 'zh' ? 'EN' : '中'; lb.addEventListener('click', () => I18N.setLang(I18N.lang === 'zh' ? 'en' : 'zh')); }
  }

  let toastT;
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2400); }

  // ---- rendering ------------------------------------------------------------------------------
  function statRows(s) {
    return STATS.map(([k, name, col]) => `<div class="stat"><span>${name}</span><div class="bar"><i style="width:${Math.min(100, s[k] / 30 * 100)}%;background:${col}"></i></div><span>${s[k]}</span></div>`).join('');
  }
  function header() {
    const p = G.look(S.partner), s = S.owned[S.partner];
    $('pname').textContent = p.name; $('pstars').textContent = stars(p.rarity);
    $('plv').textContent = t('Lv {n}', { n: G.level(s) }) + (s.rank > 1 ? ' · ' + t('R{n}', { n: s.rank }) : '');
    $('en').textContent = S.energy; $('sh').textContent = S.gacha.shards;
  }
  // Replaces an element's content only when it changed, so buttons keep taps and lists stay open.
  const shownHtml = new WeakMap();
  function setHtml(el, html) {
    if (shownHtml.get(el) === html) return false;
    shownHtml.set(el, html);
    el.innerHTML = html;
    return true;
  }
  // The same for a list: one element per row id. A row whose text is unchanged is never replaced, even when
  // others move around it. row(x) gives { cls, html }; ready(x) runs for new or changed rows.
  function setRows(box, list, row, ready) {
    const old = {}, changed = [];
    [...box.children].forEach(el => { if (list.some(x => x.id === el.dataset.id)) old[el.dataset.id] = el; else el.remove(); });
    list.forEach((x, i) => {
      const r = row(x), el = old[x.id] || document.createElement('div');
      el.dataset.id = x.id; el.className = r.cls;
      if (setHtml(el, r.html)) changed.push(x);
      if (box.children[i] !== el) box.insertBefore(el, box.children[i] || null);
    });
    changed.forEach(ready);
  }
  function renderHome() {
    const s = S.owned[S.partner];
    $('stats-home').innerHTML = statRows(s);
    $('power').textContent = t('battle power {n}', { n: B.power(s) });
    $('feed').innerHTML = !S.feed.length ? `<li class="empty">${t('No workouts yet.')}</li>` : S.feed.slice(0, 4).map(w => `<li><span class="ico${w.leader ? ' boss' : ''}">${w.leader ? CROWN : PULSE}</span><span><b>${t('{kind}, {min} min', { kind: esc(t(w.kind)), min: w.min })}${w.demo ? ' <em class="demo">' + t('demo') + '</em>' : ''}${w.sample ? ' <em class="demo">' + t('test') + '</em>' : ''}</b><small>${t('{t} · avg {hr} bpm', { t: esc(when(w)), hr: w.hr })}</small></span><span class="gain">+${w.e} ${BOLT.replace('<svg', '<svg width="16" height="16" fill="#f5b400"')}</span></li>`).join('');
    renderGoals();
    $('start').hidden = S.feed.length > 0;
    backupAge();
  }
  // This week's goal and what the next workout can earn.
  function renderGoals() {
    const n = G.WEEK_GOAL_DAYS, days = Math.min(n, G.weekDays(S)), done = S.bonus.weeks.indexOf(G.weekKey(S, Date.now())) >= 0;
    const today = G.rewardToday(S), dailyDone = S.bonus.days.indexOf(today) >= 0;
    let next;
    if (!S.bonus.first) next = t('Your first workout of {m}+ minutes with {e}+ effort earns a free summon!', { m: G.BONUS_MIN, e: G.BONUS_EFFORT });
    else if (!dailyDone) next = t('Today\'s first workout of {m}+ minutes with {e}+ effort: +{n} bonus energy.', { m: G.BONUS_MIN, e: G.BONUS_EFFORT, n: G.DAILY_WORKOUT_BONUS });
    else next = t('Today\'s bonus collected. Beat your best 10 minutes ({s}) for +{n} more.', { s: S.best.score, n: G.PB_BONUS });
    $('goals').innerHTML = `<span class="dots">${Array.from({ length: n }, (_, i) => `<i class="${i < days || done ? 'on' : ''}"></i>`).join('')}</span>` +
      `<span><b>${done ? t('Weekly goal done: free summon earned!') : t('This week: {d}/{n} workout days → free summon', { d: days, n })}</b><small>${next}</small></span>`;
  }
  // The first bot you haven't beaten yet (-1 once all are beaten): odds previews compare against it.
  function nextBot() { return S.battle.cleared < B.BOTS.length ? S.battle.cleared : -1; }
  function renderTrain() {
    const s = S.owned[S.partner], left = G.dailyLeft(S), gain = left > 0 ? 2 : 1, n = G.DAILY_BONUS, streak = G.streakNow(S);
    $('stats-train').innerHTML = statRows(s);
    $('daily').innerHTML = `<span class="dots">${Array.from({ length: n }, (_, i) => `<i class="${i < n - left ? 'on' : ''}"></i>`).join('')}</span>` +
      `<span><b>${left > 0 ? t(left === 1 ? 'Daily bonus: {n} double drill left' : 'Daily bonus: {n} double drills left', { n: left }) : t('Daily bonus done. See you tomorrow!')}</b>` +
      `<small>${t('The first {n} drills each day give +2.', { n })} ${streak > 0 ? t(streak === 1 ? 'Streak: {n} day' : 'Streak: {n} days', { n: streak }) : t('Train today to start a streak.')}</small></span>`;
    // How each drill moves your odds against the next bot you haven't beaten (same fights, same seeds).
    const next = nextBot();
    const now = next >= 0 ? G.winChance(S, next, 150) : 0;
    const after = k => {
      const me = Object.assign({}, s); me[k] = Math.min(G.STAT_MAX, me[k] + gain);
      const owned = Object.assign({}, S.owned); owned[S.partner] = me;
      return G.winChance(Object.assign({}, S, { owned }), next, 150);
    };
    $('drills').innerHTML = DRILLS.map(d => {
      const c = G.trainCost(s[d.k]), max = s[d.k] >= G.STAT_MAX, g = Math.max(1, Math.min(gain, G.STAT_MAX - s[d.k]));
      const odds = next >= 0 && !max ? ` <span class="odds">${t('vs {bot}: {a} → {b}', { bot: L.bots[B.BOTS[next].id].name, a: pct(now), b: pct(after(d.k)) })}</span>` : '';
      return `<div class="drill"><b>${d.name}</b><small>${d.desc} <b class="gainx${g > 1 ? ' x2' : ''}">+${g} ${d.stat}</b>${odds}</small><button class="btn" data-k="${d.k}" ${max || S.energy < c ? 'disabled' : ''}>${max ? t('Max') : BOLT + ' ' + c}</button></div>`;
    }).join('');
  }
  function renderSummon() {
    $('pull1').innerHTML = S.tickets > 0 ? t('Free summon ({n} left)', { n: S.tickets }) : `${t('1 pull')} ${BOLT} ${GA.COST[1]}`;
    $('pull1').classList.toggle('ticket', S.tickets > 0);
    $('pull10').innerHTML = `${t('10 pulls')} ${BOLT} ${GA.COST[10]}`;
    $('pull1').disabled = S.tickets < 1 && S.energy < GA.COST[1];
    $('pull10').disabled = S.energy < GA.COST[10];
    $('collected').textContent = t('{n} of {total} pets', { n: Object.keys(S.owned).length, total: R.length });
    const left = GA.PITY - S.gacha.pity;
    $('pity-text').textContent = left <= 1 ? t('Your next summon is a ★★★!') : t('★★★ guaranteed within {n} summons', { n: left });
    $('pity-bar').style.width = (S.gacha.pity / GA.PITY * 100) + '%';
    $('odds').innerHTML = GA.odds(R).map(o => `<tr><td>${t('{stars} any', { stars: stars(o.rarity) })}</td><td>${pct(o.p)}</td></tr>` +
      o.pets.map(id => `<tr><td>&nbsp;&nbsp;${G.look(id).name}</td><td>${(o.each * 100).toFixed(1)}%</td></tr>`).join('')).join('');
    $('shop').innerHTML = R.map(p => {
      const own = S.owned[p.id], price = GA.SHOP_PRICE[p.rarity], maxed = own && own.rank >= GA.MAX_RANK;
      let what = maxed ? t('Max rank') : own ? t('Rank {a} → {b}', { a: own.rank, b: own.rank + 1 }) : t('Not in your team yet');
      if (!maxed && S.gacha.shards < price) what += ' · ' + t('{have}/{price} shards', { have: S.gacha.shards, price });
      return `<div class="shop"><div class="mini" id="shop-${p.id}"></div><span><b>${p.name}</b> <span class="stars">${stars(p.rarity)}</span><small>${what}</small></span>` +
        `<button class="btn small violet" data-buy="${p.id}" ${maxed || S.gacha.shards < price ? 'disabled' : ''}>${GEM} ${price}</button></div>`;
    }).join('');
    R.forEach(p => still($('shop-' + p.id), p.id));
    $('hist').innerHTML = S.gacha.history.length ? S.gacha.history.slice(0, 20).map(h => `<span class="h${h.rarity}">${G.look(h.id).name}${h.isNew ? t(' · new') : ''}</span>`).join('') : `<span>${t('No summons yet')}</span>`;
  }
  function renderBattle() {
    $('ladder-rec').textContent = t('{w} W · {l} L', { w: S.battle.wins, l: S.battle.losses });
    $('ladder').innerHTML = B.BOTS.map((b, i) => {
      const tr = L.bots[b.id], open = G.botUnlocked(S, i), beaten = i < S.battle.cleared;
      let right;
      if (!open) right = `<small>${t('Locked')}</small>`;
      else right = `<button class="btn small" data-fight="${i}">${beaten ? t('Fight') : t('Battle!')}</button>`;
      let sub = t('{title} · total stats {p}', { title: tr.title, p: B.power(b.stats) });
      if (open) {
        const c = G.winChance(S, i, 150);
        sub += ` · <span class="chance ${c >= 0.6 ? 'good' : c >= 0.3 ? 'mid' : 'bad'}">${t('win ~{p} on Auto', { p: pct(c) })}</span>`;
      }
      if (beaten) sub += ` · <span class="done">${t('beaten')}</span>`;
      else if (open) sub += ' · ' + t('first win +{n} energy', { n: B.FIRST_WIN_ENERGY[i] });
      return `<div class="bot${open ? '' : ' locked'}"><div class="mini" id="bot-${b.id}"></div><span><b>${open ? tr.name : '???'}</b><small>${sub}</small></span>${right}</div>`;
    }).join('');
    B.BOTS.forEach(b => still($('bot-' + b.id), b.pet));
    leaderRows();
  }
  function skillBox(id) {
    const sk = B.skillsOf(id), p = G.look(id);
    return `<div class="skill"><span class="tag act">${t('Active')}</span><b>${sk.active.name}</b><small>${sk.active.desc}</small></div>` +
      `<div class="skill"><span class="tag pas">${t('Passive')}</span><b>${sk.passive.name}</b><small>${sk.passive.desc}</small></div>` +
      (sk.third ? `<div class="skill"><span class="tag sig">${t('Signature')}</span><b>${sk.third.name}</b><small>${sk.third.desc}</small></div>` : '') +
      `<p class="note">${t('{pet} {stars} · All three skills work from the start. Rarity only raises starting stats, so training and matchups decide who wins.', { pet: p.name, stars: '★'.repeat(p.rarity) })}</p>`;
  }
  function renderTeam() {
    $('team').innerHTML = R.map(g => {
      const own = S.owned[g.id];
      return `<button class="mate${own ? '' : ' locked'}${g.id === S.partner ? ' on' : ''}" data-id="${g.id}" ${own ? '' : 'disabled'}>` +
        (g.id === S.partner ? `<span class="badge">${t('Partner')}</span>` : '') + (own && own.rank > 1 ? `<span class="rank">${t('R{n}', { n: own.rank })}</span>` : '') +
        `<div class="mini" id="t-${g.id}"></div><b>${own ? g.name : '???'}</b><span class="stars">${stars(g.rarity)}</span>` +
        `<small>${own ? `${t('Lv {n}', { n: G.level(own) })} · ${own.sta}/${own.pow}/${own.spd}` : t('Summon to unlock')}</small></button>`;
    }).join('');
    R.forEach(g => still($('t-' + g.id), g.id));
    $('skills-title').textContent = t('{pet}\'s skills', { pet: G.look(S.partner).name });
    $('skills').innerHTML = skillBox(S.partner);
  }
  // Only the open tab is drawn (the odds alone are hundreds of simulated fights); go() draws the others.
  const VIEWS = { home: renderHome, train: renderTrain, summon: renderSummon, battle: renderBattle, team: renderTeam };
  let view = 'home';
  function render() { header(); VIEWS[view](); }

  // ---- tabs -----------------------------------------------------------------------------------
  document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => go(b.dataset.v)));
  function go(v) {
    view = v;
    Object.keys(VIEWS).forEach(x => { $('v-' + x).hidden = x !== v; });
    document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.v === v));
    $('main').scrollTop = 0;
    render();
  }

  // ---- home -----------------------------------------------------------------------------------
  $('g-home').addEventListener('click', () => cheerThenIdle('g-home'));
  $('g-home').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cheerThenIdle('g-home'); } });
  $('sync').addEventListener('click', () => syncWorkout());
  $('scan-btn').addEventListener('click', () => openScan());

  // ---- train ----------------------------------------------------------------------------------
  $('drills').addEventListener('click', e => {
    const b = e.target.closest('button[data-k]');
    if (!b) return;
    const r = commit(S => G.train(S, b.dataset.k));
    if (!r.ok) { if (!r.failed && !r.away) toast(r.reason === 'max' ? t('This stat is at its maximum') : t('Not enough energy. Time to move!')); render(); return; }
    render();
    toast(t(r.gain > 1 ? '+{n} {stat} for {pet} (daily bonus)' : '+{n} {stat} for {pet}', { n: r.gain, stat: STATS.find(x => x[0] === r.stat)[1], pet: G.look(r.pet).name }));
    play('g-train', 'run', 15, { onEnd: () => cheerThenIdle('g-train') });
  });

  // ---- summon ---------------------------------------------------------------------------------
  // busy: from the pull until the reveal is closed. The rest of the app is inert meanwhile, so the
  // tabs can't be switched under the capsule animation.
  let busy = false, lastPull = null, pullBtn = null;
  $('pull1').addEventListener('click', () => pull(1));
  $('pull10').addEventListener('click', () => pull(10));
  function pull(n) {
    if (busy) return;
    const r = commit(S => G.summon(S, n));
    if (!r.ok) { if (!r.failed && !r.away) toast(t('Not enough energy. Time to move!')); render(); return; }
    busy = true; pullBtn = n === 1 ? 'pull1' : 'pull10';
    setInert();
    lastPull = r.results;
    try { render(); } catch (err) { console.error(err); }
    const cap = $('capsule');
    cap.classList.add('shake');
    setTimeout(() => { cap.classList.add('open'); $('glow').classList.add('on'); }, RM ? 0 : 850);
    setTimeout(() => { try { go('summon'); showReveal(r.results); } catch (err) { console.error(err); closeReveal(); } }, RM ? 300 : 1300);
  }
  function showReveal(res) {
    const best = Math.max(...res.map(x => x.rarity));
    $('r-head').style.background = ['', 'var(--r1)', 'var(--r2)', 'var(--r3)'][best];
    if (res.length === 1) {
      const x = res[0], g = G.look(x.id);
      $('r-one').hidden = false; $('r-ten').hidden = true;
      $('r-head').textContent = x.isNew ? t('New pet!') : t('Welcome back!');
      $('r-name').textContent = g.name; $('r-stars').textContent = stars(x.rarity); $('r-tag').textContent = g.tag;
      $('r-line').textContent = x.isNew ? t('Joined your team.') : x.rankUp ? t('Rank up! {pet} is now rank {rank}: +1 to every stat. +{shards} shards.', { pet: g.name, rank: S.owned[x.id].rank, shards: x.shards }) : t('{pet} is at max rank: +{shards} shards.', { pet: g.name, shards: x.shards });
      $('r-skill').innerHTML = skillBox(x.id);
      $('r-set').hidden = x.id === S.partner;
      // Before it replaces your partner: both pets' odds against the next bot, as on the Train tab.
      const nb = nextBot();
      if (x.id !== S.partner && nb >= 0) {
        const a = G.winChance(Object.assign({}, S, { partner: x.id }), nb, 150), b = G.winChance(S, nb, 150);
        $('r-line').textContent += ' ' + t('vs {bot} on Auto: {pet} {a}, {partner} {b}.', { bot: L.bots[B.BOTS[nb].id].name, pet: g.name, a: pct(a), partner: G.look(S.partner).name, b: pct(b) });
      }
      play('g-rev', 'cheer', 12, { who: x.id, onEnd: () => idle('g-rev', x.id) });
    } else {
      $('r-one').hidden = true; $('r-ten').hidden = false;
      const fresh = res.filter(x => x.isNew).length, shards = res.reduce((s, x) => s + x.shards, 0);
      $('r-head').textContent = best === 3 ? t('★★★ pulled!') : t('10× summon');
      $('r-grid').innerHTML = res.map((x, i) => `<div class="t${x.rarity}"><div class="mini" id="r10-${i}"></div><span class="nm">${G.look(x.id).name}</span>${x.isNew ? `<em>${t('NEW')}</em>` : x.rankUp ? `<em class="up">${t('RANK UP')}</em>` : '<em class="sh">+' + x.shards + '</em>'}</div>`).join('');
      res.forEach((x, i) => still($('r10-' + i), x.id));
      $('r-sum').textContent = t(fresh === 1 ? '{n} new pet · +{s} shards' : '{n} new pets · +{s} shards', { n: fresh, s: shards });
      $('r-set').hidden = true;
    }
    $('reveal').hidden = false; setInert();
    $('r-ok').focus({ preventScroll: true });
  }
  function closeReveal() {
    $('reveal').hidden = true; delete clips['g-rev'];
    $('capsule').classList.remove('shake', 'open'); $('glow').classList.remove('on');
    busy = false; setInert();
    // Back to the button that pulled; if it's now disabled (last ticket used), the other one, else the tab.
    const back = [pullBtn, 'pull1', 'pull10'].map(id => id && $(id)).find(b => b && !b.disabled) || document.querySelector('.tabs button[data-v="summon"]');
    if (back) back.focus({ preventScroll: true });
    if (pendingDuel) setTimeout(playPendingDuel, 300);
  }
  $('r-ok').addEventListener('click', closeReveal);
  $('r-set').addEventListener('click', () => { if (lastPull && lastPull.length === 1) setPartner(lastPull[0].id); closeReveal(); });
  $('shop').addEventListener('click', e => {
    const b = e.target.closest('button[data-buy]');
    if (!b) return;
    const r = commit(S => G.shopBuy(S, b.dataset.buy)), name = G.look(b.dataset.buy).name;
    if (!r.ok) { if (!r.failed && !r.away) toast(r.reason === 'shards' ? t('Not enough shards yet') : t('Already at max rank')); render(); return; }
    render();
    toast(r.kind === 'new' ? t('{pet} joined your team!', { pet: name }) : t('{pet} ranked up: +1 to every stat', { pet: name }));
  });

  // ---- battle arena ----------------------------------------------------------------------------
  // A wide stage: your pet on the left facing the opponent on the right. On a phone held upright the
  // whole arena is turned sideways (CSS), so you turn the phone to watch.
  // Bot fights are live and semi-auto: battle.js steps one action at a time and you fire the skill when
  // the meter is full (or let Auto do it). The result is recorded when the fight ends; leaving early
  // counts as a loss. Leader duels replay a result that was decided and saved when the workout synced.
  let fight = null;
  let speed = 1;
  let auto = (() => { try { return localStorage.getItem('pulsepal-auto') === '1'; } catch (e) { return false; } })();
  $('a-auto').checked = auto;
  $('ladder').addEventListener('click', e => {
    const b = e.target.closest('button[data-fight]');
    if (b) startFight({ bot: +b.dataset.fight });
  });
  const center = side => { const el = $('f' + side); return { x: el.offsetLeft + el.offsetWidth / 2, y: el.offsetTop + el.offsetHeight * 0.52 }; };
  function setHp(side, hp, max, meter) {
    const w = Math.max(0, hp / max * 100);
    const bar = $('a-bar' + side);
    bar.style.width = w + '%'; bar.classList.toggle('low', w < 30);
    $('a-hp' + side).textContent = `${hp}/${max}`;
    $('a-m' + side).style.width = (meter / B.METER_MAX * 100) + '%';
  }
  function leaderLines(c) {
    const src = LD.leaderById(c.id, c); // a real player leading the area has the plain lines
    return src && src.name === c.name ? src : { intro: t('My record stands. Show me your workout!'), win: t('My record holds. Train and try again!'), lose: t('Your workout beat mine. The area is yours!') };
  }

  // what: { bot: index } or { duel: result from a synced workout }
  function startFight(what) {
    // Never drop a running bot fight silently: a decided one keeps its result, an open one is a loss.
    if (fight && fight.live && !fight.done) {
      if (fight.battle.over) endFight(fight.last); else commit(S => G.finishBotFight(S, fight.bot, false, fight.fid));
    }
    const key = what.duel ? 'duel' : 'bot:' + what.bot;
    let f;
    if (what.duel) {
      const d = what.duel, c = d.leader, lines = leaderLines(c);
      f = {
        key: 'duel', live: false, events: d.events, duel: d, max: [100, 100], pets: [S.partner, c.pet],
        opp: { name: esc(c.name), title: t('Area leader · tier {n}', { n: c.tier }), intro: lines.intro, win: lines.win, lose: lines.lose },
        names: [G.look(S.partner).name, t("{owner}'s {pet}", { owner: c.name, pet: G.look(c.pet).name })]
      };
    } else {
      const st = commit(S => G.startBotFight(S, what.bot, Date.now() & 0x7fffffff));
      if (!st.ok) { if (!st.failed && !st.away) toast(t('Beat the previous bot first.')); return; }
      const bt = L.bots[B.BOTS[what.bot].id];
      f = {
        key: 'bot:' + what.bot, live: true, battle: st.battle, bot: what.bot, fid: st.id, pets: [st.me.pet, st.bot.pet],
        max: [st.battle.f[0].maxHp, st.battle.f[1].maxHp], opp: bt, names: [st.me.name, t("{owner}'s {pet}", { owner: bt.name, pet: st.bot.name })]
      };
    }
    const rematch = !!fight && fight.key === key;
    if (fight) clearTimeout(fight.timer);
    Object.assign(f, { what, i: 0, timer: null, done: false });
    fight = f;
    clearFx();
    $('a-name0').textContent = f.names[0]; $('a-name1').textContent = f.names[1];
    if (f.live) {
      setHp(0, f.max[0], f.max[0], f.battle.f[0].meter); setHp(1, f.max[1], f.max[1], f.battle.f[1].meter);
      const sk = B.skillsOf(f.pets[1]);
      $('say').innerHTML = `<b>${f.opp.name}:</b> “${f.opp.intro}”<small>${t('{title} · their {pet} knows {skill}', { title: f.opp.title, pet: G.look(f.pets[1]).name, skill: sk.active.name })}</small>`;
      $('a-round').textContent = 'VS';
    } else {
      setHp(0, 100, 100, 0); setHp(1, 100, 100, 0);
      const d = f.duel;
      $('say').innerHTML = `<b>${f.opp.name}:</b> “${f.opp.intro}”<small>${t('Best 10 minutes: you {a} vs their record {b}. Each round is one minute of effort.', { a: d.mine.score, b: d.theirs.score })}</small>`;
      $('a-round').textContent = t('Workout duel');
    }
    $('a-skillbox').hidden = !f.live;
    $('a-run').hidden = false; $('a-end').hidden = true;
    // A bot fight can be forfeited; a leader duel is already decided and only replays.
    $('a-quit').textContent = f.live ? t('Forfeit') : t('Close replay');
    $('a-skip').textContent = f.live ? t('Auto-finish') : t('Skip to result');
    $('a-speed').textContent = speed + '×';
    $('arena').hidden = false;
    $('toast').classList.remove('on');
    landscape(true);
    setInert(true);
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    $('a-skip').focus({ preventScroll: true });
    idle('f0', f.pets[0]); idle('f1', f.pets[1]);
    skillUi();
    f.timer = setTimeout(() => nextEvent(f), (rematch ? 500 : 1500) / speed);
  }
  // On phones, ask for full screen sideways where the browser allows it; the CSS turn covers the rest.
  function landscape(on) {
    if (!matchMedia('(pointer:coarse)').matches) return;
    try {
      if (on && !document.fullscreenElement && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape')).catch(() => {});
      } else if (!on && document.fullscreenElement) {
        if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock();
        document.exitFullscreen().catch(() => {});
      }
    } catch (e) { /* not supported: the CSS turn is enough */ }
  }

  // ---- the skill button (semi-auto) ----
  function skillUi() {
    const f = fight;
    if (!f || !f.live) return;
    const b = f.battle, sk = B.skillsOf(f.pets[0]).active, m = b.f[0].meter;
    const ready = B.skillReady(b), queued = b.fire;
    const btn = $('a-skill');
    $('a-skn').textContent = sk.name;
    $('a-skh').textContent = f.done ? '' : queued ? t('Queued!') : ready ? (auto ? t('Auto') : t('Tap!')) : t('charging {p}%', { p: Math.round(m / B.METER_MAX * 100) });
    $('a-skm').style.width = Math.min(100, m / B.METER_MAX * 100) + '%';
    btn.disabled = f.done || !ready || queued;
    btn.classList.toggle('ready', ready && !queued && !f.done);
  }
  $('a-skill').addEventListener('click', () => {
    if (!fight || !fight.live || fight.done) return;
    if (B.fireSkill(fight.battle)) skillUi();
  });
  $('a-auto').addEventListener('change', e => {
    auto = e.target.checked;
    try { localStorage.setItem('pulsepal-auto', auto ? '1' : '0'); } catch (err) { /* fine */ }
    skillUi();
  });

  // ---- effects: each one is a short-lived element on the stage ----
  const FX = {
    burst: '<svg viewBox="-50 -50 100 100"><path d="M0-46 9-15 40-26 20 0 40 26 9 15 0 46-9 15-40 26-20 0-40-26-9-15z" fill="#fff6c2" stroke="#ffb020" stroke-width="5" stroke-linejoin="round"/></svg>',
    slash: '<svg viewBox="-50 -50 100 100"><path d="M-40 30Q0-10 40-40" stroke="#fff" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M-30 42Q8 4 44-22" stroke="#ff7d9e" stroke-width="5" fill="none" stroke-linecap="round"/></svg>',
    flame: '<svg viewBox="-50 -50 100 100"><path d="M0-44C14-24 34-14 30 10 27 32 12 42 0 42S-27 32-30 10C-33-8-14-16-8-34-2-20 6-22 0-44z" fill="#ff8a3d" stroke="#d9481e" stroke-width="4"/><path d="M0-8C8 4 16 10 13 22 10 32 4 34 0 34S-10 32-13 22C-15 12-6 6 0-8z" fill="#ffd447"/></svg>',
    mist: '<svg viewBox="-50 -50 100 100"><g fill="#a8f0c8" stroke="#3fbf86" stroke-width="3" opacity=".9"><circle cx="-18" cy="6" r="20"/><circle cx="10" cy="-8" r="22"/><circle cx="20" cy="16" r="16"/><circle cx="-4" cy="22" r="14"/></g></svg>',
    honey: '<svg viewBox="-50 -50 100 100"><g fill="#ffc531" stroke="#c98a00" stroke-width="3"><path d="M0-30C10-14 18-4 18 8A18 18 0 0 1-18 8C-18-4-10-14 0-30z"/><circle cx="-30" cy="-12" r="8"/><circle cx="32" cy="-6" r="7"/><circle cx="-24" cy="28" r="6"/><circle cx="28" cy="30" r="8"/></g></svg>',
    star: '<svg viewBox="-50 -50 100 100"><path d="M0-40 11-12 40-12 17 6 26 36 0 18-26 36-17 6-40-12-11-12z" fill="#ffd447" stroke="#fff" stroke-width="4" stroke-linejoin="round"/></svg>',
    sparkle: '<svg viewBox="-50 -50 100 100"><g fill="#7ef0b0" stroke="#fff" stroke-width="2"><path d="M-22 10l4-14 4 14 14 4-14 4-4 14-4-14-14-4z"/><path d="M18-14l3-10 3 10 10 3-10 3-3 10-3-10-10-3z"/><path d="M14 26l2-7 2 7 7 2-7 2-2 7-2-7-7-2z"/></g></svg>',
    stun: '<svg viewBox="-50 -50 100 100"><g fill="#ffd447" stroke="#2a1d2b" stroke-width="2"><path d="M-30 0l4-9 4 9 9 2-9 2-4 9-4-9-9-2z"/><path d="M0-12l4-9 4 9 9 2-9 2-4 9-4-9-9-2z"/><path d="M30 0l4-9 4 9 9 2-9 2-4 9-4-9-9-2z"/></g></svg>'
  };
  const later = (f, ms, fn) => setTimeout(() => { if (f === fight) fn(); }, ms);
  function fx(type, side, opts) {
    opts = opts || {};
    const c = center(side), el = document.createElement('div'), ms = (opts.ms || 600) / speed;
    el.className = 'fx fx-' + type + (opts.big ? ' big' : '');
    el.innerHTML = FX[type];
    el.style.left = (c.x + (opts.dx || 0)) + 'px';
    el.style.top = (c.y + (opts.dy || 0)) + 'px';
    el.style.animationDuration = Math.round(ms) + 'ms';
    $('arena-scene').appendChild(el);
    setTimeout(() => el.remove(), ms + 60);
  }
  // A projectile that flies from one pet to the other.
  function shoot(type, from, ms) {
    const a = center(from), b = center(1 - from), el = document.createElement('div');
    el.className = 'fx fx-' + type + ' proj';
    el.innerHTML = FX[type];
    el.style.left = a.x + 'px'; el.style.top = a.y + 'px';
    el.style.setProperty('--dx', (b.x - a.x) + 'px');
    el.style.animationDuration = Math.round(ms / speed) + 'ms';
    $('arena-scene').appendChild(el);
    setTimeout(() => el.remove(), ms / speed + 40);
  }
  // How the attacker's whole body moves across the stage: lunge, hop (high arc), dash (fast), recoil (dodge).
  function move(side, cls, ms) {
    if (RM) return;
    const el = $('f' + side), dx = (center(1 - side).x - center(side).x) * (cls === 'recoil' ? -0.12 : 0.62);
    el.style.setProperty('--dx', dx + 'px');
    el.style.animationDuration = Math.round(ms / speed) + 'ms';
    el.classList.remove('lunge', 'hop', 'dash', 'recoil');
    void el.offsetWidth; // restart the animation
    el.classList.add(cls);
  }
  function shake(big) {
    if (RM) return;
    const s = $('arena-scene');
    s.classList.remove('shake', 'shake-big'); void s.offsetWidth;
    s.classList.add(big ? 'shake-big' : 'shake');
  }
  function clearFx() {
    document.querySelectorAll('#arena-scene .fx, #arena-scene .pop, #arena-scene .banner').forEach(el => el.remove());
    ['f0', 'f1'].forEach(k => $(k).classList.remove('lunge', 'hop', 'dash', 'recoil'));
  }

  function pop(side, text, cls) {
    const c = center(side), el = document.createElement('div');
    el.className = 'pop ' + (cls || '');
    el.textContent = text;
    el.style.left = c.x + 'px';
    el.style.top = (c.y - (cls === 'heal' ? 10 : 60)) + 'px';
    $('arena-scene').appendChild(el);
    setTimeout(() => el.remove(), 1000);
  }
  function banner(text, cls) {
    const el = document.createElement('div');
    el.className = 'banner ' + (cls || ''); el.textContent = text;
    $('arena-scene').appendChild(el);
    setTimeout(() => el.remove(), 1100);
  }

  // How each move looks: how the attacker moves, what flies or falls, and what lands on each hit.
  const LOOK = {
    attack: { move: 'lunge', hit: 'slash' },
    moonhop: { move: 'hop', hit: 'burst', big: true },
    blitz: { move: 'dash', hit: 'slash' },
    honeyslam: { move: 'lunge', hit: 'honey', big: true },
    emberfeint: { shot: 'flame', hit: 'flame' },
    mistbreath: { shot: 'mist', hit: 'mist' },
    shootingstar: { fall: 'star', hit: 'burst' },
    steamblanket: { shot: 'mist', hit: 'mist' },
    layerdash: { move: 'dash', hit: 'slash' },
    sunrise: { move: 'dash', hit: 'burst' },
    tarotoss: { move: 'hop', hit: 'burst', big: true },
    hurdlehop: { move: 'hop', hit: 'slash' },
    goldengloves: { move: 'lunge', hit: 'burst', big: true },
    kopikick: { move: 'dash', hit: 'burst' },
    lunarwaltz: { fall: 'star', hit: 'burst', big: true },
    duel: { move: 'lunge', hit: 'burst' }
  };
  const IMPACT = 260; // ms from the start of a move to the first hit landing

  function nextEvent(f) {
    if (f !== fight || f.done) return;
    let e;
    if (f.live) {
      if (f.battle.over) return;
      e = B.step(f.battle, auto); // Auto fires the skill the moment it is ready, like the win-chance estimate
    } else e = f.events[f.i++];
    if (!e) return;
    f.last = e;
    const sp = speed, a = 'f' + e.actor, tKey = 'f' + e.target;
    const actorPet = f.pets[e.actor], targetPet = f.pets[e.target];
    const kind = G.look(actorPet).kind;
    const who = e.actor === 0 ? t('You') : f.opp.name;
    const showHp = () => { setHp(0, e.hp[0], f.max[0], e.meter[0]); setHp(1, e.hp[1], f.max[1], e.meter[1]); skillUi(); };
    if (!f.live) $('a-round').textContent = t('Minute {n} / {total}', { n: e.minute, total: LD.WINDOW_MIN });

    if (e.kind === 'stunned') {
      $('say').innerHTML = t('{pet} is stunned and loses a turn!', { pet: `<b>${G.look(actorPet).name}</b>` });
      fx('stun', e.actor, { dy: -70, ms: 700 });
      play(a, 'hit', 10 * sp, { who: actorPet, onEnd: () => idle(a, actorPet) });
      showHp();
      f.timer = setTimeout(() => (e.over ? endFight(e) : nextEvent(f)), 800 / speed);
      return;
    }
    const look = LOOK[e.kind === 'skill' ? e.skillId : f.live ? 'attack' : 'duel'] || LOOK.attack;
    if (e.kind === 'skill') banner(e.skill + '!');
    if (f.live) $('say').innerHTML = `<b>${who}:</b> “${e.kind === 'skill' ? e.skill + '!' : L.attack[kind][rand(3)]}”`;
    else $('say').innerHTML = `<b>${e.actor === 0 ? t('Your minute {n}:', { n: e.minute }) : t('{name}’s minute {n}:', { name: f.opp.name, n: e.minute })}</b> ${t('effort {e}', { e: e.effort })}${e.effort >= 4 ? t(', huge!') : ''}<small>${t('Best 10 minutes: you {a} · {name} {b}', { a: f.duel.mine.score, name: f.opp.name, b: f.duel.theirs.score })}</small>`;

    play(a, 'attack', 16 * sp, { who: actorPet, onEnd: () => idle(a, actorPet) });
    if (look.move) move(e.actor, look.move, look.move === 'hop' ? 640 : look.move === 'dash' ? 420 : 520);
    if (look.shot) later(f, 80 / sp, () => shoot(look.shot, e.actor, IMPACT - 60));
    const gap = 170 / sp;
    f.timer = setTimeout(() => {
      if (f !== fight || f.done) return;
      e.hits.forEach((h, k) => {
        later(f, k * gap, () => {
          if (look.fall) fx(look.fall, e.target, { dx: (k - (e.hits.length - 1) / 2) * 26, dy: -40, ms: 420 });
          if (h.dodged) { pop(e.target, t('Miss!'), 'miss'); move(e.target, 'recoil', 320); return; }
          fx(look.hit, e.target, { big: look.big || h.crit, dx: (k - (e.hits.length - 1) / 2) * 18 });
          // A hit fully soaked by a shield (or Toasty Wall) says so instead of "0".
          if (!h.dmg && h.blocked) pop(e.target, t('Blocked!'), 'miss');
          else pop(e.target, (h.crit ? t('Crit!') + ' ' : '') + h.dmg, h.crit || e.kind === 'skill' ? 'crit' : '');
          if (h.crit || look.big || e.kind === 'skill') shake(look.big || (h.crit && e.kind === 'skill'));
        });
      });
      if (!e.dodged && !e.over) play(tKey, 'hit', 14 * sp, { who: targetPet, onEnd: () => idle(tKey, targetPet) });
      [0, 1].forEach(s => { if (e.heal[s] > 0) later(f, 220 / sp, () => { fx('sparkle', s, { dy: -20, ms: 800 }); pop(s, '+' + e.heal[s], 'heal'); }); });
      // Damage sent back (Spiky Guard, Tail Counter, Steam Vent) lands on the attacker after the hits.
      (e.effects || []).filter(x => x.type === 'counter' && x.amount > 0).forEach((x, k) => later(f, (e.hits.length * 170 + 120 + k * 160) / sp, () => { pop(x.side, '-' + x.amount, ''); move(x.side, 'recoil', 260); }));
      if (e.passive) later(f, 350 / sp, () => banner(e.passive.name + '!', 'passive'));
      showHp();
      const extra = (e.effects || []).length ? 450 / sp : 0;
      if (e.over) f.timer = setTimeout(() => endFight(e), (e.hits.length - 1) * gap + 150 + extra);
      else f.timer = setTimeout(() => nextEvent(f), (700 + (e.hits.length - 1) * 170 + (e.passive ? 500 : 0)) / speed);
    }, IMPACT / sp);
  }

  function duelNote(d) {
    if (d.refused) return d.refused; // the server's answer came before the duel was over
    if (d.practice) return d.leader && d.leader.practice ? t('Practice duel: you weren’t at the leader, so there is no reward.') : t('Practice duel with a test workout: no reward, and your challenge stays open.');
    return d.won ? t('You lead this area now! +{n} energy. Your workout is the record to beat.', { n: d.reward }) : t('Your best 10 minutes were not enough. Challenge again and push harder.');
  }
  function endFight(e) {
    if (!fight || fight.done) return;
    const f = fight;
    f.done = true;
    clearTimeout(f.timer);
    const opp = f.opp;
    let won, note;
    if (f.live) {
      won = f.battle.winner === 0;
      const r = commit(S => G.finishBotFight(S, f.bot, won, f.fid));
      if (r.reason === 'settled' || r.away) note = t('This fight ended when FitMon was opened in another tab.');
      else if (!r.ok) { note = t('This result couldn\'t be saved on this phone. Free up space, then tap Save result.'); f.unsaved = true; }
      else if (!won) note = t('Train every day (or bring a pet whose skills suit this fight) and come back.');
      else note = r.firstWin ? t('First win! +{n} energy.', { n: r.reward }) + (f.bot + 1 < B.BOTS.length ? t(' Next bot unlocked.') : t(' Ladder cleared!')) : t('You won.');
    } else {
      won = f.duel.won;
      note = duelNote(f.duel);
    }
    if (e) { setHp(0, e.hp[0], f.max[0], e.meter[0]); setHp(1, e.hp[1], f.max[1], e.meter[1]); }
    const w = won ? 0 : 1, l = 1 - w;
    play('f' + l, 'faint', 12, { who: f.pets[l], hold: true });
    later(f, 400, () => cheerThenIdle('f' + w, f.pets[w]));
    later(f, 300, () => fx('sparkle', w, { dy: -40, ms: 900 }));
    $('a-round').textContent = won ? t('Victory!') : t('Defeat');
    $('say').innerHTML = `<b>${won ? t('You win!') : t('You lost.')}</b> ${opp.name}: “${won ? opp.lose : opp.win}”<small>${note}${e && e.timeout ? t(' (Time ran out: the higher HP share wins, and you win ties.)') : ''}</small>`;
    $('a-run').hidden = true; $('a-end').hidden = false;
    $('a-again').hidden = !f.live;
    $('a-again').textContent = f.unsaved ? t('Save result') : t('Rematch');
    skillUi();
    render();
  }
  $('a-speed').addEventListener('click', () => {
    speed = speed === 1 ? 2 : speed === 2 ? 4 : 1;
    $('a-speed').textContent = speed + '×';
  });
  $('a-skip').addEventListener('click', () => {
    if (!fight || fight.done) return;
    const f = fight;
    clearTimeout(f.timer);
    clearFx();
    let last;
    if (f.live) { const ev = B.runToEnd(f.battle); last = ev.length ? ev[ev.length - 1] : f.last; }
    else last = f.events[f.events.length - 1];
    endFight(last);
  });
  function closeArena() {
    const won = fight && fight.duel && fight.duel.won && !fight.duel.practice;
    if (fight) clearTimeout(fight.timer);
    fight = null;
    clearFx();
    $('arena').hidden = true;
    delete clips.f0; delete clips.f1;
    landscape(false);
    setInert(false);
    render();
    if (pendingDuel) setTimeout(playPendingDuel, 400);
    if (won && NET && !NET.joined()) toast(t('Join online play in the Battle tab within a day to lead this area for everyone.'));
  }
  // While the arena or the scanner is open the screens behind can't be focused or clicked.
  // Worked out from both, so closing one never frees the background under the other.
  function setInert() {
    const on = busy || !$('arena').hidden || !$('scan').hidden || !$('gain').hidden || !$('away').hidden || !$('reveal').hidden || !$('welcome').hidden;
    ['main', '.tabs', '.top'].forEach(sel => { const el = sel[0] === '.' ? document.querySelector(sel) : $(sel); if (el) el.inert = on; });
  }
  $('a-quit').addEventListener('click', () => {
    // Once the battle is decided (final move still animating), leaving keeps the real result.
    if (fight && fight.live && !fight.done && fight.battle.over) {
      endFight(fight.last);
      if (fight.unsaved) return; // the result screen offers "Save result"; Back leaves
    }
    const forfeit = fight && fight.live && !fight.done;
    const duel = fight && !fight.live ? fight.duel : null;
    if (forfeit) commit(S => G.finishBotFight(S, fight.bot, false, fight.fid));
    closeArena();
    if (forfeit) toast(t('You left the fight: it counts as a loss'));
    else if (duel) toast(duelNote(duel));
  });
  // A finished fight whose result couldn't be saved is still marked as running, so it would count as a
  // loss next time. Saving again keeps the real result; leaving tries once more without asking.
  function saveUnsaved() {
    const f = fight;
    if (!f || !f.unsaved) return true;
    const r = commit(S => G.finishBotFight(S, f.bot, f.battle.winner === 0, f.fid));
    // Another tab was opened meanwhile and counted the open fight as a loss: nothing left to save here.
    if (r.reason === 'settled' || r.away) { f.unsaved = false; return 'settled'; }
    if (r.ok) f.unsaved = false;
    return !!r.ok;
  }
  $('a-back').addEventListener('click', () => {
    const kept = saveUnsaved();
    if (!kept) toast(t('The result still couldn\'t be saved, so this fight will count as a loss.'));
    else if (kept === 'settled') toast(t('This fight ended when FitMon was opened in another tab.'));
    closeArena();
  });
  $('a-again').addEventListener('click', () => {
    if (!fight || !fight.live) return;
    if (fight.unsaved) {
      const kept = saveUnsaved();
      if (kept) { $('a-again').textContent = t('Rematch'); toast(kept === 'settled' ? t('This fight ended when FitMon was opened in another tab.') : t('Result saved')); render(); }
      return;
    }
    startFight(fight.what);
  });

  // ---- syncing workouts (sample data until the server exists) ----
  // A synced workout may settle an open leader challenge; then the duel plays in the arena.
  // A duel waits until the arena is free, so it never replaces a running bot fight.
  let pendingDuel = null;
  function playPendingDuel() {
    if (!pendingDuel || busy || !$('reveal').hidden || (fight && !$('arena').hidden) || !$('scan').hidden || !$('gain').hidden) return;
    const d = pendingDuel; pendingDuel = null;
    startFight({ duel: d });
  }
  // Adds a workout (scanned from the watch, or a sample) and shows what it earned.
  // If the browser won't save, the import is undone so the same code can be scanned again later.
  // opts.watch: it came from the watch's code, so the sheet says when to tap Scanned there.
  // opts.quiet: the caller shows refusals itself (the scanner keeps them on screen).
  function takeWorkout(w, opts) {
    opts = opts || {};
    const res = commit(S => { const r = G.addWorkout(S, w, Date.now()); return Object.assign({ ok: !r.future && !r.duplicate && !r.tooOld }, r); });
    if (res.future) { if (!opts.quiet) toast(t('This workout is dated in the future. Check the time on your watch.')); return res; }
    if (res.duplicate) { if (!opts.quiet) toast(t('This workout was already synced')); return res; }
    if (res.tooOld) { if (!opts.quiet) toast(t('This workout is older than the last 1,000 this phone remembers, so it can\'t be added.')); return res; }
    if (res.failed) return res;
    if (res.away) { if (!opts.quiet) toast(t('FitMon is open in another tab')); return res; }
    render();
    // From now on there is something to lose: ask the browser not to clear it when space runs low.
    if (opts.watch && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    play('g-home', 'run', 12, { onEnd: () => cheerThenIdle('g-home') });
    if (res.duel) pendingDuel = res.duel;
    showGain(res, opts.watch);
    // Online: a win against an area leader is sent to the server, which has the final say. Not joined yet:
    // it waits on this phone, and counts if you join within a day.
    const d = res.duel;
    if (NET && d && d.won && !d.practice && opts.code && d.leader) {
      const c = d.leader;
      NET.claim({ area: c.id, code: opts.code, since: c.since, at: isFinite(c.lat) ? { lat: c.lat, lng: c.lng } : null }).then(claimOutcomes);
    }
    return res;
  }
  function syncWorkout(level) { return takeWorkout(G.sampleWorkout(Math.random, level, Date.now())); }
  const clock = sec => Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0');

  // ---- what a workout earned: energy, bonuses, and what it buys now ----
  const bolt16 = BOLT.replace('<svg', '<svg width="16" height="16" fill="#f5b400"');
  function drillsAffordable() {
    // Same rules as training: daily double drills first, and no stat past the cap.
    const s = Object.assign({}, S.owned[S.partner]);
    let e = S.energy, n = 0, doubles = G.dailyLeft(S);
    while (n < 20) {
      const open = G.STATS.filter(k => s[k] < G.STAT_MAX);
      if (!open.length) break;
      const k = open.reduce((a, b) => G.trainCost(s[b]) < G.trainCost(s[a]) ? b : a);
      const c = G.trainCost(s[k]);
      if (e < c) break;
      e -= c; s[k] = Math.min(G.STAT_MAX, s[k] + (doubles > 0 ? 2 : 1)); doubles--; n++;
    }
    return n;
  }
  function showGain(res, fromWatch) {
    const b = res.bonus || {}, e = res.entry.e, rows = [];
    $('g-head').textContent = res.demo ? t('Demo workout added') : t('Workout saved');
    rows.push(res.demo ? t('Fake heart rate: no energy') : `${t('Workout, {min} min', { min: res.entry.min })}<b>+${e} ${bolt16}</b>`);
    if (b.daily) rows.push(`${t('Daily workout bonus')}<b>+${b.daily} ${bolt16}</b>`);
    if (b.pb) rows.push(b.pb.bonus ? `${t('New best 10 minutes: {s} (was {o})', { s: b.pb.score, o: b.pb.old })}<b>+${b.pb.bonus} ${bolt16}</b>` : `${t('Your best 10 minutes: {s}', { s: b.pb.score })}<b>${t('set')}</b>`);
    if (b.capsule) {
      const c = b.capsule, nm = G.look(c.id).name, got = '+' + c.shards + ' ' + GEM.replace('<svg', '<svg width="14" height="14" fill="#6446d4"');
      rows.push(`${t('Watch capsule: {pet} {stars}', { pet: nm, stars: stars(c.rarity) })}<b class="tk">${c.isNew ? t('new pet!') : c.rankUp ? t('rank up') + ' · ' + got : got}</b>`);
    } else if (b.capsuleMissed) rows.push(`<small>${b.capsuleMissed === 'late' ? t('This workout\'s capsule was synced more than 2 days late, so it is empty.') : t('Today\'s capsule was already collected.')}</small>`);
    if (b.first) rows.push(`${t('First workout ever')}<b class="tk">${t('free summon!')}</b>`);
    if (b.week) rows.push(`${t('Weekly goal: {n} workout days', { n: G.WEEK_GOAL_DAYS })}<b class="tk">${t('free summon!')}</b>`);
    if (res.entry.sample) rows.push(`<small>${t('Test workout: energy only, no bonuses or records.')}</small>`);
    else if (b.short) {
      // Say exactly what was missing: the length, the effort, or both.
      const miss = [];
      if (b.sec < G.BONUS_MIN * 60) miss.push(t('{a} of {b}:00 long', { a: clock(b.sec), b: G.BONUS_MIN }));
      if (b.effort < G.BONUS_EFFORT) miss.push(t('effort {a} of {b}', { a: b.effort, b: G.BONUS_EFFORT }));
      rows.push(`${t('No bonus this time')}<b>${miss.join(' · ')}</b>`);
      rows.push(`<small>${t('Work out for at least {m} minutes with {e}+ effort in your best 10 minutes to earn bonuses, count for the weekly goal and set records.', { m: G.BONUS_MIN, e: G.BONUS_EFFORT })}</small>`);
    }
    if (res.challengeWaits) rows.push(`<small>${{
      early: t('It started before you tapped Challenge, so it can\'t settle your leader challenge.'),
      late: t('It started more than {h} hours after you tapped Challenge, so it can\'t settle your leader challenge.', { h: LD.CHALLENGE_HOURS }),
      rest: t('No heart-rate effort, so it can\'t settle your leader challenge. The challenge is still open.'),
      short: t('Under {m} minutes, so it can\'t settle your leader challenge. The challenge is still open.', { m: LD.WINDOW_MIN })
    }[res.challengeWaits]}</small>`);
    $('g-total').textContent = '+' + (e + (b.energy || 0));
    $('g-list').innerHTML = rows.map(r => `<li>${r}</li>`).join('');
    // What it buys: drills now affordable and progress to the next summon.
    const drills = drillsAffordable(), cost = GA.COST[1], dn = drills >= 20 ? '20+' : drills;
    const toPull = S.tickets > 0 ? t('Free summons ready: {n}', { n: S.tickets }) : S.energy >= cost ? t('Enough for a summon!') : t('Next summon: {e}/{c}', { e: S.energy, c: cost });
    $('g-next').innerHTML = `<div class="gp"><i style="width:${S.tickets > 0 ? 100 : Math.min(100, S.energy / cost * 100)}%"></i></div><small>${toPull} · ${t(drills === 1 ? '{n} drill affordable' : '{n} drills affordable', { n: dn })}</small>`;
    const week = Math.min(G.WEEK_GOAL_DAYS, b.weekDays || 0);
    $('g-week').textContent = b.week ? '' : t('This week: {d}/{n} workout days', { d: week, n: G.WEEK_GOAL_DAYS });
    $('g-watch').hidden = !fromWatch;
    $('g-ok').textContent = res.duel ? t('To the duel!') : t('Nice!');
    $('gain').hidden = false; setInert();
    $('g-ok').focus({ preventScroll: true });
  }
  $('g-ok').addEventListener('click', () => {
    $('gain').hidden = true; setInert();
    // Straight into the duel, so nothing else (a summon) can start in between.
    if (pendingDuel) playPendingDuel();
  });

  // ---- scanning the watch's QR code ----
  // Live camera needs https (or localhost). Over plain http, "Use a photo" still works: the phone's
  // camera app takes the picture and the code is read from it. jsQR loads only when first needed.
  const SY = window.PulseSync;
  const scan = { stream: null, timer: 0, session: 0, canvas: document.createElement('canvas') };
  let jsqrLoad = null;
  function loadJsQR() {
    if (window.jsQR) return Promise.resolve(window.jsQR);
    if (!jsqrLoad) jsqrLoad = new Promise((ok, fail) => {
      const el = document.createElement('script');
      el.src = 'vendor/jsQR.min.js';
      el.onload = () => window.jsQR ? ok(window.jsQR) : fail(new Error('jsQR'));
      el.onerror = () => { jsqrLoad = null; fail(new Error('jsQR')); };
      document.head.appendChild(el);
    });
    return jsqrLoad;
  }
  // Reads a QR code from an image or video frame, scaled down so big photos stay quick.
  function readCode(src, w, h, max) {
    const k = Math.min(1, max / Math.max(w, h)), cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
    const c = scan.canvas; c.width = cw; c.height = ch;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(src, 0, 0, cw, ch);
    const hit = window.jsQR(g.getImageData(0, 0, cw, ch).data, cw, ch, { inversionAttempts: 'attemptBoth' });
    return hit ? hit.data : null;
  }
  function scanMsg(text) { $('scan-msg').textContent = text; }
  // Each opening of the scanner is a session. Callbacks from an older session (a camera that answers
  // after Cancel, a photo read after closing) are dropped, and any camera they bring is stopped.
  const live = id => id === scan.session && !$('scan').hidden;
  function openScan() {
    if (!SY) return;
    if (NET && NET.joined() && S.challenge) NET.leaders([S.challenge.id], fresh);
    const id = ++scan.session;
    lastBad = { text: '', at: 0 };
    $('scan').hidden = false; setInert();
    $('scan-cam').hidden = true;
    scanMsg(t('Point the camera at the QR code on your watch.'));
    startCamera(id);
  }
  function startCamera(id) {
    loadJsQR().then(() => {
      if (!live(id) || scan.stream) return;
      if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        scanMsg(t('Live scanning needs an HTTPS page. Tap “Use a photo” instead.'));
        return;
      }
      return navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false }).then(stream => {
        if (!live(id) || scan.stream || document.hidden) { stream.getTracks().forEach(x => x.stop()); return; }
        scan.stream = stream;
        const v = $('scan-video');
        v.srcObject = stream; v.play().catch(() => {});
        $('scan-cam').hidden = false;
        scanMsg(t('Point the camera at the QR code on your watch.'));
        scan.timer = setInterval(scanFrame, 250);
      });
    }).catch(() => {
      if (!live(id)) return;
      scanMsg(window.jsQR ? t('Camera is blocked. Allow it in the browser, or tap “Use a photo”.') : t('Could not load the QR reader. Check your connection.'));
    });
  }
  function stopCamera() {
    clearInterval(scan.timer); scan.timer = 0;
    if (scan.stream) { scan.stream.getTracks().forEach(x => x.stop()); scan.stream = null; }
    $('scan-video').srcObject = null;
    $('scan-cam').hidden = true;
  }
  function scanFrame() {
    const v = $('scan-video');
    if (!scan.stream || !v.videoWidth) return;
    const text = readCode(v, v.videoWidth, v.videoHeight, 720);
    if (text) gotCode(text, scan.session);
  }
  function closeScan() {
    scan.session++;
    stopCamera();
    $('scan').hidden = true; setInert();
    if (pendingDuel) setTimeout(playPendingDuel, 300);
  }
  // A code was read. Wrong codes, and workouts the phone couldn't keep, leave the scanner open with the
  // reason. Only once the workout is safely saved (or was already here) does the phone buzz and say to
  // tap Scanned on the watch, so the watch never lets go of a workout the phone doesn't have.
  let lastBad = { text: '', at: 0 };
  // photo: a picture the player just chose, which always gets a fresh try.
  function gotCode(text, id, photo) {
    if (!live(id)) return false;
    const r = SY.decode(text);
    if (!r.ok) {
      scanMsg(r.reason === 'version' ? t('This code is from a newer watch app. Update FitMon on your phone.')
        : r.reason === 'values' ? t('This workout is too long or has impossible numbers, so it can\'t be added.')
        : SY.looksLikeCode(text) ? t('The code didn\'t read cleanly. Hold the phone steady and try again.')
        : t('That isn\'t a FitMon workout code.'));
      return false;
    }
    // The live camera sees a refused code several times a second: retry it every 3 s, not every frame.
    if (!photo && text === lastBad.text && Date.now() - lastBad.at < 3000) return false;
    const res = takeWorkout(r.workout, { watch: true, quiet: true, code: SY.extract(text) });
    if (res.away) { scanMsg(t('FitMon is open in another tab')); return false; } // read again as soon as you play here
    if (res.future || res.failed || res.tooOld) {
      lastBad = { text, at: Date.now() };
      scanMsg(res.future ? t('This workout is dated in the future. Check the time on your watch.')
        : res.tooOld ? t('This workout is older than the last 1,000 this phone remembers, so it can\'t be added.')
        : t('Couldn\'t save on this phone. Free up space or leave private mode, then scan again. Don\'t tap Scanned on the watch yet.'));
      return false;
    }
    if (navigator.vibrate) navigator.vibrate(60);
    closeScan();
    if (res.duplicate) toast(t('Already on this phone. Tap “Scanned” on your watch.'));
    return true;
  }
  $('scan-cancel').addEventListener('click', closeScan);
  $('scan-photo-btn').addEventListener('click', () => $('scan-photo').click());
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('scan').hidden) closeScan(); });
  $('scan-photo').addEventListener('change', e => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    const id = scan.session;
    if (!f || !live(id)) return;
    scanMsg(t('Reading the photo…'));
    loadJsQR().then(() => new Promise((ok, fail) => {
      const img = new Image(), url = URL.createObjectURL(f);
      img.onload = () => { URL.revokeObjectURL(url); ok(img); };
      img.onerror = () => { URL.revokeObjectURL(url); fail(new Error('image')); };
      img.src = url;
    })).then(img => {
      // Try a smaller and a larger size: photos of a small screen read better at one or the other.
      const text = readCode(img, img.naturalWidth, img.naturalHeight, 800) || readCode(img, img.naturalWidth, img.naturalHeight, 1600);
      if (!live(id)) return;
      if (!text) scanMsg(t('No QR code found in that photo. Fill the frame with the watch and try again.'));
      else gotCode(text, id, true);
    }).catch(() => { if (live(id)) scanMsg(t('Could not read that photo.')); });
  });
  // Leaving the page (or opening the phone's camera app for a photo) pauses the live camera; coming back resumes it.
  document.addEventListener('visibilitychange', () => {
    if ($('scan').hidden) return;
    if (document.hidden) stopCamera();
    else startCamera(scan.session);
  });
  // Opened from a link in the watch's code (when the watch has SYNC_URL set): add it, then tidy the address.
  // The w= part is removed from the address only once the workout is saved (or was already there).
  const linked = () => !!SY && /[#?&]w=/.test(location.href);
  function linkedWorkout() {
    if (!linked() || !$('welcome').hidden) return;
    const r = SY.decode(location.href);
    const res = r.ok ? takeWorkout(r.workout, { watch: true, code: SY.extract(location.href) }) : null;
    if (!r.ok) toast(t('That isn\'t a FitMon workout code.'));
    // Keep the link while the workout could still be added later: not saved, another tab playing, or the
    // watch clock ahead (it stops being "in the future" once the time comes).
    if (res && (res.failed || res.away || res.future)) return;
    try {
      const u = new URL(location.href);
      u.searchParams.delete('w');
      if (/(^#|&)w=/.test(u.hash)) u.hash = '';
      history.replaceState(null, '', u.pathname + u.search + u.hash);
    } catch (e) { /* ignore */ }
  }
  window.addEventListener('hashchange', linkedWorkout);
  // The watch's link opened where no game is saved yet: a new player, or one whose phone opened another
  // browser than usual. Ask before a second game starts here.
  const IN_APP = /MicroMessenger|QQ\/|Weibo|DingTalk|Feishu|Lark|AlipayClient|FBA[NV]|Instagram|Line\/|BytedanceWebview/i.test(navigator.userAgent);
  function welcome() {
    $('w-app').hidden = !IN_APP; $('w-link').hidden = !linked();
    $('welcome').hidden = false; setInert();
    $('w-start').focus({ preventScroll: true });
  }
  $('w-start').addEventListener('click', () => { $('welcome').hidden = true; setInert(); linkedWorkout(); });
  $('w-copy').addEventListener('click', () => copyText(location.href).then(() => toast(t('Link copied. Open it in the browser where you play.')), () => toast(t('Copying isn’t allowed here. Copy the address of this page instead.'))));

  // ---- first steps and backup ------------------------------------------------------------------
  $('s-watch').hidden = !window.FITMON_WATCH_APP;
  if (window.FITMON_WATCH_APP) $('s-watch').href = window.FITMON_WATCH_APP;
  $('s-summon').addEventListener('click', () => go('summon'));
  function copyText(text) {
    const old = () => { // older browsers, and pages without https
      const a = document.createElement('textarea');
      a.value = text; a.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(a); a.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { /* refused */ }
      a.remove();
      return ok ? Promise.resolve() : Promise.reject(new Error('copy'));
    };
    return navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(text).catch(old) : old();
  }
  const BK = window.PulseBackup, ACC = window.PulseNet, BK_KEY = 'pulsepal-backup', BK_DAYS = 30;
  // Next to "Back up": when that last happened. Pink once there is something to lose and no recent backup.
  function backupAge() {
    let at = 0;
    try { at = +localStorage.getItem(BK_KEY) || 0; } catch (e) { /* storage off */ }
    const days = Math.floor((Date.now() - at) / 864e5);
    $('bk-when').textContent = !at ? t('no backup yet') : days < 1 ? t('backed up today') : t(days === 1 ? '{n} day ago' : '{n} days ago', { n: days });
    $('bk-when').classList.toggle('due', S.feed.length >= 3 && (!at || days >= BK_DAYS));
  }
  function backupText() { refresh(); return BK.make({ save: S, online: ACC.backup(), at: Date.now() }); }
  function backedUp(msg) { try { localStorage.setItem(BK_KEY, Date.now()); } catch (e) { /* storage off */ } backupAge(); toast(msg); }
  $('bk-copy').addEventListener('click', () => {
    const text = backupText();
    copyText(text).then(() => backedUp(t('Backup copied. Paste it into your notes.')), () => {
      $('bk-in').value = text; $('bk-in').select();
      toast(t('Copy the selected text yourself: this browser doesn’t allow it.'));
    });
  });
  $('bk-file').addEventListener('click', () => {
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([backupText()], { type: 'text/plain' }));
    a.href = url; a.download = 'fitmon-backup-' + new Date().toISOString().slice(0, 10) + '.txt';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    // Browsers inside other apps often drop downloads without a word, so there it doesn't count as a backup.
    if (IN_APP) toast(t('This app may block downloads. Use “Copy backup” instead.'));
    else backedUp(t('Backup file sent to your downloads. Check that it’s there.'));
  });
  function restore(text) {
    const r = BK.read(text);
    if (!r.ok) {
      toast(r.reason === 'check' ? t('This backup is incomplete or damaged. Copy all of it and try again.')
        : r.reason === 'version' ? t('This backup is from a newer FitMon. Reload this page and try again.') : t('That isn’t a FitMon backup.'));
      return;
    }
    const next = G.sanitize(r.save), d = new Date(r.at);
    if (!confirm(t('Replace the game in this browser with the backup from {date}? It has {n} pets and {e} energy.', { date: d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(), n: Object.keys(next.owned).length, e: next.energy }))) return;
    const before = JSON.stringify(S);
    if (!commit(() => { S = next; return { ok: true }; }).ok) return;
    if (!ACC.restore(r.online)) {
      commit(() => { S = G.sanitize(JSON.parse(before)); return { ok: true }; });
      render();
      toast(t('Couldn\'t save on this phone, so nothing changed. Free up space or leave private mode, then try again.'));
      return;
    }
    if (r.online && r.online.player) { online.lost = []; online.error = online.gone = false; } // that was another account
    $('bk-in').value = '';
    render();
    idle('g-home'); idle('g-train');
    toast(t('Your game is back!'));
    netSync(true);
  }
  $('bk-load').addEventListener('click', () => restore($('bk-in').value));
  $('bk-open').addEventListener('click', () => $('bk-pick').click());
  $('bk-pick').addEventListener('change', e => {
    const f = e.target.files && e.target.files[0];
    if (f) f.text().then(text => { e.target.value = ''; restore(text); }, () => toast(t('That isn’t a FitMon backup.')));
  });

  // ---- area leaders on the map ---------------------------------------------------------------
  // Your position stays in this page only; it is never saved or sent anywhere except the map tile server.
  const SAMPLE = { lat: 1.2966, lng: 103.7764 }; // shown until you share your location
  const map = { pos: null, sample: true, pretend: false, lost: false, leaflet: null, me: [], pins: {}, list: [] };
  const fmtDist = m => m < 1000 ? m + ' m' : (m / 1000).toFixed(1) + ' km';
  const bars = mins => `<span class="spark">${mins.map(x => `<i style="height:${Math.max(6, x / 5 * 100)}%"></i>`).join('')}</span>`;
  function challengeCard() {
    const el = $('challenge');
    if (view !== 'battle') return;
    if (G.challengeStale(S) && commit(S => { G.cancelChallenge(S); return { ok: true }; }).ok) toast(t('Your leader challenge ran out of time'));
    const c = S.challenge;
    if (!c) { el.hidden = true; return; }
    const open = G.challengeOpen(S);
    const left = Math.max(0, c.since + LD.CHALLENGE_HOURS * 3600000 - Date.now());
    const h = Math.floor(left / 3600000), m = Math.floor(left % 3600000 / 60000);
    const best = LD.bestWindow(c.record.effortByMin), about = t('That is like 10 minutes averaging zone {z}.', { z: (best.score / 10).toFixed(1) }) + ' ' + t('Push only as hard as feels safe for you.');
    el.hidden = false;
    setHtml(el, `<h2>${c.practice ? t('Practice: {name}', { name: esc(c.name) }) : t('Challenge: {name}', { name: esc(c.name) })} <small>${open ? t('{h}h {m}m to start', { h, m }) : t('time is up')}</small></h2>` +
      (open && c.practice ? `<p class="note" style="margin-top:0">${t('Start a workout with your watch now and see if your best 10 minutes beat <b>{s}</b>. This is practice: it wins no extra energy and no area. For a real challenge, tap “Use my location” and go to a leader.', { s: best.score })} ${about}</p>`
        : open ? `<p class="note" style="margin-top:0">${t('Start a workout with your watch now. If your best 10 minutes beat <b>{s}</b>, you take the area and +{r} energy. Pet stats don\'t count here, only your effort.', { s: best.score, r: c.reward })}` +
        ` ${about}` +
        (S.best.score ? ' ' + (LD.beatsRecord(S.best.score, best.score) ? t('Your best so far is {p}: you have beaten this before.', { p: S.best.score }) : best.score >= LD.PERFECT ? t('Your best so far is {p}. Match {s} to win.', { p: S.best.score, s: best.score }) : S.best.score === best.score ? t('Your best so far ties this: go above {s} to win.', { s: best.score }) : t('Your best so far is {p}: beat it by more than {d}.', { p: S.best.score, d: Math.round((best.score - S.best.score) * 100) / 100 })) : '') + '</p>'
        : `<p class="note" style="margin-top:0">${t('No new workouts count now. A workout you started in time still counts when it syncs (within a day).')}</p>`) +
      `<div class="rec"><span>${t('Their best 10 min')}</span>${bars(best.mins)}<b>${best.score}</b></div>` +
      `<p class="note">${t('Effort per minute: zone 1 = 1 … zone 5 = 5, so 10 minutes in zone 3 scores 30.')}</p>` +
      `<button class="btn" data-scan="1">${t('Scan watch QR')}</button>` +
      (open && TEST ? `<div class="row2"><button class="btn ghost small" data-sync="1.6">${t('Test: easy workout')}</button><button class="btn ghost small" data-sync="4.3">${t('Test: hard workout')}</button></div>` : '') +
      `<button class="btn small ghost giveup" data-giveup="1">${t('Give up')}</button>`);
  }
  $('challenge').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.scan) openScan();
    else if (b.dataset.sync) syncWorkout(+b.dataset.sync);
    else if (b.dataset.giveup) { if (commit(S => { G.cancelChallenge(S); return { ok: true }; }).ok) toast(t('Challenge cancelled')); render(); }
  });
  // ---- online: real players lead areas (net.js; off when config.js sets no API) ----------------
  const NET = window.PulseNet && window.PulseNet.on() ? window.PulseNet : null;
  const esc = v => String(v == null ? '' : v).replace(/[&<>"'`]/g, ch => '&#' + ch.charCodeAt(0) + ';');
  const online = { at: 0, busy: false, lost: [], top: [], error: false, gone: false };
  // What an area is called on this phone. Stations found at run time keep the name they had when you won them.
  function areaName(id) {
    const L = LD.leaderById(id), own = S.areas[id];
    return (L && (L.station || (L.level && (ZH && L.titleZh ? L.titleZh : L.title)))) || (own && own.title) || t('an area');
  }
  // Fresh leader data arrived: update an open challenge's record, then redraw the list.
  function fresh(real) {
    const c = S.challenge, r = c && real[c.id];
    if (r && r.pub !== NET.myId()) commit(S => ({ ok: G.updateChallenge(S, r) }));
    leaderRows();
  }
  // The server didn't accept a win (someone set a higher record first, or the code was refused).
  function claimOutcomes(outs) {
    let changed = false;
    (outs || []).forEach(o => {
      if (o.won || o.error === 'mine') return;
      const id = o.claim.area, area = areaName(id);
      if (!commit(S => ({ ok: G.dropArea(S, id) })).ok) return; // told already, or not yours any more
      changed = true;
      const why = o.won === false && o.record ? t('{name} set a higher record ({s}) just before you, so {area} stays theirs.', { name: o.record.name, s: o.record.score, area })
        : t('Your win at {area} couldn’t be confirmed online, so the area isn’t yours.', { area });
      // Its duel hasn't been shown to the end: that says it, instead of "You lead this area now!".
      const duel = [pendingDuel, fight && !fight.done && fight.duel].find(d => d && d.won && !d.practice && d.leader && d.leader.id === id);
      if (duel) duel.refused = why; else toast(why);
    });
    if (changed) render();
  }
  // Send waiting wins, then ask which areas you lead and who took any from you.
  function netSync(force) {
    if (!NET || away || !NET.joined() || document.hidden || (!force && Date.now() - online.at < 60000)) return;
    if (online.busy) { online.again = online.again || !!force; return; }
    online.busy = true; online.again = false;
    let first = false;
    try { first = localStorage.getItem('fitmon-online') !== '1'; } catch (e) { /* storage off */ }
    NET.flush().then(claimOutcomes)
      .then(() => NET.sync({ pet: S.partner }))
      .then(b => {
        if (away) return; // the tab that plays now asks for itself
        b.lost.reverse().forEach(x => { x.title = areaName(x.area); }); // newest first
        let gone = [];
        // Not saved: another tab plays now, or this phone is full. The news then comes again with the next answer.
        if (!commit(S => { gone = G.syncAreas(S, b.areas, NET.waiting().concat(b.more ? Object.keys(S.areas) : [])); return { ok: true }; }).ok) return;
        try { localStorage.setItem('fitmon-online', '1'); } catch (e) { /* storage off */ }
        b.seen();
        // Areas won before online play don't carry over (the server never saw those workouts), except the last day's wins.
        if (first && gone.length) toast(t('Online play is on! Areas you won offline don’t carry over: win them again to lead them for everyone.'));
        if (b.lost.length) {
          online.lost = b.lost.concat(online.lost).slice(0, 5);
          const x = b.lost[0];
          toast(t('{name} took {area} from you (record {s}). Win it back!', { name: x.by, area: x.title, s: x.score }));
        }
        online.error = online.gone = false;
        render();
      })
      .catch(e => {
        if (e && e.moved) { online.again = true; return; } // a backup brought another account: ask again for that one
        online.error = true; online.gone = !!(e && e.gone); onlineCard();
      })
      .then(() => { online.busy = false; online.at = Date.now(); if (online.again) netSync(true); });
  }
  function onlineCard() {
    const el = $('ld-online');
    el.hidden = !NET;
    if (!NET || view !== 'battle') return;
    const old = NET.old(), invite = !NET.joined() || online.gone;
    el.classList.toggle('invite', invite);
    if (invite) {
      setHtml(el, `<b>${online.gone ? t('The server no longer knows this account.') : old ? t('Keep playing online?') : t('Play online?')}</b>` +
        `<p class="note">${online.gone ? t('Unused accounts are removed after half a year. Join again to get a new one; your pets and energy stay.') : old ? t('An earlier version of FitMon made an online account on this phone. It is paused until you choose: join to keep it, or delete it.') : t('Real players lead areas too. Join to see them and to show your wins to everyone.')}</p>` +
        `<p class="note">${t('When you win an area, FitMon sends that area and the workout’s code: start time, length, average heart rate and best 10 minutes. Others see a random name, your pet and those 10 minutes. You can leave and delete it at any time.')} <a href="privacy.html">${t('Privacy')}</a></p>` +
        `<button class="btn join" id="ld-join">${t('Join online play')}</button>` + (old ? `<button class="btn ghost small" id="ld-leave">${t('Delete the account')}</button>` : ''));
      return;
    }
    online.top = NET.top(list => { online.top = list; onlineCard(); });
    const listOpen = !!el.querySelector('details[open]');
    if (!setHtml(el, `<p class="note">${t('Playing online as <b>{name}</b>.', { name: esc(NET.name()) })}` +
      (online.error ? ` <small>${t('Offline right now: wins are sent when you are back online.')}</small>` : '') + '</p>' +
      `<div class="row2"><button class="btn ghost small" id="ld-name">${t('New name')}</button><button class="btn ghost small" id="ld-leave">${t('Leave online play')}</button></div>` +
      online.lost.map(x => `<p class="note lost">${t('{name} took {area} from you (record {s}). Win it back!', { name: esc(x.by), area: esc(x.title), s: x.score })}</p>`).join('') +
      (online.top.length ? `<details class="top"><summary>${t('Top area leaders')}</summary><ol>` +
        online.top.map(p => `<li${p.pub && p.pub === NET.myId() ? ' class="me"' : ''}><b>${esc(p.name)}</b> · ${p.areas === 1 ? t('1 area') : t('{n} areas', { n: p.areas })}</li>`).join('') + '</ol></details>' : ''))) return;
    const list = el.querySelector('details');
    if (list) list.open = listOpen;
  }
  const noServer = () => toast(t('Couldn’t reach the FitMon server. Try again later.'));
  $('ld-online').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const wait = p => { b.disabled = true; return p.catch(noServer).then(() => { b.disabled = false; leaderRows(); }); };
    if (b.id === 'ld-join') {
      if (online.gone) { NET.forgetMe(true); online.lost = []; }
      wait(NET.join(S.partner).then(() => { online.gone = online.error = false; netSync(true); toast(t('You are now {name}', { name: NET.name() })); }));
    } else if (b.id === 'ld-name') wait(NET.newName().then(r => toast(t('You are now {name}', { name: r.name }))));
    else if (b.id === 'ld-leave' && confirm(t('Leave online play? Your name, areas and records are deleted from the server. Everything on this phone stays.'))) {
      wait(NET.leave().then(mine => { if (!mine) return; online.lost = []; online.error = false; toast(t('You left online play. Everything on the server is deleted.')); }));
    }
  });
  window.addEventListener('online', () => netSync(true));
  setInterval(() => netSync(), 5 * 60000);

  // Drawn again on every GPS update, so rows, pins and the open list are left alone unless they changed
  // (a row replaced between press and release would swallow the tap). Distances are filled in afterwards.
  function leaderRows() {
    if (view !== 'battle') return;
    challengeCard();
    const here = map.pos || SAMPLE;
    map.list = LD.leadersNear(here.lat, here.lng).slice(0, 8).map(ld => G.areaLeader(S, ld));
    // Above the stations: the region (city N/S/E/W/Central) and country leaders of where you are.
    // You are inside both, so distance doesn't matter; they open once you lead enough areas below.
    // Only station areas count for them, so without stations around they show only if you are on your way there.
    const stations = map.list.some(ld => /^S_/.test(ld.id)), city = LD.bigLeaders(here.lat, here.lng);
    map.big = city.map(ld => G.areaLeader(S, Object.assign(ld, { distanceM: 0 }))).filter(ld => stations || ld.mine || G.unlockOf(S, ld).have);
    // Online: areas real players lead show them (and their record) instead of the generated leader.
    if (NET && NET.joined()) {
      const real = NET.leaders(map.list.concat(map.big).map(ld => ld.id), fresh);
      const me = NET.myId();
      const withReal = ld => { const r = real[ld.id]; return !r || ld.mine || (me && r.pub === me) ? ld : Object.assign({}, ld, { name: r.name, pet: r.pet, record: { effortByMin: r.effort, score: r.score }, real: true }); };
      map.list = map.list.map(withReal); map.big = map.big.map(withReal);
    }
    onlineCard();
    const portrait = ld => still($('ldp-' + ld.id), ld.pet);
    setRows($('big-leaders'), map.big, ld => {
      const u = G.unlockOf(S, ld), open = waiting(ld), ready = !u || u.have >= u.need;
      const title = ZH && ld.titleZh ? ld.titleZh : ld.title;
      const what = ld.level === 'region' ? t('Region leader') : t('Country leader');
      let btn;
      if (ld.mine) btn = `<span class="yours">${CROWN} ${t('Yours')}</span>`;
      else if (open) btn = `<span class="yours wait">${t('Waiting')}</span>`;
      else if (ready) btn = `<button class="btn small" data-leader="${ld.id}">${goText()}</button>`;
      else btn = `<span class="yours lock">${u.have}/${u.need}</span>`;
      const need = ld.level === 'region' ? t('Lead {n} station areas in {area} to unlock ({have}/{n}).', { n: u.need, area: title, have: u.have })
        : t('Lead {n} regions of {area} to unlock ({have}/{n}).', { n: u.need, area: title, have: u.have });
      const sub = ld.mine ? t('You lead {area} · your record {s}', { area: title, s: ld.record.score })
        : `${what} · ${title} · ${t('record <b>{s}</b> · +{r}', { s: ld.record.score, r: ld.reward })}${ready ? '' : '<br>' + need}`;
      return { cls: 'bot big ' + ld.level + (ld.mine ? ' mine' : ''), html: `<div class="mini" id="ldp-${ld.id}"></div><span><b>${ld.mine ? t('You') : esc(ld.name)}${ld.real ? ` <em class="real">${t('player')}</em>` : ''} <span class="crownmark">${CROWN}</span></b><small>${sub}</small></span>${btn}` };
    }, portrait);
    setRows($('leaders'), map.list, ld => {
      const near = canGo(ld), open = waiting(ld);
      let btn;
      if (ld.mine) btn = `<span class="yours">${CROWN} ${t('Yours')}</span>`;
      else if (open) btn = `<span class="yours wait">${t('Waiting')}</span>`;
      else btn = `<button class="btn small${near ? '' : ' ghost'}" data-leader="${ld.id}">${near ? goText() : t('Go there')}</button>`;
      let sub = ld.mine ? (ld.station ? ld.title + ' · ' : '') + t('You lead this area · your record {s}', { s: ld.record.score }) : t('{title} · {d} · record <b>{s}</b> · +{r}', { title: ld.title, d: `<span id="ldd-${ld.id}"></span>`, s: ld.record.score, r: ld.reward });
      // Your own best 10 minutes next to their record, so you know which leaders you can already beat.
      if (!ld.mine && S.best.score) sub += ` · <span class="chance ${LD.beatsRecord(S.best.score, ld.record.score) ? 'good' : 'bad'}">${t('your best {p}', { p: S.best.score })}</span>`;
      return { cls: 'bot' + (ld.mine ? ' mine' : ''), html: `<div class="mini" id="ldp-${ld.id}"></div><span><b>${ld.mine ? t('You') : esc(ld.name)}${ld.real ? ` <em class="real">${t('player')}</em>` : ''} <span class="stars">${'★'.repeat(ld.tier)}</span></b><small>${sub}</small></span>${btn}` };
    }, portrait);
    map.list.forEach(ld => { const el = $('ldd-' + ld.id); if (el) el.textContent = fmtDist(ld.distanceM); });
    $('ld-rec').textContent = t('{a} led · {w} W · {l} L', { a: Object.keys(S.areas).length, w: S.leaders.wins, l: S.leaders.losses });
    // In Singapore each MRT/LRT station is an area: say which one you are in.
    const area = LD.areaAt(here.lat, here.lng);
    const reg = area && area.region ? (ZH ? area.region.zh : area.region.name) : '';
    const where = area ? (area.codes.length ? t('You are in the {name} area ({codes}).', { name: area.name, codes: area.codes.join(' ') }) : t('You are in the {name} area.', { name: area.name })) + (reg ? ' ' + t('Region: {r}.', { r: reg }) : '') + ' ' : '';
    $('loc-note').textContent = where + (map.lost ? t('No GPS signal right now: this is your last known place.') + ' ' : '') +
      (noStations[stationTile(here.lat, here.lng)] && city.length && !stations && !LD.inSingapore(here.lat, here.lng) ? t('The metro stations here couldn’t be loaded. Until they are, areas are 1 km squares.') + ' ' : '') + (map.sample
      ? t('Sample area: challenges here are practice only. Tap “Use my location” to see the real leaders near you.')
      : t('Go within {m} m of a leader, tap Challenge, then beat their workout record.', { m: LD.RANGE_M }));
    $('ld-legend').textContent = (area ? t('Each MRT/LRT station is an area. ') : '') + (map.big.length ? t('Lead 3 stations in a region to challenge its leader, and 2 regions to challenge the country leader. ') : '') +
      t('★ = the leader\'s tier (1 to 5): more stars, a harder record and more energy. Beat their best 10 minutes and you become the leader.');
    drawMap();
  }
  function pinHtml(ld, near) {
    return `<div class="pin${near ? ' near' : ''}${ld.mine ? ' mine' : ''}">${P.drawPet(P.makeAnim('idle')[0], G.look(ld.pet), 'pin' + ld.id)}</div>${ld.mine ? '<span class="pin-crown">' + CROWN + '</span>' : ''}`;
  }
  function drawMap() {
    const Lf = window.L, here = map.pos || SAMPLE;
    if (!Lf) { $('map').hidden = true; return; }
    if (!map.leaflet) {
      map.leaflet = Lf.map('map', { zoomControl: false, attributionControl: true }).setView([here.lat, here.lng], 15);
      Lf.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map.leaflet);
      map.me = [
        Lf.circle([here.lat, here.lng], { radius: LD.RANGE_M, color: '#ff7d9e', weight: 2, fillOpacity: 0.08 }).addTo(map.leaflet),
        Lf.marker([here.lat, here.lng], { icon: Lf.divIcon({ className: '', html: '<div class="me-dot"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }) }).addTo(map.leaflet)
      ];
    }
    map.me.forEach(x => x.setLatLng([here.lat, here.lng]));
    Object.keys(map.pins).filter(id => !map.list.some(x => x.id === id)).forEach(id => { map.pins[id].remove(); delete map.pins[id]; });
    map.list.forEach(ld => {
      const near = canGo(ld), key = [ld.pet, !!ld.mine, near].join();
      if (map.pins[ld.id] && map.pins[ld.id].key === key) return;
      if (map.pins[ld.id]) map.pins[ld.id].remove();
      const pin = map.pins[ld.id] = Lf.marker([ld.lat, ld.lng], { icon: Lf.divIcon({ className: 'pin-wrap', html: pinHtml(ld, near), iconSize: [44, 44], iconAnchor: [22, 22] }) });
      pin.key = key;
      pin.on('click', () => { const now = map.list.find(x => x.id === ld.id); if (now) tapLeader(now); }).addTo(map.leaflet);
    });
  }
  // In range, or testing: "pretend I'm there", or the sample area shown before location is shared
  // (so the challenge can be tried without travelling; real leaders still need you to be there).
  function canGo(ld) { return LD.canChallenge(ld) || map.pretend || map.sample; }
  const practising = () => !!(map.sample || map.pretend);
  const goText = () => practising() ? t('Practice') : t('Challenge');
  // Is this leader's challenge open? A practice one doesn't stand in the way of the real one.
  function waiting(ld) { const c = S.challenge; return !!c && c.id === ld.id && G.challengeOpen(S) && (!c.practice || practising()); }
  let confirmLeader = { id: '', at: 0 };
  function tapLeader(ld) {
    if (ld.mine) { toast(t('You lead this area. Others must beat your record {s}', { s: ld.record.score })); return; }
    const same = !!S.challenge && S.challenge.id === ld.id;
    if (waiting(ld)) { toast(t('Do a workout now to settle the challenge')); return; }
    if (!canGo(ld)) {
      if (map.leaflet) map.leaflet.setView([ld.lat, ld.lng], 16);
      toast(t('{name} is {d} away. Go there to challenge!', { name: ld.name, d: fmtDist(ld.distanceM) }));
      return;
    }
    const replacing = !!S.challenge && !S.challenge.practice; // practice is nothing to lose
    // Switching drops the open challenge, so it takes a second tap within a few seconds.
    if (replacing && !(confirmLeader.id === ld.id && Date.now() - confirmLeader.at < 5000)) {
      confirmLeader = { id: ld.id, at: Date.now() };
      toast(same ? t('Time is up. Tap again to start over (a workout from last time won’t count then).') : t('You are already challenging {old}. Tap again to switch to {name}.', { old: S.challenge.name, name: ld.name }));
      return;
    }
    confirmLeader = { id: '', at: 0 };
    const r = commit(S => G.startChallenge(S, ld, { here: practising(), practice: practising() }));
    if (!r.ok) {
      if (r.failed || r.away) return;
      if (r.reason === 'locked') toast(t('Not yet: lead {need} areas below it first ({have}/{need}).', { need: r.need, have: r.have }));
      else toast(t('Get within {m} m of {name} to challenge', { m: LD.RANGE_M, name: ld.name }));
      return;
    }
    render();
    $('main').scrollTop = 0;
    toast(practising() ? t('Practice started: beat {s}. It wins no extra energy and no area.', { s: ld.record.score }) : replacing ? t('New challenge: {name} (the old one is dropped)', { name: ld.name }) : t('Challenge on! Start a workout within {h} h and beat {s}', { s: ld.record.score, h: LD.CHALLENGE_HOURS }));
  }
  $('leaders').addEventListener('click', e => {
    const b = e.target.closest('button[data-leader]');
    const ld = b && map.list.find(x => x.id === b.dataset.leader);
    if (ld) tapLeader(ld);
  });
  $('big-leaders').addEventListener('click', e => {
    const b = e.target.closest('button[data-leader]');
    const ld = b && (map.big || []).find(x => x.id === b.dataset.leader);
    if (ld) tapLeader(ld);
  });

  // ---- metro stations anywhere: asked from OpenStreetMap around you, kept on this phone ----
  // Singapore's stations ship with the app. Elsewhere the phone asks the Overpass API once per ~10 km
  // tile for the metro/light-rail stations within 8 km and keeps them for 30 days. No metro nearby (or
  // no network): the 1 km grid areas are used. Only the tile's centre is sent, never your exact spot.
  const ST_KEY = 'pulsepal-stations-', ST_DAYS = 30, stLoading = {}, noStations = {}; // noStations: tiles that couldn't be asked
  function stationTile(lat, lng) { return (Math.round(lat * 10) / 10).toFixed(1) + '_' + (Math.round(lng * 10) / 10).toFixed(1); }
  // OpenStreetMap names are shown inside HTML, so only plain text gets through (cached rows too).
  const cleanName = v => typeof v === 'string' ? v.replace(/[<>&"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40) : '';
  function cleanStationRow(r) {
    if (!Array.isArray(r) || !/^[nwr]\d{1,12}$/.test(r[0]) || !Number.isFinite(r[3]) || !Number.isFinite(r[4])) return null;
    if (LD.inSingapore(r[3], r[4])) return null; // just across the border: those are built in
    const en = cleanName(r[1]);
    return en ? [r[0], en, cleanName(r[2]), +r[3], +r[4]] : null;
  }
  function useStations(rows) {
    // In Chinese, show the Chinese station name when OpenStreetMap has one.
    const n = LD.addStations(rows.map(cleanStationRow).filter(Boolean).map(r => ZH && r[2] ? [r[0], r[2], r[2], r[3], r[4]] : r));
    if (n) leaderRows();
  }
  function osmRows(data) {
    const seen = [], rows = [];
    (data.elements || []).forEach(x => {
      const tg = x.tags || {}, lat = x.lat != null ? x.lat : x.center && x.center.lat, lng = x.lon != null ? x.lon : x.center && x.center.lon;
      if (!tg.name || lat == null || /construction|proposed|disused|abandoned/.test(Object.keys(tg).join(' '))) return;
      // One area per station: platforms of other lines nearby with the same name join it.
      if (seen.some(s => s.name === tg.name && LD.distanceM(lat, lng, s.lat, s.lng) < 500)) return;
      seen.push({ name: tg.name, lat, lng });
      const cjk = /[㐀-鿿]/.test(tg.name);
      rows.push([x.type[0] + x.id, tg['name:en'] || tg.name, tg['name:zh'] || (cjk ? tg.name : ''), Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5]);
    });
    return rows;
  }
  function loadStations(lat, lng) {
    if (LD.inSingapore(lat, lng)) return;
    const tile = stationTile(lat, lng);
    if (stLoading[tile]) return;
    stLoading[tile] = true;
    try {
      const kept = JSON.parse(localStorage.getItem(ST_KEY + tile) || 'null');
      if (kept && Date.now() - kept.at < ST_DAYS * 864e5 && Array.isArray(kept.rows)) { useStations(kept.rows); return; }
    } catch (e) { /* fetch again */ }
    const [tl, tg] = tile.split('_').map(Number);
    const q = `[out:json][timeout:25];nwr["railway"="station"]["station"~"subway|light_rail|monorail"](around:8000,${tl},${tg});out center tags;`;
    fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })
      .then(r => r.ok ? r.json() : Promise.reject(new Error('overpass ' + r.status)))
      .then(data => {
        const rows = osmRows(data);
        try { localStorage.setItem(ST_KEY + tile, JSON.stringify({ at: Date.now(), rows })); } catch (e) { /* not kept */ }
        const failed = noStations[tile];
        delete noStations[tile];
        useStations(rows);
        if (failed) leaderRows(); // the note goes, even if there is no station here
      })
      .catch(() => { // try again when the position moves, but give a busy server a rest first
        noStations[tile] = true; leaderRows();
        setTimeout(() => { stLoading[tile] = false; }, 2 * 60000);
      });
  }
  // Test tools: jump to a city to try its stations, regions and country leader.
  document.querySelectorAll('[data-city]').forEach(b => b.addEventListener('click', () => {
    const [lat, lng] = b.dataset.city.split(',').map(Number);
    map.pos = { lat, lng }; map.sample = false; map.pretend = true; $('here').checked = true;
    loadStations(lat, lng);
    leaderRows();
    if (map.leaflet) map.leaflet.setView([lat, lng], 14);
  }));
  // One position watch at a time. A lost signal (underground, indoors) keeps the last place and the watch
  // running; only a refusal ends it and brings the sample area back.
  let locWatch = null;
  $('loc-btn').addEventListener('click', () => {
    if (!navigator.geolocation) { toast(t('This browser can\'t share location')); return; }
    if (locWatch !== null) return;
    $('loc-btn').disabled = true;
    $('loc-btn').textContent = t('Finding you…');
    locWatch = navigator.geolocation.watchPosition(p => {
      const first = !map.pos;
      map.pos = { lat: p.coords.latitude, lng: p.coords.longitude };
      map.sample = map.lost = false;
      $('loc-btn').textContent = t('Following you');
      loadStations(map.pos.lat, map.pos.lng);
      leaderRows();
      if (first && map.leaflet) map.leaflet.setView([map.pos.lat, map.pos.lng], 15);
    }, err => {
      if (err.code !== 1) {
        if (map.pos) { map.lost = true; leaderRows(); } else toast(t('No GPS signal yet. Still looking…'));
        return;
      }
      if (locWatch !== null) navigator.geolocation.clearWatch(locWatch);
      locWatch = null; map.pos = null; map.sample = true; map.lost = false;
      const b = $('loc-btn'); b.disabled = false; b.textContent = t('Use my location');
      leaderRows();
      if (map.leaflet) map.leaflet.setView([SAMPLE.lat, SAMPLE.lng], 15);
      toast(t('Location is off. Showing the sample area.'));
    }, { enableHighAccuracy: true, maximumAge: 10000 });
  });
  $('here').addEventListener('change', e => { map.pretend = e.target.checked; leaderRows(); });
  // The window may have been resized while the map was hidden.
  document.querySelector('.tabs button[data-v="battle"]').addEventListener('click', () => setTimeout(() => map.leaflet && map.leaflet.invalidateSize(), 50));

  // ---- team -----------------------------------------------------------------------------------
  $('team').addEventListener('click', e => {
    const b = e.target.closest('button[data-id]');
    if (b && S.owned[b.dataset.id]) setPartner(b.dataset.id);
  });
  function setPartner(id) {
    if (!commit(S => ({ ok: G.setPartner(S, id) })).ok) return;
    render();
    idle('g-home'); idle('g-train');
    toast(t('{pet} is your partner now', { pet: G.look(id).name }));
  }

  // ---- running-track backdrop for every scene -------------------------------------------------
  const TRACK = `<svg class="bg" viewBox="0 0 400 300" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <circle cx="332" cy="60" r="26" fill="#ffd447"/>
    <g fill="#fff" opacity=".8"><ellipse cx="78" cy="62" rx="36" ry="12"/><ellipse cx="102" cy="53" rx="22" ry="12"/><ellipse cx="248" cy="100" rx="28" ry="9"/></g>
    <path d="M0 196 Q70 150 160 182 T400 170 V300 H0Z" style="fill:var(--hill)"/>
    <path d="M0 214 Q120 196 220 206 T400 200 V300 H0Z" style="fill:var(--grass)"/>
    <ellipse cx="200" cy="420" rx="430" ry="200" fill="#ff8a73"/>
    <g fill="none" stroke="#fff" stroke-width="2.5" opacity=".85"><ellipse cx="200" cy="420" rx="400" ry="180"/><ellipse cx="200" cy="420" rx="370" ry="160"/><ellipse cx="200" cy="420" rx="340" ry="140"/></g>
  </svg>`;
  document.querySelectorAll('.scene, .girlbox').forEach(el => el.insertAdjacentHTML('afterbegin', TRACK));
  // The arena is wide: sky, hills, then a running track the two pets stand on, with a centre line.
  const ARENA_BG = `<svg class="bg" viewBox="0 0 800 360" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <circle cx="690" cy="66" r="30" fill="#ffd447"/>
    <g fill="#fff" opacity=".8"><ellipse cx="120" cy="70" rx="44" ry="13"/><ellipse cx="150" cy="60" rx="26" ry="13"/><ellipse cx="470" cy="96" rx="34" ry="10"/></g>
    <path d="M0 210 Q120 160 260 196 T560 186 T800 176 V360 H0Z" style="fill:var(--hill)"/>
    <path d="M0 236 Q200 220 400 228 T800 222 V360 H0Z" style="fill:var(--grass)"/>
    <path d="M0 262 H800 V360 H0Z" fill="#ff8a73"/>
    <g stroke="#fff" stroke-width="3" opacity=".85"><path d="M0 268 H800"/><path d="M0 300 H800" stroke-dasharray="26 18"/><path d="M0 334 H800" stroke-dasharray="26 18"/><path d="M400 262 V360"/></g>
  </svg>`;
  document.querySelectorAll('.arena').forEach(el => el.insertAdjacentHTML('afterbegin', ARENA_BG));

  // Coming back to the app: pick up what other tabs saved, and refresh day-based things (daily bonus,
  // streak, weekly goal, challenge countdown) that may have changed while it was in the background.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { refresh(); render(); netSync(); } });
  setInterval(() => { if (!document.hidden && S.challenge) leaderRows(); }, 30000);

  // A workout link that waited while another tab was playing is added once you play here.
  $('away-btn').addEventListener('click', () => { claimTab(); linkedWorkout(); netSync(); });
  document.querySelectorAll('.tools, label.here').forEach(el => { el.hidden = !TEST; });

  function boot(d) {
    claimTab();
    const raw = d && d.owned ? d : loadLocal(), fresh = !raw;
    try { S = G.sanitize(raw); } catch (e) {
      try { const j = localStorage.getItem(KEY); if (j && !localStorage.getItem(KEY + '-damaged')) localStorage.setItem(KEY + '-damaged', j); } catch (e2) { /* no room */ }
      S = G.newSave();
    }
    // A bot fight left by closing or reloading the page counts as a loss, like the Leave button.
    if (S.battle.active && commit(S => ({ ok: G.abandonedFight(S) })).ok) setTimeout(() => toast(t('Your last fight was left unfinished, so it counts as a loss')), 600);
    render();
    idle('g-home'); idle('g-train');
    if (fresh && (linked() || IN_APP)) welcome(); else linkedWorkout();
    netSync(true);
  }
  // The public site keeps itself on the phone (sw.js). A new version is taken over once this page has fully
  // loaded, so one opening never mixes two versions; the next opening uses it.
  if (!LOCAL && navigator.serviceWorker) window.addEventListener('load', () => {
    const watch = w => {
      if (!w) return;
      const ready = () => { if (w.state === 'installed') w.postMessage('go'); };
      ready(); w.addEventListener('statechange', ready);
    };
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      watch(reg.waiting); watch(reg.installing);
      reg.addEventListener('updatefound', () => watch(reg.installing));
    }).catch(() => { /* the game works without it */ });
  });
  window.PulseApp = { get state() { return S; }, render, go };
  window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data ?? {});
})();
