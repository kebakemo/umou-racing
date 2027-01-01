import {parked,plant} from './frontage.js';
import {deck,setback} from './schoolRoad.js';
import {point,seed} from './materials.js';
import {building} from './architecture.js';

const sand=0xcab797,white=0xe5e5dc;
function campus(ctx,school){
  const {B,parts,ground}=ctx;
  const {level}=school;
  for(const line of school.streets){
    let prev;
    for(const [i,[x,z]] of line.entries()){
      const a=line[Math.max(0,i-1)],b=line[Math.min(i+1,line.length-1)];
      const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz)||1;
      const edge=d=>{
        const u=x-dz*d/len,v=z+dx*d/len;
        return [u,ground(u,v)+.105,v];
      };
      const row=[-2.96,-2.68,2.68,2.96].map(edge);
      if(prev)for(let k=0;k<3;k++){
        B.solid.quad(prev[k],prev[k+1],row[k+1],row[k],k===1?0x5c5b5b:0xaba9a2);
      }
      prev=row;
    }
  }
  const ring=school.boundary.map(([x,z])=>[x,level,z]);
  const triangulate=poly=>THREE.ShapeUtils.triangulateShape(poly.map(([x,,z])=>new THREE.Vector2(x,z)),[]);
  for(const [a,b,c] of triangulate(ring))B.solid.quad(ring[a],ring[b],ring[c],ring[a],sand);
  const beam=(a,b,w,col)=>parts.beam(new THREE.Vector3(...a),new THREE.Vector3(...b),w,w,col);
  const raise=([x,y,z],h)=>[x,y+h,z];
  for(let j=0;j<ring.length;j++){
    const a=ring[j],b=ring[(j+1)%ring.length],l=Math.hypot(a[0]-b[0],a[2]-b[2]);
    B.solid.quad(raise(a,-4),raise(b,-4),raise(b,.3),raise(a,.3),0x9b9b91);
    const count=Math.ceil(l/4);
    for(let i=0;i<count;i++){
      const u=i/count,x=a[0]+(b[0]-a[0])*u,z=a[2]+(b[2]-a[2])*u;
      parts.box(x,level+1.27,z,.065,2.54,.065,0x687a77);
      if(i%2||l<9)continue;
      const size=2.6+seed(j+i*37)*1.7;
      parts.box(x,level+2.15,z,.32,4.31,.32,0x463831);
      for(const t of [i,i+1.57]){
        const dx=size*Math.cos(t),dz=size*Math.sin(t),y=level+2.23;
        B.leaves.quad([x-dx,y,z-dz],[x+dx,y,z+dz],[x+dx,y+size*1.93,z+dz],[x-dx,y+size*1.93,z-dz],0xbbceab);
      }
    }
    for(const h of [.81,1.64,2.51])beam(raise(a,h),raise(b,h),.053,0x78877e);
  }
  for(const [id,coords] of school.campus){
    const gym=id===858359430,floors=gym?2:id===858359427?3:2;
    const top=level+floors*(gym?4.78:3.64);
    const roof=coords.map(([x,z])=>[x,top,z]);
    for(const [a,b,c] of triangulate(roof))B.solid.quad(roof[a],roof[b],roof[c],roof[a],gym?0x7c8d93:id===858359428?0xb3bb84:0xb0b9bb);
    if(gym){
      // Raised seams run across the long axis of the gym.
      for(let i=1;i<12;i++){
        const x=838.13+i*3.17,z=-6516.48-i*.90;
        beam([x,top+.14,z],[x+7.65,top+.14,z+26.46],.35,0xc9c9c0);
      }
    }
    for(let i=0;i<roof.length;i++){
      const a=roof[i],b=roof[(i+1)%roof.length],l=Math.hypot(a[0]-b[0],a[2]-b[2]);
      const at=(t,h)=>[a[0]+(b[0]-a[0])*t,h,a[2]+(b[2]-a[2])*t];
      const count=Math.ceil(l/4);
      for(let j=0;j<floors;j++){
        const low=level+(top-level)*j/floors,high=level+(top-level)*(j+1)/floors;
        for(let k=0;k<count;k++){
          const p=k/count,q=(k+1)/count;
          if(gym&&!j)B.solid.quad(at(p,low),at(q,low),at(q,high),at(p,high),0xd2c1a9);
          else B.elevation.quad(at(p,low),at(q,low),at(q,high),at(p,high),0xf3f0dc,.005,.253,.245,.497);
        }
        if(l>3)beam(at(0,high),at(1,high),.32,gym?0x748c89:0xd6d6c7);
      }
    }
  }
  // Parking beside the schoolyard. Approximate the two main rows.
  for(const [x,z,yaw,count] of [[896,-6414,1.85,13],[943,-6432,.28,12]]){
    const dx=Math.cos(yaw),dz=-Math.sin(yaw);
    for(let i=0;i<count;i++){
      if(seed(i+x)<.23)continue;
      const pt=(u,h,v)=>[x+dx*u-dz*(v+i*2.67),level+h,z+dz*u+dx*(v+i*2.67)];
      const box=(u,h,v,w,t,l,c)=>parts.box(...pt(u,h,v),w,t,l,c,yaw);
      parked(ctx,{pt,box},i+x);
    }
  }
  for(const [i,coords] of school.houses.entries()){
    const poly=setback(ctx.ns.school.rows,coords.flat()),ring=[];
    for(let j=0;j<poly.length;j+=2){
      const x=poly[j],z=poly[j+1];
      ring.push([x,ground(x,z),z]);
    }
    building(ctx,{district:false,x:0,z:0,nx:1,nz:0},ring,{levels:i%4?2:1},i%3?0xded8cd:0xb6b6b2,i);
  }
}

