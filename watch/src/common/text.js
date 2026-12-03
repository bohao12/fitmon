// Translated text for the watch pages. Vela picks src/i18n/<locale>.json from the system language
// (zh-CN for Chinese watches, defaults.json otherwise). If $t is missing or a key is missing,
// the English text passed in is used instead.
export function tr(vm, key, en) {
  try {
    if (vm && typeof vm.$t === 'function') {
      const s = vm.$t(key)
      if (typeof s === 'string' && s && s !== key) return s
    }
  } catch (e) { /* fall back to English */ }
  return en
}
