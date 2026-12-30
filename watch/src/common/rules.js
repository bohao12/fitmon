// Pure game rules for the watch: heart-rate zones, energy, saved-state shape.
// The watch is the pet's companion screen and workout recorder; all battles happen on the phone.
// No system imports here, so Node can test it (node --test from pulsepal/).

// Your age sets the heart-rate zones: max heart rate = 220 - age. The watch asks for it before the first
// workout and it never leaves the watch.
export const START_AGE = 25 // where the age page starts
export const MIN_AGE = 10
export const MAX_AGE = 90
function validAge(age) { return Number.isInteger(age) && age >= MIN_AGE && age <= MAX_AGE ? age : 0 }
export function maxHrFor(age) { return 220 - (validAge(age) || START_AGE) }
export const MAX_HR = maxHrFor(0) // while the age isn't set

// Zones by % of max heart rate. energyPerMin is what one minute in that zone earns.
// fps: how fast the pet's animation plays (10 at most, the screen stays on all workout); anim: which frames.
export const ZONES = [
  { min: 0, name: 'Resting', color: '#9a7f88', energyPerMin: 0, anim: 'idle', fps: 6 },
  { min: 0.5, name: 'Warm-up', color: '#7cc4ff', energyPerMin: 0.5, anim: 'run', fps: 5 },
  { min: 0.6, name: 'Zone 2', color: '#1fae98', energyPerMin: 1, anim: 'run', fps: 6 },
  { min: 0.7, name: 'Zone 3', color: '#e6a100', energyPerMin: 2, anim: 'run', fps: 7 },
  { min: 0.8, name: 'Zone 4', color: '#ff9f43', energyPerMin: 3, anim: 'run', fps: 8 },
  { min: 0.9, name: 'Zone 5', color: '#ff5c7a', energyPerMin: 3, anim: 'run', fps: 10 }
]

export const FRAME_COUNT = { idle: 16, run: 8, cheer: 12 } // keep in step with art/pet.js

// Effort points per minute in each zone. A workout keeps its effort minute by minute, so the phone can
// compare your best 10 minutes with an area leader's record. Keep in step with phone/leaders.js.
export const EFFORT_PER_MIN = [0, 1, 2, 3, 4, 5]

export const HR_FRESH_MS = 10000 // a reading older than this no longer counts
export const MAX_TICK_MS = 5000 // a late timer can credit at most this much heart-rate time at once
// The workout clock moves at most this much per tick. A paused timer (screen off) still counts its time,
// up to 10 minutes; a bigger jump is taken as the watch time being changed. Heart-rate credit stays at
// MAX_TICK_MS, so a gap with no fresh readings never earns energy or effort.
export const MAX_GAP_MS = 10 * 60000
export const MAX_SESSION_SEC = 12 * 3600 // a workout left running this long finishes by itself (the phone takes up to 24 h)
export const MAX_WORKOUTS = 50 // sent and demo workouts kept for the record
export const MAX_PENDING = 100 // workouts still waiting for the phone are kept up to this many

export function zoneFor(hr, maxHr) {
  if (!hr) return 0
  const pct = hr / (maxHr || MAX_HR)
  let z = 0
  for (let i = 0; i < ZONES.length; i++) if (pct >= ZONES[i].min) z = i
  return z
}

// The health service's data shape isn't documented. Prefer named heart-rate fields; only fall back to
// other keys whose name looks like heart rate, so fields like 'quality' or 'accuracy' are never read as BPM.
const HR_KEYS = ['heartRate', 'heart_rate', 'hr', 'bpm', 'value']
const HR_NAME = /heart|^hr$|bpm|pulse/i
const HR_HOLDER = /heart|^hr$|bpm|pulse|^data$|^samples?$|^result$|^value$/i // nested objects worth looking inside

export function readHr(data) {
  if (typeof data === 'number') return data >= 30 && data <= 230 ? Math.round(data) : 0
  if (typeof data === 'string') return readHr(parseFloat(data))
  if (Array.isArray(data)) { // a list of readings: the newest usable one
    for (let i = data.length - 1; i >= 0; i--) { const v = readHr(data[i]); if (v) return v }
    return 0
  }
  if (data && typeof data === 'object') {
    for (let i = 0; i < HR_KEYS.length; i++) {
      if (data[HR_KEYS[i]] === undefined) continue
      const v = readHr(data[HR_KEYS[i]])
      if (v) return v
    }
    const keys = Object.keys(data)
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i]
      const v = data[k]
      if (v && typeof v === 'object') { if (HR_HOLDER.test(k)) { const inner = readHr(v); if (inner) return inner } }
      else if (HR_NAME.test(k)) { const n = readHr(v); if (n) return n }
    }
  }
  return 0
}

