// The watch pages themselves, driven the way a person uses them. Run from pulsepal/: npm test
import test from 'node:test'
import assert from 'node:assert/strict'
import { createWatch } from './harness.mjs'

const AGED = { state: JSON.stringify({ unsynced: 0, workouts: [], capsuleDay: '', age: 22 }) } // 220 - 22 = 198 bpm max
const ZONE3 = 150 // about 76% of 198

async function startWorkout(w) {
  await w.launch()
  await w.tap('start')
  assert.equal(w.page(), 'workout')
}
async function finishWorkout(w) { await w.tap('finish'); await w.tap('finish') }

test('a finished workout is saved and shown on the summary', async () => {
  const w = createWatch({ store: AGED })
  await startWorkout(w)
  await w.run(120, ZONE3)
  await finishWorkout(w)
  assert.equal(w.page(), 'summary')
  assert.equal(w.saved().workouts.length, 1)
  assert.equal(w.saved().workouts[0].sec, 120)
  assert.equal(w.saved().workouts[0].energy, 4)
})

test('leaving with the crown keeps the workout, and Continue picks it up where it stopped', async () => {
  const w = createWatch({ store: AGED })
  await startWorkout(w)
  await w.run(300, ZONE3)
  await w.close()
  w.wait(4 * 60000) // four minutes away
  const home = await w.launch()
  assert.ok(home.paused, 'Home offers the workout that was left')
  assert.match(home.pausedText, /05:00/)
  await w.tap('start')
  assert.equal(w.page(), 'workout')
  await w.run(300, ZONE3)
  await finishWorkout(w)
  const kept = w.saved().workouts
  assert.equal(kept.length, 1, 'one workout, not two')
  assert.equal(kept[0].sec, 600, 'the time away is not workout time')
  assert.equal(kept[0].energy, 20)
})

test('a workout left for more than 10 minutes is saved by itself the next time FitMon opens', async () => {
  const w = createWatch({ store: AGED })
  await startWorkout(w)
  await w.run(700, ZONE3)
  await w.close()
  w.wait(3 * 3600000)
  const home = await w.launch()
  assert.ok(!home.paused)
  assert.equal(w.saved().workouts.length, 1)
  assert.equal(w.saved().workouts[0].sec, 700)
  assert.equal(home.pending, 1)
  await w.close()
  await w.launch()
  assert.equal(w.saved().workouts.length, 1, 'and only once')
})

test('a dead battery or a watch restart costs at most half a minute', async () => {
  const w = createWatch({ store: AGED })
  await startWorkout(w)
  await w.run(610, ZONE3)
  await w.close({ suddenly: true })
  w.wait(3600000)
  await w.launch()
  assert.equal(w.saved().workouts.length, 1)
  assert.ok(w.saved().workouts[0].sec >= 580, String(w.saved().workouts[0].sec))
})

test('a left workout can also be finished right from Home', async () => {
  const w = createWatch({ store: AGED })
  await startWorkout(w)
  await w.run(200, ZONE3)
  await w.close()
  w.wait(60000)
  await w.launch()
  await w.tap('finishPaused')
  assert.equal(w.page(), 'summary')
  assert.equal(w.vm().time, '03:20')
  assert.equal(w.saved().workouts.length, 1)
  await w.swipeBack()
  assert.equal(w.page(), 'home')
  assert.ok(!w.vm().paused)
})

test('a workout under a minute is not kept, and the summary says so', async () => {
  const w = createWatch({ store: AGED })
  await startWorkout(w)
  await w.run(30, ZONE3)
  await finishWorkout(w)
  assert.equal(w.page(), 'summary')
  assert.equal(w.saved().workouts.length, 0)
  assert.equal(w.vm().title, 'Too short')
  assert.equal(w.vm().id, '', 'nothing to send')
  await w.tap('left')
  assert.equal(w.page(), 'home')
  assert.ok(!w.vm().paused)
  assert.equal(w.vm().pending, 0)
})