export function schoolMesh(ctx){
  const {ns,B,parts,ground,board,res}=ctx,{rows,model}=ns.school;
  campus(ctx,model);
  residential(ctx,rows);
  const mark=(n,d,h)=>deck(n,d,h);
  for(let i=0;i<rows.length-1;i++){
    const p=rows[i],q=rows[i+1],yaw=Math.atan2(p.tx,p.tz);
    const box=(u,y,w,h,d,c)=>parts.box(...deck(p,u,y),w,h,d,c,yaw);
    const strip=(a,b,h,c,mesh=B.solid)=>mesh.quad(mark(p,a,h),mark(p,b,h),mark(q,b,h),mark(q,a,h),c);
    for(const side of [-1,1]){
      const x=side*p.hw,k=x+side*.17,w=x+side*1.93;
      B.road.quad(deck(p,0),deck(p,x),deck(q,x),deck(q,0),0xe7e6e4,0,0,1,0);
      const drop=i<4||[36,91,254].some(j=>Math.abs(i-j)<4);
      const h=drop?.032:.143;
      strip(x-side*.34,x-side*.45,.014,white,B.paint);
      strip(x-side*.22,x,.009,0x808180);
      B.solid.quad(deck(p,x,-.07),deck(q,x,-.07),deck(q,x,h),deck(p,x,h),0x999a94);
      strip(x,k,h,0xcbc9c1);
      B.solid.quad(deck(p,k,h),deck(q,k,h),deck(q,w,.13),deck(p,w,.13),0xa7a79f);
      const apron=n=>{
        const a=deck(n,w+side*7.5);
        a[1]=ground(a[0],a[2])+.05;return a;
      };
      B.solid.quad(deck(p,w,.13),deck(q,w,.13),apron(q),apron(p),0x88867e);
      if(side>0&&!drop&&i>15){
        strip(k+.6,k+.88,.15,0xd3a842);
        if(i%3===0)box(k+.11,.55,.083,.89,.083,0x7e8988);
        for(const y of [.56,.94])parts.beam(new THREE.Vector3(...deck(p,k+.11,y)),new THREE.Vector3(...deck(q,k+.11,y)),.06,.06,0xb5b9af);
      }
      if(i%38===18&&side===(i%76===18?1:-1)){
        const off=x+side*.44;
        box(off,3.73,.15,7.51,.15,0x656c70);
        box(off-side*.84,7.41,1.86,.1,.1,0x777979);
        box(off-side*1.74,7.32,.91,.17,.36,0xc9cac1);
        const [u,,v]=deck(p,off-side*1.74);
        res.field?.pool(u,v,17);
      }
    }
    if(i%10<5||i<14)strip(-.064,.064,.016,white,B.paint);
    if([31,245].includes(i)){
      for(let j=-3;j<=3;j++){
        const a=j*.9;
        B.paint.quad(deck(p,a-.21,.02),deck(p,a+.21,.02),deck(rows[i+3],a+.21,.02),deck(rows[i+3],a-.21,.02),white);
      }
      strip(-3.36,0,.027,white,B.paint);
    }
    if(i===73||i===229){
      const d=i===73?1:-1;
      box(-d*4.17,1.9,.09,3.82,.09,0x6c7478);
      board(p,-d*4.17,3.41,-d*.07,1.91,.56,d,'schoolZone');
    }
    if(i===rows.length-2){
      for(let j=-3;j<=3;j++){
        box(j,.39,.14,.78,.14,0xe1511b);box(j,.67,.15,.085,.15,white);
      }
      box(0,1.23,3.7,.65,.15,0x484b4c);board(p,0,1.23,-.085,3.63,.61,1,'schoolEnd');
    }
  }
}

