// The phone app's screens, used the way a person does, in a real browser (browser.mjs). Run from pulsepal/: npm test
// Skipped when no Chrome or Edge is installed (set CHROME_PATH to use another one).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, newApi } from './browser.mjs';
import { encodeWorkout } from '../../watch/src/common/rules.js';

const require = createRequire(import.meta.url);
const Leaders = require('../leaders.js'), Game = require('../game.js');

const browser = await launch();
after(() => browser && browser.close());
const app = (name, fn) => test(name, { skip: browser ? false : 'no Chrome or Edge found', timeout: 60000 }, async () => {
  const pages = [];
  const open = async opts => { const p = await browser.open(opts); pages.push(p); return p; };
  try {
    await fn(open);
    for (const p of pages) assert.deepEqual(p.errors, [], 'the page logged errors');
  } finally { for (const p of pages) await p.close(); }
});

const MIN = 60000, HOUR = 60 * MIN;
let made = 0;
// The code a watch shows after a workout: started `ago` ms ago, `minutes` long, every minute in this zone.
function code({ ago = 20 * MIN, minutes = 15, zone = 3, id = 't' + (++made) + 'x' + Date.now().toString(36) } = {}) {
  return encodeWorkout({ id, at: Date.now() - ago, sec: minutes * 60, avgHr: 140, energy: minutes * 2, effortByMin: Array(minutes).fill(zone), demo: false });
}
const link = c => '/' + c.slice(c.indexOf('#')); // the watch shows a link to the public site
// Someone who has played before: one old workout, so nothing is shown for newcomers.
const played = more => ({ 'pulsepal-pet': Object.assign(Game.newSave(), { feed: [{ t: '', kind: 'Workout', min: 30, hr: 140, e: 40, at: Date.now() - 48 * HOUR }], bonus: { first: true, days: [], weeks: [], caps: [] } }, more) });
const CLEMENTI = { lat: 1.31505, lng: 103.76524 }; // at the station
const station = Leaders.leadersNear(CLEMENTI.lat, CLEMENTI.lng)[0];

app('a workout link says when to tap Scanned on the watch', async open => {
  const page = await open({ store: played(), path: link(code()) });
  assert.equal(await page.shown('#gain'), true);
  assert.equal(await page.shown('#g-watch'), true);
  assert.equal(await page.text('#g-watch'), 'Saved on your phone. Now tap “Scanned” on your watch.');
  assert.equal(await page.eval(() => location.hash), '');
});

app('walking keeps the leader list still: an open list stays open and a tap is never lost', async open => {
  const page = await open({ store: played(), geo: CLEMENTI });
  await page.tab('battle');
  await page.click('#loc-btn');
  await page.waitFor(() => /Clementi/.test(document.querySelector('#loc-note').innerText));
  // Mark the row and the pins, take a few steps, and look whether they are still the same ones.
  await page.eval(() => { window.row = document.querySelector('#leaders .bot'); window.pin = document.querySelector('#map .pin'); window.dist = document.querySelector('#leaders').innerText; });
  const lift = await page.press(`#leaders button[data-leader="${station.id}"]`);
  for (let i = 1; i <= 3; i++) { await page.geo({ lat: CLEMENTI.lat + i * 0.0002, lng: CLEMENTI.lng }); await new Promise(r => setTimeout(r, 150)); }
  await page.waitFor(() => document.querySelector('#leaders').innerText !== window.dist);
  assert.deepEqual(await page.eval(() => [window.row.isConnected, window.pin.isConnected]), [true, true]);
  await lift();
  assert.equal((await page.save()).challenge.id, station.id, 'the tap counted');
});

app('losing the signal underground keeps your place; only a refusal goes back to the sample area', async open => {
  const page = await open({ store: played(), geo: CLEMENTI });
  await page.tab('battle');
  await page.click('#loc-btn');
  await page.waitFor(() => /Clementi/.test(document.querySelector('#loc-note').innerText));
  await page.geo(null);
  await page.waitFor(() => /No GPS signal/.test(document.querySelector('#loc-note').innerText));
  assert.match(await page.text('#loc-note'), /Clementi/);
  assert.doesNotMatch(await page.text('#loc-note'), /Sample area/);
  // It picks up again by itself, at the next station.
  await page.geo({ lat: 1.3331, lng: 103.7423 });
  await page.waitFor(() => /Jurong East/.test(document.querySelector('#loc-note').innerText));
  assert.doesNotMatch(await page.text('#loc-note'), /No GPS signal/);
});

app('refusing the location shows the sample area and says so', async open => {
  const page = await open({ store: played(), geo: false });
  await page.tab('battle');
  await page.click('#loc-btn');
  await page.waitFor(() => /Location is off/.test(document.querySelector('#toast').innerText));
  assert.match(await page.text('#loc-note'), /Sample area/);
  assert.equal(await page.eval(() => document.querySelector('#loc-btn').disabled), false);
});

app('test tools show only on your own computer or network, never on the public site', async open => {
  const home = await open({ path: '/?test=1' });
  assert.equal(await home.shown('.tools'), true);
  const live = await open({ path: '/?test=1', host: 'fitmon.example' });
  assert.equal(await live.shown('.tools'), false);
  await live.tab('battle');
  assert.equal(await live.shown('label.here'), false);
});

app('a workout that cannot settle the challenge says why', async open => {
  const now = Date.now(), challenge = { id: station.id, name: 'Aki', pet: 'kumo', tier: 1, reward: 25, since: now - 30 * MIN, record: { effortByMin: Array(12).fill(1) } };
  const page = await open({ store: played({ challenge }), path: link(code({ ago: 2 * HOUR, zone: 4 })) });
  assert.match(await page.text('#g-list'), /started before you tapped Challenge/);
  assert.ok((await page.save()).challenge);
});

app('every screen opens without errors, in both languages', async open => {
  for (const lang of ['en-US', 'zh-CN']) {
    const page = await open({ lang, store: played() });
    for (const v of ['home', 'train', 'summon', 'battle', 'team']) { await page.tab(v); assert.equal(await page.shown('#v-' + v), true); }
    if (lang === 'zh-CN') assert.match(await page.text('.tabs'), /主页/);
  }
});

