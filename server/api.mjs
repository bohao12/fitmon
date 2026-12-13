/*
 * FitMon multiplayer API (Cloudflare Worker + D1). It keeps one thing: which real player leads each
 * area, with the workout record a challenger must beat. Everything else (energy, pets, battles) stays
 * on the phone. Areas nobody has taken yet keep their generated leader (phone/leaders.js), which the
 * server rebuilds from the area id to check a claim.
 *
 *   POST /api/hello   { name, pet }                       -> { id, token, name }      new player
 *   POST /api/me      { name?, pet?, since? }  (auth)     -> { id, name, pet, areas, lost, last }
 *   GET  /api/areas?ids=a,b,c                             -> { areas: { id: leader } }
 *   POST /api/claim   { area, code, since, at?, title? } (auth) -> { won, record, mine } or { error }
 *   POST /api/import  { areas: [...] }         (auth)     -> { kept: [ids] }   once, areas won offline
 *   GET  /api/top                                         -> { top: [{ name, pet, areas }] }
 *
 * Auth: "Authorization: Bearer <id>.<token>". The token is random; only its SHA-256 is stored.
 * Anti-cheat is light: the watch's QR check can be forged by anyone who reads the code, so the server
 * only makes cheating less convenient (one area per workout, recent workouts only, rate limits).
 */
import Leaders from '../phone/leaders.js';
import Sync from '../phone/sync.js';

const HOUR = 3600e3;
const CHALLENGE_MS = Leaders.CHALLENGE_HOURS * HOUR;
const LATE_SYNC_MS = 24 * HOUR;          // same as phone/game.js: a workout may sync up to a day late
const FUTURE_MS = 5 * 60e3;              // watch clocks drift a little
const AREA_ID = /^(L-?\d{1,6}_-?\d{1,6}|S_(?:[A-Z]{2,3}\d{1,3}[A-Z]?|[nwr]\d{1,12})|R_[A-Z]{2,3}_[CNESW]|C_[A-Z]{2})$/;
const REGION_ID = /^R_[A-Z]{2,3}_[CNESW]$/, COUNTRY_ID = /^C_[A-Z]{2}$/;
const PETS = ['mochi', 'kumo', 'kuma', 'kitsu', 'pistachio', 'luna', 'bao', 'kueh', 'yolk', 'taro', 'ebi', 'duri', 'kopi', 'yue'];
const MAX_IDS = 40, IMPORT_MAX = 30, TOP_N = 20;
const LIMITS = { hello: [5, HOUR], claim: [30, HOUR], read: [600, HOUR], write: [120, HOUR] };

// ---- helpers ------------------------------------------------------------------------------------
function json(data, status, cors) {
  return new Response(JSON.stringify(data), { status: status || 200, headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, cors) });
}
const fail = (reason, status, cors) => json({ error: reason }, status || 400, cors);

