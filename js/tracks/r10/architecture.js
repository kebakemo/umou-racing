import {seed} from './materials.js';

// Modules are drawn once on a shared sheet. One row per use, four variants.
// Straight horizontal lines form shadow gaps, window tracks and sunshades.
export function elevations(g){
  const rect=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h)};
  for(let row=0;row<4;row++)for(let col=0;col<4;col++){
    g.save();g.translate(256*col,256*row);
    const key=row*50+col;
    rect(0,0,256,256,'#edece6');
    for(let j=0;j<256;j+=row===2?8:17){
      rect(0,j,256,1,'#433f3633');rect(0,j+1,256,1,'#ffffff88');
    }
    rect(0,0,2,256,'#58596060');rect(0,0,256,14,'#54515444');
    const glass=(x,y,w,h,n)=>{
      rect(x-4,y-5,w+8,h+10,'#525b5d');
      const sky=g.createLinearGradient(0,y,0,y+h);
      sky.addColorStop(0,'#9cbed0');sky.addColorStop(.48,'#718c9b');
      sky.addColorStop(.5,'#475d62');sky.addColorStop(1,'#283339');
      rect(x,y,w,h,sky);
      for(let j=0;j<14;j++){
        const k=100*key+j,ht=(.25+.39*seed(k))*h;
        rect(x+j*w/14,y+h-ht,w/14+1,ht,'#1f2e37'+(seed(k+1)<.44?'87':'41'));
      }
      if(row===0){
        for(let j=0;j<6;j++){
          rect(x+6+j*39,y+14,25,2,'#f7f3da');rect(x+4+j*39,y+h-39,28,32,['#d0904c','#ece0d3','#415561'][(j+col)%3]);
        }
        rect(x,y+h*.26,w,4,'#8b9699');rect(x,y+h*.73,w,5,'#d7d5bc');
      }else if(col===2||row===2){
        for(let j=1;j<h*.72;j+=4)rect(x,y+j,w,3,'#c5c7c9ad');
      }else{
        rect(x,y,w*.22,h,'#b1afb18c');rect(x+w*.75,y,w*.25,h,'#c2beba94');
      }
      for(let j=1;j<n;j++){
        rect(x+j*w/n-2,y,5,h,'#38424a');rect(x+j*w/n+2,y,1,h,'#e8e6dd');
      }
      rect(x-5,y+h+5,w+10,4,'#fafaf4');rect(x-3,y+h+9,w+7,6,'#37352e57');
      rect(x,y,w,9,'#13191f72');
    };
    if(row===0)glass(6,54,244,181,4);
    if(row===1)glass(31,51,194,141,2);
    if(row===2)glass(44,62,168,104,3);
    if(row===3){
      if(col===0)glass(115,66,76,67,1);
      else if(col===1){
        rect(18,62,220,194,'#7f8587');
        for(let j=68;j<254;j+=5)rect(23,j,210,4,'#bcc1be');
      }else if(col===2)glass(22,62,48,55,1);
      rect(219,0,7,256,'#4645476e');rect(215,0,6,256,'#b7b9b6');
    }
    const ao=g.createLinearGradient(0,0,0,256);
    ao.addColorStop(0,'#1d242783');ao.addColorStop(.23,'#21232500');
    ao.addColorStop(.82,'#21232500');ao.addColorStop(1,'#1d242739');
    rect(0,0,256,256,ao);g.restore();
  }
}

// Project the mapped shop point onto the nearest local building. Only use
// a match when the point lies close enough to the footprint.
export function tagShops(ns){
  for(const [i,n] of ns.entries()){
    if(!n.shops||!n.district)continue;
    for(const shop of n.shops){
      let best=18,match;
      for(let j=i-12;j<=i+12;j++)for(const b of ns[j]?.buildings||[]){
        const {coords:c}=b;
        let x=0,z=0;
        for(let k=0;k<c.length;k+=2){x+=c[k];z+=c[k+1]}
        const distance=Math.hypot(x*2/c.length-n.x-n.nx*shop.off,z*2/c.length-n.z-n.nz*shop.off);
        if(distance<best){best=distance;match=b}
      }
      if(match)match.label=shop.label;
    }
  }
}