app('everything fits on a small phone, in both languages', async open => {
  const owned = Object.assign(Game.newSave().owned, { yue: { rank: 3, sta: 18, pow: 16, spd: 15 }, duri: { rank: 5, sta: 18, pow: 16, spd: 15 } });
  const partner = Object.keys(owned).sort((a, b) => Game.look(b).name.length - Game.look(a).name.length)[0];
  Object.values(owned).forEach(o => { o.rank = 3; });
  for (const lang of ['en-US', 'zh-CN']) {
    const page = await open({ lang, width: 360, height: 640, store: played({ energy: 14500, tickets: 2, owned, partner, gacha: { pity: 3, shards: 1235, history: [] } }) });
    const spills = sel => page.eval(s => [...document.querySelectorAll(s)].filter(el => el.scrollWidth > el.clientWidth).map(el => el.id || el.className), sel);
    assert.deepEqual(await spills('.coin'), [], lang);
    await page.tab('summon');
    assert.deepEqual(await spills('#pull1, #pull10'), [], lang);
    await page.click('#pull1');
    await page.waitFor(() => !document.querySelector('#reveal').hidden);
    await page.click('#r-ok'); // fails when it's scrolled out of sight behind something
    assert.equal(await page.eval(() => document.querySelector('#reveal').hidden), true);
    await page.tab('team');
    const gap = await page.eval(() => { const r = s => document.querySelector('.mate.on ' + s).getBoundingClientRect(); return r('.rank').left - r('.badge').right; });
    assert.ok(gap >= 0, `${lang}: the badges overlap by ${-gap}px`);
  }
});

app('the buttons under a new pet are in sight without scrolling', async open => {
  const page = await open({ width: 360, height: 640, store: played({ tickets: 1 }) });
  await page.tab('summon');
  await page.click('#pull1');
  await page.waitFor(() => !document.querySelector('#reveal').hidden);
  const seen = await page.eval(() => { const box = document.querySelector('#reveal .reveal').getBoundingClientRect(), b = document.querySelector('#r-ok').getBoundingClientRect(); return b.bottom <= box.bottom && b.bottom <= innerHeight; });
  assert.equal(seen, true);
});

app('a challenge whose time is up can be started again, after a second tap', async open => {
  const now = Date.now(), L = station;
  const challenge = { id: L.id, name: L.name, pet: L.pet, tier: L.tier, reward: L.reward, since: now - 5 * HOUR, record: { effortByMin: L.record.effortByMin }, lat: L.lat, lng: L.lng, title: L.title, region: L.region, country: L.country };
  const page = await open({ store: played({ challenge }), geo: CLEMENTI });
  await page.tab('battle');
  await page.click('#loc-btn');
  await page.waitFor(() => /Clementi/.test(document.querySelector('#loc-note').innerText));
  assert.match(await page.text('#challenge'), /time is up/);
  const btn = `#leaders button[data-leader="${L.id}"]`;
  await page.click(btn);
  assert.match(await page.text('#toast'), /time is up/i);
  assert.equal((await page.save()).challenge.since, challenge.since, 'a workout from that time may still be on the watch');
  await page.click(btn);
  assert.ok((await page.save()).challenge.since >= now);
});

app('region and country leaders show only where their stations do', async open => {
  const far = await open({ store: played(), geo: { lat: 1.4300, lng: 103.7100 } }); // Singapore, but no station near
  await far.tab('battle');
  assert.ok(await far.eval(() => document.querySelectorAll('#big-leaders .bot').length) > 0, 'the sample area has them');
  await far.click('#loc-btn');
  await far.waitFor(() => /Following/.test(document.querySelector('#loc-btn').innerText) && !/Sample/.test(document.querySelector('#loc-note').innerText));
  assert.equal(await far.eval(() => document.querySelectorAll('#big-leaders .bot').length), 0);
  // Beijing without an answer from the station server: it says so, and doesn't ask again at every step.
  const page = await open({ store: played(), geo: { lat: 39.9087, lng: 116.3975 } });
  await page.tab('battle');
  await page.click('#loc-btn');
  await page.waitFor(() => /stations here couldn’t be loaded/.test(document.querySelector('#loc-note').innerText));
  assert.equal(await page.eval(() => document.querySelectorAll('#big-leaders .bot').length), 0);
  for (let i = 1; i <= 4; i++) { await page.geo({ lat: 39.9087 + i * 0.0002, lng: 116.3975 }); await new Promise(r => setTimeout(r, 200)); }
  assert.equal(page.asked.filter(x => /overpass/.test(x)).length, 1);
  // Elsewhere there is nothing to say about it.
  await page.geo({ lat: 1.4300, lng: 103.7100 });
  await page.waitFor(() => !/couldn’t be loaded/.test(document.querySelector('#loc-note').innerText));
});

app('an equal best is described in words, and every station leader has their own lines', async open => {
  const now = Date.now(), L = station, best = L.record.effortByMin;
  const challenge = { id: L.id, name: L.name, pet: L.pet, tier: L.tier, reward: L.reward, since: now - 30 * MIN, record: { effortByMin: best }, lat: L.lat, lng: L.lng, title: L.title, region: L.region, country: L.country };
  const store = played({ challenge, best: { score: Leaders.bestWindow(best).score, at: now - 72 * HOUR } });
  const page = await open({ store });
  await page.tab('battle');
  assert.doesNotMatch(await page.text('#challenge'), /more than 0/);
  assert.match(await page.text('#challenge'), /ties/);
  await page.goto(link(code({ ago: 20 * MIN, minutes: 15, zone: 5 })));
  await page.click('#g-ok');
  await page.waitFor(() => !document.querySelector('#arena').hidden);
  assert.ok((await page.text('#say')).includes(L.intro.slice(0, 12)), await page.text('#say') + ' / ' + L.intro);
});

app('every dialog title can be read in the dark', async open => {
  const page = await open({ store: played() });
  await page.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  const bare = await page.eval(() => [...document.querySelectorAll('.reveal .head')].filter(h => getComputedStyle(h).backgroundColor === 'rgba(0, 0, 0, 0)').map(h => h.textContent));
  assert.deepEqual(bare, []); // the text is dark, so it needs its light strip
});

