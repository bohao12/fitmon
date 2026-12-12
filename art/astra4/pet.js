// Beatlings / 心火灵 · 240-unit vector stage, facing right. No external assets.
(function(root){
'use strict';
const SIZE=240;
const ROSTER=[
  ['skip','Skip','小火步',1,'#ff7448','Skates on sparks'],
  ['ripple','Ripple','滴答鳐',1,'#40dbff','Surfs the pulse'],
  ['boing','Boing','弹弹芽',1,'#b8f547','Bounces on a spring'],
  ['tempo','Tempo','电音蛰',2,'#bf99ff','Conducts the beat'],
  ['sol','Sol','追日轮',2,'#ffcc44','Rolls on sunlight'],
  ['ryu','Riff','鼓点龙',3,'#53f2d0','Dances through clouds']
].map(([id,name,zh,rarity,color,tag])=>({id,kind:id,name,zh,rarity,color,tag}));

const lengths={idle:16,run:12,cheer:16,attack:12,hurt:8,hit:8,faint:12};
function makeAnim(name,zone=3){
  return Array.from({length:lengths[name]||0},(_,i)=>({
    action:name==='hit'?'hurt':name, i, phase:i/lengths[name],zone
  }));
}
const tau=Math.PI*2, sin=Math.sin, cos=Math.cos;
const r=x=>+x.toFixed(2);
const path=(d,c,stroke='none',w=0)=>`<path d="${d}" fill="${c}" stroke="${stroke}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`;
const line=(d,c,w)=>path(d,'none',c,w);
const dot=(x,y,a,c,b=a)=>`<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="${c}"/>`;
const group=(tr,s,opacity=1)=>`<g transform="${tr}" opacity="${opacity}">${s}</g>`;
const at=(x,y,s,ang=0,k=1,h=k)=>group(`translate(${r(x)} ${r(y)}) rotate(${r(ang)}) scale(${r(k)} ${r(h)})`,s);
const rot=(x,y,a,s)=>group(`rotate(${r(a)} ${x} ${y})`,s);
const star=(x,y,k,c='#fff9c4')=>at(x,y,path('M0 -12 Q2 -2 10 0 Q2 2 0 12 Q-2 2 -10 0 Q-2 -2 0 -12Z',c),0,k);
const ink='#211739', white='#ffffff';
let seq=0;
function drawPet(pose={},look=ROSTER[0],key){
  const uid='bl'+(key==null?++seq:String(key).replace(/[^a-zA-Z0-9_-]/g,''))+'_';
  let defs='',serial=0;
  function grad(...stops){
    const id=uid+serial++;
    defs+=`<linearGradient id="${id}" x1="28%" y1="0%" x2="65%" y2="100%">`+
      stops.map((c,i)=>`<stop offset="${i/(stops.length-1)}" stop-color="${c}"/>`).join('')+'</linearGradient>';
    return 'url(#'+id+')';
  }
  const {action='idle',phase=0,i=0,zone=3}=pose;
  const run=action==='run', yay=action==='cheer', hit=action==='hurt', down=action==='faint';
  const t=tau*phase, wave=sin(t), kick=run?wave:0, bob=run?Math.abs(wave):wave;
  const jump=yay?Math.max(0,-cos(t)):0;
  const punch=action==='attack'?[-.2,-.45,-.6,-.3,.55,1,1,.75,.32,.08,0,0][i]:0;
  const fall=down?Math.min(1,phase*1.65):0, recoil=hit?sin(phase*Math.PI):0;
  const blink=action==='idle'&&i===12, glow=1+.13*sin(2*t)+.035*(zone-3);
  const hot=grad('#fffbb5','#ffcd41','#ff7637');
  const ice=grad('#fdffff','#dcfbff','#93d9ff');
  const coral=grad('#ff9882','#ff5058','#cc245e');
  function heart(x,y,k=1,c='#fff6ac',a=0){
    return at(x,y,path('M0 11 C-4 7 -14 1 -12 -6 Q-9 -15 0 -8 Q9 -15 12 -6 C14 1 4 7 0 11Z',c),a,k*glow);
  }
  function face(x,y,gap,k=1,a=0,c=ink,blush='#ff8588'){
    let f='';
    for(const n of [-1,1]){
      const eye=down?line('M-6 -6L6 6M6 -6L-6 6',c,4.6):
        hit?line('M-5 -6L4 0L-5 6',c,4.4):
        yay?line('M-7 2Q0 -11 7 2',c,4.8):
        blink?line('M-6 1Q0 5 6 1',c,4.3):
        look.id==='tempo'?line('M0 -6V6','#8ffff7',10):
        look.id==='sol'?line('M-3 -5L3 0L-3 5','#ffeb82',5):
        look.id==='boing'?dot(0,0,6.6,c)+dot(-1.4,-2.3,2,white):
        look.id==='ripple'&&n===1&&phase>=.125&&phase<.375&&action==='idle'?line('M-6 1Q0 -5 6 1',c,4):
        dot(0,0,7,c,10)+dot(-1.6,-4.1,2.65,white);
      if(look.id==='ryu' && !hit && !down && !yay) f+=at(n*gap,-14,line('M-7 -4 Q0 1 7 -1',ink,3.6),0,-n,1);
      f+=at(n*gap,0,eye,0,hit?-n:1,1)+(look.id==='sol'?'':dot(n*(gap+5),12,7,blush,3.6));
    }
    f+=down?line('M-5 13H5',c,3.5):hit?dot(0,11,4,c,5):
      line(yay?'M-10 6Q0 21 10 6':'M-7 7Q0 16 7 7',c,yay?4.4:3.8);
    return at(x,y,f,a,k);
  }
  const shine=(d,w=5)=>group('',line(d,white,w),.77);
  let art='';
  if(look.id==='skip'){
    // Roller shoes have independent strides and two tiny glowing bearings.
    const shoe=dot(-9,9,6,'#88326c')+dot(10,9,6,'#88326c')+
      path('M-18 3Q-20 -14 -7 -14Q-1 -14 4 -9Q21 -9 21 3Q20 11 -13 9Q-19 9 -18 3',ice)+
      line('M-14 5H17','#ff6950',5)+line('M-1 -7L-4 -3','#ff7b4d',4);
    const fire=grad('#ffde47','#ff8431','#ff3956','#ff206e');
    const tilt=run?-18:8*wave;
    art+=at(89+kick*16,188-10*Math.max(0,kick)-jump*6,shoe,-12+kick*24,.92);
    art+=at(151-kick*16,190+10*Math.min(0,kick)-jump*4,shoe,10-kick*24);
    art+=at(188,135+(run?kick*16:wave*4)-jump*47,dot(0,0,16,coral,13)+shine('M-6 -6Q-2 -10 3 -8',3),-26);
    art+=path(`M122 176 C56 181 31 137 47 91 Q50 84 54 91 Q62 103 73 101 C47 64 ${94+tilt} 50 ${91+tilt} 20 Q${91+tilt} 13 ${99+tilt} 17 Q${139+tilt} 38 133 68 Q151 61 151 42 Q151 35 158 40 C217 92 195 175 122 176Z`,fire);
    art+=path(`M71 99 Q62 69 ${93+tilt} 46 Q${103+tilt} 39 ${99+tilt} 24 Q${130+tilt} 47 115 70 Q109 59 106 60 Q90 88 71 99Z`,'#fff18b');
    art+=path('M68 116 Q81 93 100 90 Q118 87 129 94 Q179 69 184 118 Q186 159 132 166 Q73 168 68 116Z',grad('#fff482','#ffc152','#ff8a40'));
    art+=shine('M161 57Q174 69 176 79',5);
    art+=face(132,117,25,1.12,-5,ink,'#ff705c');
    art+=heart(127,156,.83,white,-5);
    art+=at(57-kick*11,146-kick*16-50*jump,dot(0,0,19,coral,15)+shine('M-9 -5Q-5 -10 2 -10',4),-23+wave*9);
    art+=at(45+tilt,58+wave*7,path('M0 -12Q16 0 5 9Q-7 15 -8 3Q-8 -4 0 -12',hot),-22);
    art+=star(37,77+wave*5,.48);
  }
  if(look.id==='ripple'){
    const pool=grad('#b6ffff','#52edff','#2695ff','#5359ee');
    const fin=grad('#86fffb','#18c3ff','#6568f9');
    const tail=`M96 148 C43 200 5 126 40 ${89+wave*10}`;
    art+=line(tail,'#5086ff',9)+heart(41,88+wave*10,1.07,'#65f4ff',27);
    art+=rot(145,120,18*wave-18*jump,path('M120 123 Q154 37 210 52 C218 55 202 80 210 102 Q221 138 163 148Z',fin)+shine('M174 67Q183 61 194 60'));
    art+=path('M58 133 C57 78 126 57 174 89 C188 99 197 112 211 109 Q223 107 218 121 Q200 168 127 176 Q72 177 58 133Z',pool);
    art+=path('M64 136 Q98 162 147 152 Q182 149 218 118 Q201 171 128 177 Q89 181 64 136Z',ice);
    art+=face(155,122,24,1,-8,ink,'#ff9fc0');
    art+=rot(104,125,-wave*20+jump*30,path('M108 104 C68 102 49 128 22 126 Q13 125 19 138 Q44 188 89 167 Q106 157 112 140',pool)+
      path('M22 138Q59 161 102 146Q68 194 22 138','#d6ffff')+
      dot(70,127,6,white,4)+dot(54,135,4,white,3)+dot(83,118,3,white));
    art+=shine('M102 88Q119 80 132 83');
    art+=dot(76,58+wave*7,10,ice)+dot(60,39-wave*6,5,'#6ce7ff')+dot(74,55+wave*7,3,white);
  }
  if(look.id==='boing'){
    const green=grad('#f7ff87','#adf54c','#47cf52','#19ab7c');
    const dark=grad('#6be973','#0dc78c','#0da698');
    const spring=wave*(run?10:4);
    art+=at(113-kick*19,194+spring,dot(0,0,36,dark,13)+dot(0,-5,33,green,11)+shine('M-18 -9L-10 -10',3),kick*17);
    art+=at(118,140,line('M3 1C52 2 42 20 1 21S-47 38 0 39S28 49 -5 52','#1e9682',15)+
      line('M3 1C52 2 42 20 1 21S-47 38 0 39S28 49 -5 52','#b7ff62',9),kick*12,1,1+spring/50);
    art+=rot(117,75,wave*9,path('M118 79 C85 78 51 63 55 29 Q100 18 118 67 Q125 19 183 22 Q186 67 118 79',green)+
      line('M119 77Q141 47 164 38M115 73Q103 55 79 45','#41ba58',5));
    const leaf=path('M0 0Q-22 -33 -51 -20Q-38 21 0 0',dark)+line('M-4 -1L-32 -13','#baf961',4);
    art+=at(176,126,leaf,22+wave*18-jump*55,-1,1);
    art+=path('M118 59C150 57 166 79 184 106C209 154 164 169 125 163C74 179 25 151 53 105Q80 60 118 59',green);
    art+=path('M83 149Q91 116 123 122Q163 116 179 146Q166 165 126 163Q100 168 83 149','#eaff97');
    art+=face(130,109,25,1.05,3,ink,'#ff9984');
    art+=at(71,136,leaf,-20-wave*17+jump*66);
    art+=heart(127,149,.87,'#1aaf6a');
    art+=shine('M78 93Q86 79 101 76',6)+dot(70,105,3,white);
    art+=dot(194,71+wave*9,6,'#bffb50')+star(43,85-wave*5,.72);
  }
  if(look.id==='tempo'){
    const grape=grad('#ffc2fe','#bc8dff','#7954f3','#4a2cba');
    const neon=grad('#eafffb','#5cfcfa','#61abff');
    for(let n=-2;n<=2;n++){
      const x=119+26*n, y=134, length=64-11*Math.abs(n);
      const sway=sin(t+n)*13-(run?14:2);
      const tentacle=`M${x} ${y} q${-12+sway} 29 ${sway} ${length*.6} t${sway*.35} ${length*.4}`;
      art+=line(tentacle,n%2===0?'#865aff':'#df66ef',16)+
        dot(x+sway*1.35,y+length,10,n%2===0?neon:'#ffa4ee',12);
    }
    art+=rot(121,72,wave*13,line('M121 79Q96 52 116 33','#ff8de6',7)+heart(117,32,1.36,'#ff74cb',8));
    art+=path('M42 121C59 107 37 46 121 45C198 42 186 102 205 116Q226 145 176 152Q115 167 55 151Q16 142 42 121',grape);
    art+=path('M44 127Q96 151 205 124Q214 138 190 145Q108 164 51 145Q33 139 44 127',neon);
    art+=path('M76 109C76 78 106 74 140 74Q194 71 188 110Q185 137 133 135Q75 138 76 109',ink);
    art+=face(134,102,24,1,0,white,'#ed77de');
    art+=shine('M81 73Q92 62 106 62');
    art+=dot(56,111,23,'#5134ab',29)+dot(51,110,21,grape,26)+dot(49,109,14,'#432887',18);
    art+=line('M41 109V113M48 101V118M55 105V112','#5af8ff',4);
    const bolt=path('M-1 -17L-9 1H-2L-6 16L10 -4H3L9 -17Z','#ffdd63');
    art+=at(31,69+wave*9,bolt,-38)+at(202,65-wave*9,bolt,12);
  }
  if(look.id==='sol'){
    const gold=grad('#fff898','#ffdc43','#ffa017','#ff6728');
    const rim=grad('#ffefa2','#ff9624','#dd4932');
    const wing=path('M0 2C-12 -27 -49 -37 -72 -53Q-80 -30 -59 -18L-73 -20Q-72 3 -47 3L-60 10Q-31 31 0 2',ice)+
      line('M-58 -30L-28 -12M-51 -6L-26 0',white,6);
    art+=at(159,108,wing,wave*19+20-jump*45,-.87,.87);
    art+=dot(127,128,77,rim)+dot(127,128,67,'#663536')+dot(127,128,56,'#301c39');
    art+=rot(127,128,run?360*phase:wave*14,Array.from({length:12},(_,j)=>rot(127,128,j*30,line('M122 60L131 67','#ffd75e',5))).join(''));
    art+=dot(127,128,49,gold)+dot(127,128,38,'#e14b27')+dot(127,128,31,'#ff8031');
    art+=heart(128,139,1.43,'#fff4c7');
    art+=path('M81 84Q66 47 78 24Q102 35 106 52L121 15Q144 29 145 51L176 30Q183 68 159 86',gold);
    art+=path('M67 107Q65 55 134 52Q202 55 206 108Q160 133 67 107',gold);
    art+=path('M86 86Q135 68 202 81Q201 115 181 117Q151 116 145 107Q124 125 101 116Q90 111 86 86',ink);
    art+=face(147,94,24,.88,0,white,'#ffa460');
    art+=at(93,119,wing,wave*17+jump*36);
    art+=shine('M97 68Q108 63 118 63')+star(188,162,1.05)+star(206,142,.48);
  }
  if(look.id==='ryu'){
    const jade=grad('#e0ffad','#62f1d2','#00c3b3','#197fa1');
    const mane=grad('#ffdc65','#ff8145','#ff4054','#bf2773');
    const tail=103+wave*17;
    const loop=`M164 116 C208 185 128 217 102 168 C82 132 30 153 45 ${tail}`;
    art+=line(loop,'#078ea3',46)+line(loop,'#29d4bf',38)+line(loop,'#bcffcd',21)+line(loop,'#fff7b1',12);
    art+=at(45,tail, path('M0 15C-31 4 -31 -19 -17 -39L-7 -21Q-4 -43 15 -56Q26 -35 14 -17L30 -22Q30 6 0 15',mane)+
      path('M0 9Q-11 -4 -3 -18L1 -10L11 -26Q15 -3 0 9',hot),wave*18-14);
    art+=at(112,135, path('M0 14Q-29 34 -53 10Q-36 10 -36 0Q-66 -10 -55 -44Q-36 -29 -24 -37Q-57 -65 -30 -93Q-18 -63 4 -70Q41 -84 66 -54L83 -6Q94 40 38 38Z',mane),wave*5);
    for(const [x,y,a] of [[122,72,-35],[177,75,16]]){
      art+=at(x,y,line('M0 0Q-11 -22 -3 -43M-6 -22Q-20 -23 -21 -33','#ffb331',12)+line('M-2 -4Q-9 -23 -3 -43M-6 -24Q-18 -26 -21 -33','#ffed8e',6),a);
    }
    art+=path('M84 105 Q52 94 66 71Q93 70 113 89 Q166 48 200 92 Q223 132 182 153 Q124 182 89 138Z',jade);
    art+=path('M102 136C104 121 141 118 155 122Q198 106 210 125Q219 151 180 155Q117 175 102 136',ice);
    art+=face(159,116,25,1.03,-5,ink,'#ff8983');
    art+=path('M141 80L151 68L164 79L154 94Z',hot)+shine('M94 105L104 96');
    art+=line('M126 140Q108 164 77 151T33 167M194 134Q218 144 216 166','#ffdd80',4.4);
    art+=at(72,178+wave*6,dot(0,0,24,coral)+heart(0,1,1.25,'#fff7ba')+star(-15,-16,.79));
    art+=star(46,192,.62)+star(208,73,.79);
  }
  const accent=look.color;
  let fx='',back='';
  if(run||punch>.2){
    for(let j=0;j<Math.min(5,zone);j++){
      const x=12+((phase*58+j*14)%29),y=97+j*19;
      back+=group('',line(`M${x} ${y}l${44-j*3} -5`,j%2?white:accent,5-j*.4),.8-j*.1);
    }
  }
  if(yay){
    for(let j=0;j<7;j++){
      const a=j*2.4+t*.25;
      fx+=star(120+sin(a)*102,116+cos(a)*99,.54+.45*jump,j%2?accent:'#ffe978');
    }
    fx+=heart(191,37,1.1+wave*.3,'#ff5c87',20);
  }
  if(punch>.25) {
    fx+=at(207,107,star(0,0,2.3,white)+star(-11,-24,.66,accent),15,punch);
    back+=at(130,110,path('M-94 65Q106 70 85 -62Q130 74 -94 65',accent),-8,punch);
  }
  if(hit)fx+=at(191,68,star(0,0,2.15,'#ffe662')+star(-15,-5,.76),0,recoil);
  if(down) fx+=at(113,63,star(41*cos(t),9*wave,.95)+star(-41*cos(t),-9*wave,.68,'#ffd54a'),0,fall);
  const dx=run?4:14*punch-8*recoil;
  const dy=run?9-bob*12:4*wave-10*jump+19*fall+6*recoil;
  const angle=run?10+3*kick:-3*wave+jump*9+punch*16-15*recoil-66*fall;
  const scale=1-.14*Math.abs(punch)-.18*fall-(run?.07:0)-.085*jump-.09*recoil;
  const stretch=run?1-.045*cos(t*2):1+.022*wave+.035*jump;
  const actor=at(120+dx,120+dy,group('translate(-120 -120)',art),angle,scale/stretch,scale*stretch);
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><defs>'+defs+'</defs>'+back+actor+fx+'</svg>';
}
const api={ROSTER,SIZE,makeAnim,drawPet};
if(typeof module!=='undefined' && module.exports) module.exports=api;
else root.PulsePet=api;
})(this);
