# FitMon roadmap

Exercise with the watch on → earn energy from heart-rate zones → spend it on the phone to summon pets, train them and battle.
**The watch only keeps you company and records workouts. Every battle happens on the phone.**

## Who does what

| Role | Model | Used for |
|---|---|---|
| Lead | Claude Opus | game design, architecture, core code, final calls |
| Reviewer | GPT-6.2 Astra (was Sol) | bug hunt + ideas after each iteration |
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

## Iteration 1c: QR code sync, no server (done)

- **Watch**: after a workout, **To phone** on the summary shows the workout as a QR code (Vela `<qrcode>`, API level 2+). Tap the energy row on Home to show any workouts still waiting. **Scanned** marks it sent and lowers the energy waiting on the watch.
- **Phone**: **Scan watch QR** uses the live camera (needs https or localhost) or **Use a photo** (works on plain http too). jsQR is bundled in `phone/vendor/` and loads only when scanning. Format and checks: `phone/sync.js` and `encodeWorkout` in `watch/src/common/rules.js`.
- A scanned workout pays once (same id every time), demo workouts pay nothing and never settle a challenge, and a fresh one settles an open leader challenge.
- Optional: set `SYNC_URL` in `rules.js` to the phone app's https address. Then the code is a link, and the phone's normal camera or WeChat scanner opens the app with the workout.
- Limits: one-way only, and the format is readable, so codes can be forged. The check only catches misreads and casual edits. Leaders need the server.
- Interconnect (automatic watch ↔ phone) needs a native Android app with the same package and signature, plus Xiaomi's Wear SDK, which is partner-only for now.

## Iteration 1d: audit fixes and reasons to exercise (done)

From GPT-6.2 Astra's audit (2026-12-11). All 8 confirmed bugs and the likely ones are fixed, with tests.

**Never lose a workout**
- Phone: the scanner buzzes and says "tap Scanned on your watch" only after the workout is saved (or was already there). A failed save keeps the scanner open and says not to tap Scanned yet.
- Phone: every action (train, summon, shop, battles, challenges, workouts) starts from the latest save and is undone if the browser won't save, so a second tab or a full storage can't erase or fake progress.
- Phone: old QR codes can't pay twice, even after their id is forgotten (`seenFloor`).
- Watch: workouts waiting for the phone are never dropped to make room (up to 100; Home warns at 80). A workout that fails to save stays in memory: Summary offers Save again and can still show its QR code. A damaged save is never overwritten unless its backup copy was written.
- Watch: the workout clock only moves forward, so changing the watch's time mid-workout can't add or remove time. A workout left running 12 h finishes by itself (the phone accepts up to 24 h).
- Watch: tapping the heart looks for the heart rate again; only a second tap within 3 s switches to demo (no energy). The Scanned button is replaced by Back when the watch can't show QR codes.

**Fairness and display**
- Leader scores are compared in exact hundredths (30.04 beats 30.00).
- Closing or reloading the page mid-fight counts as a loss on the next launch, like Leave.
- The streak shown drops to 0 after a missed day; day-based text refreshes when you come back to the app.
- Stats stop at 999 (the save limit). "Miss!" is translated.

