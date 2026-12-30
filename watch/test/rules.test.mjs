// Run from pulsepal/: node --test
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_HR, ZONES, MAX_TICK_MS, MAX_WORKOUTS, MAX_PENDING, zoneFor, readHr, whole, createSession, tickSession,
  energyOf, finishSession, normalizeState, addWorkout, elapsedSec, bonusReady
} from '../src/common/rules.js'

const hrIn = z => Math.ceil(ZONES[z].min * MAX_HR) + 1

test('readHr prefers named heart-rate fields and ignores unrelated numbers', () => {
  assert.equal(readHr(150), 150)
  assert.equal(readHr('88.4'), 88)
  assert.equal(readHr(300), 0)
  assert.equal(readHr({ heartRate: 158, value: 96 }), 158)
  assert.equal(readHr({ quality: 95 }), 0)
  assert.equal(readHr({ accuracy: 3, data: { bpm: 140 } }), 140)
  assert.equal(readHr({ hr: 0, value: 77 }), 77)
  assert.equal(readHr(null), 0)
  assert.equal(readHr({ sampleRate: 150 }), 0)
  assert.equal(readHr({ metadata: { value: 160 } }), 0)
  assert.equal(readHr({ data: { value: 160 } }), 160)
  // A list of readings: the newest usable one.
  assert.equal(readHr({ samples: [{ hr: 118 }, { hr: 120 }, { hr: 0 }] }), 120)
  assert.equal(readHr({ data: [{ quality: 95 }] }), 0)
})

test('energy per zone: 60 one-second ticks in zone 4 earn exactly 3', () => {
  const s = createSession(0)
  for (let t = 1; t <= 60; t++) tickSession(s, t * 1000, hrIn(4))
  assert.equal(whole(energyOf(s.zoneMs)), 3)
})

test('a late timer credits the real elapsed time, capped', () => {
  const s = createSession(0)
  tickSession(s, 4000, hrIn(2)) // one tick arriving 4 s late
  assert.equal(s.zoneMs[2], 4000)
  tickSession(s, 60000, hrIn(2)) // a huge gap is capped
  assert.equal(s.zoneMs[2], 4000 + MAX_TICK_MS)
})

test('no heart rate earns nothing but still moves the clock', () => {
  const s = createSession(0)
  tickSession(s, 1000, 0)
  tickSession(s, 2000, hrIn(3))
  assert.equal(s.zoneMs[3], 1000)
})

test('demo workouts saved by older versions add no energy', () => {
  const s = createSession(0)
  for (let t = 1; t <= 120; t++) tickSession(s, t * 1000, hrIn(3))
  const st = addWorkout({ unsynced: 0, workouts: [] }, { ...finishSession(s), demo: true })
  assert.equal(st.unsynced, 0)
  assert.equal(st.workouts.length, 1)
  assert.equal(st.workouts[0].demo, true)
})

test('fractions carry over: two half-energy workouts make one', () => {
  let st = normalizeState(null)
  for (let k = 0; k < 2; k++) {
    const s = createSession(0)
    for (let t = 1; t <= 60; t++) tickSession(s, t * 1000, hrIn(1))
    st = addWorkout(st, finishSession(s, 60000))
  }
  assert.equal(whole(st.unsynced), 1)
})

test('saved state survives bad shapes; workouts waiting for the phone are never dropped to make room', () => {
  assert.deepEqual(normalizeState({ workouts: 'x', unsynced: -1 }), { unsynced: 0, workouts: [], capsuleDay: '', age: 0 })
  let st = null
  for (let i = 0; i < MAX_WORKOUTS + 5; i++) st = addWorkout(st, { id: 'w' + i, energy: 1, demo: false })
  assert.equal(st.workouts.length, MAX_WORKOUTS + 5)
  assert.equal(st.unsynced, MAX_WORKOUTS + 5) // energy waiting always matches the workouts kept
  assert.equal(pendingWorkouts(st)[0].id, 'w0')
})