app('practice in the sample area says what it is, and gives way to the real challenge', async open => {
  const L = Leaders.leadersNear(1.2966, 103.7764)[0];
  const page = await open({ store: played(), geo: { lat: L.lat, lng: L.lng } });
  await page.tab('battle');
  const btn = `#leaders button[data-leader="${L.id}"]`;
  assert.equal(await page.text(btn), 'Practice');
  await page.click(btn);
  assert.equal((await page.save()).challenge.practice, true);
  assert.match(await page.text('#challenge'), /Practice/);
  assert.doesNotMatch(await page.text('#challenge'), /you take the area|\+\d+ energy/);
  assert.doesNotMatch(await page.text('#toast'), /Challenge on/);
  await page.click('#loc-btn');
  await page.waitFor(s => (document.querySelector(s) || {}).innerText === 'Challenge', 5000, btn);
  await page.click(btn);
  assert.ok(!(await page.save()).challenge.practice, 'one tap: practice is nothing to lose');
  assert.match(await page.text('#challenge'), /you take the area/);
});

app('a challenge that runs out while you look at it frees its leader', async open => {
  const L = station, challenge = { id: L.id, name: L.name, pet: L.pet, tier: L.tier, reward: L.reward, since: Date.now() - 3 * HOUR + 4000, record: { effortByMin: L.record.effortByMin }, lat: L.lat, lng: L.lng, title: L.title, region: L.region, country: L.country };
  const page = await open({ store: played({ challenge }), geo: CLEMENTI, before: () => { const real = window.setInterval; window.setInterval = (fn, ms) => { if (ms === 30000) window.halfMinute = fn; return real(fn, ms); }; } });
  await page.tab('battle');
  await page.click('#loc-btn');
  await page.waitFor(() => /Clementi/.test(document.querySelector('#loc-note').innerText));
  const btn = `#leaders button[data-leader="${L.id}"]`;
  assert.equal(await page.shown(btn), false);
  await page.waitFor(() => { window.halfMinute(); return /time is up/.test(document.querySelector('#challenge').innerText); }, 8000);
  assert.equal(await page.shown(btn), true);
});

app('a result settled elsewhere is not called saved', async open => {
  const owned = Game.newSave().owned;
  Object.values(owned).forEach(o => Object.assign(o, { sta: 60, pow: 60, spd: 60 }));
  const page = await open({ store: played({ owned }) });
  await page.tab('battle');
  await page.click('button[data-fight="0"]');
  await page.eval(() => { window.realSet = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'pulsepal-pet') throw new Error('full'); return window.realSet.call(this, k, v); }; });
  await page.click('#a-skip');
  await page.waitFor(() => document.querySelector('#a-again').innerText === 'Save result');
  await page.eval(() => { // another tab opened meanwhile and counted the open fight as a loss
    Storage.prototype.setItem = window.realSet;
    const s = JSON.parse(localStorage.getItem('pulsepal-pet')); s.battle.active = null; s.battle.losses++; localStorage.setItem('pulsepal-pet', JSON.stringify(s));
  });
  await page.click('#a-again');
  assert.match(await page.text('#toast'), /opened in another tab/);
});

// ---- online play ----
const count = (page, sql) => page.api.env.DB.raw.prepare(sql).get().n;

app('nothing goes online before you say so, and no map loads before you open it', async open => {
  const page = await open({ path: link(code()) });
  await page.click('#w-start');
  await page.click('#g-ok');
  for (const v of ['train', 'summon', 'team', 'home']) await page.tab(v);
  assert.deepEqual(page.asked, []);
  await page.tab('battle');
  await page.waitFor(() => document.querySelectorAll('#map .pin').length > 0);
  assert.deepEqual(page.api.calls, []);
  assert.match(await page.text('#ld-online'), /Play online\?/);
});

app('joining gives you a picked name and shows real leaders', async open => {
  const api = newApi(), first = await open({ api, store: played() });
  await first.tab('battle');
  await first.click('#ld-join');
  await first.waitFor(() => /Playing online as [A-Z][a-z]+ [A-Z][a-z]+ \d\d/.test(document.querySelector('#ld-online').innerText));
  assert.equal(count(first, 'SELECT COUNT(*) AS n FROM players'), 1);
  const before = await first.text('#ld-online b');
  await first.click('#ld-name');
  await first.waitFor(old => document.querySelector('#ld-online b').innerText !== old, 5000, before);
  assert.equal(await first.shown('#ld-join'), false);
});

// Every message shown at the bottom from now on, also the ones another one replaced.
const listen = page => page.eval(() => { window.toasts = []; new MutationObserver(() => window.toasts.push(document.querySelector('#toast').innerText)).observe(document.querySelector('#toast'), { childList: true, characterData: true, subtree: true }); });
const said = page => page.eval(() => new Promise(ok => setTimeout(() => ok(window.toasts.join('\n')), 50)));

app('areas from offline play that the server never saw go away with a word about it', async open => {
  const page = await open({ store: played({ areas: { [station.id]: { at: 1, effortByMin: Array(10).fill(5) } } }) });
  await listen(page);
  await page.tab('battle');
  await page.click('#ld-join');
  await page.waitFor(() => /Playing online as/.test(document.querySelector('#ld-online').innerText));
  await page.waitFor(() => localStorage.getItem('fitmon-online') === '1');
  assert.match(await said(page), /carry over/);
  assert.deepEqual((await page.save()).areas, {});
});

