// Runs the API against an in-memory database (d1.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { handle, cleanup } from '../api.mjs';
import { d1 } from './d1.mjs';
import { removal } from '../remove-player.mjs';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const Leaders = require('../../phone/leaders.js'), Names = require('../../phone/names.js');
const R = await import('../../watch/src/common/rules.js');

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
    if (data && typeof data === 'object') data = Object.assign({ v: 2 }, data);
    const res = await handle(new Request('https://api.test' + path, { method, headers, body: data === undefined ? undefined : JSON.stringify(data) }), env, now());
    return { status: res.status, body: res.status === 204 ? null : await res.json(), headers: res.headers };
  };
  return {
    call,
    async join(pet) { const r = await call('POST', '/api/hello', { pet }); auth = 'Bearer ' + r.body.id + '.' + r.body.token; return r.body; },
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
  const me = await a.join('kumo');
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
  const ann = await a.join('kumo'), ben = await b.join('kuma');
  const since = t - 2 * 3600e3;
  // Too weak: the generated leader keeps it.
  const weak = await a.call('POST', '/api/claim', { area: area.id, code: code('w1', since + 60e3, 0.5), since });
  assert.equal(weak.body.won, false); assert.equal(weak.body.record.score, area.record.score);
  // Strong: Ann takes it.
  const win = await a.call('POST', '/api/claim', { area: area.id, code: code('w2', since + 120e3, 4.5), since, title: 'something rude' });
  assert.equal(win.body.won, true, JSON.stringify(win.body));
  const seen = await b.call('GET', '/api/areas?ids=' + area.id + ',S_XX1,bad');
  assert.equal(seen.body.areas[area.id].name, ann.name); assert.equal(seen.body.areas[area.id].score, 45);
  assert.equal(seen.body.areas[area.id].player, undefined, 'secret player id is not shown');
  // The same win sent again (lost answer) is still a win; a new name shows up without rewriting areas.
  assert.equal((await a.call('POST', '/api/claim', { area: area.id, code: code('w2', since + 120e3, 4.5), since })).body.won, true);
  const annie = (await a.call('POST', '/api/me', { newName: true })).body.name;
  assert.equal((await b.call('GET', '/api/areas?ids=' + area.id)).body.areas[area.id].name, annie);
  // The same workout can't take another area, and Ann can't re-take her own.
  assert.equal((await a.call('POST', '/api/claim', { area: SG[1].id, code: code('w2', since + 120e3, 4.5), since })).body.error, 'used');
  assert.equal((await a.call('POST', '/api/claim', { area: area.id, code: code('w3', since + 180e3, 5), since })).body.error, 'mine');
  // Ben needs to beat 45 (a perfect 50 ties a perfect record, so 50 beats 45).
  assert.equal((await b.call('POST', '/api/claim', { area: area.id, code: code('b1', since + 200e3, 5), since })).body.won, true);
  const lost = await a.call('POST', '/api/me', { since: 0 });
  assert.deepEqual(lost.body.areas, []);
  assert.equal(lost.body.lost[0].by, ben.name); assert.equal(lost.body.lost[0].area, area.id); assert.ok(lost.body.last > 0);
  assert.equal(lost.body.lost[0].title, area.station, 'the server names the area itself, not the player who sent the claim');
  assert.deepEqual((await a.call('POST', '/api/me', { since: lost.body.last })).body.lost, []);
  const top = await a.call('GET', '/api/top');
  assert.deepEqual(top.body.top.map(x => [x.name, x.areas]), [[ben.name, 1]]);
});

