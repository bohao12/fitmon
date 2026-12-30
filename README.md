# FitMon 燃燃兽

![Work out with your watch, raise a team of pixel pets](phone/og.png)

Exercise with your watch on to earn energy. On the phone you spend that energy on summon capsules (new pets) or on training your partner's stats, then battle bot trainers (semi-auto: you fire the skill). Your pet runs on the watch while you work out. Every map area near you has a leader: challenge them, then beat their workout record with a fresh workout to take the area. All battles are on the phone; the watch keeps you company and records workouts.

Play: https://bohao12.github.io/fitmon/. Releasing: `docs/PUBLISHING.md`. History and plans: `docs/ROADMAP.md`. Tests: `npm test` (the phone screens run in your installed Chrome or Edge).

## Folders

- `art/`: the pets as 32×32 pixel art, built in code. `pet.js` holds the six species and every animation (idle, run, cheer on the watch; attack, hit, faint in phone battles). `node render-pet.js` writes the watch frames (`watch/src/common/pet/`, 200 px = exactly 5×), the icons and `art/out/pet-preview.png`, and copies `pet.js` into `phone/`. `node render-sheet.js` draws the design sheet (`out/pet-sheet.png`). The retired soft style is in `pet-soft.js`; earlier tries (anime girl `character.js`, pixel girl `bust.js`) are kept for reference.
- `watch/`: the Vela quick app. Home (your pet idles; tap it to cheer), Workout (it runs faster as your heart rate climbs, energy counts up), Summary, the daily capsule and the QR code page. Pure rules are in `src/common/rules.js`, saving in `src/common/game.js`.
- `phone/`: the phone app (open `index.html` through any local web server). Rules are plain modules with tests: `gacha.js` (summons, pity, duplicates, shards), `battle.js` (semi-auto battle, pet skills in `SKILLS`, the bot ladder, every balance number in `TUNE`), `leaders.js` (area leaders on a map grid, best-10-minute effort and the workout duel; uses Leaflet + OpenStreetMap), `game.js` (save data and every action), `battle-lines.js` (dialogue). `app.js` draws the screens. Workouts arrive from the watch by QR code (`sync.js`); generated leaders hold every area no real player has taken.
- `server/`: the multiplayer API, its database and the tool to remove a cheater.

## Build and install the watch app

```
cd watch
npm install
npm run build
```

The debug package lands in `watch/dist/`. Install it with AstroBox. For a release package see `docs/PUBLISHING.md`.

## Run it on your phone

The phone app is static files. On the same Wi-Fi as your PC:

```
python -m http.server 8765 --bind 0.0.0.0 --directory phone
```

Then open `http://<your PC's IP>:8765` on the phone. Add `?test=1` (for example `http://<your PC's IP>:8765/?test=1`) to show the test tools: sample workouts (energy only, no bonuses or records) and “pretend I'm there” for leaders. Over plain http, the browser blocks location and the live camera: the map stays on the sample area and scanning uses **Use a photo**. For the live camera and real location, put the `phone` folder on any https static host (Cloudflare Pages, Netlify, GitHub Pages).

## Online: where everything runs

Nothing runs on your own computer.

- **Phone app**: https://bohao12.github.io/fitmon/ (GitHub Pages). Every push to `main` runs the tests and publishes `phone/` (`.github/workflows/pages.yml`).
- **Multiplayer API**: https://fitmon-api.fitmon.workers.dev (Cloudflare Worker `server/api.mjs` + D1 database `fitmon`, free tier). It stores which real player leads each area; areas nobody has taken keep their generated leader. Settings: `wrangler.toml`. The phone finds it through `phone/config.js` (empty there = offline game).
- **Watch**: its QR code is a link to the phone app (`SYNC_URL` in `watch/src/common/rules.js`), so any phone camera or WeChat opens FitMon with the workout added.

Updating the API (needs `npx wrangler login` once):

```
npm install
npm test
npm run deploy:api        # server/api.mjs
npm run db:init           # only after changing server/schema.sql (CREATE IF NOT EXISTS)
npm run dev:api           # local copy on http://localhost:8787 (npm run db:local first)
```

Free-tier limits that matter: D1 allows 100,000 row writes and 5 million row reads a day; the API keeps reads write-free and limits requests per player and per address. `*.workers.dev` and `*.github.io` can be slow or blocked in mainland China; a custom domain (with ICP filing for hosting in China) fixes that later.

## Watch to phone: QR code

After a workout, tap **To phone** on the watch summary (or tap the energy row on the watch's Home). On the phone, tap **Scan watch QR**, then tap **Scanned** on the watch. The same workout never pays twice. Details: `docs/ROADMAP.md`, iteration 1c.

## Things to check on the real watch

- **Heart rate:** the workout screen reads it with `@service.health`, the same call the Xiaomi sample uses. The sample doesn't show what the data looks like, so the code takes the first number between 30 and 230. If no reading arrives within 8 s, the screen says so. Tap the heart to look for the heart rate again.
- **Screen:** it stays on during a workout and goes back to normal at Finish.
- **Energy rules:** max heart rate is 220 minus your age, which the watch asks at the first Start (change it on Home). One minute earns 0.5 in warm-up (50–60%), 1 in zone 2, 2 in zone 3 and 3 in zones 4–5, counted from real elapsed time. A workout under a minute or without any heart rate isn't kept.
- **Saved workouts:** they're kept on the watch in storage key `state` (every workout still waiting for the phone, up to 100, plus the last 50 sent or demo ones, with seconds per zone and effort per minute). Each is marked `synced` once you tap **Scanned**. Check that a 100-workout state still saves on the real watch.
- **QR code:** the `<qrcode>` component needs Vela API level 2. Check that the code shows and that the phone reads it from about 15–25 cm.

## Languages

- **Phone**: English and Simplified Chinese (`phone/i18n.js`). Chinese is the default on phones set to Chinese; the 中/EN button in the header switches and remembers the choice. The English sentence is the key, so untranslated text falls back to English.
- **Watch**: `watch/src/i18n/defaults.json` (English) and `zh-CN.json`, picked by the watch's system language. Pages read them through `common/text.js` (`tr()`), which falls back to English. Check on a real watch that `$t` works.