app('an area won before joining counts online once you join', async open => {
  const now = Date.now(), L = station;
  const challenge = { id: L.id, name: L.name, pet: L.pet, tier: L.tier, reward: L.reward, since: now - 30 * MIN, record: { effortByMin: L.record.effortByMin }, lat: L.lat, lng: L.lng, title: L.title, region: L.region, country: L.country };
  const page = await open({ store: played({ challenge }), path: link(code({ ago: 20 * MIN, minutes: 15, zone: 5 })) });
  await page.click('#g-ok');
  await page.click('#a-skip');
  await page.click('#a-back');
  assert.ok((await page.save()).areas[L.id], 'you lead it on this phone');
  assert.match(await page.text('#toast'), /Join online play/);
  assert.deepEqual(page.api.calls, []);
  await listen(page);
  await page.tab('battle');
  await page.click('#ld-join');
  await page.waitFor(() => /Playing online as/.test(document.querySelector('#ld-online').innerText));
  await page.waitFor(id => !!PulseApp.state.areas[id] && !JSON.parse(localStorage.getItem('fitmon-claims') || '[]').length && localStorage.getItem('fitmon-online') === '1', 5000, L.id);
  assert.doesNotMatch(await said(page), /carry over/, 'it did carry over');
  assert.equal(count(page, 'SELECT COUNT(*) AS n FROM areas'), 1);
  // Someone else sees that player, by the picked name, in their own language.
  const other = await open({ api: page.api, lang: 'zh-CN', store: played(), geo: CLEMENTI });
  await other.tab('battle');
  await other.click('#ld-join'); await other.click('#loc-btn');
  await other.waitFor(() => /[\u4e00-\u9fff]+ \d\d 玩家/.test(document.querySelector('#leaders').innerText));
});

app('leaving online play asks first, then deletes everything on the server', async open => {
  const page = await open({ store: played() });
  await page.tab('battle');
  await page.click('#ld-join');
  await page.waitFor(() => /Playing online as/.test(document.querySelector('#ld-online').innerText));
  page.answer = false;
  await page.click('#ld-leave');
  assert.equal(page.dialogs.length, 1); assert.equal(count(page, 'SELECT COUNT(*) AS n FROM players'), 1);
  page.answer = true;
  await page.click('#ld-leave');
  await page.waitFor(() => !!document.querySelector('#ld-join'));
  assert.equal(count(page, 'SELECT COUNT(*) AS n FROM players'), 0);
  assert.deepEqual(await page.eval(() => Object.keys(localStorage).filter(k => /^fitmon-/.test(k))), []);
  await page.reload();
  assert.equal(count(page, 'SELECT COUNT(*) AS n FROM players'), 0, 'and it stays that way');
});

app('leaving without a connection says so and keeps the account', async open => {
  const page = await open({ store: played() });
  await page.tab('battle');
  await page.click('#ld-join');
  await page.waitFor(() => /Playing online as/.test(document.querySelector('#ld-online').innerText));
  page.api.down = true;
  await page.click('#ld-leave');
  await page.waitFor(() => /Couldn’t reach/.test(document.querySelector('#toast').innerText));
  assert.equal(await page.shown('#ld-leave'), true);
});

app('an account the server no longer knows can be replaced', async open => {
  const page = await open({ store: played() });
  await page.tab('battle');
  await page.click('#ld-join');
  await page.waitFor(() => /Playing online as/.test(document.querySelector('#ld-online').innerText));
  page.api.env.DB.raw.exec('DELETE FROM players');
  await page.reload();
  await page.tab('battle');
  await page.waitFor(() => /no longer knows this account/.test(document.querySelector('#ld-online').innerText));
  await page.click('#ld-join');
  await page.waitFor(() => /Playing online as/.test(document.querySelector('#ld-online').innerText));
  assert.equal(count(page, 'SELECT COUNT(*) AS n FROM players'), 1);
});

app('replacing an account the server forgot keeps the win that was still waiting', async open => {
  const now = Date.now(), L = station;
  const challenge = { id: L.id, name: L.name, pet: L.pet, tier: L.tier, reward: L.reward, since: now - 30 * MIN, record: { effortByMin: L.record.effortByMin }, lat: L.lat, lng: L.lng, title: L.title, region: L.region, country: L.country };
  const page = await open({ store: played({ challenge }) });
  await goOnline(page);
  await page.waitFor(() => PulseNet.idle());
  page.api.env.DB.raw.exec('DELETE FROM players');
  await page.goto(link(code({ ago: 20 * MIN, minutes: 15, zone: 5 })));
  await page.click('#g-ok'); await page.click('#a-skip'); await page.click('#a-back');
  await page.tab('battle');
  await page.eval(() => { window.dispatchEvent(new Event('online')); });
  await page.waitFor(() => /no longer knows this account/.test(document.querySelector('#ld-online').innerText));
  await page.click('#ld-join');
  await page.waitFor(() => /Playing online as/.test(document.querySelector('#ld-online').innerText));
  await page.waitFor(() => !PulseNet.waiting().length && PulseNet.idle());
  assert.equal(count(page, 'SELECT COUNT(*) AS n FROM areas'), 1);
  assert.ok((await page.save()).areas[L.id]);
});

app('a win the server refuses is not celebrated in the duel', async open => {
  const now = Date.now(), L = station;
  const challenge = { id: L.id, name: L.name, pet: L.pet, tier: L.tier, reward: L.reward, since: now - 30 * MIN, record: { effortByMin: L.record.effortByMin }, lat: L.lat, lng: L.lng, title: L.title, region: L.region, country: L.country };
  const page = await open({ store: played({ challenge }) });
  await goOnline(page);
  await page.waitFor(() => PulseNet.idle());
  const db = page.api.env.DB.raw;
  db.prepare("INSERT INTO players (id, pub, token, name, pet, created, seen) VALUES ('x', 'px', '', '#0.1.42', 'kumo', ?, ?)").run(now, now);
  db.prepare("INSERT INTO areas (id, player, effort, score, at, since, rev) VALUES (?, 'x', '[5,5,5,5,5,5,5,5,5,4]', 49, ?, ?, 1)").run(L.id, now, now);
  await page.goto(link(code({ ago: 20 * MIN, minutes: 15, zone: 4 })));
  await page.waitFor(id => PulseNet.idle() && !PulseApp.state.areas[id], 5000, L.id);
  await page.click('#g-ok');
  await page.click('#a-skip');
  assert.doesNotMatch(await page.text('#say'), /You lead this area/);
  assert.match(await page.text('#say'), /Swift Otter 42 set a higher record/);
});