test('a workout with no heart rate is not kept, and the summary says why', async () => {
  const w = createWatch({ store: AGED })
  await startWorkout(w)
  await w.run(200, 0)
  await finishWorkout(w)
  assert.equal(w.saved().workouts.length, 0)
  assert.equal(w.vm().title, 'No heart rate')
})

test('a watch without a working vibrator still records and finishes', async () => {
  const w = createWatch({ store: AGED })
  w.vibrateThrows = true
  await startWorkout(w)
  await w.run(120, ZONE3)
  assert.equal(w.vm().time, '02:00')
  await finishWorkout(w)
  assert.equal(w.page(), 'summary')
  assert.equal(w.saved().workouts.length, 1)
})

test('the first Start asks your age once and uses it for the zones', async () => {
  const w = createWatch()
  await w.launch()
  await w.tap('start')
  assert.equal(w.page(), 'age')
  for (let i = 0; i < 7; i++) await w.tap('add', 5) // 25 -> 60
  assert.equal(w.vm().age, 60)
  await w.tap('ok')
  assert.equal(w.page(), 'workout')
  assert.equal(w.saved().age, 60)
  await w.run(60, 130) // 81% of 160: zone 4
  assert.equal(w.vm().zoneName, 'Zone 4')
  await finishWorkout(w)
  await w.tap('left')
  await w.tap('start')
  assert.equal(w.page(), 'workout', 'not asked again')
})

test('the age can be changed from Home and stays within 10 to 90', async () => {
  const w = createWatch({ store: AGED })
  await w.launch()
  assert.match(w.vm().ageText, /22/)
  await w.tap('setAge')
  assert.equal(w.page(), 'age')
  for (let i = 0; i < 30; i++) await w.tap('add', 5)
  assert.equal(w.vm().age, 90)
  for (let i = 0; i < 30; i++) await w.tap('add', -5)
  assert.equal(w.vm().age, 10)
  await w.tap('add', 1)
  await w.tap('ok')
  assert.equal(w.page(), 'home')
  assert.match(w.vm().ageText, /11/)
  assert.equal(w.saved().age, 11)
})

test('there is no fake heart rate: tapping the heart only looks for the real one again', async () => {
  const w = createWatch({ store: AGED })
  await startWorkout(w)
  await w.run(10, 0)
  for (let i = 0; i < 3; i++) await w.tap('lookAgain')
  await w.run(60, 0)
  assert.equal(w.vm().hrText, '--')
  assert.equal(w.vm().energy, 0)
  assert.equal(w.vm().toggleDemo, undefined)
  assert.equal(w.vm().zoneName, 'No heart rate: wear it snugly')
})

test('the heart sensor is asked for once per workout and let go at the end', async () => {
  const w = createWatch({ store: AGED })
  await startWorkout(w)
  await w.run(90, ZONE3)
  await finishWorkout(w)
  assert.deepEqual(w.hrLog, ['subscribe', 'unsubscribe'])
  assert.equal(w.screenOn, false)
  await w.tap('left')
  await w.tap('start')
  await w.run(90, ZONE3)
  await finishWorkout(w)
  assert.deepEqual(w.hrLog, ['subscribe', 'unsubscribe', 'subscribe', 'unsubscribe'])
  assert.equal(w.saved().workouts.length, 2)
})

test('before the first workout, the energy row leads to the phone game', async () => {
  const w = createWatch({ store: AGED })
  const home = await w.launch()
  assert.equal(home.sendLine, 'Get the phone game ›')
  await w.tap('sync')
  assert.equal(w.page(), 'sync')
  assert.equal(w.vm().code, 'https://bohao12.github.io/fitmon/')
  assert.equal(w.vm().hint, 'Scan to open the phone game')
  await w.tap('sent')
  assert.equal(w.page(), 'home')
})

