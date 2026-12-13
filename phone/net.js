/*
 * FitMon online: real players lead areas. Talks to the multiplayer API (server/api.mjs) when
 * config.js sets window.FITMON_API; without it the game stays offline and works as before.
 *
 * The phone keeps a random player id and token (localStorage 'fitmon-player'). Area wins are sent as the
 * watch's QR code; if the phone is offline they wait in 'fitmon-claims' and are sent later.
 *
 *   PulseNet.on()                    -> true when an API is set
 *   PulseNet.ensure(pet)             -> Promise of { id, name } (joins on first use)
 *   PulseNet.sync(info)              -> Promise of { areas, lost, name, imported }   info: { pet, areas (to import) }
 *                                       (send waiting claims first with flush, so their areas are counted)
 *   PulseNet.rename(name)            -> Promise of { name }
 *   PulseNet.leaders(ids, onFresh)   -> { id: leader } known now; onFresh(map) when newer data arrives
 *   PulseNet.claim(c)                -> Promise of outcomes after sending every waiting claim
 *   PulseNet.flush()                 -> same, without adding a claim
 *   PulseNet.waiting()               -> area ids with a claim still to send
 *   PulseNet.top(onFresh)            -> top players known now (array), refreshed in the background
 * Browser only (window.PulseNet).
 */
(function (root) {
  'use strict';
  var KEY = 'fitmon-player', QKEY = 'fitmon-claims', SEEN = 'fitmon-lost-seen';
  var API = String(root.FITMON_API || '').replace(/\/+$/, '');
  var CACHE_MS = 60000, TOP_MS = 300000;
  var cache = {}, topCache = { at: 0, list: [] }, joining = null, flushing = null;

  function on() { return !!API && typeof fetch === 'function'; }
  function load(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function player() {
    var p = load(KEY, null);
    return p && /^[a-f0-9]{16}$/.test(p.id) && /^[a-f0-9]{64}$/.test(p.token) ? p : null;
  }
  function myId() { var p = player(); return p ? p.id : ''; }

  // Resolves { status, ...body }. Rejects only when the network fails or times out.
  function call(method, path, data, ms) {
    var p = player(), ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, ms || 8000) : null;
    var headers = {};
    if (data !== undefined) headers['Content-Type'] = 'application/json';
    if (p && method === 'POST') headers.Authorization = 'Bearer ' + p.id + '.' + p.token;
    return fetch(API + path, { method: method, headers: headers, body: data === undefined ? undefined : JSON.stringify(data), signal: ctl ? ctl.signal : undefined })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (b) {
          b = b && typeof b === 'object' ? b : {};
          b.status = r.status;
          return b;
        });
      })
      .then(function (b) { if (timer) clearTimeout(timer); return b; }, function (e) { if (timer) clearTimeout(timer); throw e; });
  }

  function ensure(pet) {
    if (!on()) return Promise.reject(new Error('offline'));
    var p = player();
    if (p) return Promise.resolve(p);
    if (!joining) {
      joining = call('POST', '/api/hello', { pet: pet }).then(function (b) {
        joining = null;
        if (!b.id || !b.token) throw new Error('join ' + b.status);
        save(KEY, { id: b.id, token: b.token, name: b.name });
        return player();
      }, function (e) { joining = null; throw e; });
    }
    return joining;
  }

  // Who you are online, which areas you lead, and who took areas from you since last time.
  function sync(info) {
    info = info || {};
    return ensure(info.pet).then(function () {
      return info.areas && info.areas.length ? call('POST', '/api/import', { areas: info.areas }) : null;
    }).then(function () {
      return call('POST', '/api/me', { pet: info.pet, since: load(SEEN, 0) });
    }).then(function (b) {
      if (b.status !== 200) throw new Error('me ' + b.status);
      var p = player();
      if (p && b.name && b.name !== p.name) { p.name = b.name; save(KEY, p); }
      if (b.last) save(SEEN, Math.max(load(SEEN, 0), b.last));
      return b;
    });
  }

  function rename(name) {
    return ensure().then(function () { return call('POST', '/api/me', { name: name }); }).then(function (b) {
      if (b.status !== 200) throw new Error('rename ' + b.status);
      var p = player(); if (p) { p.name = b.name; save(KEY, p); }
      return { name: b.name };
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
        if (b.status !== 200 || !b.areas) return;
        stale.forEach(function (id) { cache[id] = { at: Date.now(), leader: b.areas[id] || null }; });
        if (onFresh) onFresh(leaders(ids));
      }).catch(function () { stale.forEach(function (id) { if (cache[id]) cache[id].at = 0; }); });
    }
    return out;
  }
  function forget(id) { delete cache[id]; }

  // ---- area wins ---------------------------------------------------------------------------------
  // A claim: { area, code, since, at, title }. Outcomes: { claim, won, record } or { claim, error }.
  // Network trouble keeps a claim waiting; any answer from the server settles it.
  var FINAL = { used: 1, mine: 1, locked: 1, window: 1, late: 1, code: 1, demo: 1, 'no leader': 1, 'bad body': 1 };
  function claim(c) {
    var q = load(QKEY, []);
    if (!q.some(function (x) { return x.area === c.area && x.code === c.code; })) q.push(c);
    save(QKEY, q.slice(-20));
    return flush();
  }
  function flush() {
    if (!on()) return Promise.resolve([]);
    if (flushing) return flushing;
    var outcomes = [];
    function next(tries) {
      var q = load(QKEY, []);
      if (!q.length) return Promise.resolve(outcomes);
      var c = q[0];
      return call('POST', '/api/claim', c).then(function (b) {
        if (b.error === 'changed' && tries < 2) return next(tries + 1); // the leader changed a moment ago: ask again
        if (b.status === 200 || FINAL[b.error] || b.error === 'changed') {
          save(QKEY, load(QKEY, []).filter(function (x) { return !(x.area === c.area && x.code === c.code); }));
          forget(c.area);
          outcomes.push(b.status === 200 ? { claim: c, won: !!b.won, record: b.record } : { claim: c, error: b.error });
          return next(0);
        }
        return outcomes; // server busy, rate limit or auth trouble: try later
      }, function () { return outcomes; });
    }
    flushing = ensure().then(function () { return next(0); }, function () { return outcomes; })
      .then(function (r) { flushing = null; return r; }, function () { flushing = null; return outcomes; });
    return flushing;
  }
  function waiting() { return load(QKEY, []).map(function (c) { return c.area; }); }

  function top(onFresh) {
    if (on() && Date.now() - topCache.at > TOP_MS) {
      topCache.at = Date.now();
      call('GET', '/api/top').then(function (b) {
        if (b.status === 200 && Array.isArray(b.top)) { topCache.list = b.top; if (onFresh) onFresh(b.top); }
      }).catch(function () { topCache.at = 0; });
    }
    return topCache.list;
  }

  root.PulseNet = {
    on: on, ensure: ensure, sync: sync, rename: rename, leaders: leaders, claim: claim, flush: flush,
    waiting: waiting, top: top, myId: myId, name: function () { var p = player(); return p ? p.name : ''; }
  };
})(this);
