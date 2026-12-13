// Runs the API against Node's built-in SQLite, shaped like Cloudflare D1 (prepare/bind/first/all/run/batch).
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { handle } from '../api.mjs';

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
  const env = { DB: d1(), ALLOWED_ORIGINS: ORIGIN };
  let t = Date.now();
  const a = client(env, () => t);
  const me = await a.join('<b>Ann</b>', 'kumo');
  assert.equal(me.name, 'bAnn/b');
  assert.match(me.id, /^[a-f0-9]{16}$/);
  const r = await a.call('POST', '/api/me', {});
  assert.equal(r.status, 200); assert.equal(r.body.pet, 'kumo'); assert.deepEqual(r.body.areas, []);
  a.setAuth('Bearer ' + me.id + '.' + '0'.repeat(64));
  assert.equal((await a.call('POST', '/api/me', {})).status, 401);
  // Stored token is only a hash.
  assert.notEqual(env.DB.raw.prepare('SELECT token FROM players').get().token, me.token);
});

test('a real workout that beats the record takes the area; others then see the player', async () => {
  const env = { DB: d1(), ALLOWED_ORIGINS: ORIGIN };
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
  // The same workout can't take another area, and Ann can't re-take her own.
  assert.equal((await a.call('POST', '/api/claim', { area: SG[1].id, code: code('w2', since + 120e3, 4.5), since })).body.error, 'used');
  assert.equal((await a.call('POST', '/api/claim', { area: area.id, code: code('w3', since + 180e3, 5), since })).body.error, 'mine');
  // Ben needs to beat 45 (a perfect 50 ties a perfect record, so 50 beats 45).
  const ben = await b.call('POST', '/api/claim', { area: area.id, code: code('b1', since + 200e3, 5), since });
  assert.equal(ben.body.won, true);
  const lost = await a.call('POST', '/api/me', { since: 0 });
  assert.deepEqual(lost.body.areas, []);
  assert.equal(lost.body.lost[0].by, 'Ben'); assert.equal(lost.body.lost[0].area, area.id); assert.ok(lost.body.last > 0);
  assert.deepEqual((await a.call('POST', '/api/me', { since: lost.body.last })).body.lost, []);
  const top = await a.call('GET', '/api/top');
  assert.deepEqual(top.body.top.map(x => [x.name, x.areas]), [['Ben', 1]]);
});

test('claims check the window, demo workouts, forged codes and locked regions', async () => {
  const env = { DB: d1(), ALLOWED_ORIGINS: ORIGIN };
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
  assert.equal(await err({ area: 'S_<script>', code: code('x6', since + 60e3, 5), since }), 'bad body');
  // A grid cell with no leader can't be claimed.
  let empty = null;
  for (let x = 0; x < 200 && !empty; x++) if (!Leaders.leaderInCell(x, 7)) empty = 'L' + x + '_7';
  assert.equal(await err({ area: empty, code: code('x7', since + 60e3, 5), since }), 'no leader');
});

test('regions open after three stations in them; offline areas import once', async () => {
  const env = { DB: d1(), ALLOWED_ORIGINS: ORIGIN };
  let t = Date.now();
  const a = client(env, () => t);
  await a.join('Ann');
  const since = t - 3600e3;
  const west = SG.filter(l => l.region === 'R_SG_W').slice(0, 3);
  assert.equal(west.length, 3);
  for (let i = 0; i < 3; i++) assert.equal((await a.call('POST', '/api/claim', { area: west[i].id, code: code('s' + i, since + i * 60e3, 4.9), since })).body.won, true);
  assert.equal((await a.call('POST', '/api/claim', { area: 'R_SG_W', code: code('r1', since + 300e3, 5), since })).body.won, true);
  // Import: kept only where nobody real leads and the record beats the generated leader.
  const b = client(env, () => t);
  await b.join('Ben');
  const imp = await b.call('POST', '/api/import', { areas: [
    { id: west[0].id, effort: Array(10).fill(5) },          // Ann holds it: not kept
    { id: SG[5].id, effort: Array(10).fill(5), title: 'x' }, // free and beaten: kept
    { id: SG[6].id, effort: Array(10).fill(0.1) }            // too weak: not kept
  ] });
  assert.deepEqual(imp.body.kept, [SG[5].id]);
  assert.deepEqual((await b.call('POST', '/api/import', { areas: [{ id: SG[6].id, effort: Array(10).fill(5) }] })).body.kept, [], 'only once');
});

test('CORS: allowed origins only; rate limits apply', async () => {
  const env = { DB: d1(), ALLOWED_ORIGINS: ORIGIN };
  let t = Date.now();
  const a = client(env, () => t);
  const pre = await a.call('OPTIONS', '/api/me');
  assert.equal(pre.status, 204); assert.equal(pre.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  assert.equal((await a.call('GET', '/api/top', undefined, { Origin: 'https://evil.example' })).status, 403);
  for (let i = 0; i < 5; i++) assert.equal((await a.call('POST', '/api/hello', {})).status, 200);
  assert.equal((await a.call('POST', '/api/hello', {})).status, 429);
  t += 3601e3;
  assert.equal((await a.call('POST', '/api/hello', {})).status, 200);
});