app('of many lost areas, the newest come first', async open => {
  const page = await open({ store: played() });
  await goOnline(page);
  await page.waitFor(() => PulseNet.idle());
  const db = page.api.env.DB.raw, me = db.prepare('SELECT id FROM players').get().id;
  for (let i = 1; i <= 7; i++) db.prepare("INSERT INTO takes (area, loser, winner_name, score, at) VALUES (?, ?, '', ?, ?)").run(station.id, me, 30 + i, i);
  await page.eval(() => { window.dispatchEvent(new Event('online')); });
  await page.waitFor(() => document.querySelectorAll('#ld-online .lost').length === 5);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#ld-online .lost')].map(x => +/record (\d+)/.exec(x.innerText)[1])), [37, 36, 35, 34, 33]);
  assert.match(await page.text('#toast'), /record 37/);
});

app('losing an area names it, and the player list stays open while the page updates', async open => {
  const api = newApi(), page = await open({ api, store: played(), geo: CLEMENTI });
  await page.tab('battle');
  await page.click('#ld-join');
  await page.waitFor(() => /Playing online as/.test(document.querySelector('#ld-online').innerText));
  const db = api.env.DB.raw, me = db.prepare('SELECT id FROM players').get().id, now = Date.now();
  db.prepare('INSERT INTO takes (area, loser, winner_name, score, at, title) VALUES (?, ?, ?, 40, ?, NULL)').run(station.id, me, '#0.1.42', now);
  db.prepare("INSERT INTO players (id, pub, token, name, pet, created, seen) VALUES ('x', 'px', '', '#0.1.42', 'kumo', ?, ?)").run(now, now);
  db.prepare("INSERT INTO areas (id, player, effort, score, at, since, rev) VALUES (?, 'x', '[4,4,4,4,4,4,4,4,4,4]', 40, ?, ?, 1)").run(station.id, now, now);
  await page.reload();
  await page.tab('battle');
  await page.waitFor(() => /Swift Otter 42 took Clementi from you/.test(document.querySelector('#ld-online').innerText));
  await page.click('#ld-online summary');
  await page.click('#loc-btn');
  await page.waitFor(() => /Swift Otter 42 player/.test(document.querySelector('#leaders').innerText));
  assert.equal(await page.eval(() => document.querySelector('#ld-online details').open), true);
});

// ---- first visit ----
// Records what the page copies instead of touching the real clipboard.
const spyCopy = () => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async s => { window.copied = s; } } }); };

app('a workout link in a new browser explains where the game lives before adding anything', async open => {
  const c = code(), page = await open({ path: link(c), before: spyCopy });
  assert.equal(await page.shown('#welcome'), true);
  assert.match(await page.text('#welcome'), /kept in this browser/);
  assert.deepEqual((await page.save() || { feed: [] }).feed, []);
  // Someone who already plays in another browser takes the workout there.
  await page.click('#w-copy');
  assert.equal(await page.eval(() => window.copied), await page.eval(() => location.href));
  assert.ok((await page.eval(() => window.copied)).endsWith(link(c).slice(1)));
  assert.deepEqual((await page.save() || { feed: [] }).feed, []);
  await page.click('#w-start');
  assert.equal(await page.shown('#welcome'), false);
  assert.equal(await page.shown('#gain'), true);
  assert.equal((await page.save()).feed.length, 1);
  // The next workout goes straight in.
  await page.goto(link(code({ ago: 60 * MIN })) );
  await page.reload();
  assert.equal(await page.shown('#welcome'), false);
});

