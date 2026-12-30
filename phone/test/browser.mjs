// Drives the real phone app in a headless Chrome or Edge, without any packages: Node talks to the browser
// over its DevTools port. Every page gets its own empty profile. Nothing reaches the internet: the app's own
// files come from a local server, the multiplayer API is the real server/api.mjs on an in-memory database,
// and every other address fails like a phone without a signal.
//
//   const browser = await launch()             null when no browser is installed
//   const page = await browser.open({ path, lang, geo, store, api, host, before })
//   await page.click('#scan-btn'); await page.text('#scan-msg'); await page.waitFor(() => ...)
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle } from '../../server/api.mjs';
import { d1 } from '../../server/test/d1.mjs';
import { buildSite } from '../../site.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const API = /FITMON_API = '([^']+)'/.exec(readFileSync(join(ROOT, 'config.js'), 'utf8'))[1];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8' };
const BROWSERS = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
];
const sleep = ms => new Promise(ok => setTimeout(ok, ms));

// A multiplayer server for tests: pass the same one to two pages and they play against each other.
export function newApi() {
  const env = { DB: d1(), ALLOWED_ORIGINS: '', NO_CACHE: true };
  const api = { env, calls: [], down: false };
  api.fetch = async (method, url, headers, body) => {
    if (method !== 'OPTIONS') api.calls.push(method + ' ' + new URL(url).pathname);
    if (api.down) return null;
    return handle(new Request(url, { method, headers, body: body || undefined }), env);
  };
  return api;
}

// site: { down, version, files }. down cuts every connection, version is what the deploy writes into sw.js,
// files overrides single files ({ '/config.js': '...' }). stale names a file that is not the one the deploy hashed,
// like a copy of the last version still on its way out of the web server's cache.
function serve(site) {
  return new Promise(ok => {
    const srv = createServer((req, res) => {
      const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (site.down) { req.socket.destroy(); return; }
      if (site.files[path] != null || path === '/sw.js') {
        res.writeHead(200, { 'Content-Type': TYPES['.js'], 'Cache-Control': 'no-store' });
        const read = f => { const over = site.files['/' + f]; return over == null ? readFileSync(join(ROOT, f)) : Buffer.from(over + (site.stale === '/' + f ? '//' : '')); };
        res.end(path === '/sw.js' ? buildSite(read, site.version, { stamp: false })['sw.js'] : site.files[path]);
        return;
      }
      const file = join(ROOT, normalize(path.endsWith('/') ? path + 'index.html' : path));
      if (!file.startsWith(ROOT) || !existsSync(file)) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(readFileSync(file));
    });
    srv.listen(0, '127.0.0.1', () => ok(srv));
  });
}

export async function launch() {
  const exe = BROWSERS.find(p => p && existsSync(p));
  if (!exe) return null;
  const dir = mkdtempSync(join(tmpdir(), 'fitmon-test-'));
  const site = { down: false, version: 'test', files: {} };
  const srv = await serve(site), port = srv.address().port;
  const proc = spawn(exe, [
    '--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + dir, '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-component-update', '--disable-extensions', '--mute-audio', '--hide-scrollbars',
    '--use-fake-device-for-media-stream', '--host-resolver-rules=MAP *.example 127.0.0.1',
    '--unsafely-treat-insecure-origin-as-secure=http://fitmon.example:' + port, // stands in for the public https site
    ...(process.env.CI ? ['--no-sandbox'] : []), 'about:blank'
  ], { stdio: 'ignore' });
  const portFile = join(dir, 'DevToolsActivePort');
  for (let i = 0; i < 300 && !(existsSync(portFile) && readFileSync(portFile, 'utf8').includes('/')); i++) await sleep(100);
  const [dbgPort, dbgPath] = readFileSync(portFile, 'utf8').trim().split(/\s+/);
  const ws = new WebSocket('ws://127.0.0.1:' + dbgPort + dbgPath);
  await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = () => fail(new Error('no DevTools connection')); });

  let n = 0;
  const waiting = new Map(), sessions = new Map();
  const send = (method, params = {}, sessionId) => new Promise((ok, fail) => {
    waiting.set(++n, { ok, fail, method });
    ws.send(JSON.stringify({ id: n, method, params, sessionId }));
  });
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id) {
      const w = waiting.get(m.id);
      waiting.delete(m.id);
      if (m.error) w.fail(new Error(w.method + ': ' + m.error.message)); else w.ok(m.result);
    } else if (m.sessionId && sessions.has(m.sessionId)) sessions.get(m.sessionId)(m.method, m.params);
  };

  async function open(opts = {}) {
    const { browserContextId } = await send('Target.createBrowserContext');
    const origin = `http://${opts.host || '127.0.0.1'}:${port}`;
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const on = (method, params) => send(method, params, sessionId);
    const page = { origin, api: opts.api || newApi(), errors: [], asked: [], dialogs: [], answer: true };
    const routes = opts.routes || (() => null); // (url, method) => { status, body } for other addresses

    sessions.set(sessionId, async (method, p) => {
      if (method === 'Runtime.exceptionThrown') page.errors.push((p.exceptionDetails.exception || {}).description || p.exceptionDetails.text);
      if (method === 'Runtime.consoleAPICalled' && p.type === 'error') page.errors.push(p.args.map(a => a.value || a.description).join(' '));
      if (method === 'Page.javascriptDialogOpening') {
        page.dialogs.push(p.message);
        const a = page.answer;
        on('Page.handleJavaScriptDialog', { accept: a !== false, promptText: typeof a === 'string' ? a : undefined }).catch(() => {});
      }
      if (method === 'Fetch.requestPaused') {
        const { url, method: verb, headers, postData } = p.request, id = p.requestId;
        try {
          if (url.startsWith(origin + '/') || url.startsWith('blob:') || url.startsWith('data:')) { await on('Fetch.continueRequest', { requestId: id }); return; }
          page.asked.push(verb + ' ' + url);
          const own = url.startsWith(API + '/');
          const res = own ? await page.api.fetch(verb, url, headers, postData) : routes(url, verb);
          if (!res) { await on('Fetch.failRequest', { requestId: id, errorReason: 'InternetDisconnected' }); return; }
          const body = own ? Buffer.from(await res.arrayBuffer()) : Buffer.from(res.body || '');
          const list = own ? [...res.headers].map(([name, value]) => ({ name, value })) : [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Content-Type', value: res.type || 'application/json' }];
          await on('Fetch.fulfillRequest', { requestId: id, responseCode: res.status || 200, responseHeaders: list, body: body.toString('base64') });
        } catch (e) { /* the page went away meanwhile */ }
      }
    });
    await Promise.all([on('Page.enable'), on('Runtime.enable'), on('Fetch.enable', { patterns: [{ urlPattern: '*' }] })]);
    await on('Emulation.setDeviceMetricsOverride', { width: opts.width || 390, height: opts.height || 844, deviceScaleFactor: opts.scale || 1, mobile: true });
    await on('Emulation.setTouchEmulationEnabled', { enabled: true });
    await on('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36', acceptLanguage: opts.lang || 'en-US' });
    if (opts.noFocus !== true) await on('Emulation.setFocusEmulationEnabled', { enabled: true });
    // What the phone had stored before (only on the first load), and anything else to run first.
    if (opts.store) await on('Page.addScriptToEvaluateOnNewDocument', { source: `if (location.origin === ${JSON.stringify(origin)} && !localStorage.getItem('test-seeded')) { localStorage.setItem('test-seeded', '1'); const s = ${JSON.stringify(opts.store)}; for (const k in s) localStorage.setItem(k, typeof s[k] === 'string' ? s[k] : JSON.stringify(s[k])); }` });
    if (opts.before) await on('Page.addScriptToEvaluateOnNewDocument', { source: `(${opts.before})()` });

    page.cdp = on;
    page.goto = async path => {
      const at = page.loads = (page.loads || 0) + 1;
      await on('Page.navigate', { url: path.startsWith('http') ? path : origin + path });
      await page.waitFor(() => document.readyState === 'complete' && !!window.PulseApp, 10000);
      return at;
    };
    page.reload = async () => {
      await page.eval(() => { window.__old = true; });
      await on('Page.reload');
      await page.waitFor(() => !window.__old && document.readyState === 'complete' && !!window.PulseApp, 10000);
    };
    page.eval = async (fn, ...args) => {
      const r = await on('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text);
      return r.result.value;
    };
    page.waitFor = async (fn, ms = 5000, ...args) => {
      const end = Date.now() + ms;
      for (;;) {
        let v;
        try { v = await page.eval(fn, ...args); } catch (e) { if (Date.now() > end) throw e; }
        if (v) return v;
        if (Date.now() > end) throw new Error('timed out waiting for ' + fn + (args.length ? ' ' + JSON.stringify(args) : ''));
        await sleep(40);
      }
    };
    page.text = sel => page.eval(s => { const el = document.querySelector(s); return el ? el.innerText.replace(/\s+/g, ' ').trim() : null; }, sel);
    page.shown = sel => page.eval(s => { const el = document.querySelector(s); return !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'; }, sel);
    page.save = () => page.eval(() => JSON.parse(localStorage.getItem('pulsepal-pet') || 'null'));
    // Where a finger would touch this element; fails when something else is on top of it.
    page.spot = async sel => {
      const p = await page.waitFor(s => {
        const el = document.querySelector(s);
        if (!el || !el.getClientRects().length) return null;
        el.scrollIntoView({ block: 'center' });
        const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, hit = document.elementFromPoint(x, y);
        return { x, y, ok: !!hit && (el === hit || el.contains(hit)), hit: hit ? hit.tagName + (hit.id ? '#' + hit.id : '') : 'nothing' };
      }, 5000, sel);
      if (!p.ok) throw new Error(`can't tap ${sel}: ${p.hit} is on top`);
      return p;
    };
    const mouse = (type, p) => on('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 });
    page.press = async sel => { const p = await page.spot(sel); await mouse('mousePressed', p); return () => mouse('mouseReleased', p); };
    page.click = async sel => { const lift = await page.press(sel); await lift(); };
    page.tab = v => page.click(`.tabs button[data-v="${v}"]`);
    page.type = (sel, text) => page.eval((s, v) => { const el = document.querySelector(s); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }, sel, text);
    // Chooses a file on this computer in an <input type=file>.
    page.choose = async (sel, file) => {
      const { root } = await on('DOM.getDocument'), { nodeId } = await on('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
      await on('DOM.setFileInputFiles', { nodeId, files: [file] });
    };
    // { lat, lng, accuracy } is a fix, null means no signal. allow(false) refuses the permission.
    page.geo = p => on('Emulation.setGeolocationOverride', p ? { latitude: p.lat, longitude: p.lng, accuracy: p.accuracy || 10 } : {});
    page.allowGeo = yes => send('Browser.setPermission', { permission: { name: 'geolocation' }, setting: yes ? 'granted' : 'denied', origin, browserContextId });
    page.shot = async file => writeFileSync(file, Buffer.from((await on('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    page.close = async () => { sessions.delete(sessionId); await send('Target.disposeBrowserContext', { browserContextId }).catch(() => {}); };
    if (opts.geo !== undefined) { await page.allowGeo(opts.geo !== false); if (opts.geo) await page.geo(opts.geo); }
    await page.goto(opts.path || '/');
    return page;
  }

  return {
    open, send, site, dir,
    async close() {
      const gone = new Promise(ok => proc.once('exit', ok));
      await send('Browser.close').catch(() => {});
      ws.close(); srv.close(); srv.closeAllConnections();
      await Promise.race([gone, sleep(5000)]);
      for (let i = 0; i < 20; i++) { try { rmSync(dir, { recursive: true, force: true }); break; } catch (e) { await sleep(200); } }
    }
  };
}
