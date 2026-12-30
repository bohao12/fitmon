// Small helpers around the watch's own hardware, safe on models where something is missing.
import device from '@system.device'
import vibrator from '@system.vibrator'
import { sizeClass } from './rules.js'

const ROOT = typeof globalThis !== 'undefined' ? globalThis : (typeof global !== 'undefined' ? global : {})

// Sets vm.k to the layout for this screen ('' = watches, 'm-' = wide band, 't-' = narrow bands). The answer
// is kept for the other pages, so only the first page asks the system.
export function fit(vm) {
  if (typeof ROOT.__fmSize === 'string') { vm.k = ROOT.__fmSize; return }
  try {
    device.getInfo({ success: info => { ROOT.__fmSize = sizeClass(info); vm.k = ROOT.__fmSize } })
  } catch (e) { /* keep the watch layout */ }
}

export function buzz(mode) {
  try { vibrator.vibrate({ mode }) } catch (e) { /* no vibrator, or switched off */ }
}
