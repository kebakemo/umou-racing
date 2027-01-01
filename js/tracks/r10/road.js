import {compileSchool,schoolPoint,deck} from './schoolRoad.js';
import {calibrate,sag,bankAt,resolveMouth} from './aira.js';
// Route 10. Metres in a local east/south frame. Positive offset is to the
// driver's right in the Kajiki -> Terukuni direction. Both directions share a surface.
export const spots=[
  ['kajiki','加治木駅前','網掛橋・帖佐方面',0,1],
  ['aira','森南','宮島北・白銀橋・重富方面',-45,1],
  ['miyajima','宮島北','森南・帖佐・加治木方面',42,-1],
  ['school','姶良小入口','国道10号・鹿児島方面　右折で姶良小方面',-46,1],
  ['school-return','姶良小入口','学校南側の公道から国道10号へ',0,-1],
  ['ikeshima','池島','白銀橋・帖佐・加治木方面',41,-1],
  ['wakimoto','脇元','重富・竜ヶ水・磯方面',-46,1],
  ['ryugamizu','竜ヶ水','海岸線・仙巌園方面',-56,1],
  ['iso','仙巌園前','鳥越トンネル・市街地方面',-54,1],
  ['terukuni','照国神社前','磯・姶良・加治木方面',0,-1]
].map(([id,place,sub,delta,dir])=>({id,place,sub,delta,dir}));
export const road={nodes:[],index:0,dir:1,spawn:'kajiki',places:[]};
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const mix=(a,b,t)=>a+(b-a)*t;
export function compile(data){
  const N=data.route.length;
  const gaps=new Float32Array(N).fill(1000);
  for(const i of data.signals){
    for(let j=Math.max(0,i-65);j<Math.min(N,i+66);j++)gaps[j]=Math.min(gaps[j],Math.abs(i-j)*2);
  }
  const records=data.lanes;
  let segment=0,total=0;
  const nodes=data.route.map(([x,z,y,separation],i)=>{
    if(records[segment+1]?.[0]===i)segment++;
    const [,f,b,speed,bridge,tunnel,out,incoming]=records[segment];
    const before=data.route[Math.max(0,i-1)],after=data.route[Math.min(N-1,i+1)];
    const dx=after[0]-before[0],dz=after[1]-before[1],len=Math.hypot(dx,dz);
    const tx=dx/len,tz=dz/len;
    total+=Math.hypot(x-before[0],z-before[1]);
    const coast=i>4060&&i<9950,wide=i>=10608;
    const lane=wide?3.1:coast?3.4:3.25;
    const verge=coast?.78:.56;
    const gap=gaps[i];
    // Divided road centrelines encode both carriageways. Keep the mapped
    // separation on split sections and taper islands before junctions.
    const sep=Math.max(0,separation-lane*(f+b)*.5);
    const divided=separation>3;
    const median=divided?Math.max(.43,sep*.5):0;
    const half=(f+b)*lane*.5+verge+median;
    return {x,y,z,tx,tz,nx:-tz,nz:tx,dist:total,coast,bridge,tunnel,speed,
      gap,f,b,out,incoming,verge,median,half,shift:(f-b)*lane*.5};
  });
  // Continuous envelope through changes in lane count. Paint does not change the collision width.
  for(let i=0;i<N;i++){
    const n=nodes[i];
    let sum=0,h=0,m=0,u=0;
    for(let k=-12;k<=12;k++){
      const p=nodes[clamp(i+k,0,N-1)],w=13-Math.abs(k);
      h+=p.half*w;m+=p.median*w;u+=p.shift*w;sum+=w;
    }
    n.hw=h/sum;n.w=n.hw*2;n.mid=u/sum;
    n.island=m/sum*clamp((n.gap-16)/10,0,1);
    if(n.island<.09)n.island=0;
    const a=nodes[Math.max(0,i-2)],b=nodes[Math.min(N-1,i+2)];
    n.kap=((b.tx-a.tx)*n.nx+(b.tz-a.tz)*n.nz)/(b.dist-a.dist);
    n.slope=(b.y-a.y)/(b.dist-a.dist);n.bank=0;
  }
  // Limit island tapers and allow the extra lane to open before its first marking.
  // Constrain each side separately so turn pockets do not pinch the through lanes.
  for(const n of nodes){
    n.left=Math.max(n.hw+n.mid,n.verge+n.island+n.f*2.98);
    n.right=Math.max(n.hw-n.mid,n.verge+n.island+n.b*2.98);
  }
  for(const step of [1,-1]){
    for(let i=step>0?1:N-2;i>=0&&i<N;i+=step){
      const n=nodes[i],prev=nodes[i-step],ds=Math.abs(n.dist-prev.dist);
      n.island=Math.min(n.island,prev.island+ds*.105);
      for(const side of ['left','right'])n[side]=Math.max(n[side],prev[side]-ds*.115);
    }
  }
  for(const n of nodes){
    n.w=n.left+n.right;n.hw=n.w/2;n.mid=(n.left-n.right)/2;
  }
  calibrate(data,nodes);compileSchool(nodes,data);
  return nodes;
}
export function startPose(data,nodes,id){
  const spot=spots.find(s=>s.id===id)||spots[0];
  const {dir,delta,place}=spot;
  if(id==='school-return'){
    const branch=nodes.school.rows.length-33,n=nodes.school.rows[branch];
    const [x,y,z]=deck(n,1.63);
    return {index:nodes.school.index,branch,dir,x,y,z,yaw:Math.atan2(-n.tx,-n.tz)};
  }
  const index=clamp(data.names[place]+delta,7,nodes.length-8),p=nodes[index];
  const count=dir>0?p.f:p.b;
  const lateral=-dir*(p.hw-p.verge-(p.lane??((p.hw+dir*p.mid-p.island-p.verge)/count))/2);
  return {index,dir,x:p.x+lateral*p.nx,z:p.z+lateral*p.nz,y:p.y+sag(lateral,p.fall||0),yaw:Math.atan2(dir*p.tx,dir*p.tz)};
}
export function locate(nodes,idx,x,z){
  const side=schoolPoint(nodes,idx,x,z);
  if(side)return side;
  let best=Infinity,k=idx;
  function check(i){
    const p=nodes[i],d=(p.x-x)**2+(p.z-z)**2;
    if(d<best){best=d;k=i;}
  }
  for(let i=Math.max(0,idx-14);i<=Math.min(nodes.length-1,idx+14);i++)check(i);
  if(best>900)for(let i=0;i<nodes.length;i++)check(i);
  const n=nodes[k];
  const j=clamp((x-n.x)*n.tx+(z-n.z)*n.tz<0?k-1:k,0,nodes.length-2);
  const a=nodes[j],b=nodes[j+1],dx=b.x-a.x,dz=b.z-a.z,l=b.dist-a.dist;
  const t=clamp(((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz),0,1);
  const cx=mix(a.x,b.x,t),cz=mix(a.z,b.z,t);
  let nx=mix(a.nx,b.nx,t),nz=mix(a.nz,b.nz,t);
  const len=Math.hypot(nx,nz);nx/=len;nz/=len;
  const lat=(x-cx)*nx+(z-cz)*nz,fall=mix(a.fall||0,b.fall||0,t);
  const y=mix(a.y,b.y,t)+sag(lat,fall);
  const slope=(b.y-a.y+sag(lat,(b.fall||0)-(a.fall||0)))/l;
  return {k,cx,cz,nx,nz,y,slope,lat,bank:bankAt(lat,fall),
    hw:mix(a.hw,b.hw,t),mid:mix(a.mid,b.mid,t),island:mix(a.island,b.island,t),dist:a.dist+t*l};
}
export function driveR10(st,resolve,follow,dt){
  const ns=road.nodes,q=locate(ns,road.index,st.x,st.z);
  const {k,cx,cz,nx,nz,y,slope,hw,mid,island,lat}=q;
  road.index=k;road.branch=q.branch;
  const n=ns[k];
  const dot=Math.sin(st.yaw)*nz-Math.cos(st.yaw)*nx;
  if(Math.abs(dot)>.48)road.dir=Math.sign(dot);
  let lo=-hw,hi=hw;
  const s=n.site?q.dist-n.site.origin:0;
  const mouth=q.branch===undefined&&n.site&&Math.abs(s)<(n.site.school?35:26)&&Math.abs(lat)>hw-3;
  if(q.branch!==undefined){
    const end=ns.school.rows.at(-1);
    const past=(st.x-end.x)*end.tx+(st.z-end.z)*end.tz+2.65;
    const loss=Math.max(0,st.vx*end.tx+st.vz*end.tz-Math.sqrt(Math.max(0,-past*17)));
    st.x-=Math.max(0,past)*end.tx;st.z-=Math.max(0,past)*end.tz;
    st.vx-=loss*end.tx;st.vz-=loss*end.tz;
  }
  if(island>0){
    if(lat<mid)hi=mid-island;else lo=mid+island;
  }
  const center=(lo+hi)*.5;
  if(mouth){
    // Seed the camera rail even when neither corner touches the car.
    resolve(cx,cz,nx,nz,lat,hw+20,0,false,false);
    resolveMouth(n.site,q,resolve);
  }else resolve(cx+center*nx,cz+center*nz,nx,nz,lat-center,(hi-lo)*.5,0);
  if(st.cameraRail){
    // Low medians don't occlude the view.
    Object.assign(st.cameraRail,{cx,cz,nx,nz,wallL:true,wallR:true,
      halfW:mouth?Math.max(hw,Math.abs(lat)+1.25):hw,isTunnel:!!(n.tunnel||ns[k-2]?.tunnel||ns[k+2]?.tunnel),y,roof:5.15});
  }
  for(const sign of [-1,1]){
    const e=sign>0?ns.at(-1):ns[0];
    if((sign>0?ns.length-k:k)>100)continue;
    const past=((st.x-e.x)*e.tx+(st.z-e.z)*e.tz)*sign+2.6;
    const loss=Math.max(0,(st.vx*e.tx+st.vz*e.tz)*sign-Math.sqrt(Math.max(0,-past*17)));
    st.x-=Math.max(0,past)*sign*e.tx;st.z-=Math.max(0,past)*sign*e.tz;
    st.vx-=loss*sign*e.tx;st.vz-=loss*sign*e.tz;
  }
  st.y=y;
  follow(st,nz,-nx,nx,nz,slope,q.bank,dt,18);
}
