// Watch storage: the saved workouts, the workout being recorded and the energy waiting for the phone.
// Rules live in rules.js.
import storage from '@system.storage'
import {
  normalizeState, addWorkout, markSynced, pendingWorkouts, reviveSession, canResume, finishSession, whyNotKept, bonusReady, whole, clock
} from './rules.js'

export * from './rules.js'

const LIVE = 'live' // the workout being recorded, written as it goes so closing the app can't lose it

// Resolves { ok, value, damaged }. ok is false only when storage itself failed (not for an empty key).
// damaged holds stored text that isn't valid JSON, so it can be kept aside instead of lost.
function getJson(key) {
  return new Promise(resolve => {
    try {
      storage.get({
        key,
        success: v => {
          if (!v) { resolve({ ok: true, value: null }); return }
          try { resolve({ ok: true, value: JSON.parse(v) }) } catch (e) { resolve({ ok: true, value: null, damaged: String(v) }) }
        },
        fail: () => resolve({ ok: false, value: null })
      })
    } catch (e) { resolve({ ok: false, value: null }) }
  })
}

function setText(key, value) {
  return new Promise(resolve => {
    try {
      storage.set({ key, value, success: () => resolve(true), fail: () => resolve(false) })
    } catch (e) { resolve(false) }
  })
}
function setJson(key, value) { return setText(key, JSON.stringify(value)) }

function removeKey(key) {
  return new Promise(resolve => {
    try {
      storage.delete({ key, success: () => resolve(true), fail: () => resolve(false) })
    } catch (e) { resolve(false) }
  })
}

// Saves run one after another, so two quick saves can't read the same old state and drop a workout.
// Each page is bundled with its own copy of this file, so the queue lives on the shared global
// object when there is one; reads wait for it too.
const ROOT = typeof globalThis !== 'undefined' ? globalThis : (typeof global !== 'undefined' ? global : {})
function queued(fn) {
  const job = (ROOT.__pulseQueue || Promise.resolve()).then(fn)
  ROOT.__pulseQueue = job.catch(() => {})
  return job
}

export function loadState() { return readState().then(r => r.state) }
// The same, and whether it could be read at all: { ok, state }.
export function readState() {
  return queued(() => getJson('state')).then(r => ({ ok: r.ok, state: normalizeState(r.value) }))
}

// Write these workouts, and any earlier ones that couldn't be saved (oldest first), into the saved state.
// Runs inside a queued step. Resolves { ok, state }.
function store(list) {
  return getJson('state').then(r => {
    const old = normalizeState(r.value)
    // Couldn't read: don't write over the saved progress with a near-empty state.
    if (!r.ok) return { ok: false, state: old }
    const known = {}
    old.workouts.concat(list).forEach(x => { known[x.id] = true })
    const saved = x => old.workouts.some(o => o.id === x.id)
    const batch = memList().filter(x => !known[x.id]).concat(list.filter(x => !saved(x)))
    const next = batch.reduce((st, x) => addWorkout(st, x), old)
    // Damaged text is copied to 'state_damaged' before a fresh state replaces it.
    // If that copy can't be written, the damaged text stays where it is and nothing is overwritten.
    const backup = r.damaged ? setJson('state_damaged', r.damaged) : Promise.resolve(true)
    return backup.then(saved => saved ? setJson('state', next) : false)
      .then(ok => {
        if (!ok) return { ok, state: old }
        ROOT.__pulseUnsaved = []
        return dropLive(next.workouts).then(() => ({ ok, state: next }))
      })
  })
}

// Resolves { ok, state }. On a failed write, state is what's actually still stored.
export function saveWorkout(w) {
  const job = queued(() => store([w]).then(res => { if (!res.ok) remember(w); return res }))
  return job.catch(() => { remember(w); return loadState().then(state => ({ ok: false, state })) })
}

// Finished workouts that couldn't be saved are kept in memory (shared by every page): Summary can try
// again, the sync page still shows them as QR codes, and Home, the next workout and every other save try too.
// If the app closes before any save works, the copy under LIVE is saved at the next launch, so nothing else
// may take LIVE's place until then (holdsUnsaved).
function memList() { if (!Array.isArray(ROOT.__pulseUnsaved)) ROOT.__pulseUnsaved = []; return ROOT.__pulseUnsaved }
function remember(w) { if (w && !memList().some(x => x.id === w.id)) memList().push(w) }
export function unsavedWorkouts() { return memList().slice() }
// Inside a queued step: resolves false once every workout is safely in the saved state.
function stillUnsaved() { return memList().length ? store([]).then(res => !res.ok) : Promise.resolve(false) }
// The capsule page opened this workout's capsule: Summary stops offering it.
export function openedCapsule(id) { if (id) ROOT.__pulseCapsule = id; return ROOT.__pulseCapsule || '' }
// Is LIVE the only stored copy of a finished workout? (Couldn't look: say yes.)
function holdsUnsaved() { return getJson(LIVE).then(r => !r.ok || (!!r.value && memList().some(x => x.id === r.value.id))) }