**Reasons to exercise (the review's top ideas)**
- First real workout (10+ min): a free summon ticket. First workout each day: +10 energy. 3 workout days in a week (Mon–Sun): another free summon. Beating your best 10 minutes: +10 energy.
- After each sync a sheet shows what the workout earned, the bonuses, progress to the next summon, drills now affordable and the weekly goal.
- Home shows this week's goal and what the next workout can earn.
- Leader rows show your best 10 minutes next to their record. In the sample area (no location yet) leaders can be challenged to try it out.
- Bot first wins pay 25–80 (was 10–50), about a drill each.
- Test tools (sample workouts, "pretend I'm there", the challenge's test buttons) show only with `?test=1`. Sample workouts are marked "test" and pay energy only: no tickets, bonuses or records.

**Second review round (Astra, same day)**
- One tab plays at a time: opening FitMon in another tab pauses this one ("Play here" takes it back).
- Each bot fight has an id; only the fight still marked as running can record a result, so one fight never gives a win and a loss.
- Rewards need 10+ minutes (exact seconds from the QR) **and** at least 10 effort in the best 10 minutes, so clock time without a heart rate earns nothing. The watch clock moves at most 60 s per tick.
- Reward days and weeks use one time zone per save (set at the first reward).
- Ids from saves before 1d are kept for good. A workout older than everything the phone remembers is refused with its own message ("can't be added"), not treated as already synced, so the scanner never says to tap Scanned for it.
- The scanner retries a refused code every 3 s on the camera, and at once for a new photo.
- Watch: every workout that fails to save stays in memory, is shown on Home and the sync page, and is written by the next save that works. Summary shows Save again and To phone. Scanned waits until the watch confirms it can show QR codes.
- Daily and weekly rewards only count workouts synced within 2 days.

**Third review round**
- Every save checks which tab owns the game at that moment, not only when the other tab's notice arrives. (localStorage has no transactions, so a gap of microseconds remains; the server in iteration 2 removes it.)
- The watch clock moves at most 5 s per tick, so changing the watch time can't stretch a 9:30 workout past 10 minutes. A heart-rate reading from "the future" (time set back) counts as stale.
- Scanned is offered only once the watch confirms it can show QR codes; if it can't tell, only Back.
- A test sample during a challenge plays a practice duel: no reward, no area, challenge stays open.
- A scan in a paused tab is refused cleanly. Test tools follow `?test=1` on each load. The drill estimate follows the daily doubles and the cap. The reward time zone is fixed by the first reward, not by opening the app.

**Fourth review round (flow audit)**
- Watch: the summary says "Bonus workout!" only when the phone will really pay the bonus (10+ min with a heart rate and enough effort), otherwise it says what bonuses need. Home shows how many workouts wait, not just the energy. Sync shows "{n} to send", and only a real API level 2+ offers QR codes.
- Phone receipt: a short workout says exactly what was missing ("5:00 of 10:00 long", "effort 7 of 10"), and a workout under 10 minutes during a challenge says the challenge is still open.
- Switching to another leader while a challenge is open takes a second tap. Location errors stop the position watch and go back to the sample area.
- Drills show how each one moves your odds against the next bot ("vs Pip: 69% → 81%"); the ladder says its estimate is for Auto. The shard shop shows shards owned / needed.
- Summon: the app is locked during the capsule animation, focus moves to the reveal and back. The 10× reveal shows pet names; "Make partner" warns when the new pet is weaker than your trained partner.
- The challenge card explains the record (like 10 minutes averaging zone X) and how far your best is from it.
- Accessibility: "Use a photo" is a real button, the partner on Home works with Enter/Space, darker text on bright buttons, focus outlines. Level and rank labels are translated.

**Fifth review round (verification)**
- Watch: the summary says "Counts for bonuses!" (only the phone knows if today's bonus is still free) and the hint names the heart-rate zone. Sync counts only workouts really waiting; a sent one reopened from the summary says "Sent before". The QR code appears only after the watch confirms it can show one.
- Phone: a long workout with no heart-rate effort also says the challenge is still open. Drills show +1 when only 1 point is left before the cap.
- The receipt starts the duel directly and a duel waits for an open summon reveal, so they can't overlap. The header is locked during a summon too; focus falls back to the other pull button or the Summon tab.
- "Make partner" compares both pets' Auto odds against the next bot instead of their levels.
- Leader replays say "Close replay" / "Skip to result"; only bot fights say "Forfeit". Stronger contrast on violet buttons and badges.

**Daily capsule on the watch, MRT areas, regions and countries**
- The first bonus-ready workout of the day gives a capsule on the watch: tap to shake and open it. The pet comes from the workout id, and the phone adds the same pet when it scans that code (no pity effect, empty if synced more than 2 days late).
- Areas: each metro station is an area (Singapore's 186 MRT/LRT stations are built in; other cities' stations come from OpenStreetMap once per ~10 km tile and are kept 30 days). Each city splits into Central/North/East/South/West regions, and each country has one leader. A region leader opens after you lead 3 station areas in it, the country leader after you lead 2 regions. Singapore and 23 Chinese cities have regions; elsewhere the 1 km grid is used. Mainland China may block OpenStreetMap: a release there needs a licensed map (AMap, Baidu).
- All pets use one soft curved smile (no lips or tongue).

**Sixth review round**
- The phone forgets the oldest-*started* workout first (not the first scanned), so a late scan of an old workout can't refuse newer unscanned ones.
- A won bot fight that couldn't be saved offers "Save result" instead of turning into a loss on the next open.
- The watch keeps workout time across a paused timer (screen off) up to 10 minutes; heart-rate credit is still capped at 5 s per tick.
- Personal-best bonus pays only for a workout newer than the old record, so scan order doesn't change rewards. Matching a perfect record (50) takes the area.
- A workout link stays in the address when it couldn't be added yet (save failed, another tab playing, watch clock ahead). An unreadable save is copied to `pulsepal-pet-damaged` before a new one starts.

## 1.0: ready for strangers

- **Watch**: real heart rate only (the fake one is gone), asks your age, saves a running workout every 30 s and continues it within 10 minutes, saves an unsaved workout as soon as there is room, layouts for narrow bands.
- **Phone**: first steps for new players, backup and restore, privacy page, works offline, lists and map no longer rebuilt at every GPS step.
- **Online**: off until you join. The server picks random names, leaving deletes everything, 12 area wins a day, unused accounts go after half a year.
- **Audit by Gemini Neon** (24 December 2026): all 14 findings fixed with tests, except that the server still can't check that a station outside Singapore exists (it would need a station database). Two of three unproven ideas were fixed as well (heart rate sent as a list; a win added while the queue empties). Left: in a country with summer time, a workout close to midnight can count for another day on the phone than on the watch.

- **Audit by GPT-6.3 Astra** (30 December 2026): accounts made by the version before 1.0 wait for a yes; Leave, sync and restore are tied to one account; a restore is all or nothing; waiting wins are in the backup; the offline copy checks every file's hash; wins, limits and deletion hold up against races; Continue on the watch never overwrites the paused workout, and failed checkpoints are retried and shown. Accepted: a clock jump adds at most 10 minutes of workout time, and a workout goes on counting under a notification.
- **Second audit by Gemini Neon** (30 December 2026, the code rewritten after Astra): no blockers, 9 findings, all fixed with tests. Among them: ending a short workout could delete a paused one the watch couldn't read; replacing a forgotten account lost the win still waiting; a restore kept notices of the last account.
- **Audit by Gemini Carbon** (30 December 2026, the game, screens and balance): no blockers, 10 findings, all fixed, with tests except for wording and one layout size for wide bands. Among them: bigger energy and shard numbers spilled out of their pills in the header; Kueh and Yue couldn't fire their skill on time without Auto; an expired challenge blocked its leader for a day; region leaders showed where no station area could unlock them. The station server also gets a two-minute rest after a failure instead of a question at every GPS step.
- **Third audit by Gemini Neon** (30 December 2026, thinking level xhigh, code and game): no blockers, 10 findings, all fixed, the ones that change behaviour with tests, except the message when a second tab is open while you scan. Among them: practice in the sample area promised energy and an area; a win the server refused was still celebrated in the duel; two dialog titles were dark on dark; a workout that was sent but never saved still asked to be saved on the watch. Left for later: turning location back on by itself, showing shields and stacks in fights.

### After 1.0: what the balance simulation says

Carbon simulated 1,000 new players per schedule over 14 days (30-minute workouts, 3 or 5 a week):

- **The bot ladder ends in the first week.** Nearly everyone beats all 6 bots (84 to 100 percent of runs); the last one has 49 total stats, a daily trainee passes 50 in about 5 days. After that only area leaders are left as a goal.
- Starting energy and first wins (500) outweigh exercise (about 255 at 3 workouts a week) in the first two weeks.
- Capsules carry the collection (7 to 9 of 14 pets after 14 days). The 10x summon, the 40-summon guarantee and the shard shop are hardly ever reached.
- A new pet starts about 40 stats behind the trained partner, so it stays on the bench.

Best next steps, cheapest first (none built yet):

1. More laps on the bot ladder: the six trainers come back stronger, with a little energy and shards per lap.
2. Catch-up training: drills give more while a pet is behind your best one.
3. A look at any pet's skills before buying it with shards.
4. Your 10 minutes next to the leader's after a duel, minute by minute.
5. Stamps for leading 3 and 5 stations on one metro line.
6. Stations of the 23 Chinese cities built in, so they don't depend on a server that is slow from China.
7. A list of the areas you lead, with how long you have held each.
8. Progress towards the bonuses on the watch's workout page (minutes and effort still missing).
9. Pets from the watch's capsules as your partner on the watch.
10. A shareable pet card, a target-zone buzz on the watch, a relay with three pets, a weekend boss everyone chips at.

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
- Pets (2026-12-12): 64×64 hand-placed pixel art designed by GPT-6.3 Astra (art/astra6): Tri, Boba, Loaf, Snap, Frost, Tang & Pip, each with its own face. Internal ids are unchanged (mochi, kumo, kuma, kitsu, pistachio, luna), so saves and QR codes still work. Watch frames are 192 px (3×), 86 KB for the starter's 36 frames.
- Eight more pets (2026-12-12, art/astra7): Bao, Kueh (★), Sunny, Taro, Ebi, Duri, Kopi (★★) and Yue (★★★), with their own skills (shields, stored strength, damage reflection, speed-ups, lifesteal). Balanced so that at equal stats ★ pets win about 32–43% of fights against the rest, ★★ 49–72% and ★★★ 76–81%.
- To hand-edit: open any PNG from `art/out` in Aseprite, LibreSprite, Pixelorama or Piskel.

## Iteration 4: more pets on the watch, more life

- Per-pet frame sets on the watch (pixel frames are ~82 KB per pet, so all six fit). Check frame decode memory on the real watch.
- Weekly goal (3 workout days → cosmetic), streaks, pet moods.

## Later

- Server-side area leaders: the record workout is uploaded and checked (anti-cheat), and losing your area sends a notification.
- Player-vs-player fights.
