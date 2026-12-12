// FitMon pets: hand-placed 64x64 pixel art (designed by GPT-6.3 Astra, art/astra6). One character per tile,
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
  ['luna','tang','hawthorn','Tang & Pip',3,'#ff535b','The inseparable climbing team']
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
  tang:'ff5250 e52946 a62449 ff9680 ffca41 e37a25 71e38a 1aa07c'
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
  world=false;
  if(joy){
    heart(55,9+(i%3),'r');spark(7,12+beat,'y');spark(56,43,'l');
  }
  if(dash>2){
    const x=53+i;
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
