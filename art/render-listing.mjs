// Draws the store pictures from real screenshots and the game's own pets. Run from pulsepal/: node art/render-listing.mjs
//   docs/listing/icon-192.png     square icon
//   docs/listing/cover.png        1200x800 (AstroBox: exactly 3:2, under 600 KB)
//   docs/listing/preview-*.png    1080x1440 previews
//   phone/og.png                  1200x630 link preview
// Watch screenshots (docs/listing/watch) are taken by hand; replace them with ones from a real watch and run this again.
// Phone screenshots (docs/listing/phone) are taken here. Fonts: Fusion Pixel (OFL, art/fonts) and Noto Sans SC (OFL).
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { launch } from '../phone/test/browser.mjs';

const require = createRequire(import.meta.url), Game = require('../phone/game.js'), Gacha = require('../phone/gacha.js');
const { ROSTER } = require('../phone/pet.js');
const dir = new URL('../docs/listing/', import.meta.url), at = f => new URL(f, dir).pathname.slice(process.platform === 'win32' ? 1 : 0);
const data = (f, type) => `data:${type};base64,` + readFileSync(f).toString('base64');
const png = f => data(at(f), 'image/png'), sleep = ms => new Promise(ok => setTimeout(ok, ms));
mkdirSync(at('phone/'), { recursive: true });

const b = await launch();
if (!b) throw new Error('No Chrome or Edge found');

// ---- the phone game, a few weeks in ----
const day = 864e5, now = Date.now(), owned = {};
for (const p of ROSTER) owned[p.id] = Object.assign({}, Gacha.baseStats(p.id), { rank: 1 });
Object.assign(owned.mochi, { sta: 24, pow: 21, spd: 26, rank: 2 });
const feed = [[0.2, 32, 141, 58], [1.1, 25, 136, 41], [3.2, 40, 138, 66], [5, 21, 149, 47]].map(([d, min, hr, e]) => ({ t: '', kind: 'Workout', min, hr, e, at: now - d * day }));
const save = Object.assign(Game.newSave(), { owned, partner: 'mochi', energy: 520, tickets: 1, feed, bonus: { first: true, days: [], weeks: [], caps: [] }, battle: { cleared: 3, wins: 9, losses: 4, active: null } });
const shotFont = "document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '*{font-family:\"M PLUS Rounded 1c\",\"Noto Sans SC\",sans-serif !important}'; document.head.append(s); })";
const phone = await b.open({ lang: 'zh-CN', store: { 'pulsepal-pet': save }, scale: 2, before: `() => { ${shotFont} }` });
await sleep(600); await phone.shot(at('phone/home.png'));
await phone.tab('team'); await sleep(400); await phone.shot(at('phone/team.png'));
await phone.tab('summon'); await sleep(400); await phone.shot(at('phone/summon.png'));
await phone.tab('battle'); await phone.click('button[data-fight="3"]'); await sleep(2600); await phone.shot(at('phone/battle.png'));

// ---- the pictures ----
const page = await b.open({});
await page.cdp('Emulation.setTouchEmulationEnabled', { enabled: false });
const CSS = `
@font-face{font-family:Pixel;src:url(${data(at('../../art/fonts/FusionPixel12-zh_hans.woff2'), 'font/woff2')})}
*{box-sizing:border-box;margin:0;padding:0}
body{overflow:hidden;background:#fff4ee;color:#4a2f3a;font-family:"Noto Sans SC",sans-serif}
.pic{position:relative;overflow:hidden;background:#fff4ee}
.px{font-family:Pixel;font-weight:400;-webkit-font-smoothing:none}
.sky{position:absolute;inset:0;background:linear-gradient(#ffd9e1 0 34%,#ffe6dc 34% 62%,#fff4ee 62%)}
.ground{position:absolute;left:0;right:0;bottom:0;background:#8fd6a8;border-top:12px solid #4a2f3a}
.ground:before{content:"";position:absolute;left:0;right:0;top:0;height:18px;background:#b5e8c3}
.pet{position:absolute}.pet svg{display:block;width:100%;height:100%;shape-rendering:crispEdges}
.watch{position:absolute;border-radius:50%;background:#2a1d2b;box-shadow:0 0 0 6px #4a2f3a,0 22px 0 -4px #4a2f3a22}
.watch i{position:absolute;left:28%;right:28%;height:46%;background:#ff7d9c;border:6px solid #4a2f3a;z-index:-1}
.watch i.t{bottom:88%;border-radius:18px 18px 0 0}.watch i.b{top:88%;border-radius:0 0 18px 18px}
.watch img{position:absolute;inset:5%;width:90%;height:90%;border-radius:50%}
.phone{position:absolute;border-radius:52px;background:#2a1d2b;padding:16px;box-shadow:0 0 0 6px #4a2f3a}
.phone img{display:block;width:100%;height:100%;object-fit:cover;object-position:top;border-radius:38px}
`;
async function picture(file, w, h, html, pets) {
  await page.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await page.eval((css, html, pets) => {
    window.petNo = window.petNo || 0;
    if (!window.kit) { window.kit = true; document.head.querySelectorAll('style,link[rel=stylesheet],meta[name=viewport]').forEach(x => x.remove()); const s = document.createElement('style'); s.textContent = css; document.head.append(s); }
    document.body.className = ''; document.body.innerHTML = html;
    const P = window.PulsePet;
    pets.forEach(([id, x, y, size, move, frame]) => {
      const d = document.createElement('div'); d.className = 'pet';
      d.style.cssText = `left:${x}px;top:${y}px;width:${size}px;height:${size}px`;
      d.innerHTML = P.drawPet(P.makeAnim(move || 'idle')[frame || 0], P.ROSTER.find(p => p.id === id), 'k' + (++window.petNo));
      document.querySelector('.pic').append(d);
    });
  }, CSS, html, pets || []);
  await page.eval(() => Promise.all([document.fonts.load('48px Pixel', '燃'), document.fonts.load('900 48px "Noto Sans SC"', '燃'), ...[...document.images].map(i => i.decode())]).then(() => 1));
  await sleep(120);
  await page.shot(file);
  console.log(file);
}
const watch = (img, x, y, d) => `<div style="position:absolute;left:${x}px;top:${y}px;width:${d}px;height:${d}px;z-index:1"><div class="watch" style="inset:0"><img src="${png('watch/' + img + '.png')}"></div><div class="watch" style="inset:0;background:none;box-shadow:none;z-index:-1"><i class="t"></i><i class="b"></i></div></div>`;
const phoneBox = (img, x, y, w) => `<div class="phone" style="left:${x}px;top:${y}px;width:${w}px;height:${Math.round((w - 32) * 844 / 390) + 32}px"><img src="${png('phone/' + img + '.png')}"></div>`;