// Waiting for the phone: saved ones (oldest first), then ones only in memory.
export function waitingList(state) {
  const list = pendingWorkouts(state)
  const ids = {}
  state.workouts.forEach(x => { ids[x.id] = true })
  return list.concat(memList().filter(x => !ids[x.id] && !x.demo))
}

// The phone scanned this workout: stop offering it and lower the energy waiting. Resolves { ok, state }.
// A workout only in memory is let go, but only once its copy under LIVE is gone: otherwise it would come back
// at the next launch as a workout the phone already has.
export function saveSynced(id) {
  if (memList().some(x => x.id === id)) {
    return queued(() => dropLive([{ id }]).then(ok => {
      if (ok) ROOT.__pulseUnsaved = memList().filter(x => x.id !== id)
      return ok
    })).then(ok => loadState().then(state => ({ ok, state })))
  }
  return change(old => markSynced(old, id))
}

// Your age, from the age page. Resolves { ok, state }.
export function saveAge(age) { return change(old => normalizeState(Object.assign({}, old, { age }))) }

// Change the saved state in one queued step. Damaged text is left for saveWorkout to put aside.
function change(fn) {
  const job = queued(() => getJson('state').then(r => {
    const old = normalizeState(r.value)
    if (!r.ok || r.damaged) return { ok: false, state: old }
    const next = fn(normalizeState(r.value))
    return setJson('state', next).then(ok => ({ ok, state: ok ? next : old }))
  }))
  return job.catch(() => loadState().then(state => ({ ok: false, state })))
}

// ---- the workout being recorded ----------------------------------------------------------------
// Resolves true once it's written.
export function saveLive(s) {
  const now = JSON.stringify(s)
  return queued(() => stillUnsaved().then(left => left ? holdsUnsaved() : false).then(held => held ? false : makeRoom(s.id))
    .then(free => free ? setText(LIVE, now) : false).then(ok => { if (ok) liveId = s.id; return ok }))
}
// LIVE may still hold another workout, left running, that Home couldn't read. It is finished and saved before this
// one takes its place; while that isn't possible nothing is written over it. Resolves true when the place is free.
let liveId = '' // the workout this page already wrote there
function makeRoom(id) {
  if (liveId === id) return Promise.resolve(true)
  return getJson(LIVE).then(r => {
    if (!r.ok) return false
    const other = reviveSession(r.value)
    if (!other || other.id === id) return true
    const w = finishSession(other)
    return whyNotKept(w) ? true : store([w]).then(res => res.ok)
  })
}
// Forget the running copy once its workout is in this list (inside a queued step). Never any other workout: LIVE may
// hold one that was left and that the watch couldn't read or save so far.
function dropLive(done) {
  return getJson(LIVE).then(r => !r.ok ? false : r.value && done.some(w => w.id === r.value.id) ? removeKey(LIVE) : true)
}

// Finish a workout: save it if it's worth keeping, then forget the running copy. Resolves the parameters
// of the Summary page. If the save fails, the running copy stays, so the next launch can still save it.
export function endWorkout(s) {
  const w = finishSession(s)
  const why = whyNotKept(w)
  return (why ? queued(() => dropLive([w])).then(() => null) : saveWorkout(w)).then(res => ({
    why,
    id: why ? '' : w.id,
    saved: res && !res.ok ? 0 : 1,
    time: clock(w.sec),
    avgHr: w.avgHr,
    energy: whole(w.energy),
    unsynced: res ? whole(res.state.unsynced) : 0,
    bonus: bonusReady(w) ? 1 : 0,
    capsule: w.capsule ? 1 : 0 // set by addWorkout during the save (also when the save failed)
  }))
}

// A workout left running (the crown, a call, an empty battery): resolves { ok, left }, left being the workout if
// you can go on with it. One left too long ago is finished and saved here instead. ok is false when the watch
// couldn't look, so nobody takes that for "there is none".
export function takeLeft(now) {
  const none = { ok: true, left: null }
  return queued(stillUnsaved).then(() => queued(() => getJson(LIVE))).then(r => {
    if (!r.ok) return { ok: false, left: null }
    const s = reviveSession(r.value)
    if (!s || memList().some(w => w.id === s.id)) return none // finished already, only the save is still open
    return queued(() => getJson('state')).then(st => {
      if (!st.ok) return { ok: false, left: null } // it may be finished and saved already
      if (normalizeState(st.value).workouts.some(w => w.id === s.id)) return queued(() => dropLive([s])).then(() => none)
      return canResume(s, now) ? { ok: true, left: s } : endWorkout(s).then(() => none)
    })
  })
}