export function clock(sec) {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s
}

// Floor for display without losing 2.9999999 to 2.
export function whole(x) { return Math.floor(x + 1e-6) }

// ---- a workout session ---------------------------------------------------------------------
// The workout clock (elapsedMs) only moves forward by the time between ticks, so changing the watch's
// time during a workout can't add or remove workout time. startedAt is only the label for when it began.
export function createSession(now, maxHr) {
  return {
    id: now.toString(36) + Math.floor(Math.random() * 1e6).toString(36), // one id from start to finish, so no save can count it twice
    maxHr: maxHr || MAX_HR,
    startedAt: now,
    lastTick: now,
    elapsedMs: 0,
    zoneMs: ZONES.map(() => 0),
    effortByMin: [], // effort points earned in each minute of the workout
    hrSum: 0,
    hrCount: 0,
    peakZone: 0
  }
}

// ---- a workout left running ------------------------------------------------------------------
// The system closes the app when it leaves the screen (the crown, a call), so the running workout is
// written to storage as it goes. Back within RESUME_MS you can go on with it; later it's finished as it was.
export const KEEP_EVERY_MS = 30000
export const RESUME_MS = 10 * 60000
export function reviveSession(raw) {
  const num = n => typeof n === 'number' && isFinite(n)
  const ok = raw && typeof raw === 'object' && typeof raw.id === 'string' && raw.id && Array.isArray(raw.zoneMs) && Array.isArray(raw.effortByMin) &&
    [raw.maxHr, raw.startedAt, raw.lastTick, raw.elapsedMs, raw.hrSum, raw.hrCount, raw.peakZone].concat(raw.zoneMs, raw.effortByMin).every(num)
  return ok ? raw : null
}
export function canResume(s, now) { return Math.abs(now - s.lastTick) <= RESUME_MS }

// Advance the session to `now` with the current heart rate (0 = no fresh reading). Returns the zone.
export function tickSession(s, now, hr) {
  const raw = now - s.lastTick
  s.lastTick = now
  const step = raw > 0 ? Math.min(MAX_GAP_MS, raw) : 0 // clock moved back: no time passes
  const end = (s.elapsedMs || 0) + step
  s.elapsedMs = end
  const dt = Math.min(MAX_TICK_MS, step)
  if (!hr) return 0
  const z = zoneFor(hr, s.maxHr)
  s.zoneMs[z] += dt
  // Credit the interval (end - dt, end] of the workout clock to the minutes it actually covers.
  let t = end - dt
  while (t < end) {
    const minute = Math.max(0, Math.floor(t / 60000))
    const upto = Math.min(end, (minute + 1) * 60000)
    while (s.effortByMin.length <= minute) s.effortByMin.push(0)
    s.effortByMin[minute] += EFFORT_PER_MIN[z] * (upto - Math.max(t, 0)) / 60000
    t = upto
  }
  s.hrSum += hr
  s.hrCount++
  if (z > s.peakZone) s.peakZone = z
  return z
}

export function energyOf(zoneMs) {
  let e = 0
  for (let z = 0; z < ZONES.length; z++) e += (zoneMs[z] || 0) / 60000 * ZONES[z].energyPerMin
  return e
}

// Workout time so far. `now` is accepted for older callers but the workout clock is what counts.
export function elapsedSec(s) { return Math.floor((s.elapsedMs || 0) / 1000) }

export function finishSession(s) {
  return {
    id: s.id,
    at: s.startedAt,
    sec: elapsedSec(s),
    avgHr: s.hrCount ? Math.round(s.hrSum / s.hrCount) : 0,
    energy: Math.round(energyOf(s.zoneMs) * 1000) / 1000,
    zoneSec: s.zoneMs.map(ms => Math.round(ms / 1000)),
    effortByMin: s.effortByMin.map(e => Math.round(e * 100) / 100),
    peakZone: s.peakZone
  }
}

// Why a finished workout isn't kept ('' = it is): under a minute, or no heart rate, so there's no energy in it.
export const MIN_WORKOUT_SEC = 60
export function whyNotKept(w) { return w.sec < MIN_WORKOUT_SEC ? 'short' : !w.avgHr ? 'nohr' : '' }

