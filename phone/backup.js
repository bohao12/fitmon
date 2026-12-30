/*
 * A backup of the game as one line of text, to move it to another phone or browser.
 *   FM1.<base64url of JSON { at, save, online }>.<check>
 * online is the online account and the area wins still to send (net.js backup()), so whoever has the text can play as that player: the
 * screens say to keep it private. The check only catches cut or damaged text.
 *   make({ save, online, at })  -> text
 *   read(text)                  -> { ok, at, save, online } or { ok: false, reason: 'format' | 'version' | 'check' }
 * The caller still runs save through PulseGame.sanitize.
 * UMD: Node (module.exports) and the browser (window.PulseBackup).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PulseBackup = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function checkOf(body) {
    var h = 0x811c9dc5, s = 'fitmon|' + body;
    for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
    return h.toString(36);
  }
  function pack(text) {
    var bytes = new TextEncoder().encode(text), bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unpack(b64) {
    var bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/')), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  function make(o) {
    var body = pack(JSON.stringify({ at: o.at, save: o.save, online: o.online || null }));
    return 'FM1.' + body + '.' + checkOf(body);
  }
  function bad(reason) { return { ok: false, reason: reason }; }
  function read(text) {
    // Chats and notes wrap long text, so spaces and line breaks don't count.
    var m = /FM(\d+)\.([\w-]*)\.?([a-z0-9]*)/.exec(String(text || '').replace(/\s+/g, ''));
    if (!m) return bad('format');
    if (m[1] !== '1') return bad('version');
    if (checkOf(m[2]) !== m[3]) return bad('check');
    var o;
    try { o = JSON.parse(unpack(m[2])); } catch (e) { return bad('check'); }
    if (!o || !o.save || typeof o.save !== 'object' || !o.save.owned) return bad('format');
    var p = o.online && o.online.player;
    var whole = !!p && /^[a-f0-9]{16}$/.test(p.id) && /^[a-f0-9]{64}$/.test(p.token);
    var claims = o.online && Array.isArray(o.online.claims) ? o.online.claims : [];
    return { ok: true, at: Number(o.at) || 0, save: o.save, online: whole ? o.online : claims.length ? { player: null, claims: claims, seen: 0 } : null };
  }
  return { make: make, read: read };
});
