/*
 * FitMon online: real players lead areas. Talks to the multiplayer API (server/api.mjs) when
 * config.js sets window.FITMON_API; without it the game stays offline and works as before.
 *
 * Nothing is sent until the player joins. Then the phone keeps a random player id and token (localStorage
 * 'fitmon-player'). Area wins are sent as the watch's QR code; before joining or without a connection they
 * wait in 'fitmon-claims' and are sent later. Names arrive as codes and leave here as text (names.js).
 *
 *   PulseNet.on()                    -> true when an API is set
 *   PulseNet.joined()                -> true once the player joined on this phone
 *   PulseNet.old()                   -> true for an account the version before 1.0 made without asking: it stays
 *                                       unused until join() (keeps it) or leave() (deletes it)
 *   PulseNet.join(pet)               -> Promise; makes the account
 *   PulseNet.leave()                 -> Promise; deletes it on the server and here. Resolves false when this phone
 *                                       has another account by then (a backup was restored), which stays
 *   PulseNet.backup() / restore(b)   -> the account and the waiting wins as plain data for backup.js, and back.
 *                                       Without an account in it, this phone keeps its own. false: nothing changed
 *   PulseNet.sync(info)              -> Promise of { areas, more, lost, name }   info: { pet }
 *                                       (runs after waiting claims are sent; network calls never overlap).
 *                                       Rejects with .gone when the server doesn't know the account, and with
 *                                       .moved when this phone changed accounts meanwhile. Call the answer's
 *                                       seen() once the news in it (lost) was shown: until then it comes again
 *   PulseNet.newName()               -> Promise of { name }: the server picks another one
 *   PulseNet.leaders(ids, onFresh)   -> { id: leader } known now; onFresh(map) when newer data arrives
 *   PulseNet.claim(c)                -> Promise of outcomes after sending every waiting claim
 *   PulseNet.flush()                 -> same, without adding a claim
 *   PulseNet.waiting()               -> area ids with a claim still to send
 *   PulseNet.idle()                  -> true when nothing is being sent
 *   PulseNet.top(onFresh)            -> top players known now (array), refreshed in the background
 * Browser only (window.PulseNet).
 */