test('the server picks every name; typed text never reaches other players', async () => {
  const env = envOf(), a = client(env, () => Date.now());
  const r = await a.call('POST', '/api/hello', { name: 'something rude', pet: 'kumo' });
  assert.match(r.body.name, /^#\d+\.\d+\.\d+$/);
  a.setAuth('Bearer ' + r.body.id + '.' + r.body.token);
  assert.equal((await a.call('POST', '/api/me', { name: 'something rude' })).body.name, r.body.name);
  const next = (await a.call('POST', '/api/me', { newName: true })).body.name;
  assert.match(next, /^#\d+\.\d+\.\d+$/); assert.notEqual(next, r.body.name);
  // The code reads as a name in both languages; older typed names stay as they are.
  assert.equal(Names.show('#0.1.42'), 'Swift Otter 42'); assert.equal(Names.show('#0.1.42', true), '敏捷水獭 42');
  assert.equal(Names.show('Ann'), 'Ann'); assert.equal(Names.show('#999.0.10'), '#999.0.10');
  for (let i = 0; i < 200; i++) assert.match(Names.show(Names.make()), /^[A-Z][a-z]+ [A-Z][a-z]+ \d\d$/);
});

test('leaving online play deletes the player and frees their areas', async () => {
  const env = envOf(), t = Date.now(), since = t - 3600e3;
  const a = client(env, () => t), b = client(env, () => t);
  await a.join(); await b.join();
  assert.equal((await a.call('POST', '/api/claim', { area: area.id, code: code('d1', since + 60e3, 4.5), since })).body.won, true);
  assert.equal((await b.call('POST', '/api/delete', {}, { Authorization: '' })).status, 401);
  assert.deepEqual((await a.call('POST', '/api/delete', {})).body.ok, true);
  assert.deepEqual((await b.call('GET', '/api/areas?ids=' + area.id)).body.areas, {});
  assert.equal((await a.call('POST', '/api/me', {})).status, 401);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM players').get().n, 1);
  // Joining again doesn't make the same workout count twice, and nothing links it to the deleted player.
  await a.join();
  assert.equal((await a.call('POST', '/api/claim', { area: area.id, code: code('d1', since + 60e3, 4.5), since })).body.error, 'used');
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM used WHERE player <> ''").get().n, 0);
  // The area is open to others again, against its generated leader.
  assert.equal((await b.call('POST', '/api/claim', { area: area.id, code: code('d2', since + 60e3, 4), since })).body.won, true);
});

test('one player can win at most 12 areas a day', async () => {
  const env = envOf();
  let t = Date.now();
  const a = client(env, () => t);
  await a.join();
  // Station areas from all over the island, easiest leaders first.
  const spots = [...new Map([[1.3331, 103.7423], [1.3521, 103.9449], [1.4360, 103.7865], [1.2800, 103.8390]].flatMap(p => Leaders.leadersNear(...p)).map(l => [l.id, l])).values()].slice(0, 14);
  const win = (l, i) => a.call('POST', '/api/claim', { area: l.id, code: code('c' + i, t - 1800e3, 5), since: t - 1900e3 });
  for (let i = 0; i < 12; i++) assert.equal((await win(spots[i], i)).body.won, true, 'win ' + i);
  const over = await win(spots[12], 12);
  assert.equal(over.status, 429); assert.equal(over.body.error, 'daily limit');
  t += 25 * 3600e3;
  assert.equal((await win(spots[12], 13)).body.won, true);
});

test('accounts nobody uses for half a year disappear, and so do areas without a player', async () => {
  const env = envOf();
  let t = Date.now();
  const a = client(env, () => t), b = client(env, () => t);
  await a.join(); const since = t - 3600e3;
  assert.equal((await a.call('POST', '/api/claim', { area: area.id, code: code('o1', since + 60e3, 5), since })).body.won, true);
  t += 150 * 864e5;
  await b.join(); await cleanup(env, t);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM areas').get().n, 1);
  t += 40 * 864e5;
  await cleanup(env, t);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM players').get().n, 1);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM areas').get().n, 0);
});

