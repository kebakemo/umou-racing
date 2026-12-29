import "../physics/tire.js";
import { showBootError } from "../config.js";
import { resizePostFX } from "../tracks/yard.js";

export const rendererState = {
  get powerMode() { return powerMode; }, set powerMode(value) { powerMode = value; },
  get timeOfDay() { return timeOfDay; }, set timeOfDay(value) { timeOfDay = value; },
  get dynEnvTex() { return dynEnvTex; }, set dynEnvTex(value) { dynEnvTex = value; },
  get dynEnvFrame() { return dynEnvFrame; }, set dynEnvFrame(value) { dynEnvFrame = value; },
  get activeWorld() { return activeWorld; }, set activeWorld(value) { activeWorld = value; },
  get eyeAdaptOffset() { return eyeAdaptOffset; }, set eyeAdaptOffset(value) { eyeAdaptOffset = value; },
};

let powerMode = 'normal'; // 'normal' | 'eco' | 'ultra' (early-declared to prevent TDZ)
      const canvas = document.getElementById('game-canvas');
      const wrap = document.getElementById('canvas-wrap');
      let renderer;
      try {
        if (typeof THREE === 'undefined' || !THREE.WebGLRenderer) throw new Error('Three.jsの読み込みに失敗しました');
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
      } catch (webglErr) {
        showBootError('WebGLが利用できません', 'お使いのブラウザまたは端末でWebGLが無効になっているか、非対応です。ハードウェアアクセラレーションを有効にするか別ブラウザでお試しください。(' + ((webglErr && webglErr.message) || webglErr) + ')');
        throw webglErr;
      }
      renderer.autoClear = false;
      const isMobileLike = (window.innerWidth <= 960) || ('ontouchstart' in window && navigator.maxTouchPoints > 0);
      function getNormalPixelRatio() {
        const dpr = window.devicePixelRatio || 1;
        if (!isMobileLike) return Math.min(dpr, 1.50);
        const maxDim = Math.max(window.innerWidth || 0, window.innerHeight || 0);
        return Math.min(dpr, maxDim >= 900 ? 1.05 : 1.0);
      }
      renderer.setPixelRatio(getNormalPixelRatio());
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = true;

      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.90;

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x88b0d8);
      scene.fog = new THREE.FogExp2(0x88b0d8, 0.00085);

      // ============================================================
      // ATMOSPHERIC SKY DOME, DYNAMIC IBL, HEIGHT/AERIAL FOG & DAY/NIGHT
      // ============================================================
      let timeOfDay = 'day'; // 'day' | 'night'
      const sunOffsetVec = new THREE.Vector3(-115, 118, 82);
      const sunDirNorm = sunOffsetVec.clone().normalize();
      const atmosUniforms = {
        uAtmosSunDir: { value: sunDirNorm.clone() },
        uAtmosScatterColor: { value: new THREE.Color(0x9ec8f0) },
        uAtmosHeightFalloff: { value: 0.011 },
        uAtmosBaseY: { value: -10.0 }
      };
      const skyUniforms = {
        uSunDir: { value: sunDirNorm.clone() },
        uNightMix: { value: 0.0 },
        uDuskMix: { value: 0.0 },
        uTime: { value: 0.0 }
      };

      const skyDomeGeo = new THREE.SphereGeometry(880, 20, 12);
      const skyDomeMat = new THREE.ShaderMaterial({
        uniforms: skyUniforms,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        vertexShader: `
          varying vec3 vWorldDir;
          void main() {
            vWorldDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uSunDir;
          uniform float uNightMix;
          uniform float uDuskMix;
          uniform float uTime;
          varying vec3 vWorldDir;

          float hash21(vec2 p) {
            p = fract(p * vec2(234.34, 435.345));
            p += dot(p, p + 34.23);
            return fract(p.x * p.y);
          }
          float noise2(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
            float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
            return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
          }
          void main() {
            vec3 dir = normalize(vWorldDir);
            float y = clamp(dir.y, -0.2, 1.0);
            float up = clamp(dir.y, 0.0, 1.0);
            float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);

            // Day Rayleigh + Mie scattering sky (balanced exposure Tokyo Bay daylight)
            vec3 dayZenith = vec3(0.18, 0.32, 0.50);
            vec3 dayMid = vec3(0.39, 0.53, 0.68);
            vec3 dayHorizon = vec3(0.68, 0.73, 0.78);
            vec3 dayCol = mix(dayHorizon, dayMid, pow(up, 0.48));
            dayCol = mix(dayCol, dayZenith, pow(up, 1.18));
            // Subtle warm sun scatter near solar azimuth
            dayCol += vec3(0.95, 0.80, 0.60) * pow(sunDot, 6.0) * 0.24 * (1.0 - up * 0.50);
            // Sun disc + corona
            dayCol += vec3(1.0, 0.94, 0.80) * pow(sunDot, 28.0) * 0.55;
            dayCol += vec3(1.0, 0.98, 0.92) * smoothstep(0.9985, 0.9996, sunDot) * 2.2;
            // Subtle high-altitude clouds
            if (dir.y > 0.03) {
              vec2 cuv = dir.xz / (dir.y + 0.18) * 1.4 + vec2(uTime * 0.004, uTime * 0.002);
              float cl = noise2(cuv) * 0.6 + noise2(cuv * 2.3) * 0.4;
              float cMask = smoothstep(0.54, 0.82, cl) * smoothstep(0.03, 0.22, dir.y);
              vec3 cCol = mix(vec3(0.92, 0.95, 0.99), vec3(1.0, 0.93, 0.84), pow(sunDot, 3.0) * 0.6);
              dayCol = mix(dayCol, cCol, cMask * 0.42);
            }
            if (y < 0.0) dayCol = mix(dayHorizon, vec3(0.28, 0.33, 0.38), clamp(-y * 5.0, 0.0, 1.0));

            // Night moonlit starry sky with subtle Tokyo Bay city glow
            vec3 nightZenith = vec3(0.010, 0.018, 0.048);
            vec3 nightHorizon = vec3(0.045, 0.075, 0.135);
            vec3 nightCol = mix(nightHorizon, nightZenith, pow(up, 0.58));
            nightCol += vec3(0.28, 0.16, 0.10) * pow(1.0 - up, 7.0) * 0.55;
            nightCol += vec3(0.32, 0.45, 0.70) * pow(sunDot, 10.0) * 0.22;
            nightCol += vec3(0.86, 0.92, 1.0) * smoothstep(0.9990, 0.9997, sunDot) * 1.65;
            if (dir.y > 0.04) {
              vec2 starCoord = (dir.xz / (dir.y + 0.35)) * 340.0;
              vec2 suv = floor(starCoord);
              vec2 fuv = fract(starCoord) - 0.5;
              float st = hash21(suv);
              if (st > 0.992) {
                float dotMask = smoothstep(0.32, 0.04, length(fuv));
                float twinkle = 0.60 + 0.40 * sin(uTime * 2.4 + st * 120.0);
                nightCol += vec3(0.84, 0.90, 1.0) * dotMask * twinkle * smoothstep(0.04, 0.26, dir.y) * 0.55;
              }
            }
            if (y < 0.0) nightCol = mix(nightHorizon, vec3(0.02, 0.03, 0.05), clamp(-y * 5.0, 0.0, 1.0));

            // Dusk magic-hour gradient (amber horizon -> magenta-violet mid -> deep indigo zenith)
            vec3 duskZenith = vec3(0.08, 0.11, 0.27);
            vec3 duskMid = vec3(0.45, 0.25, 0.42);
            vec3 duskHorizon = vec3(0.92, 0.44, 0.22);
            vec3 duskCol = mix(duskHorizon, duskMid, pow(up, 0.42));
            duskCol = mix(duskCol, duskZenith, pow(up, 1.10));
            duskCol += vec3(1.0, 0.56, 0.22) * pow(sunDot, 5.0) * 0.48 * (1.0 - up * 0.65);
            duskCol += vec3(1.0, 0.78, 0.42) * pow(sunDot, 32.0) * 0.65;
            duskCol += vec3(1.0, 0.90, 0.72) * smoothstep(0.9985, 0.9996, sunDot) * 2.0;
            if (y < 0.0) duskCol = mix(duskHorizon * 0.75, vec3(0.14, 0.10, 0.14), clamp(-y * 5.0, 0.0, 1.0));

            vec3 baseSky = mix(dayCol, duskCol, uDuskMix);
            gl_FragColor = vec4(mix(baseSky, nightCol, uNightMix), 1.0);
          }
        `
      });
      const skyDomeMesh = new THREE.Mesh(skyDomeGeo, skyDomeMat);
      skyDomeMesh.frustumCulled = false;
      skyDomeMesh.renderOrder = -10;
      scene.add(skyDomeMesh);

      let currentEnvTex = null;
      let dynCubeRT = null, dynCubeCam = null, dynPmrem = null, dynEnvTex = null;
      let dynEnvFrame = 0;
      try {
        if (typeof THREE.WebGLCubeRenderTarget === 'function' && typeof THREE.CubeCamera === 'function' && typeof THREE.PMREMGenerator === 'function') {
          dynCubeRT = new THREE.WebGLCubeRenderTarget(64, {
            format: THREE.RGBFormat,
            generateMipmaps: true,
            minFilter: THREE.LinearMipmapLinearFilter,
            encoding: THREE.sRGBEncoding
          });
          dynCubeCam = new THREE.CubeCamera(0.8, 360, dynCubeRT);
          dynPmrem = new THREE.PMREMGenerator(renderer);
          dynPmrem.compileCubemapShader();
        }
      } catch (e) { console.warn('DynCubeCam skipped:', e); dynCubeRT = null; dynCubeCam = null; dynPmrem = null; }
      function rebuildEnvMap(modeOrBool) {
        try {
          if (typeof THREE.PMREMGenerator !== 'function') return;
          const mode = modeOrBool === 'studio' ? 'studio' : (modeOrBool === true || modeOrBool === 'night' ? 'night' : (modeOrBool === 'dusk' ? 'dusk' : 'day'));
          const isNight = mode === 'night';
          const isDusk = mode === 'dusk';
          const ec = document.createElement('canvas');
          ec.width = 512; ec.height = 256;
          const ectx = ec.getContext('2d');
          const skyG = ectx.createLinearGradient(0, 0, 0, 256);
          if (mode === 'studio') {
            // Deep obsidian studio base + crisp architectural wall/cove reflection bands for high-contrast wet clearcoat
            skyG.addColorStop(0.00, '#040609');
            skyG.addColorStop(0.32, '#090d14');
            skyG.addColorStop(0.47, '#1b2230');
            skyG.addColorStop(0.50, '#2a3342');
            skyG.addColorStop(0.53, '#0b0f16');
            skyG.addColorStop(1.00, '#030508');
            ectx.fillStyle = skyG; ectx.fillRect(0, 0, 512, 256);
            // Sharp upper indirect-cove & diagonal white-wall specular reflections
            ectx.fillStyle = 'rgba(255,255,255,0.96)';
            ectx.fillRect(28, 36, 188, 10);
            ectx.fillRect(296, 36, 188, 10);
            ectx.fillStyle = 'rgba(235,243,255,0.88)';
            ectx.fillRect(108, 72, 296, 8);
            // Horizon wall-bounce crisp accent bands (simulating white architectural wall panels)
            ectx.fillStyle = 'rgba(240,245,252,0.72)';
            ectx.fillRect(0, 114, 145, 14);
            ectx.fillRect(210, 114, 120, 14);
            ectx.fillRect(380, 114, 132, 14);
          } else if (isDusk) {
            skyG.addColorStop(0.00, '#141a3a');
            skyG.addColorStop(0.28, '#4a2b4d');
            skyG.addColorStop(0.46, '#c45a34');
            skyG.addColorStop(0.50, '#e87e42');
            skyG.addColorStop(0.54, '#241a20');
            skyG.addColorStop(1.00, '#100c12');
            ectx.fillStyle = skyG; ectx.fillRect(0, 0, 512, 256);
            const sunG = ectx.createRadialGradient(140, 114, 2, 140, 114, 62);
            sunG.addColorStop(0, 'rgba(255,220,160,0.98)'); sunG.addColorStop(0.35, 'rgba(255,140,68,0.45)'); sunG.addColorStop(1, 'rgba(255,120,50,0)');
            ectx.fillStyle = sunG; ectx.fillRect(70, 50, 140, 130);
            ectx.fillStyle = 'rgba(255,195,120,0.75)';
            ectx.fillRect(28, 56, 90, 5);
            ectx.fillRect(210, 56, 90, 5);
            ectx.fillRect(390, 56, 90, 5);
          } else if (isNight) {
            skyG.addColorStop(0.00, '#02040a');
            skyG.addColorStop(0.32, '#070e1c');
            skyG.addColorStop(0.47, '#111d32');
            skyG.addColorStop(0.50, '#1c2a42');
            skyG.addColorStop(0.53, '#060910');
            skyG.addColorStop(1.00, '#020306');
            ectx.fillStyle = skyG; ectx.fillRect(0, 0, 512, 256);
            const moonG = ectx.createRadialGradient(380, 68, 2, 380, 68, 38);
            moonG.addColorStop(0, 'rgba(225,238,255,0.95)'); moonG.addColorStop(0.45, 'rgba(110,150,220,0.24)'); moonG.addColorStop(1, 'rgba(110,150,220,0)');
            ectx.fillStyle = moonG; ectx.fillRect(320, 12, 120, 120);
            // Crisp sodium-orange highway lamps & cool-white LED gantry reflection streaks for night clearcoat
            ectx.fillStyle = 'rgba(255,190,105,0.92)';
            ectx.fillRect(24, 52, 86, 6);
            ectx.fillRect(190, 52, 86, 6);
            ectx.fillRect(356, 52, 86, 6);
            ectx.fillStyle = 'rgba(220,238,255,0.88)';
            ectx.fillRect(118, 76, 62, 5);
            ectx.fillRect(286, 76, 62, 5);
            // Subtle city horizon reflection bands
            ectx.fillStyle = 'rgba(255,165,90,0.45)';
            ectx.fillRect(16, 118, 120, 8);
            ectx.fillRect(220, 118, 110, 8);
            ectx.fillStyle = 'rgba(115,185,255,0.40)';
            ectx.fillRect(150, 119, 55, 6);
            ectx.fillRect(365, 119, 115, 6);
          } else {
            skyG.addColorStop(0.00, '#051022');
            skyG.addColorStop(0.26, '#153256');
            skyG.addColorStop(0.45, '#54789c');
            skyG.addColorStop(0.485, '#8ea8c2');
            skyG.addColorStop(0.505, '#12161e');
            skyG.addColorStop(1.00, '#040609');
            ectx.fillStyle = skyG; ectx.fillRect(0, 0, 512, 256);
            const sunG = ectx.createRadialGradient(128, 102, 6, 128, 102, 86);
            sunG.addColorStop(0, 'rgba(255,240,205,1.0)'); sunG.addColorStop(0.38, 'rgba(245,165,95,0.50)'); sunG.addColorStop(1, 'rgba(245,165,95,0)');
            ectx.fillStyle = sunG; ectx.fillRect(0, 0, 280, 192);
            ectx.fillStyle = 'rgba(255,250,240,0.45)';
            ectx.fillRect(290, 56, 160, 16);
          }
          const eqTex = new THREE.CanvasTexture(ec);
          eqTex.mapping = THREE.EquirectangularReflectionMapping;
          if (THREE.sRGBEncoding) eqTex.encoding = THREE.sRGBEncoding;
          const pmrem = new THREE.PMREMGenerator(renderer);
          pmrem.compileEquirectangularShader();
          const newEnv = pmrem.fromEquirectangular(eqTex).texture;
          if (currentEnvTex) currentEnvTex.dispose();
          currentEnvTex = newEnv;
          scene.environment = newEnv;
          eqTex.dispose();
          pmrem.dispose();
        } catch (e) { console.warn('EnvMap init skipped:', e); }
      }
      rebuildEnvMap(false);

      // 60fps GPU Flowing Highway Reflection Uniforms & Helper (streetlamps & gantries glide across car paint/glass)
      const flowReflUniforms = {
        uFlowDist: { value: 0.0 },
        uFlowActive: { value: 0.0 },
        uFlowNight: { value: 0.0 },
        uFlowCarFwd: { value: new THREE.Vector2(0, 1) },
        uFlowCarRight: { value: new THREE.Vector2(1, 0) }
      };
      function attachFlowingReflection(mat, strength = 1.15, tag = 'paint') {
        if (!mat || mat.__hasFlowRefl) return mat;
        mat.__hasFlowRefl = true;
        const prevKeyFn = typeof mat.customProgramCacheKey === 'function' ? mat.customProgramCacheKey.bind(mat) : null;
        mat.customProgramCacheKey = () => (prevKeyFn ? prevKeyFn() + '_' : '') + 'umou_flow_refl_' + tag;
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.uFlowDist = flowReflUniforms.uFlowDist;
          shader.uniforms.uFlowActive = flowReflUniforms.uFlowActive;
          shader.uniforms.uFlowNight = flowReflUniforms.uFlowNight;
          shader.uniforms.uFlowCarFwd = flowReflUniforms.uFlowCarFwd;
          shader.uniforms.uFlowCarRight = flowReflUniforms.uFlowCarRight;
          shader.uniforms.uFlowStrength = { value: strength };
          shader.fragmentShader =
            'uniform float uFlowDist;\nuniform float uFlowActive;\nuniform float uFlowNight;\nuniform vec2 uFlowCarFwd;\nuniform vec2 uFlowCarRight;\nuniform float uFlowStrength;\n' +
            shader.fragmentShader.replace(
              '#include <tonemapping_fragment>',
              `if (uFlowActive > 0.5) {
                vec3 fV = normalize(vViewPosition);
                vec3 fN = normalize(normal);
                float ndotv = clamp(dot(fN, fV), 0.0, 1.0);
                float fFresnel = mix(0.32, 1.0, pow(1.0 - ndotv, 2.6));
                vec3 fReflView = reflect(-fV, fN);
                vec3 fReflW = normalize((vec4(fReflView, 0.0) * viewMatrix).xyz);
                float rFwd = dot(fReflW.xz, uFlowCarFwd);
                float rSide = dot(fReflW.xz, uFlowCarRight);
                float rUp = fReflW.y;
                vec3 flowSpec = vec3(0.0);
                if (rUp > 0.02) {
                  float tOverhead = 1.0 / max(rUp, 0.10);
                  float horizonFade = smoothstep(0.02, 0.14, rUp);
                  float zCoord = rFwd * tOverhead * 3.2 + uFlowDist * 0.40;
                  float xCoord = rSide * tOverhead * 2.4;
                  // Dual highway sodium-orange lamps aligned to hood/roof/trunk reflections
                  float lampPeriod = fract(zCoord * 0.125);
                  float lampZ = exp(-pow((lampPeriod - 0.5) * 4.8, 2.0));
                  float lampXRows = exp(-pow((abs(xCoord) - 0.85) * 1.35, 2.0));
                  float lampRow = lampZ * lampXRows;
                  // Center-overhead alternating highway lamp
                  float medPeriod = fract(zCoord * 0.125 + 0.5);
                  float medZ = exp(-pow((medPeriod - 0.5) * 5.2, 2.0));
                  float medX = exp(-pow(xCoord * 1.15, 2.0));
                  float medLight = medZ * medX;
                  // Full-width cool-white LED overhead gantry / tunnel light bar (every 50m)
                  float gantryPeriod = fract(zCoord * 0.05 + 0.35);
                  float gantryZ = exp(-pow((gantryPeriod - 0.5) * 7.5, 2.0));
                  float gantryX = smoothstep(2.6, 0.35, abs(xCoord));
                  float gantryStrip = gantryZ * gantryX;
                  vec3 nightOverhead = vec3(1.0, 0.60, 0.24) * (lampRow * 2.20 + medLight * 1.65)
                                     + vec3(0.82, 0.92, 1.0) * (gantryStrip * 2.10);
                  vec3 dayOverhead = vec3(0.88, 0.94, 1.0) * (gantryStrip * 0.38 + lampRow * 0.18);
                  flowSpec += mix(dayOverhead, nightOverhead, uFlowNight) * horizonFade;
                }
                if (abs(rSide) > 0.08 && rUp > -0.22 && rUp < 0.48) {
                  float sideFade = smoothstep(0.08, 0.25, abs(rSide)) * (1.0 - smoothstep(0.18, 0.48, abs(rUp - 0.08)));
                  float tSide = 1.0 / max(abs(rSide), 0.20);
                  float zSide = rFwd * tSide * 3.0 + uFlowDist * 0.40;
                  float sidePeriod = fract(zSide * 0.125);
                  float sideStreak = exp(-pow((sidePeriod - 0.5) * 4.5, 2.0));
                  vec3 nightSide = vec3(1.0, 0.66, 0.34) * sideStreak * 1.35;
                  vec3 daySide = vec3(0.90, 0.94, 1.0) * sideStreak * 0.22;
                  flowSpec += mix(daySide, nightSide, uFlowNight) * sideFade;
                }
                outgoingLight += flowSpec * fFresnel * uFlowStrength;
              }
              #include <tonemapping_fragment>`
            );
        };
        return mat;
      }

      // Height-Based Valley Mist & Sun-Directional Aerial Layer (safe across all WebGL1/WebGL2 GPUs)
      const valleyMistMat = new THREE.ShaderMaterial({
        uniforms: {
          uSunDir: atmosUniforms.uAtmosSunDir,
          uFogColor: { value: new THREE.Color(0x88b0d8) },
          uScatterColor: atmosUniforms.uAtmosScatterColor,
          uNightMix: { value: 0.0 }
        },
        transparent: true,
        depthWrite: false,
        fog: false,
        side: THREE.DoubleSide,
        vertexShader: `
          varying vec3 vWPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform vec3 uSunDir;
          uniform vec3 uFogColor;
          uniform vec3 uScatterColor;
          uniform float uNightMix;
          varying vec3 vWPos;
          void main() {
            float dist = length(vWPos.xz - cameraPosition.xz);
            float distMask = smoothstep(55.0, 480.0, dist) * (1.0 - smoothstep(620.0, 880.0, dist));
            vec3 ray = normalize(vWPos - cameraPosition);
            float sunAmt = pow(max(dot(ray, normalize(uSunDir)), 0.0), 5.0);
            vec3 col = mix(uFogColor, uScatterColor, clamp(sunAmt * 0.55, 0.0, 0.55));
            float alpha = distMask * mix(0.14, 0.16, uNightMix);
            gl_FragColor = vec4(col, alpha);
          }
        `
      });
      const valleyMistMesh = new THREE.Mesh(new THREE.RingGeometry(40, 880, 28, 1), valleyMistMat);
      valleyMistMesh.rotation.x = -Math.PI / 2;
      valleyMistMesh.position.y = -4.0;
      valleyMistMesh.renderOrder = 1;
      valleyMistMesh.frustumCulled = false;
      scene.add(valleyMistMesh);

      function patchSceneMaterialsForAtmos() {
        const isNight = timeOfDay === 'night';
        valleyMistMat.uniforms.uNightMix.value = isNight ? 1.0 : 0.0;
        valleyMistMat.uniforms.uFogColor.value.copy(scene.fog.color);
      }

      const camera = new THREE.PerspectiveCamera(62, 1, 0.15, 950);
      function freezeStaticGroup(grp, skipRootSet) {
        if (!grp) return;
        grp.traverse((obj) => {
          if (skipRootSet && skipRootSet.has(obj)) return;
          if (obj.isMesh || obj.isInstancedMesh) {
            obj.updateMatrix();
            obj.matrixAutoUpdate = false;
          }
        });
      }
      const docksWorldGroup = new THREE.Group();
      scene.add(docksWorldGroup);
      const circuitWorldGroup = new THREE.Group();
      circuitWorldGroup.visible = false;
      scene.add(circuitWorldGroup);
      const tougeWorldGroup = new THREE.Group();
      tougeWorldGroup.visible = false;
      scene.add(tougeWorldGroup);

      const corkscrewWorldGroup = new THREE.Group();
      corkscrewWorldGroup.visible = false;
      scene.add(corkscrewWorldGroup);

      // Dedicated White Infinity Showcase Studio + Rotating Turntable (for Main Menu & Car Setting)
      const showcaseWorldGroup = new THREE.Group();
      showcaseWorldGroup.visible = false;
      scene.add(showcaseWorldGroup);
      const showcaseTurntable = new THREE.Group();
      {
        const studioFloorMat = new THREE.MeshStandardMaterial({ color: 0x1b2029, roughness: 0.24, metalness: 0.16, envMapIntensity: 1.35 });
        const studioFloor = new THREE.Mesh(new THREE.CircleGeometry(32, 48), studioFloorMat);
        studioFloor.rotation.x = -Math.PI / 2;
        studioFloor.position.y = -0.042;
        studioFloor.receiveShadow = true;
        showcaseWorldGroup.add(studioFloor);

        // Diagonal intersecting White & Black architectural wall texture (seamless repeat)
        const wallCvs = document.createElement('canvas');
        wallCvs.width = 1024;
        wallCvs.height = 512;
        const wctx = wallCvs.getContext('2d');
        wctx.fillStyle = '#11151d';
        wctx.fillRect(0, 0, 1024, 512);
        // Intersecting diagonal off-white & charcoal planes (seamless across x=0..1024)
        for (let rep = -1; rep <= 1; rep++) {
          const ox = rep * 1024;
          // Broad off-white diagonal sweep rising left-to-right
          wctx.fillStyle = '#eef2f6';
          wctx.beginPath();
          wctx.moveTo(ox + 0, 512);
          wctx.lineTo(ox + 340, 512);
          wctx.lineTo(ox + 852, 0);
          wctx.lineTo(ox + 512, 0);
          wctx.closePath();
          wctx.fill();
          // Intersecting matte-black diagonal slash descending left-to-right
          wctx.fillStyle = '#0d1017';
          wctx.beginPath();
          wctx.moveTo(ox + 180, 0);
          wctx.lineTo(ox + 420, 0);
          wctx.lineTo(ox + 932, 512);
          wctx.lineTo(ox + 692, 512);
          wctx.closePath();
          wctx.fill();
          // Secondary crisp light-gray intersecting accent ribbon
          wctx.fillStyle = '#dfe5ed';
          wctx.beginPath();
          wctx.moveTo(ox + 692, 512);
          wctx.lineTo(ox + 775, 512);
          wctx.lineTo(ox + 263, 0);
          wctx.lineTo(ox + 180, 0);
          wctx.closePath();
          wctx.fill();
        }
        // Subtle top/bottom indirect lighting shade on the wall itself
        const topWash = wctx.createLinearGradient(0, 0, 0, 110);
        topWash.addColorStop(0, 'rgba(245,248,255,0.22)');
        topWash.addColorStop(1, 'rgba(245,248,255,0)');
        wctx.fillStyle = topWash;
        wctx.fillRect(0, 0, 1024, 110);
        const botWash = wctx.createLinearGradient(0, 410, 0, 512);
        botWash.addColorStop(0, 'rgba(255,245,230,0)');
        botWash.addColorStop(1, 'rgba(255,245,230,0.18)');
        wctx.fillStyle = botWash;
        wctx.fillRect(0, 410, 1024, 102);

        const wallTex = new THREE.CanvasTexture(wallCvs);
        wallTex.wrapS = THREE.RepeatWrapping;
        wallTex.wrapT = THREE.ClampToEdgeWrapping;
        wallTex.repeat.set(3, 1);
        if (THREE.sRGBEncoding) wallTex.encoding = THREE.sRGBEncoding;

        const coveWallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.68, metalness: 0.05, side: THREE.BackSide });
        const coveWall = new THREE.Mesh(new THREE.CylinderGeometry(28, 28, 12.2, 64, 1, true), coveWallMat);
        coveWall.position.y = 5.95;
        showcaseWorldGroup.add(coveWall);

        // Matte Black Ceiling (no overhead light boxes)
        const ceilingMat = new THREE.MeshStandardMaterial({ color: 0x0b0e13, roughness: 0.88, metalness: 0.12 });
        const studioCeiling = new THREE.Mesh(new THREE.CircleGeometry(28.5, 64), ceilingMat);
        studioCeiling.rotation.x = Math.PI / 2;
        studioCeiling.position.y = 11.8;
        showcaseWorldGroup.add(studioCeiling);

        // Wall Indirect Lighting (Upper & Lower Architectural Cove LED + Soft Wall Wash)
        const coveWashCvs = document.createElement('canvas');
        coveWashCvs.width = 64;
        coveWashCvs.height = 128;
        const cwCtx = coveWashCvs.getContext('2d');
        const cwGrad = cwCtx.createLinearGradient(0, 0, 0, 128);
        cwGrad.addColorStop(0.0, 'rgba(255,250,242,0.55)');
        cwGrad.addColorStop(0.35, 'rgba(235,242,255,0.18)');
        cwGrad.addColorStop(1.0, 'rgba(235,242,255,0)');
        cwCtx.fillStyle = cwGrad;
        cwCtx.fillRect(0, 0, 64, 128);
        const coveWashTex = new THREE.CanvasTexture(coveWashCvs);

        const upperCoveStrip = new THREE.Mesh(
          new THREE.CylinderGeometry(27.82, 27.82, 0.14, 64, 1, true),
          new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.BackSide, fog: false })
        );
        upperCoveStrip.position.y = 11.55;
        showcaseWorldGroup.add(upperCoveStrip);

        const upperCoveWash = new THREE.Mesh(
          new THREE.CylinderGeometry(27.85, 27.85, 1.8, 64, 1, true),
          new THREE.MeshBasicMaterial({ map: coveWashTex, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide, fog: false })
        );
        upperCoveWash.position.y = 10.65;
        showcaseWorldGroup.add(upperCoveWash);

        const lowerCoveStrip = new THREE.Mesh(
          new THREE.CylinderGeometry(27.82, 27.82, 0.10, 64, 1, true),
          new THREE.MeshBasicMaterial({ color: 0xfef3c7, side: THREE.BackSide, fog: false })
        );
        lowerCoveStrip.position.y = 0.06;
        showcaseWorldGroup.add(lowerCoveStrip);

        // Flush Vertical Wall Sconce Indirect Wash (6 architectural baffles around perimeter)
        const sconceCvs = document.createElement('canvas');
        sconceCvs.width = 128;
        sconceCvs.height = 256;
        const scCtx = sconceCvs.getContext('2d');
        const scGrad = scCtx.createRadialGradient(64, 128, 4, 64, 128, 64);
        scGrad.addColorStop(0.0, 'rgba(255,248,236,0.52)');
        scGrad.addColorStop(0.45, 'rgba(226,236,255,0.18)');
        scGrad.addColorStop(1.0, 'rgba(226,236,255,0)');
        scCtx.fillStyle = scGrad;
        scCtx.fillRect(0, 0, 128, 256);
        const sconceTex = new THREE.CanvasTexture(sconceCvs);
        const sconceWashMat = new THREE.MeshBasicMaterial({
          map: sconceTex, transparent: true, opacity: 0.72,
          blending: THREE.AdditiveBlending, depthWrite: false, fog: false
        });
        const baffleMat = new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.45, metalness: 0.7 });
        for (let si = 0; si < 6; si++) {
          const ang = (si / 6) * Math.PI * 2 + Math.PI / 6;
          const sr = 27.65;
          const sg = new THREE.Group();
          sg.position.set(Math.sin(ang) * sr, 4.8, Math.cos(ang) * sr);
          sg.rotation.y = ang + Math.PI;
          const wash = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 9.2), sconceWashMat);
          wash.position.z = 0.04;
          const baffle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 8.6, 0.14), baffleMat);
          baffle.position.z = 0.14;
          sg.add(wash, baffle);
          showcaseWorldGroup.add(sg);
        }

        // Rotating Turntable under the car
        const ttTopMat = new THREE.MeshStandardMaterial({ color: 0x141820, roughness: 0.20, metalness: 0.28, envMapIntensity: 1.45 });
        const ttBase = new THREE.Mesh(new THREE.CylinderGeometry(3.15, 3.24, 0.042, 48), ttTopMat);
        ttBase.position.y = -0.021;
        ttBase.receiveShadow = true;
        const ttRim = new THREE.Mesh(new THREE.TorusGeometry(3.18, 0.026, 10, 48), new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.22, metalness: 0.88, envMapIntensity: 1.5 }));
        ttRim.rotation.x = Math.PI / 2;
        ttRim.position.y = -0.002;
        const ttLedRing = new THREE.Mesh(new THREE.TorusGeometry(3.25, 0.011, 8, 64), new THREE.MeshBasicMaterial({ color: 0xf8e7c9, transparent: true, opacity: 0.72, fog: false }));
        ttLedRing.rotation.x = Math.PI / 2;
        ttLedRing.position.y = -0.036;
        showcaseTurntable.add(ttLedRing);
        const ttStripeMat = new THREE.MeshBasicMaterial({ color: 0x64748b });
        [0, Math.PI / 2, Math.PI, Math.PI * 1.5].forEach((a) => {
          const mark = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.004, 0.45), ttStripeMat);
          mark.position.set(Math.sin(a) * 2.85, 0.001, Math.cos(a) * 2.85);
          mark.rotation.y = a;
          showcaseTurntable.add(mark);
        });
        showcaseTurntable.add(ttBase, ttRim);
        showcaseWorldGroup.add(showcaseTurntable);
      }
      let activeWorld = 'docks'; // 'docks' | 'circuit' | 'touge' | 'nring' 

      function handleResize() {
        const w = wrap.clientWidth || window.innerWidth;
        const h = wrap.clientHeight || window.innerHeight;
        renderer.setSize(w, h, false);
        if (typeof resizePostFX === 'function') resizePostFX();
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        const hudScale = THREE.MathUtils.clamp(Math.min(w / 1280, h / 760), 0.65, 1.18);
        if (document.documentElement && document.documentElement.style && document.documentElement.style.setProperty) {
          document.documentElement.style.setProperty('--hud-scale', hudScale.toFixed(3));
        }
      }
      window.addEventListener('resize', handleResize);

      // ============================================================
      // POST-PROCESSING: HDR BLOOM + TUNNEL EYE ADAPTATION + SPEED BLUR
      // ============================================================
      let postFxReady = false;
      let postFxUseHalfFloat = false;
      let sceneRT = null, brightRT = null, blurHRT = null, blurVRT = null;
      let postScene = null, postCamera = null, postQuad = null;
      let brightMat = null, blurMat = null, compositeMat = null;
      let eyeAdaptOffset = 0.0;
      const _postDrawSize = new THREE.Vector2();

      function initPostFX() {
        try {
          const isWgl2 = !!(renderer.capabilities && renderer.capabilities.isWebGL2);
          const hasHalfFloat = isWgl2
            ? !!(renderer.extensions.get('EXT_color_buffer_float') || renderer.extensions.get('EXT_color_buffer_half_float'))
            : !!(renderer.extensions.get('OES_texture_half_float') && renderer.extensions.get('OES_texture_half_float_linear'));
          postFxUseHalfFloat = hasHalfFloat;
          const rtType = hasHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;

          renderer.getDrawingBufferSize(_postDrawSize);
          const bw = Math.max(2, Math.floor(_postDrawSize.x));
          const bh = Math.max(2, Math.floor(_postDrawSize.y));
          const bloomDiv = isMobileLike ? 6 : 4;
          const qw = Math.max(2, Math.floor(bw / bloomDiv));
          const qh = Math.max(2, Math.floor(bh / bloomDiv));

          sceneRT = new THREE.WebGLRenderTarget(bw, bh, {
            type: rtType,
            format: THREE.RGBAFormat,
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
            depthBuffer: true,
            stencilBuffer: false
          });
          const bloomOpts = {
            type: THREE.UnsignedByteType,
            format: THREE.RGBAFormat,
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
            depthBuffer: false,
            stencilBuffer: false
          };
          brightRT = new THREE.WebGLRenderTarget(qw, qh, bloomOpts);
          blurHRT = new THREE.WebGLRenderTarget(qw, qh, bloomOpts);
          blurVRT = new THREE.WebGLRenderTarget(qw, qh, bloomOpts);

          const postVert = `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = vec4(position.xy, 0.0, 1.0);
            }
          `;
          brightMat = new THREE.ShaderMaterial({
            toneMapped: false,
            depthTest: false,
            depthWrite: false,
            uniforms: {
              tDiffuse: { value: null },
              uThreshold: { value: hasHalfFloat ? 1.12 : 0.88 }
            },
            vertexShader: postVert,
            fragmentShader: `
              uniform sampler2D tDiffuse;
              uniform float uThreshold;
              varying vec2 vUv;
              void main() {
                vec3 c = texture2D(tDiffuse, vUv).rgb;
                float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
                float soft = smoothstep(uThreshold * 0.75, uThreshold * 1.35, lum);
                vec3 outCol = c * soft * max(0.0, lum - uThreshold * 0.65) / max(lum, 0.0001);
                gl_FragColor = vec4(min(outCol, vec3(6.0)), 1.0);
              }
            `
          });
          blurMat = new THREE.ShaderMaterial({
            toneMapped: false,
            depthTest: false,
            depthWrite: false,
            uniforms: {
              tDiffuse: { value: null },
              uTexelDir: { value: new THREE.Vector2(1.0 / qw, 0.0) }
            },
            vertexShader: postVert,
            fragmentShader: `
              uniform sampler2D tDiffuse;
              uniform vec2 uTexelDir;
              varying vec2 vUv;
              void main() {
                vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.227027;
                sum += texture2D(tDiffuse, vUv + uTexelDir * 1.384615).rgb * 0.316216;
                sum += texture2D(tDiffuse, vUv - uTexelDir * 1.384615).rgb * 0.316216;
                sum += texture2D(tDiffuse, vUv + uTexelDir * 3.230769).rgb * 0.070270;
                sum += texture2D(tDiffuse, vUv - uTexelDir * 3.230769).rgb * 0.070270;
                gl_FragColor = vec4(sum, 1.0);
              }
            `
          });
          compositeMat = new THREE.ShaderMaterial({
            toneMapped: false,
            depthTest: false,
            depthWrite: false,
            uniforms: {
              tDiffuse: { value: null },
              tBloom: { value: null },
              uExposure: { value: 1.0 },
              uBloomStrength: { value: 0.42 },
              uSpeedBlur: { value: 0.0 },
              uTurnBlur: { value: 0.0 },
              uSkipFxaa: { value: 0.0 },
              uTexelSize: { value: new THREE.Vector2(1.0 / 1280.0, 1.0 / 720.0) },
              uGradeMix: { value: 1.0 },
              uContrast: { value: 0.25 },
              uSaturation: { value: 0.94 },
              uShadowTint: { value: new THREE.Vector3(-0.002, -0.002, 0.001) },
              uMidTint: { value: new THREE.Vector3(0.002, 0.001, -0.001) },
              uHighlightTint: { value: new THREE.Vector3(0.014, 0.008, -0.004) },
              uVignette: { value: 0.18 },
              uGrain: { value: 0.008 },
              uTime: { value: 0.0 }
            },
            vertexShader: postVert,
            fragmentShader: `
              uniform sampler2D tDiffuse;
              uniform sampler2D tBloom;
              uniform float uExposure;
              uniform float uBloomStrength;
              uniform float uSpeedBlur;
              uniform float uTurnBlur;
              uniform float uSkipFxaa;
              uniform vec2 uTexelSize;
              uniform float uGradeMix;
              uniform float uContrast;
              uniform float uSaturation;
              uniform vec3 uShadowTint;
              uniform vec3 uMidTint;
              uniform vec3 uHighlightTint;
              uniform float uVignette;
              uniform float uGrain;
              uniform float uTime;
              varying vec2 vUv;
              vec3 acesFilm(vec3 x) {
                float a = 2.51;
                float b = 0.03;
                float c = 2.43;
                float d = 0.59;
                float e = 0.14;
                return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
              }
              void main() {
                vec3 hdr = texture2D(tDiffuse, vUv).rgb;
                if (uSkipFxaa < 0.5) {
                  // Lightweight FXAA-style edge anti-aliasing on offscreen HDR buffer
                  vec3 rgbNW = texture2D(tDiffuse, vUv + vec2(-uTexelSize.x, -uTexelSize.y)).rgb;
                  vec3 rgbNE = texture2D(tDiffuse, vUv + vec2( uTexelSize.x, -uTexelSize.y)).rgb;
                  vec3 rgbSW = texture2D(tDiffuse, vUv + vec2(-uTexelSize.x,  uTexelSize.y)).rgb;
                  vec3 rgbSW2 = texture2D(tDiffuse, vUv + vec2( uTexelSize.x,  uTexelSize.y)).rgb;
                  const vec3 lumaW = vec3(0.299, 0.587, 0.114);
                  float lumaM  = dot(hdr, lumaW);
                  float lumaNW = dot(rgbNW, lumaW);
                  float lumaNE = dot(rgbNE, lumaW);
                  float lumaSW = dot(rgbSW, lumaW);
                  float lumaSE = dot(rgbSW2, lumaW);
                  float lumaMin = min(lumaM, min(min(lumaNW, lumaNE), min(lumaSW, lumaSE)));
                  float lumaMax = max(lumaM, max(max(lumaNW, lumaNE), max(lumaSW, lumaSE)));
                  if ((lumaMax - lumaMin) > max(0.04, lumaMax * 0.10)) {
                    vec2 dir = vec2(-((lumaNW + lumaNE) - (lumaSW + lumaSE)), ((lumaNW + lumaSW) - (lumaNE + lumaSE)));
                    float dirReduce = max((lumaNW + lumaNE + lumaSW + lumaSE) * 0.03125, 0.0078125);
                    float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
                    dir = clamp(dir * rcpDirMin, vec2(-3.5), vec2(3.5)) * uTexelSize;
                    vec3 rgbA = 0.5 * (texture2D(tDiffuse, vUv + dir * -0.1667).rgb + texture2D(tDiffuse, vUv + dir * 0.1667).rgb);
                    vec3 rgbB = rgbA * 0.5 + 0.25 * (texture2D(tDiffuse, vUv + dir * -0.5).rgb + texture2D(tDiffuse, vUv + dir * 0.5).rgb);
                    float lumaB = dot(rgbB, lumaW);
                    hdr = (lumaB < lumaMin || lumaB > lumaMax) ? rgbA : rgbB;
                  }
                }
                if (uSpeedBlur > 0.0004 || abs(uTurnBlur) > 0.0004) {
                  vec2 toCenter = vec2(0.5) - vUv;
                  float dist = length(toCenter) * 1.4142;
                  float edgeMask = smoothstep(0.42, 1.0, dist);
                  vec2 stepUv = (toCenter * uSpeedBlur + vec2(uTurnBlur, 0.0)) * edgeMask;
                  vec3 blurAcc = hdr * 0.34
                    + texture2D(tDiffuse, vUv + stepUv * 0.33).rgb * 0.28
                    + texture2D(tDiffuse, vUv + stepUv * 0.67).rgb * 0.22
                    + texture2D(tDiffuse, vUv + stepUv * 1.00).rgb * 0.16;
                  hdr = mix(hdr, blurAcc, edgeMask * 0.65);
                }
                vec3 bloom = (uBloomStrength > 0.001) ? texture2D(tBloom, vUv).rgb : vec3(0.0);
                vec3 col = (hdr + bloom * uBloomStrength) * uExposure;
                vec3 mapped = acesFilm(col);
                if (uGradeMix > 0.001) {
                  float luma = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
                  float wShadow = pow(1.0 - smoothstep(0.0, 0.55, luma), 1.4);
                  float wHigh = pow(smoothstep(0.35, 1.0, luma), 1.4);
                  float wMid = clamp(1.0 - wShadow - wHigh, 0.0, 1.0);
                  vec3 graded = mapped + uShadowTint * wShadow + uMidTint * wMid + uHighlightTint * wHigh;
                  graded = clamp(graded, 0.0, 1.0);
                  float gLuma = dot(graded, vec3(0.2126, 0.7152, 0.0722));
                  graded = mix(vec3(gLuma), graded, uSaturation);
                  graded = mix(graded, smoothstep(0.0, 1.0, graded), uContrast);
                  float rDist = length(vUv - vec2(0.5)) * 1.4142;
                  float vig = 1.0 - smoothstep(0.46, 1.24, rDist) * uVignette;
                  graded *= vig;
                  if (uGrain > 0.0001) {
                    float rnd = fract(sin(dot(vUv * 1024.0 + vec2(uTime * 17.3, uTime * 31.7), vec2(12.9898, 78.233))) * 43758.5453);
                    graded += (rnd - 0.5) * uGrain;
                  }
                  mapped = mix(mapped, clamp(graded, 0.0, 1.0), uGradeMix);
                }
                gl_FragColor = vec4(mapped, 1.0);
              }
            `
          });

          postScene = new THREE.Scene();
          postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
          postQuad = new THREE.Mesh(new THREE.PlaneBufferGeometry(2, 2), compositeMat);
          postQuad.frustumCulled = false;
          postScene.add(postQuad);
          postFxReady = true;
        } catch (err) {
          postFxReady = false;
        }
      }
      initPostFX();

export { powerMode, canvas, renderer, isMobileLike, getNormalPixelRatio, scene, timeOfDay, sunOffsetVec, sunDirNorm, atmosUniforms, skyUniforms, skyDomeMesh, currentEnvTex, dynCubeRT, dynCubeCam, dynPmrem, dynEnvTex, dynEnvFrame, rebuildEnvMap, flowReflUniforms, attachFlowingReflection, valleyMistMesh, patchSceneMaterialsForAtmos, camera, freezeStaticGroup, docksWorldGroup, circuitWorldGroup, tougeWorldGroup, corkscrewWorldGroup, showcaseWorldGroup, showcaseTurntable, activeWorld, handleResize, postFxReady, postFxUseHalfFloat, sceneRT, brightRT, blurHRT, blurVRT, postScene, postCamera, postQuad, brightMat, blurMat, compositeMat, eyeAdaptOffset, _postDrawSize };
