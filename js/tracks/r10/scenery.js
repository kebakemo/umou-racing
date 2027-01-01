import {setback} from './schoolRoad.js';
import {schoolMesh} from './schoolMesh.js';
import {frontage,station} from './frontage.js';
import {building,tagShops} from './architecture.js';
import {point as at,seed} from './materials.js';

// Simplified extrusions on surveyed footprints. Leave the pavement clear even
// where the estimated lane widths disagree with mapped building setbacks.
function footprint(ctx,i,coords,levels,house){
  const {ns,B,ground}=ctx,p=ns[i],ring=[];
  let y=-Infinity,base=Infinity;
  for(let k=0;k<coords.length;k+=2){
    const x=coords[k],z=coords[k+1],h=ground(x,z);
    const d=(x-p.x)*p.nx+(z-p.z)*p.nz;
    if(Math.abs(d)<p.hw+1.6)return;
    if(!levels&&ns.school&&d>19&&Math.abs(i-ns.school.index)<148&&ns.school.rows.some(r=>Math.hypot(x-r.x,z-r.z)<6))return;
    y=Math.max(h,y);base=Math.min(h,base);ring.push([x,h,z]);
  }
  const h=levels*3.3+.45,roof=y+h;
  const tint=[0xebe5dc,0xc7c7be,0xffffff,0xe3d3bd,0xa9b0b9,0xb69e90][i%6];
  if(p.district&&levels&&B.elevation){
    if(house.label==='Eneos')station(ctx,p);
    else building(ctx,p,ring,house,tint,i);
    return;
  }
  const top=ring.map(([x,b,z])=>[x,levels?roof:b+.14,z]);
  const faces=THREE.ShapeUtils.triangulateShape(ring.map(([x,,z])=>new THREE.Vector2(x,z)),[]);
  for(const [a,b,c] of faces)B.solid.quad(top[a],top[b],top[c],top[a],levels?0x676e70:0x6c7174);
  if(!levels)return;
  for(let j=0;j<ring.length;j++){
    const k=(j+1)%ring.length,[x,,z]=ring[j],[u,,v]=ring[k];
    const cols=Math.max(1,Math.round(Math.hypot(x-u,z-v)/4.3));
    const bottom=base-2;
    const sill=y+.2;
    B.solid.quad([x,bottom,z],[u,bottom,v],[u,sill,v],[x,sill,z],0x8e8b7e);
    B.wall.quad([x,sill,z],[u,sill,v],top[k],top[j],tint,0,0,cols,levels);
    if(i%4===0){
      const stripe=levels===1?roof-.64:y+3.14;
      const col=[0x124f80,0x96362a,0x376951][i%3];
      B.paint.quad([x,stripe,z],[u,stripe,v],[u,stripe+.42,v],[x,stripe+.42,z],col);
    }
  }
}

export function indexScenery(data,ns){
  const start=data.names['森南'],end=data.names['宮島北'];
  ns.forEach((n,i)=>{n.district=(i>=start-100&&i<=end+100)||Math.abs(i-data.names['姶良小入口'])<106});
  for(const [i,levels,...poly] of data.build){
    const coords=ns.school&&Math.abs(i-ns.school.index)<148?setback(ns.school.rows,poly,7.45):poly;
    (ns[i].buildings??=[]).push({levels,coords});
  }
  for(const [i,...coords] of data.parking)(ns[i].lots??=[]).push(coords);
  for(const [i,off,label] of data.shops)(ns[i].shops??=[]).push({off,label});
  tagShops(ns);
  for(const [name,i] of Object.entries(data.bridges))ns[i].bridgeName=name;
  for(const i of data.poles)ns[i].lamp=true;
  for(const line of data.rail){
    for(let k=1;k<line.length;k++)(ns[line[k][0]].rails??=[]).push([line[k-1],line[k]]);
  }
}

function railway(ctx,a,b){
  const {B,ground,ns}=ctx;
  const dx=b[1]-a[1],dz=b[2]-a[2],l=Math.hypot(dx,dz);
  if(l<.1||l>160)return;
  function point([i,x,z],u,h){
    const p=ns[i],d=Math.hypot(x-p.x,z-p.z);
    const y=Math.min(ground(x,z)+.43,d<p.hw+3?p.y-.6:p.y+12);
    return [x-u*dz/l,y+h,z+u*dx/l];
  }
  function strip(offset,width,h,col){
    B.solid.quad(point(a,offset-width,h),point(a,offset+width,h),point(b,offset+width,h),point(b,offset-width,h),col);
  }
  strip(0,1.9,0,0x645c52);
  for(const side of [-1,1])strip(side*.534,.06,.15,0x999c98);
}

