// Runs the API against Node's built-in SQLite, shaped like Cloudflare D1 (prepare/bind/first/all/run/batch).
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { handle, cleanup } from '../api.mjs';

const require = createRequire(import.meta.url);
const Leaders = require('../../phone/leaders.js');
const R = await import('../../watch/src/common/rules.js');

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  const wrap = (sql, args = []) => ({
    sql, args,
    bind: (...a) => wrap(sql, a),
    first: async () => db.prepare(sql).get(...args) || null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => { const r = db.prepare(sql).run(...args); return { meta: { changes: r.changes } }; },
    exec() { const r = db.prepare(sql).run(...args); return { meta: { changes: r.changes } }; }
  });
  return {
    raw: db,
    prepare: sql => wrap(sql),
    batch: async stmts => {
      db.exec('BEGIN');
      try { const out = stmts.map(s => s.exec()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
    }
  };
}

const ORIGIN = 'https://bohao12.github.io';
// Like a Workers rate-limit binding: { limit } per key per 60 s window.
function limiter(limit, clock) {
  const seen = {};
  return { limit: async ({ key }) => { const w = Math.floor(clock() / 60e3), k = key + '@' + w; seen[k] = (seen[k] || 0) + 1; return { success: seen[k] <= limit }; } };
}
const envOf = () => ({ DB: d1(), ALLOWED_ORIGINS: ORIGIN, NO_CACHE: true });
function client(env, now) {
  let auth = '';
  const call = async (method, path, data, extra) => {
    const headers = Object.assign({ Origin: ORIGIN, 'Content-Type': 'application/json' }, auth ? { Authorization: auth } : {}, extra);
    const res = await handle(new Request('https://api.test' + path, { method, headers, body: data === undefined ? undefined : JSON.stringify(data) }), env, now());
    return { status: res.status, body: res.status === 204 ? null : await res.json(), headers: res.headers };
  };
  return {
    call,
    async join(name, pet) { const r = await call('POST', '/api/hello', { name, pet }); auth = 'Bearer ' + r.body.id + '.' + r.body.token; return r.body; },
    setAuth(a) { auth = a; }
  };
}
// A watch workout's QR code: the same encoder the watch uses.
function code(id, at, level, minutes = 15) {
  const effort = Array(minutes).fill(level);
  return R.encodeWorkout({ id, at, sec: minutes * 60, avgHr: 140, energy: minutes * 2, effortByMin: effort, demo: false });
}

const SG = Leaders.leadersNear(1.3331, 103.7423); // around Jurong East
const area = SG[0];

test('players join, see their areas, and only their own token works', async () => {
  const env = envOf();
  let t = Date.now();
  const a = client(env, () => t);
  const me = await a.join('<b>Ann</b>', 'kumo');
  assert.equal(me.name, 'bAnn/b');
  assert.match(me.id, /^[a-f0-9]{16}$/);
  const r = await a.call('POST', '/api/me', {});
  assert.equal(r.status, 200); assert.equal(r.body.pet, 'kumo'); assert.deepEqual(r.body.areas, []);
  a.setAuth('Bearer ' + me.id + '.' + '0'.repeat(64));
  assert.equal((await a.call('POST', '/api/me', {})).status, 401);
  // Stored token is only a hash; others see a separate public id.
  assert.notEqual(env.DB.raw.prepare('SELECT token FROM players').get().token, me.token);
  assert.ok(me.pub && me.pub !== me.id);
  // A broken body is refused, and so is one too large to read.
  a.setAuth('');
  assert.equal((await a.call('POST', '/api/hello', undefined, { 'Content-Length': '999999' })).status, 400);
});

test('a real workout that beats the record takes the area; others then see the player', async () => {
  const env = envOf();
  let t = Date.now();
  const a = client(env, () => t), b = client(env, () => t);
  await a.join('Ann', 'kumo'); await b.join('Ben', 'kuma');
  const since = t - 2 * 3600e3;
  // Too weak: the generated leader keeps it.
  const weak = await a.call('POST', '/api/claim', { area: area.id, code: code('w1', since + 60e3, 0.5), since });
  assert.equal(weak.body.won, false); assert.equal(weak.body.record.score, area.record.score);
  // Strong: Ann takes it.
  const win = await a.call('POST', '/api/claim', { area: area.id, code: code('w2', since + 120e3, 4.5), since, title: 'Jurong East' });
  assert.equal(win.body.won, true, JSON.stringify(win.body));
  const seen = await b.call('GET', '/api/areas?ids=' + area.id + ',S_XX1,bad');
  assert.equal(seen.body.areas[area.id].name, 'Ann'); assert.equal(seen.body.areas[area.id].score, 45);
  assert.equal(seen.body.areas[area.id].player, undefined, 'secret player id is not shown');
  // The same win sent again (lost answer) is still a win; a rename shows up without rewriting areas.
  assert.equal((await a.call('POST', '/api/claim', { area: area.id, code: code('w2', since + 120e3, 4.5), since })).body.won, true);
  await a.call('POST', '/api/me', { name: 'Annie' });
  assert.equal((await b.call('GET', '/api/areas?ids=' + area.id)).body.areas[area.id].name, 'Annie');
  // The same workout can't take another area, and Ann can't re-take her own.
  assert.equal((await a.call('POST', '/api/claim', { area: SG[1].id, code: code('w2', since + 120e3, 4.5), since })).body.error, 'used');
  assert.equal((await a.call('POST', '/api/claim', { area: area.id, code: code('w3', since + 180e3, 5), since })).body.error, 'mine');
  // Ben needs to beat 45 (a perfect 50 ties a perfect record, so 50 beats 45).
  const ben = await b.call('POST', '/api/claim', { area: area.id, code: code('b1', since + 200e3, 5), since });
  assert.equal(ben.body.won, true);
  const lost = await a.call('POST', '/api/me', { since: 0 });
  assert.deepEqual(lost.body.areas, []);
  assert.equal(lost.body.lost[0].by, 'Ben'); assert.equal(lost.body.lost[0].area, area.id); assert.ok(lost.body.last > 0);
  assert.equal(lost.body.lost[0].title, 'Jurong East', 'the first title stays');
  assert.deepEqual((await a.call('POST', '/api/me', { since: lost.body.last })).body.lost, []);
  const top = await a.call('GET', '/api/top');
  assert.deepEqual(top.body.top.map(x => [x.name, x.areas]), [['Ben', 1]]);
});

test('claims check the window, demo workouts, forged codes and locked regions', async () => {
  const env = envOf();
  let t = Date.now();
  const a = client(env, () => t);
  await a.join('Ann');
  const since = t - 3600e3;
  const err = async data => (await a.call('POST', '/api/claim', data)).body.error;
  assert.equal(await err({ area: area.id, code: code('x1', since - 3600e3, 5), since }), 'window');          // before the challenge
  assert.equal(await err({ area: area.id, code: code('x2', since + 60e3, 5), since: t - 40 * 3600e3 }), 'late');
  const forged = code('x3', since + 60e3, 5).replace(/\.[0-9a-z]+$/, '.abc');
  assert.equal(await err({ area: area.id, code: forged, since }), 'code');
  const demo = R.encodeWorkout({ id: 'x4', at: since + 60e3, sec: 900, avgHr: 140, energy: 0, effortByMin: Array(15).fill(5), demo: true });
  assert.equal(await err({ area: area.id, code: demo, since }), 'demo');
  assert.equal(await err({ area: 'R_SG_W', code: code('x5', since + 60e3, 5), since }), 'locked');
  assert.equal(await err({ area: area.id, code: code('x8', since + 60e3, 5, 9), since }), 'short');            // 9 minutes
  assert.equal(await err({ area: area.id, code: code('x9', t - 60e3, 5, 15), since }), 'short');               // not finished yet
  assert.equal(await err({ area: 'S_<script>', code: code('x6', since + 60e3, 5), since }), 'bad body');
  // A grid cell with no leader can't be claimed.
  let empty = null;
  for (let x = 0; x < 200 && !empty; x++) if (!Leaders.leaderInCell(x, 7)) empty = 'L' + x + '_7';
  assert.equal(await err({ area: empty, code: code('x7', since + 60e3, 5), since }), 'no leader');
});

test('regions open after three stations in them; a take is all or nothing', async () => {
  const env = envOf();
  let t = Date.now();
  const a = client(env, () => t), b = client(env, () => t);
  await a.join('Ann'); await b.join('Ben');
  const since = t - 3600e3;
  const west = SG.filter(l => l.region === 'R_SG_W').slice(0, 3);
  assert.equal(west.length, 3);
  for (let i = 0; i < 3; i++) assert.equal((await a.call('POST', '/api/claim', { area: west[i].id, code: code('s' + i, since + i * 60e3, 4.9), since })).body.won, true);
  assert.equal((await a.call('POST', '/api/claim', { area: 'R_SG_W', code: code('r1', since + 300e3, 5), since })).body.won, true);
  // A station keeps its region even if a later claim sends other coordinates.
  assert.equal((await b.call('POST', '/api/claim', { area: west[0].id, code: code('b1', since + 60e3, 5), since, at: { lat: 31.2, lng: 121.4 } })).body.won, true);
  assert.equal(env.DB.raw.prepare('SELECT region FROM areas WHERE id = ?').get(west[0].id).region, 'R_SG_W');
  // Two claims race: the area changed between check and write, so nothing of the second is kept.
  const real = env.DB.batch;
  env.DB.batch = async stmts => { env.DB.raw.prepare('UPDATE areas SET rev = rev + 1 WHERE id = ?').run(west[1].id); env.DB.batch = real; return real(stmts); };
  const raced = await b.call('POST', '/api/claim', { area: west[1].id, code: code('b2', since + 60e3, 5), since });
  assert.equal(raced.body.error, 'changed');
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM used WHERE workout = ?').get('qb2').n, 0);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM takes WHERE area = ?').get(west[1].id).n, 0);
  // ...and the same workout can then be sent again.
  assert.equal((await b.call('POST', '/api/claim', { area: west[1].id, code: code('b2', since + 60e3, 5), since })).body.won, true);
  // Clean-up keeps recent rows.
  await cleanup(env, t);
  assert.ok(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM used').get().n > 0);
  await cleanup(env, t + 90 * 864e5);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM used').get().n, 0);
});

test('CORS: allowed origins only; rate limits apply', async () => {
  const env = envOf();
  let t = Date.now();
  const a = client(env, () => t);
  const pre = await a.call('OPTIONS', '/api/me');
  assert.equal(pre.status, 204); assert.equal(pre.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  assert.equal((await a.call('GET', '/api/top', undefined, { Origin: 'https://evil.example' })).status, 403);
  env.HELLO_LIMIT = limiter(3, () => t);
  for (let i = 0; i < 3; i++) assert.equal((await a.call('POST', '/api/hello', {})).status, 200);
  assert.equal((await a.call('POST', '/api/hello', {})).status, 429);
  t += 61e3;
  assert.equal((await a.call('POST', '/api/hello', {})).status, 200);
});