test('a full watch: the workout is not lost when it cannot be saved, even after closing the app', async () => {
  const w = createWatch({ store: AGED })
  await startWorkout(w)
  await w.run(120, ZONE3)
  w.failWrites = true
  await finishWorkout(w)
  assert.equal(w.page(), 'summary')
  assert.equal(w.vm().title, 'Not saved yet')
  await w.swipeBack()
  assert.ok(!w.vm().paused, 'it is finished, not paused')
  assert.equal(w.vm().pending, 1)
  await w.close()
  w.failWrites = false
  w.wait(3600000)
  await w.launch()
  assert.equal(w.saved().workouts.length, 1)
  assert.ok(w.saved().workouts[0].sec >= 90)
})

test('saving again from the summary works once there is room, and leaves nothing behind', async () => {
  const w = createWatch({ store: AGED })
  await startWorkout(w)
  await w.run(120, ZONE3)
  w.failWrites = true
  await finishWorkout(w)
  w.failWrites = false
  await w.tap('left')
  assert.equal(w.saved().workouts.length, 1)
  await w.tap('left')
  assert.equal(w.page(), 'home')
  await w.close()
  await w.launch()
  assert.ok(!w.vm().paused)
  assert.equal(w.saved().workouts.length, 1)
})

// Finishes a two-minute workout that the watch can't save, and goes back to Home.
async function unsavedWorkout(w) {
  await startWorkout(w)
  await w.run(120, ZONE3)
  w.failWrites = true
  await finishWorkout(w)
  assert.equal(w.vm().title, 'Not saved yet')
}

test('a workout that could not be saved is saved from Home as soon as there is room', async () => {
  const w = createWatch({ store: AGED })
  await unsavedWorkout(w)
  w.failWrites = false
  await w.swipeBack()
  assert.equal(w.page(), 'home')
  assert.equal(w.saved().workouts.length, 1)
  assert.equal(w.vm().pending, 1)
  await w.close()
  await w.launch()
  assert.equal(w.saved().workouts.length, 1)
})

test('starting another workout never wipes the only copy of one that could not be saved', async () => {
  for (const next of [30, 120]) { // the next one is too short to keep, or a real one
    const w = createWatch({ store: AGED })
    await startWorkout(w)
    await w.run(120, ZONE3)
    w.failWrites = 'state' // the big entry no longer fits, the small running copy still does
    await finishWorkout(w)
    await w.swipeBack()
    await w.tap('start')
    await w.run(next, ZONE3)
    await finishWorkout(w)
    await w.close({ suddenly: true })
    w.failWrites = false
    w.wait(3600000)
    await w.launch()
    assert.ok(w.saved().workouts.some(x => x.sec >= 90 && x.sec <= 120), 'the first workout is there after ' + next + ' s more')
  }
})

test('Scanned on an unsaved workout waits until the watch can forget it, so it never comes back', async () => {
  const w = createWatch({ store: AGED })
  await unsavedWorkout(w)
  await w.tap('send')
  await w.tap('sent')
  assert.equal(w.page(), 'sync', 'not done yet')
  assert.equal(w.vm().info, 'Could not save. Tap again.')
  w.failWrites = false
  await w.tap('sent')
  assert.equal(w.page(), 'summary')
  await w.close()
  w.wait(60000)
  const home = await w.launch()
  assert.ok(!home.paused)
  assert.equal(home.pending, 0)
})

test('Scanned on a workout sent before goes on to the ones still waiting', async () => {
  const w = createWatch({ store: AGED })
  for (let i = 0; i < 2; i++) {
    await (i ? w.tap('start') : startWorkout(w))
    await w.run(90, ZONE3)
    await finishWorkout(w)
    if (!i) await w.tap('left')
  }
  const [first, second] = w.saved().workouts.map(x => x.id)
  await w.tap('send')
  await w.tap('sent')
  await w.swipeBack()
  await w.tap('send') // from the same summary: the sent one comes first again
  assert.ok(w.vm().code.includes(second))
  await w.tap('sent')
  assert.equal(w.page(), 'sync')
  assert.ok(w.vm().code.includes(first))
  await w.tap('sent')
  assert.equal(w.page(), 'summary')
  assert.ok(w.saved().workouts.every(x => x.synced))
})

