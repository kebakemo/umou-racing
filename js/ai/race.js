import "../ui/navigation.js";
import { liveSetup, CAR_PARAMS } from "../physics/tire.js";
import { powerMode, timeOfDay, camera, activeWorld, rendererState } from "../graphics/renderer.js";
import { nringNodes, nringAiCount, nringAiCars, nringAiBuilt, nringBuilt, NRING_SPACING, nringState } from "../tracks/nring.js";
import { emitSparks } from "../vehicles/factory.js";
import { audioCtx, masterGain, masterComp, isMuted, CAR_ACOUSTIC_PROFILES } from "../audio/engine.js";
import { pauseActive, inputState } from "../core/input.js";
import { state } from "../core/state.js";
import { shutoTrafficCars } from "../tracks/shuto.js";
import { stepPhysicsCore } from "../physics/dynamics.js";
import { liveEvents, liveWorldRef } from "../physics/player.js";
import { nringRaceClass, ensureAiPhysCtx, spawnNringAiBattle, aiPassAudio, aiPassWgSlots, AI_WG_MAX_SLOTS, estimateAiDrivetrain, createAiWgSlot, muteAllAiPassAudio, navigationState } from "../ui/navigation.js";
import { activeRaceCourse, shutoRaceNodes, getActiveRaceNodes, getActiveRaceMaxSpeed, getActiveRaceIdealOffset, getActiveRaceClosestIdx, isActiveRaceClosed, nringRaceMode, racePhase, spectateMode, spectateCarIdx, raceState } from "../modes/race.js";
import { menuActive, menuState } from "../ui/menu.js";