app('inside another app\'s browser the welcome says to open a real one', async open => {
  const before = () => { Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (Linux; Android 15) Mobile MicroMessenger/8.0.50' }); };
  const page = await open({ path: link(code()), before });
  assert.match(await page.text('#welcome'), /built into another app/);
  assert.match(await page.text('#welcome'), /add this workout/);
  // Opened from the watch's “Get the phone game” code: there is no workout to talk about.
  const plain = await open({ before });
  assert.match(await plain.text('#welcome'), /built into another app/);
  assert.doesNotMatch(await plain.text('#welcome'), /this workout/);
});

app('Home shows a newcomer the first steps until their first workout', async open => {
  const page = await open();
  assert.equal(await page.shown('#welcome'), false);
  assert.match(await page.text('#start'), /Get the watch app/);
  assert.match(await page.eval(() => document.querySelector('#s-watch').href), /^https:\/\//);
  await page.click('#s-summon');
  assert.equal(await page.shown('#v-summon'), true);
  const old = await open({ store: played() });
  assert.equal(await old.shown('#start'), false);
});

// ---- backup ----
app('a backup code moves the whole game to another browser', async open => {
  const api = newApi(), a = await open({ api, store: played({ energy: 777 }), before: spyCopy });
  await a.tab('battle');
  await a.click('#ld-join');
  await a.waitFor(() => /Playing online as/.test(document.querySelector('#ld-online').innerText));
  const name = await a.text('#ld-online b');
  await a.tab('home');
  await a.click('#m-backup summary');
  await a.click('#bk-copy');
  await a.waitFor(() => !!window.copied);
  const backup = await a.eval(() => window.copied);

  const b = await open({ api, lang: 'zh-CN' });
  await b.click('#m-backup summary');
  await b.type('#bk-in', '  ' + backup.slice(0, 40) + '\n' + backup.slice(40) + ' ');
  b.answer = false;
  await b.click('#bk-load');
  assert.equal(b.dialogs.length, 1);
  assert.equal((await b.save() || { energy: 240 }).energy, 240, 'nothing changes without a yes');
  b.answer = true;
  await b.click('#bk-load');
  await b.waitFor(() => /已恢复/.test(document.querySelector('#toast').innerText));
  assert.equal((await b.save()).energy, 777);
  await b.tab('battle');
  assert.equal(await b.shown('#ld-leave'), true, 'still online');
  assert.equal(count(b, 'SELECT COUNT(*) AS n FROM players'), 1, 'as the same player');
  const zh = await b.text('#ld-online b');
  assert.equal(zh.slice(-2), name.slice(-2)); assert.match(zh, /[\u4e00-\u9fff]/);
});

app('a backup can be a file, and a damaged one changes nothing', async open => {
  const page = await open({ store: played({ energy: 321 }) });
  await page.click('#m-backup summary');
  await page.type('#bk-in', 'hello');
  await page.click('#bk-load');
  assert.match(await page.text('#toast'), /isn’t a FitMon backup/);
  const good = await page.eval(() => PulseBackup.make({ save: Object.assign({}, PulseApp.state, { energy: 654 }), online: null, at: Date.now() }));
  await page.type('#bk-in', good.slice(0, -9));
  await page.click('#bk-load');
  assert.match(await page.text('#toast'), /incomplete/);
  assert.equal((await page.save() || { energy: 321 }).energy, 321);
  const file = join(browser.dir, 'backup.txt');
  writeFileSync(file, good);
  await page.choose('#bk-pick', file);
  await page.waitFor(() => /Your game is back/.test(document.querySelector('#toast').innerText));
  assert.equal((await page.save()).energy, 654);
});

app('text inside a backup is only ever shown as text', async open => {
  const bad = '<img src=x onerror="window.hacked=1">';
  const save = Object.assign(Game.newSave(), {
    feed: [{ t: bad, kind: bad, min: 30, hr: 140, e: 4 }], daily: { day: bad, done: 1, streak: 2, last: bad },
    challenge: { id: station.id, name: bad, pet: 'kumo', tier: 1, reward: 25, since: Date.now() - 30 * MIN, title: bad, record: { effortByMin: Array(12).fill(1), from: bad, title: bad } },
    areas: { S_n5: { at: 1, effortByMin: Array(10).fill(3), from: bad, title: bad } }
  });
  const online = { player: { id: 'a'.repeat(16), token: 'b'.repeat(64), pub: bad, name: bad, ok: 1 }, claims: [{ area: bad, code: bad, since: Date.now() }], seen: bad };
  const page = await open({ store: played() });
  await page.click('#m-backup summary');
  await page.type('#bk-in', await page.eval(b => PulseBackup.make(b), { save, online, at: Date.now() }));
  await page.click('#bk-load');
  await page.waitFor(() => /Your game is back/.test(document.querySelector('#toast').innerText));
  assert.match(await page.text('#feed'), /<img/);
  for (const v of ['train', 'summon', 'battle', 'team', 'home']) {
    await page.tab(v);
    assert.deepEqual(await page.eval(() => [document.querySelectorAll('img[src="x"]').length, window.hacked === undefined]), [0, true], v);
  }
});

// ---- two tabs ----
// Another tab opens FitMon: this one hears about it, or only finds out at its next action.
const otherTab = (page, told) => page.eval(told => {
  localStorage.setItem('pulsepal-tab', 'other');
  if (told) window.dispatchEvent(new StorageEvent('storage', { key: 'pulsepal-tab', newValue: 'other' }));
}, told);

app('a paused tab says so on top of everything, also during a fight', async open => {
  const page = await open({ store: played() });
  await page.tab('battle');
  await page.click('button[data-fight="0"]');
  await page.click('#a-skip');
  await page.waitFor(() => !document.querySelector('#a-end').hidden);
  await otherTab(page);
  await page.click('#a-again');
  assert.doesNotMatch(await page.text('#toast'), /previous bot/);
  await page.click('#away-btn'); // fails when something covers it
  assert.equal(await page.shown('#away'), false);
});

app('a paused tab gives no wrong reasons', async open => {
  for (const [v, sel] of [['train', '#drills button[data-k]'], ['summon', '#pull1']]) {
    const page = await open({ store: played({ energy: 5000 }) });
    await page.tab(v);
    await otherTab(page);
    await page.click(sel);
    assert.equal(await page.shown('#away'), true);
    assert.doesNotMatch(await page.text('#toast'), /energy/);
  }
});

app('a paused tab leaves online news to the tab that plays', async open => {
  const page = await open({ store: played() });
  await page.tab('battle');
  await page.click('#ld-join');
  await page.waitFor(() => /Playing online as/.test(document.querySelector('#ld-online').innerText));
  await page.waitFor(() => localStorage.getItem('fitmon-online') === '1');
  await otherTab(page, true);
  const before = page.api.calls.length;
  await page.eval(() => { window.dispatchEvent(new Event('online')); });
  await new Promise(r => setTimeout(r, 300));
  assert.equal(page.api.calls.length, before);
  await page.click('#away-btn');
  await page.eval(() => { window.dispatchEvent(new Event('online')); });
  await page.waitFor(() => true);
  for (let i = 0; i < 50 && page.api.calls.length === before; i++) await new Promise(r => setTimeout(r, 40));
  assert.ok(page.api.calls.length > before, 'it asks again once you play here');
});

app('a win added while the last one is still being sent goes out too', async open => {
  const page = await open({ store: played() });
  await page.tab('battle');
  await page.click('#ld-join');
  await page.waitFor(() => /Playing online as/.test(document.querySelector('#ld-online').innerText));
  const left = await page.eval(async () => {
    const out = [];
    for (let steps = 0; steps < 14; steps++) {
      PulseNet.flush();
      for (let i = 0; i < steps; i++) await Promise.resolve();
      await PulseNet.claim({ area: 'S_CC24', code: 'nonsense' + steps, since: Date.now() });
      out.push(PulseNet.waiting().length);
    }
    return out;
  });
  assert.deepEqual(left, Array(14).fill(0));
});

// ---- the public site ----
app('the privacy page reads in both languages and leads back', async open => {
  const page = await open({ store: played() });
  assert.match(await page.eval(() => document.querySelector('#more a[href="privacy.html"]').innerText), /Privacy/);
  for (const [lang, words, not] of [['en', /What FitMon stores/, /燃燃兽会保存/], ['zh', /燃燃兽会保存/, /What FitMon stores/]]) {
    await page.eval(l => localStorage.setItem('pulsepal-lang', l), lang);
    await page.cdp('Page.navigate', { url: page.origin + '/privacy.html' });
    await page.waitFor(() => document.readyState === 'complete' && /privacy/.test(location.pathname));
    const text = await page.text('body');
    assert.match(text, words); assert.doesNotMatch(text, not);
    assert.equal(await page.eval(() => document.querySelector('a.back').getAttribute('href')), './');
  }
});

app('once opened, the public site also opens without a connection, and updates itself', async open => {
  const site = browser.site;
  try {
    site.version = 'one'; site.files['/config.js'] = "window.FITMON_API = ''; window.BUILD = 1;";
    const page = await open({ host: 'fitmon.example', store: played() });
    await page.waitFor(() => navigator.serviceWorker.ready.then(r => !!r.active && r.active.state === 'activated'), 10000);
    site.down = true;
    await page.reload();
    assert.equal(await page.shown('#v-home'), true);
    assert.equal(await page.eval(() => document.fonts.load('800 20px Nunito').then(f => f.length > 0)), true);
    // A new version is fetched as a whole in the background and used from the next opening on.
    site.down = false; site.version = 'two'; site.files['/config.js'] = "window.FITMON_API = ''; window.BUILD = 2;";
    await page.reload();
    await page.waitFor(() => caches.keys().then(k => k.length === 1 && /two/.test(k[0])), 10000);
    site.down = true;
    await page.reload();
    assert.equal(await page.eval(() => window.BUILD), 2);
  } finally { site.down = false; site.version = 'test'; site.files = {}; }
});

app('the local copy never installs the offline cache', async open => {
  const page = await open();
  await new Promise(r => setTimeout(r, 300));
  assert.equal(await page.eval(() => navigator.serviceWorker.getRegistrations().then(r => r.length)), 0);
});

// ---- accounts: consent, switching, leaving ----
const goOnline = async page => {
  await page.tab('battle');
  await page.click('#ld-join');
  await page.waitFor(() => /Playing online as/.test(document.querySelector('#ld-online').innerText));
};
// Holds the next call to this path until the returned function is called.
function hold(api, path) {
  const real = api.fetch;
  let go, reached;
  const gate = new Promise(ok => { go = ok; }), here = new Promise(ok => { reached = ok; });
  api.fetch = async (...a) => { if (new URL(a[1]).pathname === path) { api.fetch = real; reached(); await gate; } return real(...a); };
  return { go, here };
}

app('an account made by the version before 1.0 stays quiet until its owner says yes', async open => {
  const maker = await open({ store: played() });
  await goOnline(maker);
  const acc = await maker.eval(() => { const p = JSON.parse(localStorage.getItem('fitmon-player')); delete p.ok; return p; });
  const store = played({ areas: { [station.id]: { at: 1, effortByMin: Array(10).fill(5) } } });
  const yes = await open({ api: maker.api, store: { ...store, 'fitmon-player': acc } });
  const before = maker.api.calls.length;
  await yes.tab('battle');
  await new Promise(r => setTimeout(r, 300));
  assert.equal(maker.api.calls.length, before, 'nothing was sent');
  assert.match(await yes.text('#ld-online'), /earlier version/);
  await yes.click('#ld-join');
  await yes.waitFor(() => /Playing online as/.test(document.querySelector('#ld-online').innerText));
  assert.equal(count(maker, 'SELECT COUNT(*) AS n FROM players'), 1, 'the same account');
  const no = await open({ api: maker.api, store: { ...store, 'fitmon-player': acc } });
  await no.tab('battle');
  await no.click('#ld-leave');
  await no.waitFor(() => !localStorage.getItem('fitmon-player') && /Play online\?/.test(document.querySelector('#ld-online').innerText));
  assert.equal(count(maker, 'SELECT COUNT(*) AS n FROM players'), 0);
});

app('a slow Leave deletes the account it was tapped for, never one restored meanwhile', async open => {
  const api = newApi(), b = await open({ api, store: played() });
  await goOnline(b);
  const backup = await b.eval(() => PulseBackup.make({ save: PulseApp.state, online: PulseNet.backup(), at: Date.now() }));
  const a = await open({ api, store: played() });
  await goOnline(a);
  await a.waitFor(() => localStorage.getItem('fitmon-online') === '1');
  const ids = await Promise.all([a, b].map(p => p.eval(() => JSON.parse(localStorage.getItem('fitmon-player')).id)));
  const me = hold(api, '/api/me');
  await a.eval(() => { PulseNet.sync({ pet: 'mochi' }).catch(() => {}); });
  await me.here;
  await a.click('#ld-leave');
  await a.tab('home');
  await a.click('#m-backup summary');
  await a.type('#bk-in', backup);
  await a.click('#bk-load');
  await a.waitFor(() => /Your game is back/.test(document.querySelector('#toast').innerText));
  me.go();
  await a.waitFor(() => PulseNet.idle());
  assert.deepEqual(api.env.DB.raw.prepare('SELECT id FROM players').all().map(x => x.id), [ids[1]]);
  assert.equal(await a.eval(() => JSON.parse(localStorage.getItem('fitmon-player')).id), ids[1]);
  await a.tab('battle');
  await a.waitFor(() => /Playing online as/.test(document.querySelector('#ld-online').innerText));
});

app('a backup with an account replaces what this phone knew about the last one', async open => {
  const api = newApi(), b = await open({ api, store: played() });
  await goOnline(b);
  await b.waitFor(() => PulseNet.idle());
  const backup = await b.eval(() => { // from before 1.0: made without asking
    const online = PulseNet.backup(); delete online.player.ok;
    return PulseBackup.make({ save: PulseApp.state, online, at: Date.now() });
  });
  const db = api.env.DB.raw, idB = db.prepare('SELECT id FROM players').get().id;
  const a = await open({ api, store: played() });
  await goOnline(a);
  await a.waitFor(() => PulseNet.idle());
  const idA = await a.eval(() => JSON.parse(localStorage.getItem('fitmon-player')).id);
  db.prepare("INSERT INTO takes (area, loser, winner_name, score, at) VALUES (?, ?, '', 40, 1)").run(station.id, idA);
  await a.eval(() => { window.dispatchEvent(new Event('online')); });
  await a.waitFor(() => /took Clementi/.test(document.querySelector('#ld-online').innerText));
  db.prepare('DELETE FROM players WHERE id = ?').run(idA);
  await a.eval(() => { window.dispatchEvent(new Event('online')); });
  await a.waitFor(() => /no longer knows this account/.test(document.querySelector('#ld-online').innerText));
  await a.tab('home');
  await a.click('#m-backup summary');
  await a.type('#bk-in', backup);
  await a.click('#bk-load');
  await a.waitFor(() => /Your game is back/.test(document.querySelector('#toast').innerText));
  await a.tab('battle');
  assert.match(await a.text('#ld-online'), /earlier version/);
  await a.click('#ld-join');
  await a.waitFor(() => /Playing online as/.test(document.querySelector('#ld-online').innerText));
  assert.deepEqual(db.prepare('SELECT id FROM players').all().map(x => x.id), [idB]);
  assert.doesNotMatch(await a.text('#ld-online'), /took Clementi/);
});

app('a restore that cannot store everything changes nothing', async open => {
  const api = newApi(), b = await open({ api, store: played({ energy: 777 }) });
  await goOnline(b);
  const backup = await b.eval(() => PulseBackup.make({ save: PulseApp.state, online: PulseNet.backup(), at: Date.now() }));
  const a = await open({ api, store: played({ energy: 111 }) });
  await goOnline(a);
  const acc = await a.eval(() => localStorage.getItem('fitmon-player'));
  await a.eval(id => {
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k === 'fitmon-player' && !v.includes(id)) throw new Error('full'); return real.call(this, k, v); };
  }, JSON.parse(acc).id);
  await a.tab('home');
  await a.click('#m-backup summary');
  await a.type('#bk-in', backup);
  await a.click('#bk-load');
  await a.waitFor(() => /nothing changed/.test(document.querySelector('#toast').innerText));
  assert.equal((await a.save()).energy, 111);
  assert.equal(await a.eval(() => localStorage.getItem('fitmon-player')), acc);
});

