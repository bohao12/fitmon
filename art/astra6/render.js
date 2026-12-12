const fs=require('node:fs'),path=require('node:path');
const {Resvg}=require('@resvg/resvg-js');
const {drawPet,ROSTER,makeAnim}=require('./pet');
const out=path.join(__dirname,'out');
fs.mkdirSync(out,{recursive:true});
const ink='#171725',white='#fff5e7',dim='#b3bfd4',mint='#bafa68';
const box=(x,y,w,h,c)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`;
const text=(x,y,t,size,c=white,anchor='middle')=>`<text x="${x}" y="${y}" font-size="${size}" font-family="Segoe UI,Microsoft YaHei" font-weight="700" fill="${c}" text-anchor="${anchor}">${String(t).replaceAll('&','&amp;')}</text>`;
function sprite(id,x,y,k,a='idle',n=0,flip=false){
  const art=drawPet(makeAnim(a)[n],ROSTER[id]);
  return `<g transform="translate(${x+(flip?64*k:0)} ${y}) scale(${flip?-k:k} ${k})">`+art.replace('<svg ','<svg width="64" height="64" ')+'</g>';
}
function save(name,w,h,content,bg=ink){
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">`+(bg?box(0,0,w,h,bg):'')+content+'</svg>';
  fs.writeFileSync(path.join(out,name+'.png'),new Resvg(svg).render().asPng());
}
const header=(w,title)=>text(42,56,'元气站台   SNACKLINE',30,white,'start')+text(w-42,54,title,17,mint,'end');
const star=(x,y,k,c)=>['...1...','..111..','1111111','.11111.','..111..','.11.11.','.1...1.'].map((r,j)=>[...r].map((v,i)=>v==='.'?'':box(x+(i-3)*k,y+(j-3)*k,k,k,c)).join('')).join('');
const rating=(x,y,n)=>Array.from({length:n},(_,j)=>star(x+(j-(n-1)/2)*28,y,3,'#ffcf4a')).join('');
const route=(x,y,w,c)=>box(x,y,w,6,c)+[0,1,2].map(j=>box(x+w*j/2-11,y-8,22,22,c)+box(x+w*j/2-5,y-2,10,10,ink)).join('');
let lineup=header(1080,'FITMON    /    STATION COLLECTION')+route(180,371,720,'#647197')+route(180,785,720,'#647197'),phone='',faces='',motion=header(1260,'FITMON    /    MOTION');
const anim=[['idle',0],['run',2],['cheer',5],['attack',5],['hurt',2],['faint',9]];
ROSTER.forEach((l,j)=>{
  const x=180+(j%3)*360,y=65+Math.floor(j/3)*414;
  lineup+=sprite(j,x-160,y,5)+text(x,y+359,l.name+'  '+l.zh,25,l.color)+rating(x,y+388,l.rarity);
  phone+=sprite(j,16+j*80,8,1)+sprite(j,16+j*80,88,1);
  const fx=(j%3)*400,fy=Math.floor(j/3)*300;
  const [cx,cy]=[[33,34],[32,34],[32,33],[32,33],[33,28],[32,29]][j];
  faces+=`<svg x="${fx+8}" y="${fy+8}" width="384" height="284" viewBox="0 0 384 284">`+
    box(0,0,384,284,'#26253a')+sprite(j,192-cx*8,142-cy*8,8)+'</svg>';
  motion+=text(28,211+192*j,l.name,16,l.color,'start');
  anim.forEach(([a,n],i)=>{
    if(!j)motion+=text(196+192*i,102,a.toUpperCase(),15,dim);
    motion+=sprite(j,100+192*i,111+j*192,3,a,n);
  });
});
save('lineup',1080,898,lineup);
save('phone',496,160,box(0,80,496,80,white)+phone,'#000');
save('faces',1200,600,faces);
save('animations',1260,1280,motion);

