import { road } from '../tracks/r10/road.js';
import "../graphics/vehicle.js";
import { CAR_ENGINE_SPECS, computeTheoreticalGearMaxSpeeds, CAR_PARAMS } from "../physics/tire.js";
import { powerMode, scene, activeWorld, rendererState } from "../graphics/renderer.js";
import { circuitNodes, circuitClosestIdx, circuitState } from "../tracks/circuit.js";
import { tougeNodes, tougeClosestIdx, tougeState } from "../tracks/touge.js";
import { corkscrewNodes, corkscrewClosestIdx, corkscrewProgress } from "../tracks/corkscrewState.js";
import { NRING_DATA, nringWorldGroup, nringNodes, nringAiMaxSpeed, nringAiCount, nringAiCars, nringAiBuilt, nringBuilt, nringClosestIdx, NRING_SPACING, nringCross, nringState } from "../tracks/nring.js";
import { carContactShadowMesh, jdmGroup, jdmBrakeMat, factoryState } from "../vehicles/factory.js";
import { hatchGroup, coupeGroup, crownGroup, mitsuIGroup, wagonrGroup, streetBrakeMat, streetPaintMats } from "../vehicles/truck.js";
import { r33Group, r33BrakeMat, compactState } from "../vehicles/compact.js";
import { audioCtx, masterGain, masterComp } from "../audio/engine.js";
import { pauseActive, inputState } from "../core/input.js";
import { state } from "../core/state.js";
import { baylineNodes, baylineClosestIdx, baylineState } from "../tracks/bayline.js";
import { SHUTO_MAP } from "../tracks/expressway.js";
import { shutoRoadObj, shutoNodes, shutoQueryHint, shutoClosestIdx, shutoState } from "../tracks/shuto.js";
import { customNodes, customClosestIdx, customClosed, customState } from "../tracks/custom.js";
import { naviRangeMeters, naviCanvasEl, naviNextTurnEl } from "../graphics/vehicle.js";
import { activeRaceCourse, getActiveRaceNodes, isActiveRaceClosed, nringRaceMode, racePhase, spectateMode, raceState } from "../modes/race.js";
import { menuActive, menuState } from "./menu.js";
import { createSimContext } from "../../tests/physics.js";
import { MP_SLOT_COLORS, mpState } from "../network/multiplayer.js";

export const navigationState = {
  get nringRaceClass() { return nringRaceClass; }, set nringRaceClass(value) { nringRaceClass = value; },
  get currentLapGhostSamples() { return currentLapGhostSamples; }, set currentLapGhostSamples(value) { currentLapGhostSamples = value; },
  get bestLapGhostSamples() { return bestLapGhostSamples; }, set bestLapGhostSamples(value) { bestLapGhostSamples = value; },
  get bestLapNodeTimes() { return bestLapNodeTimes; }, set bestLapNodeTimes(value) { bestLapNodeTimes = value; },
  get aiPassAudio() { return aiPassAudio; }, set aiPassAudio(value) { aiPassAudio = value; },
};

