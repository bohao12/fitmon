/*
 * FitMon battle dialogue: bot trainers, attack shouts, special moves and cheers.
 * Friendly practice matches on the running track; every line is short and kind.
 * Works in Node (module.exports) and the browser (window.PulseBattleLines).
 */
(function (root) {
  'use strict';
  var LINES = {
    bots: {
      b1: { name: 'Pip', title: 'Park Jogger', intro: 'First match? Me too! Let\'s have fun.', win: 'Nice try! A short jog and you\'ll get me.', lose: 'Wow, you\'re quick! Good game!' },
      b2: { name: 'Zara', title: 'Track Sprinter', intro: 'Blink and you\'ll miss us. Ready?', win: 'Too fast! Some sprints will help you.', lose: 'You kept up! Respect.' },
      b3: { name: 'Bram', title: 'Trail Hiker', intro: 'Slow and steady. We never tire.', win: 'Build your stamina, then come back.', lose: 'A strong finish. Well walked, friend.' },
      b4: { name: 'Juno', title: 'Interval Coach', intro: 'Work hard, rest, repeat. Let\'s go!', win: 'Good effort! Try some intervals.', lose: 'Textbook form. I\'m proud of you!' },
      b5: { name: 'Odile', title: 'Tireless Triathlete', intro: 'Swim, bike, run. Then battle!', win: 'Keep training. You\'re close!', lose: 'You earned that one. Amazing!' },
      b6: { name: 'Sora', title: 'Track Club Captain', intro: 'The night track is ours. Show me.', win: 'Not yet. Train under the stars.', lose: 'You\'re the captain now. Incredible!' }
    },
    attack: {
      rice: ['Headband charge!', 'Pace push!', 'Onigiri tackle!'],
      boba: ['Bubble pop!', 'Wink dash!', 'Pearl spin!'],
      toast: ['Crusty bump!', 'Slow and steady!', 'Toast stomp!'],
      pea: ['Pod chop!', 'Ninja dash!', 'Pea-yah!'],
      ice: ['Chilly hug!', 'Sprinkle toss!', 'Frosty spin!'],
      hawthorn: ['Double bounce!', 'Sweet strike!', 'Team tackle!'],
      bun: ['Breathe in, punch out!', 'Steamy bump!', 'Soft but strong!'],
      layers: ['On schedule!', 'Lap split!', 'Layer by layer!'],
      egg: ['Good morning!', 'Peep peep dash!', 'Rise and shine!'],
      yam: ['Um... here goes!', 'Little lift!', 'Taro power!'],
      prawn: ['Over the hurdle!', 'Tail flick!', 'Leap!'],
      durian: ['Spiky jab!', 'One-two!', 'Thorny hook!'],
      coffee: ['Wide awake!', 'Night pace!', 'Extra shot!'],
      mooncake: ['Moonlit spin!', 'Ribbon twirl!', 'Full moon!']
    },
    special: {
      rice: 'Rice Ball Rush',
      boba: 'Pearl Pop',
      toast: 'Butter Slam',
      pea: 'Pod Feint',
      ice: 'Brain Freeze',
      hawthorn: 'Hawthorn Barrage',
      bun: 'Steam Blanket', layers: 'Layer Dash', egg: 'Sunrise Sprint', yam: 'Taro Toss',
      prawn: 'Hurdle Hop', durian: 'Golden Gloves', coffee: 'Kopi Kick', mooncake: 'Lunar Waltz'
    },
    cheer: ['You got this!', 'Go go go!', 'Show them your training!', 'Full power!', 'I believe in you!', 'Like we practiced!']
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = LINES;
  else root.PulseBattleLines = LINES;
})(this);