test('only past MAX_PENDING unsent workouts does the oldest waiting one go', () => {
  let st = null
  for (let i = 0; i < MAX_PENDING + 3; i++) st = addWorkout(st, { id: 'w' + i, energy: 1, demo: false })
  assert.equal(pendingWorkouts(st).length, MAX_PENDING)
  assert.equal(pendingWorkouts(st)[0].id, 'w3')
  assert.equal(st.unsynced, MAX_PENDING)
})

test('sent and demo workouts are trimmed to MAX_WORKOUTS', () => {
  let st = null
  for (let i = 0; i < MAX_WORKOUTS + 10; i++) st = addWorkout(st, { id: 'd' + i, energy: 1, demo: true })
  st = addWorkout(st, { id: 'real', energy: 2, demo: false })
  assert.equal(st.workouts.length, MAX_WORKOUTS + 1)
  assert.equal(st.unsynced, 2)
})

test('changing the watch clock mid-workout neither adds nor removes workout time', () => {
  const s = createSession(100000)
  for (let t = 1; t <= 30; t++) tickSession(s, 100000 + t * 1000, hrIn(3))
  tickSession(s, 5000, hrIn(3)) // clock set back 95 s
  for (let t = 1; t <= 30; t++) tickSession(s, 5000 + t * 1000, hrIn(3))
  assert.equal(elapsedSec(s), 60)
  assert.equal(s.zoneMs[3], 60000)
  assert.ok(s.effortByMin.every(x => x >= 0))
  const w = finishSession(s, 35000)
  assert.equal(w.sec, 60)
  assert.equal(w.energy, 2)
})

test("sent and demo workouts make room first; waiting ones all stay", () => {
  let st = null
  for (let i = 0; i < MAX_WORKOUTS; i++) st = addWorkout(st, { id: 'w' + i, energy: 1, demo: i % 2 === 1 })
  st = markSynced(st, 'w0')
  const waiting = pendingWorkouts(st).length
  for (let i = 0; i < 10; i++) st = addWorkout(st, { id: 'n' + i, energy: 2, demo: false })
  assert.equal(st.workouts.length, MAX_WORKOUTS + 10)
  assert.equal(pendingWorkouts(st).length, waiting + 10)
  assert.equal(st.unsynced, waiting + 20)
})

test('effort is kept minute by minute', () => {
  const s = createSession(0)
  for (let t = 1; t <= 120; t++) tickSession(s, t * 1000, t <= 60 ? hrIn(3) : hrIn(5))
  const w = finishSession(s, 120000)
  assert.deepEqual(w.effortByMin, [3, 5])
})

test('a tick that crosses a minute boundary is split between the minutes', () => {
  const s = createSession(0)
  for (let t = 1; t <= 59; t++) tickSession(s, t * 1000, hrIn(5))
  tickSession(s, 64000, hrIn(5)) // one 5 s tick from 0:59 to 1:04
  assert.deepEqual(s.effortByMin.map(x => Math.round(x * 1000) / 1000), [5, Math.round(5 * 4 / 60 * 1000) / 1000])
})

test('zones', () => {
  assert.equal(zoneFor(0), 0)
  assert.equal(zoneFor(hrIn(5)), 5)
})

// ---- QR sync to the phone ----
import { createRequire } from 'node:module'
import { encodeWorkout, encodeCode, pendingWorkouts, markSynced, bestWindow, SYNC_PREFIX, SYNC_URL } from '../src/common/rules.js'
const PhoneSync = createRequire(import.meta.url)('../../phone/sync.js')

function realWorkout(minutes, hr) {
  const s = createSession(1_700_000_000_000)
  let now = s.startedAt
  for (let i = 0; i < minutes * 60; i++) { now += 1000; tickSession(s, now, hr) }
  return finishSession(s, now)
}