app('a win waiting for you to join moves with the backup', async open => {
  const now = Date.now(), L = station;
  const challenge = { id: L.id, name: L.name, pet: L.pet, tier: L.tier, reward: L.reward, since: now - 30 * MIN, record: { effortByMin: L.record.effortByMin }, lat: L.lat, lng: L.lng, title: L.title, region: L.region, country: L.country };
  const a = await open({ store: played({ challenge }), path: link(code({ ago: 20 * MIN, minutes: 15, zone: 5 })), before: spyCopy });
  await a.click('#g-ok'); await a.click('#a-skip'); await a.click('#a-back');
  await a.click('#m-backup summary');
  await a.click('#bk-copy');
  await a.waitFor(() => !!window.copied);
  const b = await open();
  await b.click('#m-backup summary');
  await b.type('#bk-in', await a.eval(() => window.copied));
  await b.click('#bk-load');
  await b.waitFor(() => /Your game is back/.test(document.querySelector('#toast').innerText));
  await goOnline(b);
  await b.waitFor(() => !PulseNet.waiting().length && PulseNet.idle());
  assert.equal(count(b, 'SELECT COUNT(*) AS n FROM areas'), 1);
  assert.ok((await b.save()).areas[L.id]);
});

app('news about lost areas is not lost when the connection drops halfway', async open => {
  const page = await open({ store: played() });
  await goOnline(page);
  await page.waitFor(() => PulseNet.idle());
  const db = page.api.env.DB.raw, me = db.prepare('SELECT id FROM players').get().id;
  for (let i = 0; i < 21; i++) db.prepare("INSERT INTO takes (area, loser, winner_name, score, at) VALUES (?, ?, '', 40, 1)").run(station.id, me);
  const real = page.api.fetch;
  let calls = 0;
  page.api.fetch = (...a) => (/\/api\/me/.test(a[1]) && ++calls === 2 ? null : real(...a));
  assert.equal(await page.eval(() => PulseNet.sync({}).then(() => 'ok', () => 'failed')), 'failed');
  await page.reload();
  await page.tab('battle');
  await page.waitFor(() => /Another player took Clementi/.test(document.querySelector('#ld-online').innerText));
  await page.waitFor(() => PulseNet.idle());
  assert.equal(await page.eval(() => JSON.parse(localStorage.getItem('fitmon-lost-seen'))), 21);
});

