// FitMon pets: hand-placed 64x64 pixel art (designed by GPT-6.3 Astra, art/astra6 + art/astra7). One character per tile,
// facing slightly right. Draw at a whole multiple of 64 px (192 on the watch) for square pixels.
// Works in Node (module.exports) and the browser (window.PulsePet).
// All marks are pixel clusters or horizontal spans. No vector rasterization.
(function(root){
'use strict';
const SIZE=64;
// Ids stay the same as the first pets (mochi, kumo, ...) so saves, QR codes, the watch capsule and battle
// skills keep working; `art` picks the drawing. Same rarity per slot, stats matched to each personality.
const ROSTER=[
  ['mochi','tri','rice','Tri',1,'#ff796d','The eager pacer'],
  ['kumo','boba','boba','Boba',1,'#ff98c6','The cheeky sprinter'],
  ['kuma','loaf','toast','Loaf',1,'#ffb74c','The sleepy endurance champ'],
  ['kitsu','snap','pea','Snap',2,'#adeb66','The determined little ninja'],
  ['pistachio','frost','ice','Frost',2,'#54ddfa','The joy of the relay'],
  ['luna','tang','hawthorn','Tang & Pip',3,'#ff535b','The inseparable climbing team'],
  ['bao','bao','bun','Bao',1,'#ffc79b','The patient breather'],
  ['kueh','kueh','layers','Kueh',1,'#73edbf','The meticulous split timer'],
  ['yolk','yolk','egg','Sunny',2,'#ffe063','The early bird'],
  ['taro','taro','yam','Taro',2,'#d398ff','The bashful lifter'],
  ['ebi','ebi','prawn','Ebi',2,'#ff8874','The fearless hurdler'],
  ['duri','duri','durian','Duri',2,'#c5ed4f','The soft-hearted heavyweight'],
  ['kopi','kopi','coffee','Kopi',2,'#7baaff','The midnight racer'],
  ['yue','yue','mooncake','Yue',3,'#e6bcff','The moonlit ribbon dancer']
].map(([id,art,kind,name,rarity,color,tag])=>({id,art,kind,name,rarity,color,tag}));
const lengths={idle:16,run:8,cheer:12,attack:10,hurt:7,hit:7,faint:10};
function makeAnim(action,zone=3){
  return Array.from({length:lengths[action]||0},(_,i)=>({action:action==='hit'?'hurt':action,i,zone}));
}
// Eight shared inks, plus one small ramp for each flavour.
const ramps={
  tri:'fffdf2 f2e9da c6b7bd ffffff ff5447 c72c48 343453 536480',
  boba:'ffb6da ff81b5 cd5596 ffe6ee 684480 3d284a 8af1e3 24aebc',
  loaf:'ffbd57 dd7029 9d422f ffe19a fff0b7 f6bb6a 55d3b4 219f98',
  frost:'8bf0ff 4bc4f8 4185de d9ffff 6871ef 403bb0 ff5a77 c73568',
  snap:'b7f55a 6fce4b 329478 edff97 ff6246 c42e47 26334c 47516d',
  tang:'ff5250 e52946 a62449 ff9680 ffca41 e37a25 71e38a 1aa07c',
  bao:'fff7df ffdfb8 d79879 ffffff f0a454 ad593c 87e7ac 329d83',
  kueh:'67edb6 31c79f 20837f b9ffe1 ff85b9 c84689 534782 93c4ff',
  yolk:'ffd54a ff9d36 e36732 fff389 fffef6 c6c9eb ff7848 d84348',
  taro:'a469da 754995 512d71 e5afff e4baff c88cef 97eee5 499fd6',
  ebi:'ff795b ed4744 aa3048 ffb27c fffbea d3c4cb 384556 516d70',
  duri:'b8e63e 70b732 34713e f3ff85 ffe680 f4af39 ff703e bd3040',
  kopi:'385fc7 2c408e 252f71 b8e8ff b06c49 5c353f 64f0f4 43bbdf',
  yue:'d29aff a76dde 6544ac ffdbff fff1a3 ffa849 96fff1 60aedb'
};
function drawGrid(p={},look=ROSTER[0]){
  const id=look.art||look.id;
  const C={i:'291c39',k:'28172c',w:'ffffff',r:'ff8b99',p:'ffbaca',y:'ffdb51',l:'fff4aa',c:'fff8e0'};
  [...'bsdhatem'].forEach((v,i)=>C[v]=ramps[id].split(' ')[i]);
  const grid=Array.from({length:SIZE},()=>Array(SIZE));
  const {action='idle',i=0,zone=3}=p;
  const idle=action==='idle',run=action==='run',cheer=action==='cheer',hurt=action==='hurt',faint=action==='faint';
  const beat=idle?[0,0,-1,-1,-1,0,0,1,1,0,0,-1,-1,0,0,0][i]:0;
  const wink=idle&&(i===9||i===10);
  const wave=idle?[0,0,0,0,0,1,4,5,4,5,4,1,0,0,0,0][i]:0;
  const leap=cheer?[0,-1,0,3,5,5,5,4,2,-1,0,0][i]:0;
  const dash=action==='attack'?[0,-1,-3,-2,3,4,3,3,1,0][i]:0;
  const recoil=hurt?[0,-2,-4,-3,-2,-1,0][i]:0;
  const stride=run?[0,1,2,1,0,-1,-2,-1][i]:0;
  const down=faint&&i>=5,joy=cheer&&i>=2&&i<=8;
  const flick=run?Math.sign(stride):idle&&i>=6&&i<13?1:0;
  const X=dash+recoil+(run?1:0)+(faint&&i<5?[0,1,-1,1,0][i]:0);
  const Y=beat-leap-2*Math.abs(stride)+(hurt&&i===2?-2:0)-(dash>2?2:0);
  let world=true;
  function pixel(x,y,c){
    if(world){
      if(down) [x,y]=[62-y,x+4];
      x+=X; y+=Y;
    }
    if(x<0||y<0||x>=SIZE||y>=SIZE) throw Error([id,action,i,x,y].join('/'));
    if(!C[c])throw Error('Unknown pigment '+c);
    grid[y][x]='#'+C[c];
  }
  // An optional one-pixel contour follows the occupied cells of the stamp.
  function stamp(x,y,rows,edge=false,flip=false){
    const marks=[];
    rows.forEach((row,v)=>[...row].forEach((c,u)=>{
      if(c!=='.')marks.push([x+(flip?-u:u),y+v,c]);
    }));
    if(edge)for(const [a,b] of marks){
      for(const [u,v] of [[-1,0],[1,0],[0,-1],[0,1]])pixel(a+u,b+v,'i');
    }
    for(const m of marks)pixel(...m);
  }
  // Each row specifies the distance from the centre to its last filled pixel.
  function body(x,y,widths,palette='bsdh',edge=true){
    const [base,shade,deep,light]=palette, max=Math.max(...widths);
    stamp(x-max,y,widths.map((w,v)=>{
      let row='.'.repeat(max-w);
      for(let u=-w;u<=w;u++){
        const outer=Math.abs(u),right=u>w-3,low=outer>(widths[v+2]??-1);
        const dark=u===w||outer>(widths[v+1]??-1);
        const lit=(u<0&&u<=-w+1&&v<widths.length*.65)||(outer>(widths[v-2]??-1)&&v<widths.length/2);
        row+=dark?deep:low||right?shade:lit?light:base;
      }
      return row;
    }),edge);
  }
  const patch=(x,y,widths,c)=>body(x,y,widths,c.repeat(4),false);
  function bar(x,y,w,h,c){stamp(x,y,Array(h).fill(c.repeat(w)));}
  const blush=(x,y,gap)=>{for(const n of [-1,1])stamp(x+n*gap-2,y,['.rrr.','rrrrr','.rrr.']);};
  function spark(x,y,c='y'){stamp(x-2,y-3,['..1..','..1..','.111.','11w11','.111.','..1..','..1..'].map(row=>row.replaceAll('1',c)));}
  function heart(x,y,c){stamp(x-3,y-2,['.11.11.','1111111','1111111','.11111.','..111..','...1...'].map(row=>row.replaceAll('1',c)));}
  // Shared reactions only. The resting features live with each character.
  function reaction(x,y,gap){
    if(!(hurt||faint))return false;
    for(const n of [-1,1]) stamp(x+n*gap-2,y,faint?
      ['k...k','.k.k.','..k..','.k.k.','k...k']:
      ['kk...','.kk..','..kk.','.kk..','kk...'],false,n>0);
    stamp(x-2,y+5,faint?['.kkk.']:['.kkk.','k...k']);
    return true;
  }
  const shoe=['...cccc..','..ccwwcc.','.cccccccc','ccccccccc','rrrrrrrrr','aaaaaaa..'];
  function feet(x,gap,y=51,tint='a'){
    for(const n of [-1,1]){
      const forward=n*stride<0;
      const dx=run?n*Math.abs(stride)*3:joy?n*3:dash>2?n*2:0;
      const dy=forward?-2:joy?-1:0;
      if(id==='snap'||id==='tang'||id==='frost'){
        body(x+gap*n+dx,y+dy,[2,3,4,4,4,3],id==='snap'?'ssdm':id==='tang'?'aatl':'bsdh');
      }else{
        stamp(x+gap*n+dx+(n>0?-4:4),y+dy,shoe.map(s=>s.replaceAll('a',tint)),true,n<0);
      }
    }
  }
  function hand(x,y,n,tone='cwwc'){
    const lift=joy?10:0, swing=n*stride*2;
    body(x+n*(joy?2:0)+(n>0&&dash>2?2:0),y-lift+swing,[1,2,3,3,3,2,1],tone);
  }
  if(run||dash>2){
    world=false;
    for(let j=0;j<Math.min(5,zone);j++){
      const x=1+(i+2*j)%5;
      bar(x,28+j*5,7+(j%2)*4,1,j%2?'c':'s');
    }
    world=true;
  }
  if(id==='tri'){
    feet(31,9,51,'a');
    // Tied headband, rising mountain of rice, toasted seaweed square.
    stamp(7,14+flick,['aaa........','aaaaaa.....','.aaaaaaa...','..ssaaaaaa.','....ttaaaaa','......tttaa','...aaaaaaa.','.aaaattt...','aaatt......','at.........'],true);
    body(31,12,[4,6,8,9,10,11,12,13,13,14,15,15,16,16,17,17,18,18,19,19,20,20,21,21,21,22,22,22,22,22,22,21,21,20,20,19,17,15,12,8]);
    stamp(16,20,['..aaaaaaa','aaaaaaa','aaaaa','aaaa','aaaa','ttt']);
    bar(20,20,24,4,'a');bar(19,24,26,1,'t');
    stamp(41,20,['aaaa','aaaaa','aaaaaa','aaaaaa','tttttt']);
    stamp(28,20,['.cc.cc.','ccccccc','.ccccc.','..ccc..','...c...']);
    stamp(22,16,['ss..s','...ss']);stamp(39,26,['ss..s']);
    body(31,43,[7,8,8,8,8,8,8,8,7,6],'eemm');
    stamp(25,45,['mmm.m','m....']);heart(31,48,'a');
    hand(12,41-wave,-1,'bsdh');hand(50,41,1,'bsdh');
    blush(33,37,13);
    if(!reaction(33,30,9)){
      for(const x of [22,40]) stamp(x,30,joy?['.....','.kkk.','kk.kk','k...k']:wink?
        ['....','....','kkkk']:['.kk.','kwkk','kkkk','kkkk','.kk.']);
      stamp(30,35,['k.....k','k.....k','.k...k.','..kkk..']);
    }
  }
  if(id==='boba'){
    feet(31,9,51,'d');
    // Striped paper straw and a little milk-foam cap.
    stamp(35+flick,6,['....eeeee','....eeeee','...ccccc.','...ccccc.','..eeeee..','..eeeee..','.ccccc...','.ccccc...','eeeee....','eeeee....'],true);
    body(31,16,[16,16,17,17,17,17,17,17,17,17,17,16,16,16,16,16,16,16,15,15,15,15,15,15,15,14,14,14,14,14,14,14,14,13,13,12,11]);
    body(31,13,[8,12,14,15,16,17,17,18,19,19,19,18],'cphw');
    stamp(16,19,['wwwww.....ww','ww........']);bar(14,23,35,1,'s');
    stamp(17,26,['hhhhhh....hhh','hhh........hh','hh..........h']);
    for(const [x,y] of [[21,46],[27,49],[34,47],[41,49],[43,43]]){
      patch(x,y-2,[1,2,2,2,1],'t');pixel(x-1,y-1,'a');
    }
    hand(14,38,-1,'ehme');hand(48,37-wave,1,'ehme');
    blush(32,37,11);
    if(!reaction(32,29,8)){
      stamp(20,29,joy||wink?['.......','.......','..kkk..','.kkkkk.','kk...kk']:
        ['..kkk..','.kkkkk.','kkkwkkk','kkwwwkk','kkkwkkk','.kkakk.','..kkk..']);
      stamp(36,31,['....kkk','..kkkk.','kkkk...','..kkkk.','....kkk']);
      stamp(30,36,['.kkk.','k...k','k...k','.kkk.']);
    }
  }
  if(id==='loaf'){
    feet(31,10,51,'d');
    body(31,11,[9,14,17,19,20,21,22,22,22,22,22,22,21,21,20,20,19,19,19,19,19,19,19,19,19,19,19,19,19,19,19,19,19,19,19,19,19,19,18,17,15]);
    body(31,15,[10,14,16,17,18,18,18,18,18,17,16,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,14,13],'aath',false);
    stamp(20,15,['..lllllllll','.lwwllllllly','lwwlllllllyy','lllllllllyyy','yyyyyyyyyyyt','tttyyyyttttt','...tttt.....']);
    if(idle&&wave>1)stamp(45,9-wave,['yyyyy','...y.','..y..','.y...','yyyyy']);
    stamp(38,21,['bb...b','....bb','..b...']);stamp(18,25,['b..bb','...b.']);
    stamp(6,43+flick,['eeeeee','eeemme','mmeeeme','..meeee','..eemme','..me...'],true);
    body(31,43,[16,18,18,18,18,17,15],'eemh');
    bar(24,44,2,5,'c');bar(27,44,1,5,'c');
    hand(14,40,-1,'atth');hand(49,40,1,'atth');
    blush(32,36,11);
    if(!reaction(32,29,8)){
      for(const x of [21,37]){
        stamp(x,27,['.ddd.']);
        stamp(x-1,30,joy?['..kkk..','.kk.kk.','kk...kk']:wink?['.......','.......','kkkkkkk']:
          ['kkkkkkk','.wkkkw.','.wkkkw.','..kkk..']);
      }
      stamp(30,37,joy?['k...k','.kkk.']:['kkkkk']);
    }
  }
  if(id==='frost'){
    feet(31,8,51,'a');
    // Syrup, a lemon wafer, a cherry and a footed festival bowl.
    stamp(42+flick,10,['.......yyl','......yyyl','.....yyyl.','....yyyl..','...yyyl...','..yyyl....','.yyyl.....','yyyl......'],true);
    body(31,15,[4,7,10,12,13,14,16,17,18,18,19,20,20,20,21,21,22,22,22,22,22,21,20,19,17,15,12]);
    patch(31,16,[4,7,10,11,12,14,15,16],'h');
    stamp(17,22,['hhhhhhhhhhhhhhhhhhhhhhhhhhhhh','hhhhh...hhhhhhh.hhhhhhh...hhh','hhh.......hhhh....hhh......hh','.hh.......hhh......hh........','...........hh................']);
    stamp(24,19,['aaa..aa...aa','..a..aa...a.']);
    stamp(25,6+flick,['.........tt','......ttt..','.....t.....','....t......','..eeiee....','.eweeete...','eweeeeee...','eeeeeeet...','teeeeett...','.teeeet....','..tttt.....'],false);
    body(31,40,[22,22,21,19,18,17,16,14,13,11,9,8,7],'eetc');
    bar(11,43,41,1,'t');bar(19,46,24,1,'p');heart(32,47,'c');
    hand(10,36-wave,-1,'bsdh');hand(50,36-wave,1,'bsdh');
    blush(32,35,12);
    if(!reaction(32,29,9)){
      for(const x of [18,38]) stamp(x,28,wink?['.........','.........','.kkkkkkk.']:
        ['...kkk...','..kkkkk..','.kk...kk.','kk.....kk']);
      stamp(28,34,joy?['kkkkkkkkk','kkkkkkkkk','.kkkkkkk.','..kkkkk..','...kkk...']:
        ['k.......k','.k.....k.','..kkkkk..']);
    }
  }
  if(id==='snap'){
    feet(31,8,51,'e');
    // The pea pod splits to reveal a night-blue ninja hood.
    stamp(6,33+flick,['aaa..............','aaaaaaa..........','.aaaaaaaaaaaaaaaa','..aaaaataaaaaaaaa','...ttttttttaaaaaa','..aat......tttttt','.at..............'],true);
    body(31,35,[6,8,9,10,11,11,12,12,12,12,12,12,11,10,9,7,5]);
    patch(32,43,[3,5,6,6,6,5,4,2],'h');
    stamp(23,6+flick,['............bbbbbb','...........bbhhhb.','...bbb....bhhhbb..','.bbhhbb..bhhbbb...','..bbhhb.bhbbb.....','...bbbsbbbb.......','......sbbs........','.......ss.........'],true);
    body(31,13,[5,8,11,13,14,15,16,17,18,18,19,19,19,19,19,19,19,19,18,18,17,16,15,14,12,10,8,6]);
    body(33,23,[10,13,14,15,15,15,15,15,14,13,11,7],'eeem',false);
    stamp(27,16,['..hhhhhh','hhhhh...','hh......']);
    body(31,38,[12,14,14,13,10],'aatr');
    stamp(30,38,['.yy.','yllt','yltt','.tt.']);
    hand(17,42,-1,'bsdh');hand(46,42-wave,1,'bsdh');
    for(const n of [-1,1])stamp(32+n*12,30,['rrr','rrr']);
    if(hurt||faint){
      for(const x of [23,39])stamp(x,26,['w...w','.w.w.','..w..','.w.w.','w...w']);
      bar(31,32,5,1,'w');
    }else{
      for(const n of [-1,1])stamp(33+n*11,25,joy?['.......','..www..','.ww.ww.','ww...ww']:wink?
        ['.......','.......','wwwwwww']:['ww.....','wwww...','.wwwww.','..www..','..www..'],false,n>0);
      stamp(31,31,['w...w','.www.']);
    }
  }
  if(id==='tang'){
    // The royal pair rides one caramel skewer. Pip sits above Tang.

    feet(31,9,51,'t');
    stamp(11,39+flick,['aaaaaa....','..allaaaaa','...aaaaaaa','..aaattttt','.att......'],true);
    body(31,24,[6,10,12,14,15,16,17,18,18,19,19,19,19,19,19,19,19,18,18,17,17,16,15,14,12,10,7,4]);
    stamp(16,31,['..hhhh','hhwww.','hww...','ww....','w.....']);
    hand(14,41,-1,'aatt');hand(49,41,1,'aatt');
    bar(23,47,17,1,'a');bar(24,48,15,1,'t');stamp(29,47,['.yyy.','ylwly','.yyy.']);
    blush(33,42,12);
    if(!reaction(33,34,8)){
      for(const x of [21,37])stamp(x,34,joy?['.......','..kkk..','.kk.kk.','kk...kk']:wink?
        ['.......','.......','.kkkkk.']:['..kkk..','.kkwkk.','kkwwwkk','kwwlwwk','kkwwwkk','.kkwkk.','..kkk..']);
      stamp(30,41,['k.....k','.k...k.','..kkk..']);
    }
    const top=stride||flick;
    body(30+top,10,[5,8,10,11,12,12,13,13,13,13,13,12,12,11,10,8,6]);
    stamp(19+top,14,['..ww','ww..','w...']);
    stamp(24+top,17,wink?['.............','kkk.......kkk']:['kk.........kk','kk.........kk','kk.........kk']);
    stamp(28+top,20,['k...k','.kkk.']);
    stamp(20+top,20,['rrr...............rrr']);
    stamp(23+top,6,['l.....ll.....l','ay...ally...ya','aay.yyaayy.yaa','.aaaaaataaaaa.','.tttttttttttt.'],true);

    spark(49,17+beat,'l');spark(12,26-beat,'a');
  }
  // New teammates. Rounded boots keep the same stride as the trainers.
  function boots(gap,tone){
    for(const n of [-1,1]){
      const spread=run?Math.abs(stride)*3:joy?3:dash>2?2:0;
      body(31+n*(gap+spread),51-(n*stride<0?2:joy?1:0),[2,3,4,4,4,3],tone);
    }
  }
  if(id==='bao'){
    // Pinched dough, two puffs of steam, and a slatted bamboo steamer.
    boots(9,'eemh');
    const steam=idle?Math.floor(i/4):flick;
    if(!down){
      stamp(16+flick,10-steam,['..ss','.ss.','.s..','..s.','..ss','.ss.','ss..']);
      stamp(42-flick,8+steam,['ww.','.ww','..w','.ww','ww.','w..']);
    }
    body(31,12,[3,6,7,7,6,9,12,14,16,17,18,19,20,20,21,21,22,22,22,22,22,22,22,21,21,20,19,18,16,14,11]);
    stamp(25,13,['.ss...ss..ss','..ds..ds..ds','..ds..ds.ds.','...s..s..s..']);
    for(const n of [-1,1])stamp(31+n*4,17,['dd....','sdd...','.ssd..','...ss.','....ss','.....s'],false,n<0);
    stamp(31,17,['d','s','s','s']);
    body(31,39,[21,21,21,20,19,19,19,19,19,19,18,17,15],'aatl');
    bar(12,42,39,1,'t');bar(13,48,37,1,'t');
    for(const x of [16,23,30,37,44]){bar(x,43,1,5,'t');bar(x+1,43,1,5,'y');}
    stamp(28,42,['.eeeee.','eecmmee','eecccee','eeecmee','eecceee','.mmmmm.'],true);
    hand(11,37-wave,-1,'bsdh');hand(51,37-wave,1,'bsdh');
    blush(32,33,13);
    if(!reaction(32,26,9)){
      for(const x of [19,37]){
        stamp(x+2,25,['ddd']);
        stamp(x,28,joy?['..kkk..','.kk.kk.','kk...kk']:['k.....k','.kk.kk.','..kkk..']);
      }
      stamp(30,32,['k...k','k...k','.kkk.']);
    }
  }
  if(id==='kueh'){
    // A pandan knot and neat horizontal layers. Blue glints in the specs.
    feet(31,10,51,'m');
    stamp(20+flick,7,['.............bbb..bb','............bhhb.bb.','...........bhhb.bb..','bb........bhsb.bb...','.bhbb....bhsb.bb....','..bhhbbb.bsb.bb.....','...bsshhbsbbb.......','.....bssbsbb........','.......bsbb.........'],true);
    body(31,15,[14,17,19,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,19,18,16]);
    for(const [y,c,side] of [[20,'c','p'],[23,'a','t'],[39,'a','t'],[42,'c','p'],[45,'a','t'],[48,'c','p']]){
      bar(11,y,39,3,c);bar(49,y,3,3,side);
    }
    stamp(15,17,['wwwwwww....ww']);
    hand(12,40,-1,'bsdh');hand(50,39-wave,1,'bsdh');
    blush(32,36,14);
    {
      for(const x of [23,41]){
        body(x,26,[2,4,5,5,5,5,5,4,3],'cmmw');
        stamp(x-4,28,['.ww','ww.']);
        if(!hurt&&!faint)stamp(x-2,29,joy||wink?['.....','.kkk.','k...k']:['.kkk.','.kkk.','.kkk.','.kkk.']);
      }
      bar(29,30,7,1,'i');bar(12,30,6,1,'e');bar(47,30,5,1,'e');
      if(!reaction(32,28,9))stamp(30,36,['k...k','.kkk.']);
    }
  }
  if(id==='yolk'){
    // A soft-boiled chick still wearing the bottom half of its shell.
    boots(8,'eete');
    stamp(24+flick,7,['..ee....ee.','.eeee..eeee','.eeee..eeee','..eee.eeee.','...eeeeee..','....eeee...'],true);
    body(31,12,[5,9,11,13,14,15,16,17,18,18,19,19,19,20,20,20,20,20,20,20,19,19,18,17,16,15,13,10,6]);
    stamp(19,19,['..wwww.','.ww....','ww.....']);stamp(26,17,['ww']);
    body(31,38,[20,20,20,19,19,18,18,17,16,15,13,12,10,8,6],'aatw');
    for(const x of [15,23,31,39,47])stamp(x-4,34,['....a....','...aaa...','..aaaaa..','.aaaaaaa.','aaaaaaaaa','aaaaaaaaa']);
    stamp(24,44,['..tt','...tt','..tt.','.tt..','tt...']);
    for(const n of [-1,1]){
      const flap=joy?8:wave+n*stride;
      stamp(31+n*16,35-flap,['...hhbb.','..hhbbbb','..hbbbbbs','.bbbbbbbs','bbbbbbss.','bbbbsss..','sssss....'],true,n<0);
    }
    blush(32,30,13);
    if(!reaction(32,23,9)){
      for(const x of [21,39])stamp(x,23,joy||wink?['.....','.kkk.','k...k']:['.kkk.','kkkkk','kwkkk','kkkkk','kkkkk','kkkkk','.kkk.']);
      stamp(28,29,['...eee...','..eelee..','.eeeeeee.','..ddddd..','...ddd...']);
    }
  }
  if(id==='taro'){
    // A shy strength trainee with root stripes and a pair of mint wraps.
    boots(9,'aash');
    stamp(24+flick,10,['.hhbb...bhhh','..hbb..bhhb.','...bb.bbbb..','....bbb.....'],true);
    body(31,14,[5,8,10,12,14,15,16,17,18,19,20,20,21,21,22,22,22,22,22,22,22,22,22,22,22,22,21,21,20,20,19,18,17,16,15,13,11,8,5]);
    for(const n of [-1,1]){
      stamp(31+n*6,19,['.sss...','...ss..','.....ss'],false,n<0);
      stamp(31+n*16,24,['ss...','ssss.','..sss'],false,n<0);
      stamp(31+n*14,43,['...ss','.sss.','ss...'],false,n<0);
    }
    patch(32,23,[7,10,12,13,14,15,16,16,17,17,17,17,17,16,16,15,13,11,8,5],'a');
    for(const n of [-1,1]){
      const ax=31+n*(joy?20:14),ay=40-(joy?11:0)+n*stride;
      body(ax,ay,[2,3,4,4,4,4,3,2],'eemc');
      bar(ax-3,ay+4,7,1,'c');
      stamp(32+n*13-2,35,['r.r.r','.r.r.']);
    }
    if(!reaction(32,28,8)){
      for(const n of [-1,1]){
        stamp(32+n*6,26,['kk..','.kkk'],false,n<0);
        stamp(32+n*8-2,29,joy||wink?['.....','k...k','.kkk.']:['.kkk.','kwkkk','kkkkk','.kkk.']);
      }
      stamp(29,35,['k.....k','.kkkkk.','..kwk..','..kkk..']);
    }
  }
  if(id==='ebi'){
    // A shrimp draped over a rice oval with a bouncing fan tail.
    feet(32,10,51,'s');
    stamp(6,10+flick,['.hhhbb.........','hhbbbbb....hhb.','hbbbbbbb..hhbbb','bbbbbbbbbhhbbbb','sbbbbbbbbhbbbbbs','.sbbbbbbbsbbbbbs','..sbbbbbbbssssss','...ssbbbbbsbsss.','.....ssbbbbbbs..','.......sbbbbbs..','........sbbbbb..','.........sbbbbb.','..........sbbbb.','...........sbbb.','...........sbbb.'],true);
    body(32,25,[12,15,17,19,20,21,22,22,22,22,22,22,22,22,22,22,22,22,22,21,21,20,20,19,18,16,13,10],'aatt');
    body(33,15,[6,11,14,16,17,18,19,20,20,21,21,21,21,20,19,16,11]);
    for(const x of [20,30,40])stamp(x,19,['hhh....','.hhh...','..hhh..','...hh..','...hhh.','....hh.','....hhh','.....hh','.....hh']);
    stamp(27,16,['wwwwwwww','ww......']);
    stamp(17,47,['tt..t','...tt']);stamp(42,48,['t..tt']);
    hand(12,41,-1,'bsdh');hand(51,40-wave,1,'bsdh');
    blush(33,43,12);
    if(!reaction(33,35,9)){
      for(const x of [21,39])stamp(x,34,joy||wink?['......','.kkkk.','kk..kk']:['.kkkk.','kwwkkk','kwwkkk','kwkkwk','.kkkk.']);
      stamp(29,40,['kkkkkkkkk','kkkkkkkkk','.kkkkkkk.','..kkkkk..','...kkk...']);
    }
  }
  if(id==='duri'){
    // Spiked husk, a soft heart and a pair of boxing gloves.
    boots(10,'ssdb');
    stamp(29+flick,7,['..tttt','.ttttt','.ttta.','ttta..','ttta..','tta...'],true);
    body(31,13,[7,10,12,14,15,16,17,18,19,20,20,21,21,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,21,21,20,20,19,18,17,16,15,13,11,8]);
    for(const n of [-1,1]){
      for(const [u,v] of [[10,11],[17,16],[22,23],[24,32],[22,41]]){
        stamp(31+n*(u+2),v,['ii.....','ihii...','ihhhii.','ishhhbb','isbbsbb','.isbb..','..is...'],false,n>0);
      }
    }
    patch(32,19,[4,7,9,11,12,13,14,14,15,15,15,16,16,16,16,16,16,16,15,15,14,14,13,12,11,9,7,5],'a');
    for(const n of [-1,1]){
      const x=31+n*(joy?19:16)+(dash>2&&n>0?4:0),y=38-(joy?11:0)+n*stride*2-(dash>2&&n>0?6:0);
      body(x,y,[2,4,5,5,5,5,5,4,3,3,3],'eemr');bar(x-3,y+8,7,1,'c');
      stamp(x-3,y+2,['.ww','w..']);
    }
    blush(32,36,11);
    if(!reaction(32,28,8)){
      for(const n of [-1,1]){
        stamp(32+n*11,26,['kk.....','kkkk...','..kkk..','....kk.'],false,n>0);
        stamp(32+n*8-2,31,joy||wink?['.kkk.','k...k']:['.kkk.','.kkk.','.kkk.']);
      }
      stamp(28,36,['k.......k','.kkkkkkk.','..kwwwk..','...kkk...']);
    }
  }
  if(id==='kopi'){
    // Enamel kopi cup with heart-shaped steam and a crescent saucer.
    feet(31,9,51,'m');
    stamp(6,25,['.....hhhhhhhh','...hhbbbbbbbb','.hhbbbbbbbbbb','hhbbbssssssss','hbbbs........','hbbs.........','hbbs.........','hbbs.........','bbbs.........','bbbs.........','bbbs.........','bbbbs........','.bbbbs.......','.sbbbbsssssss','..ssbbbbbbbbb','....sssssssss','......ddddddd'],true);
    const rise=flick+Math.floor(wave/3);
    stamp(27+flick,8-rise,['.www...www.','ww.ww.ww.ww','w...www...w','w.........w','.ww.....ww.','..ww...ww..','...ww.ww...','....www....','.....w.....','....w......','...w.......']);
    body(34,19,[17,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,18,17,17,17,17,16,16,15,14,13,12,10,8]);
    body(34,17,[12,16,18,19,19,18,16,12],'cchw');
    patch(34,19,[11,15,16,15,11],'t');
    stamp(26,20,['aaaaa..aaa','aa..caaa..','...aa.....']);
    body(32,46,[21,22,21,18,16,13,10],'eemw');
    hand(15,39-wave,-1,'bsdh');hand(52,39,1,'bsdh');
    for(const n of [-1,1])stamp(34+n*12-2,38,['pppp','pppp']);
    if(!reaction(34,29,8)){
      for(const x of [22,39])stamp(x,29,joy||wink?['.......','..www..','.ww.ww.','ww...ww']:
        ['..wwww.','.ww...w','ww..ee.','ww..ee.','ww..ee.','.ww...w','..wwww.']);
      stamp(31,37,['w.....w','.w...w.','..www..']);
    }
    spark(49,12+flick,'e');
  }
  if(id==='yue'){
    // Snow-skin mooncake, curled cloud ribbons and a floating crescent.
    boots(8,'hbsw');
    const drift=flick+Math.floor(wave/3);

    body(31,12,[6,9,11,14,16,17,18,19,20,20,21,21,21,21,22,22,22,22,22,22,22,22,22,22,22,21,21,21,21,20,20,19,18,17,16,14,11,9,6]);
    for(const [x,y] of [[16,22],[25,17],[37,17],[46,22],[12,32],[50,32],[16,42],[46,42],[25,47],[37,47]]){
      body(x,y-5,[2,4,5,6,6,6,6,6,5,4,2],'bsdh');
    }
    body(31,15,[5,8,10,11,12,13,14,15,15,16,16,17,17,17,17,17,17,17,17,17,16,16,15,15,14,13,12,11,10,8,5],'aata',false);
    patch(31,17,[4,7,9,10,11,12,13,14,14,15,15,15,15,15,15,15,15,15,14,14,13,12,11,10,9,7,4],'h');
    stamp(25,7+flick,['....aaaaa....','..aaall......','.aall........','.all......aa.','aall.....aaaa','aall......aa.','aaal.........','.aaal.......a','.aaaaaa...aa.','..taaaaaaaat.','....tttttt...'],true);
    spark(37,11+flick,'a');
    stamp(28,18,['...a...','..awa..','.aalaa.','..ata..','...t...']);
    for(const n of [-1,1]){
      stamp(31+n*25,38+drift,['..eeeee.....','.ewwwwwe....','ewweeme.....','ewe..m..ee..','ewmeee.ewee.','meewwwwweee.','.mmeeeeeemee','...mmmmmmmee'],true,n>0);
      const x=31+n*17,y=41-(joy?10:0)+n*stride;
      body(x,y,[1,3,4,4,4,3,2],'eeme');
      stamp(x-2,y+2,['.www','ww..']);
    }
    blush(32,35,11);
    if(!reaction(32,26,8)){
      for(const n of [-1,1])stamp(32+n*12,25,joy||wink?['.......','..kkk..','.kk.kk.','kk...kk']:
        ['k......','kkkkkk.','.kwwkkk','.kwkkkk','.kkkkak','.kkaatk','..kkkk.'],false,n>0);
      stamp(29,34,['k.....k','.k...k.','..kkk..']);
    }
    stamp(26,44,['....aaa....','..aaalaaa..','aattlllttaa','.tt.aaa.tt.','.....t.....']);
    spark(12,15+drift,'a');spark(53,18-drift,'e');
  }
  world=false;
  if(joy){
    heart(55,9+(i%3),'r');spark(7,12+beat,'y');spark(56,43,'l');
  }
  if(dash>2){
    const x=53+i;
    if(id==='bao')stamp(x-2,28,['..www','.ww..','ww...','.ww..','..www','...ww','..ww.']);
    if(id==='kueh')stamp(x-3,25,['bbbbbbb','ccccccc','aaaaaaa','ccccccc','bbbbbbb']);
    if(id==='yolk')spark(x,28,'y');
    if(id==='taro')heart(x,28,'e');
    if(id==='ebi')stamp(x-3,31,['..bbb..','.bhhhb.','bhh.aab','.baaaa.','..bbb..']);
    if(id==='duri')spark(x,29,'l');
    if(id==='kopi')stamp(x-3,25,['....eee','...eee.','..eee..','.eeeee.','...ee..','..ee...','.e.....']);
    if(id==='yue'){spark(x,24,'e');spark(x-1,33,'a');}
    if(id==='tri')heart(x,31,'a');
    if(id==='boba'){
      for(const dy of [-8,0,8]){
        const left=x-1-(dy?1:0);
        stamp(left,24+dy,['.sss.','swbbs','sbaas','saats','.sss.']);
      }
    }
    if(id==='loaf')stamp(x-3,24,['..lyyy.','.lyyyyt','lyyyyyt','yyaaaat','taaaatt','.ttttt.']);
    if(id==='snap')stamp(x-3,25,['...hh..','...sh..','hb.bb..','shhyhhs','..bb.bh','..hs...','..hh...']);
    if(id==='frost')stamp(x-3,22,['h..h..h','.h.h.h.','..hhh..','hhhwhhh','..hhh..','.h.h.h.','h..h..h']);
    if(id==='tang'){spark(x,31,'l');spark(x-3,23,'a');}
  }
  if(hurt)spark(52,13,'y');
  if(down){spark(19,12,'y');spark(41,11,'l');}
  return grid;
}
function drawPet(pose,look){
  const colors={};
  drawGrid(pose,look).forEach((row,y)=>{
    for(let x=0;x<SIZE;){
      const c=row[x],start=x++;
      while(x<SIZE&&row[x]===c)x++;
      if(c)colors[c]=(colors[c]||'')+'M'+start+' '+y+'H'+x+'v1H'+start+'z';
    }
  });
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" shape-rendering="crispEdges">'+Object.entries(colors).map(([c,d])=>'<path fill="'+c+'" d="'+d+'"/>').join('')+'</svg>';
}
const api={SIZE,ROSTER,makeAnim,drawPet,drawGrid};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.PulsePet=api;
})(this);