test('claims check the window, demo workouts, forged codes and locked regions', async () => {
  const env = envOf();
  let t = Date.now();
  const a = client(env, () => t);
  await a.join();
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
  assert.equal(await err({ area: area.id, code: code('x9', t - 60e3, 5, 15), since }), 'future');              // not finished yet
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
  await a.join(); await b.join();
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

// Holds every batch until `n` of them wait, so all of them checked the same old state.
function together(env, n) {
  const real = env.DB.batch;
  let open, count = 0;
  const gate = new Promise(ok => { open = ok; });
  env.DB.batch = async stmts => { if (++count === n) open(); await gate; return real(stmts); };
  return () => { env.DB.batch = real; };
}

test('the same win sent twice at once is a win both times', async () => {
  const env = envOf(), t = Date.now(), since = t - 3600e3, a = client(env, () => t);
  await a.join();
  const send = () => a.call('POST', '/api/claim', { area: area.id, code: code('tw', since + 60e3, 4.5), since });
  const undo = together(env, 2), both = await Promise.all([send(), send()]);
  undo();
  assert.deepEqual(both.map(r => [r.status, r.body.won]), [[200, true], [200, true]], JSON.stringify(both.map(r => r.body)));
});

test('two workouts sent at once for one area: the losing one stays usable and the old leader hears once', async () => {
  const env = envOf(), t = Date.now(), since = t - 3600e3, a = client(env, () => t), b = client(env, () => t);
  await a.join(); await b.join();
  assert.equal((await b.call('POST', '/api/claim', { area: area.id, code: code('b0', since + 60e3, 4), since })).body.won, true);
  const send = (id, l, place) => a.call('POST', '/api/claim', { area: place, code: code(id, since + 60e3, l), since });
  const undo = together(env, 2), both = await Promise.all([send('t1', 4.5, area.id), send('t2', 5, area.id)]);
  undo();
  assert.deepEqual(both.map(r => r.body.won === true).sort(), [false, true]);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM takes').get().n, 1);
  const lost = both[0].body.won ? ['t2', 5] : ['t1', 4.5];
  assert.equal((await send(lost[0], lost[1], SG[1].id)).body.won, true);
});

test('a station outside the built-in list counts for the region its own leader sent, and never inside Singapore', async () => {
  const env = envOf(), t = Date.now(), since = t - 3600e3, a = client(env, () => t), b = client(env, () => t);
  await a.join(); await b.join();
  const send = (who, id, l, areaId, at) => who.call('POST', '/api/claim', { area: areaId, code: code(id, since + 60e3, l), since, at });
  const region = id => env.DB.raw.prepare('SELECT region, country FROM areas WHERE id = ?').get(id);
  const shanghai = { lat: 31.2304, lng: 121.4737 };
  // No usable position: no claim, instead of a station at 0,0.
  for (const at of [undefined, null, { lat: null, lng: null }, { lat: '', lng: '' }, { lat: [], lng: [] }]) assert.equal((await send(a, 'n0', 4, 'S_n468916502', at)).body.error, 'no leader');
  // Someone sends a wrong place first; the next leader's own place counts for them.
  assert.equal((await send(a, 'n1', 4, 'S_n468916502', { lat: 0, lng: 0 })).body.won, true);
  assert.equal((await send(b, 'n2', 5, 'S_n468916502', shanghai)).body.won, true);
  assert.deepEqual({ ...region('S_n468916502') }, { region: 'R_SH_C', country: 'C_CN' });
  // Singapore's stations are all built in, so an unknown one there is made up.
  assert.equal((await send(a, 'n3', 5, 'S_n999999001', { lat: 1.31, lng: 103.83 })).body.error, 'no leader');
});

test('a watch that runs fast: the win is taken, or waits until its time has come', async () => {
  const env = envOf();
  let t = Date.now();
  const a = client(env, () => t);
  await a.join();
  const since = t - 1200e3, ends = min => t + min * 60e3 - 900e3; // a 15-minute workout ending this many minutes ahead
  assert.equal((await a.call('POST', '/api/claim', { area: area.id, code: code('f1', ends(9), 5), since })).body.won, true);
  const late = { area: SG[1].id, code: code('f2', ends(14), 5), since };
  assert.equal((await a.call('POST', '/api/claim', late)).body.error, 'future');
  t += 5 * 60e3;
  assert.equal((await a.call('POST', '/api/claim', late)).body.won, true);
});

test('every call that reads the database is rate limited', async () => {
  const env = envOf(), a = client(env, () => Date.now());
  await a.join();
  env.READ_LIMIT = { limit: async () => ({ success: false }) };
  let reads = 0;
  const real = env.DB.prepare;
  env.DB.prepare = sql => { reads++; return real(sql); };
  for (const [m, p] of [['POST', '/api/me'], ['POST', '/api/claim'], ['POST', '/api/delete'], ['GET', '/api/top'], ['GET', '/api/areas?ids=' + area.id]]) {
    assert.equal((await a.call(m, p, m === 'POST' ? {} : undefined)).status, 429, p);
  }
  assert.equal(reads, 0);
});

test('a cheater can be removed by the id other players see: their areas are free again, nobody else changes', async () => {
  const env = envOf(), t = Date.now(), since = t - 3600e3, a = client(env, () => t), b = client(env, () => t);
  const bad = await a.join(), good = await b.join();
  assert.equal((await b.call('POST', '/api/claim', { area: area.id, code: code('g1', since + 60e3, 4), since })).body.won, true);
  assert.equal((await a.call('POST', '/api/claim', { area: area.id, code: code('c1', since + 60e3, 5), since })).body.won, true);
  assert.equal((await b.call('POST', '/api/claim', { area: SG[1].id, code: code('g2', since + 60e3, 5), since })).body.won, true);
  env.DB.raw.exec(removal(bad.pub));
  assert.equal((await a.call('POST', '/api/me', {})).status, 401);
  assert.deepEqual(Object.keys((await b.call('GET', '/api/areas?ids=' + area.id + ',' + SG[1].id)).body.areas), [SG[1].id]);
  assert.equal((await b.call('POST', '/api/me', {})).body.pub, good.pub);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM used WHERE player = ?").get(bad.id).n, 0);
  for (const wrong of ['', 'x', "a' OR '1'='1", bad.id, undefined]) assert.throws(() => removal(wrong), /12 characters/);
});

test('phones with the version before 1.0, which joined without asking, can neither join nor send wins', async () => {
  const env = envOf(), t = Date.now(), since = t - 3600e3, a = client(env, () => t);
  assert.equal((await a.call('POST', '/api/hello', { v: undefined, name: 'x', pet: 'kumo' })).body.error, 'old app');
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM players').get().n, 0);
  await a.join();
  assert.equal((await a.call('POST', '/api/claim', { v: undefined, area: area.id, code: code('v1', since + 60e3, 5), since })).body.error, 'old app');
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM areas').get().n, 0);
});

// Runs fn between a claim's checks and its writes.
function between(env, fn) {
  const real = env.DB.batch;
  env.DB.batch = async stmts => { env.DB.batch = real; await fn(); return real(stmts); };
}
const rows = (env, table) => env.DB.raw.prepare('SELECT COUNT(*) AS n FROM ' + table).get().n;

test('leaving while a win is on its way leaves nothing behind', async () => {
  const env = envOf(), t = Date.now(), since = t - 3600e3, a = client(env, () => t);
  await a.join();
  between(env, () => a.call('POST', '/api/delete', {}));
  const r = await a.call('POST', '/api/claim', { area: area.id, code: code('l1', since + 60e3, 5), since });
  assert.notEqual(r.body.won, true);
  assert.deepEqual([rows(env, 'players'), rows(env, 'areas'), rows(env, 'used')], [0, 0, 0]);
});

test('a weaker win never replaces a stronger record that arrived meanwhile, even when the area was freed in between', async () => {
  const env = envOf(), t = Date.now(), since = t - 3600e3, [a, b, c] = [0, 0, 0].map(() => client(env, () => t));
  await a.join(); await b.join(); await c.join();
  const send = (who, id, l) => who.call('POST', '/api/claim', { area: area.id, code: code(id, since + 60e3, l), since });
  assert.equal((await send(a, 'k1', 4)).body.won, true);
  between(env, async () => { await a.call('POST', '/api/delete', {}); assert.equal((await send(b, 'k2', 5)).body.won, true); });
  assert.equal((await send(c, 'k3', 4.5)).body.error, 'changed');
  assert.equal(env.DB.raw.prepare('SELECT score FROM areas').get().score, 50);
  assert.deepEqual([rows(env, 'takes'), rows(env, 'used')], [0, 2]); // k1 (nobody's any more) and k2
});

test('two wins at once cannot pass the daily limit', async () => {
  const env = envOf(), t = Date.now(), since = t - 3600e3, a = client(env, () => t);
  await a.join();
  const id = env.DB.raw.prepare('SELECT id FROM players').get().id;
  for (let i = 0; i < 11; i++) env.DB.raw.prepare('INSERT INTO used (workout, player, area, at) VALUES (?, ?, ?, ?)').run('u' + i, id, 'S_X' + i, t - 1000);
  const send = i => a.call('POST', '/api/claim', { area: SG[i].id, code: code('m' + i, since + 60e3, 5), since });
  const undo = together(env, 2), both = await Promise.all([send(0), send(1)]);
  undo();
  assert.deepEqual(both.map(r => r.body.won === true).sort(), [false, true]);
  assert.deepEqual([rows(env, 'used'), rows(env, 'areas')], [12, 1]);
  assert.equal((await send(both[0].body.won ? 1 : 0)).body.error, 'daily limit');
});

test('a win whose answer got lost is still a win days later', async () => {
  const env = envOf();
  let t = Date.now();
  const a = client(env, () => t), since = t - 3600e3, send = () => a.call('POST', '/api/claim', { area: area.id, code: code('z1', since + 60e3, 5), since });
  await a.join();
  assert.equal((await send()).body.won, true);
  t += 30 * 3600e3;
  assert.equal((await send()).body.won, true);
  t += 5 * 864e5; await cleanup(env, t); // the used-workout row is gone by now
  assert.equal((await send()).body.won, true);
});

test('whoever leaves, is removed or is forgotten also disappears from the notices others got', async () => {
  for (const how of ['leave', 'remove', 'idle']) {
    const env = envOf();
    let t = Date.now();
    const a = client(env, () => t), b = client(env, () => t), since = t - 3600e3;
    const ann = await a.join(); await b.join();
    assert.equal((await b.call('POST', '/api/claim', { area: area.id, code: code('p1', since + 60e3, 4), since })).body.won, true);
    assert.equal((await a.call('POST', '/api/claim', { area: area.id, code: code('p2', since + 60e3, 5), since })).body.won, true);
    assert.equal((await b.call('POST', '/api/me', {})).body.lost[0].by, ann.name);
    if (how === 'leave') await a.call('POST', '/api/delete', {});
    else if (how === 'remove') env.DB.raw.exec(removal(ann.pub));
    else { env.DB.raw.prepare('UPDATE players SET seen = 0 WHERE pub = ?').run(ann.pub); await cleanup(env, t); }
    const lost = (await b.call('POST', '/api/me', {})).body.lost;
    assert.equal(lost.length, 1, how); assert.equal(lost[0].by, '', how);
    assert.equal(JSON.stringify(env.DB.raw.prepare('SELECT * FROM takes').all()).includes(ann.id), false, how);
  }
  // Notices to a forgotten player go with them.
  const env = envOf(), t = Date.now();
  env.DB.raw.prepare("INSERT INTO takes (area, loser, winner_name, score, at) VALUES ('x', 'gone', '#1.1.11', 1, ?)").run(t);
  await cleanup(env, t);
  assert.equal(rows(env, 'takes'), 0);
});

test('the top list is worked out once and shared, and a player who leaves is off it at once', async () => {
  const env = envOf();
  delete env.NO_CACHE;
  let t = Date.now();
  const a = client(env, () => t), since = t - 3600e3;
  await a.join();
  assert.equal((await a.call('POST', '/api/claim', { area: area.id, code: code('q1', since + 60e3, 5), since })).body.won, true);
  let scans = 0;
  const real = env.DB.prepare;
  env.DB.prepare = sql => { if (/GROUP BY/.test(sql)) scans++; return real(sql); };
  for (let i = 0; i < 4; i++) assert.equal((await a.call('GET', '/api/top')).body.top.length, 1);
  assert.equal(scans, 1);
  await a.call('POST', '/api/delete', {});
  assert.deepEqual((await a.call('GET', '/api/top')).body.top, []);
  t += 20 * 60e3;
  await a.call('GET', '/api/top');
  assert.equal(scans, 3);
});

test('a player who leaves while the top list is being worked out is not kept in it', async () => {
  const env = envOf();
  delete env.NO_CACHE;
  const t = Date.now(), a = client(env, () => t), since = t - 3600e3;
  await a.join();
  assert.equal((await a.call('POST', '/api/claim', { area: area.id, code: code('q2', since + 60e3, 5), since })).body.won, true);
  const real = env.DB.prepare;
  let left = false;
  // They leave just before the list is stored.
  const late = s => Object.assign({}, s, { bind: (...x) => late(s.bind(...x)), ...Object.fromEntries(['run', 'first', 'all'].map(k => [k, async () => { if (!left) { left = true; await a.call('POST', '/api/delete', {}); } return s[k](); }])) });
  env.DB.prepare = sql => (/^INSERT INTO shared/.test(sql) ? late(real(sql)) : real(sql));
  await a.call('GET', '/api/top');
  assert.ok(left);
  assert.deepEqual((await a.call('GET', '/api/top')).body.top, []);
});

test('the database from before 1.0 is brought up to date: typed names go, nothing else is lost', () => {
  const db = new DatabaseSync(':memory:'), read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  db.exec(`CREATE TABLE players (id TEXT PRIMARY KEY, pub TEXT NOT NULL UNIQUE, token TEXT NOT NULL, name TEXT NOT NULL, pet TEXT NOT NULL DEFAULT 'mochi', created INTEGER NOT NULL, seen INTEGER NOT NULL);
    CREATE TABLE areas (id TEXT PRIMARY KEY, player TEXT NOT NULL, effort TEXT NOT NULL, score REAL NOT NULL, at INTEGER NOT NULL, since INTEGER NOT NULL, rev INTEGER NOT NULL, region TEXT, country TEXT, title TEXT);
    CREATE TABLE takes (n INTEGER PRIMARY KEY AUTOINCREMENT, area TEXT NOT NULL, loser TEXT NOT NULL, winner_name TEXT NOT NULL, score REAL NOT NULL, at INTEGER NOT NULL, title TEXT);
    CREATE TABLE used (workout TEXT PRIMARY KEY, player TEXT NOT NULL, area TEXT NOT NULL, at INTEGER NOT NULL);
    INSERT INTO players VALUES ('1', 'p1', 't', 'Real Name', 'kumo', 1, 1), ('2', 'p2', 't', '#1bad.2word.99', 'kumo', 1, 1);
    INSERT INTO areas VALUES ('S_EW24', '1', '[]', 30, 1, 1, 1, NULL, NULL, 'typed title');
    INSERT INTO takes (area, loser, winner_name, score, at, title) VALUES ('S_EW24', '2', 'Real Name', 30, 1, 'typed title');`);
  db.exec(read('upgrade-1.0.sql')); db.exec(read('schema.sql')); db.exec(read('schema.sql'));
  const names = db.prepare('SELECT name FROM players ORDER BY id').all().map(x => x.name);
  names.forEach(n => { assert.match(n, /^#\d{1,2}\.\d{1,2}\.\d\d$/); assert.notEqual(Names.show(n), n); });
  assert.equal(JSON.stringify([db.prepare('SELECT * FROM areas').all(), db.prepare('SELECT * FROM takes').all()]).match(/Real Name|typed/), null);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM takes').get().n, 1); assert.equal(db.prepare('SELECT score FROM areas').get().score, 30);
});