test('a watch workout survives the QR code into the phone app', () => {
  const w = realWorkout(31, hrIn(3))
  const code = encodeCode(w)
  assert.ok(code.startsWith(SYNC_PREFIX + '.'))
  // The QR is a link to the phone app with the code after #w=, still small enough to scan easily.
  const link = encodeWorkout(w)
  assert.ok(link === (SYNC_URL ? SYNC_URL + '#w=' : '') + code && link.length < 130, link)
  assert.ok(code.length < 90, 'short enough for a small QR code: ' + code.length)
  const r = PhoneSync.decode(code)
  assert.equal(r.ok, true)
  assert.equal(r.workout.at, w.at)
  assert.equal(r.workout.hr, w.avgHr)
  assert.equal(r.workout.min, 31)
  assert.ok(Math.abs(r.workout.energy - w.energy) < 0.001)
  assert.equal(r.workout.demo, false)
  assert.deepEqual(r.workout.effortByMin, bestWindow(w.effortByMin).map(e => Math.round(e * 100) / 100))
  // the same workout always gives the same id, so scanning twice can't pay twice
  assert.equal(PhoneSync.decode(code).workout.id, r.workout.id)
})

test('a 4-hour workout still fits, and edited or damaged codes are refused', () => {
  // a long workout whose hardest part is at the end: the code stays short and keeps that part exactly
  const s = createSession(0)
  let now = 0
  for (let i = 0; i < 250 * 60; i++) { now += 1000; tickSession(s, now, i < 240 * 60 ? hrIn(2) : hrIn(5)) }
  const long = finishSession(s, now)
  const code = encodeCode(long)
  assert.ok(code.length < 90)
  const lr = PhoneSync.decode(code)
  assert.equal(lr.ok, true)
  assert.deepEqual(lr.workout.effortByMin, Array(10).fill(5))
  // effort 3.04 a minute survives (it beats a 30.2 record)
  const near = PhoneSync.decode(encodeWorkout({ id: 'n1', at: 1, sec: 600, avgHr: 150, energy: 20, effortByMin: Array(10).fill(3.04) }))
  assert.ok(Math.abs(near.workout.effortByMin.reduce((a, x) => a + x, 0) - 30.4) < 1e-9)
  const parts = encodeCode(realWorkout(20, hrIn(2))).split('.')
  const bump = parts.slice(); bump[5] = (parseInt(bump[5], 36) * 10).toString(36)
  assert.equal(PhoneSync.decode(bump.join('.')).reason, 'check')
  assert.equal(PhoneSync.decode(parts.slice(0, 8).join('.')).reason, 'format')
  assert.equal(PhoneSync.decode('PP2.x').reason, 'version')
  assert.equal(PhoneSync.decode('hello').reason, 'format')
  assert.equal(PhoneSync.decode('https://x.dev/#w=' + parts.join('.')).ok, true)
})

test('demo workouts travel as demo, and the watch tracks what was sent', () => {
  const d = realWorkout(5, hrIn(4)); d.demo = true
  assert.equal(PhoneSync.decode(encodeWorkout(d)).workout.demo, true)
  assert.equal(PhoneSync.decode(encodeWorkout(d)).workout.energy, 0)
  const a = realWorkout(10, hrIn(3)), b = realWorkout(12, hrIn(2))
  b.id += 'b'
  let st = addWorkout(addWorkout(addWorkout(null, a), b), d)
  assert.deepEqual(pendingWorkouts(st).map(w => w.id), [a.id, b.id])
  const before = st.unsynced
  st = markSynced(st, a.id)
  assert.ok(Math.abs(st.unsynced - (before - a.energy)) < 1e-6)
  st = markSynced(st, a.id) // twice changes nothing
  assert.ok(Math.abs(st.unsynced - (before - a.energy)) < 1e-6)
  assert.deepEqual(pendingWorkouts(st).map(w => w.id), [b.id])
  st = markSynced(st, b.id)
  assert.ok(st.unsynced >= 0 && st.unsynced < 1e-6)
})

test('a forward clock jump adds at most 10 minutes of workout time and one tick of credit', () => {
  const s = createSession(0)
  for (let t = 1; t <= 570; t++) tickSession(s, t * 1000, hrIn(3)) // 9:30
  tickSession(s, 570000 + 3600000, hrIn(3)) // watch time moved an hour ahead
  assert.equal(elapsedSec(s), 570 + 600)
  assert.equal(s.zoneMs[3], 570000 + MAX_TICK_MS)
})