function corsFor(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  const ok = !origin || allowed.includes('*') || allowed.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  return ok && origin ? { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Max-Age': '86400' } : ok ? {} : null;
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function randomHex(bytes) { const a = new Uint8Array(bytes); crypto.getRandomValues(a); return [...a].map(b => b.toString(16).padStart(2, '0')).join(''); }
// Equal-time compare, so a token can't be guessed byte by byte from response times.
function same(a, b) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }

// Display names: plain text, 1-16 characters, nothing that could be read as HTML.
function cleanName(v) {
  const s = typeof v === 'string' ? v.normalize('NFC').replace(/[\u0000-\u001f\u007f<>&"'`\\]/g, '').replace(/\s+/g, ' ').trim() : '';
  return [...s].slice(0, 16).join('');
}
const cleanPet = v => PETS.includes(v) ? v : 'mochi';
const cleanTitle = v => typeof v === 'string' ? [...v.replace(/[\u0000-\u001f\u007f<>&"'`\\]/g, '').replace(/\s+/g, ' ').trim()].slice(0, 48).join('') : '';
function cleanEffort(arr) {
  if (!Array.isArray(arr)) return [];
  return arr.slice(0, 240).map(x => { x = Number(x); return isFinite(x) && x > 0 ? Math.min(5, Math.round(x * 100) / 100) : 0; });
}

async function limited(env, key, now) {
  const kind = key.split(':')[0], [max, span] = LIMITS[kind];
  const row = await env.DB.prepare('SELECT n, until FROM hits WHERE key = ?').bind(key).first();
  if (!row || row.until <= now) { await env.DB.prepare('INSERT OR REPLACE INTO hits (key, n, until) VALUES (?, 1, ?)').bind(key, now + span).run(); return false; }
  if (row.n >= max) return true;
  await env.DB.prepare('UPDATE hits SET n = n + 1 WHERE key = ?').bind(key).run();
  return false;
}

async function auth(request, env) {
  const m = /^Bearer ([a-f0-9]{16})\.([a-f0-9]{64})$/.exec(request.headers.get('Authorization') || '');
  if (!m) return null;
  const p = await env.DB.prepare('SELECT * FROM players WHERE id = ?').bind(m[1]).first();
  if (!p || !same(p.token, await sha256(m[2]))) return null;
  return p;
}

async function body(request) {
  const text = await request.text();
  if (text.length > 20000) return null;
  try { const v = JSON.parse(text || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch (e) { return null; }
}

function publicLeader(row) {
  return { player: row.player, name: row.name, pet: row.pet, score: row.score, effort: JSON.parse(row.effort), since: row.since };
}

// The record to beat in an area: the real leader's, or the generated leader's when nobody holds it.
async function currentOf(env, id, at) {
  const row = await env.DB.prepare('SELECT * FROM areas WHERE id = ?').bind(id).first();
  if (row) return { row, score: row.score, name: row.name };
  const L = Leaders.leaderById(id, at);
  return L ? { row: null, score: L.record.score, name: L.name, npc: L } : null;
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

// Where an area belongs (region, country), from the built-in data or the claimed position for OSM stations.
function placeOf(id, L) {
  if (REGION_ID.test(id)) return { region: id, country: L && L.country || null };
  if (COUNTRY_ID.test(id)) return { region: null, country: id };
  return { region: L && L.region || null, country: L && L.country || null };
}

// Write a take: the area row (only if the leader is still the one we checked), the take, the used workout.
async function take(env, p, id, cur, record, at, now, title, workoutId) {
  const L = cur.npc || Leaders.leaderById(id, at.pos);
  const place = placeOf(id, L);
  const effort = JSON.stringify(record.mins);
  const stmts = [];
  if (workoutId) stmts.push(env.DB.prepare('INSERT INTO used (workout, player, area, at) VALUES (?, ?, ?, ?)').bind(workoutId, p.id, id, now));
  if (cur.row) {
    stmts.push(env.DB.prepare('UPDATE areas SET player = ?, name = ?, pet = ?, effort = ?, score = ?, at = ?, since = ?, region = ?, country = ?, title = ? WHERE id = ? AND player = ? AND score = ?')
      .bind(p.id, p.name, p.pet, effort, record.score, at.time, now, place.region, place.country, title || cur.row.title, id, cur.row.player, cur.row.score));
  } else {
    stmts.push(env.DB.prepare('INSERT INTO areas (id, player, name, pet, effort, score, at, since, region, country, title) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING')
      .bind(id, p.id, p.name, p.pet, effort, record.score, at.time, now, place.region, place.country, title || null));
  }
  let res;
  try { res = await env.DB.batch(stmts); } catch (e) { return { error: /UNIQUE|constraint/i.test(String(e && e.message)) ? 'used' : 'busy' }; }
  const changed = res[res.length - 1].meta && res[res.length - 1].meta.changes;
  if (!changed) {
    if (workoutId) await env.DB.prepare('DELETE FROM used WHERE workout = ?').bind(workoutId).run();
    return { error: 'changed' }; // someone else took it a moment ago: the phone asks again
  }
  await env.DB.prepare('INSERT INTO takes (area, loser, winner, winner_name, score, at, title) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, cur.row ? cur.row.player : null, p.id, p.name, record.score, now, title || (cur.row && cur.row.title) || null).run();
  return { ok: true };
}

// ---- routes ----------------------------------------------------------------------------------------
async function hello(request, env, now, cors) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  if (await limited(env, 'hello:' + ip, now)) return fail('slow down', 429, cors);
  const b = await body(request);
  if (!b) return fail('bad body', 400, cors);
  const id = randomHex(8), token = randomHex(32);
  const name = cleanName(b.name) || 'Runner ' + (1000 + Math.floor(Math.random() * 9000));
  await env.DB.prepare('INSERT INTO players (id, token, name, pet, created, seen) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, await sha256(token), name, cleanPet(b.pet), now, now).run();
  return json({ id, token, name }, 200, cors);
}

async function me(request, env, now, p, cors) {
  const b = await body(request);
  if (!b) return fail('bad body', 400, cors);
  const name = b.name != null ? cleanName(b.name) : '';
  const pet = b.pet != null ? cleanPet(b.pet) : p.pet;
  const changes = (name && name !== p.name) || pet !== p.pet;
  if (changes) {
    if (await limited(env, 'write:' + p.id, now)) return fail('slow down', 429, cors);
    await env.DB.batch([
      env.DB.prepare('UPDATE players SET name = ?, pet = ?, seen = ? WHERE id = ?').bind(name || p.name, pet, now, p.id),
      env.DB.prepare('UPDATE areas SET name = ?, pet = ? WHERE player = ?').bind(name || p.name, pet, p.id)
    ]);
  } else await env.DB.prepare('UPDATE players SET seen = ? WHERE id = ?').bind(now, p.id).run();
  const since = Number.isSafeInteger(b.since) && b.since >= 0 ? b.since : 0;
  const areas = (await env.DB.prepare('SELECT id, score, effort, at, since, region, country, title FROM areas WHERE player = ? LIMIT 500').bind(p.id).all()).results
    .map(r => ({ id: r.id, score: r.score, effort: JSON.parse(r.effort), at: r.at, since: r.since, region: r.region, country: r.country, title: r.title }));
  const lost = (await env.DB.prepare('SELECT n, area, winner_name, score, at, title FROM takes WHERE loser = ? AND n > ? ORDER BY n DESC LIMIT 20').bind(p.id, since).all()).results
    .map(r => ({ n: r.n, area: r.area, by: r.winner_name, score: r.score, at: r.at, title: r.title }));
  const last = (await env.DB.prepare('SELECT MAX(n) AS n FROM takes WHERE loser = ?').bind(p.id).first()).n || 0;
  return json({ id: p.id, name: name || p.name, pet, imported: !!p.imported, areas, lost, last }, 200, cors);
}

async function areas(request, env, now, url, cors) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  if (await limited(env, 'read:' + ip, now)) return fail('slow down', 429, cors);
  const ids = [...new Set(String(url.searchParams.get('ids') || '').split(',').filter(id => AREA_ID.test(id)))].slice(0, MAX_IDS);
  const out = {};
  if (ids.length) {
    const rows = (await env.DB.prepare(`SELECT * FROM areas WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()).results;
    rows.forEach(r => { out[r.id] = publicLeader(r); });
  }
  return json({ areas: out }, 200, cors);
}

async function claim(request, env, now, p, cors) {
  if (await limited(env, 'claim:' + p.id, now)) return fail('slow down', 429, cors);
  const b = await body(request);
  if (!b || typeof b.area !== 'string' || !AREA_ID.test(b.area) || typeof b.code !== 'string' || b.code.length > 400) return fail('bad body', 400, cors);
  const dec = Sync.decode(b.code);
  if (!dec.ok) return fail('code', 400, cors);
  const w = dec.workout;
  if (w.demo) return fail('demo', 400, cors);
  const since = Number(b.since);
  // The challenge started at most a day and a few hours ago, and the workout began inside its window.
  if (!isFinite(since) || since > now + FUTURE_MS || now - since > CHALLENGE_MS + LATE_SYNC_MS) return fail('late', 400, cors);
  if (w.at < since - FUTURE_MS || w.at > since + CHALLENGE_MS || w.at > now + FUTURE_MS) return fail('window', 400, cors);
  if (await env.DB.prepare('SELECT 1 FROM used WHERE workout = ?').bind(w.id).first()) return fail('used', 409, cors);
  const pos = b.at && isFinite(b.at.lat) && isFinite(b.at.lng) && Math.abs(b.at.lat) <= 90 && Math.abs(b.at.lng) <= 180 ? { lat: +b.at.lat, lng: +b.at.lng } : null;
  const cur = await currentOf(env, b.area, pos);
  if (!cur) return fail('no leader', 404, cors);
  if (cur.row && cur.row.player === p.id) return fail('mine', 409, cors);
  if (!(await unlocked(env, p.id, b.area))) return fail('locked', 403, cors);
  const mine = Leaders.bestWindow(w.effortByMin);
  const record = cur.row ? { score: cur.row.score, name: cur.row.name, pet: cur.row.pet, effort: JSON.parse(cur.row.effort) }
    : { score: cur.score, name: cur.name, pet: cur.npc.pet, effort: Leaders.bestWindow(cur.npc.record.effortByMin).mins };
  if (!Leaders.beatsRecord(mine.score, cur.score)) return json({ won: false, record, mine: { score: mine.score } }, 200, cors);
  const r = await take(env, p, b.area, cur, mine, { time: w.at, pos }, now, cleanTitle(b.title), w.id);
  if (r.error) return fail(r.error, 409, cors);
  return json({ won: true, record, mine: { score: mine.score } }, 200, cors);
}

// Areas won on this phone before it went online: uploaded once. Each is kept only if nobody real holds
// it yet and its record beats the generated leader (the server can't see the original workout).
async function importAreas(request, env, now, p, cors) {
  if (p.imported) return json({ kept: [] }, 200, cors);
  const b = await body(request);
  if (!b || !Array.isArray(b.areas)) return fail('bad body', 400, cors);
  await env.DB.prepare('UPDATE players SET imported = 1 WHERE id = ?').bind(p.id).run();
  const kept = [];
  // Stations first, then regions, then countries, so the unlock counts see the areas below.
  const order = id => REGION_ID.test(id) ? 1 : COUNTRY_ID.test(id) ? 2 : 0;
  const list = b.areas.filter(a => a && typeof a.id === 'string' && AREA_ID.test(a.id)).slice(0, IMPORT_MAX).sort((x, y) => order(x.id) - order(y.id));
  for (const a of list) {
    const pos = a.at && isFinite(a.at.lat) && isFinite(a.at.lng) ? { lat: +a.at.lat, lng: +a.at.lng } : null;
    const cur = await currentOf(env, a.id, pos);
    if (!cur || cur.row || !(await unlocked(env, p.id, a.id))) continue;
    const mine = Leaders.bestWindow(cleanEffort(a.effort));
    const time = Number.isSafeInteger(a.time) && a.time <= now ? a.time : now;
    if (!Leaders.beatsRecord(mine.score, cur.score)) continue;
    const r = await take(env, p, a.id, cur, mine, { time, pos }, now, cleanTitle(a.title), null);
    if (r.ok) kept.push(a.id);
  }
  return json({ kept }, 200, cors);
}

async function top(request, env, now, cors) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  if (await limited(env, 'read:' + ip, now)) return fail('slow down', 429, cors);
  const rows = (await env.DB.prepare('SELECT player, MAX(name) AS name, MAX(pet) AS pet, COUNT(*) AS areas FROM areas GROUP BY player ORDER BY areas DESC, MIN(since) ASC LIMIT ?').bind(TOP_N).all()).results;
  return json({ top: rows.map(r => ({ player: r.player, name: r.name, pet: r.pet, areas: r.areas })) }, 200, cors);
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
    if (request.method === 'POST' && ['/api/me', '/api/claim', '/api/import'].includes(path)) {
      const p = await auth(request, env);
      if (!p) return fail('auth', 401, cors);
      if (path === '/api/me') return await me(request, env, now, p, cors);
      if (path === '/api/claim') return await claim(request, env, now, p, cors);
      return await importAreas(request, env, now, p, cors);
    }
    if (path === '' || path === '/api') return json({ ok: true, game: 'FitMon' }, 200, cors);
    return fail('not found', 404, cors);
  } catch (e) {
    return fail('server', 500, cors);
  }
}

export default { fetch: (request, env) => handle(request, env) };
