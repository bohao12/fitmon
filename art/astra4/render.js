const fs=require('node:fs'),path=require('node:path');
const {Resvg}=require('@resvg/resvg-js');
const {ROSTER,drawPet,makeAnim}=require('./pet');
const out=path.join(__dirname,'out');
fs.mkdirSync(out,{recursive:true});
const black='#0a0b14', snow='#f5f4ff', dim='#999db9', mint='#baff64';
const box=(x,y,w,h,c,r=0)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}"/>`;
const circle=(x,y,r,c)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const label=(x,y,str,size=18,color=snow,anchor='start',weight=700)=>`<text x="${x}" y="${y}" fill="${color}" text-anchor="${anchor}" font-family="Segoe UI,Microsoft YaHei" font-size="${size}" font-weight="${weight}">${str}</text>`;
const sprite=(id,x,y,size,anim='idle',frame=0,mirror=false,zone=4)=>{
  const svg=drawPet(makeAnim(anim,zone)[frame],ROSTER[id]);
  return `<g transform="translate(${x+(mirror?size:0)} ${y}) scale(${mirror?-1:1} 1)">`+svg.replace('<svg ',`<svg width="${size}" height="${size}" ` )+'</g>';
};
function save(name,w,h,body,bg=black){
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">`+box(0,0,w,h,bg)+body+'</svg>';
  fs.writeFileSync(path.join(out,name+'.png'),new Resvg(svg).render().asPng());
}
const stars=(x,y,n,c)=>Array.from({length:n},(_,j)=>`<path transform="translate(${x+(j-(n-1)/2)*22} ${y})" fill="${c}" d="M0 -9 L3 -3 L9 -2 L5 2 L6 8 L0 5 L-6 8 L-5 2 L-9 -2 L-3 -3Z"/>`).join('');
const header=(title,tag,w)=>label(46,65,title,36)+label(w-46,63,tag,17,mint,'end');
let lineup=header('心火灵   Beatlings','FITMON     /     01      THE HATCHERY',1140);
ROSTER.forEach((l,j)=>{
  const x=210+360*(j%3),y=98+358*Math.floor(j/3);
  lineup+=box(x-170,y,340,340,'#151622',32)+sprite(j,x-130,y+4,260)+stars(x,y+266,l.rarity,l.color)+
    label(x,y+310,l.name+'   '+l.zh,26,snow,'middle');
});
save('lineup',1140,828,lineup);
let motion=header('动作   Motion','FITMON     /     02      MOVEMENT',1332);
const actions=[['idle',3],['run',3],['cheer',8],['attack',5],['hurt',4],['faint',11]];
actions.forEach(([a,f],j)=>{
  motion+=label(233+194*j,126,a.toUpperCase(),17,dim,'middle');
  ROSTER.forEach((l,k)=>{
    const y=144+k*183;
    if(!j)motion+=box(24,y,1284,177,k%2?'#11121d':'#171924',18)+label(50,y+94,l.name,20,l.color);
    motion+=sprite(k,141+194*j,y-4,185,a,f);
  });
});
save('animations',1332,1260,motion);

// Three actual-size 466 px watch faces: wake, live workout, capsule reward.
const arc=(x,y,r,a,b,c,w)=>{
  const point=t=>[x+r*Math.sin(t*Math.PI/180),y-r*Math.cos(t*Math.PI/180)];
  return `<path d="M${point(a)}A${r} ${r} 0 ${b-a>180?1:0} 1 ${point(b)}" stroke="${c}" fill="none" stroke-linecap="round" stroke-width="${w}"/>`;
};
const heart=(x,y,k,c)=>`<path transform="translate(${x} ${y}) scale(${k})" fill="${c}" d="M0 11 C-4 7 -14 1 -12 -6 Q-9 -15 0 -8 Q9 -15 12 -6 C14 1 4 7 0 11Z"/>`;
let watch=header('燃燃兽   FitMon','AMOLED    /    466 PX',1560);
for(let j=0;j<3;j++){
  const x=270+510*j, y=352;
  watch+=circle(x,y,243,'#454550')+circle(x,y,240,'#252533')+circle(x,y,233,'#000');
  if(j===0){
    watch+=label(x,y-134,'07:28',65,snow,'middle')+label(x,y-97,'周六    12 / 12',21,dim,'middle')+
      sprite(0,x-100,y-94,200,'idle',2)+
      box(x-90,y+115,180,58,mint,29)+label(x,y+154,'开始运动',25,black,'middle');
  }
  if(j===1){
    ['#599dff','#4fd8c3','#c3f459','#ff8142','#34343a'].forEach((c,k)=>{
      watch+=arc(x,y,215,-135+k*55,-85+k*55,c,k===3?15:10);
    });
    watch+=heart(x-69,y-140,1.05,'#ff5576')+label(x+10,y-120,'154',61,snow,'middle')+
      label(x,y-85,'ZONE  4',21,'#ff8847','middle')+sprite(1,x-100,y-85,200,'run',9)+
      label(x,y+132,'18:42',46,snow,'middle')+label(x,y+174,'+ 326 能量',25,mint,'middle');
  }
  if(j===2){
    for(let q=0;q<28;q++)watch+=arc(x,y,195-(q%3)*12,q*13,q*13+1,q%2?'#f4bf52':'#44d5b6',q%3+2);
    watch+=label(x,y-129,'今日孵化',27,mint,'middle')+sprite(5,x-114,y-115,228,'cheer',8)+
      stars(x,y+107,3,'#ffd84a')+label(x,y+157,'鼓点龙   Riff',30,snow,'middle');
  }
}
save('watch',1560,640,watch,'#151622');