await picture(at('cover.png'), 1200, 800, `<div class="pic" style="width:1200px;height:800px"><div class="sky"></div>
  <div class="ground" style="height:150px"></div>
  <div class="px" style="position:absolute;left:72px;top:104px;font-size:168px;line-height:180px">燃燃兽</div>
  <div class="px" style="position:absolute;left:76px;top:292px;font-size:72px;line-height:80px;color:#e0476c">FitMon</div>
  <div style="position:absolute;left:78px;top:396px;font-size:36px;font-weight:700;line-height:52px">戴表运动攒能量<br>养一队像素伙伴</div>
  ${watch('workout', 730, 150, 400)}</div>`,
  [['kitsu', 60, 500, 192], ['kumo', 248, 506, 192], ['luna', 436, 500, 192], ['taro', 1000, 560, 192]]);

await picture(at('../../phone/og.png'), 1200, 630, `<div class="pic" style="width:1200px;height:630px"><div class="sky"></div>
  <div class="ground" style="height:120px"></div>
  <div class="px" style="position:absolute;left:72px;top:70px;font-size:144px;line-height:150px">FitMon</div>
  <div class="px" style="position:absolute;left:76px;top:226px;font-size:60px;line-height:66px;color:#e0476c">燃燃兽</div>
  <div style="position:absolute;left:78px;top:308px;font-size:32px;font-weight:700;line-height:46px">Work out with your watch,<br>raise a team of pixel pets</div>
  ${watch('workout', 760, 100, 340)}</div>`,
  [['kitsu', 60, 412, 128], ['kumo', 200, 414, 128], ['luna', 340, 412, 128], ['taro', 480, 414, 128]]);

const preview = (n, bg, title, sub, inner, pets) => picture(at(`preview-${n}.png`), 1080, 1440, `<div class="pic" style="width:1080px;height:1440px;background:${bg}">
  <div class="px" style="position:absolute;left:0;right:0;top:92px;text-align:center;font-size:96px;line-height:104px">${title}</div>
  <div style="position:absolute;left:80px;right:80px;top:218px;text-align:center;font-size:36px;font-weight:600;line-height:52px;color:#6b4a57">${sub}</div>${inner}</div>`, pets);
await preview(1, '#ffd9e1', '戴表运动', '心率越高，伙伴跑得越快，能量攒得越多', watch('workout', 210, 560, 660));
await preview(2, '#ffe9b8', '每日扭蛋', '当天第一次达标运动，送一颗扭蛋', watch('summary', 90, 440, 480) + watch('capsule', 510, 860, 480));
await preview(3, '#cfeedb', '扫码传到手机', '不用配对，不用登录，扫一下就到账', watch('send', 50, 640, 540) + phoneBox('home', 620, 400, 410));
await preview(4, '#d9e4ff', '养成与对战', '训练属性、收集 14 只伙伴，在手机上对战', `<div style="position:absolute;left:0;top:0;width:1080px;height:1440px;transform:rotate(-90deg);transform-origin:310px 625px">${phoneBox('battle', 84, 400, 450)}</div>` + phoneBox('team', 300, 880, 480));
copyFileSync(new URL('../phone/icon.png', import.meta.url), at('icon-192.png'));
await b.close();
