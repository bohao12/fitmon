// Watch storage: the saved workouts and the energy waiting for the phone. Rules live in rules.js.
import storage from '@system.storage'
import { normalizeState, addWorkout, markSynced } from './rules.js'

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
    const next = addWorkout(old, w)
    // Damaged text is copied to 'state_damaged' before a fresh state replaces it.
    const backup = r.damaged ? setJson('state_damaged', r.damaged) : Promise.resolve(true)
    return backup.then(() => setJson('state', next)).then(ok => ({ ok, state: ok ? next : old }))
  }))
  return job.catch(() => loadState().then(state => ({ ok: false, state })))
}

// The phone scanned this workout: stop offering it and lower the energy waiting. Resolves { ok, state }.
export function saveSynced(id) {
  const job = queued(() => getJson('state').then(r => {
    const old = normalizeState(r.value)
    if (!r.ok || r.damaged) return { ok: false, state: old }
    const next = markSynced(old, id)
    return setJson('state', next).then(ok => ({ ok, state: ok ? next : old }))
  }))
  return job.catch(() => loadState().then(state => ({ ok: false, state })))
}