// Night track: stadium lanes, windows, crowd lights, health bars.
let battle=`<defs>
<linearGradient id="sky" x2="0%" y2="100%"><stop stop-color="#111125"/><stop offset="1" stop-color="#3d2962"/></linearGradient>
<linearGradient id="ground" x2="0%" y2="100%"><stop stop-color="#2f2851"/><stop offset="1" stop-color="#0e1021"/></linearGradient>
<linearGradient id="sweep"><stop stop-color="#ff7165" stop-opacity="0"/><stop offset="1" stop-color="#ffb965"/></linearGradient>
</defs>`+box(0,0,1280,540,'url(#sky)');
battle+=label(48,59,'城市擂台    /    City Arena',26)+label(1232,58,'ROUND   02',19,mint,'end');
for(let i=0;i<36;i++){
  const y=352+48*Math.sin(i*8.25)+17*Math.cos(i);
  battle+=box(i*37,y,34,182,'#191835');
  for(let k=0;k<6;k++)if((i+k)%3)battle+=box(6+i*37+k%2*13,y+10+Math.floor(k/2)*17,7,5,k%2?'#534582':'#403972');
}
battle+=box(0,474,1280,246,'url(#ground)')+box(0,460,1280,14,'#191932');
for(let i=0;i<80;i++)battle+=box(i*16,463,10,4,i%7===0?'#f688bc':'#725ab4');
for(let i=0;i<4;i++)battle+=box(0,497+i*i*17,1280,2,'#463969');
for(let i=-8;i<=8;i++)battle+=`<path d="M${640+i*145} 720L${640+i*39} 474" stroke="#3b305d" stroke-width="2"/>`;
for(const [x,n,hp] of [[56,0,.78],[754,3,.58]]){
  const l=ROSTER[n];
  battle+=label(x,126,l.name+'   '+l.zh,28,l.color)+label(x+470,124,'Lv. '+(n===0?12:14),21,snow,'end')+
    box(x,146,470,17,'#423557',9)+box(x,146,470*hp,17,l.color,9);
}
battle+=label(640,150,'VS',33,snow,'middle');
for(const x of [386,913])battle+=`<ellipse cx="${x}" cy="565" rx="220" ry="44" fill="#18142f" stroke="#655490" stroke-width="3"/><ellipse cx="${x}" cy="563" rx="138" ry="24" fill="#0b0c1d"/>`;
battle+='<path d="M130 403L535 356L131 443Z M58 463L411 426L206 462Z M170 334L438 325L376 307Z" fill="url(#sweep)"/>';
battle+=sprite(0,233,182,400,'attack',5)+sprite(3,713,192,396,'hurt',4,true);
battle+='<path d="M584 413Q673 391 656 295Q699 367 762 333Q724 393 771 421L711 421L690 495L661 425L598 469L635 410Z" fill="#ff8555"/><path d="M621 402L672 385L680 343L700 384L736 363L707 399L723 410L691 406L685 446L672 410Z" fill="#fff3a4"/>';
battle+=label(1050,235,'−128',45,'#ffdf80','middle')+
  box(458,628,364,54,'#17152d',27)+label(640,663,'火花冲刺   ·   Spark Dash',22,'#ffbd78','middle');
save('battle',1280,720,battle);

// Phone-size proof on two surfaces, plus the actual transparent 64 px strip.
const strip=ROSTER.map((l,i)=>sprite(i,i*64,0,64)).join('');
const icons='<svg xmlns="http://www.w3.org/2000/svg" width="384" height="64">'+strip+'</svg>';
fs.writeFileSync(path.join(out,'icons.png'),new Resvg(icons).render().asPng());
save('phone',432,184,box(0,92,432,92,'#f6f6ff')+
  '<g transform="translate(24 14)">'+strip+'</g><g transform="translate(24 106)">'+
  ROSTER.map((l,i)=>sprite(i,i*64,0,64)).join('')+'</g>');
