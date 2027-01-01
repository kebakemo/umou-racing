// Photographic material samples, see docs/route10.md for provenance.
// The pavement and its paint use one world-space grain through junctions,
// regardless of how the individual road strips were triangulated.
export async function loadFinishes(group,materials){
  const loader=new THREE.TextureLoader();
  const [sky,stone,cracked,cement]=await Promise.all(
    ['day','asphalt_01','asphalt_02','concrete_floor_02'].map(async name=>{
      const url=new URL('./textures/'+name+'.webp',import.meta.url);
      try{
        const tex=await loader.loadAsync(url.href);
        tex.wrapS=THREE.RepeatWrapping;
        if(name!=='day'){tex.wrapT=THREE.RepeatWrapping;tex.anisotropy=4}
        return tex;
      }catch(e){
        console.warn('国道10号 素材を代替します',name);
        return null;
      }
    })
  );
  if(stone&&cracked&&cement){
    function finish(m,source){
      m.onBeforeCompile=s=>{
        Object.assign(s.uniforms,{stone:{value:stone},cracked:{value:cracked},cement:{value:cement}});
        s.vertexShader='varying vec3 locationR10; varying vec2 offsetR10;\n'+s.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\nlocationR10=position; offsetR10=uv;');
        s.fragmentShader='varying vec3 locationR10; varying vec2 offsetR10; uniform sampler2D cracked,stone,cement;\n'+
          s.fragmentShader.replace('#include <map_fragment>',source);
      };
      m.customProgramCacheKey=()=>source;
    }
    finish(materials.road,`
      vec2 pos=locationR10.xz;
      vec2 grain=mat2(.77,-.638,.638,.77)*pos;
      float a=texture2D(stone,grain*.28).r;
      float b=texture2D(cracked,grain*vec2(.108,.060)).g;
      float stain=texture2D(cement,pos*.038).g;
      float value=.155+(a-.33)*.57+(b-.35)*.28+(stain-.51)*.11;
      float path=abs(fract(offsetR10.x)-.5);
      float wheels=1.-smoothstep(.0,.12,abs(path-.255));
      float edge=smoothstep(.78,1.,offsetR10.y);
      value*=1.-.145*wheels-.30*edge;
      float haze=pow(1.-clamp(abs(normalize(cameraPosition-locationR10).y),0.,1.),5.);
      diffuseColor.rgb*=vec3(.98,1.,1.04)*clamp(value,.048,.285)+vec3(.02,.026,.035)*haze;
    `);
    finish(materials.paint,`
      float aggregate=texture2D(cracked,locationR10.xz*.55).g;
      float worn=texture2D(cement,locationR10.xz*.149).r;
      diffuseColor.rgb*=clamp(.65+(aggregate-.31)*1.12+(worn-.53)*.46,.18,.94);
    `);
    const concrete=`
      vec2 st=locationR10.xz+vec2(.37,1.)*locationR10.y;
      float grit=texture2D(cement,st*.17).g;
      float speckle=texture2D(stone,st*.7).r;
      diffuseColor.rgb*=clamp(.89+(grit-.49)*.93+(speckle-.35)*1.45,.47,1.24);
    `;
    finish(materials.solid,concrete);
    finish(materials.terrain,concrete);
  }
  if(!(stone&&cracked&&cement)){
    // The stock asphalt tile needs distance UVs even if photo assets fail.
    materials.road.onBeforeCompile=s=>{
      s.vertexShader=s.vertexShader.replace('#include <uv_vertex>',
        '#include <uv_vertex>\nvUv=position.xz*.17;');
    };
  }
  if(!sky)return;
  // A daylight hemisphere inside the original dome. Keep the existing moon,
  // dusk gradient, fog, mirror cameras and other circuits independent.
  const dome=new THREE.Mesh(new THREE.SphereGeometry(340,48,24),new THREE.ShaderMaterial({
    uniforms:{sky:{value:sky}},side:THREE.BackSide,depthWrite:false,
    vertexShader:`varying vec3 dir;
      void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 dir; uniform sampler2D sky;
      void main(){
        vec3 v=normalize(dir);
        float u=atan(v.z,v.x)*.15915494+.204;
        float h=asin(clamp(v.y,0.,1.))*.63661977;
        vec3 c=texture2D(sky,vec2(u,h)).rgb;
        c=mix(vec3(.80,.84,.88),c,smoothstep(.0,.108,h));
        gl_FragColor=vec4(c,1.);
      }`
  }));
  dome.renderOrder=-9;dome.frustumCulled=false;
  group.add(dome);
  return dome;
}