// ---- saved state ----------------------------------------------------------------------------
export function normalizeState(raw) {
  const st = raw && typeof raw === 'object' ? raw : {}
  return {
    unsynced: typeof st.unsynced === 'number' && st.unsynced >= 0 ? st.unsynced : 0,
    workouts: Array.isArray(st.workouts) ? st.workouts.filter(w => w && typeof w === 'object') : [],
    capsuleDay: typeof st.capsuleDay === 'string' ? st.capsuleDay : '',
    age: validAge(st.age) // 0 = not asked yet
  }
}

// ---- daily capsule ------------------------------------------------------------------------------
// The first workout each day that counts for bonuses earns a capsule. The pet inside comes from the
// workout's id, so the watch can show it and the phone (phone/gacha.js capsulePet, same rule and same
// odds as a normal summon) adds exactly the same pet when it scans the workout. Capsules don't count
// for the phone's pity. Keep CAPSULE_PETS and capsulePet in step with phone/gacha.js.
export const CAPSULE_PETS = [['mochi', 1], ['kumo', 1], ['kuma', 1], ['kitsu', 2], ['pistachio', 2], ['luna', 3],
  ['bao', 1], ['kueh', 1], ['yolk', 2], ['taro', 2], ['ebi', 2], ['duri', 2], ['kopi', 2], ['yue', 3]]