test('Finish on Home while the paused workout runs out leaves the buttons working', async () => {
  const w = createWatch({ store: AGED })
  await startWorkout(w)
  await w.run(90, ZONE3)
  await w.close()
  await w.launch()
  await w.tap('setAge')
  w.wait(11 * 60000)
  // A slow read: Home still shows the paused workout when Finish is tapped.
  const real = w.modules['@system.storage'].get, held = []
  w.modules['@system.storage'].get = o => held.push(() => real(o))
  const back = w.swipeBack()
  assert.equal(w.vm().paused, true)
  w.vm().finishPaused()
  w.modules['@system.storage'].get = real
  held.forEach(go => go())
  await back
  await w.idle()
  assert.equal(w.page(), 'home')
  assert.equal(w.saved().workouts.length, 1)
  await w.tap('start')
  assert.equal(w.page(), 'workout')
})

test('a capsule interrupted while it shakes is open when the screen comes back', async () => {
  const w = createWatch({ store: AGED })
  await startWorkout(w)
  await w.run(610, ZONE3)
  await finishWorkout(w)
  await w.tap('openCapsule')
  w.vm().open()
  assert.equal(w.vm().phase, 'shaking')
  w.vm().onHide()
  w.wait(5000)
  w.vm().onShow && w.vm().onShow()
  assert.equal(w.vm().phase, 'shown')
  assert.match(w.vm().title, /^You got /)
})

test('swiping back during a workout asks once, then finishes it', async () => {
  const w = createWatch({ store: AGED })
  await startWorkout(w)
  await w.run(100, ZONE3)
  await w.swipeBack()
  assert.equal(w.page(), 'workout')
  assert.equal(w.vm().finishText, 'Tap again')
  await w.run(5, ZONE3)
  assert.equal(w.vm().finishText, 'Finish', 'one stray swipe changes nothing')
  await w.swipeBack()
  await w.swipeBack()
  assert.equal(w.page(), 'summary')
  assert.equal(w.saved().workouts.length, 1)
})