app('news about a lost area waits when another tab takes over just before it arrives', async open => {
  const page = await open({ store: played() });
  await goOnline(page);
  await page.waitFor(() => PulseNet.idle());
  const db = page.api.env.DB.raw, me = db.prepare('SELECT id FROM players').get().id;
  db.prepare("INSERT INTO takes (area, loser, winner_name, score, at) VALUES (?, ?, '', 40, 1)").run(station.id, me);
  const answer = hold(page.api, '/api/me');
  await page.eval(() => { window.dispatchEvent(new Event('online')); });
  await answer.here;
  await otherTab(page); // this tab hasn't heard about it yet
  answer.go();
  await page.waitFor(() => !document.querySelector('#away').hidden && PulseNet.idle());
  assert.equal(await page.eval(() => JSON.parse(localStorage.getItem('fitmon-lost-seen') || '0')), 0);
  await page.click('#away-btn');
  await page.eval(() => { window.dispatchEvent(new Event('online')); });
  await page.waitFor(() => /took Clementi/.test(document.querySelector('#ld-online').innerText));
});

// ---- the published files ----
app('a half-updated site is never kept for offline play, and index.html opens offline too', async open => {
  const site = browser.site;
  try {
    site.version = 'one'; site.files['/config.js'] = "window.FITMON_API = ''; window.BUILD = 1;"; site.stale = '/config.js';
    const page = await open({ host: 'fitmon.example', store: played() });
    await new Promise(r => setTimeout(r, 1500));
    assert.equal(await page.eval(() => navigator.serviceWorker.getRegistration().then(r => !!(r && r.active))), false, 'a file that is not the published one stops it');
    site.stale = '';
    await page.reload();
    await page.waitFor(() => navigator.serviceWorker.ready.then(r => r.active.state === 'activated'), 10000);
    site.down = true;
    await page.goto('/index.html');
    assert.equal(await page.shown('#v-home'), true);
  } finally { site.down = false; site.stale = ''; site.version = 'test'; site.files = {}; }
});