// Which pet list the capsule was drawn from. The QR says it (kind = CAPSULE_POOL + 1), so a phone
// always adds the pet this watch showed, even after more pets are added. Pool 1 is this 14-pet list
// (watch 0.1.7 onwards). When CAPSULE_PETS changes, raise this and add the new list to phone/gacha.js
// CAPSULE_POOLS; never change an old pool.
export const CAPSULE_POOL = 1
export function capsulePet(id) {
  let h = 0x811c9dc5
  const s = 'capsule:' + String(id || '')
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  const next = () => { // mulberry32
    h = (h + 0x6d2b79f5) | 0
    let t = Math.imul(h ^ (h >>> 15), h | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const r = next()
  const rarity = r < 0.05 ? 3 : r < 0.30 ? 2 : 1
  const pool = CAPSULE_PETS.filter(p => p[1] === rarity)
  const pet = pool[Math.min(pool.length - 1, Math.floor(next() * pool.length))]
  return { id: pet[0], rarity }
}
// The watch's local day of a time, e.g. '2026-12-12'.
export function localDay(at) { const d = new Date(at); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate() }

// Demo workouts (watch versions before 1.0 had a fake heart rate) are kept for the record but never add energy.
// Workouts still waiting for the phone are never dropped to make room (up to MAX_PENDING of them);
// sent and demo workouts are trimmed, oldest first, so at most MAX_WORKOUTS of them stay.
export function addWorkout(raw, w) {
  const st = normalizeState(raw)
  // Today's first bonus workout carries the daily capsule (decided once: a retried save keeps it).
  if (!w.demo && !w.capsule && bonusReady(w) && st.capsuleDay !== localDay(w.at)) w.capsule = true
  if (w.capsule) st.capsuleDay = localDay(w.at)
  st.workouts.push(w)
  const pending = st.workouts.filter(isPending).length
  let done = st.workouts.length - pending
  for (let i = 0; i < st.workouts.length && done > MAX_WORKOUTS;) {
    if (!isPending(st.workouts[i])) { st.workouts.splice(i, 1); done-- } else i++
  }
  // Only if a hundred workouts were never sent does the oldest waiting one go.
  let extra = pending - MAX_PENDING
  for (let i = 0; i < st.workouts.length && extra > 0;) {
    if (isPending(st.workouts[i])) { st.workouts.splice(i, 1); extra-- } else i++
  }
  st.unsynced = waitingEnergy(st.workouts)
  return st
}

// How many more workouts fit before the oldest waiting one would be dropped.
export function pendingRoom(raw) { return Math.max(0, MAX_PENDING - pendingWorkouts(raw).length) }

// ---- sending workouts to the phone by QR code -------------------------------------------------
// The watch can't reach the phone directly yet, so a finished workout is shown as a QR code and the
// phone app scans it. Format (keep in step with phone/sync.js):
//   PP1.<id>.<start ms b36>.<seconds b36>.<avg hr b36>.<energy x1000 b36>.<kind 0-9>.<best>.<check>
// kind: 0 a workout, 1 a demo (no energy; only from watch versions before 1.0), 2 or more a workout that opened the daily capsule, drawn
// from capsule pool (kind - 1): kind 2 = pool 1, the 14 pets.
// best: the best 10 minutes of effort (all a leader challenge uses), 2 characters a minute,
// effort x100 (0..500) written as two B64 digits. Short and exact however long the workout was.
// check: catches misreads and casual edits only; anyone can read this code. Real anti-cheat needs a server.
export const SYNC_PREFIX = 'PP1'
// Optional: the phone app's https address (e.g. 'https://example.pages.dev/'). When set, the code is a
// link, so the phone's normal camera or WeChat scanner opens the app and adds the workout.
export const SYNC_URL = 'https://bohao12.github.io/fitmon/'
export const WINDOW_MIN = 10 // same as phone/leaders.js
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

export function checkOf(body) {
  let h = 0x811c9dc5
  const s = 'pulsepal|' + body
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = (h + (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) >>> 0 // h * FNV prime, mod 2^32
  }
  return h.toString(36)
}

function b36(n) { return Math.max(0, Math.round(Number(n) || 0)).toString(36) }

// The best WINDOW_MIN minutes in a row (the whole workout if it's shorter). Same rule as phone/leaders.js.
export function bestWindow(effortByMin) {
  const m = (Array.isArray(effortByMin) ? effortByMin : []).map(x => { x = Number(x); return isFinite(x) && x > 0 ? Math.min(5, x) : 0 })
  if (m.length <= WINDOW_MIN) return m
  let best = -1, start = 0, sum = 0
  for (let i = 0; i < m.length; i++) {
    sum += m[i]
    if (i >= WINDOW_MIN) sum -= m[i - WINDOW_MIN]
    if (i >= WINDOW_MIN - 1 && sum > best + 1e-9) { best = sum; start = i - WINDOW_MIN + 1 }
  }
  return m.slice(start, start + WINDOW_MIN)
}

// The QR text: a link to the phone app carrying the code (so any camera opens it), or the bare code.
export function encodeWorkout(w) {
  const code = encodeCode(w)
  return SYNC_URL ? SYNC_URL + '#w=' + code : code
}
export function encodeCode(w) {
  const best = bestWindow(w.effortByMin).map(e => {
    const v = Math.max(0, Math.min(500, Math.round(e * 100)))
    return B64[v >> 6] + B64[v & 63]
  }).join('')
  const id = String(w.id || '').replace(/[^0-9a-z]/gi, '').slice(0, 24)
  const body = [SYNC_PREFIX, id, b36(w.at), b36(w.sec), b36(w.avgHr), b36((w.energy || 0) * 1000), w.demo ? 1 : w.capsule ? CAPSULE_POOL + 1 : 0, best].join('.')
  return body + '.' + checkOf(body)
}

// Real (not a demo), not sent yet, and not empty: versions before 1.0 also kept workouts without any heart rate.
function isPending(w) { return !w.synced && !w.demo && !!w.id && (w.avgHr !== 0 || w.energy > 0) }

// Workouts still waiting for the phone: saved, real (not demo) and not marked sent. Oldest first.
export function pendingWorkouts(raw) {
  return normalizeState(raw).workouts.filter(isPending)
}

// Energy waiting on the watch = the energy of the workouts still waiting, so the two can't drift apart.
function waitingEnergy(workouts) {
  let e = 0
  workouts.forEach(w => { if (isPending(w)) e += Number(w.energy) || 0 })
  return Math.round(e * 1000) / 1000
}

// The player tapped "Scanned" after the phone read it.
export function markSynced(raw, id) {
  const st = normalizeState(raw)
  const w = st.workouts.filter(x => x.id === id)[0]
  if (w) w.synced = true
  st.unsynced = waitingEnergy(st.workouts)
  return st
}

// Does this workout count for the phone's bonuses (first-workout summon, daily bonus, weekly goal)?
// Same rule as phone/game.js: not a demo, 10+ minutes, and at least 10 effort in the best 10 minutes.
export const BONUS_SEC = 600
export const BONUS_EFFORT = 10
export function bonusReady(w) {
  if (!w || w.demo || !(w.sec >= BONUS_SEC)) return false
  const best = bestWindow(w.effortByMin).reduce((a, x) => a + Math.round(x * 100), 0) / 100
  return best >= BONUS_EFFORT
}

// ---- layout ------------------------------------------------------------------------------------
// The pages are drawn for a 480 px wide screen and shrink with the real width. On a 192-212 px band that
// leaves text at 40% size, so narrow screens use bigger sizes and stack their rows (classes in pet.css).
export function sizeClass(info) {
  const w = Number(info && info.screenWidth), h = Number(info && info.screenHeight)
  if (!(w > 0) || !(h > w)) return ''
  return w < 300 ? 't-' : w < 380 ? 'm-' : ''
}
