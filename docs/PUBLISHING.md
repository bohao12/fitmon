# Publishing FitMon

## Before the first release

1. **Decide on the web address.** The watch app has it built in (`SYNC_URL` in `watch/src/common/rules.js`). Changing it later needs a watch update from every player, and saves stay behind on the old address (players move them with Backup). `github.io` and `workers.dev` can be slow or blocked in mainland China. If you use your own domain: change `SYNC_URL`, `phone/config.js`, `ALLOWED_ORIGINS` in `wrangler.toml`, the address in the watch texts (`sync.gameOld`), the links in `phone/index.html` and `docs/listing/TEXT.md`.
2. **Test the release package on a real watch.** Virtual watches have no heart-rate sensor. Check: heart rate appears; the phone reads the QR code; leave a workout with the crown, open FitMon again and continue; close FitMon after a workout and see whether the watch restarts (it does on Xiaomi's 5.0 test image); 20 minutes of recording; whether a notification or a call over the workout page keeps counting, and gives the screen back.
3. **Replace the watch screenshots** in `docs/listing/watch/` with ones from that watch, then run `node art/render-listing.mjs`. The current ones are real screens from a virtual watch with a simulated heart rate.

## The signing key

The key is kept outside this repository and must never be committed. Watches only accept updates signed with the same key, so keep a backup in a safe place. To build, copy `private.pem` and `certificate.pem` into `watch/sign/release/` (git ignores `watch/sign`).

```
cd watch
npm install
npm run release        # dist/com.pulsepal.watch.release.<version>.rpk
```

A watch that has a debug build may need it uninstalled first. Send its waiting workouts to the phone before that.

For every update raise `versionName` and `versionCode` in `watch/src/manifest.json` (and `version` in `watch/package.json`), and write what changed.

## Order of a release

The phone app needs the new server, and the watch links to the phone app, so:

1. `npm test`
2. Server: `npm run db:upgrade` (only once, for the database from before 1.0), `npm run db:init`, then `npm run deploy:api`
3. Phone: push to `main`. This publishes `phone/` at once.
4. GitHub release with the `.rpk` attached, so "Get the watch app" in the game leads somewhere.
5. The stores below.

## Where

| Place | What goes there | Good to know |
|---|---|---|
| **AstroBox** | the watch app | Best fit: players install from it. Goes in through [CreatorConsole](https://github.com/AstralSightStudios/AstroBoxCreatorConsole), which opens a pull request that people review. Needs an AstroBox and a GitHub account. Release-signed package only, 3:2 cover under 600 KB, at least 3 tags, and **only watches you have really tested**. |
| **BandBBS 米坛** | the watch app | Forum with an area for watch apps. Needs an account. Its terms are for personal, non-commercial use. Read the area's own posting rules first; we haven't seen them. |
| **GitHub Releases** | the watch app | Free, and the link other places can point to. |
| **itch.io** | a page for the game | Reaches players outside China. Offer the `.rpk` as a download and link to the phone game instead of embedding it: inside itch.io's frame the game would keep a second, separate save, and camera and location may not work. Fill in the AI disclosure. |
| Xiaomi's own watch store | the watch app | [Xiaomi's page](https://iot.mi.com/vela/quickapp/zh/guide/publish/) only says to contact their staff about a cooperation. Later, if at all. |
| TapTap | | Its public pages don't say whether one person can list a web game. Not now. |
| Reddit, Bilibili, Xiaohongshu, Coolapk | a post or short video | For telling people, not for hosting. Check each community's rule on self-promotion. |

Texts are in `docs/listing/TEXT.md`, pictures in `docs/listing/`.

## Running it

- `npm run players`: who leads the most areas. `npm run player:remove -- <id> --yes` removes a cheater.
- Known limits: the QR code can be forged by anyone who reads the source, and outside Singapore the server can't check that a station exists. Limits per player, one area per workout and the removal tool keep it in bounds; a record is not proof of exercise.
- `wrangler rollback` brings back the previous server version. For the phone app, revert the commit and push.