function updateAiPassByAudio() {
        if (!audioCtx || isMuted || pauseActive || menuActive || (activeWorld !== 'nring' && activeWorld !== 'shuto') || powerMode === 'ultra') {
          muteAllAiPassAudio();
          return;
        }
        const candidates = [];
        if (activeWorld === 'nring') {
          window.__nringAiFrame = ((window.__nringAiFrame || 0) + 1) | 0;
        for (let i = 0; i < nringAiCars.length; i++) {
            const ai = nringAiCars[i];
            if (!ai.active || ai.speed <= 4) continue;
            const dx = ai.root.position.x - camera.position.x;
            const dz = ai.root.position.z - camera.position.z;
            const dist = Math.hypot(dx, dz);
            if (dist < 52) {
              const aVx = Math.sin(ai.yaw) * ai.speed - state.vx;
              const aVz = Math.cos(ai.yaw) * ai.speed - state.vz;
              const relV = (aVx * (-dx) + aVz * (-dz)) / Math.max(0.5, dist);
              const aSt = ai.physCtx ? ai.physCtx.state : null;
              const aTel = ai.physCtx ? ai.physCtx.telemetry : null;
              candidates.push({
                id: 'nring_' + i,
                dist, spd: ai.speed, relV,
                carType: ai.carType || 'r33',
                isBraking: !!ai.brakeOn,
                x: ai.root.position.x, y: ai.root.position.y + 0.6, z: ai.root.position.z,
                realRpm: aSt ? aSt.rpm : null,
                realGear: aSt ? aSt.gear : null,
                realBoost: aSt ? aSt.boost : null,
                realThrottle: aTel ? aTel.effThrottle : null,
                realTurboRpm: aTel ? aTel.turboRpm : null,
                realBov: aTel ? aTel.bovVentFlow : null,
                realFuelCut: aTel ? aTel.fuelCut : false,
                realLoad: aTel ? aTel.engineLoad : null
              });
            }
          }
        } else if (activeWorld === 'shuto' && typeof shutoTrafficCars !== 'undefined' && !(typeof nringRaceMode !== 'undefined' && nringRaceMode && typeof activeRaceCourse !== 'undefined' && activeRaceCourse !== 'nring')) {
          for (let ti = 0; ti < shutoTrafficCars.length; ti++) {
            const tc = shutoTrafficCars[ti];
            if (!tc.mesh || !tc.mesh.visible) continue;
            const spd = tc.speedMps || 20;
            if (spd <= 4) continue;
            const px = tc.mesh.position.x, py = tc.mesh.position.y, pz = tc.mesh.position.z;
            const dx = px - camera.position.x, dy = py - camera.position.y, dz = pz - camera.position.z;
            const dist = Math.hypot(dx, dy, dz);
            if (dist < 52) {
              const yaw = tc.mesh.rotation.y || 0;
              const aVx = Math.sin(yaw) * spd - state.vx;
              const aVz = Math.cos(yaw) * spd - state.vz;
              const relV = (aVx * (-dx) + aVz * (-dz)) / Math.max(0.5, dist);
              candidates.push({
                id: 'shuto_' + ti,
                dist, spd, relV,
                carType: tc.carId || 'crown',
                isBraking: false,
                x: px, y: py + 0.6, z: pz
              });
            }
          }
        }
        if (candidates.length === 0) {
          muteAllAiPassAudio();
          return;
        }
        candidates.sort((a, b) => a.dist - b.dist);

        // Use WaveguideEngineKernel AudioWorklet slots when active (identical engine sound to player!)
        const canUseWorklet = (window.__activeAudioMode === 'worklet' && typeof AudioWorkletNode !== 'undefined');
        if (canUseWorklet) {
          const tNow = audioCtx.currentTime;
          if (aiPassAudio) aiPassAudio.gain.gain.setTargetAtTime(0, tNow, 0.05);
          while (aiPassWgSlots.length < AI_WG_MAX_SLOTS) {
            const sl = createAiWgSlot();
            if (!sl) break;
            aiPassWgSlots.push(sl);
          }
          if (aiPassWgSlots.length > 0 && !aiPassWgSlots[0].broken) {
            for (let si = 0; si < aiPassWgSlots.length; si++) {
              const sl = aiPassWgSlots[si];
              if (sl.broken) continue;
              const c = candidates[si];
              if (!c) {
                sl.gain.gain.setTargetAtTime(0, tNow, 0.05);
                sl.node.port.postMessage({ isMuted: true, rpm: 900, throttle: 0, boost: -0.6 });
                sl.targetId = null;
                continue;
              }
              if (sl.panner) {
                const p = sl.panner;
                if (p.positionX) {
                  p.positionX.setValueAtTime(c.x, tNow);
                  p.positionY.setValueAtTime(c.y, tNow);
                  p.positionZ.setValueAtTime(c.z, tNow);
                } else if (typeof p.setPosition === 'function') {
                  p.setPosition(c.x, c.y, c.z);
                }
              }
              const switched = (sl.targetId !== c.id);
              sl.targetId = c.id;
              const prof = CAR_ACOUSTIC_PROFILES[c.carType] || CAR_ACOUSTIC_PROFILES.r33;
              const dtInfo = estimateAiDrivetrain(c.spd, c.isBraking, c.carType);
              const useRealRpm = (c.realRpm !== null && Number.isFinite(c.realRpm));
              const baseRpm = useRealRpm ? c.realRpm : dtInfo.rpm;
              const baseGear = (c.realGear !== null && c.realGear !== undefined) ? c.realGear : dtInfo.gear;
              const baseThr = (c.realThrottle !== null && c.realThrottle !== undefined) ? c.realThrottle : dtInfo.throttle;
              const doppler = THREE.MathUtils.clamp(1.0 / (1.0 - THREE.MathUtils.clamp(c.relV, -65, 65) / 340), 0.78, 1.28);
              const airAlpha = THREE.MathUtils.clamp(Math.exp(-c.dist * 0.018), 0.25, 0.94);
              for (let e = 0; e < 5; e++) sl.spatial.airAlpha[e] = airAlpha;
              sl.spatial.warpReset = switched;
              const hasTurbo = (prof.turboBlades || 0) > 0;
              const rpmNorm = THREE.MathUtils.clamp((baseRpm - 1200) / (dtInfo.redline - 1200), 0, 1);
              const boost = (c.realBoost !== null && c.realBoost !== undefined) ? c.realBoost : (hasTurbo ? (-0.45 + baseThr * rpmNorm * 1.45) : -0.35);
              const amp = Math.pow(Math.max(0, 1.0 - c.dist / 52.0), 1.35) * (sl.panner ? 0.55 : 0.32);
              sl.gain.gain.setTargetAtTime(amp, tNow, switched ? 0.06 : 0.03);
              sl.node.port.postMessage({
                rpm: baseRpm * doppler,
                throttle: baseThr,
                mapKpa: 101.3 + boost * 100,
                boost,
                turboRpm: (c.realTurboRpm !== null && c.realTurboRpm !== undefined) ? c.realTurboRpm : (hasTurbo ? (18000 + Math.max(0, boost + 0.3) * 78000) : 0),
                engineLoad: (c.realLoad !== null && c.realLoad !== undefined) ? c.realLoad : (0.15 + baseThr * 0.75),
                transRpm: baseRpm,
                transmittedTorque: baseThr * 260,
                exhaustTempC: 420 + rpmNorm * 420,
                bovVentFlow: (c.realBov !== null && c.realBov !== undefined) ? c.realBov : ((c.isBraking && hasTurbo) ? 0.45 : 0),
                fuelCut: !!c.realFuelCut,
                gear: baseGear,
                isMuted: false,
                resetSmooth: switched,
                camWindSpeed: 0,
                srcGains: { exh: 1.0, int: 0.12, mech: 0.35, gear: 0.22, turbo: hasTurbo ? 0.65 : 0.0 },
                spatial: sl.spatial,
                profile: prof
              });
            }
            return;
          }
        }

        // Fallback oscillator pass-by (when AudioWorklet is unavailable)
        const best = candidates[0];
        if (best.dist < 42 && best.spd > 8) {
          if (!aiPassAudio) {
            const oscFund = audioCtx.createOscillator();
            oscFund.type = 'triangle';
            const oscHarm = audioCtx.createOscillator();
            oscHarm.type = 'sine';
            const shaper = audioCtx.createWaveShaper();
            const curve = new Float32Array(256);
            for (let si = 0; si < 256; si++) {
              const x = (si * 2) / 255 - 1;
              curve[si] = Math.tanh(x * 2.4 + 0.25 * x * x);
            }
            shaper.curve = curve;
            const bp = audioCtx.createBiquadFilter();
            bp.type = 'bandpass';
            bp.Q.value = 1.1;
            const lp = audioCtx.createBiquadFilter();
            lp.type = 'lowpass';
            lp.frequency.value = 620;
            const g = audioCtx.createGain();
            g.gain.value = 0;
            let panner = null;
            if (typeof audioCtx.createPanner === 'function') {
              panner = audioCtx.createPanner();
              panner.panningModel = 'HRTF';
              panner.distanceModel = 'inverse';
              panner.refDistance = 5.0;
              panner.maxDistance = 90.0;
              panner.rolloffFactor = 1.15;
            }
            oscFund.connect(shaper);
            oscHarm.connect(shaper);
            shaper.connect(bp);
            bp.connect(lp);
            lp.connect(g);
            if (panner) {
              g.connect(panner);
              panner.connect(masterComp || masterGain);
            } else {
              g.connect(masterComp || masterGain);
            }
            oscFund.start();
            oscHarm.start();
            navigationState.aiPassAudio = { oscFund, oscHarm, bp, lp, gain: g, panner };
          }
          const tNow = audioCtx.currentTime;
          if (aiPassAudio.panner) {
            const p = aiPassAudio.panner;
            if (p.positionX) {
              p.positionX.setValueAtTime(best.x, tNow);
              p.positionY.setValueAtTime(best.y, tNow);
              p.positionZ.setValueAtTime(best.z, tNow);
            } else if (typeof p.setPosition === 'function') {
              p.setPosition(best.x, best.y, best.z);
            }
          }
          const prof = CAR_ACOUSTIC_PROFILES[best.carType] || CAR_ACOUSTIC_PROFILES.r33;
          const cylOrder = (prof.cylinders || 6) * 0.5;
          const dtInfo = estimateAiDrivetrain(best.spd, best.isBraking, best.carType);
          const doppler = THREE.MathUtils.clamp(1.0 / (1.0 - THREE.MathUtils.clamp(best.relV, -65, 65) / 340), 0.78, 1.28);
          const fireHz = (dtInfo.rpm / 60) * cylOrder * doppler;
          const amp = Math.pow(Math.max(0, 1.0 - best.dist / 42.0), 1.5) * (aiPassAudio.panner ? 0.24 : 0.16);
          const airCutHz = Math.max(260, (420 + best.spd * 14) * Math.exp(-best.dist * 0.022));
          aiPassAudio.oscFund.frequency.setTargetAtTime(fireHz, tNow, 0.025);
          aiPassAudio.oscHarm.frequency.setTargetAtTime(fireHz * 2.0, tNow, 0.025);
          aiPassAudio.bp.frequency.setTargetAtTime((prof.helmholtzHz || 110) * 2.4 + best.spd * 5.0, tNow, 0.03);
          aiPassAudio.lp.frequency.setTargetAtTime(airCutHz, tNow, 0.03);
          aiPassAudio.gain.gain.setTargetAtTime(amp, tNow, 0.03);
        } else if (aiPassAudio) {
          aiPassAudio.gain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.05);
        }
      }

      function stepNringAiPhysics(dt) {
        const isShutoRace = (activeWorld === 'shuto' && nringRaceMode && activeRaceCourse !== 'nring' && shutoRaceNodes.length > 0);
        if (!isShutoRace && (activeWorld !== 'nring' || !nringBuilt || nringNodes.length === 0)) return;
        if (nringAiCount <= 0) return;
        for (let i = 0; i < nringAiCars.length; i++) {
          const ai = nringAiCars[i];
          if (!ai.active || !ai.physCtx) continue;
          stepPhysicsCore(ai.physCtx, dt);
        }
      }

      function stepNringAi(dt) {
        const isShutoRace = (activeWorld === 'shuto' && nringRaceMode && activeRaceCourse !== 'nring' && shutoRaceNodes.length > 0);
        if (!isShutoRace && (activeWorld !== 'nring' || !nringBuilt || nringNodes.length === 0)) {
          for (let i = 0; i < nringAiCars.length; i++) nringAiCars[i].root.visible = false;
          return;
        }
        if (nringAiCount <= 0) {
          for (let i = 0; i < nringAiCars.length; i++) nringAiCars[i].root.visible = false;
          return;
        }
        if (!nringAiBuilt) spawnNringAiBattle();
        const rNodes = getActiveRaceNodes();
        const rMaxSpd = getActiveRaceMaxSpeed();
        const rIdealOff = getActiveRaceIdealOffset();
        const rClosed = isActiveRaceClosed();
        const N = rNodes.length;
        const wrapR = (k) => rClosed ? (((k % N) + N) % N) : Math.max(0, Math.min(N - 1, k));

        const pIdx = Math.max(0, Math.min(N - 1, getActiveRaceClosestIdx() || 0));
        const pNd = rNodes[pIdx];
        const pOffset = (state.x - pNd.x) * pNd.nx + (state.z - pNd.z) * pNd.nz;
        const pSpeed = Math.hypot(state.vx, state.vz);
        let pSlipDrag = 1.0;
        if (pSpeed > 22.0 && !spectateMode) {
          for (let k = 0; k < nringAiCars.length; k++) {
            const aiS = nringAiCars[k];
            if (!aiS.active) continue;
            let dN = aiS.idxFloat - pIdx;
            if (rClosed) {
              if (dN < -N * 0.5) dN += N;
              if (dN > N * 0.5) dN -= N;
            }
            const ds = dN * NRING_SPACING;
            if (ds >= 6.0 && ds <= 36.0 && Math.abs(aiS.offset - pOffset) < 1.55) {
              const eff = 1.0 - (ds - 6.0) / 30.0;
              pSlipDrag = Math.min(pSlipDrag, 1.0 - 0.28 * eff);
            }
          }
        }
        liveWorldRef.slipstreamDragFactor = pSlipDrag;
        const aiHoldingGrid = nringRaceMode && (racePhase === 'intro' || racePhase === 'countdown');

        // Pre-sync all active AI course progress & offsets from latest 240Hz physics state
        for (let i = 0; i < nringAiCars.length; i++) {
          const ai = nringAiCars[i];
          if (!ai.active) continue;
          const ctxPre = ensureAiPhysCtx(ai);
          const stPre = ctxPre.state;
          const jPre = wrapR(Math.floor(ai.idxFloat));
          const cIdxPre = wrapR(ctxPre.world.nringClosestIdx !== undefined ? ctxPre.world.nringClosestIdx : jPre);
          const nAPre = rNodes[cIdxPre];
          const dxPre = stPre.x - nAPre.x, dzPre = stPre.z - nAPre.z;
          const lonPre = dxPre * nAPre.tx + dzPre * nAPre.tz;
          const rawNewIdx = cIdxPre + lonPre / NRING_SPACING;
          const newIdxPre = rClosed ? ((rawNewIdx % N + N) % N) : THREE.MathUtils.clamp(rawNewIdx, 0, N - 1.001);
          let dIdxPre = newIdxPre - ai.idxFloat;
          if (rClosed) {
            if (dIdxPre < -N * 0.5) dIdxPre += N;
            if (dIdxPre > N * 0.5) dIdxPre -= N;
          }
          const prevIdxPre = ai.idxFloat;
          ai.idxFloat = newIdxPre;
          if (!aiHoldingGrid && rClosed && prevIdxPre > N * 0.9 && ai.idxFloat < N * 0.1) ai.lap = (ai.lap || 0) + 1;
          ai.raceProg = (ai.raceProg !== undefined ? ai.raceProg : 0) + dIdxPre;
          ai.offset = dxPre * nAPre.nx + dzPre * nAPre.nz;
          ai.vLat = stPre.vx * nAPre.nx + stPre.vz * nAPre.nz;
          ai.speed = Math.hypot(stPre.vx, stPre.vz);
          stPre.speed = ai.speed;
          ai.yaw = stPre.yaw;
          ai.pitch = stPre.pitch + stPre.roadPitch;
          ai.roll = stPre.roll + stPre.roadRoll;
          ai.heave = stPre.heave;
        }

        // Adaptive Player-Matched Pace + Real-Time User AI Strength Multiplier
        const aiPaceScale = window.__aiPaceScale || 1.0;
        if (!window.__aiPaceTracker) window.__aiPaceTracker = { cornerRatio: 1.0, straightRatio: 1.02 };
        const pTracker = window.__aiPaceTracker;
        if (!spectateMode && !aiHoldingGrid && pSpeed > 8.0 && Math.abs(state.yawRate) < 0.75 && rMaxSpd && rMaxSpd[pIdx] > 10.0) {
          const instCorner = THREE.MathUtils.clamp(pSpeed / rMaxSpd[pIdx], 0.88, 1.03);
          const instStraight = THREE.MathUtils.clamp(pSpeed / rMaxSpd[pIdx], 0.90, 1.18);
          if (Math.abs(pNd.kap) > 0.008) {
            pTracker.cornerRatio += (instCorner - pTracker.cornerRatio) * Math.min(1, dt * 1.35);
          } else if (Math.abs(pNd.kap) < 0.004) {
            pTracker.straightRatio += (instStraight - pTracker.straightRatio) * Math.min(1, dt * 1.35);
          }
        }
        const activeAiList = spectateMode ? nringAiCars.filter(a => a.active) : null;
        const specAi = (spectateMode && activeAiList && activeAiList.length > 0) ? activeAiList[spectateCarIdx % activeAiList.length] : null;
        let cullRefX = state.x, cullRefZ = state.z;
        if (specAi) {
          const sj = wrapR(Math.floor(specAi.idxFloat));
          const snd = rNodes[sj];
          cullRefX = snd ? snd.x : specAi.root.position.x;
          cullRefZ = snd ? snd.z : specAi.root.position.z;
        }

        for (let i = 0; i < nringAiCars.length; i++) {
          const ai = nringAiCars[i];
          if (!ai.active) { ai.root.visible = false; continue; }

          const j0 = wrapR(Math.floor(ai.idxFloat));
          const nd = rNodes[j0];
          const hw = nd.w * 0.5;
          const safeLim = Math.max(1.2, hw - (isShutoRace ? 2.35 : 1.35));

          const lookNodes = Math.max(3, Math.min(16, Math.round(ai.speed * 0.34 / NRING_SPACING)));
          const jLook = wrapR(j0 + lookNodes);
          const idealLine = rIdealOff ? rIdealOff[jLook] : 0;
          const rawCurveMax = rMaxSpd ? rMaxSpd[j0] : 40;
          const baseCurveMax = nringRaceClass === 'street' ? Math.min(rawCurveMax, 52.8) : rawCurveMax;
          const cornerBlend = THREE.MathUtils.clamp(Math.abs(nd.kap) / 0.014, 0, 1);
          const matchedRatio = THREE.MathUtils.lerp(pTracker.straightRatio, pTracker.cornerRatio, cornerBlend);
          // Subtle gap-aware racecraft (keeps pack competitive without unnatural teleporting)
          let pGapNodes = j0 - pIdx;
          if (pGapNodes < -N * 0.5) pGapNodes += N;
          if (pGapNodes > N * 0.5) pGapNodes -= N;
          const pGapM = pGapNodes * NRING_SPACING;
          let gapPaceMod = 1.0;
          if (!spectateMode && !aiHoldingGrid) {
            if (pGapM > 120) gapPaceMod = THREE.MathUtils.clamp(1.0 - (pGapM - 120) / 1500, 0.94, 1.0);
            else if (pGapM < -25) gapPaceMod = THREE.MathUtils.clamp(1.0 + (-pGapM - 25) / 420, 1.0, 1.20);
          }
          // Apply rubber-band & player-pace boost ONLY on straights; strictly cap cornering at physical tire limit!
          const straightPace = THREE.MathUtils.lerp(ai.pace, matchedRatio * (0.98 + (ai.pace - 0.98) * 0.55), 0.35) * gapPaceMod * aiPaceScale;
          const cornerPaceCap = Math.min(0.95, ai.pace * 0.93 * Math.min(1.02, aiPaceScale));
          const effectivePace = THREE.MathUtils.lerp(straightPace, Math.min(straightPace, cornerPaceCap), cornerBlend);
          let targetSpeed = baseCurveMax * effectivePace;
          if (!rClosed && ai.idxFloat >= N - 35) targetSpeed = 6.0;

          if (ai.passTimer > 0) ai.passTimer = Math.max(0, ai.passTimer - dt);
          else ai.passSide = 0;

          // Collect all nearby cars (ahead, beside, and slightly behind)
          const obsList = [];
          const pushObs = (oIdxFloat, oOffset, oSpeed) => {
            let dNodes = oIdxFloat - ai.idxFloat;
            if (dNodes < -N * 0.5) dNodes += N;
            if (dNodes > N * 0.5) dNodes -= N;
            const ds = dNodes * NRING_SPACING;
            if (ds >= -6.0 && ds <= 74.0) obsList.push({ ds, off: oOffset, spd: oSpeed });
          };
          pushObs(pIdx, pOffset, pSpeed);
          for (let k = 0; k < nringAiCars.length; k++) {
            if (k === i || !nringAiCars[k].active) continue;
            pushObs(nringAiCars[k].idxFloat, nringAiCars[k].offset, nringAiCars[k].speed);
          }

          let closestAhead = null;
          let fastestBehind = null;
          let sidePush = 0;
          let inSlipstream = false;
          const isInBrakingZone = ai.brakeOn || (baseCurveMax < ai.speed - 2.0);
          const isOffTrackEdge = Math.abs(ai.offset) > (hw * 0.5 - 1.25);
          const preCtx = ensureAiPhysCtx(ai);
          const preSt = preCtx.state;
          const preFwd = preSt.vx * Math.sin(preSt.yaw) + preSt.vz * Math.cos(preSt.yaw);
          const preLat = preSt.vx * Math.cos(preSt.yaw) - preSt.vz * Math.sin(preSt.yaw);
          const preSlip = ai.speed > 4.0 ? Math.abs(Math.atan2(-preLat, Math.max(3.0, preFwd))) : 0;
          if (!aiHoldingGrid && (ai.unstuckPhase > 0 || preSlip > 0.34 || Math.abs(ai.offset) > safeLim + 0.35)) {
            ai.postCrashTimer = 2.6;
          } else {
            ai.postCrashTimer = Math.max(0, (ai.postCrashTimer || 0) - dt);
          }
          const speedMerge = THREE.MathUtils.clamp((ai.speed - 11.0) / 9.0, 0.12, 1.0);
          const crashMergeScale = (ai.postCrashTimer || 0) > 0 ? (1.0 - 0.65 * THREE.MathUtils.clamp(ai.postCrashTimer / 2.6, 0, 1)) : 1.0;
          const lineMerge = aiHoldingGrid ? 1.0 : (speedMerge * crashMergeScale);

          // Collect extended rear awareness for Blue Flag / Sportsmanship yielding
          if (!aiHoldingGrid) {
            const checkBehind = (oIdxFloat, oOffset, oSpeed) => {
              let dNodes = oIdxFloat - ai.idxFloat;
              if (dNodes < -N * 0.5) dNodes += N;
              if (dNodes > N * 0.5) dNodes -= N;
              const ds = dNodes * NRING_SPACING;
              if (ds < -2.0 && ds >= -46.0) {
                const closeRate = oSpeed - ai.speed;
                if (closeRate > 7.5) {
                  if (!fastestBehind || ds > fastestBehind.ds) fastestBehind = { ds, off: oOffset, spd: oSpeed, closeRate };
                }
              }
            };
            checkBehind(pIdx, pOffset, pSpeed);
            for (let k = 0; k < nringAiCars.length; k++) {
              if (k === i || !nringAiCars[k].active) continue;
              checkBehind(nringAiCars[k].idxFloat, nringAiCars[k].offset, nringAiCars[k].speed);
            }
          }

          for (let m = 0; m < obsList.length; m++) {
            const ob = obsList[m];
            const dLat = ob.off - ai.offset;
            const absDLat = Math.abs(dLat);
            // 1. Side-by-side & diagonal spatial awareness (leave generous 3.15m clearance)
            if (ob.ds >= -6.5 && ob.ds <= 12.0 && absDLat < 3.15) {
              const pushDir = dLat >= 0 ? -1 : 1;
              const needed = (3.15 - absDLat) * pushDir;
              if (Math.abs(needed) > Math.abs(sidePush)) sidePush = needed;
            }
            // 2. Closest obstacle in our current path ahead
            if (ob.ds > 1.5 && absDLat < 2.75) {
              if (!closestAhead || ob.ds < closestAhead.ds) closestAhead = ob;
            }
            // 3. Aerodynamic slipstream behind a car on fast sections
            if (ob.ds >= 6.0 && ob.ds <= 34.0 && absDLat < 1.35 && ai.speed > 30.0) {
              inSlipstream = true;
            }
          }

          if (inSlipstream && !aiHoldingGrid) {
            targetSpeed *= 1.045;
          }

          // Phase 1: 5-Lane Lattice + Relative-to-Ideal Cubic Hermite Trajectory Evaluation
          const baseHorizon = THREE.MathUtils.clamp(ai.speed * 0.72 + 12.0, 18.0, 38.0);
          const horizonDist = (closestAhead && closestAhead.ds > 10.0) ? Math.min(baseHorizon, Math.max(18.0, closestAhead.ds * 0.92)) : baseHorizon;
          const jHorizon = wrapR(j0 + Math.max(4, Math.round(horizonDist / NRING_SPACING)));
          const ndHorizon = rNodes[jHorizon];
          const horizonLim = Math.max(1.2, ndHorizon.w * 0.5 - (isShutoRace ? 2.25 : 1.25));
          const idealNow = rIdealOff ? rIdealOff[j0] : 0;
          const idealHorizon = rIdealOff ? rIdealOff[jHorizon] : 0;
          const curDev = ai.offset - idealNow;

          let bestLaneIdx = 0;
          let bestLaneDev = 0;
          let bestLaneCost = 1e9;
          let yieldBiasDev = null;

          // Sportsmanship Rule A (FIA Blue Flag): Bias lattice target off the line for faster car behind
          if (!aiHoldingGrid && fastestBehind && !isInBrakingZone && !closestAhead) {
            const dLatB = fastestBehind.off - ai.offset;
            if (Math.abs(dLatB) < 2.4) {
              const yieldDir = Math.abs(dLatB) > 0.45 ? (dLatB > 0 ? -1 : 1) : (idealHorizon >= 0 ? -1 : 1);
              yieldBiasDev = yieldDir * 2.85;
              if (Math.abs(nd.kap) < 0.008 && fastestBehind.ds > -20) {
                targetSpeed *= 0.94;
              }
            }
          }

          // Phase 2: Check for slipstream draft target on fast straights (14m-36m ahead)
          let draftTargetOff = null;
          if (!isShutoRace && !aiHoldingGrid && Math.abs(nd.kap) < 0.006 && ai.speed > 30.0 && yieldBiasDev === null) {
            let bestDraftDs = 999;
            for (let m = 0; m < obsList.length; m++) {
              const ob = obsList[m];
              const relSpd = ai.speed - ob.spd;
              if (ob.ds >= 14.0 && ob.ds <= 36.0 && relSpd > -1.0 && relSpd < 5.5 && ob.ds < bestDraftDs) {
                bestDraftDs = ob.ds;
                draftTargetOff = ob.off;
              }
            }
          }

          const runLatticeNow = !aiHoldingGrid && (
            ai.bestLaneDev === undefined ||
            ((window.__nringAiFrame + i) % 3 === 0) ||
            (closestAhead && closestAhead.ds < 14.0) ||
            (fastestBehind && fastestBehind.ds > -18.0)
          );
          if (!aiHoldingGrid && !runLatticeNow) {
            bestLaneIdx = ai.laneIdx || 0;
            bestLaneDev = ai.bestLaneDev;
          }
          if (runLatticeNow) {
            const candDevs = [
              0.0,
              THREE.MathUtils.clamp(idealHorizon - 3.25, -horizonLim, horizonLim) - idealHorizon,
              THREE.MathUtils.clamp(idealHorizon + 3.25, -horizonLim, horizonLim) - idealHorizon,
              THREE.MathUtils.clamp(-horizonLim * 0.94, -horizonLim, horizonLim) - idealHorizon,
              THREE.MathUtils.clamp(horizonLim * 0.94, -horizonLim, horizonLim) - idealHorizon
            ];
            const predTimes = [0.0, 0.45, 0.95, 1.45];
            const predWeights = [1.0, 0.82, 0.62, 0.44];
            for (let k = 0; k < candDevs.length; k++) {
              const cDev = candDevs[k];
              const cEnd = THREE.MathUtils.clamp(idealHorizon + cDev, -horizonLim, horizonLim);
              let cost = 0;
              // 1. Ideal line (or per-car Shuto highway lane bias / yield target)
              const shutoCornerBlend = isShutoRace ? THREE.MathUtils.clamp(Math.abs(nd.kap || 0) / 0.0055, 0, 1) : 1.0;
              const shutoPref = isShutoRace ? ((ai.shutoLaneBias || 0) * (1.0 - 0.72 * shutoCornerBlend)) : 0.0;
              const prefDev = yieldBiasDev !== null ? yieldBiasDev : THREE.MathUtils.clamp(shutoPref, -horizonLim * 0.75, horizonLim * 0.75);
              const idealCostW = yieldBiasDev !== null ? 1.45 : (isShutoRace ? (0.18 + 0.55 * lineMerge) : (0.22 + 1.23 * lineMerge));
              cost += Math.abs(cDev - prefDev) * idealCostW;
              // 2. Smooth lateral travel cost from current deviation (stronger at low speed / post-crash)
              const stayCostW = (isShutoRace ? 0.72 : 0.50) + 1.35 * (1.0 - lineMerge);
              cost += Math.abs(cDev - curDev) * stayCostW;
              // 3. Track edge margin penalty (stronger at high speed to avoid wall-hugging lanes)
              if (Math.abs(cEnd) > horizonLim - 0.65) cost += 5.0 + Math.max(0, ai.speed - 28.0) * 0.45;
              // 4. Hysteresis bonus to prevent lane-switch chatter
              if (ai.laneIdx === k) cost -= 4.2;
              // 5. Phase 2: Slipstream drafting bonus on long straights
              if (draftTargetOff !== null && Math.abs(cEnd - draftTargetOff) < 1.25) {
                cost -= 1.85;
              }
              // 6. Phase 2: s-d-t Time-horizon obstacle prediction (zero blind spots)
              for (let m = 0; m < obsList.length; m++) {
                const ob = obsList[m];
                let maxObPen = 0;
                for (let ti = 0; ti < predTimes.length; ti++) {
                  const t = predTimes[ti];
                  const dsT = ob.ds + (ob.spd - ai.speed) * t;
                  if (dsT >= -5.5 && dsT <= horizonDist + 8.0) {
                    const sAt = THREE.MathUtils.clamp(ai.speed * t + dsT, 0.0, horizonDist + 8.0);
                    const uT = THREE.MathUtils.clamp(sAt / horizonDist, 0.30, 1.0);
                    const hT = uT * uT * (3.0 - 2.0 * uT);
                    const jT = wrapR(j0 + Math.round(sAt / NRING_SPACING));
                    const idealT = rIdealOff ? rIdealOff[jT] : 0;
                    const limT = Math.max(1.2, rNodes[jT].w * 0.5 - 1.05);
                    const dT = THREE.MathUtils.clamp(idealT + curDev + (cDev - curDev) * hT, -limT, limT);
                    const dLat = Math.abs(dT - ob.off);
                    let penVal = 0;
                    if (dLat < 3.30) {
                      const pen = 3.30 - dLat;
                      penVal = (280.0 + pen * pen * 1200.0) * predWeights[ti];
                    } else if (dLat < 4.00) {
                      const pen = 4.00 - dLat;
                      penVal = (pen * pen * 24.0) * predWeights[ti];
                    }
                    if (penVal > maxObPen) maxObPen = penVal;
                  }
                }
                cost += maxObPen;
              }
              if (cost < bestLaneCost) {
                bestLaneCost = cost;
                bestLaneIdx = k;
                bestLaneDev = cDev;
              }
            }
            ai.laneIdx = bestLaneIdx;
            ai.bestLaneDev = bestLaneDev;
          }

          let desiredDev = bestLaneDev;
          // Speed-adaptive corner line widening: when entering above ideal corner speed, widen slightly toward middle/outside instead of diving inside
          if (!aiHoldingGrid && yieldBiasDev === null && Math.abs(nd.kap) > 0.005 && ai.speed > baseCurveMax * 1.02 && (!closestAhead || closestAhead.ds > 16.0)) {
            const overSpdRatio = THREE.MathUtils.clamp((ai.speed / Math.max(12.0, baseCurveMax) - 1.02) / 0.22, 0, 1);
            const widenShift = -Math.sign(nd.kap) * overSpdRatio * 1.35;
            const wMin = -safeLim - idealNow;
            const wMax = safeLim - idealNow;
            desiredDev = THREE.MathUtils.clamp(desiredDev + widenShift, wMin, wMax);
          }
          // Sportsmanship Rule B (Safe Re-join): If recovering near track edge, hold edge until rear traffic clears
          if (!aiHoldingGrid && isOffTrackEdge && fastestBehind && fastestBehind.ds > -32) {
            desiredDev = curDev;
          }
          let sidePushBlocked = false;
          if (sidePush !== 0 && !aiHoldingGrid) {
            const wallSafeMin = -safeLim - idealNow;
            const wallSafeMax = safeLim - idealNow;
            const pushedDev = curDev + sidePush;
            if (pushedDev < wallSafeMin || pushedDev > wallSafeMax) {
              sidePushBlocked = true;
            }
            desiredDev = THREE.MathUtils.clamp(pushedDev, wallSafeMin, wallSafeMax);
            // If pushing sideways near a corner or wall, ease speed instead of steering blindly into the wall
            if (sidePushBlocked || Math.abs(nd.kap) > 0.008) {
              targetSpeed = Math.min(targetSpeed, Math.max(12.0, ai.speed * 0.90));
            }
          }

          // Follow / close gap smoothly without timid braking when passing or drafting
          let emergAvoidBrk = sidePushBlocked;
          if (closestAhead && !aiHoldingGrid) {
            const ds = closestAhead.ds;
            const uAhead = THREE.MathUtils.clamp(ds / horizonDist, 0.0, 1.0);
            const hAhead = uAhead * uAhead * (3.0 - 2.0 * uAhead);
            const jAhead = wrapR(j0 + Math.round(ds / NRING_SPACING));
            const idealAhead = rIdealOff ? rIdealOff[jAhead] : 0;
            const projOff = idealAhead + curDev + (desiredDev - curDev) * hAhead;
            const latBand = isShutoRace ? 1.98 : 2.55;
            const safeGap = closestAhead.spd < 7.0 ? 6.5 : (isShutoRace ? 6.2 : 10.5);
            const lookZone = isShutoRace ? 12.0 : 16.0;
            const curOverlap = ds < (isShutoRace ? 9.0 : 12.5) && Math.abs(ai.offset - closestAhead.off) < (isShutoRace ? 1.98 : (ds < 10.0 ? 2.55 : 2.30));
            const closingSpd = ai.speed - closestAhead.spd;
            if (curOverlap || (ds < safeGap + lookZone && Math.abs(projOff - closestAhead.off) < latBand)) {
              const hardBrakeCap = ds < safeGap
                ? Math.max(2.0, closestAhead.spd - (safeGap - ds) * (isShutoRace ? 1.10 : 1.65))
                : closestAhead.spd + ((ds - safeGap) / lookZone) * (isShutoRace ? 7.5 : 5.5);
              targetSpeed = Math.min(targetSpeed, hardBrakeCap);
              if (!isShutoRace ? (ds < safeGap + 4.0) : (ds < 6.4 && closingSpd > 3.2)) emergAvoidBrk = true;
            }
          }

          const lowSpdSlewScale = aiHoldingGrid ? 1.0 : THREE.MathUtils.clamp((ai.speed - 4.0) / 14.0, 0.18, 1.0);
          const crashSlewScale = (!aiHoldingGrid && (ai.postCrashTimer || 0) > 0) ? 0.45 : 1.0;
          const latSlewRate = THREE.MathUtils.clamp(8.5 - Math.max(0, ai.speed - 45.0) * 0.10, 5.5, 8.5) * lowSpdSlewScale * crashSlewScale;
          ai.avoidOffset += (desiredDev - ai.avoidOffset) * Math.min(1, dt * latSlewRate);
          const targetOffset = aiHoldingGrid
            ? THREE.MathUtils.clamp(ai.gridOffset !== undefined ? ai.gridOffset : ai.offset, -safeLim, safeLim)
            : THREE.MathUtils.clamp(idealLine + ai.avoidOffset, -safeLim, safeLim);

          const ctx = ensureAiPhysCtx(ai);
          const st = ctx.state;
          const cp = ctx.carParams;
          const curSpd = Math.hypot(st.vx, st.vz);
          st.speed = curSpd;

          // Phase 3: Effective-curvature speed scaling for the chosen lane
          if (!aiHoldingGrid && Math.abs(nd.kap) > 0.004 && Math.abs(ai.avoidOffset) > 0.35) {
            const laneNow = THREE.MathUtils.clamp(idealNow + ai.avoidOffset, -safeLim, safeLim);
            const numNow = Math.max(0.55, 1.0 - nd.kap * laneNow);
            const denNow = Math.max(0.55, 1.0 - nd.kap * idealNow);
            const geomNow = THREE.MathUtils.clamp(Math.sqrt(numNow / denNow), isShutoRace ? 0.90 : 0.78, 1.0);
            const transMargin = isShutoRace ? 1.0 : (1.0 - Math.min(0.14, Math.max(0, Math.abs(laneNow - idealNow) - 0.6) * 0.045));
            targetSpeed *= geomNow * transMargin;
          }

          // Phase 3: Forward braking lookahead coupled to chosen lane's effective curvature
          if (!aiHoldingGrid && rMaxSpd) {
            const lookBrkNodes = Math.max(8, Math.min(68, Math.round((curSpd * 1.9 + 14) / NRING_SPACING)));
            let aheadLim = targetSpeed;
            for (let bn = 2; bn <= lookBrkNodes; bn += 2) {
              const bIdx = wrapR(j0 + bn);
              const ndB = rNodes[bIdx];
              const rawB = rMaxSpd[bIdx] || 50;
              const distM = bn * NRING_SPACING;
              let laneScaleB = 1.0;
              if (Math.abs(ndB.kap) > 0.004 && (Math.abs(ai.avoidOffset) > 0.35 || Math.abs(curDev) > 0.35)) {
                const uB = THREE.MathUtils.clamp(distM / horizonDist, 0.0, 1.0);
                const hB = uB * uB * (3.0 - 2.0 * uB);
                const devB = curDev + (ai.avoidOffset - curDev) * hB;
                const idealB = rIdealOff ? rIdealOff[bIdx] : 0;
                const bLimW = Math.max(1.2, ndB.w * 0.5 - 1.15);
                const laneOffB = THREE.MathUtils.clamp(idealB + devB, -bLimW, bLimW);
                const numB = Math.max(0.55, 1.0 - ndB.kap * laneOffB);
                const denB = Math.max(0.55, 1.0 - ndB.kap * idealB);
                const geomB = THREE.MathUtils.clamp(Math.sqrt(numB / denB), 0.78, 1.0);
                const transB = 1.0 - Math.min(0.14, Math.max(0, Math.abs(laneOffB - idealB) - 0.6) * 0.045);
                laneScaleB = geomB * transB;
              }
              const brkCornerBlend = THREE.MathUtils.clamp(Math.abs(ndB.kap) / 0.010, 0, 1);
              const brkPace = THREE.MathUtils.lerp(effectivePace, Math.min(effectivePace, cornerPaceCap), brkCornerBlend);
              const bLim = (nringRaceClass === 'street' ? Math.min(rawB, 56.0) : rawB) * brkPace * laneScaleB;
              const safeApproach = Math.sqrt(bLim * bLim + 2.0 * 6.8 * distM);
              if (safeApproach < aheadLim) aheadLim = safeApproach;
            }
            targetSpeed = Math.min(targetSpeed, aheadLim);
          }

          let goalSpeed = targetSpeed;
          if (aiHoldingGrid) {
            const gridCurveCap = rMaxSpd ? rMaxSpd[j0] : 34.0;
            let rollSpd = Math.min(24.0, gridCurveCap * 0.85);
            if (closestAhead && closestAhead.ds < 14.0) {
              const gapScale = THREE.MathUtils.clamp((closestAhead.ds - 7.5) / 6.5, 0.0, 1.0);
              rollSpd = Math.min(rollSpd, closestAhead.spd * (0.80 + 0.20 * gapScale));
            }
            goalSpeed = rollSpd;
          } else {
            const maxAiClsSpd = (nringRaceClass === 'street' ? 56.0 : 79.5) * Math.max(0.85, aiPaceScale);
            goalSpeed = Math.min(goalSpeed, maxAiClsSpd);
          }

          // Phase 4: Hybrid Stanley (Heading + Front-Axle CTE) + Curvature Feedforward + Pure-Pursuit Arc + Early Countersteer
          const curvScale = THREE.MathUtils.clamp(1.0 - Math.abs(nd.kap) * 32.0, 0.65, 1.0);
          const steerLookM = THREE.MathUtils.clamp((curSpd * 0.32 + 6.5) * curvScale, 7.5, 21.0);
          const jSteer = wrapR(j0 + Math.max(3, Math.round(steerLookM / NRING_SPACING)));
          const ndSteer = rNodes[jSteer];
          const steerIdeal = rIdealOff ? rIdealOff[jSteer] : targetOffset;
          const steerSafeLim = Math.max(1.1, ndSteer.w * 0.5 - 1.28);
          const uSteer = THREE.MathUtils.clamp(steerLookM / (horizonDist * 0.55), 0.22, 1.0);
          const hSteer = uSteer * uSteer * (3.0 - 2.0 * uSteer);
          const steerDev = curDev + (ai.avoidOffset - curDev) * hSteer;
          let steerOff = aiHoldingGrid
            ? targetOffset
            : THREE.MathUtils.clamp(steerIdeal + steerDev, -steerSafeLim, steerSafeLim);
          // Track-boundary return guard: gently guide back onto asphalt without snapping inward on low-grip grass
          const edgeMargin = Math.max(1.0, hw - 1.15);
          const edgeExcess = Math.abs(ai.offset) - edgeMargin;
          if (!aiHoldingGrid && edgeExcess > 0) {
            const pullIn = Math.sign(ai.offset) * Math.min(1.15, edgeExcess * 0.65);
            steerOff = THREE.MathUtils.clamp(steerOff - pullIn, -steerSafeLim, steerSafeLim);
          }
          const aimX = ndSteer.x + ndSteer.nx * steerOff;
          const aimZ = ndSteer.z + ndSteer.nz * steerOff;
          const aimDist = Math.max(6.0, Math.hypot(aimX - st.x, aimZ - st.z));
          const aimYaw = Math.atan2(aimX - st.x, aimZ - st.z);
          let yawErr = aimYaw - st.yaw;
          while (yawErr > Math.PI) yawErr -= Math.PI * 2;
          while (yawErr < -Math.PI) yawErr += Math.PI * 2;

          // Stanley Front-Axle Reference (jPath ~ 4m ahead)
          const wb = cp.wheelbase || 2.72;
          const jPath = wrapR(j0 + 2);
          const ndPath = rNodes[jPath];
          const pathSafeLim = Math.max(1.1, ndPath.w * 0.5 - 1.28);
          const uPath = THREE.MathUtils.clamp(7.5 / (horizonDist * 0.55), 0.25, 1.0);
          const hPath = uPath * uPath * (3.0 - 2.0 * uPath);
          const pathIdeal = rIdealOff ? rIdealOff[jPath] : targetOffset;
          let pathOff = aiHoldingGrid
            ? targetOffset
            : THREE.MathUtils.clamp(pathIdeal + curDev + (ai.avoidOffset - curDev) * hPath, -pathSafeLim, pathSafeLim);
          if (!aiHoldingGrid && edgeExcess > 0) {
            pathOff = THREE.MathUtils.clamp(pathOff - Math.sign(ai.offset) * Math.min(0.85, edgeExcess * 0.45), -pathSafeLim, pathSafeLim);
          }
          const fx = st.x + Math.sin(st.yaw) * (wb * 0.5);
          const fz = st.z + Math.cos(st.yaw) * (wb * 0.5);
          const px = ndPath.x + ndPath.nx * pathOff;
          const pz = ndPath.z + ndPath.nz * pathOff;
          const cte = (fx - px) * ndPath.nx + (fz - pz) * ndPath.nz;
          const pathSlopeYaw = Math.atan2(steerOff - pathOff, Math.max(6.0, steerLookM - 4.0)) * 0.55;
          const pathYaw = Math.atan2(ndPath.tx, ndPath.tz) - pathSlopeYaw;
          let headErr = pathYaw - st.yaw;
          while (headErr > Math.PI) headErr -= Math.PI * 2;
          while (headErr < -Math.PI) headErr += Math.PI * 2;
          const cteGain = (edgeExcess > 0) ? 2.4 : THREE.MathUtils.lerp(1.15, 2.4, THREE.MathUtils.clamp((curSpd - 5.0) / 10.0, 0, 1));
          const stanleySteer = headErr * 0.85 + Math.atan2(cteGain * cte, Math.max(10.0, curSpd) + 3.5);
          const effPathKap = ndPath.kap / Math.max(0.60, 1.0 - ndPath.kap * pathOff);
          const ffSteer = -Math.atan(wb * effPathKap) * 0.72;

          const vFwdAi = st.vx * Math.sin(st.yaw) + st.vz * Math.cos(st.yaw);
          const vLatAi = st.vx * Math.cos(st.yaw) - st.vz * Math.sin(st.yaw);
          const slipSignedAi = curSpd > 5.0 ? Math.atan2(-vLatAi, Math.max(4.0, vFwdAi)) : 0;
          const absSlipAi = Math.abs(slipSignedAi);

          const ppCurv = (2.0 * Math.sin(THREE.MathUtils.clamp(yawErr, -1.2, 1.2))) / aimDist;
          const spdFactor = 1.0 / (1.0 + Math.pow(Math.max(0, curSpd - 6) / 14.0, 1.42));
          const maxWheelRad = Math.min(0.45, (cp.maxSteer || 0.68) * Math.max(0.11, spdFactor));
          const counterSteer = absSlipAi > 0.065 ? THREE.MathUtils.clamp(-slipSignedAi * 1.05, -0.44, 0.44) : 0;
          const effMaxWheel = absSlipAi > 0.09 ? Math.max(maxWheelRad, Math.min(0.44, maxWheelRad + (absSlipAi - 0.09) * 1.45)) : maxWheelRad;
          const steerBase = stanleySteer * 0.62 + ffSteer + Math.atan(wb * ppCurv) * 0.36 - st.yawRate * 0.11;
          // When sliding hard (> 14 deg), prioritize counter-steering toward velocity vector rather than fighting it
          const baseWeight = absSlipAi > 0.24 ? THREE.MathUtils.clamp(1.0 - (absSlipAi - 0.24) * 2.2, 0.15, 1.0) : 1.0;
          const rawWheelCmd = steerBase * baseWeight + counterSteer;
          const wheelAngleCmd = THREE.MathUtils.clamp(rawWheelCmd, -effMaxWheel, effMaxWheel);
          const steerCmd = THREE.MathUtils.clamp(wheelAngleCmd / 0.45, -1.0, 1.0);

          // Cap speed during sharp lateral avoidance or when drifting off-track so AI brakes instead of steering into walls
          if (!aiHoldingGrid) {
            const latSwing = Math.abs(ai.avoidOffset - curDev);
            if (latSwing > 1.35 && curSpd > 30.0) {
              const evadeSpdCap = 58.0 - Math.min(24.0, (latSwing - 1.35) * 6.5);
              goalSpeed = Math.min(goalSpeed, evadeSpdCap);
            }
            if (edgeExcess > 0.15) {
              goalSpeed = Math.min(goalSpeed, Math.max(18.0, curSpd * 0.90));
            }
          }
          // Pre-corner braking -> Coast/Partial-throttle apex -> Full throttle exit
          const spdErr = goalSpeed - curSpd;
          const steerMag = Math.abs(steerCmd);
          const cornerLoad = THREE.MathUtils.clamp(Math.max(steerMag * 1.15, Math.abs(nd.kap) * 45.0), 0, 1);
          // Allow small speed overshoots in corners to bleed off via coasting instead of braking mid-turn
          const brkDeadband = emergAvoidBrk ? -0.15 : (isShutoRace ? (-2.20 - cornerLoad * 1.35) : (-0.30 - cornerLoad * 0.70));
          let thrCmd = 0;
          let brkCmd = 0;
          if (absSlipAi > 0.22 && curSpd > 9) {
            // Emergency spin recovery: cut throttle & apply controlled ABS braking to arrest slide instead of coasting sideways
            thrCmd = 0;
            brkCmd = THREE.MathUtils.clamp(0.22 + (absSlipAi - 0.22) * 0.45, 0.22, 0.48);
          } else if (spdErr < brkDeadband) {
            // Trail-brake ceiling: keep strong braking available during emergency obstacle avoidance
            const trailMaxBrk = emergAvoidBrk
              ? THREE.MathUtils.clamp(1.0 - steerMag * 0.30, 0.78, 1.0)
              : THREE.MathUtils.clamp(1.0 - steerMag * 0.72, 0.22, 1.0);
            brkCmd = THREE.MathUtils.clamp((brkDeadband - spdErr) * 0.48, 0.0, trailMaxBrk);
          } else if (spdErr < 0.0) {
            // Smooth feathering throttle in slight-overshoot band (no sudden on/off chop)
            thrCmd = isShutoRace
              ? THREE.MathUtils.clamp(0.26 + spdErr * 0.16, 0.0, 0.26)
              : 0.0;
          } else {
            const rawThr = aiHoldingGrid
              ? THREE.MathUtils.clamp(0.22 + spdErr * 0.28, 0.0, 1.0)
              : THREE.MathUtils.clamp((isShutoRace ? 0.26 : 0.32) + spdErr * (isShutoRace ? 0.44 : 0.58), 0.0, 1.0);
            // Smoothly cap throttle during tight cornering (partial-throttle balance) and open to 100% on exit
            const cornerThrCap = THREE.MathUtils.clamp(1.0 - Math.max(0, steerMag - 0.18) * 0.72, 0.32, 1.0);
            thrCmd = Math.min(rawThr, cornerThrCap);
            if (absSlipAi > 0.09 && curSpd > 10) {
              thrCmd *= THREE.MathUtils.clamp(1.0 - (absSlipAi - 0.09) * 4.2, 0.15, 1.0);
            }
            if (!aiHoldingGrid && edgeExcess > 0.15) {
              thrCmd *= THREE.MathUtils.clamp(1.0 - edgeExcess * 0.85, 0.15, 1.0);
            }
          }
          // Automatic wall-stuck reverse & recovery (prevents permanent guardrail wedging)
          let outSteerCmd = steerCmd;
          let outThrCmd = thrCmd;
          let outBrkCmd = brkCmd;
          let outDown = brkCmd > 0.05;
          if (!aiHoldingGrid) {
            if (ai.unstuckPhase === 1) {
              ai.unstuckTimer = (ai.unstuckTimer || 0) + dt;
              outThrCmd = 0;
              outBrkCmd = 1.0;
              outDown = true;
              const revDir = Math.abs(steerCmd) > 0.15 ? -Math.sign(steerCmd) : -Math.sign(ai.offset || 1);
              outSteerCmd = revDir * Math.max(0.55, Math.min(0.90, Math.abs(steerCmd) || 0.75));
              if (ai.unstuckTimer >= 1.25) {
                ai.unstuckPhase = 2;
                ai.unstuckTimer = 0;
              }
            } else if (ai.unstuckPhase === 2) {
              ai.unstuckTimer = (ai.unstuckTimer || 0) + dt;
              outThrCmd = 0.58;
              outBrkCmd = 0;
              outDown = false;
              if (curSpd > 8.5 && Math.abs(ai.offset) < hw + 0.6) {
                ai.unstuckPhase = 0;
                ai.stuckTimer = 0;
                ai.unstuckTimer = 0;
                ai.unstuckCount = 0;
              } else if (ai.unstuckTimer >= 1.55) {
                ai.unstuckCount = (ai.unstuckCount || 0) + 1;
                if (ai.unstuckCount >= 2 || curSpd < 2.0) {
                  // Failsafe clean track rejoin if physically pinned after retry
                  const rOff = THREE.MathUtils.clamp(idealNow, -safeLim, safeLim);
                  st.x = nd.x + nd.nx * rOff;
                  st.z = nd.z + nd.nz * rOff;
                  st.y = nd.y + 0.05;
                  st.yaw = Math.atan2(nd.tx, nd.tz);
                  st.vx = nd.tx * 12.0;
                  st.vz = nd.tz * 12.0;
                  st.yawRate = 0;
                  st.isReverseGear = false;
                  st.reverseHoldTime = 0;
                  ai.unstuckPhase = 0;
                  ai.stuckTimer = 0;
                  ai.unstuckTimer = 0;
                  ai.unstuckCount = 0;
                } else {
                  ai.unstuckPhase = 1;
                  ai.unstuckTimer = 0;
                }
              }
            } else {
              const blockedByStoppedCar = closestAhead && closestAhead.ds < 6.5 && closestAhead.spd < 3.0;
              if (curSpd < 2.2 && !blockedByStoppedCar) {
                ai.stuckTimer = (ai.stuckTimer || 0) + dt;
                if (ai.stuckTimer >= 0.85) {
                  ai.unstuckPhase = 1;
                  ai.unstuckTimer = 0;
                }
              } else {
                ai.stuckTimer = 0;
              }
            }
          } else {
            ai.stuckTimer = 0;
            ai.unstuckPhase = 0;
            ai.unstuckTimer = 0;
            ai.unstuckCount = 0;
          }

          ctx.inputs.isRollingAutopilot = true;
          ctx.inputs.autopilotSteer = outSteerCmd;
          ctx.inputs.sliderThrottle = outThrCmd;
          ctx.inputs.down = outDown;
          ctx.inputs.brakeAnalog = outBrkCmd;
          ctx.inputs.up = false;
          ai.brakeOn = outBrkCmd > 0.08;

          const cIdx = ((ctx.world.nringClosestIdx || j0) % N + N) % N;
          const nA = rNodes[cIdx];
          const nB = rNodes[(cIdx + 1) % N];

          const wx = st.x, wy = st.y, wz = st.z;

          // Mass-Weighted 3-Circle Car-to-Car Collision (exact yaw torque sign, door-rubbing friction & sparks)
          const dyP = Math.abs(state.y - wy);
          if (!spectateMode && dyP < 1.8 && Math.abs(state.x - wx) < 5.5 && Math.abs(state.z - wz) < 5.5) {
            const pFx = Math.sin(state.yaw), pFz = Math.cos(state.yaw);
            const aFx = Math.sin(st.yaw), aFz = Math.cos(st.yaw);
            const pCid = CAR_PARAMS.carId || 'r33';
            const pArm = pCid === 'kei' ? 0.96 : (pCid === 'mitsu_i' || pCid === 'mitsu_i_cup' || pCid === 'wagonr_custom') ? 1.02 : (pCid === 'hatch' || pCid === 'coupe') ? 1.24 : (pCid === 'r33' || pCid === 'crown') ? 1.44 : 1.32;
            const pRad = pCid === 'kei' ? 0.74 : (pCid === 'mitsu_i' || pCid === 'mitsu_i_cup' || pCid === 'wagonr_custom') ? 0.76 : (pCid === 'hatch' || pCid === 'coupe') ? 0.85 : (pCid === 'r33' || pCid === 'crown') ? 0.89 : 0.86;
            const aArm = ai.arm || 1.36, aRad = ai.rad || 0.87, minD = pRad + aRad;
            let bestOv = 0, bestNx = 0, bestNz = 0, bestParmX = 0, bestParmZ = 0, bestAarmX = 0, bestAarmZ = 0, hitX = wx, hitZ = wz;
            for (let ps = -1; ps <= 1; ps += 1) {
              const px = state.x + pFx * pArm * ps, pz = state.z + pFz * pArm * ps;
              for (let as = -1; as <= 1; as += 1) {
                const ax = wx + aFx * aArm * as, az = wz + aFz * aArm * as;
                const dx = px - ax, dz = pz - az;
                const d2 = dx * dx + dz * dz;
                if (d2 < minD * minD) {
                  const d = Math.max(0.08, Math.sqrt(d2));
                  const ov = minD - d;
                  if (ov > bestOv) {
                    bestOv = ov;
                    bestNx = dx / d; bestNz = dz / d;
                    bestParmX = pFx * pArm * ps; bestParmZ = pFz * pArm * ps;
                    bestAarmX = aFx * aArm * as; bestAarmZ = aFz * aArm * as;
                    hitX = (px + ax) * 0.5; hitZ = (pz + az) * 0.5;
                  }
                }
              }
            }
            if (bestOv > 0) {
              const mP = liveSetup ? (liveSetup.massKg || CAR_PARAMS.mass || 1540) : 1540;
              const mA = cp.mass || ai.mass || 1480;
              const invP = 1.0 / mP, invA = 1.0 / mA, invSum = invP + invA;
              const sepP = invP / invSum, sepA = invA / invSum;
              state.x += bestNx * (bestOv + 0.004) * sepP;
              state.z += bestNz * (bestOv + 0.004) * sepP;
              st.x -= bestNx * (bestOv + 0.004) * sepA;
              st.z -= bestNz * (bestOv + 0.004) * sepA;
              const _aiHalfW = (cp.carId === 'kei') ? 0.74 : ((cp.carId === 'r33') ? 0.89 : 0.86);
              const _wallMaxC = (isShutoRace ? Math.max(1.2, nA.w * 0.5 - 0.10) : (nA.w * 0.5 + (nA.bridge ? 1.18 : 2.35))) - _aiHalfW;
              const _aiLatPost = (st.x - nA.x) * nA.nx + (st.z - nA.z) * nA.nz;
              const _aiWallOn = _aiLatPost < 0 ? (nA.wallL !== false) : (nA.wallR !== false);
              if (_aiWallOn && Math.abs(_aiLatPost) > _wallMaxC) {
                const _pushIn = Math.abs(_aiLatPost) - _wallMaxC;
                const _sgn = Math.sign(_aiLatPost);
                st.x -= nA.nx * _sgn * _pushIn;
                st.z -= nA.nz * _sgn * _pushIn;
                // Reflect wall reaction back onto player so player cannot push through pinned AI car
                state.x -= nA.nx * _sgn * _pushIn;
                state.z -= nA.nz * _sgn * _pushIn;
              }

              const rvx = state.vx - st.vx, rvz = state.vz - st.vz;
              const vn = rvx * bestNx + rvz * bestNz;
              if (vn < 0) {
                const rest = (-vn) > 2.8 ? 0.16 : 0.03;
                const jTotal = -(1 + rest) * vn / invSum;
                const jP = jTotal * invP;
                const jA = jTotal * invA;
                state.vx += bestNx * jP;
                state.vz += bestNz * jP;
                st.vx -= bestNx * jA;
                st.vz -= bestNz * jA;
                const txN = -bestNz, tzN = bestNx;
                const vt = rvx * txN + rvz * tzN;
                const jtTotal = THREE.MathUtils.clamp(-vt / invSum * 0.06, -Math.abs(jTotal) * 0.22, Math.abs(jTotal) * 0.22);
                const jtP = jtTotal * invP, jtA = jtTotal * invA;
                state.vx += txN * jtP;
                state.vz += tzN * jtP;
                st.vx -= txN * jtA;
                st.vz -= tzN * jtA;
                const jPx = bestNx * jP + txN * jtP, jPz = bestNz * jP + tzN * jtP;
                const pCrossJ = bestParmZ * jPx - bestParmX * jPz;
                state.yawRate += (pCrossJ * mP) / (CAR_PARAMS.Iz || 2600) * 0.45;
                const jAx = -bestNx * jA - txN * jtA, jAz = -bestNz * jA - tzN * jtA;
                const aCrossJ = bestAarmZ * jAx - bestAarmX * jAz;
                st.yawRate += (aCrossJ * mA) / (cp.Iz || 2400) * 0.45;
                if (Math.abs(vn) > 1.2) {
                  liveEvents.impactStrength = Math.max(liveEvents.impactStrength, THREE.MathUtils.clamp(Math.abs(vn) / 14, 0.12, 0.90));
                  if (Math.abs(vn) > 2.4 && typeof emitSparks === 'function') emitSparks(hitX, wy + 0.45, hitZ, 12, state.vx, state.vz);
                }
              }
            }
          }

          const camDist2 = (st.x - cullRefX) * (st.x - cullRefX) + (st.z - cullRefZ) * (st.z - cullRefZ);
          if (ai !== specAi && camDist2 > 1200 * 1200) {
            ai.root.visible = false;
            continue;
          }
          ai.root.visible = true;

          const roadSlope = (nB.y - nA.y) / NRING_SPACING;
          if (ai.wheels) {
            const avgW = (Math.abs(st.wheelOmega[0]) + Math.abs(st.wheelOmega[1]) + Math.abs(st.wheelOmega[2]) + Math.abs(st.wheelOmega[3])) * 0.25;
            ai.wheelSpinAngle = ((ai.wheelSpinAngle || 0) + avgW * dt) % (Math.PI * 200);
            const AI_W_OFF = [
              { x:  0.78, z:  1.35 },
              { x: -0.78, z:  1.35 },
              { x:  0.78, z: -1.37 },
              { x: -0.78, z: -1.37 }
            ];
            for (let wi = 0; wi < 4; wi++) {
              const aw = ai.wheels[wi];
              if (!aw) continue;
              if (aw.baseY === undefined) aw.baseY = aw.piv.position.y;
              if (aw.isFront) aw.piv.rotation.y = st.wheelSteer ? (st.wheelSteer[wi] || st.steerAngle) : st.steerAngle;
              if (aw.spin) aw.spin.rotation.x = ai.wheelSpinAngle;
              const wo = AI_W_OFF[wi];
              const gOff = st.wheelGroundOffset ? (st.wheelGroundOffset[wi] || 0) : 0;
              const travel = THREE.MathUtils.clamp(-st.heave + wo.z * st.pitch - wo.x * st.roll + gOff, -0.14, 0.14);
              aw.piv.position.y = aw.baseY + travel;
            }
          }

          ai.root.position.set(st.x, st.y, st.z);
          ai.root.rotation.y = st.yaw;
          ai.chassis.position.y = st.heave;
          ai.chassis.rotation.x = st.pitch + st.roadPitch;
          ai.chassis.rotation.z = st.roll + st.roadRoll;
          ai.shadow.rotation.x = -Math.PI / 2 - Math.asin(THREE.MathUtils.clamp(roadSlope, -0.35, 0.35));
          ai.shadow.rotation.z = nA.e;
          ai.shadow.material.opacity = timeOfDay === 'night' ? 0.60 : 0.85;
          ai.brakeMat.emissiveIntensity = ai.brakeOn ? 2.5 : (timeOfDay === 'night' ? 0.90 : (timeOfDay === 'dusk' ? 0.60 : 0.08));
        }
        // Pairwise AI <-> AI 3-Circle Mass-Weighted Collision & Momentum Exchange
        for (let i = 0; i < nringAiCars.length; i++) {
          const a = nringAiCars[i];
          if (!a.active || !a.physCtx) continue;
          const stA = a.physCtx.state, cpA = a.physCtx.carParams;
          const aFx = Math.sin(stA.yaw), aFz = Math.cos(stA.yaw);
          const aArm = a.arm || 1.36, aRad = a.rad || 0.87;
          for (let k = i + 1; k < nringAiCars.length; k++) {
            const b = nringAiCars[k];
            if (!b.active || !b.physCtx) continue;
            const stB = b.physCtx.state, cpB = b.physCtx.carParams;
            if (Math.abs(stB.y - stA.y) >= 1.8 || Math.abs(stB.x - stA.x) >= 5.5 || Math.abs(stB.z - stA.z) >= 5.5) continue;
            const bFx = Math.sin(stB.yaw), bFz = Math.cos(stB.yaw);
            const bArm = b.arm || 1.36, bRad = b.rad || 0.87, minD = aRad + bRad;
            let bestOv = 0, bestNx = 0, bestNz = 0, bestAarmX = 0, bestAarmZ = 0, bestBarmX = 0, bestBarmZ = 0;
            for (let as = -1; as <= 1; as += 1) {
              const ax = stA.x + aFx * aArm * as, az = stA.z + aFz * aArm * as;
              for (let bs = -1; bs <= 1; bs += 1) {
                const bx = stB.x + bFx * bArm * bs, bz = stB.z + bFz * bArm * bs;
                const dx = bx - ax, dz = bz - az;
                const d2 = dx * dx + dz * dz;
                if (d2 < minD * minD) {
                  const d = Math.max(0.08, Math.sqrt(d2));
                  const ov = minD - d;
                  if (ov > bestOv) {
                    bestOv = ov;
                    bestNx = dx / d; bestNz = dz / d;
                    bestAarmX = aFx * aArm * as; bestAarmZ = aFz * aArm * as;
                    bestBarmX = bFx * bArm * bs; bestBarmZ = bFz * bArm * bs;
                  }
                }
              }
            }
            if (bestOv > 0) {
              const mA = cpA.mass || a.mass || 1480, mB = cpB.mass || b.mass || 1480;
              const invA = 1.0 / mA, invB = 1.0 / mB, invSum = invA + invB;
              const sepA = invA / invSum, sepB = invB / invSum;
              stA.x -= bestNx * (bestOv + 0.003) * sepA;
              stA.z -= bestNz * (bestOv + 0.003) * sepA;
              stB.x += bestNx * (bestOv + 0.003) * sepB;
              stB.z += bestNz * (bestOv + 0.003) * sepB;
              const rvx = stB.vx - stA.vx, rvz = stB.vz - stA.vz;
              const vn = rvx * bestNx + rvz * bestNz;
              if (vn < 0) {
                const rest = (-vn) > 2.8 ? 0.08 : 0.02;
                const jTotal = -(1 + rest) * vn / invSum;
                const jA = jTotal * invA, jB = jTotal * invB;
                stA.vx -= bestNx * jA; stA.vz -= bestNz * jA;
                stB.vx += bestNx * jB; stB.vz += bestNz * jB;
                const jAx = -bestNx * jA, jAz = -bestNz * jA;
                stA.yawRate += (bestAarmZ * jAx - bestAarmX * jAz) * mA / (cpA.Iz || 2400) * 0.25;
                const jBx = bestNx * jB, jBz = bestNz * jB;
                stB.yawRate += (bestBarmZ * jBx - bestBarmX * jBz) * mB / (cpB.Iz || 2400) * 0.25;
              }
            }
          }
        }
      }

      // ============================================================
      // RACE MODE (Grid Start + 5-Red-Light Countdown) & SPECTATOR WATCH MODE
      // ============================================================

      // ============================================================
      // Shuto Expressway Race Routes + Clear Roadblocks
      // ============================================================

export { updateAiPassByAudio, stepNringAiPhysics, stepNringAi };