export function scenery(ctx,i,box){
  const {ns,B,board,ground,parts}=ctx,p=ns[i],q=ns[i+1];
  if(p.site?.index===i)frontage(ctx,p.site);
  if(i===ns.school?.index)schoolMesh(ctx);
  if(p.site&&p.site===q.site){
    // The DEM is lowered under the road. Extend level forecourts over
    // the excavated margin, then taper back to the original terrain.
    for(const side of [-1,1]){
      const boundary=(n,d)=>{
        const a=at(n,side*d),groundY=ground(a[0],a[2])+.09;
        const blend=Math.min(1,Math.max(0,Math.min(n.s-n.site.start,n.site.end-n.s)/19));
        a[1]=groundY+blend*((n.y-.17)-groundY);
        return a;
      };
      const a=boundary(p,p.hw+p.walk),b=boundary(q,q.hw+q.walk);
      const c=boundary(p,39),d=boundary(q,39);
      B.solid.quad(a,b,d,c,0x878683);
      const u=at(p,side*55),v=at(q,side*55);
      u[1]=ground(u[0],u[2])-.15;v[1]=ground(v[0],v[2])-.15;
      B.solid.quad(c,d,v,u,0x76756b);
    }
  }
  for(const house of p.buildings||[])footprint(ctx,i,house.coords,house.levels,house);
  for(const lot of p.lots||[])footprint(ctx,i,lot,0);
  for(const [a,b] of p.rails||[])railway(ctx,a,b);
  if(p.tunnel)return;
  for(const side of [-1,1]){
    const x=side*p.hw,y=side*q.hw;
    const ext=p.bridge?1.03:p.coast?1.03:2.44;
    const X=x+side*ext,Y=y+side*ext;
    if(!p.site||p.site!==q.site){
      B.solid.quad(at(p,x,-.05),at(q,y,-.05),at(q,Y,-.05),at(p,X,-.05),0x6b6a61);
      if(!p.open[side===1?1:0])B.solid.quad(at(p,X,.134),at(q,Y,.134),at(q,Y,p.bridge?-.9:-2),at(p,X,p.bridge?-.9:-2),0x78766d);
      if(p.bridge){
        if(i%13===0)box(x*.62,-p.y*.5-1.1,0,1.2,p.y+1,1.55,0x888981);
        continue;
      }
      if(p.open[side===1?1:0])continue;
      if(!p.coast){
        // Driveway aprons and paved frontages.
        const a=at(p,X,.07),b=at(q,Y,.07),u=at(p,X+side*7),v=at(q,Y+side*7);
        u[1]=ground(u[0],u[2])+.16;v[1]=ground(v[0],v[2])+.16;
        B.solid.quad(a,b,v,u,0x777877);
      }
    }else if(Math.abs(p.s)<30||p.open[side===1?1:0])continue;
    // Cantilevered blue direction signs, clear of the swept traffic envelope.
    const dir=-side,near=ns[i+dir*52];
    if(i%356===33&&p.gap>18){
      const pole=side*(p.hw+.72);
      box(pole,1.68,0,.085,3.4,.085,0x889292);
      board(p,pole,3.2,-dir*.06,.89,.85,dir,'route10');
    }
    if(near?.signal&&p.gap>24){
      const x0=side*(p.hw+.72),dest=dir>0?(i<9850?'鹿児島':'鹿児島市街'):(i>4000?'姶良':'加治木');
      box(x0,3.7,0,.23,7.4,.23,0x777d81);
      box(x0+dir*1.9,6.43,0,4,.17,.19,0x737982);
      box(x0+dir*3,6.4,0,5.04,1.13,.16,0x626971);
      board(p,x0+dir*3,6.4,-dir*.09,5,1.1,dir,near.signal==='東岩原'?(dir>0?'turn右':'turn左'):'to'+dest);
    }
    if(p.lamp||(i%24===0&&!p.coast)){
      const pole=side*(p.hw+(p.site ? .36 : .68));
      if(p.district){
        const [x,,z]=at(p,pole+dir*2);
        ctx.res.field?.pool(x,z,19);
      }
      box(pole,4.1,0,.14,8.2,.14,0x717a7c);
      box(pole+dir*.92,8.14,0,1.94,.105,.11,0x7b848e);
      box(pole+dir*2,8.1,0,1,.18,.39,0x596063);
      B.lamp.quad(...[[-.4,-.17],[.4,-.17],[.4,.17],[-.4,.17]].map(([u,d])=>at(p,pole+dir*2+u,8,d)),0xfff4df);
    }
    if(!p.coast&&side===1&&i%17===0&&p.gap>13){
      const offset=p.hw+1.95;
      box(offset,5.6,0,.23,11.5,.23,0x626567);
      if(p.district){
        box(offset,1.1,0,.263,1.91,.263,0x41464a);
        for(let j=0;j<4;j++)box(offset,.43+j*.42,0,.27,.17,.27,0xe0aa43);
        for(const h of [6.2,7.25,8.4,9.4,10.55])box(offset,h,0,.29,.09,.29,0x535756);
        if(i%2){
          box(offset+.35,8.03,0,.52,.92,.61,0x828783);
          box(offset+.35,8.54,0,.6,.115,.67,0x5b6364);
        }
      }
      for(const h of [8.6,10.65]){
        box(offset,h,0,1.84,.115,.14,0x393d40);
        let j=i+17;
        while(ns[j]&&(ns[j].gap<=13||(ns[j].site&&Math.abs(ns[j].s)<30)||ns[j].open[1]))j+=17;
        const next=ns[j];
        if(!next||next.tunnel||next.bridge||next.coast||j-i>52)continue;
        for(const lateral of [-.77,.77]){
          const a=new THREE.Vector3(...at(p,offset+lateral,h+.09));
          const b=new THREE.Vector3(...at(next,next.hw+1.95+lateral,h+.09));
          const m=a.clone().lerp(b,.5);m.y-=.52;
          if(p.district){
            let last=a;
            for(let j=1;j<=6;j++){
              const t=j/6,end=a.clone().lerp(b,t);
              end.y-=2.53*t*(1-t);
              parts.beam(last,end,.031,.031,0x242628);last=end;
            }
          }else{
            parts.beam(a,m,.038,.038,0x121618);parts.beam(m,b,.038,.038,0x121618);
          }
        }
      }
    }
    if(p.coast&&side>0||!p.coast&&i%23===1){
      const treeCount=p.coast?4:1;
      for(let k=0;k<treeCount;k++){
        const key=i*37+k+side,r=1.6+seed(key)*2.6;
        const [a,,b]=at(p,side*(p.hw+4+seed(key+73)*(p.coast?42:3)),0,seed(key+11)*2);
        const base=ground(a,b);
        if(base<.3)continue;
        parts.box(a,base+1.8,b,.3,4,.3,0x362e20);
        const tint=[0x9db385,0xcde7ba,0x9bab90,0xd6d184][Math.floor(seed(key+43)*4)];
        for(const theta of [key,key+Math.PI/2]){
          const dx=r*Math.cos(theta),dz=r*Math.sin(theta),y=base+1.45;
          B.leaves.quad([a-dx,y,b-dz],[a+dx,y,b+dz],[a+dx,y+2.2*r,b+dz],[a-dx,y+2.2*r,b-dz],tint);
        }
      }
    }
  }
  if(p.bridgeName){
    for(const side of [-1,1]){
      const x=side*(p.hw+.48);
      box(x,1.23,0,.09,2.5,.09,0x575e64);
      board(p,x,2.4,0,1.8,.4,-side,p.bridgeName);
    }
  }
  for(const [j,{off,label}] of (p.shops||[]).entries()){
    const side=Math.sign(off)||1;
    if(p.site){
      const fuel=label==='Eneos';
      const d=fuel?-6:label==='すき家'?-2:j*7.8,top=fuel?7.3:j?5.12:6.4;
      const x=side*(fuel?13.46:label==='すき家'?13.65:p.site.school?12.9:15.65+j*2.36);
      box(x,top*.5,d,.25,top+.65,.25,0x666869);
      box(x,top,d,4.36,1.68,.32,0x686e70);
      box(x,top-1.26,d,3.8,.76,.24,0xebe8e3);
      box(x,top-1.92,d,2.6,.53,.19,0x1c4d81);
      for(const dir of [1,-1]){
        board(p,x,top,d-dir*.17,4.32,1.64,dir,'shop'+label);
        board(p,x,top-1.26,d-dir*.13,3.75,.73,dir,'parking'+(side*dir));
        board(p,x,top-1.92,d-dir*.105,2.55,.5,dir,'access');
      }
      continue;
    }
    const x=side*Math.max(p.hw+3.7,Math.min(Math.abs(off),p.hw+9));
    box(x,3.15,0,.24,7.3,.24,0x666869);
    box(x,6.5,0,5.1,1.39,.36,0x646466);
    for(const dir of [1,-1])board(p,x,6.5,-dir*.19,5.08,1.36,dir,'shop'+label);
  }
}
