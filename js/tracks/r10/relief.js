// Elevation tiles use a shared border. The road surface stays independent of the DEM.
import {lerp} from './materials.js';

function grid(parent,nx,nz,vertex,material){
  const pos=[],colors=[],faces=[],c=new THREE.Color();
  for(let z=0;z<nz;z++)for(let x=0;x<nx;x++){
    const [a,h,b,tint]=vertex(x,z),i=z*nx+x;
    pos.push(a,h,b);
    c.setHex(tint).convertSRGBToLinear();
    colors.push(c.r,c.g,c.b);
    if(x&&z)faces.push(i-nx-1,i-1,i-nx,i-nx,i-1,i);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(faces);geo.computeVertexNormals();
  const mesh=new THREE.Mesh(geo,material);
  parent.add(mesh);
  return mesh;
}

export function relief(group,data,mat){
  const tiles=new Map(),active=new Map();
  for(const row of data.terrain)tiles.set(row[0]*1024+row[1],row);
  function ground(x,z){
    const a=Math.floor(x/256),b=Math.floor(z/256),r=tiles.get(a*1024+b);
    if(!r)return 0;
    const u=x/16-a*16,v=z/16-b*16,i=2+Math.floor(v)*17+Math.floor(u);
    return lerp(lerp(r[i],r[i+1],u%1),lerp(r[i+17],r[i+18],u%1),v%1)/10;
  }
  const water=new THREE.Mesh(new THREE.PlaneGeometry(2600,2600),
    new THREE.MeshPhongMaterial({color:0x175483,shininess:42,specular:0x447281}));
  water.rotation.x=-Math.PI*.5;group.add(water);
  // Compress only the background relief into the camera range, behind local objects.
  const material=new THREE.ShaderMaterial({
    vertexColors:true,side:THREE.DoubleSide,uniforms:{haze:{value:new THREE.Color()}},
    vertexShader:`
      varying vec3 tint;
      varying float range;
      varying vec3 ridge;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        range=length(p.xyz)/.013;
        ridge=position;
        tint=color*(.8+.25*dot(normal,normalize(vec3(-.3,1.,.7))));
        gl_Position=projectionMatrix*p;
        gl_Position.z=gl_Position.w*(.99994+.000055*min(range/39000.,1.));
      }`,
    fragmentShader:`
      uniform vec3 haze;
      varying vec3 tint;
      varying float range;
      varying vec3 ridge;
      float rand(vec2 p){
        vec3 v=fract(vec3(p.xyx)*.1031);
        v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);
      }
      float forestNoise(vec2 p){
        vec2 a=floor(p),q=fract(p);q=q*q*(3.-2.*q);
        return mix(mix(rand(a),rand(a+vec2(1.,0.)),q.x),
                   mix(rand(a+vec2(0.,1.)),rand(a+1.),q.x),q.y);
      }
      void main(){
        if(range<720.)discard;
        vec2 st=ridge.xz+ridge.y*vec2(.63,.34);
        float forest=.62+.5*forestNoise(st*.005)+.34*forestNoise(st*.036)+.14*forestNoise(st*.097);
        vec3 land=tint*min(1.,haze.b*3.)*mix(1.,forest,smoothstep(2.,28.,ridge.y));
        vec3 mist=haze*vec3(.8,.93,1.);
        gl_FragColor=vec4(mix(land,mist,clamp(1.-.94*exp(-range*.000074),.1,.84)),1.);
        #include <tonemapping_fragment>
        #include <encodings_fragment>
      }`
  });
  const far=grid(group,data.far[0].length,data.far.length,(x,z)=>{
    const h=data.far[z][x];
    return [x*125-19000,Math.max(0,h),z*125-17000,h<0?0x357998:h>760?0x826a69:h>450?0x52565e:0x315746];
  },material);
  far.frustumCulled=false;far.scale.setScalar(.013);far.renderOrder=-6;
  let last;
  function update(camera,scene){
    const {x,z}=camera.position;
    water.position.set(x,0,z);
    far.position.copy(camera.position).multiplyScalar(.987);
    material.uniforms.haze.value.copy(scene.fog.color);
    const a=Math.floor(x/256),b=Math.floor(z/256),key=a*1024+b;
    if(key===last)return;
    last=key;
    for(const [id,mesh] of active){
      const [u,v]=tiles.get(id);
      if(Math.abs(u-a)>5||Math.abs(v-b)>5){
        group.remove(mesh);mesh.geometry.dispose();active.delete(id);
      }
    }
    for(let u=a-4;u<=a+4;u++)for(let v=b-4;v<=b+4;v++){
      const id=u*1024+v,r=tiles.get(id);
      if(!r||active.has(id))continue;
      const m=grid(group,17,17,(i,j)=>{
        const h=r[2+i+j*17]/10;
        const x=u*256+i*16,z=v*256+j*16;
        const urban=z>5600||z<-5600;
        return [x,h,z,h>35?0x37562f:h>15?0x556a39:urban?0x777972:0x75814f];
      },mat);
      active.set(id,m);
    }
  }
  return {ground,update};
}
