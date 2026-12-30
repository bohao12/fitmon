/*
 * FitMon phone text in English and Chinese (简体中文).
 * The English sentence is its own key, so anything not translated yet still shows in English.
 *   t('Workout synced: +{e} energy', { e: 12 })
 * Static text in index.html is translated by matching whole text nodes (apply()).
 * Game data (pet names, skills, bot and leader lines) is swapped in place at load.
 * Language: saved choice, else the phone's language (zh* -> Chinese). setLang() saves and reloads.
 * Loads after the data modules and before app.js. Browser only (window.PulseI18n).
 */
(function (root) {
  'use strict';
  var KEY = 'pulsepal-lang';
  var lang = 'en';
  try { lang = localStorage.getItem(KEY) || ''; } catch (e) { lang = ''; }
  if (lang !== 'en' && lang !== 'zh') lang = /^zh/i.test(navigator.language || '') ? 'zh' : 'en';

  var ZH = {
    // header, tabs, home
    'Home': '主页', 'Train': '训练', 'Summon': '召唤', 'Battle': '对战', 'Team': '队伍',
    'Tap me': '点我', 'From your watch': '来自手表', 'energy comes from heart-rate zones': '能量来自心率区间',
    'Sync a sample workout': '同步一次示例运动', 'Sample data until the server sync is built.': '服务器同步完成前，这里使用示例数据。',
    'Stats': '属性', 'battle power {n}': '战力 {n}', 'Energy from your workouts': '运动获得的能量', 'Shards from duplicate pets': '重复萌宠换来的碎片',
    '{kind}, {min} min': '{kind} {min} 分钟', '{t} · avg {hr} bpm': '{t} · 平均 {hr} 次/分', 'Run': '跑步', 'Gym': '健身', 'Just now': '刚刚',
    'Today, {time}': '今天 {time}', 'Yesterday, {time}': '昨天 {time}',
    'Workout synced: +{e} energy': '运动已同步：+{e} 能量', 'Workout synced: +{e} energy. Challenge time!': '运动已同步：+{e} 能量。开始挑战！',
    'This workout was already synced': '这次运动已经同步过了',
    'Progress can\'t be saved in this browser': '这个浏览器无法保存进度',
    // stats and training
    'Stamina': '耐力', 'Power': '力量', 'Speed': '速度',
    'Training drills': '训练项目', 'Endurance laps': '耐力跑圈', 'Long, steady effort.': '长时间稳定发力。',
    'Power intervals': '力量间歇', 'Short, hard bursts.': '短时间爆发。', 'Sprint starts': '冲刺起跑', 'Fast feet off the line.': '起跑要快。',
    '+{n} {stat}': '+{n} {stat}',
    'Daily bonus: {n} double drill left': '每日加成：还剩 {n} 次双倍训练', 'Daily bonus: {n} double drills left': '每日加成：还剩 {n} 次双倍训练',
    'Daily bonus done. See you tomorrow!': '今日加成已用完，明天见！',
    'The first {n} drills each day give +2.': '每天前 {n} 次训练 +2。',
    'Streak: {n} day': '连续训练 {n} 天', 'Streak: {n} days': '连续训练 {n} 天', 'Train today to start a streak.': '今天训练，开始连续记录。',
    'Not enough energy. Time to move!': '能量不够啦，去运动吧！',
    '+{n} {stat} for {pet}': '{pet} {stat} +{n}', '+{n} {stat} for {pet} (daily bonus)': '{pet} {stat} +{n}（每日加成）',
    'Stamina raises HP. Power raises damage. Speed lets your pet act sooner, dodge and land critical hits.': '耐力增加生命值，力量增加伤害，速度让萌宠出手更快、更容易闪避和暴击。',
    // summon
    'Spirit capsule': '萌宠扭蛋', '1 pull': '抽 1 次', '10 pulls': '抽 10 次', '{n} of {total} pets': '已收集 {n}/{total}',
    'Your next summon is a ★★★!': '下一次必出 ★★★！', '★★★ guaranteed within {n} summons': '{n} 次内必出 ★★★',
    'Base odds': '基础概率', '{stars} any': '{stars} 合计',
    'A 10× summon always has a ★★ or better: if the first nine are all ★, the tenth is a ★★ (95%) or ★★★ (5%). The ★★★ guarantee comes first. A pet you already have ranks up (+1 to every stat, up to rank 5) and gives shards.':
      '十连必出 ★★ 或以上：前九个都是 ★ 时，第十个为 ★★（95%）或 ★★★（5%）。★★★ 保底优先。已拥有的萌宠会升阶（全属性 +1，最高 5 阶）并给碎片。',
    'Shard shop': '碎片商店', 'pick the pet you want': '挑你想要的萌宠', 'Recent summons': '最近召唤', 'No summons yet': '还没有召唤过',
    'Max rank': '已满阶', 'Rank {a} → {b}': '{a} 阶 → {b} 阶', 'Not in your team yet': '还未拥有', ' · new': ' · 新',
    'New pet!': '新萌宠！', 'Welcome back!': '欢迎回来！', 'Joined your team.': '加入了你的队伍。',
    'Rank up! {pet} is now rank {rank}: +1 to every stat. +{shards} shards.': '升阶！{pet} 升到 {rank} 阶：全属性 +1。碎片 +{shards}。',
    '{pet} is at max rank: +{shards} shards.': '{pet} 已满阶：碎片 +{shards}。',
    '★★★ pulled!': '抽到 ★★★！', '10× summon': '十连召唤', 'NEW': '新', 'RANK UP': '升阶',
    '{n} new pet · +{s} shards': '{n} 只新萌宠 · 碎片 +{s}', '{n} new pets · +{s} shards': '{n} 只新萌宠 · 碎片 +{s}',
    'Nice!': '好耶！', 'Make partner': '设为搭档', 'Not enough shards yet': '碎片还不够', 'Already at max rank': '已经满阶了',
    '{pet} joined your team!': '{pet} 加入了你的队伍！', '{pet} ranked up: +1 to every stat': '{pet} 升阶：全属性 +1',
    // team and skills
    'Your team': '我的队伍', 'Tap a pet to make it your partner. Your partner trains, battles and runs on your watch.': '点一只萌宠设为搭档。搭档会训练、对战，还会在手表上陪你跑步。',
    'Partner': '搭档', 'Summon to unlock': '召唤解锁', 'Skills': '技能', '{pet}\'s skills': '{pet} 的技能', 'Active': '主动', 'Passive': '被动',
    '{pet} {stars} · All three skills work from the start. Rarity only raises starting stats, so training and matchups decide who wins.': '{pet} {stars} · 三个技能一开始就全部可用。稀有度只提高初始属性，训练和对手克制决定胜负。',
    'Signature': '专属',
    '{pet} is your partner now': '{pet} 现在是你的搭档',
    // battle tab
    'Area leaders near you': '附近的区域霸主', 'Use my location': '使用我的位置', 'Following you': '正在跟随你的位置',
    'Test: pretend I\'m there': '测试：假装我在现场', 'Bot ladder': '练习赛',
    'Practice here. Pets fight on their own with their trained stats; you fire the special skill when its meter is full (or switch on Auto). Beat a bot to unlock the next one; the first win gives energy.':
      '在这里练习。萌宠会用训练出的属性自动战斗；技能条满了就点技能（或者打开自动）。打赢一个才能解锁下一个，首胜有能量奖励。',
    'Pets attack on their own with their trained stats. Tap the skill button when the skill meter is full, or turn on Auto. Each first win earns energy and unlocks the next bot.':
      '萌宠会用训练出的属性自动战斗。技能条满了就点技能，或者打开“自动”。每个对手首胜都有能量奖励，并解锁下一个。',
    '{w} W · {l} L': '{w} 胜 · {l} 负', '{a} led · {w} W · {l} L': '占领 {a} · {w} 胜 · {l} 负',
    'Locked': '未解锁', 'Fight': '再战', 'Battle!': '开战！', '{title} · total stats {p}': '{title} · 总属性 {p}', 'win ~{p}': '胜率约 {p}',
    'beaten': '已击败', 'first win +{n} energy': '首胜 +{n} 能量', 'Beat the previous bot first.': '先打赢上一个机器人。',
    'Showing a sample area. Tap “Use my location” to see the leaders around you.': '正在显示示例区域。点“使用我的位置”查看你附近的霸主。',
    'Go within {m} m of a leader, tap Challenge, then beat their workout record.': '走到霸主 {m} 米内，点“挑战”，然后用运动打破他的纪录。',
    'Yours': '你的', 'Waiting': '等待中', 'Challenge': '挑战', 'Practice': '练习', 'Go there': '去那里',
    'You lead this area · your record {s}': '你是这里的霸主 · 你的纪录 {s}', '{title} · {d} · record <b>{s}</b> · +{r}': '{title} · {d} · 纪录 <b>{s}</b> · +{r}',
    'You lead this area. Others must beat your record {s}': '你是这里的霸主。别人要打破你的纪录 {s}',
    'Do a workout now to settle the challenge': '现在去运动来完成挑战',
    '{name} is {d} away. Go there to challenge!': '{name} 在 {d} 外，过去挑战吧！', 'Get within {m} m of {name} to challenge': '走到 {name} {m} 米内才能挑战',
    'New challenge: {name} (the old one is dropped)': '新挑战：{name}（旧挑战已取消）', 'Challenge on! Beat {s} within {h} h': '挑战开始！{h} 小时内打破 {s}',
    'This browser can\'t share location': '这个浏览器无法提供位置', 'Location is off. Showing the sample area.': '定位已关闭，显示示例区域。',
    // challenge card
    'Challenge: {name}': '挑战：{name}', 'Practice: {name}': '练习：{name}', 'Practice started: beat {s}. It wins no extra energy and no area.': '练习开始：打破 {s}。练习没有额外能量，也不会占领区域。',
    'Start a workout with your watch now and see if your best 10 minutes beat <b>{s}</b>. This is practice: it wins no extra energy and no area. For a real challenge, tap “Use my location” and go to a leader.':
      '现在用手表开始运动，看看你的最佳 10 分钟能不能超过 <b>{s}</b>。这是练习：没有额外能量，也不会占领区域。想要真正的挑战，请点“使用我的位置”，再走到霸主那里。', '{h}h {m}m to start': '剩余 {h} 小时 {m} 分', 'time is up': '时间到了',
    'Start a workout with your watch now. If your best 10 minutes beat <b>{s}</b>, you take the area and +{r} energy. Pet stats don\'t count here, only your effort.':
      '现在戴上手表开始运动。你最好的 10 分钟超过 <b>{s}</b>，就能占领这片区域并获得 +{r} 能量。这里不看萌宠属性，只看你的努力。',
    'No new workouts count now. A workout you started in time still counts when it syncs (within a day).': '现在开始的运动不再计入。按时开始的运动在一天内同步仍然有效。',
    'Their best 10 min': '对方最佳 10 分钟', 'Effort per minute: zone 1 = 1 … zone 5 = 5, so 10 minutes in zone 3 scores 30.': '每分钟努力值：1 区 = 1 … 5 区 = 5，所以在 3 区跑 10 分钟得 30 分。',
    'Test: easy workout': '测试：轻松运动', 'Test: hard workout': '测试：高强度运动', 'Give up': '放弃',
    'Challenge cancelled': '挑战已取消', 'Your leader challenge ran out of time': '霸主挑战超时了',
    // arena
    'Leave': '离开', 'Skip': '跳过', 'Back': '返回', 'Rematch': '再来一局', 'Auto': '自动', 'Skill': '技能', 'VS': 'VS',
    'Queued!': '已排队！', 'Tap!': '点我！', 'charging {p}%': '充能 {p}%',
    '{opp}: “{line}”': '{opp}：“{line}”', '{title} · their {pet} knows {skill}': '{title} · 对方的 {pet} 会 {skill}',
    'Best 10 minutes: you {a} vs their record {b}. Each round is one minute of effort.': '最佳 10 分钟：你 {a}，对方纪录 {b}。每回合是一分钟的努力。',
    'Workout duel': '运动对决', 'Minute {n} / {total}': '第 {n} / {total} 分钟', 'Area leader · tier {n}': '区域霸主 · {n} 级',
    '{pet} is stunned and loses a turn!': '{pet} 被晕住了，跳过一回合！', 'You': '你',
    'Your minute {n}:': '你的第 {n} 分钟：', '{name}’s minute {n}:': '{name} 的第 {n} 分钟：', 'effort {e}': '努力值 {e}', ', huge!': '，超猛！',
    'Best 10 minutes: you {a} · {name} {b}': '最佳 10 分钟：你 {a} · {name} {b}',
    'Train every day (or bring a pet whose skills suit this fight) and come back.': '每天坚持训练（或者换一只技能更适合这场的萌宠）再来吧。',
    'First win! +{n} energy.': '首胜！+{n} 能量。', ' Next bot unlocked.': '下一个对手已解锁。', ' Ladder cleared!': '练习赛全部通关！', 'You won.': '你赢了。',
    'You lead this area now! +{n} energy. Your workout is the record to beat.': '你成为这片区域的霸主了！+{n} 能量。你的运动成为新的纪录。',
    'Your best 10 minutes were not enough. Challenge again and push harder.': '你的最佳 10 分钟还差一点。再挑战一次，加把劲！',
    'Victory!': '胜利！', 'Defeat': '失败', 'You win!': '你赢了！', 'You lost.': '你输了。', ' (Time ran out: the higher HP share wins, and you win ties.)': '（时间到：剩余生命比例高的一方获胜，平局算你赢。）',
    'You left the fight: it counts as a loss': '你离开了战斗，算作失败',
    'My record stands. Show me your workout!': '我的纪录还在。让我看看你的运动！', 'My record holds. Train and try again!': '纪录守住了。练好了再来！',
    'Your workout beat mine. The area is yours!': '你的运动赢了我。这片区域归你了！',
    "{owner}'s {pet}": '{owner}的{pet}',
    'Language': '语言',
    // syncing from the watch by QR code
    'Scan watch QR': '扫描手表二维码', 'Add a sample workout (test)': '添加示例运动（测试）',
    // iteration 1d: safe saving, scan confirmation, workout rewards
    'Couldn\'t save on this phone, so nothing changed. Free up space or leave private mode, then try again.': '手机上没能保存，所以什么都没变。请清理空间或退出无痕模式后再试。',
    'test': '测试', 'Test tools (no watch)': '测试工具（没有手表时）',
    'Sample workouts pay real energy so the game can be tried without a watch. They\'re marked “test”.': '示例运动会给真实能量，方便没有手表时试玩，并标记为“测试”。',
    'Your first workout of {m}+ minutes with {e}+ effort earns a free summon!': '第一次满 {m} 分钟、努力值 {e}+ 的运动送一次免费召唤！',
    'Today\'s first workout of {m}+ minutes with {e}+ effort: +{n} bonus energy.': '今天第一次满 {m} 分钟、努力值 {e}+ 的运动：额外 +{n} 能量。',
    'Today\'s bonus collected. Beat your best 10 minutes ({s}) for +{n} more.': '今日奖励已领取。打破你的最佳 10 分钟（{s}）再得 +{n}。',
    'Weekly goal done: free summon earned!': '本周目标完成：获得一次免费召唤！',
    'This week: {d}/{n} workout days → free summon': '本周：运动 {d}/{n} 天 → 免费召唤',
    'Max': '已满', 'Free summon ({n} left)': '免费召唤（剩 {n} 次）', 'This stat is at its maximum': '这项属性已经满了',
    'This result couldn\'t be saved on this phone.': '这次结果没能保存在手机上。',
    'This workout is too old to add again': '这次运动太旧了，不能再添加',
    'Demo workout added': '已添加演示运动', 'Workout saved': '运动已保存', 'Fake heart rate: no energy': '模拟心率：不计能量',
    'Workout, {min} min': '运动 {min} 分钟', 'Daily workout bonus': '每日运动奖励', 'New best 10 minutes: {s} (was {o})': '最佳 10 分钟新纪录：{s}（原 {o}）',
    'Your best 10 minutes: {s}': '你的最佳 10 分钟：{s}', 'set': '已记录', 'First workout ever': '首次运动', 'free summon!': '免费召唤！',
    'Weekly goal: {n} workout days': '周目标：运动 {n} 天',
    'Workouts of {m}+ minutes also earn the daily bonus and count for the weekly goal.': '满 {m} 分钟的运动还能拿每日奖励，并计入周目标。',
    'Free summons ready: {n}': '可免费召唤：{n} 次', 'Enough for a summon!': '够召唤一次了！', 'Next summon: {e}/{c}': '下次召唤：{e}/{c}',
    '{n} drill affordable': '可训练 {n} 次', '{n} drills affordable': '可训练 {n} 次', 'This week: {d}/{n} workout days': '本周：运动 {d}/{n} 天',
    'To the duel!': '去对决！', 'Saved on your phone. Now tap “Scanned” on your watch.': '已存到手机。现在在手表上点“已扫码”。',
    'This workout is too long or has impossible numbers, so it can\'t be added.': '这次运动太长或数据不可能，无法添加。',
    'Couldn\'t save on this phone. Free up space or leave private mode, then scan again. Don\'t tap Scanned on the watch yet.': '手机上没能保存。请清理空间或退出无痕模式后再扫。先别在手表上点“已扫码”。',
    'This workout is too old to add again. You can tap Scanned on your watch.': '这次运动太旧了，不能再添加。可以在手表上点“已扫码”。',
    'Already on this phone. Tap “Scanned” on your watch.': '手机上已经有了。在手表上点“已扫码”。',
    'Your best so far: {p}.': '你目前的最佳：{p}。', 'your best {p}': '你的最佳 {p}',
    'Sample area: challenges here are practice only. Tap “Use my location” to see the real leaders near you.': '示例区域：这里的挑战只是练习。点“使用我的位置”查看你附近真正的霸主。',
    'Challenge on! Start a workout within {h} h and beat {s}': '挑战开始！{h} 小时内开始运动，打破 {s}',
    'Your last fight was left unfinished, so it counts as a loss': '上一场对战中途离开，算作失败',
    'Miss!': '闪避！',
    'Practice duel with a test workout: no reward, and your challenge stays open.': '用测试运动进行的练习对决：没有奖励，挑战仍然有效。',
    'FitMon is open in another tab': '燃燃兽已在另一个标签页打开', 'Play here': '在这里玩',
    'Only one tab can play at a time, so your progress is never overwritten.': '同一时间只能在一个标签页玩，这样进度不会被覆盖。',
    'This fight ended when FitMon was opened in another tab.': '在另一个标签页打开燃燃兽时，这场对战已经结束。',
    'This workout is older than the last 1,000 this phone remembers, so it can\'t be added.': '这次运动比手机记得的最近 1000 次还早，无法添加。',
    'Test workout: energy only, no bonuses or records.': '测试运动：只给能量，不给奖励也不计纪录。',
    'Work out for at least {m} minutes with {e}+ effort in your best 10 minutes to earn bonuses, count for the weekly goal and set records.': '运动至少 {m} 分钟，且最佳 10 分钟努力值达到 {e}，才能拿奖励、计入每周目标并刷新纪录。',
    'After a workout, tap “To phone” on the watch, then scan its code here.': '运动结束后，在手表上点“传到手机”，再在这里扫码。',
    'Scan the watch': '扫描手表', 'Cancel': '取消', 'Use a photo': '用照片',
    'Point the camera at the QR code on your watch.': '把摄像头对准手表上的二维码。',
    'Live scanning needs an HTTPS page. Tap “Use a photo” instead.': '实时扫描需要 HTTPS 页面。请改点“用照片”。',
    'Camera is blocked. Allow it in the browser, or tap “Use a photo”.': '摄像头被禁止了。请在浏览器里允许，或者点“用照片”。',
    'Could not load the QR reader. Check your connection.': '扫码工具加载失败，请检查网络。',
    'This code is from a newer watch app. Update FitMon on your phone.': '这个二维码来自更新版本的手表应用，请更新手机上的燃燃兽。',
    "The code didn't read cleanly. Hold the phone steady and try again.": '二维码没有读清楚，请拿稳手机再试一次。',
    "That isn't a FitMon workout code.": '这不是燃燃兽的运动二维码。',
    'Reading the photo…': '正在读取照片…', 'Could not read that photo.': '无法读取这张照片。',
    'No QR code found in that photo. Fill the frame with the watch and try again.': '照片里没有找到二维码。让手表占满画面再试一次。',
    'This workout is dated in the future. Check the time on your watch.': '这次运动的时间在未来，请检查手表的时间。',
    'Demo workout added: fake heart rate earns no energy': '已添加演示运动：模拟心率不计能量',
    'Crit!': '暴击！', 'Blocked!': '格挡！', 'player': '玩家', 'Online play is on! Areas you won offline don’t carry over: win them again to lead them for everyone.': '在线模式已开启！离线时赢下的区域不会保留：重新赢下它们，让所有人都看到你是霸主。', '{name} set a higher record ({s}) just before you, so {area} stays theirs.': '{name} 刚刚抢先刷新了纪录（{s}），所以{area}还是他们的。', 'Your win at {area} couldn’t be confirmed online, so the area isn’t yours.': '{area}的胜利没能在线确认，所以这个区域不归你。', '{name} took {area} from you (record {s}). Win it back!': '{name} 从你手里抢走了{area}（纪录 {s}）。快去抢回来！', 'Playing online as <b>{name}</b>.': '在线身份：<b>{name}</b>。', 'Offline right now: wins are sent when you are back online.': '现在离线：恢复联网后会上传你的胜利。', 'Top area leaders': '霸主排行榜', '{n} areas': '{n} 个区域', '1 area': '1 个区域', 'You are now {name}': '你现在叫 {name}', 'Couldn’t reach the FitMon server. Try again later.': '连不上燃燃兽服务器，请稍后再试。', 'Practice duel: you weren’t at the leader, so there is no reward.': '练习对决：你不在霸主身边，所以没有奖励。', 'Workout': '运动', 'demo': '演示', '{m}/{d}, {time}': '{m}月{d}日 {time}',
    "Couldn't save on this phone, so the workout wasn't added. Try again.": '手机上无法保存，这次运动没有加上。请再试一次。',
    'No workouts yet.': '还没有运动记录。',
    'Three steps to start': '三步开始', 'Put FitMon on your Xiaomi watch or band.': '把燃燃兽装到小米手表或手环上。', 'Get the watch app': '获取手表应用',
    'Work out with it. Your heart rate turns into energy.': '戴着它运动，心率会变成能量。', 'Tap “To phone” on the watch and scan its code here.': '在手表上点“传到手机”，再用这里扫码。',
    'You start with 240 energy, so you can try the game before your first workout.': '你有 240 点初始能量，运动之前就可以先玩一玩。', 'Try a summon': '试试召唤',
    'More': '更多', 'How to play': '玩法说明', 'Back up or move your game': '备份或搬家', 'Good to know': '注意事项', 'Report a problem': '反馈问题',
    'Work out with your watch. The harder your heart works, the faster energy grows: up to 3 a minute.': '戴着手表运动。心率越高，能量涨得越快，每分钟最多 3 点。',
    'Spend energy on new pets (Summon) or on your partner\'s stats (Train).': '用能量召唤新萌宠（召唤），或提升搭档的属性（训练）。',
    'Beat the bots on the Battle tab. Your skill button glows when it is ready.': '在“对战”页打败机器人。技能按钮发光时就能放技能。',
    'Go to an area on the map and challenge its leader. Then beat their best 10 minutes with a new workout.': '走到地图上的区域挑战霸主，再用一次新的运动超过他们的最佳 10 分钟。',
    'Three workout days in one week earn a free summon.': '一周内有三天运动，就能免费召唤一次。',
    'Your game is kept in this browser only. Clearing the browser deletes it, and some browsers forget sites you haven\'t opened for a week. A backup brings it back, here or on another phone.': '游戏进度只保存在这个浏览器里。清除浏览器数据会把它删掉，有些浏览器还会清掉一周没打开的网站。有了备份，就能在这里或另一部手机上恢复。',
    'Keep the backup private: anyone who has it can play as you.': '请不要把备份发给别人：拿到它的人可以用你的身份玩。',
    'Copy backup': '复制备份', 'Save as a file': '存为文件', 'Restore this text': '用文字恢复', 'Restore a file': '用文件恢复', 'Backup text': '备份文字', 'Paste a backup here': '把备份粘贴到这里',
    'no backup yet': '还没有备份', 'backed up today': '今天已备份', '{n} day ago': '{n} 天前', '{n} days ago': '{n} 天前',
    'Backup copied. Paste it into your notes.': '备份已复制，请粘贴到备忘录里。', 'Copy the selected text yourself: this browser doesn’t allow it.': '这个浏览器不允许自动复制，请手动复制选中的文字。',
    'Backup file sent to your downloads. Check that it’s there.': '备份文件已开始下载，请到下载目录查看。', 'This app may block downloads. Use “Copy backup” instead.': '这个应用可能会拦截下载，请改用“复制备份”。', 'This backup is incomplete or damaged. Copy all of it and try again.': '备份不完整或已损坏。请完整复制后再试。',
    'This backup is from a newer FitMon. Reload this page and try again.': '这份备份来自更新的版本。请刷新页面后再试。', 'That isn’t a FitMon backup.': '这不是燃燃兽的备份。',
    'Replace the game in this browser with the backup from {date}? It has {n} pets and {e} energy.': '用 {date} 的备份替换这个浏览器里的游戏吗？备份里有 {n} 只萌宠和 {e} 点能量。', 'Your game is back!': '游戏进度已恢复！',
    'FitMon is a game, not medical advice. Push only as hard as feels safe for you, and stop if you feel unwell.': '燃燃兽是游戏，不提供医疗建议。请量力而行，感到不适就停下来。',
    'There is nothing to buy. Energy comes from exercise and from playing, and all summon odds are on the Summon tab.': '没有任何付费内容。能量来自运动和游戏，召唤概率都写在“召唤”页。',
    'Your exercise data stays on your watch and phone unless you join online play.': '除非加入在线游戏，运动数据只留在你的手表和手机里。',
    'Push only as hard as feels safe for you.': '请量力而行。',
    'Welcome to FitMon!': '欢迎来到燃燃兽！', 'Your pets and energy are kept in this browser, so open FitMon in the same one every time.': '萌宠和能量保存在这个浏览器里，以后请都用同一个浏览器打开。',
    'This page is open in a browser built into another app, which may forget your game. Copy the link and open it in Safari, Chrome or your phone\'s own browser.': '你正在其他应用自带的浏览器里打开本页，进度可能会丢失。请复制链接，用手机自带的浏览器打开。',
    'Already playing in another browser? Copy the link and open it there to add this workout to your game.': '已经在别的浏览器里玩了？复制链接到那里打开，这次运动就会加到你的游戏里。',
    'Copy the link': '复制链接', 'Start here': '在这里开始', 'Link copied. Open it in the browser where you play.': '链接已复制，请到你平时玩的浏览器里打开。', 'Copying isn’t allowed here. Copy the address of this page instead.': '这里不能自动复制，请手动复制本页网址。',
    'Tap a pet to make it your partner. Your partner trains and battles here. The watch shows Tri for now.': '点一只萌宠设为搭档。搭档在这里训练和对战。手表上暂时显示跑跑团。',
    // iteration 1d, round 4
    'Lv {n}': 'Lv.{n}', 'R{n}': '{n}阶', 'win ~{p} on Auto': '自动胜率约 {p}', 'vs {bot}: {a} → {b}': '对 {bot}：{a} → {b}',
    '{have}/{price} shards': '碎片 {have}/{price}', 'Forfeit': '认输', 'Auto-finish': '直接出结果',
    'Cheer with your partner': '和搭档一起加油', 'Your partner, training': '你的搭档正在训练',
    'vs {bot} on Auto: {pet} {a}, {partner} {b}.': '自动对战 {bot}：{pet} {a}，{partner} {b}。',
    'Close replay': '关闭回放', 'Skip to result': '直接看结果',
    'This result couldn\'t be saved on this phone. Free up space, then tap Save result.': '这场结果没能保存到手机上。请清理空间，然后点“保存结果”。',
    'Save result': '保存结果', 'Result saved': '结果已保存',
    'The result still couldn\'t be saved, so this fight will count as a loss.': '结果仍然无法保存，这场会算作失败。',
    'Region leader': '大区霸主', 'Country leader': '国家霸主',
    'Lead {n} station areas in {area} to unlock ({have}/{n}).': '占领{area}的 {n} 个车站区域后解锁（{have}/{n}）。',
    'Lead {n} regions of {area} to unlock ({have}/{n}).': '占领{area}的 {n} 个大区后解锁（{have}/{n}）。',
    'You lead {area} · your record {s}': '你是{area}的霸主 · 你的纪录 {s}', 'record <b>{s}</b> · +{r}': '纪录 <b>{s}</b> · +{r}',
    'You are in the {name} area.': '你在{name}区域。', 'Region: {r}.': '大区：{r}。',
    'Lead 3 stations in a region to challenge its leader, and 2 regions to challenge the country leader. ': '占领一个大区的 3 个车站可以挑战大区霸主，占领 2 个大区可以挑战国家霸主。',
    'Not yet: lead {need} areas below it first ({have}/{need}).': '还不行：先占领下级 {need} 个区域（{have}/{need}）。',
    'Test: Jurong East': '测试：裕廊东', 'Test: Shanghai': '测试：上海', 'Test: Beijing': '测试：北京',
    'Watch capsule: {pet} {stars}': '手表扭蛋：{pet} {stars}', 'new pet!': '新萌宠！', 'rank up': '升阶',
    'This workout\'s capsule was synced more than 2 days late, so it is empty.': '这次运动的扭蛋超过 2 天才同步，已经空了。',
    'Today\'s capsule was already collected.': '今天的扭蛋已经领过了。',
    'You are in the {name} area ({codes}).': '你在{name}区域（{codes}）。', 'Each MRT/LRT station is an area. ': '每个地铁/轻轨站都是一个区域。',
    '★ = the leader\'s tier (1 to 5): more stars, a harder record and more energy. Beat their best 10 minutes and you become the leader.': '★ = 霸主等级（1 到 5）：星越多，纪录越难，奖励能量越多。超过他最好的 10 分钟，你就成为新霸主。',
    'No heart-rate effort, so it can\'t settle your leader challenge. The challenge is still open.': '没有心率努力值，不能用来挑战霸主。挑战仍然有效。',
    'No bonus this time': '这次没有奖励', '{a} of {b}:00 long': '时长 {a} / {b}:00', 'effort {a} of {b}': '努力值 {a} / {b}',
    'Under {m} minutes, so it can\'t settle your leader challenge. The challenge is still open.': '不到 {m} 分钟，不能用来挑战霸主。挑战仍然有效。',
    'It started before you tapped Challenge, so it can\'t settle your leader challenge.': '这次运动在你点“挑战”之前就开始了，不能用来挑战霸主。',
    'It started more than {h} hours after you tapped Challenge, so it can\'t settle your leader challenge.': '这次运动在点“挑战”{h} 小时之后才开始，不能用来挑战霸主。',
    'Finding you…': '正在定位…', 'No GPS signal yet. Still looking…': '还没有定位信号，继续寻找…',
    'No GPS signal right now: this is your last known place.': '暂时没有定位信号，这是你上次的位置。',
    'Play online?': '要在线玩吗？', 'Keep playing online?': '要继续在线玩吗？', 'Delete the account': '删除这个账号', 'Another player': '另一位玩家',
    'An earlier version of FitMon made an online account on this phone. It is paused until you choose: join to keep it, or delete it.': '早期版本的燃燃兽在这部手机上创建过在线账号。在你选择之前它不会使用：加入即可保留，也可以删除。', 'Join online play': '加入在线游戏', 'Leave online play': '退出在线游戏', 'New name': '换个名字', 'Privacy': '隐私说明', 'an area': '一个区域',
    'Real players lead areas too. Join to see them and to show your wins to everyone.': '真实玩家也能当区域霸主。加入后可以看到他们，你的胜利也会被所有人看到。',
    'When you win an area, FitMon sends that area and the workout’s code: start time, length, average heart rate and best 10 minutes. Others see a random name, your pet and those 10 minutes. You can leave and delete it at any time.':
      '赢下区域时，燃燃兽会上传该区域和这次运动的二维码内容：开始时间、时长、平均心率和最佳 10 分钟。别人只能看到随机名字、你的萌宠和这 10 分钟的成绩。你可以随时退出并删除。',
    'The server no longer knows this account.': '服务器上已经没有这个账号了。',
    'Unused accounts are removed after half a year. Join again to get a new one; your pets and energy stay.': '半年没用的账号会被删除。重新加入会得到新账号，你的萌宠和能量都还在。',
    'Leave online play? Your name, areas and records are deleted from the server. Everything on this phone stays.': '要退出在线游戏吗？服务器上你的名字、区域和纪录都会被删除，手机上的内容不变。',
    'You left online play. Everything on the server is deleted.': '已退出在线游戏，服务器上的内容已全部删除。',
    'Join online play in the Battle tab within a day to lead this area for everyone.': '一天内在“对战”页加入在线游戏，所有人都会看到你是这里的霸主。',
    'That is like 10 minutes averaging zone {z}.': '相当于 10 分钟平均心率区间 {z}。',
    'Your best so far is {p}: you have beaten this before.': '你的最好成绩是 {p}：你以前打破过这个纪录。',
    'Your best so far is {p}. Match {s} to win.': '你的最好成绩是 {p}：达到 {s} 就能获胜。',
    'Your best so far is {p}: beat it by more than {d}.': '你的最好成绩是 {p}：还需再提高 {d} 以上。',
    'Your best so far ties this: go above {s} to win.': '你的最好成绩刚好持平：超过 {s} 才能赢。',
    'Time is up. Tap again to start over (a workout from last time won’t count then).': '时间到了。再点一次重新挑战（上次的运动就不算了）。',
    'The metro stations here couldn’t be loaded. Until they are, areas are 1 km squares.': '暂时无法加载这里的地铁站，先按 1 公里网格划分区域。',
    'You are already challenging {old}. Tap again to switch to {name}.': '你正在挑战 {old}。再点一次改为挑战 {name}。',
  };

  // ---- game data ----
  var DATA_ZH = {
    pets: {
      mochi: ['跑跑团', '热情的领跑员'], kumo: ['桃气啵', '调皮的冲刺手'], kuma: ['慢吐司', '爱睡觉的耐力王'],
      kitsu: ['豌豆侠', '认真的小忍者'], pistachio: ['笑冰冰', '接力赛的开心果'], luna: ['糖葫双宝', '形影不离的攀登组'],
      bao: ['笼笼包', '稳稳呼吸'], kueh: ['层层糕', '分秒必争'], yolk: ['早安蛋', '晨跑先锋'], taro: ['芋圆宝', '害羞大力士'],
      ebi: ['弹弹虾', '飞跃栏架'], duri: ['榴小拳', '外刚内软'], kopi: ['咖啡仔', '夜跑不困'], yue: ['月团仙', '踏月起舞']
    },
    skills: {
      // Descriptions are templates: {a}, {b}, {n} are filled with the skill's numbers (battle.js).
      bouncy: ['稳定配速', '每回合后伤害提高 {a}%（最多 10 次）。'], moonhop: ['饭团冲刺', '造成 {a} 倍伤害；剩余生命越多，最多再加 {b} 倍。无法闪避。'],
      secondlap: ['第二圈', '每场一次，受到致命一击时保留 1 点生命。'],
      headstart: ['抢跑', '每场战斗开始时技能条已有 {a}%。'], blitz: ['珍珠连射', '发射 {n} 颗珍珠，每颗 0.75 倍伤害。'],
      sugarhigh: ['糖分冲刺', '每颗命中的珍珠为技能条 +10。'],
      thickfur: ['厚吐司边', '受到的伤害减少 {a}%。'], honeyslam: ['黄油猛击', '造成 1.2 倍伤害，再附加一记重击，然后回复少量生命。无法闪避。'],
      toastywall: ['烤面包墙', '每场战斗受到的第一次攻击无伤害。'],
      deepbreath: ['深呼吸', '每第三次普通攻击回复少量生命。'], steamblanket: ['蒸汽罩', '造成 1.2 倍伤害，然后获得蒸汽护盾。无法闪避。'],
      steamvent: ['蒸汽爆发', '蒸汽护盾破裂时，对攻击者造成 0.8 倍伤害。'],
      splittime: ['精准分段', '每第三个回合技能条 +{a}。'], layerdash: ['千层冲刺', '连击 {n} 次，每次 0.65 倍伤害。无法闪避。'],
      negativesplit: ['后程加速', '每第三个回合，层层糕的下个回合也提前 30%。'],
      sly: ['忍者专注', '暴击率 +{a}%；暴击伤害从 1.5 倍提高到 1.7 倍。'], emberfeint: ['豆荚虚招', '造成 {a} 倍伤害，对手跳过下一回合。无法闪避。'],
      shadowstep: ['影步', '暴击后，对下一次攻击的闪避率 +25%。'],
      regen: ['清凉回复', '每个自己的回合后回复少量生命。'], mistbreath: ['冰爽冲击', '造成 {a} 倍伤害，然后回复少量生命。无法闪避。'],
      brainchill: ['冰镇', '冰爽冲击还会让对手的下一回合变慢。'],
      earlybird: ['早起鸟', '第一次普通攻击为技能条 +{a}。'], sunrise: ['朝阳快跑', '造成 {a} 倍伤害，并更快进入下一回合。无法闪避。'],
      sunbeam: ['阳光', '每次朝阳快跑，本场伤害 +5%（最多 +25%）。'],
      quietstrength: ['默默蓄力', '每次受到攻击蓄力一层（最多 {n} 层）。每层让芋圆抛投 +0.25 倍伤害。'], tarotoss: ['芋圆抛投', '造成 {a} 倍伤害，再加上蓄力。无法闪避。'],
      unshakable: ['稳如芋', '每层蓄力还让受到的伤害减少 4%。'],
      springtail: ['弹力虾尾', '闪避攻击后技能条 +{a}。'], hurdlehop: ['凌空跨栏', '造成 {a} 倍伤害，然后对下一次攻击的闪避率 +25%。无法闪避。'],
      tailcounter: ['虾尾反击', '闪避攻击后，甩尾反击 0.6 倍伤害。'],
      spikyguard: ['尖刺护甲', '把受到伤害的 {a}% 反弹给攻击者。'], goldengloves: ['黄金拳套', '两记 {a} 倍伤害的重拳。第二拳额外造成上次黄金拳套以来反弹伤害的一半。无法闪避。'],
      thornburst: ['榴莲爆刺', '生命低于 40% 时，尖刺护甲反弹加倍。'],
      secondwind: ['再来一杯', '第一次生命降到一半以下时，回复最大生命的 {a}%。'], kopikick: ['南洋提神', '造成 {a} 倍伤害，咖啡仔接下来两个回合更快。无法闪避。'],
      refill: ['续杯', '生命低于四分之一时，再来一杯可以再次触发。'],
      starlight: ['糖分爆发', '每场一次，生命低于 30% 时：回复最大生命的 {a}% 并充满技能条。'], shootingstar: ['双倍糖衣', '糖糖先造成 {a} 倍伤害，葫葫再补 0.95 倍。有护盾时，葫葫还为技能条 +10。无法闪避。'],
      twinbond: ['双宝同心', '糖分爆发时还获得最大生命 10% 的护盾。'],
      moonphase: ['月相轮转', '奇数回合获得小护盾；偶数回合技能条 +{b}。'], lunarwaltz: ['月华圆舞', '造成 {a} 倍伤害，并回复造成伤害的 30%。无法闪避。'],
      fullmoon: ['满月', '每第六个回合回复少量生命。'],
      basic: ['强力一击', '2 倍伤害，无法闪避。']
    },
    bots: {
      b1: ['小奇', '公园慢跑者', '第一次比赛？我也是！一起玩吧。', '差一点！慢跑几次就能赢我。', '哇，你好快！打得好！'],
      b2: ['扎拉', '短跑选手', '一眨眼我们就跑没影了。准备好了吗？', '太快了吧！多练练冲刺。', '你跟上了！佩服。'],
      b3: ['布兰', '山径徒步者', '慢慢来，稳稳走，我们从不累。', '先练好耐力，再回来。', '漂亮的冲刺！好比赛！'],
      b4: ['朱诺', '间歇训练教练', '努力、休息、重复。出发！', '很努力！试试间歇训练。', '动作标准，我为你骄傲！'],
      b5: ['奥迪尔', '铁人三项选手', '游泳、骑车、跑步，然后对战！', '继续练，你很接近了！', '这一局是你应得的。太强了！'],
      b6: ['苍空', '田径队队长', '夜晚的跑道属于我们。来吧。', '还不够。在星空下训练吧。', '现在你是队长了。不可思议！']
    },
    attack: {
      rice: ['头巾冲锋！', '加速领跑！', '饭团冲撞！'], boba: ['泡泡弹！', '眨眼冲刺！', '珍珠旋转！'], toast: ['吐司撞击！', '稳稳慢慢来！', '吐司踩踏！'],
      pea: ['豆荚劈！', '忍者冲刺！', '豌豆喝！'], ice: ['冰冰抱抱！', '彩糖撒撒！', '冰霜旋转！'], hawthorn: ['双宝弹跳！', '甜甜一击！', '组队冲撞！'],
      bun: ['吸气，出拳！', '热气冲撞！', '软软但很强！'], layers: ['按时到达！', '准时到！', '一层又一层！'],
      egg: ['早上好！', '叽叽冲刺！', '起床啦！'], yam: ['那个……我来了！', '小小举重！', '芋圆力量！'],
      prawn: ['跨栏！', '甩尾！', '飞跃！'], durian: ['尖刺刺拳！', '一二连击！', '带刺勾拳！'],
      coffee: ['精神满满！', '夜跑节奏！', '再加一份！'], mooncake: ['月下旋转！', '飘带回旋！', '满月！']
    },
    leaderTitles: ['公园冠军', '街头飞人', '街区队长', '山径老大', '路口冠军', '广场守护者', '河边王牌', '山坡大师'],
    leaderLines: [
      ['这是我的地盘。让我看看你的训练！', '变强了再来，我就在这里等你。', '今天这个位置是你的了。跑得好！'],
      ['你真的跑过来了？佩服。', '跑得不错！再来挑战吧。', '哇，今天整个区域都在为你欢呼！'],
      ['这附近的跑者都认识我。', '今天不行。继续运动，下次再来。', '好吧好吧，你是真厉害。'],
      ['我日出就来跑了，你呢？', '早起的人赢比赛。定个闹钟吧！', '好吧，清晨也归你了。'],
      ['教练模式开启。给我看你最好的 10 分钟！', '姿势不错，再加两分钟高强度。', '配速就该这样。我为你骄傲！'],
      ['嘘，我的萌宠在睡觉。快速比一场？', '哈欠……还是我的。休息好再来！', '现在完全醒了。跑得漂亮！'],
      ['我的心为这座山坡跳动。你的呢？', '山坡今天还是我的。', '山坡向你低头了。好好守护它。'],
      ['打破我的纪录，午饭我请。', '先多练练，再一起吃饭。说定了？', '你赢了。我欠你一碗面！'],
      ['嗯……你好。我每天都在这里训练……', '哦！我赢了？谢谢你来比赛！', '你太厉害了。这个位置给你。'],
      ['灯光！观众！我们的大对决！', '大幕落下，胜利属于我！', '新星升起。鞠个躬吧！']
    ]
  };

  function fill(s, vars) {
    return vars ? String(s).replace(/\{(\w+)\}/g, function (m, k) { return vars[k] != null ? vars[k] : m; }) : s;
  }
  function t(en, vars) { return fill(lang === 'zh' && ZH[en] != null ? ZH[en] : en, vars); }

  // Swap the game's display data to Chinese. Game logic only uses ids, never these names.
  function swapData() {
    if (lang !== 'zh') return;
    var P = root.PulsePet, B = root.PulseBattle, L = root.PulseBattleLines, LD = root.PulseLeaders;
    if (P) P.ROSTER.forEach(function (p) { var z = DATA_ZH.pets[p.id]; if (z) { p.name = z[0]; p.tag = z[1]; } });
    if (B) Object.keys(B.SKILLS).forEach(function (k) {
      var s = B.SKILLS[k];
      ['passive', 'active', 'third'].forEach(function (w) { var z = s[w] && DATA_ZH.skills[s[w].id]; if (z) { s[w].name = z[0]; s[w].desc = z[1]; } });
    });
    if (B && B.NO_SKILLS) { var z = DATA_ZH.skills.basic; B.NO_SKILLS.active.name = z[0]; B.NO_SKILLS.active.desc = z[1]; }
    if (L) {
      Object.keys(DATA_ZH.bots).forEach(function (id) {
        var b = L.bots[id], z = DATA_ZH.bots[id];
        if (b) { b.name = z[0]; b.title = z[1]; b.intro = z[2]; b.win = z[3]; b.lose = z[4]; }
      });
      Object.keys(DATA_ZH.attack).forEach(function (k) { L.attack[k] = DATA_ZH.attack[k]; });
    }
    if (LD && LD.TITLES) DATA_ZH.leaderTitles.forEach(function (s, i) { if (i < LD.TITLES.length) LD.TITLES[i] = s; });
    // MRT/LRT stations carry their own Chinese names.
    var ST = root.PulseStations;
    if (ST) ST.forEach(function (row) { if (row[2]) row[1] = row[2]; });
    if (LD && LD.LINES) DATA_ZH.leaderLines.forEach(function (z, i) { if (LD.LINES[i]) { LD.LINES[i].intro = z[0]; LD.LINES[i].win = z[1]; LD.LINES[i].lose = z[2]; } });
  }

  // Translate static page text: whole text nodes and a few attributes.
  function apply(el) {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    if (lang !== 'zh') return;
    var walker = document.createTreeWalker(el || document.body, NodeFilter.SHOW_TEXT), n, list = [];
    while ((n = walker.nextNode())) list.push(n);
    list.forEach(function (node) {
      var raw = node.nodeValue, key = raw.trim();
      if (key && ZH[key] != null) node.nodeValue = raw.replace(key, ZH[key]);
    });
    document.querySelectorAll('[title],[aria-label],[placeholder]').forEach(function (e) {
      ['title', 'aria-label', 'placeholder'].forEach(function (a) { var v = e.getAttribute(a); if (v && ZH[v] != null) e.setAttribute(a, ZH[v]); });
    });
    document.title = 'FitMon 燃燃兽';
  }
  function setLang(l) {
    try { localStorage.setItem(KEY, l); } catch (e) { /* the choice just won't be remembered */ }
    location.reload();
  }

  swapData();
  root.PulseI18n = { get lang() { return lang; }, t: t, apply: apply, setLang: setLang, ZH: ZH };
})(this);
