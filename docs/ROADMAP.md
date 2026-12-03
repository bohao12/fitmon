# PulsePal roadmap

Exercise with the watch on → earn energy from heart-rate zones → spend it on the phone to summon pets, train them and battle.
**The watch only keeps you company and records workouts. Every battle happens on the phone.**
The prototype is throwaway: it exists to find the fun before a production build.

## Who does what

| Role | Model | Used for |
|---|---|---|
| Lead | Claude Opus | game design, architecture, core code, final calls |
| Reviewer | GPT-6.2 Sol | bug hunt + ideas after each iteration |
| Tester | Claude Sonnet | runs written test checklists (unit tests, phone in a browser, watch build) and reports |
| Fast helper | Gemini Hydrogen | bulk, mechanical jobs: content lines, art variants, doc lookups (needs the Google account verified in Antigravity) |

## Iteration 1: every key function, playable end to end (done)

**Watch**
- Fix the review bugs: demo energy counted as real, lost/overlapping saves, double Start, HR parsing picking the wrong number, timer drift losing energy, rounding losing energy, summary animating while hidden.
- Energy is counted from real elapsed time per zone; fractions carry over between workouts.
- Each workout stores seconds per zone (what the server will need to check it).

**Phone**
- Split into tested modules: `gacha.js` (pulls, odds, pity, duplicates, shards), `battle.js` (auto battle), `game.js` (save data and every action), `app.js` (screens).
- **Summon**: single and 10× pulls, odds shown from the same table the roll uses, ★★★ guaranteed by pull 40, 10× guarantees a ★★ or better, duplicates rank a pet up (+1 all stats, up to rank 5) and give shards, shard shop to pick a pet, pull history.
- **Battle**: a ladder of 6 bot trainers for practice. The pets fight on their own; you watch (2×/4× speed and skip). First win against each bot gives a little energy.
- **Skills**: every pet has one passive and one active skill; rarer pets have stronger ones (at equal stats a 3-star beats a 2-star about 2 in 3 times).
- **Leaders on the map**: leaders stand at fixed spots on the real map around you (same spots for everyone, from a ~1 km grid). Replaced in 1b by the workout-record challenge. A test switch pretends you're there.
- Every purchase (training, summons, shop) saves the cost and the reward together before any animation plays.

**Done when** unit tests pass, the phone app plays through train → summon → battle without errors, and the watch app builds.

## Iteration 1b: area leaders by workout, daily training, semi-auto battles (done)

- **Area leaders** (user's design): every ~1 km map area has a leader who defends it with **one uploaded workout**. To take it you go within 150 m, tap **Challenge**, then do a **fresh workout within 3 hours**. Your best 10 minutes of effort (zone 1 = 1 … zone 5 = 5 per minute) must beat their record. The phone plays it as a pet duel, one round per minute. Win → you lead the area and your workout becomes the record; pet stats don't count. A tie stays with the leader. Generated leaders stand in until the server exists.
- **Watch**: records effort minute by minute (`effortByMin`) for leader challenges. Still no fighting on the watch.
- **Daily training**: the first 3 drills each day give +2 instead of +1; training on consecutive days builds a streak.
- **Semi-auto bot battles**: pets fight on their own with their trained stats; you tap the Skill button when the meter is full (or switch on Auto). Leaving mid-fight counts as a loss.
- **Battle screen**: wide stage with the two pets facing each other (turned sideways when the phone is upright), lunges, hops, dashes, projectiles, per-skill effects, heal sparkles and screen shake.
- **Pets**: 32×32 pixel art (soft style retired). Each species has its own body shape (pear bunny, loaf cat, wide bear, slim fox, tall-egg dragon, teardrop star-cat) and one signature detail.

## Iteration 1c: QR code sync, no server (this one)

- **Watch**: after a workout, **To phone** on the summary shows the workout as a QR code (Vela `<qrcode>`, API level 2+). Tap the energy row on Home to show any workouts still waiting. **Scanned** marks it sent and lowers the energy waiting on the watch.
- **Phone**: **Scan watch QR** uses the live camera (needs https or localhost) or **Use a photo** (works on plain http too). jsQR is bundled in `phone/vendor/` and loads only when scanning. Format and checks: `phone/sync.js` and `encodeWorkout` in `watch/src/common/rules.js`.
- A scanned workout pays once (same id every time), demo workouts pay nothing and never settle a challenge, and a fresh one settles an open leader challenge.
- Optional: set `SYNC_URL` in `rules.js` to the phone app's https address. Then the code is a link, and the phone's normal camera or WeChat scanner opens the app with the workout.
- Limits: one-way only, and the format is readable, so codes can be forged. The check only catches misreads and casual edits. Leaders need the server.
- Interconnect (automatic watch ↔ phone) needs a native Android app with the same package and signature, plus Xiaomi's Wear SDK, which is partner-only for now.

## Iteration 2: real sync

- Small server (accounts, device pairing code shown on the watch, workout upload with ids, acknowledgements).
- Server becomes the source of truth for energy, pets and battles; the watch keeps a queue until acknowledged.
- Phone partner and stats flow down to the watch (partner shown on the watch, partner Power boosts leader damage).
- Check `system.fetch` HTTPS on the real watch first.

**Economy to tune with real workouts** (from the GPT review): at zone-3 rates a single summon is ~50 min of exercise and a 10× is ~7.5 h. Ideas: a free summon ticket after the first 30-minute workout, a daily first-workout bonus, and checking the 10× price once real weekly energy is known.

## Iteration 3: anti-cheat and fairness

- Server recomputes energy from per-zone seconds; plausibility checks (HR vs time, max zone time per day, duplicates).
- Per-day energy cap per zone so long idle-high HR can't farm.

## Art direction

- **32×32 pixel art**, chosen by the user (2026-12-04) after comparing it with the soft vector style. `art/pet.js` builds each pet from shapes snapped to a pixel grid, adds 3-tone shading and a 1 px outline, and places the faces pixel by pixel. Canvas 40×40 (pet grid at 4,6), so the watch draws it at exactly 5× (200 px). All moves are whole pixels.
- The retired soft style is kept in `art/pet-soft.js` for reference.
- Pixel frames are ~3 KB each on the watch (82 KB for Mochi's 30 frames, was 365 KB), so all six pets fit on the watch easily.
- To hand-edit: open any PNG from `art/out` in Aseprite, LibreSprite, Pixelorama or Piskel.

## Iteration 4: more pets on the watch, more life

- Per-pet frame sets on the watch (pixel frames are ~82 KB per pet, so all six fit). Check frame decode memory on the real watch.
- Weekly goal (3 workout days → cosmetic), streaks, pet moods.

## Later

- Server-side area leaders: the record workout is uploaded and checked (anti-cheat), and losing your area sends a notification.
- Player-vs-player fights.
