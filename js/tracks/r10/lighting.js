// Two metres per texel is sufficient for diffuse spill. Project the lamp and
// storefront locations into one small field, shared by the junctions and
// all camera views. No point-light loop or offscreen pass is needed.
export function streetLightField(center,materials){
  const side=2048,canvas=document.createElement('canvas');
  canvas.width=canvas.height=side/2;
  const ctx=canvas.getContext('2d'),seen=new Set();
  ctx.scale(.5,.5);
  const map=new THREE.CanvasTexture(canvas);
  map.flipY=false;map.generateMipmaps=false;map.minFilter=THREE.LinearFilter;
  const offset=new THREE.Vector2(center.x-side/2,center.z-side/2);
  ctx.fillStyle='black';ctx.fillRect(0,0,side,side);
  ctx.globalCompositeOperation='lighter';
  function pool(x,z,r,warm=false){
    const a=x-offset.x,b=z-offset.y,key=Math.round(a)*side+Math.round(b);
    if(a<r||b<r||a>side-r||b>side-r||seen.has(key))return;
    seen.add(key);
    const grad=ctx.createRadialGradient(a,b,0,a,b,r);
    grad.addColorStop(0,warm?'#e5a36a':'#dddcd2');
    grad.addColorStop(.38,warm?'#86502b':'#74746e');
    grad.addColorStop(.69,warm?'#301f0f':'#292d31');
    grad.addColorStop(1,'black');
    ctx.fillStyle=grad;ctx.fillRect(a-r,b-r,2*r,2*r);map.needsUpdate=true;
  }
  const level={value:0};
  function illuminate(m,windows=false,instanced=false){
    const original=m.onBeforeCompile,signature=m.customProgramCacheKey();
    m.customProgramCacheKey=()=>signature+'-street-'+windows+'-'+instanced;
    m.onBeforeCompile=function(shader,renderer){
      original.call(this,shader,renderer);
      Object.assign(shader.uniforms,{streetLevel:level,lightField:{value:map},fieldOrigin:{value:offset}});
      shader.vertexShader='varying vec3 plotPosition;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>','#include <begin_vertex>\nplotPosition='+(instanced?'(instanceMatrix*vec4(position,1.)).xyz;':'position;'));
      shader.fragmentShader='varying vec3 plotPosition;uniform float streetLevel;uniform sampler2D lightField;uniform vec2 fieldOrigin;\n'+
        shader.fragmentShader.replace('#include <tonemapping_fragment>',`
          if(streetLevel>.001){
            vec3 light=texture2D(lightField,(plotPosition.xz-fieldOrigin)/2048.).rgb;
            gl_FragColor.rgb+=streetLevel*diffuseColor.rgb*light*${instanced?'.39':'.68'};
            ${windows?`
              vec2 moduleUV=vec2(vUv.x,1.-vUv.y)*4.;
              vec2 st=fract(moduleUV);
              bool store=moduleUV.y<1.;
              bool upstairs=moduleUV.y>=1. && moduleUV.y<2. && moduleUV.x<1.;
              float glass=1.-smoothstep(.32,.56,diffuseColor.r);
              vec2 limits=store?vec2(.465,.335):vec2(.365,.254);
              if((store||upstairs)&&all(lessThan(abs(st-vec2(.5,.53)),limits))){
                float blinds=step(.04,fract(4.*st.x));
                gl_FragColor.rgb+=vec3(.90,.64,.40)*glass*streetLevel*blinds*(store?.44:.20);
              }
            `:''}
          }
          #include <tonemapping_fragment>`);
    };
  }
  for(const m of [materials.road,materials.paint,materials.solid])illuminate(m);
  illuminate(materials.elevation,true);
  return {pool,level,fixtures:m=>illuminate(m,false,true)};
}
