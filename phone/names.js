/*
 * FitMon online names. Nobody types a name: the server picks one ("Swift Otter 42") and stores only its
 * numbers as a code (#0.12.42), so nothing rude or personal can reach other players and every phone shows
 * it in its own language. Never reorder or remove words, only add at the end: codes point at them.
 *
 *   make(rng)        -> a new code
 *   show(name, zh)   -> the text to display; anything that isn't a code is returned as it is
 *
 * UMD: Node (module.exports) and the browser (window.PulseNames).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PulseNames = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var HOW = [
    ['Swift', '敏捷'], ['Sunny', '阳光'], ['Brave', '勇敢'], ['Happy', '开心'], ['Lucky', '幸运'], ['Mighty', '强力'], ['Gentle', '温柔'], ['Speedy', '飞快'],
    ['Cosmic', '宇宙'], ['Golden', '金色'], ['Minty', '薄荷'], ['Bouncy', '弹弹'], ['Sleepy', '困困'], ['Crispy', '香脆'], ['Fluffy', '蓬松'], ['Cheerful', '快乐'],
    ['Steady', '稳稳'], ['Shiny', '闪亮'], ['Bold', '大胆'], ['Calm', '淡定'], ['Zesty', '活力'], ['Jolly', '欢乐'], ['Quick', '迅捷'], ['Cool', '酷酷'],
    ['Warm', '暖暖'], ['Dreamy', '梦幻'], ['Electric', '电光'], ['Stormy', '风暴'], ['Magic', '魔法'], ['Rocket', '火箭'], ['Turbo', '涡轮'], ['Silver', '银色'],
    ['Royal', '皇家'], ['Spicy', '香辣'], ['Merry', '欢快'], ['Starry', '星空'], ['Snowy', '雪花'], ['Morning', '清晨'], ['Midnight', '午夜'], ['Rainbow', '彩虹']
  ];
  var WHO = [
    ['Panda', '熊猫'], ['Otter', '水獭'], ['Fox', '狐狸'], ['Tiger', '老虎'], ['Rabbit', '兔子'], ['Turtle', '乌龟'], ['Penguin', '企鹅'], ['Koala', '考拉'],
    ['Falcon', '猎鹰'], ['Dolphin', '海豚'], ['Gecko', '壁虎'], ['Hamster', '仓鼠'], ['Corgi', '柯基'], ['Shiba', '柴犬'], ['Alpaca', '羊驼'], ['Sloth', '树懒'],
    ['Hedgehog', '刺猬'], ['Squirrel', '松鼠'], ['Whale', '鲸鱼'], ['Crab', '螃蟹'], ['Dumpling', '饺子'], ['Mochi', '麻薯'], ['Noodle', '面条'], ['Taco', '塔可'],
    ['Bagel', '贝果'], ['Waffle', '华夫饼'], ['Pancake', '松饼'], ['Mango', '芒果'], ['Lychee', '荔枝'], ['Coconut', '椰子'], ['Pumpkin', '南瓜'], ['Carrot', '胡萝卜'],
    ['Tofu', '豆腐'], ['Pudding', '布丁'], ['Cookie', '曲奇'], ['Toast', '吐司'], ['Sushi', '寿司'], ['Pretzel', '卷饼'], ['Avocado', '牛油果'], ['Radish', '萝卜']
  ];
  function make(rng) {
    rng = rng || Math.random;
    return '#' + [Math.floor(rng() * HOW.length), Math.floor(rng() * WHO.length), 10 + Math.floor(rng() * 90)].join('.');
  }
  function show(name, zh) {
    var m = /^#(\d{1,3})\.(\d{1,3})\.(\d{2})$/.exec(name), a = m && HOW[+m[1]], b = m && WHO[+m[2]];
    return a && b ? (zh ? a[1] + b[1] + ' ' : a[0] + ' ' + b[0] + ' ') + m[3] : String(name == null ? '' : name);
  }
  return { HOW: HOW, WHO: WHO, make: make, show: show };
});
