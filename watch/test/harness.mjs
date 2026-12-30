// Runs the real watch pages (.ux scripts) in Node with stand-ins for Xiaomi's system modules, so the page
// logic can be tested without a watch. Every page load gets its own copy of the shared files, like on the
// watch, where each page is bundled separately. `watch.close()` drops every page the way the system does
// when the app leaves the screen; storage and nothing else survives it.
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { mock } from 'node:test'

const SRC = new URL('../src/', import.meta.url)
const texts = lang => JSON.parse(readFileSync(new URL('i18n/' + (lang === 'zh' ? 'zh-CN' : 'defaults') + '.json', SRC), 'utf8'))

let current = null // the watch the stand-in modules talk to
let copies = 0

registerHooks({
  resolve(spec, ctx, next) {
    if (/^@(system|service)\./.test(spec)) return { url: 'watch-stub:' + spec, shortCircuit: true }
    const r = next(spec, ctx)
    // Keep one copy of the shared files per page: a child inherits its page's ?copy=n.
    const copy = /\?copy=\d+/.exec(ctx.parentURL || '')
    if (copy && r.url.startsWith(SRC.href) && !r.url.includes('?')) return { ...r, url: r.url + copy[0] }
    return r
  },
  load(url, ctx, next) {
    if (url.startsWith('watch-stub:')) {
      const name = JSON.stringify(url.slice('watch-stub:'.length))
      return { format: 'module', shortCircuit: true, source: `export default new Proxy({}, { get: (_, k) => globalThis.__watchStub(${name})[k] })` }
    }
    if (url.startsWith(SRC.href) && /\.(ux|js)(\?|$)/.test(url)) {
      const text = readFileSync(fileURLToPath(url.replace(/\?.*$/, '')), 'utf8')
      return { format: 'module', shortCircuit: true, source: /\.ux/.test(url) ? /<script>([\s\S]*?)<\/script>/.exec(text)[1] : text }
    }
    return next(url, ctx)
  }
})
globalThis.__watchStub = name => current.modules[name] || {}

// Let every already-finished promise run its callbacks.
export async function settle() { for (let i = 0; i < 40; i++) await Promise.resolve() }

export function createWatch({ lang = 'en', store = {}, screen = {}, now = Date.UTC(2026, 11, 20, 4) } = {}) {
  mock.timers.reset()
  mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now })
  const words = texts(lang)
  const w = {
    store: { ...store }, // what's on flash: key -> text
    failWrites: false, // true: every write fails; a key name: only that key
    failReads: false, // the same for reads
    hr: 0, // what the sensor reads now (0 = nothing yet)
    hrLog: [], // every call the app makes to the health service
    vibrateThrows: false,
    screenOn: false,
    qrLevel: 3,
    stack: [] // open pages, last one on top: { name, vm }
  }
  let onSample = null
  const stuck = key => w.failWrites === true || w.failWrites === key
  w.modules = {
    '@system.storage': {
      get: o => { w.failReads === true || w.failReads === o.key ? o.fail && o.fail('io', 300) : o.success && o.success(w.store[o.key] === undefined ? (o.default || '') : w.store[o.key]) },
      set: o => { if (stuck(o.key)) { o.fail && o.fail('io', 300); return } w.store[o.key] = o.value; o.success && o.success() },
      delete: o => { if (stuck(o.key)) { o.fail && o.fail('io', 300); return } delete w.store[o.key]; o.success && o.success() }
    },
    '@system.router': {
      push: o => w.pushed.push(open(o.uri, o.params, 'push')),
      replace: o => w.pushed.push(open(o.uri, o.params, 'replace')),
      back: () => { w.pushed.push(back()) }
    },
    '@service.health': {
      subscribeSample: o => { w.hrLog.push('subscribe'); onSample = o.callback },
      unsubscribeSample: () => { w.hrLog.push('unsubscribe'); onSample = null },
      getHr: () => w.hr || ''
    },
    '@system.brightness': { setKeepScreenOn: o => { w.screenOn = o.keepScreenOn } },
    '@system.vibrator': { vibrate: () => { if (w.vibrateThrows) throw new Error('no vibrator') } },
    '@system.device': {
      getInfo: o => o.success && o.success({ screenWidth: 466, screenHeight: 466, screenShape: 'circle', APILevel: w.qrLevel, ...screen })
    }
  }
  w.pushed = [] // page openings still running
  const call = (vm, hook, ...a) => (typeof vm[hook] === 'function' ? vm[hook](...a) : undefined)
  const top = () => w.stack[w.stack.length - 1]
  const drop = p => { call(p.vm, 'onHide'); call(p.vm, 'onDestroy') }

  async function open(name, params = {}, how = 'push') {
    const page = (await import(new URL(name + '/index.ux?copy=' + (++copies), SRC).href)).default
    const vm = { $t: key => key.split('.').reduce((o, k) => (o && o[k] !== undefined ? o[k] : key), words) }
    for (const k of Object.keys(page)) if (typeof page[k] === 'function') vm[k] = page[k]
    // Parameters arrive for declared fields only, like on the watch.
    const fields = { ...page.private, ...page.protected }
    Object.assign(vm, structuredClone(fields))
    for (const k of Object.keys(params)) if (page.protected && k in page.protected) vm[k] = params[k]
    const under = top()
    if (under) { if (how === 'replace') drop(w.stack.pop()); else call(under.vm, 'onHide') }
    w.stack.push({ name, vm })
    for (const hook of ['onInit', 'onReady', 'onShow']) call(vm, hook)
    await settle()
  }
  async function back() {
    if (w.stack.length <= 1) return
    drop(w.stack.pop())
    call(top().vm, 'onShow')
    await settle()
  }

  w.page = () => top() && top().name
  w.vm = () => top() && top().vm
  // Wait for router calls the pages made (opening a page loads its file).
  w.idle = async () => { await settle(); while (w.pushed.length) { await w.pushed.shift(); await settle() } }
  // Open the app from the launcher: always starts at Home.
  w.launch = async () => { current = w; await open('home'); await w.idle(); return w.vm() }
  w.tap = async (fn, ...a) => { const r = w.vm()[fn](...a); await w.idle(); return r }
  // Swipe back: a page may handle it itself (onBackPress returns true).
  w.swipeBack = async () => { if (call(w.vm(), 'onBackPress') === true) { await w.idle(); return } await back(); await w.idle() }
  // Let time pass, the sensor giving `hr` once a second.
  w.run = async (sec, hr = w.hr) => {
    w.hr = hr
    for (let i = 0; i < sec; i++) {
      if (onSample && hr) onSample(hr)
      mock.timers.tick(1000)
      await settle()
    }
    await w.idle()
  }
  // The crown, a call, or the system closing the app. A dead battery runs none of the page's own goodbye code.
  w.close = async ({ suddenly = false } = {}) => {
    while (w.stack.length) { const p = w.stack.pop(); if (!suddenly) drop(p) }
    await settle()
    for (const k of Object.keys(globalThis)) if (k.startsWith('__pulse') || k.startsWith('__fm')) delete globalThis[k]
    onSample = null
    const at = Date.now()
    mock.timers.reset() // no timer outlives the app
    mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: at })
  }
  w.wait = ms => mock.timers.tick(ms)
  w.saved = () => (w.store.state ? JSON.parse(w.store.state) : { workouts: [] })
  current = w
  for (const k of Object.keys(globalThis)) if (k.startsWith('__pulse') || k.startsWith('__fm')) delete globalThis[k]
  return w
}