test('a paused timer (screen off) keeps the workout time but earns only one tick', () => {
  const s = createSession(0)
  for (let t = 1; t <= 60; t++) tickSession(s, t * 1000, hrIn(3))
  tickSession(s, 60000 + 180000, hrIn(3)) // next tick 3 minutes late
  assert.equal(elapsedSec(s), 240)
  assert.equal(s.zoneMs[3], 60000 + MAX_TICK_MS)
  const effort = s.effortByMin.reduce((a, x) => a + x, 0)
  assert.ok(Math.abs(effort - 3 * (60000 + MAX_TICK_MS) / 60000) < 1e-9)
})

test('bonusReady matches the phone rule: 10+ min, effort 10+ in the best 10 min, not a demo', () => {
  assert.equal(bonusReady({ sec: 600, effortByMin: Array(10).fill(1) }), true)
  assert.equal(bonusReady({ sec: 599, effortByMin: Array(10).fill(3) }), false)
  assert.equal(bonusReady({ sec: 900, effortByMin: Array(10).fill(0.9) }), false)
  assert.equal(bonusReady({ sec: 900, effortByMin: Array(10).fill(3), demo: true }), false)
})

test('daily capsule: the first bonus workout of the day carries it, and the QR says so', async () => {
  const R = await import('../src/common/rules.js')
  const at = new Date(2026, 11, 12, 8).getTime()
  const w = (id, t, sec, e) => ({ id, at: t, sec, avgHr: 130, energy: 20, effortByMin: Array(Math.ceil(sec / 60)).fill(e), demo: false })
  let st = R.addWorkout({}, w('a1', at, 300, 3))           // too short: no capsule
  assert.equal(st.workouts[0].capsule, undefined)
  st = R.addWorkout(st, w('a2', at + 3600e3, 900, 2))      // first bonus workout today
  assert.equal(st.workouts[1].capsule, true); assert.equal(st.capsuleDay, R.localDay(at))
  st = R.addWorkout(st, w('a3', at + 7200e3, 900, 3))      // second one today: no capsule
  assert.equal(st.workouts[2].capsule, undefined)
  st = R.addWorkout(st, w('a4', at + 86400e3, 900, 3))     // tomorrow: a new capsule
  assert.equal(st.workouts[3].capsule, true)
  assert.equal(R.encodeCode(st.workouts[1]).split('.')[6], String(R.CAPSULE_POOL + 1))
  assert.equal(R.encodeCode(st.workouts[2]).split('.')[6], '0')
  const demo = R.addWorkout({}, Object.assign(w('d1', at, 900, 3), { demo: true }))
  assert.equal(demo.workouts[0].capsule, undefined)
  // Same pet every time, odds close to the phone's summon odds.
  assert.deepEqual(R.capsulePet('abc'), R.capsulePet('abc'))
  const n = { 1: 0, 2: 0, 3: 0 }
  for (let i = 0; i < 20000; i++) n[R.capsulePet('id' + i).rarity]++
  assert.ok(Math.abs(n[3] / 20000 - 0.05) < 0.01 && Math.abs(n[2] / 20000 - 0.25) < 0.02)
})

// ---- age, running workouts, workouts too small to keep ----
test('heart-rate zones follow your age', async () => {
  const R = await import('../src/common/rules.js')
  assert.equal(R.maxHrFor(22), 198)
  assert.equal(R.maxHrFor(60), 160)
  assert.equal(R.zoneFor(130, R.maxHrFor(22)), 2) // 66% at 22
  assert.equal(R.zoneFor(130, R.maxHrFor(60)), 4) // 81% at 60
  const s = R.createSession(0, R.maxHrFor(60))
  for (let t = 1; t <= 60; t++) R.tickSession(s, t * 1000, 130)
  assert.equal(R.finishSession(s).energy, 3)
})

