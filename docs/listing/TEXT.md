# Store texts

Name: **FitMon** (the name on the watch), Chinese subtitle 燃燃兽. Type: quick app. Price: free. Version 1.0.0, versionCode 11.
Resource id = package name: `com.pulsepal.watch`.

## 简介（AstroBox、米坛）

戴着手表运动，攒能量，养一队像素伙伴。

FitMon（燃燃兽）是一款运动养成小游戏。点「开始运动」，手表会按你的心率区间累计能量，心率越高，伙伴跑得越快。运动结束后，用手机相机扫一下手表上的二维码，能量就到了手机上的网页游戏里：召唤和训练伙伴，和训练师对战，或者去地铁站挑战区域霸主。

- 手表只记录运动，不联网、不需要配对；对战和养成都在手机网页里，不用另装 App
- 当天第一次达标运动送一颗扭蛋（满 10 分钟，且最好 10 分钟的努力值达到 10）
- 中途退出也不丢：10 分钟内可以继续，超过会自动保存
- 召唤只用运动攒的能量，没有任何付费内容；概率在游戏里公示：★ 70%、★★ 25%、★★★ 5%
- 联机是可选的，不加入就不上传任何数据，随时可以退出并删除

需要手表支持二维码组件（Vela API 2 以上）。运动时屏幕保持常亮，否则系统会停止计时，点「结束」后恢复。心率来自手表系统，仅供娱乐，不是医疗数据；身体不适请停止运动，运动前有疑问请咨询医生。

标签：运动、养成、像素、心率、游戏

外部链接：手机端 https://bohao12.github.io/fitmon/ ，隐私说明 https://bohao12.github.io/fitmon/privacy.html ，反馈 https://github.com/bohao12/fitmon/issues

## 更新日志 1.0.0

首个正式版：记录真实心率、中断后继续运动、每日扭蛋、扫码传到手机、中英文。

## Notes for the reviewer (pull request text)

- 屏幕常亮只在运动页开启：系统熄屏后快应用停止计时，点「结束」立即恢复。
- 二维码是核心功能：把本次运动传到手机网页。第一次运动前，它只打开手机端网页。
- 不易发现的功能：点伙伴会欢呼；点能量条可以查看待传的运动；点爱心会重新寻找心率。
- 联机排行为可选功能，需在手机端主动加入；昵称由服务器随机生成，没有用户输入的内容；可随时删除账号。
- 每日扭蛋和召唤不涉及付费，概率公示在「召唤」页。
- 像素图和界面在 AI 辅助下制作；封面由 `art/render-listing.mjs` 用游戏素材排版，不是 AI 生成的图片。
- 字体：Fusion Pixel 与 Noto Sans SC，均为 OFL 授权。

## English (GitHub release, itch.io, Reddit)

Work out with your watch, raise a team of pixel pets.

FitMon is a free fitness game for Xiaomi watches that run Vela quick apps. Start a workout and your watch turns heart-rate zones into energy. When you're done, scan the QR code on the watch with your phone's camera: the energy lands in a browser game where you summon and train pets, battle trainers and challenge the leader of your metro station.

- The watch only records. No pairing, no phone app to install, no account.
- Leave mid-workout and you can go on within 10 minutes; after that it is saved by itself.
- Nothing to buy. Summons cost energy from exercise and the odds are shown in the game.
- Online leaderboards are opt-in, with a random name, and you can delete everything at any time.

Not a medical device. The heart rate comes from the watch and is for fun only. Stop if you feel unwell.

Made with the help of AI tools. (itch.io asks for this in its AI disclosure field.)
