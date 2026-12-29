import { detailStrip } from "./details.js";
import "./spawn.js";
import { liveSetup } from "../physics/tire.js";
import { scene, activeWorld, rendererState } from "../graphics/renderer.js";
import { clearTireEffects } from "../graphics/effects.js";
import { state, restoreNringOverrides, resetDynamicState } from "../core/state.js";
import { hideNring } from "./spawn.js";
import { syncWorldVisibilityAndPanels } from "./manager.js";
import { spatialWarpPending, hudState } from "../ui/hud.js";

const gridmapWorldGroup = new THREE.Group();
      gridmapWorldGroup.visible = false;
      scene.add(gridmapWorldGroup);
      let gridmapBuilt = false;
      const GRIDMAP_HALF = 495;
      const gridmapCones = [];
      for (let ci = 0; ci < 12; ci++) {
        gridmapCones.push({ x: 35 + ci * 16, z: 68 + (ci % 2 === 0 ? -3.2 : 3.2), r: 0.45 });
      }

      function getGridmapGround(x, z) {
        let y = 0, slopeX = 0, slopeZ = 0, bankRoll = 0, mu = 1.0;

        // 1. Suspension Bump Zone (z: -235..-55, x: -88..-22)
        if (z >= -235 && z <= -55 && x >= -88 && x <= -22) {
          // Lane A: Sine Ripples (x: -88..-68)
          if (x <= -68) {
            const k = (2 * Math.PI) / 6.5;
            const env = THREE.MathUtils.clamp(Math.min((z + 235) / 6, (-55 - z) / 6), 0, 1);
            y = env * 0.22 * (1 - Math.cos(k * (z + 235))) * 0.5;
            slopeZ = env * 0.11 * k * Math.sin(k * (z + 235));
          }
          // Lane B: Staggered Moguls (x: -64..-44, alternating L/R)
          else if (x >= -64 && x <= -44) {
            const mid = -54;
            const side = x < mid ? -1 : 1;
            const lx = Math.abs(x - mid) / 10.0;
            const latEnv = Math.max(0, 1 - Math.abs(lx - 0.5) * 2.0);
            const phase = side > 0 ? 0 : Math.PI;
            const k = (2 * Math.PI) / 9.0;
            const env = THREE.MathUtils.clamp(Math.min((z + 235) / 6, (-55 - z) / 6), 0, 1);
            const wave = 0.5 * (1 - Math.cos(k * (z + 235) + phase));
            y = env * latEnv * 0.28 * wave;
            slopeZ = env * latEnv * 0.14 * k * Math.sin(k * (z + 235) + phase);
          }
          // Lane C: Speed Bumps (x: -40..-22, 8 bumps spaced 20m)
          else if (x >= -40) {
            const rel = ((z + 225) % 20 + 20) % 20;
            if (rel <= 1.6 && z >= -225 && z <= -65) {
              const u = rel / 1.6;
              y = 0.17 * Math.sin(Math.PI * u);
              slopeZ = (0.17 * Math.PI / 1.6) * Math.cos(Math.PI * u);
            }
          }
        }

        // 2. Jump Ramps (3 lanes eastbound +X: x: +65..+105, z: -110..-10)
        // Small 12 deg (z: -110..-86), Medium 18 deg (z: -74..-50), Big Air 24 deg (z: -38..-14)
        const jumpSpecs = [
          { z0: -110, z1: -86, x0: 65, len: 24, h: 4.2 },
          { z0: -74,  z1: -50, x0: 65, len: 26, h: 6.4 },
          { z0: -38,  z1: -14, x0: 65, len: 28, h: 9.2 }
        ];
        for (let ji = 0; ji < jumpSpecs.length; ji++) {
          const jp = jumpSpecs[ji];
          if (z >= jp.z0 && z <= jp.z1) {
            if (x >= jp.x0 && x <= jp.x0 + jp.len) {
              const t = (x - jp.x0) / jp.len;
              // Smooth concave launch curve (tangent starts ~0, rises to lip)
              y = jp.h * (t * t);
              slopeX = (2 * jp.h * t) / jp.len;
            } else if (x >= jp.x0 + jp.len + 26 && x <= jp.x0 + jp.len + 66) {
              // Gentle landing catcher ramp
              const lt = (x - (jp.x0 + jp.len + 26)) / 40;
              const lh = jp.h * 0.45;
              y = lh * (1 - lt);
              slopeX = -lh / 40;
            }
          }
        }

        // 3. Hill Climb / Grade Test (4 lanes westbound -X: x: -140..-330, z: -36..+24)
        // 10%, 20%, 30%, 40% grades
        const hillGrades = [0.10, 0.20, 0.30, 0.40];
        for (let hi = 0; hi < 4; hi++) {
          const hz0 = -36 + hi * 15, hz1 = hz0 + 13;
          if (z >= hz0 && z <= hz1) {
            const g = hillGrades[hi];
            const peakH = g * 55;
            if (x <= -140 && x >= -195) {
              const dist = -140 - x;
              y = dist * g;
              slopeX = -g;
            } else if (x < -195 && x >= -245) {
              y = peakH;
              slopeX = 0;
            } else if (x < -245 && x >= -300) {
              const dist = x - (-300);
              y = dist * g;
              slopeX = g;
            }
          }
        }

        // 4. Low-Friction Wet & Ice Skid Pads (x: -130..-30, z: +38..+122)
        if (x >= -130 && x <= -30) {
          if (z >= 38 && z <= 76) mu = 0.55;      // Wet epoxy pad
          else if (z >= 84 && z <= 122) mu = 0.26; // Ice pad
        }

        // 5. Banked Bowl Arc on South Skidpad (center 0, 260; radius 92..114, southern arc z > 260)
        const dxS = x - 0, dzS = z - 260;
        const rS = Math.hypot(dxS, dzS);
        if (dzS > 0 && rS >= 92 && rS <= 114) {
          const arcFade = THREE.MathUtils.clamp(dzS / 25, 0, 1);
          const u = THREE.MathUtils.clamp((rS - 92) / 22, 0, 1);
          y = arcFade * (u * u) * 6.8;
          const dYdR = arcFade * (2 * u * 6.8) / 22;
          slopeX = dYdR * (dxS / Math.max(1, rS));
          slopeZ = dYdR * (dzS / Math.max(1, rS));
          bankRoll = arcFade * 0.34 * u;
        }

        return { y, slopeX, slopeZ, bankRoll, mu };
      }

      function ensureGridmapBuilt() {
        if (gridmapBuilt) return;
        gridmapBuilt = true;

        // 1. Classic BeamNG Grid Floor Texture (10m major + 1m minor grid)
        const gCvs = document.createElement('canvas');
        gCvs.width = 512; gCvs.height = 512;
        const gctx = gCvs.getContext('2d');
        gctx.fillStyle = '#c8cfd8';
        gctx.fillRect(0, 0, 512, 512);
        // Subtle 2x2 checker tint per 5m
        gctx.fillStyle = '#bcc4cf';
        gctx.fillRect(0, 0, 256, 256);
        gctx.fillRect(256, 256, 256, 256);
        // 1m sub-grid
        gctx.strokeStyle = 'rgba(70,82,98,0.22)';
        gctx.lineWidth = 2;
        for (let i = 1; i < 10; i++) {
          const p = (i / 10) * 512;
          gctx.beginPath(); gctx.moveTo(p, 0); gctx.lineTo(p, 512); gctx.stroke();
          gctx.beginPath(); gctx.moveTo(0, p); gctx.lineTo(512, p); gctx.stroke();
        }
        // 10m major border
        gctx.strokeStyle = 'rgba(35,45,60,0.65)';
        gctx.lineWidth = 5;
        gctx.strokeRect(0, 0, 512, 512);
        const gridTex = new THREE.CanvasTexture(gCvs);
        gridTex.wrapS = gridTex.wrapT = THREE.RepeatWrapping;
        gridTex.repeat.set(100, 100);
        if (THREE.sRGBEncoding) gridTex.encoding = THREE.sRGBEncoding;

        const floorMat = new THREE.MeshLambertMaterial({ map: gridTex });
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1000), floorMat);
        floor.rotation.x = -Math.PI / 2;
        floor.receiveShadow = true;
        gridmapWorldGroup.add(floor);

        // Perimeter orange/white safety walls
        const wallMat = new THREE.MeshLambertMaterial({ color: 0xea580c });
        const wallDefs = [
          [0, 2, -500, 1000, 4, 2], [0, 2, 500, 1000, 4, 2],
          [-500, 2, 0, 2, 4, 1000], [500, 2, 0, 2, 4, 1000]
        ];
        wallDefs.forEach(([wx, wy, wz, ww, wh, wd]) => {
          const wm = new THREE.Mesh(new THREE.BoxGeometry(ww, wh, wd), wallMat);
          wm.position.set(wx, wy, wz);
          gridmapWorldGroup.add(wm);
        });

        // Helper for building heightfield strip meshes matching getGridmapGround(x, z)
        const orangeMat = new THREE.MeshLambertMaterial({ color: 0xf97316 });
        const darkMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
        const yellowMat = new THREE.MeshLambertMaterial({ color: 0xeab308 });
        const buildPatchMesh = (x0, x1, z0, z1, nx, nz, mat) => {
          const geom = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz);
          geom.rotateX(-Math.PI / 2);
          const pos = geom.attributes.position;
          const cx = (x0 + x1) * 0.5, cz = (z0 + z1) * 0.5;
          for (let i = 0; i < pos.count; i++) {
            const wx = cx + pos.getX(i), wz = cz + pos.getZ(i);
            pos.setY(i, getGridmapGround(wx, wz).y + 0.02);
          }
          geom.computeVertexNormals();
          const m = new THREE.Mesh(geom, mat);
          m.position.set(cx, 0, cz);
          m.receiveShadow = true;
          gridmapWorldGroup.add(m);
        };

        // 2. Suspension Bump Zone Meshes
        buildPatchMesh(-88, -68, -235, -55, 4, 160, yellowMat);
        buildPatchMesh(-64, -44, -235, -55, 24, 140, orangeMat);
        buildPatchMesh(-40, -22, -235, -55, 2, 180, darkMat);

        // 3. Jump Ramps + Landing Catchers + 10m Distance Markers
        const jumpMeshes = [
          { z0: -110, z1: -86, x0: 65, len: 24 },
          { z0: -74,  z1: -50, x0: 65, len: 26 },
          { z0: -38,  z1: -14, x0: 65, len: 28 }
        ];
        jumpMeshes.forEach(jp => {
          buildPatchMesh(jp.x0, jp.x0 + jp.len, jp.z0, jp.z1, 24, 2, orangeMat);
          buildPatchMesh(jp.x0 + jp.len + 26, jp.x0 + jp.len + 66, jp.z0, jp.z1, 16, 2, darkMat);
        });
        // Distance lines after jumps
        const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        for (let d = 10; d <= 120; d += 10) {
          const lm = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 102), lineMat);
          lm.rotation.x = -Math.PI / 2;
          lm.position.set(93 + d, 0.03, -62);
          gridmapWorldGroup.add(lm);
        }

        // 4. Hill Climb Lanes (10%, 20%, 30%, 40%)
        for (let hi = 0; hi < 4; hi++) {
          const hz0 = -36 + hi * 15, hz1 = hz0 + 13;
          buildPatchMesh(-300, -140, hz0, hz1, 48, 2, hi % 2 === 0 ? darkMat : orangeMat);
        }

        // 5. Low-Friction Wet & Ice Skid Pads
        const wetMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.14, metalness: 0.15 });
        const iceMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, roughness: 0.08, metalness: 0.25 });
        const wetPad = new THREE.Mesh(new THREE.PlaneGeometry(100, 38), wetMat);
        wetPad.rotation.x = -Math.PI / 2; wetPad.position.set(-80, 0.025, 57);
        const icePad = new THREE.Mesh(new THREE.PlaneGeometry(100, 38), iceMat);
        icePad.rotation.x = -Math.PI / 2; icePad.position.set(-80, 0.025, 103);
        gridmapWorldGroup.add(wetPad, icePad);

        // 6. Skidpad Circles (R=45m, 75m, 95m) + Banked South Bowl
        [45, 75, 95].forEach(rad => {
          const ring = new THREE.Mesh(new THREE.RingGeometry(rad - 0.35, rad + 0.35, 72), lineMat);
          ring.rotation.x = -Math.PI / 2;
          ring.position.set(0, 0.03, 260);
          gridmapWorldGroup.add(ring);
        });
        buildPatchMesh(-114, 114, 260, 374, 48, 28, darkMat);

        // 7. 0-400m Drag / Braking Strip (z: -290..-255, x: -200..+300)
        const dragStrip = new THREE.Mesh(new THREE.PlaneGeometry(500, 22), darkMat);
        dragStrip.rotation.x = -Math.PI / 2; dragStrip.position.set(50, 0.02, -272);
        gridmapWorldGroup.add(dragStrip);
        detailStrip(gridmapWorldGroup,-200,-272,10.5,.043,400);
        for (let dm = 0; dm <= 400; dm += 100) {
          const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 22), yellowMat);
          bar.rotation.x = -Math.PI / 2; bar.position.set(-200 + dm, 0.03, -272);
          gridmapWorldGroup.add(bar);
        }

        // 8. Slalom Cones (InstancedMesh)
        const coneGeo = new THREE.ConeGeometry(0.35, 0.9, 10);
        const coneMat = new THREE.MeshLambertMaterial({ color: 0xf97316 });
        const coneInst = new THREE.InstancedMesh(coneGeo, coneMat, gridmapCones.length);
        const dmy = new THREE.Object3D();
        gridmapCones.forEach((cn, idx) => {
          dmy.position.set(cn.x, 0.45, cn.z);
          dmy.updateMatrix();
          coneInst.setMatrixAt(idx, dmy.matrix);
        });
        coneInst.instanceMatrix.needsUpdate = true;
        gridmapWorldGroup.add(coneInst);

        // 9. Overhead Zone Signboards
        const mkZoneSign = (x, z, title, sub, rotY) => {
          const c = document.createElement('canvas');
          c.width = 512; c.height = 160;
          const cx = c.getContext('2d');
          cx.fillStyle = '#0f172a'; cx.fillRect(0, 0, 512, 160);
          cx.strokeStyle = '#f97316'; cx.lineWidth = 8; cx.strokeRect(4, 4, 504, 152);
          cx.fillStyle = '#f97316'; cx.font = 'bold 42px sans-serif'; cx.textAlign = 'center';
          cx.fillText(title, 256, 70);
          cx.fillStyle = '#e2e8f0'; cx.font = '26px sans-serif';
          cx.fillText(sub, 256, 122);
          const tex = new THREE.CanvasTexture(c);
          if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
          const board = new THREE.Mesh(new THREE.PlaneGeometry(14, 4.4), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
          board.position.set(x, 6.2, z);
          board.rotation.y = rotY;
          const postL = new THREE.Mesh(new THREE.BoxGeometry(0.4, 6.2, 0.4), darkMat);
          postL.position.set(x - Math.cos(rotY) * 6.5, 3.1, z + Math.sin(rotY) * 6.5);
          const postR = new THREE.Mesh(new THREE.BoxGeometry(0.4, 6.2, 0.4), darkMat);
          postR.position.set(x + Math.cos(rotY) * 6.5, 3.1, z - Math.sin(rotY) * 6.5);
          gridmapWorldGroup.add(board, postL, postR);
        };
        mkZoneSign(-55, -50, 'SUSPENSION TEST', 'Ripples / Moguls / Bumps', 0);
        mkZoneSign(58, -62, 'JUMP RAMPS', '12° / 18° / 24° Launchers', -Math.PI / 2);
        mkZoneSign(-132, -6, 'HILL CLIMB', '10% / 20% / 30% / 40% Grade', Math.PI / 2);
        mkZoneSign(-80, 32, 'LOW-FRICTION PAD', 'Wet μ=0.55 / Ice μ=0.26', Math.PI);
        mkZoneSign(0, 148, 'SKIDPAD & BANK', 'R45 / R75 / R95m + Bowl', Math.PI);
      }

      function switchToGridmap() {
        hudState.spatialWarpPending = true;
        restoreNringOverrides();
        resetDynamicState();
        clearTireEffects();
        hideNring();
        ensureGridmapBuilt();
        rendererState.activeWorld = 'gridmap';
        liveSetup.physicsMode = 'real';
        syncWorldVisibilityAndPanels('gridmap');
        state.y = 0;
      }

      function warpToGridmap() {
        switchToGridmap();
        state.x = 0; state.y = 0; state.z = 0;
        state.vx = 0; state.vz = 0;
        state.yaw = Math.PI; state.yawRate = 0;
        state.heave = 0; state.heaveVel = 0; state.heaveFzDelta = 0;
        state.prevRoadYValid = false; state.smoothRoadVyInit = false;
        state.airborne = false; state.vy = 0; state.physY = 0; state.contactScale = 1.0;
        state.steerAngle = 0;
        state.wheelOmega = [0, 0, 0, 0];
        state.wheelLatForce = [0, 0, 0, 0]; state.wheelLonForce = [0, 0, 0, 0];
      }

export { gridmapWorldGroup, gridmapCones, getGridmapGround, warpToGridmap };