test('the saved age survives, and nonsense counts as not set', async () => {
  const R = await import('../src/common/rules.js')
  assert.equal(R.normalizeState({ age: 41 }).age, 41)
  for (const bad of [undefined, null, 'x', 3, 200, NaN, 30.5]) assert.equal(R.normalizeState({ age: bad }).age, 0, String(bad))
  assert.equal(R.addWorkout({ age: 41 }, { id: 'a', energy: 1 }).age, 41)
  assert.equal(R.markSynced({ age: 41 }, 'a').age, 41)
  assert.equal(R.maxHrFor(0), R.maxHrFor(R.START_AGE)) // not set: the age page's starting value
})

test('a workout has one id from start to finish', async () => {
  const R = await import('../src/common/rules.js')
  const s = R.createSession(1_700_000_000_000)
  assert.ok(s.id)
  assert.equal(R.finishSession(s).id, s.id)
  assert.equal(R.finishSession(s).id, s.id)
  assert.notEqual(R.createSession(1_700_000_000_000).id, s.id)
})

test('a stored running workout comes back whole, and broken ones are ignored', async () => {
  const R = await import('../src/common/rules.js')
  const s = R.createSession(1000, 180)
  for (let t = 1; t <= 90; t++) R.tickSession(s, 1000 + t * 1000, 150)
  const back = R.reviveSession(JSON.parse(JSON.stringify(s)))
  assert.deepEqual(back, s)
  for (const bad of [null, 5, 'x', [], {}, { id: 'a' }, { ...s, zoneMs: 3 }, { ...s, elapsedMs: 'x' }, { ...s, id: '' }]) assert.equal(R.reviveSession(bad), null)
})

test('a left workout can be continued for 10 minutes', async () => {
  const R = await import('../src/common/rules.js')
  const s = R.createSession(0)
  R.tickSession(s, 1000, 150)
  assert.equal(R.canResume(s, 1000 + 5 * 60000), true)
  assert.equal(R.canResume(s, 1000 + 10 * 60000), true)
  assert.equal(R.canResume(s, 1000 + 10 * 60000 + 1), false)
})

test('only workouts of a minute or more with a heart rate are worth keeping', async () => {
  const R = await import('../src/common/rules.js')
  assert.equal(R.whyNotKept({ sec: 59, avgHr: 140 }), 'short')
  assert.equal(R.whyNotKept({ sec: 60, avgHr: 140 }), '')
  assert.equal(R.whyNotKept({ sec: 900, avgHr: 0 }), 'nohr')
})

test('the pet never animates faster than 10 frames a second (battery)', () => {
  assert.ok(ZONES.every(z => z.fps <= 10), ZONES.map(z => z.fps).join())
  const run = ZONES.filter(z => z.anim === 'run').map(z => z.fps)
  assert.ok(run.every((f, i) => !i || f > run[i - 1]), 'still faster the harder you work')
})

test('layout size follows the real screen: round and square watches, the wide band, the narrow bands', async () => {
  const R = await import('../src/common/rules.js')
  assert.equal(R.sizeClass({ screenWidth: 466, screenHeight: 466 }), '')
  assert.equal(R.sizeClass({ screenWidth: 432, screenHeight: 514 }), '')
  assert.equal(R.sizeClass({ screenWidth: 336, screenHeight: 480 }), 'm-')
  assert.equal(R.sizeClass({ screenWidth: 192, screenHeight: 490 }), 't-')
  assert.equal(R.sizeClass({ screenWidth: 212, screenHeight: 520 }), 't-')
  assert.equal(R.sizeClass(null), '')
})

test('empty workouts saved by older versions (no heart rate, no energy) do not wait for the phone', () => {
  const empty = { id: 'e1', at: 1, sec: 12, avgHr: 0, energy: 0, effortByMin: [] }
  const rest = { id: 'r1', at: 2, sec: 900, avgHr: 80, energy: 0, effortByMin: [] } // calm but real: still sent
  assert.deepEqual(pendingWorkouts({ workouts: [empty, rest] }).map(w => w.id), ['r1'])
})
