/*
 * FitMon multiplayer API (Cloudflare Worker + D1). It keeps one thing: which real player leads each
 * area, with the workout record a challenger must beat. Everything else (energy, pets, battles) stays
 * on the phone. Areas nobody has taken yet keep their generated leader (phone/leaders.js), which the
 * server rebuilds from the area id to check a claim.
 *
 *   POST /api/hello   { pet }                                -> { id, token, pub, name }   new player
 *   POST /api/me      { newName?, pet?, since? }   (auth)    -> { pub, name, pet, areas, more, lost, last }
 *   POST /api/delete  {}                        (auth)       -> { ok }   the player and everything about them
 *   GET  /api/areas?ids=a,b,c                                -> { areas: { id: { pub, name, pet, score, effort } } }
 *   POST /api/claim   { area, code, since, at? } (auth) -> { won, record, mine } or { error }
 *   GET  /api/top                                            -> { top: [{ pub, name, pet, areas }] }
 *
 * /hello and /claim need v: 2 in the body. Phones with the version before 1.0 joined without asking; a page of
 * theirs still open somewhere must not make accounts or send workouts any more.
 *
 * Names are picked here (phone/names.js), never typed, so there is no text to moderate.
 *
 * Auth: "Authorization: Bearer <id>.<token>". Both are random; only the token's SHA-256 is stored, and the
 * id is never shown to other players (they see `pub`, a separate random id).
 *
 * Free-tier budget (D1: 100k row writes and 5M row reads a day, 50 queries per request): reads never
 * write, rate limits use Workers rate-limit bindings (no database rows), `seen` is written at most hourly,
 * names are joined from players instead of copied into areas, and /top is worked out every 15 minutes for everyone.
 *
 * Anti-cheat is light: the watch's QR check can be forged by anyone who reads the code, so the server
 * only makes cheating less convenient (one area per workout, recent 10+ minute workouts, DAY_WINS areas a
 * day, rate limits). Keep area rewards modest; a record is not proof of exercise.
 */
import Leaders from '../phone/leaders.js';
import Sync from '../phone/sync.js';
import Names from '../phone/names.js';

const API_VERSION = 1;
const HOUR = 3600e3, DAY = 24 * HOUR;
const CHALLENGE_MS = Leaders.CHALLENGE_HOURS * HOUR;
const LATE_SYNC_MS = DAY;                // same as phone/game.js: a workout may sync up to a day late
const CLOCK_MS = 5 * 60e3;               // watch and phone clocks drift a little
const AHEAD_MS = 10 * 60e3;              // same as FUTURE_MS in phone/game.js: a watch may run this far ahead
const MIN_SEC = Leaders.WINDOW_MIN * 60; // a claim needs a full best-10-minute window
const AREA_ID = /^(L-?\d{1,6}_-?\d{1,6}|S_(?:[A-Z]{2,3}\d{1,3}[A-Z]?|[nwr]\d{1,12})|R_[A-Z]{2,3}_[CNESW]|C_[A-Z]{2})$/;
const OSM_ID = /^S_[nwr]\d+$/, REGION_ID = /^R_[A-Z]{2,3}_[CNESW]$/, COUNTRY_ID = /^C_[A-Z]{2}$/;
const PETS = ['mochi', 'kumo', 'kuma', 'kitsu', 'pistachio', 'luna', 'bao', 'kueh', 'yolk', 'taro', 'ebi', 'duri', 'kopi', 'yue'];
const MAX_IDS = 40, TOP_N = 20, ME_AREAS = 1000, LOST_PAGE = 20, MAX_BODY = 8000;
const SEEN_EVERY = HOUR, TOP_CACHE_MS = 15 * 60e3;
const APP_V = 2;                         // the oldest phone version that asks before going online
const DAY_WINS = 12;                     // areas one player can take in 24 h: each needs a walk there and 10 minutes
const IDLE_MS = 180 * DAY;               // accounts unused this long are deleted, and their areas freed
const KEEP_USED_MS = CHALLENGE_MS + LATE_SYNC_MS + DAY, KEEP_TAKES_MS = 60 * DAY;

// ---- helpers ------------------------------------------------------------------------------------
function json(data, status, cors, extra) {
  data.api = API_VERSION;
  return new Response(JSON.stringify(data), { status: status || 200, headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, cors, extra) });
}
const fail = (reason, status, cors) => json({ error: reason }, status || 400, cors);

