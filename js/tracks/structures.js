import { RUNOUT } from './profile.js';

// Local x is across a structure, z is along it. Batch fixed details into a single draw.
export function fittings(parent) {
  const parts=[];
  function box(x,y,z,w,h,d,color,yaw=0) {
    const matrix=new THREE.Matrix4().makeRotationY(yaw);
    matrix.scale(new THREE.Vector3(w,h,d)).setPosition(x,y,z);
    parts.push([matrix,color]);
  }
  function beam(a,b,w,h,color) {
    const v=b.clone().sub(a);
    const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1),v.clone().normalize());
    const matrix=new THREE.Matrix4().compose(a.clone().lerp(b,.5),q,new THREE.Vector3(w,h,v.length()+.02));
    parts.push([matrix,color]);
  }
  function build() {
    if(!parts.length)return;
    const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({roughness:.82}),parts.length);
    parts.forEach(([matrix,color],i)=>{
      mesh.setMatrixAt(i,matrix);
      mesh.setColorAt(i,new THREE.Color(color));
    });
    mesh.receiveShadow=true;
    mesh.castShadow=true;
    parent.add(mesh);
  }
  return {box,beam,build};
}

export function point(n,x,h=0,z=0) {
  return new THREE.Vector3(n.x+n.nx*x+n.tx*z,n.y+h,n.z+n.nz*x+n.tz*z);
}

// A continuous strip sampled at shared edges, even on unevenly spaced bends.
export function strip(group,rows,color) {
  const positions=[],indices=[];
  rows.forEach(([left,right],i)=>{
    positions.push(...left.toArray(),...right.toArray());
    const j=i*2;
    if(i)indices.push(j-2,j-1,j,j,j-1,j+1);
  });
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  const mesh=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color,roughness:.91,side:THREE.DoubleSide}));
  mesh.receiveShadow=true;
  group.add(mesh);
  return mesh;
}

export function runout(group,n,bankScale,shoulder) {
  const end=new THREE.Group();
  end.position.set(n.x,n.y,n.z);
  end.rotation.y=Math.atan2(n.tx,n.tz);
  group.add(end);
  const b=fittings(end), half=n.w/2+shoulder, tilt=Math.sin(n.bank)*bankScale;
  const edge=(x,d,h=0)=>new THREE.Vector3(x,-x*tilt+h,d);
  strip(end,[0,RUNOUT].map(z=>[edge(-half,z),edge(half,z)]),0x444953);
  for(const x of [-half,half]){
    b.box(x, .38-x*tilt,RUNOUT/2,.24,.86,RUNOUT,0x66727b);
  }
  for(let i=0;i<12;i++){
    const x=half*((i+.5)/6-1);
    b.box(x,.61-x*tilt,RUNOUT,half/6,1.24,.6,i%2?0xec6929:0xf5f4eb);
    const stripe=n.w*((i+.5)/12-.5);
    b.box(stripe,.022-stripe*tilt,.25,n.w/12,.025,.48,i%2?0x121921:0xffffff);
  }
  b.build();
}

export function seats(group,length) {
  const b=fittings(group);
  for(let i=0;i<6;i++){
    const x=-i*1.9,h=.6*(i+1);
    b.box(x,h/2,0,1.94,h,length,0x78808a);
    for(const side of [-1,1])b.box(x,h+.13,side*length*.25,.75,.26,length*.44,i%2?0x295875:0x40718d);
  }
  for(let i=-2;i<=2;i++){
    const z=i*(length-2)/4;
    b.box(-10,3.5,z,.24,7,.24,0x354554);
    b.box(-5.1,6.89,z,11.7,.32,.2,0x465c74);
    b.beam(new THREE.Vector3(-10,5,z),new THREE.Vector3(-5,6.9,z),.14,.14,0x364653);
  }
  b.box(-5,7.2,0,12,.32,length+2,0x203963);
  b.box(-10,4.2,0,.09,.12,length,0xcad3dd);
  b.build();
}
