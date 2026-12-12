const fs=require('node:fs'),path=require('node:path');
const {Resvg}=require('@resvg/resvg-js');
const {drawPet,ROSTER,makeAnim}=require('./pet');
const ideas=require('./ideas');
const out=path.join(__dirname,'out');
fs.mkdirSync(out,{recursive:true});
const bg='#121422',white='#fff5e7',dim='#a4aec9',mint='#bcf575';
const box=(x,y,w,h,c)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`;
const text=(x,y,t,size,c=white,anchor='middle')=>`<text x="${x}" y="${y}" font-size="${size}" font-family="Segoe UI,Microsoft YaHei" font-weight="700" fill="${c}" text-anchor="${anchor}">${String(t).replaceAll('&','&amp;')}</text>`;
function sprite(l,x,y,k,a='idle',n=0){
  return `<g transform="translate(${x} ${y}) scale(${k})">`+drawPet(makeAnim(a)[n],l).replace('<svg ','<svg width="64" height="64" ')+'</g>';
}
function save(name,w,h,content){
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">`+box(0,0,w,h,bg)+content+'</svg>';
  fs.writeFileSync(path.join(out,name+'.png'),new Resvg(svg).render().asPng());
}
const star=(x,y)=>['...1...','..111..','1111111','.11111.','..111..','.11.11.','.1...1.'].map((r,j)=>[...r].map((v,i)=>v==='.'?'':box(x+(i-3)*2,y+(j-3)*2,2,2,'#ffcf4a')).join('')).join('');
const rating=(x,y,n)=>Array.from({length:n},(_,j)=>star(x+(j-(n-1)/2)*20,y)).join('');
const header=(w,t)=>text(36,53,'FitMon   燃燃兽',30,white,'start')+text(w-36,51,t,16,mint,'end');
let lineup=header(1540,'14 FRIENDS    /    8 NEW'),faces=header(1440,'NEW FACES    /    08'),motion=header(1300,'MOVES    /    06');
const anim=[['idle',0],['run',2],['cheer',5],['attack',5],['hurt',2],['faint',9]];
ROSTER.forEach((l,j)=>{
  const x=110+(j%7)*220,y=84+Math.floor(j/7)*300;
  const idea=ideas[l.id];
  lineup+=box(x-104,y,208,284,idea?'#20253a':'#1b1d2c')+sprite(l,x-96,y+24,3)+
    text(x,y+238,l.name+'  '+(idea?.zh||['跑跑团','桃气啵','慢吐司','豌豆侠','笑冰冰','糖葫双宝'][j]),20,l.color)+rating(x,y+262,l.rarity);
  if(!idea)return;
  lineup+=box(x-94,y+10,52,20,mint)+text(x-68,y+25,'NEW',13,bg);
  const k=j-6,fx=360*(k%4),fy=76+Math.floor(k/4)*358;
  const [cx,cy]=[[32,31],[32,32],[32,29],[32,33],[33,38],[32,32],[34,33],[32,31]][k];
  faces+=`<svg x="${fx+8}" y="${fy}" width="344" height="286" viewBox="0 0 344 286">`+
    box(0,0,344,286,'#23253a')+sprite(l,172-cx*8,143-cy*8,8)+'</svg>'+
    text(fx+180,fy+322,l.name+'   '+idea.zh,22,l.color);
  motion+=text(28,221+192*k,l.name,19,l.color,'start');
  anim.forEach(([a,n],i)=>{
    if(!k)motion+=text(225+192*i,100,a.toUpperCase(),16,dim);
    motion+=sprite(l,129+192*i,111+k*192,3,a,n);
  });
});
save('lineup',1540,690,lineup);
save('faces',1440,792,faces);
save('animations',1300,1664,motion);
save('phone',768,96,box(0,0,768,96,'black')+ROSTER.slice(6).map((l,j)=>sprite(l,16+j*96,16,1)).join(''));