function corsFor(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  const ok = !origin || allowed.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  if (!ok) return null;
  return origin ? { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Max-Age': '86400' } : {};
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function randomHex(bytes) { const a = new Uint8Array(bytes); crypto.getRandomValues(a); return [...a].map(b => b.toString(16).padStart(2, '0')).join(''); }
// Equal-time compare, so a token can't be guessed byte by byte from response times.
function same(a, b) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }

const cleanPet = v => PETS.includes(v) ? v : 'mochi';

// Rate limits: Cloudflare rate-limit bindings (approximate, per location, no database writes).
// Missing bindings (local tests) mean no limit unless the test passes its own.
async function allowed(env, binding, key) {
  const rl = env[binding];
  if (!rl || typeof rl.limit !== 'function') return true;
  try { return (await rl.limit({ key })).success; } catch (e) { return true; }
}
const ipOf = request => request.headers.get('CF-Connecting-IP') || 'local';

async function auth(request, env) {
  const m = /^Bearer ([a-f0-9]{16})\.([a-f0-9]{64})$/.exec(request.headers.get('Authorization') || '');
  if (!m) return null;
  const p = await env.DB.prepare('SELECT * FROM players WHERE id = ?').bind(m[1]).first();
  if (!p || !same(p.token, await sha256(m[2]))) return null;
  return p;
}

// JSON object bodies only, and never more than MAX_BODY bytes read into memory.
async function body(request) {
  const len = Number(request.headers.get('Content-Length'));
  if (len > MAX_BODY) return null;
  if (!request.body) return {};
  const reader = request.body.getReader(), parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) { try { await reader.cancel(); } catch (e) { /* ignore */ } return null; }
    parts.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  parts.forEach(p => { bytes.set(p, at); at += p.byteLength; });
  try { const v = JSON.parse(new TextDecoder().decode(bytes) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch (e) { return null; }
}

// The area row with the leader's current name and pet (joined, so renaming never rewrites areas).
const AREA_SELECT = 'SELECT a.*, p.name AS pname, p.pet AS ppet, p.pub AS ppub FROM areas a JOIN players p ON p.id = a.player';

// The record to beat in an area: the real leader's, or the generated leader's when nobody holds it.
async function currentOf(env, id, pos) {
  const row = await env.DB.prepare(AREA_SELECT + ' WHERE a.id = ?').bind(id).first();
  if (row) return { row, score: row.score, record: { name: row.pname, pet: row.ppet, score: row.score, effort: JSON.parse(row.effort) } };
  const L = Leaders.leaderById(id, pos);
  return L ? { row: null, npc: L, score: L.record.score, record: { name: L.name, pet: L.pet, score: L.record.score, effort: Leaders.bestWindow(L.record.effortByMin).mins } } : null;
}

// Region and country areas open after leading enough areas below them (same rule as phone/game.js).
async function unlocked(env, player, id) {
  if (REGION_ID.test(id)) {
    const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM areas WHERE player = ? AND region = ? AND id LIKE 'S\\_%' ESCAPE '\\'").bind(player, id).first();
    return r.n >= Leaders.REGION_TIER.need;
  }
  if (COUNTRY_ID.test(id)) {
    const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM areas WHERE player = ? AND country = ? AND id LIKE 'R\\_%' ESCAPE '\\'").bind(player, id).first();
    return r.n >= Leaders.COUNTRY_TIER.need;
  }
  return true;
}

// Where an area belongs and what it's called. Built-in areas never change place. For a station from OpenStreetMap
// the server only has the claimant's word, so each leader's own position counts, for their own regions only: nobody
// can spoil a station for the next leader. The name comes from the built-in lists, never from the player; areas
// outside them have none, and the phone names those itself.
function placeOf(id, cur, pos) {
  const L = OSM_ID.test(id) && pos ? Leaders.leaderById(id, pos) : cur.npc;
  if (!L) return { region: cur.row.region, country: cur.row.country, title: cur.row.title };
  const title = L.station || (L.level && L.title) || null;
  if (REGION_ID.test(id)) return { region: id, country: L.country || null, title };
  if (COUNTRY_ID.test(id)) return { region: null, country: id, title };
  return { region: L.region || null, country: L.country || null, title };
}

// One transaction: mark the workout used, tell the old leader, then move the area. The first statement checks that
// the area still has exactly the record we compared with, that the player still exists and that the day's limit
// isn't reached; the others need its row and the same record. The area itself moves last, so either all of it
// happens or none. (A reused workout breaks the primary key, which undoes everything too.)
async function take(env, p, id, cur, pos, mine, w, now) {
  const place = placeOf(id, cur, pos);
  const effort = JSON.stringify(mine.mins);
  // rev alone isn't enough: it starts again at 1 when an area is freed and taken anew.
  const still = cur.row ? 'EXISTS (SELECT 1 FROM areas WHERE id = ? AND rev = ? AND player = ? AND at = ?)' : 'NOT EXISTS (SELECT 1 FROM areas WHERE id = ?)';
  const same = cur.row ? [id, cur.row.rev, cur.row.player, cur.row.at] : [id];
  const marked = still + ' AND EXISTS (SELECT 1 FROM used WHERE workout = ? AND player = ? AND area = ?)', mark = [...same, w.id, p.id, id];
  const stmts = [env.DB.prepare('INSERT INTO used (workout, player, area, at) SELECT ?, ?, ?, ? WHERE ' + still +
    ' AND EXISTS (SELECT 1 FROM players WHERE id = ?) AND (SELECT COUNT(*) FROM used WHERE player = ? AND at > ?) < ?').bind(w.id, p.id, id, now, ...same, p.id, p.id, now - DAY, DAY_WINS)];
  if (cur.row) {
    stmts.push(env.DB.prepare('INSERT INTO takes (area, loser, winner, winner_name, score, at, title) SELECT ?, ?, ?, ?, ?, ?, ? WHERE ' + marked)
      .bind(id, cur.row.player, p.id, p.name, mine.score, now, place.title, ...mark));
    stmts.push(env.DB.prepare('UPDATE areas SET player = ?, effort = ?, score = ?, at = ?, since = ?, rev = rev + 1, region = ?, country = ? WHERE id = ? AND ' + marked)
      .bind(p.id, effort, mine.score, w.at, now, place.region, place.country, id, ...mark));
  } else {
    stmts.push(env.DB.prepare('INSERT INTO areas (id, player, effort, score, at, since, rev, region, country, title) SELECT ?, ?, ?, ?, ?, ?, 1, ?, ?, ? WHERE ' + marked)
      .bind(id, p.id, effort, mine.score, w.at, now, place.region, place.country, place.title, ...mark));
  }
  let res;
  try { res = await env.DB.batch(stmts); } catch (e) { return { error: /UNIQUE|constraint/i.test(String(e && e.message)) ? 'used' : 'busy' }; }
  const moved = res[res.length - 1].meta;
  return moved && moved.changes ? { ok: true } : { error: 'changed' }; // someone else took it a moment ago; asking again gives the exact reason
}

// ---- routes ----------------------------------------------------------------------------------------
async function hello(request, env, now, cors) {
  if (!(await allowed(env, 'HELLO_LIMIT', ipOf(request)))) return fail('slow down', 429, cors);
  const b = await body(request);
  if (!b) return fail('bad body', 400, cors);
  if (!(b.v >= APP_V)) return fail('old app', 400, cors);
  const id = randomHex(8), token = randomHex(32), pub = randomHex(6);
  const name = Names.make();
  await env.DB.prepare('INSERT INTO players (id, pub, token, name, pet, created, seen) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, pub, await sha256(token), name, cleanPet(b.pet), now, now).run();
  return json({ id, token, pub, name }, 200, cors);
}

async function me(request, env, now, p, cors) {
  const b = await body(request);
  if (!b) return fail('bad body', 400, cors);
  const name = b.newName === true ? Names.make() : p.name;
  const pet = b.pet != null ? cleanPet(b.pet) : p.pet;
  if (name !== p.name || pet !== p.pet) {
    if (!(await allowed(env, 'WRITE_LIMIT', p.id))) return fail('slow down', 429, cors);
    await env.DB.prepare('UPDATE players SET name = ?, pet = ?, seen = ? WHERE id = ?').bind(name, pet, now, p.id).run();
  } else if (now - p.seen > SEEN_EVERY) {
    await env.DB.prepare('UPDATE players SET seen = ? WHERE id = ?').bind(now, p.id).run();
  }
  const since = Number.isSafeInteger(b.since) && b.since >= 0 ? b.since : 0;
  const rows = (await env.DB.prepare('SELECT id, score, effort, at, since, region, country, title FROM areas WHERE player = ? LIMIT ?').bind(p.id, ME_AREAS + 1).all()).results;
  const areas = rows.slice(0, ME_AREAS).map(r => ({ id: r.id, score: r.score, effort: JSON.parse(r.effort), at: r.at, region: r.region, country: r.country, title: r.title }));
  // Oldest unread first; `last` is the newest one sent, so nothing between pages is skipped.
  const lost = (await env.DB.prepare('SELECT n, area, winner_name, score, at, title FROM takes WHERE loser = ? AND n > ? ORDER BY n ASC LIMIT ?').bind(p.id, since, LOST_PAGE).all()).results
    .map(r => ({ n: r.n, area: r.area, by: r.winner_name, score: r.score, at: r.at, title: r.title }));
  const last = lost.length ? lost[lost.length - 1].n : since;
  return json({ pub: p.pub, name, pet, areas, more: rows.length > ME_AREAS, lost, last, moreLost: lost.length === LOST_PAGE }, 200, cors);
}

// Everything about the player goes. Their workouts of the last days stay marked as used, without saying whose
// they were, so leaving and joining again can't count one twice. Freed areas get their generated leader back.
async function remove(env, p, cors) {
  if (!(await allowed(env, 'WRITE_LIMIT', p.id))) return fail('slow down', 429, cors);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM areas WHERE player = ?').bind(p.id),
    env.DB.prepare('DELETE FROM takes WHERE loser = ?').bind(p.id),
    env.DB.prepare("UPDATE takes SET winner = NULL, winner_name = '' WHERE winner = ?").bind(p.id),
    env.DB.prepare("UPDATE used SET player = '' WHERE player = ?").bind(p.id),
    env.DB.prepare('DELETE FROM players WHERE id = ?').bind(p.id),
    env.DB.prepare('DELETE FROM shared') // the top list may name them
  ]);
  return json({ ok: true }, 200, cors);
}

async function areas(request, env, now, url, cors) {
  if (!(await allowed(env, 'READ_LIMIT', ipOf(request)))) return fail('slow down', 429, cors);
  const ids = [...new Set(String(url.searchParams.get('ids') || '').split(',').filter(id => AREA_ID.test(id)))].slice(0, MAX_IDS);
  const out = {};
  if (ids.length) {
    const rows = (await env.DB.prepare(AREA_SELECT + ` WHERE a.id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()).results;
    rows.forEach(r => { out[r.id] = { pub: r.ppub, name: r.pname, pet: r.ppet, score: r.score, effort: JSON.parse(r.effort) }; });
  }
  return json({ areas: out }, 200, cors);
}

async function claim(request, env, now, p, cors) {
  if (!(await allowed(env, 'WRITE_LIMIT', p.id))) return fail('slow down', 429, cors);
  const b = await body(request);
  if (!b || typeof b.area !== 'string' || !AREA_ID.test(b.area) || typeof b.code !== 'string' || b.code.length > 400) return fail('bad body', 400, cors);
  if (!(b.v >= APP_V)) return fail('old app', 400, cors);
  const dec = Sync.decode(b.code);
  if (!dec.ok) return fail('code', 400, cors);
  const w = dec.workout;
  if (w.demo) return fail('demo', 400, cors);
  const pos = b.at && Number.isFinite(b.at.lat) && Number.isFinite(b.at.lng) && Math.abs(b.at.lat) <= 90 && Math.abs(b.at.lng) <= 180 ? { lat: b.at.lat, lng: b.at.lng } : null;
  const cur = await currentOf(env, b.area, pos);
  const mine = Leaders.bestWindow(w.effortByMin);
  // Already used: the same win sent again (its answer got lost, maybe days ago) is answered as a win; anything else
  // is refused. The used row goes after a few days, but the area itself still knows which workout took it.
  const before = () => env.DB.prepare('SELECT player, area FROM used WHERE workout = ?').bind(w.id).first();
  const repeat = () => json({ won: true, repeat: true, record: cur && cur.record, mine: { score: mine.score } }, 200, cors);
  const again = u => u.player === p.id && u.area === b.area ? repeat() : fail('used', 409, cors);
  const used = await before();
  if (used) return again(used);
  if (cur && cur.row && cur.row.player === p.id && cur.row.at === w.at) return repeat();
  // A full best-10-minute window, finished by now (a watch may run ahead a little).
  // 'future' is not a final answer: the phone sends the win again later, when it has come true.
  if (!(w.sec >= MIN_SEC)) return fail('short', 400, cors);
  if (w.at + w.sec * 1000 > now + AHEAD_MS) return fail('future', 400, cors);
  const since = Number(b.since);
  // The challenge started at most a day and a few hours ago, and the workout began inside its window.
  if (!isFinite(since) || since > now + CLOCK_MS || now - since > CHALLENGE_MS + LATE_SYNC_MS) return fail('late', 400, cors);
  if (w.at < since - CLOCK_MS || w.at > since + CHALLENGE_MS) return fail('window', 400, cors);
  // Singapore's stations are all built in, so an OpenStreetMap one there is a double or made up.
  if (OSM_ID.test(b.area) && pos && Leaders.inSingapore(pos.lat, pos.lng)) return fail('no leader', 404, cors);
  if (!cur) return fail('no leader', 404, cors);
  if (cur.row && cur.row.player === p.id) return fail('mine', 409, cors);
  if (!(await unlocked(env, p.id, b.area))) return fail('locked', 403, cors);
  if (!Leaders.beatsRecord(mine.score, cur.score)) return json({ won: false, record: cur.record, mine: { score: mine.score } }, 200, cors);
  const today = await env.DB.prepare('SELECT COUNT(*) AS n FROM used WHERE player = ? AND at > ?').bind(p.id, now - DAY).first();
  if (today.n >= DAY_WINS) return fail('daily limit', 429, cors);
  const r = await take(env, p, b.area, cur, pos, mine, w, now);
  if (r.error) {
    // The same win may have been sent twice at once, and the other one got there first.
    const other = r.error === 'busy' ? null : await before();
    return other ? again(other) : fail(r.error, 409, cors);
  }
  return json({ won: true, record: cur.record, mine: { score: mine.score } }, 200, cors);
}

// Counting everyone's areas reads the whole table, so the result is kept in the database for all requests.
async function top(request, env, now, cors) {
  if (!(await allowed(env, 'READ_LIMIT', ipOf(request)))) return fail('slow down', 429, cors);
  const kept = env.NO_CACHE ? null : await env.DB.prepare("SELECT at, value FROM shared WHERE id = 'top'").first();
  let list = kept && now - kept.at < TOP_CACHE_MS ? JSON.parse(kept.value) : null;
  if (!list) {
    // Counted and stored in one statement: nobody can leave in between and stay on the list.
    const made = await env.DB.prepare(`INSERT INTO shared (id, at, value)
      SELECT 'top', ?, json_group_array(json_object('pub', pub, 'name', name, 'pet', pet, 'areas', n)) FROM (
        SELECT p.pub AS pub, p.name AS name, p.pet AS pet, COUNT(*) AS n, MIN(a.since) AS first
        FROM areas a JOIN players p ON p.id = a.player GROUP BY a.player ORDER BY n DESC, first ASC LIMIT ?) WHERE true
      ON CONFLICT(id) DO UPDATE SET at = excluded.at, value = excluded.value RETURNING value`).bind(now, TOP_N).first();
    list = JSON.parse(made.value);
  }
  return json({ top: list }, 200, cors, { 'Cache-Control': 'public, max-age=300' });
}

export async function handle(request, env, now) {
  now = now || Date.now();
  const cors = corsFor(request, env);
  if (!cors) return fail('origin', 403);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  try {
    if (path === '/api/areas' && request.method === 'GET') return await areas(request, env, now, url, cors);
    if (path === '/api/top' && request.method === 'GET') return await top(request, env, now, cors);
    if (path === '/api/hello' && request.method === 'POST') return await hello(request, env, now, cors);
    if (request.method === 'POST' && ['/api/me', '/api/claim', '/api/delete'].includes(path)) {
      if (!(await allowed(env, 'READ_LIMIT', ipOf(request)))) return fail('slow down', 429, cors);
      const p = await auth(request, env);
      if (!p) return fail('auth', 401, cors);
      return path === '/api/me' ? await me(request, env, now, p, cors) : path === '/api/claim' ? await claim(request, env, now, p, cors) : await remove(env, p, cors);
    }
    if (path === '' || path === '/api') return json({ ok: true, game: 'FitMon' }, 200, cors);
    return fail('not found', 404, cors);
  } catch (e) {
    return fail('server', 500, cors);
  }
}

// Daily clean-up: workouts too old to claim with, old take notices, accounts nobody uses any more, and whatever
// belongs to a player who is gone (their areas get the generated leader back, notices lose their name).
export async function cleanup(env, now) {
  now = now || Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM used WHERE at < ?').bind(now - KEEP_USED_MS),
    env.DB.prepare('DELETE FROM takes WHERE at < ?').bind(now - KEEP_TAKES_MS),
    env.DB.prepare('DELETE FROM players WHERE seen < ?').bind(now - IDLE_MS),
    env.DB.prepare('DELETE FROM areas WHERE player NOT IN (SELECT id FROM players)'),
    env.DB.prepare('DELETE FROM takes WHERE loser NOT IN (SELECT id FROM players)'),
    env.DB.prepare("UPDATE takes SET winner = NULL, winner_name = '' WHERE winner IS NOT NULL AND winner NOT IN (SELECT id FROM players)"),
    env.DB.prepare('DELETE FROM shared')
  ]);
}

export default {
  fetch: (request, env) => handle(request, env),
  scheduled: (event, env, ctx) => ctx.waitUntil(cleanup(env))
};