test('sending: the code leads to the phone game and Scanned clears the queue', async () => {
  const w = createWatch({ store: AGED })
  await startWorkout(w)
  await w.run(700, ZONE3)
  await finishWorkout(w)
  await w.tap('send')
  assert.equal(w.page(), 'sync')
  assert.match(w.vm().code, /^https:\/\/bohao12\.github\.io\/fitmon\/#w=PP1\./)
  await w.tap('sent')
  assert.equal(w.page(), 'summary')
  await w.swipeBack()
  assert.equal(w.vm().pending, 0)
})

test('narrow bands get the tall layout on every page', async () => {
  const w = createWatch({ store: AGED, screen: { screenWidth: 212, screenHeight: 520, screenShape: 'pill-shaped' } })
  await w.launch()
  assert.equal(w.vm().k, 't-')
  await w.tap('start')
  assert.equal(w.vm().k, 't-')
  await w.run(70, ZONE3)
  await finishWorkout(w)
  assert.equal(w.vm().k, 't-')
  await w.tap('send')
  assert.equal(w.vm().k, 't-')
})

test('every text on the watch exists in both languages', async () => {
  const { readFileSync, readdirSync } = await import('node:fs')
  const src = new URL('../src/', import.meta.url)
  const read = f => readFileSync(new URL(f, src), 'utf8')
  const en = JSON.parse(read('i18n/defaults.json')), zh = JSON.parse(read('i18n/zh-CN.json'))
  const keys = o => Object.keys(o).flatMap(g => Object.keys(o[g]).map(k => g + '.' + k)).sort()
  assert.deepEqual(keys(zh), keys(en))
  const used = new Set()
  for (const d of readdirSync(src, { withFileTypes: true })) {
    if (!d.isDirectory() || ['common', 'i18n'].includes(d.name)) continue
    for (const m of read(d.name + '/index.ux').matchAll(/tr\(this, '([a-z]+\.[a-zA-Z0-9]+)', (['"])((?:\\.|(?!\2).)*)\2\)/g)) {
      used.add(m[1])
      const [g, k] = m[1].split('.')
      assert.equal(m[3].replace(/\\'/g, "'"), en[g] && en[g][k], m[1] + ' in ' + d.name + ' differs from defaults.json')
    }
  }
  const unused = keys(en).filter(k => !used.has(k) && !/^(pets|zone)\./.test(k))
  assert.deepEqual(unused, [], 'texts nothing shows any more')
})

// ---- storage that fails for a moment ----
async function leftAfter(sec) {
  const w = createWatch({ store: AGED })
  await startWorkout(w)
  await w.run(sec, ZONE3)
  await w.close()
  return w
}

test('Continue never starts over: if the paused workout cannot be read, it says so and tries again', async () => {
  const w = await leftAfter(305)
  assert.ok((await w.launch()).paused)
  w.failReads = true
  await w.tap('start')
  assert.equal(w.page(), 'workout')
  assert.equal(w.vm().finishText, 'Try again')
  await w.run(40, ZONE3)
  assert.equal(JSON.parse(w.store.live).elapsedMs, 305000, 'the paused workout is untouched')
  w.failReads = false
  await w.tap('finish')
  assert.equal(w.vm().finishText, 'Finish')
  await w.run(60, ZONE3)
  await finishWorkout(w)
  assert.deepEqual(w.saved().workouts.map(x => x.sec), [365])
})

test('a paused workout Home could not see is saved, not overwritten, when a new one starts', async () => {
  const w = await leftAfter(305)
  w.failReads = true
  assert.ok(!(await w.launch()).paused)
  await w.tap('start') // the age can't be read either, so it asks for it
  if (w.page() === 'age') await w.tap('ok')
  assert.equal(w.page(), 'workout')
  await w.run(35, ZONE3)
  assert.equal(JSON.parse(w.store.live).elapsedMs, 305000)
  w.failReads = false
  await w.run(65, ZONE3)
  await finishWorkout(w)
  assert.deepEqual(w.saved().workouts.map(x => x.sec), [305, 100])
  assert.equal(w.store.live, undefined)
})

test('Continue on a Home left open for longer than 10 minutes saves the old workout instead', async () => {
  const w = await leftAfter(305)
  assert.ok((await w.launch()).paused)
  w.wait(20 * 60000)
  await w.tap('start')
  assert.equal(w.page(), 'home')
  assert.ok(!w.vm().paused)
  assert.deepEqual(w.saved().workouts.map(x => x.sec), [305])
  await w.tap('start')
  assert.equal(w.page(), 'workout')
  assert.equal(w.vm().time, '00:00')
})

test('a running workout that cannot be written down says so, keeps trying, and is safe again soon after', async () => {
  const w = createWatch({ store: AGED })
  await startWorkout(w)
  await w.run(300, ZONE3)
  w.failWrites = 'live'
  await w.run(31, ZONE3)
  const seen = new Set()
  for (let i = 0; i < 12; i++) { await w.run(1, ZONE3); seen.add(w.vm().zoneName) }
  assert.deepEqual([...seen].sort(), ['Not saved: keep FitMon open', 'Zone 3'])
  w.failWrites = false
  await w.run(15, ZONE3)
  assert.equal(w.vm().zoneName, 'Zone 3')
  await w.close({ suddenly: true })
  assert.ok(JSON.parse(w.store.live).elapsedMs >= 330000)
})

test('ending a short new workout never deletes a paused one the watch could not read', async () => {
  for (const zone of [ZONE3, 0]) { // too short, or without a heart rate
    const w = await leftAfter(305)
    w.failReads = true
    assert.ok(!(await w.launch()).paused)
    await w.tap('start')
    if (w.page() === 'age') await w.tap('ok')
    await w.run(zone ? 20 : 80, zone)
    await finishWorkout(w)
    assert.equal(JSON.parse(w.store.live).elapsedMs, 305000, 'the paused workout is untouched')
    w.failReads = false
    await w.close()
    assert.ok((await w.launch()).paused, 'and can go on')
  }
})

test('Home never offers to continue a workout it cannot rule out was finished already', async () => {
  const w = await leftAfter(120)
  const live = w.store.live
  await w.launch()
  await w.tap('start')
  await finishWorkout(w)
  assert.equal(w.saved().workouts.length, 1)
  await w.close()
  w.store.live = live // the watch saved it but couldn't delete the running copy
  w.failReads = 'state'
  assert.ok(!(await w.launch()).paused)
  assert.equal(w.store.live, live)
  w.failReads = false
  await w.close()
  assert.ok(!(await w.launch()).paused)
  assert.equal(w.store.live, undefined)
  assert.equal(w.saved().workouts.length, 1)
})

test('after sending a workout and its capsule, nothing still asks for it', async () => {
  const w = createWatch({ store: AGED })
  await startWorkout(w)
  await w.run(610, ZONE3)
  await finishWorkout(w)
  assert.match(w.vm().note, /capsule/)
  await w.tap('openCapsule')
  w.vm().open()
  await w.run(2)
  assert.equal(w.vm().phase, 'shown')
  await w.tap('send')
  await w.tap('sent')
  assert.equal(w.page(), 'summary')
  assert.equal(w.vm().capsuleOn, false)
  assert.doesNotMatch(w.vm().note, /capsule|\d+ energy to send/)
  await w.tap('left')
  assert.equal(w.page(), 'home')
})

test('sending an old workout again next to a waiting one still fits two lines on a narrow band', async () => {
  const w = createWatch({ store: AGED, screen: { screenWidth: 212, screenHeight: 520, screenShape: 'pill-shaped' } })
  await startWorkout(w)
  await w.run(180, ZONE3)
  await finishWorkout(w)
  await w.tap('left')
  await w.tap('start')
  await w.run(180, ZONE3)
  await finishWorkout(w)
  await w.tap('send')
  await w.tap('sent')
  await w.swipeBack()
  await w.tap('send')
  assert.match(w.vm().info, /Sent before/)
  assert.equal(w.vm().btnText, 'Next ›') // it was scanned already
  assert.ok(w.vm().info.split('\n').length <= 2, w.vm().info)
})

test('a workout that could not be saved, but was sent, is done with on the summary', async () => {
  const w = createWatch({ store: AGED })
  await startWorkout(w)
  await w.run(610, ZONE3)
  w.failWrites = 'state'
  await finishWorkout(w)
  assert.equal(w.vm().title, 'Not saved yet')
  await w.tap('openCapsule')
  w.vm().open()
  await w.run(2)
  await w.tap('send')
  await w.tap('sent')
  assert.equal(w.page(), 'summary')
  assert.equal(w.vm().note, 'Sent to your phone')
  assert.equal(w.vm().doneText, 'Done')
  assert.equal(w.vm().capsuleOn, false)
})

test('an opened capsule stays open when the workout is saved afterwards', async () => {
  const w = createWatch({ store: AGED })
  await startWorkout(w)
  await w.run(610, ZONE3)
  w.failWrites = 'state'
  await finishWorkout(w)
  await w.tap('openCapsule')
  w.vm().open()
  await w.run(2)
  await w.tap('done')
  assert.equal(w.vm().doneText, 'Save again')
  w.failWrites = false
  await w.tap('left')
  assert.equal(w.saved().workouts.length, 1)
  assert.equal(w.vm().doneText, 'Done')
  assert.equal(w.vm().capsuleOn, false)
  assert.match(w.vm().note, /energy to send/)
})

test('a summary that cannot read the storage claims nothing', async () => {
  const w = createWatch({ store: AGED })
  await startWorkout(w)
  await w.run(610, ZONE3)
  await finishWorkout(w)
  await w.tap('send')
  w.failReads = true
  await w.swipeBack()
  assert.notEqual(w.vm().note, 'Sent to your phone')
  assert.equal(w.vm().capsuleOn, true)
})
