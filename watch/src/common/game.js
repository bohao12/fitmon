// Watch storage: the saved workouts and the energy waiting for the phone. Rules live in rules.js.
import storage from '@system.storage'
import { normalizeState, addWorkout, markSynced, pendingWorkouts } from './rules.js'

export * from './rules.js'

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

function setJson(key, value) {
  return new Promise(resolve => {
    try {
      storage.set({ key, value: JSON.stringify(value), success: () => resolve(true), fail: () => resolve(false) })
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

export function loadState() {
  return queued(() => getJson('state')).then(r => normalizeState(r.value))
}

// Resolves { ok, state }. On a failed write, state is what's actually still stored.
export function saveWorkout(w) {
  const job = queued(() => getJson('state').then(r => {
    const old = normalizeState(r.value)
    // Couldn't read: don't write over the saved progress with a near-empty state.
    if (!r.ok) return { ok: false, state: old }
    // Any earlier workouts that couldn't be saved go in the same write, oldest first.
    const known = {}
    old.workouts.forEach(x => { known[x.id] = true })
    const batch = memList().filter(x => x.id !== w.id && !known[x.id]).concat(known[w.id] ? [] : [w])
    const next = batch.reduce((st, x) => addWorkout(st, x), old)
    // Damaged text is copied to 'state_damaged' before a fresh state replaces it.
    // If that copy can't be written, the damaged text stays where it is and nothing is overwritten.
    const backup = r.damaged ? setJson('state_damaged', r.damaged) : Promise.resolve(true)
    return backup.then(saved => saved ? setJson('state', next) : false).then(ok => ({ ok, state: ok ? next : old }))
  })).then(res => {
    if (res.ok) ROOT.__pulseUnsaved = []
    else remember(w)
    return res
  })
  return job.catch(() => { remember(w); return loadState().then(state => ({ ok: false, state })) })
}

// Finished workouts that couldn't be saved are kept in memory (shared by every page): Summary can try
// again, the sync page still shows them as QR codes, and the next successful save writes them too.
// They're lost only if the app is closed before any save works.
function memList() { if (!Array.isArray(ROOT.__pulseUnsaved)) ROOT.__pulseUnsaved = []; return ROOT.__pulseUnsaved }
function remember(w) { if (w && !memList().some(x => x.id === w.id)) memList().push(w) }
export function unsavedWorkouts() { return memList().slice() }

// Waiting for the phone: saved ones (oldest first), then ones only in memory.
export function waitingList(state) {
  const list = pendingWorkouts(state)
  const ids = {}
  state.workouts.forEach(x => { ids[x.id] = true })
  return list.concat(memList().filter(x => !ids[x.id] && !x.demo))
}

// The phone scanned this workout: stop offering it and lower the energy waiting. Resolves { ok, state }.
// A workout only in memory is simply let go: the phone has it now.
export function saveSynced(id) {
  if (memList().some(x => x.id === id)) {
    ROOT.__pulseUnsaved = memList().filter(x => x.id !== id)
    return loadState().then(state => ({ ok: true, state }))
  }
  const job = queued(() => getJson('state').then(r => {
    const old = normalizeState(r.value)
    if (!r.ok || r.damaged) return { ok: false, state: old }
    const next = markSynced(old, id)
    return setJson('state', next).then(ok => ({ ok, state: ok ? next : old }))
  }))
  return job.catch(() => loadState().then(state => ({ ok: false, state })))
}