function updateCourseNavi() {
        if (!naviCanvasEl) return;
        const ctx = naviCanvasEl.getContext('2d');
        const W = naviCanvasEl.width, H = naviCanvasEl.height;
        const cx = W * 0.5, cy = H * 0.54;
        const scale = (W * 0.48) / (naviRangeMeters * 0.5);
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = 'rgba(2, 6, 23, 0.92)';
        ctx.fillRect(0, 0, W, H);

        ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
        ctx.lineWidth = 1;
        for (const r of [W * 0.22, W * 0.42]) {
          ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
        }

        const cosY = Math.cos(state.yaw);
        const sinY = Math.sin(state.yaw);
        const toNavi = (wx, wz) => {
          const dx = wx - state.x;
          const dz = wz - state.z;
          const right = -dx * cosY + dz * sinY;
          const fwd = dx * sinY + dz * cosY;
          return [cx + right * scale, cy - fwd * scale];
        };

        let nextTurnText = '--';
        if ((activeWorld === 'nring' && nringNodes.length > 0) ||
            (activeWorld === 'r10' && road.nodes.length > 0) ||
            (activeWorld === 'touge' && tougeNodes.length > 0) ||
            (activeWorld === 'corkscrew' && corkscrewNodes.length > 0) ||
            (activeWorld === 'circuit' && circuitNodes.length > 0) ||
            (activeWorld === 'shuto' && shutoNodes.length > 0) ||
            (activeWorld === 'custom' && customNodes.length > 0)) {
          let nodes = activeWorld === 'r10' ? road.nodes : activeWorld === 'nring' ? nringNodes : activeWorld === 'touge' ? tougeNodes : activeWorld === 'corkscrew' ? corkscrewNodes : activeWorld === 'bayline' ? baylineNodes : activeWorld === 'shuto' ? shutoNodes : activeWorld === 'custom' ? customNodes : circuitNodes;
          let isLoop = activeWorld === 'r10' ? false : activeWorld === 'custom' ? customClosed : (activeWorld !== 'touge' && activeWorld !== 'corkscrew');
          let curIdx = activeWorld === 'r10' ? road.index : activeWorld === 'nring' ? nringClosestIdx : activeWorld === 'touge' ? tougeClosestIdx : activeWorld === 'corkscrew' ? corkscrewClosestIdx : activeWorld === 'bayline' ? baylineClosestIdx : activeWorld === 'shuto' ? shutoClosestIdx : activeWorld === 'custom' ? customClosestIdx : circuitClosestIdx;

          if (activeWorld === 'shuto' && typeof shutoRoadObj !== 'undefined' && shutoRoadObj && shutoRoadObj.nodes) {
            if (shutoQueryHint && shutoQueryHint.seg && shutoRoadObj.nodes[shutoQueryHint.seg] && shutoRoadObj.nodes[shutoQueryHint.seg].length > 0) {
              nodes = shutoRoadObj.nodes[shutoQueryHint.seg];
              curIdx = Math.max(0, Math.min(nodes.length - 1, shutoQueryHint.i || 0));
              isLoop = (shutoQueryHint.seg === 'main' || shutoQueryHint.seg === 'main_in' || shutoQueryHint.seg === 'oval_pa');
            }
          }

          // Draw Shuto secondary segments (Wangan + ウモウPA + PA apron box) underneath active route
          if (activeWorld === 'shuto' && typeof shutoRoadObj !== 'undefined' && shutoRoadObj && shutoRoadObj.nodes) {
            const drawSubSeg = (arr, col, wM, stepN) => {
              if (!arr || arr.length < 2) return;
              ctx.save();
              ctx.lineCap = 'round';
              ctx.lineJoin = 'round';
              ctx.strokeStyle = col;
              ctx.lineWidth = Math.max(6, wM * scale * 1.35);
              ctx.beginPath();
              let started = false;
              for (let k = 0; k < arr.length; k += stepN) {
                const [px, py] = toNavi(arr[k].x, arr[k].z);
                if (!started) { ctx.moveTo(px, py); started = true; }
                else ctx.lineTo(px, py);
              }
              ctx.stroke();
              ctx.restore();
            };
            const drawSubCulled = (arr, col, wM, stepN) => {
              if (!arr || arr.length < 2) return;
              ctx.save();
              ctx.lineCap = 'round'; ctx.lineJoin = 'round';
              ctx.strokeStyle = col;
              ctx.lineWidth = Math.max(5.5, wM * scale * 1.3);
              ctx.beginPath();
              let penDown = false;
              for (let k = 0; k < arr.length; k += stepN) {
                const nd = arr[k];
                if (Math.abs(nd.x - state.x) > 1700 || Math.abs(nd.z - state.z) > 1700) { penDown = false; continue; }
                const [px, py] = toNavi(nd.x, nd.z);
                if (!penDown) { ctx.moveTo(px, py); penDown = true; } else ctx.lineTo(px, py);
              }
              ctx.stroke();
              ctx.restore();
            };
            if (nodes !== shutoNodes) drawSubCulled(shutoNodes, 'rgba(71, 85, 105, 0.72)', 11.5, 10);
            if (nodes !== shutoRoadObj.nodes.wangan) drawSubCulled(shutoRoadObj.nodes.wangan, 'rgba(56, 189, 248, 0.45)', 11.5, 10);
            ['main_in', 'wangan_in', 'east_out', 'east_in', 'yokohane_out', 'yokohane_in', 'c1_link_out', 'c1_link_in', 'oval_pa', 'oval_r_oi', 'oval_r_oo', 'oval_r_ii', 'oval_r_io'].forEach(sid => {
              const sArr = shutoRoadObj.nodes[sid];
              if (!sArr || nodes === sArr) return;
              const col = sid === 'oval_pa' ? 'rgba(34, 197, 94, 0.7)' : (sid.indexOf('c1_link') === 0 ? 'rgba(250, 204, 21, 0.5)' : 'rgba(56, 189, 248, 0.42)');
              drawSubCulled(sArr, col, sid.indexOf('c1_link') === 0 ? 8.5 : 11.5, sid === 'oval_pa' ? 4 : 10);
            });
            if (SHUTO_MAP._ovalPa) {
              const op = SHUTO_MAP._ovalPa;
              if (Math.abs(op.cx - state.x) < 1700 && Math.abs(op.cz - state.z) < 1700) {
                const [opx, opy] = toNavi(op.cx, op.cz);
                ctx.save(); ctx.fillStyle = '#4ade80'; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center';
                ctx.fillText('P 海上PA', opx, opy + 3);
                ctx.restore();
              }
            }
            if (shutoRoadObj.nodes.pa && shutoRoadObj.nodes.pa.length > 210) {
              if (nodes !== shutoRoadObj.nodes.pa) drawSubSeg(shutoRoadObj.nodes.pa, 'rgba(34, 197, 94, 0.55)', 10.0, 3);
              const paC = shutoRoadObj.nodes.pa[210];
              const [pax, pay] = toNavi(paC.x, paC.z);
              if (pax > -30 && pax < W + 30 && pay > -30 && pay < H + 30) {
                ctx.save();
                ctx.translate(pax, pay);
                const paYawRel = Math.atan2(paC.tx, paC.tz) - state.yaw;
                ctx.rotate(-paYawRel);
                const bw = Math.max(12, 42 * scale * 1.15);
                const bh = Math.max(24, 150 * scale * 1.1);
                ctx.fillStyle = 'rgba(34, 197, 94, 0.25)';
                ctx.strokeStyle = 'rgba(74, 222, 128, 0.85)';
                ctx.lineWidth = 1.4;
                ctx.fillRect(-bw * 0.5, -bh * 0.5, bw, bh);
                ctx.strokeRect(-bw * 0.5, -bh * 0.5, bw, bh);
                ctx.restore();
                ctx.save();
                ctx.fillStyle = '#4ade80';
                ctx.font = 'bold 9px sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText('P ウモウPA', pax, pay - 8);
                ctx.restore();
              }
            }
          }

          if(activeWorld==='r10'&&road.nodes.school){
            const {index,rows}=road.nodes.school;
            if(Math.abs(index-curIdx)<160){
              const side=road.branch!==undefined;
              const extra=side?road.nodes.slice(index-142,index+142):[road.nodes[index],...rows];
              ctx.save();ctx.lineJoin='round';ctx.beginPath();
              extra.forEach((n,k)=>{
                const [u,v]=toNavi(n.x,n.z);
                if(k)ctx.lineTo(u,v);else ctx.moveTo(u,v);
              });
              ctx.lineWidth=Math.max(6,scale*(side?18:7));ctx.strokeStyle='#64748b';ctx.stroke();
              ctx.restore();
              if(side){nodes=rows;curIdx=road.branch}
            }
          }
          const N = nodes.length;
          const step = activeWorld === 'nring' ? 2 : 1;
          const span = activeWorld === 'nring' ? 190 : activeWorld === 'touge' ? 90 : 140;

          const pts = [];
          for (let off = -Math.floor(span * 0.45); off <= span; off += step) {
            let idx = curIdx + off * (activeWorld === 'r10' ? road.dir : 1);
            if (isLoop) idx = ((idx % N) + N) % N;
            else if (idx < 0 || idx >= N) continue;
            const nd = nodes[idx];
            const [px, py] = toNavi(nd.x, nd.z);
            pts.push({ px, py, nd });
          }
          if (pts.length > 1) {
            const roadPx = Math.max(9.0, (pts[0].nd.w || 12) * scale * 1.45);
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.strokeStyle = 'rgba(100, 116, 139, 0.92)';
            ctx.lineWidth = roadPx + 3.0;
            ctx.beginPath();
            pts.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.px, p.py) : ctx.lineTo(p.px, p.py));
            ctx.stroke();

            ctx.strokeStyle = '#1e293b';
            ctx.lineWidth = roadPx;
            ctx.beginPath();
            pts.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.px, p.py) : ctx.lineTo(p.px, p.py));
            ctx.stroke();

            ctx.strokeStyle = activeWorld === 'nring' ? 'rgba(74, 222, 128, 0.78)' : 'rgba(249, 115, 22, 0.85)';
            ctx.lineWidth = 2.0;
            ctx.beginPath();
            pts.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.px, p.py) : ctx.lineTo(p.px, p.py));
            ctx.stroke();

            let maxKap = 0, maxKapDist = 0, maxKapSign = 0;
            let accDist = 0;
            let prevNd = nodes[curIdx];
            for (let off = 1; off <= 120; off++) {
              let idx = curIdx + off * (activeWorld === 'r10' ? road.dir : 1);
              if (isLoop) idx = ((idx % N) + N) % N;
              else if (idx < 0 || idx >= N) break;
              const nd = nodes[idx];
              accDist += Math.hypot(nd.x - prevNd.x, nd.z - prevNd.z);
              prevNd = nd;
              if (accDist > 260) break;
              if (accDist >= 4) {
                const k = (nd.kap || 0) * (activeWorld === 'r10' ? -road.dir : 1);
                if (Math.abs(k) > maxKap) {
                  maxKap = Math.abs(k);
                  maxKapSign = Math.sign(k);
                  maxKapDist = Math.round(accDist);
                }
              }
            }
            let jctGuide = null;
            if (activeWorld === 'shuto' && typeof SHUTO_MAP !== 'undefined' && SHUTO_MAP._jctGraph) {
              const curSegId = (shutoQueryHint && shutoQueryHint.seg) || 'main';
              const exits = SHUTO_MAP._jctGraph.exits[curSegId] || [];
              let bestJctDist = 9999;
              for (const ex of exits) {
                let dNodes = ex.idx - curIdx;
                if (isLoop && dNodes < 0) dNodes += N;
                if (dNodes >= 0 && dNodes <= 420) {
                  const ndTarget = nodes[ex.idx % N];
                  const dReal = (ndTarget && nodes[curIdx] && ndTarget.dist !== undefined && nodes[curIdx].dist !== undefined && ex.idx >= curIdx)
                    ? Math.round(ndTarget.dist - nodes[curIdx].dist)
                    : Math.round(dNodes * 2.0);
                  if (dReal >= 0 && dReal <= 800 && dReal < bestJctDist) {
                    bestJctDist = dReal;
                    jctGuide = { label: ex.label, dist: dReal, lane: ex.side < 0 ? '左車線' : '右車線' };
                  }
                }
              }
              if (!jctGuide && !isLoop && SHUTO_MAP._jctGraph.merges[curSegId]) {
                const mg = SHUTO_MAP._jctGraph.merges[curSegId];
                const remM = Math.max(0, Math.round((N - 1 - curIdx) * 2.0));
                if (remM <= 650) jctGuide = { label: `${mg.label}合流`, dist: remM, lane: mg.side < 0 ? '左合流' : '右合流' };
              }
            }
            if (jctGuide && (jctGuide.dist <= 550 || maxKap <= 0.011)) {
              nextTurnText = `${jctGuide.label} ${jctGuide.dist}m｜${jctGuide.lane}`;
            } else if (maxKap > 0.011) {
              const arrow = maxKapSign > 0 ? '↰' : '↱';
              nextTurnText = `${arrow} ${maxKapDist}m`;
            } else {
              nextTurnText = '↑ STR';
            }
          }
        } else if (typeof arenaObstacles !== 'undefined' && arenaObstacles.length > 0) {
          ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
          for (const ob of arenaObstacles) {
            const [px, py] = toNavi(ob.x, ob.z);
            if (px < -10 || px > W + 10 || py < -10 || py > H + 10) continue;
            ctx.fillRect(px - 2.5, py - 2.5, 5, 5);
          }
          nextTurnText = 'YARD';
        }
        if (naviNextTurnEl) naviNextTurnEl.textContent = nextTurnText;

        // Multiplayer Room Players on Navi (using mpState.remotes)
        if (typeof mpState !== 'undefined' && mpState.active && mpState.players && mpState.remotes) {
          const maxR = W * 0.44;
          mpState.players.forEach((pl, pid) => {
            if (pid === mpState.myId) return;
            const rem = mpState.remotes.get(pid);
            if (!rem || !Number.isFinite(rem.x) || !Number.isFinite(rem.z)) return;
            let [px, py] = toNavi(rem.x, rem.z);
            const dx = px - cx, dy = py - cy;
            const distPx = Math.hypot(dx, dy);
            let clamped = false;
            if (distPx > maxR) {
              px = cx + (dx / distPx) * maxR;
              py = cy + (dy / distPx) * maxR;
              clamped = true;
            }
            const col = MP_SLOT_COLORS[(pl.slot || 0) % MP_SLOT_COLORS.length];
            ctx.save();
            ctx.beginPath();
            ctx.arc(px, py, clamped ? 3.5 : 4.2, 0, Math.PI * 2);
            ctx.fillStyle = col;
            ctx.fill();
            ctx.lineWidth = 1.4;
            ctx.strokeStyle = '#0f172a';
            ctx.stroke();
            ctx.fillStyle = 'rgba(248,250,252,0.92)';
            ctx.font = 'bold 8px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(String(pl.name || ('P' + ((pl.slot || 0) + 1))).slice(0, 4), px, py - 6);
            ctx.restore();
          });
        }

        ctx.save();
        ctx.translate(cx, cy);
        ctx.fillStyle = '#f97316';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, -7.5);
        ctx.lineTo(5.2, 5.5);
        ctx.lineTo(0, 2.8);
        ctx.lineTo(-5.2, 5.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // ============================================================
      // NÜRBURGRING SMART RIVAL AI (Zero-Clip Spline + TTC Overtake)
      // ============================================================
      let nringRaceClass = 'gtr'; // 'gtr' | 'street'
      let raceAiGroup = null;
      const nringAiPools = { gtr: [], street: [] };
      function initNringAiCars() {
        const buildPool = (cls, specs) => {
          if (nringAiPools[cls].length > 0) return;
          specs.forEach((sp) => {
            const root = new THREE.Group();
            root.visible = false;
            const chassis = new THREE.Group();
            root.add(chassis);
            const shadow = carContactShadowMesh.clone();
            shadow.material = carContactShadowMesh.material.clone();
            root.add(shadow);

            const srcMap = {
              r33: r33Group, jdm: jdmGroup, hatch: hatchGroup, coupe: coupeGroup,
              crown: crownGroup, mitsu_i: mitsuIGroup, wagonr_custom: wagonrGroup
            };
            const srcGroup = srcMap[sp.type] || jdmGroup;
            const clone = srcGroup.clone();
            clone.visible = true;
            if (sp.type === 'mitsu_i') {
              const aeroSub = clone.getObjectByName('mitsuICupAero');
              if (aeroSub) aeroSub.visible = !!sp.cupAero;
            }
            const brakeMat = new THREE.MeshStandardMaterial({ color: 0x7a0d12, emissive: 0xff1616, emissiveIntensity: 0.15, roughness: 0.12, metalness: 0.15 });
            let clonedPaintMat = null;
            clone.traverse((obj) => {
              if (!obj.isMesh) return;
              obj.castShadow = false;
              obj.receiveShadow = false;
              const m = obj.material;
              if (!m) return;
              if (m === jdmBrakeMat || m === r33BrakeMat || m === streetBrakeMat) {
                obj.material = brakeMat;
              } else if (streetPaintMats.includes(m) || (m.color && (m.clearcoat > 0.5 || m.metalness > 0.65) && m.roughness > 0.08 && m.roughness < 0.25 && m.color.getHex() !== 0xf8fafc && m.color.getHex() !== 0xf1f5f9 && m.color.getHex() !== 0xe8edf2)) {
                if (!clonedPaintMat) {
                  clonedPaintMat = m.clone();
                  clonedPaintMat.color.setHex(sp.color);
                  clonedPaintMat.roughness = 0.15;
                  clonedPaintMat.metalness = 0.34;
                  clonedPaintMat.envMapIntensity = 0.90;
                  if ('clearcoat' in clonedPaintMat) {
                    clonedPaintMat.clearcoat = 1.0;
                    clonedPaintMat.clearcoatRoughness = 0.04;
                  }
                }
                obj.material = clonedPaintMat;
              }
            });
            const aiWheels = ['FL', 'FR', 'RL', 'RR'].map((tag) => {
              const piv = clone.getObjectByName('aiWheel_' + tag);
              return piv ? { piv, spin: piv.getObjectByName('aiWheelSpin'), isFront: tag[0] === 'F' } : null;
            });
            chassis.add(clone);
            if (!raceAiGroup) { raceAiGroup = new THREE.Group(); scene.add(raceAiGroup); }
            raceAiGroup.add(root);
            nringAiPools[cls].push({
              carType: sp.type,
              wheels: aiWheels,
              wheelSpinAngle: 0,
              idxFloat: 0,
              offset: 0,
              vLat: 0,
              avoidOffset: 0,
              laneIdx: 0,
              laneTargetOff: 0,
              speed: 22,
              yaw: 0,
              pitch: 0,
              roll: 0,
              brakeOn: false,
              pace: sp.pace,
              aggro: sp.aggro,
              cupAero: !!sp.cupAero,
              finished: false,
              finishTime: 0,
              mass: sp.mass || 1480,
              arm: sp.arm || 1.36,
              rad: sp.rad || 0.87,
              passSide: 0,
              passTimer: 0,
              root,
              chassis,
              shadow,
              brakeMat,
              active: false
            });
          });
        };

        buildPool('gtr', [
          { type: 'r33', color: 0x102850, pace: 1.05, aggro: 0.88, mass: 1540, arm: 1.44, rad: 0.89 },
          { type: 'r33', color: 0x1b0b28, pace: 1.02, aggro: 0.78, mass: 1540, arm: 1.44, rad: 0.89 },
          { type: 'jdm', color: 0xd0d4da, pace: 0.99, aggro: 0.72, mass: 1280, arm: 1.32, rad: 0.86 },
          { type: 'r33', color: 0x781016, pace: 0.97, aggro: 0.65, mass: 1540, arm: 1.44, rad: 0.89 },
          { type: 'jdm', color: 0x323842, pace: 0.94, aggro: 0.58, mass: 1280, arm: 1.32, rad: 0.86 }
        ]);
        buildPool('street', [
          { type: 'hatch',         color: 0xd5d9df, pace: 1.05, aggro: 0.82, mass: 1240, arm: 1.24, rad: 0.85 },
          { type: 'crown',         color: 0x0e1117, pace: 1.02, aggro: 0.74, mass: 1520, arm: 1.44, rad: 0.89 },
          { type: 'coupe',         color: 0x80121a, pace: 1.00, aggro: 0.78, mass: 1220, arm: 1.24, rad: 0.85 },
          { type: 'wagonr_custom', color: 0x123224, pace: 0.98, aggro: 0.84, mass: 820,  arm: 1.02, rad: 0.76 },
          { type: 'mitsu_i',       color: 0x46162c, pace: 0.95, aggro: 0.72, mass: 880,  arm: 1.02, rad: 0.76, cupAero: true }
        ]);

        const otherCls = nringRaceClass === 'street' ? 'gtr' : 'street';
        nringAiPools[otherCls].forEach(a => { a.active = false; a.root.visible = false; });
        nringAiCars.length = 0;
        nringAiPools[nringRaceClass].forEach(a => nringAiCars.push(a));
        nringState.nringAiBuilt = true;
      }

      function ensureAiPhysCtx(ai) {
        if (ai.physCtx) return ai.physCtx;
        const spec = (typeof CAR_ENGINE_SPECS !== 'undefined' && CAR_ENGINE_SPECS[ai.carType]) || CAR_PARAMS;
        const cp = Object.assign({}, CAR_PARAMS, spec);
        if (typeof computeTheoreticalGearMaxSpeeds === 'function') {
          cp.gearMaxSpeeds = computeTheoreticalGearMaxSpeeds(cp);
        }
        const drivetrain = (ai.carType === 'r33') ? 'awd' : (ai.carType === 'hatch' ? 'fwd' : 'rwd');
        const ctx = createSimContext({
          carParams: cp,
          drivetrain,
          tireCompound: 'semislick',
          physicsMode: 'real',
          absEnabled: true,
          tcsEnabled: true,
          assistPct: 48,
          speedSteerEnabled: true,
          manualTrans: false
        });
        ctx.isAi = true;
        ctx.world.activeWorld = 'nring';
        ctx.world.nringNodes = (typeof getActiveRaceNodes === 'function') ? getActiveRaceNodes() : nringNodes;
        ctx.world.nringClosestIdx = 0;
        const _isShutoR = (typeof activeRaceCourse !== 'undefined' && activeRaceCourse !== 'nring');
        ctx.world.isShutoRace = _isShutoR;
        ctx.world.nringYBase = _isShutoR ? 0 : (typeof NRING_DATA !== 'undefined' ? NRING_DATA.yBase : 0);
        ctx.world.disableArenaBounds = true;
        ai.physCtx = ctx;
        return ctx;
      }

      function syncAiPhysFromCourse(ai) {
        const rNodes = (typeof getActiveRaceNodes === 'function') ? getActiveRaceNodes() : nringNodes;
        if (!rNodes || rNodes.length === 0) return;
        const ctx = ensureAiPhysCtx(ai);
        ctx.world.activeWorld = 'nring';
        ctx.world.nringNodes = rNodes;
        const _isShutoR = (typeof activeRaceCourse !== 'undefined' && activeRaceCourse !== 'nring');
        ctx.world.isShutoRace = _isShutoR;
        ctx.world.nringYBase = _isShutoR ? 0 : (typeof NRING_DATA !== 'undefined' ? NRING_DATA.yBase : 0);
        const N = rNodes.length;
        const isClosed = (typeof isActiveRaceClosed === 'function') ? isActiveRaceClosed() : true;
        const idxF = isClosed ? (((ai.idxFloat % N) + N) % N) : THREE.MathUtils.clamp(ai.idxFloat, 0, N - 1.001);
        const j0 = Math.floor(idxF) % N;
        const j1 = isClosed ? ((j0 + 1) % N) : Math.min(N - 1, j0 + 1);
        const frac = idxF - Math.floor(idxF);
        const nA = rNodes[j0], nB = rNodes[j1];
        const cx = THREE.MathUtils.lerp(nA.x, nB.x, frac);
        const cy = THREE.MathUtils.lerp(nA.y, nB.y, frac);
        const cz = THREE.MathUtils.lerp(nA.z, nB.z, frac);
        const nx = THREE.MathUtils.lerp(nA.nx, nB.nx, frac);
        const nz = THREE.MathUtils.lerp(nA.nz, nB.nz, frac);
        const tx = THREE.MathUtils.lerp(nA.tx, nB.tx, frac);
        const tz = THREE.MathUtils.lerp(nA.tz, nB.tz, frac);
        const wx = cx + nx * (ai.offset || 0);
        const wz = cz + nz * (ai.offset || 0);
        const wy = cy + ((typeof activeRaceCourse !== 'undefined' && activeRaceCourse !== 'nring') ? Math.sin(nA.bank || 0) * (ai.offset || 0) : nringCross(nA, ai.offset || 0));
        const yaw = ai.yaw !== undefined ? ai.yaw : Math.atan2(tx, tz);
        const spd = Math.max(0, ai.speed || 0);
        const st = ctx.state;
        const cp = ctx.carParams;
        st.x = wx; st.y = wy; st.z = wz;
        st.physY = wy;
        st.smoothRoadVyInit = false;
        st.contactScale = 1.0;
        st.heaveFzDelta = 0;
        if (st.dFzBumpFilt) st.dFzBumpFilt.fill(0);
        st.vx = Math.sin(yaw) * spd;
        st.vz = Math.cos(yaw) * spd;
        st.vy = 0;
        st.yaw = yaw;
        st.yawRate = 0;
        st.steerAngle = 0;
        st.pitch = 0; st.pitchVel = 0;
        st.roll = 0; st.rollVel = 0;
        st.heave = 0; st.heaveVel = 0;
        st.prevRoadY = wy; st.prevRoadVy = 0; st.prevRoadYValid = true;
        st.airborne = false;
        st.speed = spd;
        st.displaySpeedKmh = spd * 3.6;
        const w0 = spd / Math.max(0.2, cp.wheelRadius);
        for (let wi = 0; wi < 4; wi++) {
          st.wheelOmega[wi] = w0;
          st.wheelSteer[wi] = 0;
          st.wheelGroundOffset[wi] = 0;
        }
        let gear = 1;
        const gms = cp.gearMaxSpeeds || [16, 27, 40, 54, 74];
        for (let g = 0; g < gms.length; g++) {
          if (spd * 3.6 > gms[g] * 0.85 && g < 4) gear = g + 2;
          else break;
        }
        st.gear = gear;
        const ratio = cp.gearRatios[Math.max(0, Math.min(4, gear - 1))] * cp.finalDrive;
        st.rpm = THREE.MathUtils.clamp((w0 * ratio * 30) / Math.PI, cp.idleRpm, cp.redlineRpm * 0.92);
        st.clutchBlend = 1; st.clutchState = 'LOCKED';
        st.shiftTimer = 0; st.shiftDir = 0;
        ctx.world.nringClosestIdx = j0;
        ai.wheelSpinAngle = 0;
        ctx.inputs.isRollingAutopilot = true;
        ctx.inputs.autopilotSteer = 0;
        ctx.inputs.sliderThrottle = 0;
        ctx.inputs.down = false;
        ctx.inputs.brakeAnalog = 0;
        if (ai.root) {
          ai.root.position.set(wx, wy, wz);
          ai.root.rotation.y = yaw;
        }
      }

      function spawnNringAiBattle() {
        if (!nringBuilt || nringNodes.length === 0) return;
        initNringAiCars();
        const N = nringNodes.length;
        const baseIdx = nringClosestIdx || 0;
        const offsetsM = [42, 92, 150, 215, 290];
        nringAiCars.forEach((ai, i) => {
          ai.active = i < nringAiCount;
          ai.root.visible = ai.active;
          if (!ai.active) return;
          const j = ((baseIdx + Math.round(offsetsM[i] / NRING_SPACING)) % N + N) % N;
          const nd = nringNodes[j];
          ai.idxFloat = j;
          ai.offset = (i % 2 === 0 ? -1.4 : 1.4);
          ai.avoidOffset = 0;
          ai.laneIdx = 0; ai.bestLaneDev = undefined; ai.stuckTimer = 0; ai.unstuckPhase = 0; ai.unstuckTimer = 0; ai.unstuckCount = 0; ai.postCrashTimer = 0;
          ai.laneTargetOff = ai.offset;
          ai.vLat = 0;
          ai.speed = Math.min(34, (nringAiMaxSpeed ? nringAiMaxSpeed[j] : 30) * 0.78);
          ai.yaw = Math.atan2(nd.tx, nd.tz);
          ai.pitch = 0;
          ai.roll = 0;
          ai.brakeOn = false;
          syncAiPhysFromCourse(ai);
        });
      }

      // Ghost Car (Time Attack Best Lap) & AI Pass-By Doppler Audio & Proximity Radar
      let nringGhostMesh = null;
      let currentLapGhostSamples = [];
      let bestLapGhostSamples = null;
      let ghostRecTimer = 0;
      let currentLapNodeTimes = null;
      let bestLapNodeTimes = null;
      let lastDeltaSampleIdx = -1;
      let aiPassAudio = null;
      let aiPassWgSlots = [];
      const AI_WG_MAX_SLOTS = 2;

      function ensureGhostMesh() {
        if (nringGhostMesh) return nringGhostMesh;
        const gGroup = new THREE.Group();
        const gMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.32, depthWrite: false });
        const gBody = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.72, 4.55), gMat);
        gBody.position.y = 0.58;
        const gCab = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.42, 1.85), gMat);
        gCab.position.set(0, 1.06, -0.15);
        gGroup.add(gBody, gCab);
        gGroup.visible = false;
        nringWorldGroup.add(gGroup);
        nringGhostMesh = gGroup;
        return nringGhostMesh;
      }

      function updateProximityRadarAndDelta(dt) {
        const radarWrap = document.getElementById('proximity-radar-wrap');
        const radarCv = document.getElementById('proximity-radar-canvas');
        const deltaEl = document.getElementById('lap-delta-badge');

        if (radarWrap && radarCv) {
          const showRadar = !menuActive && !pauseActive && !spectateMode && activeWorld === 'nring' && racePhase !== 'intro' && racePhase !== 'finished' && nringAiCars.some(a => a.active);
          let hasNear = false;
          if (showRadar) {
            const pSin = Math.sin(state.yaw), pCos = Math.cos(state.yaw);
            const nearby = [];
            for (const ai of nringAiCars) {
              if (!ai.active) continue;
              const dx = ai.root.position.x - state.x;
              const dz = ai.root.position.z - state.z;
              const dist2 = dx * dx + dz * dz;
              if (dist2 < 28 * 28) {
                hasNear = true;
                const fwd = dx * pSin + dz * pCos;
                const left = dx * pCos - dz * pSin;
                nearby.push({ fwd, right: -left, dist: Math.sqrt(dist2) });
              }
            }
            if (hasNear) {
              const g = radarCv.getContext('2d');
              const W = radarCv.width, H = radarCv.height, cx = W * 0.5, cy = H * 0.5;
              const scale = (W * 0.46) / 28.0;
              g.clearRect(0, 0, W, H);
              g.strokeStyle = 'rgba(255,255,255,0.14)'; g.lineWidth = 1;
              g.beginPath(); g.arc(cx, cy, 12 * scale, 0, Math.PI * 2); g.stroke();
              g.beginPath(); g.arc(cx, cy, 24 * scale, 0, Math.PI * 2); g.stroke();
              g.fillStyle = '#f8fafc';
              g.fillRect(cx - 3.5, cy - 7, 7, 14);
              for (const n of nearby) {
                const px = cx + n.right * scale;
                const py = cy - n.fwd * scale;
                g.fillStyle = n.dist < 6.5 ? '#ef4444' : (n.dist < 13 ? '#f59e0b' : '#38bdf8');
                g.fillRect(px - 3.5, py - 7, 7, 14);
              }
            }
          }
          radarWrap.classList.toggle('hidden', !hasNear);
        }

        if (activeWorld === 'nring' && nringNodes.length > 0 && !menuActive && !pauseActive && !spectateMode && racePhase !== 'intro' && racePhase !== 'finished') {
          const N = nringNodes.length;
          const elapsed = (performance.now() - state.nurbStartTime) / 1000;
          if (!currentLapNodeTimes || currentLapNodeTimes.length !== N) currentLapNodeTimes = new Float32Array(N);
          const curIdx = Math.max(0, Math.min(N - 1, nringClosestIdx || 0));
          if (curIdx !== lastDeltaSampleIdx) {
            currentLapNodeTimes[curIdx] = elapsed;
            lastDeltaSampleIdx = curIdx;
          }
          if (deltaEl) {
            if (bestLapNodeTimes && bestLapNodeTimes[curIdx] > 0.1 && elapsed > 2.0) {
              const diff = elapsed - bestLapNodeTimes[curIdx];
              deltaEl.textContent = `${diff >= 0 ? '+' : ''}${diff.toFixed(2)}s`;
              deltaEl.className = `pointer-events-none fixed top-28 sm:top-32 inset-x-0 mx-auto w-fit z-25 glass rounded-[2px] px-3 py-0.5 mono text-xs font-black tracking-wider border ${diff <= 0 ? 'border-emerald-400/50 text-emerald-300' : 'border-rose-400/50 text-rose-300'}`;
              deltaEl.classList.remove('hidden');
            } else {
              deltaEl.classList.add('hidden');
            }
          }
          if (!nringRaceMode && powerMode !== 'ultra') {
            ghostRecTimer += dt;
            if (ghostRecTimer >= 0.08) {
              ghostRecTimer = 0;
              currentLapGhostSamples.push({ t: elapsed, x: state.x, y: state.y, z: state.z, yaw: state.yaw });
            }
            const gm = ensureGhostMesh();
            if (bestLapGhostSamples && bestLapGhostSamples.length > 2) {
              let gi = 0;
              while (gi < bestLapGhostSamples.length - 2 && bestLapGhostSamples[gi + 1].t < elapsed) gi++;
              const a = bestLapGhostSamples[gi], b = bestLapGhostSamples[gi + 1];
              const u = THREE.MathUtils.clamp((elapsed - a.t) / Math.max(0.01, b.t - a.t), 0, 1);
              gm.position.set(THREE.MathUtils.lerp(a.x, b.x, u), THREE.MathUtils.lerp(a.y, b.y, u), THREE.MathUtils.lerp(a.z, b.z, u));
              const dY = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
              gm.rotation.y = a.yaw + dY * u;
              gm.visible = true;
            } else {
              gm.visible = false;
            }
          } else if (nringGhostMesh) {
            nringGhostMesh.visible = false;
          }
        } else if (deltaEl) {
          deltaEl.classList.add('hidden');
        }
      }

      function estimateAiDrivetrain(spd, isBraking, carType) {
        const s = Math.max(0, spd);
        const gearTops = [18, 30, 44, 58, 78];
        let gear = 1;
        for (let g = 0; g < gearTops.length; g++) {
          if (s > gearTops[g] && g < 4) gear = g + 2;
          else break;
        }
        const prevTop = gear > 1 ? gearTops[gear - 2] : 0;
        const curTop = gearTops[gear - 1];
        const span = Math.max(8, curTop - prevTop);
        const frac = THREE.MathUtils.clamp((s - prevTop * 0.72) / (curTop - prevTop * 0.72), 0.18, 0.96);
        const redline = carType === 'kei' ? 7600 : (carType === 'r33' ? 8200 : 7500);
        const idle = 1200;
        const rpm = idle + frac * (redline - idle);
        const throttle = isBraking ? 0.04 : THREE.MathUtils.clamp(0.38 + (s / 65) * 0.54, 0.35, 0.94);
        return { gear, rpm, throttle, redline };
      }

      function createAiWgSlot() {
        try {
          const node = new AudioWorkletNode(audioCtx, 'engine-synth-processor', {
            numberOfInputs: 0,
            numberOfOutputs: 1,
            outputChannelCount: [2]
          });
          const g = audioCtx.createGain();
          g.gain.value = 0;
          let panner = null;
          if (typeof audioCtx.createPanner === 'function') {
            panner = audioCtx.createPanner();
            panner.panningModel = 'HRTF';
            panner.distanceModel = 'inverse';
            panner.refDistance = 6.0;
            panner.maxDistance = 95.0;
            panner.rolloffFactor = 1.05;
          }
          node.connect(g);
          if (panner) {
            g.connect(panner);
            panner.connect(masterComp || masterGain);
          } else {
            g.connect(masterComp || masterGain);
          }
          const slot = {
            node, gain: g, panner, targetId: null, broken: false,
            spatial: {
              delL: new Float32Array([48, 48, 48, 48, 48]),
              delR: new Float32Array([48, 48, 48, 48, 48]),
              gainL: new Float32Array([0.65, 0.25, 0.25, 0.18, 0.18]),
              gainR: new Float32Array([0.65, 0.25, 0.25, 0.18, 0.18]),
              delGnd: new Float32Array([64, 64, 64, 64, 64]),
              gainGnd: new Float32Array([0.12, 0.06, 0.06, 0.04, 0.04]),
              delWall: new Float32Array([320, 320, 320, 320, 320]),
              gainWall: new Float32Array([0, 0, 0, 0, 0]),
              airAlpha: new Float32Array([0.85, 0.85, 0.85, 0.85, 0.85]),
              warpReset: true
            }
          };
          node.onprocessorerror = () => {
            slot.broken = true;
            try { g.gain.value = 0; node.disconnect(); } catch (_) {}
          };
          return slot;
        } catch (_) {
          return null;
        }
      }

      function muteAllAiPassAudio() {
        if (!audioCtx) return;
        const tNow = audioCtx.currentTime;
        if (aiPassAudio) aiPassAudio.gain.gain.setTargetAtTime(0, tNow, 0.05);
        for (let si = 0; si < aiPassWgSlots.length; si++) {
          const sl = aiPassWgSlots[si];
          sl.gain.gain.setTargetAtTime(0, tNow, 0.05);
          if (!sl.broken) {
            try { sl.node.port.postMessage({ isMuted: true, rpm: 900, throttle: 0, boost: -0.6 }); } catch (_) {}
          }
          sl.targetId = null;
        }
      }

export { updateCourseNavi, nringRaceClass, initNringAiCars, ensureAiPhysCtx, syncAiPhysFromCourse, spawnNringAiBattle, currentLapGhostSamples, bestLapGhostSamples, currentLapNodeTimes, bestLapNodeTimes, aiPassAudio, aiPassWgSlots, AI_WG_MAX_SLOTS, updateProximityRadarAndDelta, estimateAiDrivetrain, createAiWgSlot, muteAllAiPassAudio };