// A black 466 px display, with three physical pixels per sprite pixel.
const ring=(x,y,r,c)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const heart=(x,y,k)=>['.11.11.','1111111','1111111','.11111.','..111..','...1...'].map((s,j)=>[...s].map((v,i)=>v==='.'?'':box(x+i*k,y+j*k,k,k,'#ff5b76')).join('')).join('');
let watch=header(1536,'466 PX   /   HOME     •     WORKOUT     •     CAPSULE');
for(let j=0;j<3;j++){
  const x=256+512*j,y=335;
  watch+=ring(x,y,244,'#464755')+ring(x,y,241,'#29293a')+ring(x,y,233,'black');
  if(j===0){
    watch+=text(x,y-125,'08:15',69)+text(x,y-91,'星期六    12 / 12',20,dim)+sprite(0,x-96,y-93,3,'idle',7)+
      box(x-86,y+111,172,56,mint)+box(x-92,y+117,184,44,mint)+text(x,y+148,'开始运动',24,ink);
  }else if(j===1){
    for(let q=0;q<50;q++){
      const angle=(-134+q*5.45)*Math.PI/180;
      const size=q>=30&&q<40?13:9;
      watch+=box(Math.round(x+213*Math.sin(angle)-size/2),Math.round(y-213*Math.cos(angle)-size/2),size,size,
        ['#649aff','#24dbcd','#bfed65','#ff8057','#343045'][Math.floor(q/10)]);
    }
    watch+=heart(x-78,y-159,5)+text(x+19,y-118,'156',60)+text(x,y-84,'ZONE  4',20,'#ff8057')+
      sprite(4,x-96,y-78,3,'run',6)+text(x,y+140,'16:42',48)+text(x,y+181,'+248 能量',24,mint);
  }else{
    watch+=text(x,y-123,'今日孵化',28,mint)+sprite(5,x-96,y-92,3,'cheer',5)+rating(x,y+95,3)+
      text(x,y+145,'糖葫双宝',27)+text(x,y+175,'Tang & Pip',19,dim);
    for(let t=0;t<10;t++)watch+=star(x+(t%2?1:-1)*(130+t%3*15),y+Math.floor(t/2)*52-110,2,t%3?mint:'#ffd458');
  }
}
save('watch',1536,616,watch);

// Pixel-built train platform. Opposing sprites occupy 6x tiles.
let battle=header(1280,'STATION BATTLE   /   ROUND 02');
const steel='#48446b',deep='#282846',haze='#393b62',gold='#ffca51';
battle+=box(0,94,1280,428,deep)+box(0,260,1280,234,haze);
for(let j=0;j<35;j++){
  const x=j*38,y=260+(j*83)%138;
  battle+=box(x,y,36,200,deep);
  for(let n=0;n<9;n++)if((j+n)%3)battle+=box(x+6+n%2*15,y+10+Math.floor(n/2)*17,7,7,j%3?steel:'#a86a68');
}
battle+=box(0,246,1280,10,ink)+box(0,256,1280,4,'#827eab');
for(let x of [48,554,706,1212]){
  battle+=box(x,256,20,250,ink)+box(x+4,260,6,244,steel)+box(x-7,256,34,20,ink);
}
battle+=box(0,481,1280,30,ink)+box(0,493,1280,6,'#858bbb')+box(0,511,1280,209,steel);
for(let j=0;j<5;j++)battle+=box(0,516+j*13+j*j*6,1280,4,deep);
for(let x=0;x<1280;x+=96)battle+=box(x,528,82,10,gold);
battle+=box(0,94,1280,142,'#21213a')+box(0,221,1280,5,steel)+box(540,94,200,128,ink);
for(const [j,x,hp] of [[1,52,23],[3,790,16]]){
  const l=ROSTER[j];
  battle+=text(x,145,l.name+'   '+l.zh,29,l.color,'start')+text(x+430,145,'Lv. '+(j===1?8:10),19,dim,'end');
  for(let k=0;k<27;k++)battle+=box(x+k*16,171,13,22,k<hp?l.color:steel);
}
battle+=text(640,158,'VS',43)+text(640,196,'西门站',18,gold);
for(const x of [344,934])battle+=box(x-122,560,244,18,deep)+box(x-90,578,180,6,deep);
battle+=sprite(1,165,227,6,'attack',5)+sprite(3,719,229,6,'hurt',2,true);
battle+=star(637,400,14,'#ff8b46')+star(637,400,8,'#fff2b5')+star(581,455,4,gold)+star(691,334,4,gold);
battle+=text(1060,309,'−86',42,gold)+box(0,637,1280,83,ink)+text(640,690,'珍珠连击    /    Pearl Rush',26,ROSTER[1].color);
save('battle',1280,720,battle);