// Short, staggered runs leave openings between residential plots.
function residential(ctx,rows){
  const {parts}=ctx;
  for(const [side,start,end] of [[1,55,67],[1,88,102],[1,111,128],[1,157,177],
      [1,191,203],[1,211,222],[1,255,271],[1,293,308],[-1,28,42],[-1,58,76],
      [-1,83,103],[-1,116,135],[-1,176,191],[-1,198,220],[-1,232,240],[-1,263,279]]){
    for(let j=start;j<end;j++){
      const p=rows[j],yaw=Math.atan2(p.tx,p.tz),u=side*6.21;
      const pt=(x,y,z)=>point(p,u+x,y,z);
      parts.box(...pt(0,.07,.5),.29,.81,1.01,0xa4a398,yaw);
      parts.box(...pt(0,.49,.5),.35,.06,1.01,0xbdbcb3,yaw);
      if(start%3!==0)plant(ctx,pt,0,.34,.47,.62+seed(j)*.24,j);
      if(j===start+3&&start%2===0){
        parts.box(...pt(side*.97,1.56,0),.25,3.73,.25,0x5b5146);
        for(let k=0;k<4;k++)plant(ctx,pt,side*.97+Math.sin(k*2.4)*.65,1.81+seed(j+k),Math.cos(k*2.4)*.65,1.59,j+k);
      }
    }
  }
  // The field across from the houses opens up the view towards the hills.
  for(let i=44;i<120;i++){
    const a=rows[i],b=rows[i+1];
    const plot=(p,d,h)=>{
      const [x,,z]=deck(p,-d);
      return [x,ctx.ground(x,z)+h,z];
    };
    for(let j=0;j<37;j++){
      const edge=j+7.5,bank=j%12===0;
      const f=(p,d)=>plot(p,d,.11+Math.max(0,13.4-d)*.15+(bank?.16:0));
      ctx.B.solid.quad(f(a,edge),f(a,edge+1),f(b,edge+1),f(b,edge),
        bank?0x737244:j%2?0x9c9167:0x918960);
    }
  }
  const beam=(a,b,w)=>parts.beam(new THREE.Vector3(...a),new THREE.Vector3(...b),w,w,0x343738);
  let prev;
  for(const i of [12,46,80,112,147,182,215,251,284,310]){
    const p=rows[i],u=-5.24,yaw=Math.atan2(p.tx,p.tz);
    parts.box(...deck(p,u,5),.25,10.5,.25,0x858581,yaw);
    parts.box(...deck(p,u,9.72),1.62,.12,.12,0x636765,yaw);
    if(i%2===0)parts.box(...deck(p,u-.31,7.77),.49,.88,.48,0x808583,yaw);
    for(const d of [-.68,0,.68]){
      parts.box(...deck(p,u+d,9.9),.13,.31,.13,0xacaeab,yaw);
      if(!prev)continue;
      const a=deck(prev,u+d,10.04),b=deck(p,u+d,10.04);
      let last=a;
      for(let k=1;k<=6;k++){
        const t=k/6,next=a.map((v,j)=>v+t*(b[j]-v)-(j===1?2.4*t*(1-t):0));
        beam(last,next,.026);last=next;
      }
    }
    prev=p;
  }
}