export function building(ctx,n,ring,house,tint,key){
  const {parts,B,board}=ctx,{label}=house;
  const [x0,,z0]=ring[0];
  const id=Math.round(x0*31+z0*11)+key;
  const distance=Math.abs((x0-n.x)*n.nx+(z0-n.z)*n.nz);
  const street=n.district&&distance<55;
  const shop=!!label;
  const home=!shop&&ring.length===4&&house.levels<=2&&seed(id)>.26;
  const floors=shop?1:house.levels;
  const base=Math.max(...ring.map(p=>p[1]),street?n.y-.23:-Infinity);
  const step=shop?4.24:home?2.97:3.38,roof=base+step*floors;
  const edges=ring.map(([x,,z],j)=>{
    const [u,,v]=ring[(j+1)%ring.length],len=Math.hypot(u-x,v-z)||.001;
    const dx=(u-x)/len,dz=(v-z)/len;
    const front=Math.abs(((x+u)*.5-n.x)*n.nx+((z+v)*.5-n.z)*n.nz);
    return {x,z,u,v,dx,dz,len,score:front-len*.21};
  });
  const main=edges.reduce((a,b)=>a.score<b.score?a:b);
  const sign=Math.sign(edges.reduce((s,e)=>s+e.x*e.v-e.z*e.u,0))||1;
  const tile=shop?0xfdf7ef:tint;
  const dark=[0x4c5154,0x374551,0x6c6259,0x545b60][Math.floor(seed(id+3)*4)];
  const accent=label?.includes('Honda')||label==='ダイハツ'?0xb62224:label==='薩摩蒸氣屋'?0x7d5138:label==='セブン-イレブン'?0x187446:label==='すき家'?0xc52a20:label==='モスバーガー'?0x28714d:0x1f537a;
  const hip=home&&main.len>5&&main.len<21;
  const mesh=B.elevation;
  const eave=ring.map(([x,,z])=>[x,roof,z]);
  for(const e of edges){
    const {dx,dz,len,x,z}=e,front=e===main;
    const ax=dz*sign,az=-dx*sign;
    const v=(s,y,t=0)=>[x+dx*s+ax*t,base+y,z+dz*s+az*t];
    const block=(s,y,t,w,h,d,col)=>parts.box(...v(s,y,t),w,h,d,col,Math.atan2(-dz,dx));
    const span=step*floors;
    B.solid.quad(v(0,-3),v(len,-3),v(len,.14),v(0,.14),0x787674);
    const cols=Math.max(1,Math.round(len/(home?4.6:3.8)));
    for(let f=0;f<floors;f++){
      const row=shop&&(front||len>8)?0:front?home?1:2:3;
      const y0=f*step+(f===0?.14:0),y1=(f+1)*step;
      for(let j=0;j<cols;j++){
        const a=j*len/cols,b=(j+1)*len/cols;
        const col=Math.floor(seed(id+j+f*13+len)*4);
        mesh.quad(v(a,y0),v(b,y0),v(b,y1),v(a,y1),tile,
          (col+.01)/4,1-(row+.99)/4,(col+.99)/4,1-(row+.01)/4);
      }
    }
    if(len<.4)continue;
    block(len/2,span-.05,0,len+.26,.21,hip?.68:.28,hip?dark:0x8b8e89);
    if(!street)continue;
    block(.12,span/2,.06,.12,span,.13,0x94928c);
    if(shop){
      block(len/2,span-.73,.25,len+.21,.94,.64,accent);
      block(len/2,span-1.12,.58,len,.075,.08,0xffca67);
      if(label==='セブン-イレブン'){
        block(len/2,span-.43,.58,len,.19,.08,0xf17b27);
        block(len/2,span-.69,.58,len,.09,.08,0xd6412e);
      }
      if(front&&len>5){
        const [a,,b]=v(len/2,0,3);
        ctx.res.field?.pool(a,b,17,true);
        block(len*.46,.29,.82,3.92,.19,1.71,0x575c5b);
        block(len*.46,2.81,.83,3.94,.17,1.74,0xe5ded0);
        for(const j of [-1,1])block(len*.46+j*1.84,1.45,1.54,.12,2.84,.12,0xb3b6b1);
      }
      if(len>5&&(front||len>8)){
        const w=Math.min(len-.5,6.6);
        const [cx,cy,cz]=v(len/2,span-.68,.59);
        board({x:cx,y:cy,z:cz,nx:-dx*sign,nz:-dz*sign,tx:-ax,tz:-az,slope:0},0,0,0,w,.78,1,'shop'+label);
      }
    }else if(front&&len>4){
      const w=Math.min(len-1,5.6);
      if(floors>1&&seed(id+8)>.37){
        block(len/2,step,.48,w,.26,1.11,0xbbb9b3);
        block(len/2,step+.53,1,w,.84,.1,0x9a9691);
        block(len/2,step+1.05,1,w,.06,.09,0x42484b);
        for(let j=-1;j<=1;j++)block(len/2+j*w*.49,step+.55,.99,.07,1.06,.12,0x595758);
      }
      block(len*.25,2.43,.30,2.13,.12,.84,dark);
      block(len*.25,1.22,.055,1.18,2.28,.19,0x54453f);
      block(len*.25+.27,1.26,.17,.31,1.79,.055,0x899fa7);
      if(len>6){
        block(len-.85,.54,.33,.91,.68,.45,0xd3d2c7);
        block(len-.94,.54,.57,.53,.53,.03,0x797e7d);
      }
    }
  }
  if(hip){
    const centre=eave.reduce((p,v)=>p.map((a,i)=>a+v[i]/4),[0,0,0]);
    const ridge=(s)=>[centre[0]+s*main.dx*main.len*.21,roof+1.68,centre[2]+s*main.dz*main.len*.21];
    const peak=([x,,z])=>ridge((x-centre[0])*main.dx+(z-centre[2])*main.dz>0?1:-1);
    for(let j=0;j<4;j++){
      const a=eave[j],b=eave[(j+1)%4];
      B.solid.quad(a,b,peak(b),peak(a),dark);
    }
  }else{
    const faces=THREE.ShapeUtils.triangulateShape(ring.map(([x,,z])=>new THREE.Vector2(x,z)),[]);
    for(const [a,b,c] of faces)B.solid.quad(eave[a],eave[b],eave[c],eave[a],0x898783);
    if(street&&main.len>8){
      const x=(main.x+main.u)/2-sign*main.dz*2,z=(main.z+main.v)/2+sign*main.dx*2;
      parts.box(x,roof+.45,z,1.75,.95,1.37,0xbdbfb8);
      parts.box(x,roof+.96,z,1.45,.09,1.1,0x545c5d);
    }
  }
}