(function (root) {
  'use strict';
  var KEY = 'fitmon-player', QKEY = 'fitmon-claims', SEEN = 'fitmon-lost-seen';
  var API = String(root.FITMON_API || '').replace(/\/+$/, '');
  var CACHE_MS = 60000, TOP_MS = 300000, CLAIM_MS = 27 * 3600000; // the server takes a claim this long after Challenge
  var cache = {}, topCache = { at: 0, list: [] }, joining = null, flushing = null, memQ = null;
  // Claims and syncs run one after another, so a sync never answers with areas from before a claim.
  var chain = Promise.resolve(), pending = 0;
  function serial(fn) {
    var run = chain.then(fn, fn), done = function () { pending--; };
    pending++;
    chain = run.then(done, done);
    return run;
  }

  function on() { return !!API && typeof fetch === 'function'; }
  function load(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function player() {
    var p = load(KEY, null);
    return p && /^[a-f0-9]{16}$/.test(p.id) && /^[a-f0-9]{64}$/.test(p.token) ? p : null;
  }
  function joined() { var p = player(); return on() && !!p && !!p.ok; } // ok: the player tapped Join
  function old() { var p = player(); return on() && !!p && !p.ok; }
  // Calls wait for each other, and a backup or another tab can bring another account meanwhile. So each one is made
  // for the account it was asked for, and its answer only counts while that is still the account of this phone.
  function still(me) { var p = player(); return !!p && !!me && p.id === me.id; }
  function moved() { var e = new Error('another account'); e.moved = true; return e; }
  function said(name) {
    if (!name) return root.PulseI18n ? root.PulseI18n.t('Another player') : 'Another player'; // they left online play
    return root.PulseNames.show(name, !!root.PulseI18n && root.PulseI18n.lang === 'zh');
  }
  // Your public id (what other players see); the secret id never leaves this phone except to log in.
  function myId() { var p = player(); return p && p.pub ? p.pub : ''; }

  // me: the account to log in with, if any. Resolves { status, ...body }. Rejects when the network fails, times out, or the answer isn't JSON.
  function call(method, path, data, me) {
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, 8000) : null;
    var headers = {};
    if (data !== undefined) headers['Content-Type'] = 'application/json';
    if (me) headers.Authorization = 'Bearer ' + me.id + '.' + me.token;
    return fetch(API + path, { method: method, headers: headers, body: data === undefined ? undefined : JSON.stringify(data), signal: ctl ? ctl.signal : undefined })
      .then(function (r) {
        return r.json().then(function (b) {
          if (!b || typeof b !== 'object' || Array.isArray(b)) throw new Error('bad answer');
          b.status = r.status;
          return b;
        });
      })
      .then(function (b) { if (timer) clearTimeout(timer); return b; }, function (e) { if (timer) clearTimeout(timer); throw e; });
  }

  function join(pet) {
    if (!on()) return Promise.reject(new Error('offline'));
    var p = player();
    if (p) {
      if (!p.ok) { p.ok = 1; if (!save(KEY, p)) return Promise.reject(new Error('storage')); }
      return Promise.resolve(p);
    }
    if (!joining) {
      // Wins from before joining still count while the server would take them; older ones can't.
      setQueue(queue().filter(function (c) { return Date.now() - c.since < CLAIM_MS; }));
      joining = call('POST', '/api/hello', { v: 2, pet: pet }).then(function (b) {
        joining = null;
        if (!b.id || !b.token) throw new Error('join ' + b.status);
        // A backup may have brought an account meanwhile, or there's no room to keep this one: don't leave it behind.
        var here = player(), kept = !here && save(KEY, { id: b.id, token: b.token, pub: b.pub, name: b.name, ok: 1 });
        if (!kept) call('POST', '/api/delete', {}, { id: b.id, token: b.token }).catch(function () {});
        if (!kept && !here) throw new Error('storage');
        return player();
      }, function (e) { joining = null; throw e; });
    }
    return joining;
  }

  // Without an answer the account stays, so nothing is left behind on the server unnoticed.
  function leave() {
    var me = player();
    if (!me) return Promise.resolve(true);
    return serial(function () { return call('POST', '/api/delete', {}, me); }).then(function (b) {
      if (b.status !== 200 && b.status !== 401) throw new Error('delete ' + b.status);
      if (player() && !still(me)) return false;
      forgetMe();
      return true;
    });
  }
  // keepWins: the wins still waiting stay, for the next account.
  function forgetMe(keepWins) {
    (keepWins ? [] : [QKEY]).concat(KEY, SEEN, 'fitmon-online').forEach(function (k) { try { localStorage.removeItem(k); } catch (e) { /* storage off */ } });
    if (!keepWins) memQ = null;
    cache = {};
  }

  function backup() { var p = player(), q = queue(); return p || q.length ? { player: p, claims: q, seen: p ? load(SEEN, 0) : 0 } : null; }
  // All or nothing: if this phone can't store every part, everything is put back as it was.
  function restore(b) {
    if (!b) return true;
    var claims = (Array.isArray(b.claims) ? b.claims : []).filter(function (c) { return c && typeof c.area === 'string' && typeof c.code === 'string'; });
    var mem = memQ, keys = [KEY, QKEY, SEEN, 'fitmon-online'], before;
    try { before = keys.map(function (k) { return localStorage.getItem(k); }); } catch (e) { return false; }
    if (b.player) forgetMe();
    else { // wins from before joining: added to the ones already waiting here
      var own = queue();
      claims = own.concat(claims.filter(function (c) { return !own.some(function (x) { return x.area === c.area && x.code === c.code; }); })).slice(-Q_MAX);
    }
    if ((!b.player || (save(KEY, b.player) && save(SEEN, Number(b.seen) || 0) && save('fitmon-online', 1))) && save(QKEY, claims)) { memQ = null; return true; }
    keys.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) { /* storage off */ } });
    keys.forEach(function (k, i) { try { if (before[i] != null) localStorage.setItem(k, before[i]); } catch (e) { /* it fitted before */ } });
    memQ = mem;
    return false;
  }

  // Who you are online, which areas you lead, and who took areas from you since last time.
  function okMe(b) { return b.status === 200 && Array.isArray(b.areas) && Array.isArray(b.lost) && typeof b.last === 'number' && typeof b.name === 'string'; }
  function check(b, me) {
    if (!still(me)) throw moved();
    if (okMe(b)) return b;
    var e = new Error('me ' + b.status);
    e.gone = b.status === 401;
    throw e;
  }
  function sync(info) {
    info = info || {};
    if (!joined()) return Promise.reject(new Error('not joined'));
    var me = player();
    return serial(function () {
      var lost = [];
      function page(n, since) {
        return call('POST', '/api/me', { pet: info.pet, since: since }, me).then(function (b) {
          check(b, me);
          lost = lost.concat(b.lost);
          return b.moreLost && n < 5 ? page(n + 1, b.last) : (b.lost = lost, b);
        });
      }
      if (!still(me)) throw moved();
      return page(0, load(SEEN, 0));
    }).then(function (b) {
      b.seen = function () { if (still(me) && b.last > load(SEEN, 0)) save(SEEN, b.last); };
      var p = player();
      if (p && (b.name !== p.name || (b.pub && b.pub !== p.pub))) { p.name = b.name; if (b.pub) p.pub = b.pub; save(KEY, p); }
      b.lost.forEach(function (x) { x.by = said(x.by); });
      return b;
    });
  }

  function newName() {
    if (!joined()) return Promise.reject(new Error('not joined'));
    var me = player();
    return serial(function () { return call('POST', '/api/me', { newName: true, since: load(SEEN, 0) }, me); }).then(function (b) {
      check(b, me);
      var p = player(); if (p) { p.name = b.name; save(KEY, p); }
      return { name: said(b.name) };
    });
  }

  // Real leaders of these areas: what is cached now, and a fetch for anything older than a minute.
  function leaders(ids, onFresh) {
    var now = Date.now(), out = {}, stale = [];
    (ids || []).forEach(function (id) {
      var c = cache[id];
      if (c && c.leader) out[id] = c.leader;
      if (!c || now - c.at > CACHE_MS) stale.push(id);
    });
    if (on() && stale.length) {
      stale.forEach(function (id) { cache[id] = { at: now, leader: cache[id] && cache[id].leader }; }); // one fetch at a time
      call('GET', '/api/areas?ids=' + stale.slice(0, 40).map(encodeURIComponent).join(',')).then(function (b) {
        if (b.status !== 200 || !b.areas || typeof b.areas !== 'object') return;
        stale.forEach(function (id) {
          var x = b.areas[id] || null;
          if (x) x.name = said(x.name);
          cache[id] = { at: Date.now(), leader: x };
        });
        if (onFresh) onFresh(leaders(ids));
      }).catch(function () { stale.forEach(function (id) { if (cache[id]) cache[id].at = 0; }); });
    }
    return out;
  }
  function forget(id) { delete cache[id]; }

  // ---- area wins ---------------------------------------------------------------------------------
  // A claim: { area, code, since, at }. Outcomes: { claim, won, record } or { claim, error }.
  // Network trouble keeps a claim waiting, and so does 'future' (a watch that runs fast); any other answer settles it.
  var FINAL = { used: 1, mine: 1, locked: 1, window: 1, late: 1, short: 1, code: 1, demo: 1, 'no leader': 1, 'bad body': 1 };
  var Q_MAX = 50;
  // The waiting list lives in localStorage; if this phone can't store it, it stays in memory for now.
  function queue() { return memQ || load(QKEY, []); }
  function setQueue(q) { if (save(QKEY, q)) memQ = null; else memQ = q; }
  function claim(c) {
    var q = queue();
    if (!q.some(function (x) { return x.area === c.area && x.code === c.code; })) q.push(c);
    if (q.length > Q_MAX) q = q.slice(q.length - Q_MAX);
    setQueue(q);
    // A send already under way may have looked at the list for the last time, so look once more after it.
    return flushing ? flushing.then(flush) : flush();
  }
  function flush() {
    if (!joined()) return Promise.resolve([]); // kept on this phone until you join
    if (flushing) return flushing;
    var outcomes = [], me = player();
    function next(tries) {
      if (!still(me)) return Promise.resolve([]); // another game was restored: these wins aren't its own
      var q = queue();
      if (!q.length) return Promise.resolve(outcomes);
      var c = q[0];
      return call('POST', '/api/claim', { v: 2, area: c.area, code: c.code, since: c.since, at: c.at }, me).then(function (b) {
        if (!still(me)) return [];
        if (b.error === 'changed' && tries < 2) return next(tries + 1); // the leader changed a moment ago: ask again
        var answered = (b.status === 200 && typeof b.won === 'boolean') || FINAL[b.error] || b.error === 'changed';
        if (!answered) return outcomes; // server busy, rate limit, odd answer or auth trouble: try later
        setQueue(queue().filter(function (x) { return !(x.area === c.area && x.code === c.code); }));
        forget(c.area);
        if (b.record) b.record.name = said(b.record.name);
        outcomes.push(b.status === 200 ? { claim: c, won: b.won, record: b.record } : { claim: c, error: b.error });
        return next(0);
      }, function () { return outcomes; });
    }
    flushing = serial(function () { return next(0); })
      .then(function (r) { flushing = null; return r; }, function () { flushing = null; return outcomes; });
    return flushing;
  }
  function waiting() { return queue().map(function (c) { return c.area; }); }

  function top(onFresh) {
    if (on() && Date.now() - topCache.at > TOP_MS) {
      topCache.at = Date.now();
      call('GET', '/api/top').then(function (b) {
        if (b.status === 200 && Array.isArray(b.top)) { b.top.forEach(function (x) { x.name = said(x.name); }); topCache.list = b.top; if (onFresh) onFresh(b.top); }
      }).catch(function () { topCache.at = 0; });
    }
    return topCache.list;
  }

  root.PulseNet = {
    on: on, joined: joined, old: old, idle: function () { return !pending; }, join: join, leave: leave, forgetMe: forgetMe, backup: backup, restore: restore, sync: sync, newName: newName, leaders: leaders, claim: claim, flush: flush,
    waiting: waiting, top: top, myId: myId, name: function () { var p = player(); return p ? said(p.name) : ''; }
  };
})(this);
