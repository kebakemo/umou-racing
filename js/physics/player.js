import "./dynamics.js";
import { CAR_PARAMS } from "./tire.js";
import { timeOfDay, activeWorld, rendererState } from "../graphics/renderer.js";
import { ARENA_HALF, colliders, colliderGrid } from "../tracks/yard.js";
import { circuitNodes, circuitClosestIdx, circuitState } from "../tracks/circuit.js";
import { tougeNodes, tougeClosestIdx, tougeState } from "../tracks/touge.js";
import { corkscrewNodes, corkscrewClosestIdx, corkscrewStateState } from "../tracks/corkscrewState.js";
import { wipCircuitNodes, wipCircuitClosestIdx, wipState } from "../tracks/wip.js";
import { NRING_DATA, nringNodes, nringAiMaxSpeed, nringAiCars, nringClosestIdx, NRING_SPACING, nringState } from "../tracks/nring.js";
import { spawnSmoke, skidPrevPos, addSkidMark } from "../graphics/effects.js";
import { playBovOrPop, playShiftClunk, playImpactSound } from "../audio/engine.js";
import { keys, assistPct, lsdLockPct, absEnabled, tcsEnabled, speedSteerEnabled, sliderThrottle, touchGasAnalog, manualTrans, ebrakeAutoClutch, padState, joyActive, joySteerVal, shutoAutoMode, shutoAutoPolState, shutoAutoTargetLat, shutoAutoWasActive, shutoAutoThrSmooth, shutoAutoSpdSmooth, shutoAutoPrevLat, shutoAutoGoalLane, shutoAutoLaneStartLat, shutoAutoLaneProg, shutoAutoLastDir, shutoAutoLastSwitchMs, shutoAutoLaneCooldown, shutoAutoPlanState, inputState } from "../core/input.js";
import { wheelDragActive, wheelManualDeg, raceTestState } from "../tracks/raceTest.js";
import { state } from "../core/state.js";
import { shutoRoadObj, shutoQueryHint, shutoTrafficCars, shutoState } from "../tracks/shuto.js";
import { customNodes, customClosestIdx, WHEEL_OFFSETS, camPos, camLook, liveSettings, customState } from "../tracks/custom.js";
import { stepPhysicsCore } from "./dynamics.js";
import { telemetry } from "../graphics/vehicle.js";
import { getActiveRaceNodes, getActiveRaceMaxSpeed, getActiveRaceClosestIdx, isActiveRaceClosed, nringRaceMode, racePhase, racePhaseTimer } from "../modes/race.js";
import { wallHitUntilMs, wallHitLostPts, padPendingImpact, telemetryState } from "../core/telemetry.js";
import { mpState } from "../network/multiplayer.js";

const liveEvents = {
        bovPop: false, bovRelease: false, shiftClunk: false, impactStrength: 0, wallHitLost: 0,
        brakeLightOn: false, steerWheelDeg: 0, dragCamShiftX: 0,
        smokeList: Array.from({ length: 64 }, () => ({ x: 0, y: 0, z: 0, intensity: 0, vx: 0, vz: 0, groundY: 0, temp: 75 })),
        smokeCount: 0,
        skidList: Array.from({ length: 64 }, () => ({ wheelIdx: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 })),
        skidCount: 0,
        skidResetMask: 0
      };
      const liveInputs = {
        up: false, down: false, left: false, right: false, space: false, shift: false, clutch: false,
        brakeAnalog: 0, ebrakeAutoClutch: true,
        sliderThrottle: 0, wheelDragActive: false, wheelManualDeg: 0,
        manualTrans: false, assistPct: 50, lsdLockPct: 80,
        absEnabled: true, tcsEnabled: false, speedSteerEnabled: true
      };
      var liveWorldRef = {
        activeWorld: 'docks', colliders, colliderGrid, tougeNodes, corkscrewNodes, circuitNodes, nringNodes, customNodes, customClosestIdx: 0,
        tougeClosestIdx: 0, corkscrewClosestIdx: 0, wipCircuitClosestIdx: 0, wipCircuitNodes, circuitClosestIdx: 0, nringClosestIdx: 0, nringYBase: NRING_DATA.yBase, arenaHalf: ARENA_HALF
      };
      function stepPhysics(dt) {
        liveEvents.bovPop = false;
        liveEvents.bovRelease = false;
        liveEvents.shiftClunk = false;
        liveEvents.impactStrength = 0;
        liveEvents.wallHitLost = 0;
        liveEvents.colHitTag = '';
        liveEvents.dragCamShiftX = 0;
        liveEvents.smokeCount = 0;
        liveEvents.skidCount = 0;
        liveEvents.skidResetMask = 0;

        liveInputs.up = keys.up;
        liveInputs.down = keys.down;
        liveInputs.left = keys.left;
        liveInputs.right = keys.right;
        liveInputs.space = keys.space || padState.ebrake;
        liveInputs.shift = keys.shift;
        liveInputs.clutch = keys.clutch || padState.clutch;
        liveInputs.brakeAnalog = Math.max(keys.down ? 1 : 0, padState.brake);
        liveInputs.ebrakeAutoClutch = ebrakeAutoClutch;

        // Rolling Start Autopilot (Continuous damped pure-pursuit -> laser-straight, zero weaving)
        let rollingAutoActive = false;
        liveInputs.isRollingAutopilot = false;
        liveInputs.autopilotPreLaunch = false;
        liveInputs.autopilotSteer = (typeof joyActive !== 'undefined' && joyActive) ? joySteerVal : null;
        const _rNodesRoll = (typeof getActiveRaceNodes === 'function') ? getActiveRaceNodes() : nringNodes;
        const _rClosestRoll = (typeof getActiveRaceClosestIdx === 'function') ? getActiveRaceClosestIdx() : nringClosestIdx;
        const _rMaxSpdRoll = (typeof getActiveRaceMaxSpeed === 'function') ? getActiveRaceMaxSpeed() : nringAiMaxSpeed;
        const _rClosedRoll = (typeof isActiveRaceClosed === 'function') ? isActiveRaceClosed() : true;
        if (nringRaceMode && (racePhase === 'intro' || racePhase === 'countdown' || racePhase === 'finished') && _rNodesRoll && _rNodesRoll.length > 0) {
          rollingAutoActive = true;
          liveInputs.isRollingAutopilot = true;
          const N = _rNodesRoll.length;
          const jLook = _rClosedRoll ? ((_rClosestRoll + 6) % N) : Math.min(N - 1, _rClosestRoll + 6);
          const ndC = _rNodesRoll[_rClosestRoll];
          const ndL = _rNodesRoll[jLook];
          const tgtX = ndL.x + ndL.nx * -1.85;
          const tgtZ = ndL.z + ndL.nz * -1.85;
          const tgtYaw = Math.atan2(tgtX - state.x, tgtZ - state.z);
          let yawErr = tgtYaw - state.yaw;
          while (yawErr > Math.PI) yawErr -= Math.PI * 2;
          while (yawErr < -Math.PI) yawErr += Math.PI * 2;
          const curSpd = Math.hypot(state.vx, state.vz);
          const maxCurveSpd = _rMaxSpdRoll
            ? Math.min(
                _rMaxSpdRoll[_rClosestRoll],
                _rMaxSpdRoll[_rClosedRoll ? ((_rClosestRoll + 6) % N) : Math.min(N - 1, _rClosestRoll + 6)],
                _rMaxSpdRoll[_rClosedRoll ? ((_rClosestRoll + 12) % N) : Math.min(N - 1, _rClosestRoll + 12)]
              )
            : 34.0;
          let targetRollSpd = (racePhase === 'finished') ? Math.min(22.0, maxCurveSpd * 0.80) : Math.min(24.5, maxCurveSpd * 0.86);
          // Lock formation gap to nearest AI car ahead so player never lags behind the rolling pack
          if (racePhase !== 'finished' && nringAiCars && nringAiCars.length > 0) {
            let nearestDs = Infinity, nearestAi = null;
            for (let k = 0; k < nringAiCars.length; k++) {
              const ai = nringAiCars[k];
              if (!ai.active) continue;
              let dN = ai.idxFloat - _rClosestRoll;
              if (_rClosedRoll) {
                if (dN < -N * 0.5) dN += N;
                if (dN > N * 0.5) dN -= N;
              }
              const ds = dN * NRING_SPACING;
              if (ds > 0.5 && ds < nearestDs) { nearestDs = ds; nearestAi = ai; }
            }
            if (nearestAi) {
              if (nearestDs > 11.5) {
                targetRollSpd = Math.min(31.0, nearestAi.speed + Math.min(7.5, (nearestDs - 10.5) * 0.65));
              } else if (nearestDs < 8.0 && Math.abs(nearestAi.offset - (-1.85)) < 2.2) {
                const gapScale = THREE.MathUtils.clamp((nearestDs - 4.5) / 3.5, 0.0, 1.0);
                targetRollSpd = Math.min(targetRollSpd, nearestAi.speed * (0.75 + 0.25 * gapScale));
              } else {
                targetRollSpd = Math.max(targetRollSpd, nearestAi.speed);
              }
            }
          }
          // Road curvature feed-forward + pure-pursuit yaw error + lateral-error trim
          const latNow = (state.x - ndC.x) * ndC.nx + (state.z - ndC.z) * ndC.nz;
          const latErr = -1.85 - latNow;
          const kapFF = ((ndC.kap || 0) * 0.5 + (ndL.kap || 0) * 0.5) * 3.8;
          const steerCmd = (yawErr * 2.1 + kapFF + latErr * 0.08 - state.yawRate * 0.16) / 0.45;
          liveInputs.autopilotSteer = THREE.MathUtils.clamp(steerCmd, -1.0, 1.0);
          liveInputs.left = false;
          liveInputs.right = false;
          const spdDiffRoll = targetRollSpd - curSpd;
          const propThrRoll = spdDiffRoll > 0.10 ? THREE.MathUtils.clamp(0.18 + spdDiffRoll * 0.14, 0.18, 0.72) : 0;
          liveInputs.up = propThrRoll > 0.02;
          liveInputs.sliderThrottle = propThrRoll;
          liveInputs.down = curSpd > targetRollSpd + 0.8;
          liveInputs.brakeAnalog = liveInputs.down ? THREE.MathUtils.clamp((curSpd - targetRollSpd) * 0.22, 0.25, 0.85) : 0;
          liveInputs.shift = false;
          liveInputs.autopilotPreLaunch = (racePhase === 'countdown' && racePhaseTimer >= 2.0);
          liveInputs.space = false;
          liveInputs.clutch = false;
        }
        if (state.dragHold && !rollingAutoActive) {
          liveInputs.up = false;
          liveInputs.sliderThrottle = 0;
          liveInputs.down = true;
          liveInputs.brakeAnalog = 1.0;
          liveInputs.space = false;
        }
        let shutoAutoActive = false;
        if (!rollingAutoActive && activeWorld === 'shuto' && shutoAutoMode !== 'off' && shutoRoadObj && typeof shutoRoadObj.query === 'function') {
          const qA = shutoRoadObj.query(state.x, state.z, shutoQueryHint, state.y);
          if (qA && shutoRoadObj.nodes[qA.seg]) {
            shutoAutoActive = true;
            rollingAutoActive = true;
            liveInputs.isRollingAutopilot = true;
            const ndArr = shutoRoadObj.nodes[qA.seg];
            const N_seg = ndArr.length;
            const isClosed = (qA.seg === 'main' || qA.seg === 'main_in' || qA.seg === 'oval_pa');
            const isOvertake = (shutoAutoMode === 'overtake');
            const curSpd = Math.hypot(state.vx, state.vz);
            const sinY = Math.sin(state.yaw), cosY = Math.cos(state.yaw);
            const ndC = ndArr[qA.i];

            const halfSafe = Math.max(1.5, qA.half - (isOvertake ? 1.32 : 2.25));
            if (!shutoAutoWasActive) {
              inputState.shutoAutoTargetLat = THREE.MathUtils.clamp(qA.lat, -halfSafe, halfSafe);
              inputState.shutoAutoGoalLane = shutoAutoTargetLat;
              inputState.shutoAutoLaneStartLat = shutoAutoTargetLat;
              inputState.shutoAutoLaneProg = 1.0;
              inputState.shutoAutoLaneCooldown = 0.15;
              inputState.shutoAutoLastDir = 0;
              inputState.shutoAutoLastSwitchMs = 0;
              inputState.shutoAutoThrSmooth = 0;
              inputState.shutoAutoSpdSmooth = curSpd;
              inputState.shutoAutoPrevLat = qA.lat;
              if (typeof shutoAutoPolState !== 'undefined') {
                inputState.shutoAutoPolState = { planLat: THREE.MathUtils.clamp(qA.lat, -halfSafe, halfSafe), routeA: THREE.MathUtils.clamp(qA.lat, -halfSafe, halfSafe), routeB: 0, lastLat: qA.lat, vLatSmooth: 0, failLat: 999, failT: 0, commitT: 0, holdT: 0, backupUsed: false, slowStallT: 0, targetLag: 0, status: 'A_FLOW', why: 'A_FLOW' };
              }
              inputState.shutoAutoWasActive = true;
            }
            const egoLatVel = THREE.MathUtils.clamp((qA.lat - (typeof shutoAutoPrevLat === 'number' ? shutoAutoPrevLat : qA.lat)) / Math.max(0.004, dt), -6.5, 6.5);
            inputState.shutoAutoPrevLat = qA.lat;
            if (shutoAutoLaneCooldown > 0) inputState.shutoAutoLaneCooldown -= dt;

            // STAGE 1: Pro Kanjo Curvature Speed Envelope
            let vCurveCap = 99.0;
            const latGCap = isOvertake ? 13.5 : 7.4;
            for (const offK of [4, 8, 13, 19, 27, 37, 49, 63, 79, 94]) {
              const kk = isClosed ? ((qA.i + offK) % N_seg) : Math.min(N_seg - 1, qA.i + offK);
              const kn = ndArr[kk];
              if (kn) {
                const kAbs = Math.abs(kn.kap || 0);
                const vCorner = Math.sqrt(latGCap / Math.max(0.00035, kAbs));
                const dAhead = offK * 2.0;
                const vAllow = Math.sqrt(vCorner * vCorner + 2.0 * 7.8 * Math.max(0, dAhead - 10));
                if (vAllow < vCurveCap) vCurveCap = vAllow;
              }
            }
            let vCruise = Math.min(isOvertake ? 69.5 : 33.5, vCurveCap);
            if (qA.seg === 'pa') vCruise = Math.min(vCruise, 17.5);
            else if (qA.seg === 'oval_pa') vCruise = Math.min(vCruise, 26.0);
            else if (qA.half < 5.2) vCruise = Math.min(vCruise, isOvertake ? 48.0 : 28.0);
            if (!isClosed && (N_seg - 1 - qA.i) < 42) vCruise = Math.min(vCruise, 22.0);

            // STAGE 2: Vector-Space Perception (using exact _actualLat incl. laneWander)
            const isNightAuto = (typeof timeOfDay !== 'undefined' && timeOfDay === 'night');
            const agents = [];
            if (typeof shutoTrafficCars !== 'undefined' && shutoTrafficCars.length) {
              for (let ti = 0; ti < shutoTrafficCars.length; ti++) {
                const tc = shutoTrafficCars[ti];
                if ((tc.seg === 'main' || tc.seg === 'main_in') && (isNightAuto ? ((ti % 9) >= 4) : ((ti % 3) === 2))) continue;
                const tArr = shutoRoadObj.nodes[tc.seg];
                if (!tArr || tArr.length < 3) continue;
                const tClosed = (tc.seg === 'main' || tc.seg === 'main_in' || tc.seg === 'oval_pa');
                const i0 = tClosed ? (((Math.floor(tc.nodeF) % tArr.length) + tArr.length) % tArr.length) : THREE.MathUtils.clamp(Math.floor(tc.nodeF), 0, tArr.length - 2);
                const i1 = tClosed ? ((i0 + 1) % tArr.length) : Math.min(tArr.length - 1, i0 + 1);
                const tf = tc.nodeF - Math.floor(tc.nodeF);
                const p0 = tArr[i0], p1 = tArr[i1];
                const wy = p0.y + (p1.y - p0.y) * tf;
                if (Math.abs(wy - state.y) > 3.2) continue;

                const cx = p0.x + (p1.x - p0.x) * tf;
                const cz = p0.z + (p1.z - p0.z) * tf;
                const nx = p0.nx + (p1.nx - p0.nx) * tf;
                const nz = p0.nz + (p1.nz - p0.nz) * tf;
                const actualTcLat = (tc._actualLat !== undefined) ? tc._actualLat : tc.laneOff;
                const wx = cx + nx * actualTcLat;
                const wz = cz + nz * actualTcLat;
                const dx = wx - state.x, dz = wz - state.z;
                const fwd = dx * sinY + dz * cosY;
                const side = -dx * cosY + dz * sinY;
                if (fwd < -24 || fwd > 200 || Math.abs(side) > 22) continue;

                let ds = fwd;
                if (tc.seg === qA.seg) {
                  let dNode = tc.nodeF - qA.i;
                  if (isClosed) { if (dNode < -N_seg * 0.5) dNode += N_seg; if (dNode > N_seg * 0.5) dNode -= N_seg; }
                  ds = dNode * 2.0;
                }
                const tcSpd = tc.speedMps || 20;
                const tcLatNow = (tc.seg === qA.seg) ? actualTcLat : (qA.lat + side);
                const tcLatTarget = (tc.seg === qA.seg && tc.targetLaneOff !== undefined) ? tc.targetLaneOff : tcLatNow;
                const isChangingLane = !!(tc.lcActive || tc.blinkerDir) && Math.abs(tcLatTarget - tcLatNow) > 0.35;
                const vLatOther = isChangingLane ? THREE.MathUtils.clamp((tcLatTarget - tcLatNow) / 1.8, -1.8, 1.8) : 0;

                agents.push({
                  ds, fwd, side, spd: tcSpd, hw: tc.hw || 0.90, hl: tc.hl || 2.15,
                  latNow: tcLatNow, latTarget: tcLatTarget, vLat: vLatOther,
                  isChangingLane
                });
              }
            }

            // STAGE 3: Pro Kanjo Gap-Threading (Zero Tailgating, High-Speed Slalom)
            const egoHalfW = 0.92;
            let fDist = 200, fSpd = 99;
            let amidaClearAhead = 200;

            if (isOvertake && qA.seg !== 'pa') {
              const scanMin = -halfSafe;
              const scanMax = qA.seg === 'oval_pa' ? 0.0 : halfSafe;
              const stepLat = 0.25;
              const cornerApexPref = THREE.MathUtils.clamp(-(ndC.kap || 0) * 140.0, -0.85, 0.85);
              let bestLat = THREE.MathUtils.clamp(shutoAutoGoalLane, scanMin, scanMax);
              let bestScore = -1e9;
              let curGoalScore = -1e9;
              let bestClear = 200, bestLeadSpd = 99;

              for (let cand = scanMin; cand <= scanMax + 0.001; cand += stepLat) {
                let score = 0;
                let lineClear = 200;
                let lineLeadSpd = 99;
                let pathBlocked = false;
                const latShift = cand - qA.lat;
                const latShiftAbs = Math.abs(latShift);
                const tCross = latShiftAbs / 2.4 + (latShiftAbs > 0.4 ? 0.16 : 0.0);

                for (let ai = 0; ai < agents.length; ai++) {
                  const ag = agents[ai];
                  // Exact _actualLat known -> tight 0.18m clearance for pro gap-threading
                  const needLat = egoHalfW + (ag.hw || 0.90) + 0.30;
                  const longPad = (ag.hl || 2.15) + 3.6;
                  // 1. Immediate side / rear-quarter protection (incl. faster cars overtaking from behind)
                  if (ag.ds > -longPad && ag.ds < 6.5 && Math.abs(ag.latNow - cand) < needLat) {
                    pathBlocked = true;
                    break;
                  }
                  if (latShiftAbs > 0.35 && ag.ds <= -longPad && ag.ds > -8.0 && ag.spd > curSpd + 1.5) {
                    const tCatch = (-ag.ds - longPad) / Math.max(0.5, ag.spd - curSpd);
                    if (tCatch < tCross + 0.35 && Math.abs(ag.latNow - cand) < needLat + 0.08) {
                      pathBlocked = true;
                      break;
                    }
                  }
                  // 2. Swept-path check: unconditional only in immediate overlap [-5.2, +7.2m], velocity-aware beyond 7.2m so we can pull out from behind slow cars!
                  if (latShiftAbs > 0.35 && ag.ds > -5.5 && ag.ds < 6.2) {
                    const loL = Math.min(qA.lat, cand);
                    const hiL = Math.max(qA.lat, cand);
                    const movingAway = ((cand - ag.latNow) * (qA.lat - ag.latNow) > 0) && (Math.abs(cand - ag.latNow) > Math.abs(qA.lat - ag.latNow) + 0.15);
                    if (!movingAway && ag.latNow > loL - (needLat * 0.45) && ag.latNow < hiL + (needLat * 0.45)) {
                      pathBlocked = true;
                      break;
                    }
                  }
                  if (latShiftAbs > 0.45 && ag.ds >= 6.2 && ag.ds < 48.0) {
                    const relV0 = Math.max(0.5, curSpd - ag.spd);
                    const tReach = ag.ds / relV0;
                    if (tReach >= 0.0 && tReach <= tCross + 0.32) {
                      const u = THREE.MathUtils.clamp(tReach / Math.max(0.08, tCross), 0.0, 1.0);
                      const egoLatAt = qA.lat + latShift * u;
                      const agLatAt = ag.vLat !== 0
                        ? (ag.vLat > 0 ? Math.min(ag.latTarget, ag.latNow + ag.vLat * Math.max(0, tReach)) : Math.max(ag.latTarget, ag.latNow + ag.vLat * Math.max(0, tReach)))
                        : ag.latNow;
                      if (Math.abs(agLatAt - egoLatAt) < needLat + 0.06) {
                        pathBlocked = true;
                        break;
                      }
                    }
                  }
                  // 3. Forward corridor clearance & threat scoring
                  if (ag.ds > 2.5 && ag.ds < 115.0) {
                    const relV = Math.max(4.0, curSpd - ag.spd);
                    const tHit = THREE.MathUtils.clamp(ag.ds / relV, 0.0, 2.6);
                    const agLatHit = ag.vLat !== 0
                      ? (ag.vLat > 0 ? Math.min(ag.latTarget, ag.latNow + ag.vLat * tHit) : Math.max(ag.latTarget, ag.latNow + ag.vLat * tHit))
                      : ag.latNow;
                    const dLat = Math.abs(agLatHit - cand);
                    if (dLat < needLat + 0.42) {
                      const proxW = (ag.ds < 58.0 ? 155.0 : 65.0) / Math.max(8.0, ag.ds);
                      if (dLat < needLat) {
                        const pen = (needLat - dLat) / needLat;
                        score -= proxW * (28.0 + 44.0 * pen);
                        if (ag.ds < lineClear) { lineClear = ag.ds; lineLeadSpd = ag.spd; }
                      } else {
                        const edgeFrac = 1.0 - (dLat - needLat) / 0.42;
                        score -= proxW * 2.5 * edgeFrac * edgeFrac;
                      }
                    }
                  }
                }
                if (pathBlocked) continue;

                score += Math.min(90.0, lineClear) * 2.15 + Math.max(0, Math.min(45.0, lineClear - 90.0)) * 0.65;
                score -= Math.abs(cand - cornerApexPref) * 0.7;
                score -= Math.abs(cand - shutoAutoGoalLane) * 0.95;
                score -= Math.abs(cand - shutoAutoTargetLat) * 0.65;
                if (Math.abs(cand) > halfSafe - 0.18) score -= 2.5;
                // Physical impossibility guard: 1.60m shoulder outside a ±3.5m car cannot fit a 1.84m wide car
                if (qA.half >= 5.2 && Math.abs(cand) > 3.60) {
                  let shoulderBlocked = false;
                  for (let ai = 0; ai < agents.length; ai++) {
                    const ag = agents[ai];
                    if (ag.ds > -5.5 && ag.ds < 68.0 && Math.sign(ag.latNow) === Math.sign(cand) && Math.abs(ag.latNow) > 2.3 && (qA.half - Math.abs(ag.latNow) - (ag.hw || 0.90)) < (egoHalfW * 2.0 + 0.22)) {
                      shoulderBlocked = true;
                      break;
                    }
                  }
                  if (shoulderBlocked) continue;
                }
                // Soft impossibility penalty: gap between two overlapping cars (e.g. 0.0m and ±3.5m = 1.70m) cannot fit a 1.84m wide car
                {
                  let isSqueezed = false;
                  for (let ai = 0; ai < agents.length && !isSqueezed; ai++) {
                    const aL = agents[ai];
                    if (aL.ds <= -4.5 || aL.ds >= 52.0 || aL.latNow >= cand) continue;
                    const edgeL = aL.latNow + (aL.hw || 0.90);
                    if (cand - edgeL > egoHalfW + 0.65) continue;
                    for (let aj = 0; aj < agents.length; aj++) {
                      if (ai === aj) continue;
                      const aR = agents[aj];
                      if (aR.ds <= -4.5 || aR.ds >= 52.0 || aR.latNow <= cand) continue;
                      if (Math.abs(aL.ds - aR.ds) > 10.0) continue;
                      const edgeR = aR.latNow - (aR.hw || 0.90);
                      if ((edgeR - edgeL) < (egoHalfW * 2.0 + 0.25)) {
                        isSqueezed = true;
                        break;
                      }
                    }
                  }
                  if (isSqueezed) score -= 35.0;
                }

                if (Math.abs(cand - shutoAutoGoalLane) < stepLat * 0.6) curGoalScore = score;
                if (score > bestScore) {
                  bestScore = score;
                  bestLat = cand;
                  bestClear = lineClear;
                  bestLeadSpd = lineLeadSpd;
                }
              }

              if (bestScore < -1e8) {
                let safeBestLat = THREE.MathUtils.clamp(qA.lat, scanMin, scanMax);
                let safeBestClear = -1e9;
                for (let cand = scanMin; cand <= scanMax + 0.001; cand += stepLat) {
                  let minNearSep = 99;
                  let crossHit = false;
                  const loL = Math.min(qA.lat, cand);
                  const hiL = Math.max(qA.lat, cand);
                  for (let ai = 0; ai < agents.length; ai++) {
                    const ag = agents[ai];
                    if (ag.ds > -5.5 && ag.ds < 6.5) {
                      const movingAway = ((cand - ag.latNow) * (qA.lat - ag.latNow) > 0) && (Math.abs(cand - ag.latNow) > Math.abs(qA.lat - ag.latNow) + 0.15);
                      if (Math.abs(cand - qA.lat) > 0.35 && !movingAway && ag.latNow > loL - 0.85 && ag.latNow < hiL + 0.85) {
                        crossHit = true;
                        break;
                      }
                      const sep = Math.abs(ag.latNow - cand) - (egoHalfW + (ag.hw || 0.90) + 0.24);
                      if (sep < minNearSep) minNearSep = sep;
                    }
                  }
                  if (crossHit) continue;
                  const sVal = minNearSep - Math.abs(cand - qA.lat) * 0.10;
                  if (sVal > safeBestClear) { safeBestClear = sVal; safeBestLat = cand; }
                }
                inputState.shutoAutoGoalLane = safeBestLat;
              } else if (curGoalScore < -1e8 || (shutoAutoLaneCooldown <= 0 && Math.abs(bestLat - shutoAutoGoalLane) > 0.30 && bestScore > curGoalScore + 1.6)) {
                inputState.shutoAutoGoalLane = THREE.MathUtils.clamp(bestLat, scanMin, scanMax);
                inputState.shutoAutoLaneCooldown = 0.22;
              } else {
                inputState.shutoAutoGoalLane = THREE.MathUtils.clamp(shutoAutoGoalLane, scanMin, scanMax);
              }
              const maxLatRate = 5.0;
              const latBlend = 1.0 - Math.exp(-8.5 * dt);
              const desiredStep = (shutoAutoGoalLane - shutoAutoTargetLat) * latBlend;
              inputState.shutoAutoTargetLat += THREE.MathUtils.clamp(desiredStep, -maxLatRate * dt, maxLatRate * dt);
              amidaClearAhead = bestClear;
              fDist = bestClear;
              fSpd = bestLeadSpd;
            } else {
              let candLanes = qA.half >= 5.2 ? [-3.25, 0.0, 3.25] : [-halfSafe * 0.45, halfSafe * 0.45];
              if (qA.seg === 'pa') candLanes = [0.0];
              if (qA.seg === 'oval_pa') candLanes = [-3.25, 0.0];
              candLanes = candLanes.map(l => THREE.MathUtils.clamp(l, -halfSafe, halfSafe));
              const HORIZON_STEPS = [0.0, 0.35, 0.75, 1.2, 1.7, 2.2];
              const curGoalIdx = candLanes.reduce((bi, l, idx) => Math.abs(l - shutoAutoGoalLane) < Math.abs(candLanes[bi] - shutoAutoGoalLane) ? idx : bi, 0);
              const evalLaneRollout = (targetLat, idx) => {
                let cost = 0, minClearAhead = 200, leadSpd = 99, blocked = false;
                const d0 = qA.lat, dDelta = targetLat - d0;
                for (let hi = 0; hi < HORIZON_STEPS.length; hi++) {
                  const t = HORIZON_STEPS[hi];
                  const tau = Math.min(1.0, t / 1.9);
                  const egoLatT = d0 + dDelta * (tau * tau * tau * (10 + tau * (-15 + 6 * tau)));
                  const egoDistT = curSpd * t;
                  for (let ai = 0; ai < agents.length; ai++) {
                    const ag = agents[ai];
                    const agLatT = ag.vLat !== 0 ? (ag.vLat > 0 ? Math.min(ag.latTarget, ag.latNow + ag.vLat * t) : Math.max(ag.latTarget, ag.latNow + ag.vLat * t)) : ag.latNow;
                    const gapS = (ag.ds + ag.spd * t) - egoDistT;
                    if (Math.abs(agLatT - egoLatT) < 2.15) {
                      if (gapS > -3.8 && gapS < 8.5) { if (idx !== curGoalIdx) { blocked = true; cost += 1e6; } else cost += 2200 / Math.max(0.5, Math.abs(gapS)); }
                      if (t === 0 && gapS >= -4.2 && gapS < minClearAhead) { minClearAhead = gapS; leadSpd = ag.spd; }
                    }
                  }
                }
                cost -= Math.min(200, minClearAhead) * 1.65;
                if (idx === 0) cost -= 14;
                if (idx === curGoalIdx) cost -= 26;
                return { cost, minClearAhead, leadSpd, blocked };
              };
              const rollouts = candLanes.map((l, idx) => evalLaneRollout(l, idx));
              if (shutoAutoLaneCooldown <= 0) {
                let bestIdx = curGoalIdx, bestCost = rollouts[curGoalIdx].cost;
                for (let li = 0; li < candLanes.length; li++) {
                  if (!rollouts[li].blocked && rollouts[li].cost < bestCost - 24) { bestCost = rollouts[li].cost; bestIdx = li; }
                }
                if (bestIdx !== curGoalIdx) {
                  inputState.shutoAutoLaneStartLat = shutoAutoTargetLat;
                  inputState.shutoAutoGoalLane = candLanes[bestIdx];
                  inputState.shutoAutoLaneProg = 0.0;
                  inputState.shutoAutoLaneCooldown = 2.6;
                }
              }
              inputState.shutoAutoGoalLane = THREE.MathUtils.clamp(shutoAutoGoalLane, -halfSafe, halfSafe);
              if ((shutoAutoLaneProg ?? 1) < 1.0) {
                inputState.shutoAutoLaneProg = Math.min(1.0, (shutoAutoLaneProg || 0) + dt / 1.75);
                const u = shutoAutoLaneProg;
                inputState.shutoAutoTargetLat = THREE.MathUtils.lerp(shutoAutoLaneStartLat ?? shutoAutoTargetLat, shutoAutoGoalLane, u * u * u * (10.0 - 15.0 * u + 6.0 * u * u));
              } else {
                inputState.shutoAutoTargetLat += THREE.MathUtils.clamp(shutoAutoGoalLane - shutoAutoTargetLat, -1.3 * dt, 1.3 * dt);
              }
              const activeIdx = candLanes.reduce((bi, l, idx) => Math.abs(l - shutoAutoTargetLat) < Math.abs(candLanes[bi] - shutoAutoTargetLat) ? idx : bi, 0);
              fDist = rollouts[activeIdx].minClearAhead;
              fSpd = rollouts[activeIdx].leadSpd;
            }

            // STAGE 4: Trajectory-Predicted Amida Throttle & Late-Braking
            for (let ai = 0; ai < agents.length; ai++) {
              const ag = agents[ai];
              if (ag.ds <= 2.0 || ag.ds >= 120.0) continue;
              const clearNeed = egoHalfW + (ag.hw || 0.90) + (isOvertake ? 0.30 : 0.42);
              if (isOvertake && qA.seg !== 'pa') {
                const relV = Math.max(4.0, curSpd - ag.spd);
                const tHit = THREE.MathUtils.clamp(ag.ds / relV, 0.0, 2.2);
                const dLatRem = shutoAutoGoalLane - qA.lat;
                const maxMove = 1.48 * Math.max(0, tHit - 0.20);
                const egoLatHit = Math.abs(dLatRem) <= maxMove ? shutoAutoGoalLane : (qA.lat + Math.sign(dLatRem) * maxMove);
                const agLatHit = ag.vLat !== 0
                  ? (ag.vLat > 0 ? Math.min(ag.latTarget, ag.latNow + ag.vLat * tHit) : Math.max(ag.latTarget, ag.latNow + ag.vLat * tHit))
                  : ag.latNow;
                const predLatGap = Math.abs(agLatHit - egoLatHit);
                const immediateBlock = (ag.ds > 2.2 && ag.ds < 16.0 && Math.abs(ag.latNow - qA.lat) < clearNeed);
                if (predLatGap < clearNeed || immediateBlock) {
                  if (ag.ds < fDist) { fDist = ag.ds; fSpd = ag.spd; }
                }
              } else {
                if (Math.abs(ag.side) < 2.15 && ag.ds < fDist) { fDist = ag.ds; fSpd = ag.spd; }
                if (ag.vLat !== 0 && ag.ds > 0 && ag.ds < 75) {
                  const tIntercept = ag.ds / Math.max(5.0, curSpd - ag.spd + 8.0);
                  const predSide = ag.side + ag.vLat * Math.min(1.5, tIntercept);
                  if (Math.abs(predSide) < 2.30 && ag.ds < fDist) { fDist = ag.ds; fSpd = Math.min(fSpd, ag.spd); }
                }
              }
            }

            const netGap = Math.max(0.5, fDist - 4.5);
            const relClosing = Math.max(0, curSpd - fSpd);
            const ttc = relClosing > 0.5 ? (netGap / relClosing) : 99;
            const followDecel = isOvertake ? 11.2 : 6.8;
            const vFollowKin = Math.sqrt(Math.max(0, fSpd * fSpd + 2.0 * followDecel * Math.max(0, netGap - (isOvertake ? 4.5 : 11.5))));
            let tgtSpd = vCruise;
            const escapeDist = Math.abs(shutoAutoGoalLane - qA.lat);
            const isEscaping = isOvertake && escapeDist > 0.55 && escapeDist < 2.20 && amidaClearAhead > fDist + 15.0;
            if (isOvertake) {
              if (netGap < (isEscaping ? 22.0 : 30.0) || ttc < (isEscaping ? 1.08 : 1.32)) tgtSpd = Math.min(tgtSpd, vFollowKin);
            } else {
              if (netGap < 120.0) tgtSpd = Math.min(tgtSpd, vFollowKin);
            }
            const safeGap = isOvertake ? (4.5 + curSpd * 0.12) : (20.0 + curSpd * 0.85);
            let emergencyAeb = (netGap < 5.5 && relClosing > 3.2) || (ttc < 0.80 && netGap < 19.0);
            if (netGap < safeGap) {
              const gapRatio = THREE.MathUtils.clamp((netGap - 3.5) / safeGap, 0.0, 1.0);
              tgtSpd = Math.min(tgtSpd, fSpd * (0.94 + 0.12 * gapRatio));
            }
            if (emergencyAeb) tgtSpd = Math.min(tgtSpd, Math.max(0, Math.min(fSpd * 0.88, vFollowKin)));

            // β14.19 (Step 3): Fix snapback, B_WAIT speed-match, post-plan AEB, tame repulsion, unlock G4
            if (isOvertake && typeof shutoAutoPolState !== 'undefined') {
              const _ps = shutoAutoPolState;
              const _pSafeLim = Math.max(1.0, halfSafe - 0.15);
              const _pPrev = THREE.MathUtils.clamp(typeof _ps.planLat === 'number' ? _ps.planLat : qA.lat, -_pSafeLim, _pSafeLim);
              const _dtSafe = Math.max(0.005, Math.min(0.10, dt));
              if (typeof _ps.lastLat === 'number') {
                const _rawVLat = THREE.MathUtils.clamp((qA.lat - _ps.lastLat) / _dtSafe, -6.0, 6.0);
                _ps.vLatSmooth = (_ps.vLatSmooth || 0) * 0.78 + _rawVLat * 0.22;
              } else {
                _ps.vLatSmooth = 0;
              }
              _ps.lastLat = qA.lat;
              _ps.holdT = Math.max(0, (_ps.holdT || 0) - dt);
              _ps.commitT = (_ps.commitT || 0) + dt;

              // Evaluate canonical lanes over next 70m using a single common metric: projected speed (projSpd)
              const _pScan = 70.0;
              const _baseLanes = [-3.5, 0.0, 3.5].map(v => THREE.MathUtils.clamp(v, -_pSafeLim, _pSafeLim));
              const _evals = _baseLanes.map((_cLat) => {
                let _clearDs = _pScan;
                let _leadSpd = vCruise;
                let _sideBlk = false;
                let _aheadClose = false;
                for (let _oi = 0; _oi < agents.length; _oi++) {
                  const _ob = agents[_oi];
                  if (_ob.ds <= -5.0 || _ob.ds >= _pScan) continue;
                  // β14.19: Exact side clearance — check destination lane & true side-by-side; only check mid-lane on 2-lane cross
                  if (Math.abs(_cLat - qA.lat) > 0.9 && _ob.ds > -4.8) {
                    const _obPredLat = (_ob.latPred ?? _ob.latNow);
                    const _inDestNear = (_ob.ds < 9.5 && (Math.abs(_ob.latNow - _cLat) < 1.95 || Math.abs(_obPredLat - _cLat) < 1.95));
                    const _destBeside = (_ob.ds < 4.8 && Math.abs(_ob.latNow - _cLat) < 2.20);
                    const _midCrossBlk = (Math.abs(_cLat - qA.lat) > 4.2 && _ob.ds > -4.5 && _ob.ds < 6.0 && Math.abs(_ob.latNow - 0.0) < 1.85);
                    if (_inDestNear || _destBeside || _midCrossBlk) _sideBlk = true;
                  }
                  const _dl = Math.min(Math.abs(_ob.latNow - _cLat), Math.abs((_ob.latPred ?? _ob.latNow) - _cLat));
                  if (_ob.ds > 0.5 && _dl < 1.98) {
                    if (_ob.ds < _clearDs) {
                      _clearDs = _ob.ds;
                      _leadSpd = Math.max(0, _ob.spd || 0);
                    }
                    if (_ob.ds < 16.0) _aheadClose = true;
                  }
                }
                const _projSpd = (_clearDs >= _pScan - 1.5)
                  ? vCruise
                  : Math.min(vCruise, Math.sqrt(Math.max(0, _leadSpd * _leadSpd + 2.0 * 5.0 * Math.max(0, _clearDs - 6.0))));
                return { lat: _cLat, clearDs: _clearDs, leadSpd: _leadSpd, projSpd: _projSpd, sideBlk: _sideBlk, aheadClose: _aheadClose };
              });

              // Pick Route A (best unblocked projected speed; fallback to best overall if all side-blocked)
              const _sortedAll = _evals.slice().sort((a, b) => (b.projSpd - a.projSpd) || (b.clearDs - a.clearDs));
              const _bestUnblk = _sortedAll.find(e => !e.sideBlk) || null;
              const _routeA = _bestUnblk || _sortedAll[0];
              // Pick Route B (best distinct lane >= 1.5m from Route A)
              const _routeB = _sortedAll.find(e => Math.abs(e.lat - _routeA.lat) >= 1.5) || _routeA;
              // Also locate current lane evaluation for clear comparison
              const _curEval = _evals.reduce((best, e) => Math.abs(e.lat - qA.lat) < Math.abs(best.lat - qA.lat) ? e : best, _evals[0]);
              const _prevEval = _evals.reduce((best, e) => Math.abs(e.lat - _pPrev) < Math.abs(best.lat - _pPrev) ? e : best, _evals[0]);

              // Check if an unblocked route is clearly faster than the other / current lane
              const _spdAdvKmh = (_routeA.projSpd - _routeB.projSpd) * 3.6;
              const _dsAdvM = (_routeA.clearDs - _routeB.clearDs);
              const _curGapKmh = (_sortedAll[0].projSpd - _curEval.projSpd) * 3.6;
              const _curGapDs = (_sortedAll[0].clearDs - _curEval.clearDs);
              const _fastRaw = _sortedAll[0];

              let _chosen = _routeA;
              let _why = 'A_FLOW';

              if (_bestUnblk === null && _curEval.aheadClose) {
                // Both distinct routes are side-blocked while current lane is closing
                _chosen = _curEval;
                _why = 'BLOCKED';
              } else if (_fastRaw.sideBlk && (_curGapKmh >= 18.0 || _curGapDs >= 22.0) && Math.abs(_fastRaw.lat - _curEval.lat) >= 1.5) {
                // A clearly faster lane exists, but side traffic currently blocks crossing -> mark B_WAIT for Step 2
                _chosen = _routeA.sideBlk ? _curEval : _routeA;
                _why = 'B_WAIT';
              } else if (_ps.holdT > 0 && !_prevEval.sideBlk && (_routeA.projSpd - _prevEval.projSpd) * 3.6 < 22.0 && (_routeA.clearDs - _prevEval.clearDs) < 26.0) {
                // Short post-switch hysteresis so lanes don't ping-pong
                _chosen = _prevEval;
                _why = 'HOLD';
              } else if (_spdAdvKmh >= 18.0 || _dsAdvM >= 22.0) {
                // Clear speed/space advantage -> take Route A decisively
                _chosen = _routeA;
                _why = (Math.abs(_chosen.lat - _pPrev) >= 1.5) ? 'B_FAST' : 'A_FLOW';
              } else {
                // Toss-up ("どっちもどっち") -> choose the one that best follows current flow
                const _flowScore = (e) => {
                  const _move = e.lat - qA.lat;
                  let _s = -Math.abs(_move) * 1.4;
                  if (Math.abs(_ps.vLatSmooth) > 0.35 && _move * _ps.vLatSmooth > 0) _s += 2.2;
                  if (Math.abs(e.lat - _pPrev) < 0.8) _s += 1.6;
                  // Gentle curve inside preference
                  const _kap = ndC.kap || 0;
                  if (Math.abs(_kap) > 0.0008 && (e.lat * _kap) > 0) _s += 0.6;
                  return _s;
                };
                _chosen = (_flowScore(_routeB) > _flowScore(_routeA) && !_routeB.sideBlk) ? _routeB : _routeA;
                _why = 'A_FLOW';
              }

              // β14.19: Prevent mid-change snapback into a lane that has a close blocking vehicle
              const _activelyChanging = (Math.abs(_pPrev - qA.lat) > 0.45 && Math.abs(_pPrev - qA.lat) < 3.4);
              if (_activelyChanging && !_prevEval.sideBlk && _prevEval.clearDs > _chosen.clearDs + 8.0 && _chosen.clearDs < 9.0) {
                _chosen = _prevEval;
                _why = 'HOLD';
              }
              if (Math.abs(_chosen.lat - _pPrev) >= 1.5) {
                _ps.holdT = 0.55;
                _ps.commitT = 0;
              }
              _ps.routeA = _routeA.lat;
              _ps.routeB = _routeB.lat;
              _ps.planLat = _chosen.lat;
              inputState.shutoAutoGoalLane = _chosen.lat;

              // Smooth but decisive lateral blending toward chosen canonical lane center
              const _pBlend = (_why === 'BLOCKED' || _why === 'B_WAIT') ? 5.5 : 8.5;
              inputState.shutoAutoTargetLat = THREE.MathUtils.clamp(shutoAutoTargetLat + (_chosen.lat - shutoAutoTargetLat) * Math.min(1.0, dt * _pBlend), -halfSafe, halfSafe);

              // Longitudinal braking envelope (same safe 5.0/6.2m margin)
              let _pAheadDs = 115.0, _pAheadV = 99.0;
              for (let _oi = 0; _oi < agents.length; _oi++) {
                const _ob = agents[_oi];
                if (_ob.ds <= 0.5) continue;
                const _dNow = Math.min(Math.abs(_ob.latNow - qA.lat), Math.abs((_ob.latPred ?? _ob.latNow) - qA.lat));
                const _dBest = Math.min(Math.abs(_ob.latNow - _chosen.lat), Math.abs((_ob.latPred ?? _ob.latNow) - _chosen.lat));
                const _clearing = (!_chosen.sideBlk) && (_dBest >= 1.98);
                const _gateNow = (Math.abs(ndC.kap || 0) > 0.0035) ? 2.42 : (_clearing && _ob.ds > 10.5 ? 1.88 : 2.12);
                if ((_dNow < _gateNow || _dBest < 1.96) && _ob.ds < _pAheadDs) {
                  _pAheadDs = _ob.ds; _pAheadV = Math.max(0, _ob.spd || 0);
                }
              }
              tgtSpd = vCruise;
              if (_why === 'B_WAIT' && _pAheadDs < 28.0) {
                // β14.19: Smooth speed-match gap holding (matches lead car instead of slamming -10.8 km/h)
                const _desGap = 9.5;
                const _gapErr = _pAheadDs - _desGap;
                const _matchOffset = (_pAheadDs < 6.5) ? -1.8 : THREE.MathUtils.clamp(_gapErr * 0.25, -1.2, 2.5);
                tgtSpd = Math.min(tgtSpd, Math.max(4.0, _pAheadV + _matchOffset));
              } else if (_pAheadDs < 85.0) {
                const _gap = _chosen.sideBlk ? 6.2 : 5.0;
                const _stopD = _pAheadDs - _gap;
                let _brkCap = tgtSpd;
                if (_stopD <= 0) _brkCap = Math.max(2.0, _pAheadV - 2.5);
                else if (curSpd > _pAheadV) _brkCap = Math.max(4.0, Math.sqrt(Math.max(0, _pAheadV * _pAheadV + 2.0 * 11.5 * _stopD)));
                if (_brkCap < tgtSpd - 0.8) {
                  tgtSpd = _brkCap;
                  if (_why !== 'B_WAIT' && _why !== 'BLOCKED') _why = 'POL_BRK';
                }
              }
              // β14.19: Recompute emergencyAeb AFTER Dual-Route selects this frame's lane (no false panic during escape)
              let _ovBlkDs = _pAheadDs, _ovBlkV = _pAheadV;
              for (let _oi = 0; _oi < agents.length; _oi++) {
                const _ob = agents[_oi];
                if (_ob.ds > 1.0 && _ob.ds < 14.0 && Math.abs(_ob.latNow - qA.lat) < (egoHalfW + (_ob.hw || 0.90) + 0.18)) {
                  if (_ob.ds < _ovBlkDs) { _ovBlkDs = _ob.ds; _ovBlkV = Math.max(0, _ob.spd || 0); }
                }
              }
              const _ovNetGap = Math.max(0.5, _ovBlkDs - 4.5);
              const _ovRelClosing = Math.max(0, curSpd - _ovBlkV);
              const _ovTtc = _ovRelClosing > 0.5 ? (_ovNetGap / _ovRelClosing) : 99;
              emergencyAeb = (_ovNetGap < 5.0 && _ovRelClosing > 3.5) || (_ovTtc < 0.68 && _ovNetGap < 16.0);
              if (emergencyAeb) tgtSpd = Math.min(tgtSpd, Math.max(0, Math.min(_ovBlkV * 0.90, _ovBlkV + 0.2 * _ovNetGap)));
              _ps.why = _why;
              _ps.status = _why;
            }

            // STAGE 5: Rock-Solid Pure-Pursuit + Damped Steering + Full Attack Throttle
            const isPaSeg = (qA.seg === 'pa' || qA.seg === 'oval_pa');
            const lookDistM = isPaSeg ? THREE.MathUtils.clamp(curSpd * 0.60, 12.0, 24.0) : THREE.MathUtils.clamp(curSpd * 0.50, 13.0, 32.0);
            const lookFloat = lookDistM * 0.5;
            const k0Off = Math.floor(lookFloat);
            const kFrac = lookFloat - k0Off;
            const k0 = isClosed ? ((qA.i + k0Off) % N_seg) : Math.min(N_seg - 1, qA.i + k0Off);
            const k1 = isClosed ? ((k0 + 1) % N_seg) : Math.min(N_seg - 1, k0 + 1);
            const ndL0 = ndArr[k0], ndL1 = ndArr[k1];
            const lx = ndL0.x + (ndL1.x - ndL0.x) * kFrac;
            const lz = ndL0.z + (ndL1.z - ndL0.z) * kFrac;
            const lnx = ndL0.nx + (ndL1.nx - ndL0.nx) * kFrac;
            const lnz = ndL0.nz + (ndL1.nz - ndL0.nz) * kFrac;
            const lkap = (ndL0.kap || 0) + ((ndL1.kap || 0) - (ndL0.kap || 0)) * kFrac;

            const kapBlend = (ndC.kap || 0) * 0.35 + lkap * 0.65;
            let anyNearCar = false;
            for (let ai = 0; ai < agents.length; ai++) {
              if (agents[ai].ds > -8.0 && agents[ai].ds < 26.0) { anyNearCar = true; break; }
            }
            const canApex = (!isPaSeg && !anyNearCar && netGap > 28.0 && Math.abs(shutoAutoGoalLane - shutoAutoTargetLat) < 0.25 && Math.abs(kapBlend) > 0.0022);
            const apexOffset = canApex ? THREE.MathUtils.clamp(-kapBlend * 140.0, -0.65, 0.65) : 0;
            let steerTargetLat = THREE.MathUtils.clamp(shutoAutoTargetLat + apexOffset, -halfSafe + 0.16, halfSafe - 0.16);
            if (isOvertake) {
              // β14.19: Last-resort gentle nudge only for imminent side-swipe (no longer overwrites shutoAutoTargetLat)
              for (let ai = 0; ai < agents.length; ai++) {
                const ag = agents[ai];
                if (ag.ds > -4.8 && ag.ds < 6.5) {
                  const minSep = egoHalfW + (ag.hw || 0.90) + 0.35;
                  const diffL = steerTargetLat - ag.latNow;
                  if (Math.abs(diffL) < minSep) {
                    const pushSign = (Math.abs(qA.lat - ag.latNow) > 0.15) ? Math.sign(qA.lat - ag.latNow) : (ag.latNow >= 0 ? -1 : 1);
                    const nudge = THREE.MathUtils.clamp(ag.latNow + pushSign * minSep - steerTargetLat, -0.55, 0.55);
                    steerTargetLat = THREE.MathUtils.clamp(steerTargetLat + nudge, -halfSafe + 0.12, halfSafe - 0.12);
                  }
                }
              }
            }

            const tgtX = lx + lnx * steerTargetLat;
            const tgtZ = lz + lnz * steerTargetLat;
            const tgtYaw = Math.atan2(tgtX - state.x, tgtZ - state.z);
            let yawErr = tgtYaw - state.yaw;
            while (yawErr > Math.PI) yawErr -= Math.PI * 2;
            while (yawErr < -Math.PI) yawErr += Math.PI * 2;

            const latTrim = THREE.MathUtils.clamp((qA.lat - steerTargetLat) * 0.024, -0.08, 0.08);
            const wallMargin = qA.half - (isOvertake ? 1.45 : 1.75);
            const wallPush = Math.abs(qA.lat) > wallMargin ? Math.sign(qA.lat) * THREE.MathUtils.clamp((Math.abs(qA.lat) - wallMargin) * 0.32, 0, 0.35) : 0;
            const wb = (typeof CAR_PARAMS !== 'undefined' && CAR_PARAMS.wheelbase) ? CAR_PARAMS.wheelbase : 2.72;
            const kapFF = -kapBlend * wb * (1.0 + 0.00014 * curSpd * curSpd);
            const yawRateRef = -curSpd * (ndC.kap || 0);
            const rawSteerCmd = (yawErr * 1.15 + latTrim + wallPush + kapFF - (state.yawRate - yawRateRef) * 0.42) / 0.48;
            const steerMax = isPaSeg ? 0.68 : 0.92;
            liveInputs.autopilotSteer = THREE.MathUtils.clamp(rawSteerCmd, -steerMax, steerMax);
            liveInputs.left = false;
            liveInputs.right = false;

            const isCornerExit = (!isPaSeg && Math.abs(ndC.kap || 0) > 0.0025 && Math.abs(lkap) < Math.abs(ndC.kap || 0) * 0.85 && netGap > 20.0);
            const rawEffTgtSpd = isCornerExit ? Math.min(vCruise, tgtSpd * 1.08) : tgtSpd;
            if (emergencyAeb) {
              inputState.shutoAutoSpdSmooth = rawEffTgtSpd;
            } else {
              const spdRate = (rawEffTgtSpd < shutoAutoSpdSmooth) ? ((netGap < 35.0) ? -14.0 : -7.5) : -14.0;
              const spdAlpha = 1.0 - Math.exp(spdRate * dt);
              inputState.shutoAutoSpdSmooth += (rawEffTgtSpd - shutoAutoSpdSmooth) * spdAlpha;
            }
            const effTgtSpd = shutoAutoSpdSmooth;
            const spdGap = effTgtSpd - curSpd;
            const propThrRaw = (!emergencyAeb && spdGap > -1.2)
              ? THREE.MathUtils.clamp((spdGap + 1.2) / 2.6, 0.0, 1.0)
              : 0;
            if (emergencyAeb) {
              inputState.shutoAutoThrSmooth = 0;
            } else {
              inputState.shutoAutoThrSmooth += (propThrRaw - shutoAutoThrSmooth) * (1.0 - Math.exp(-9.5 * dt));
            }
            const brkThresh = isOvertake
              ? THREE.MathUtils.lerp(1.6, 6.2, THREE.MathUtils.clamp((netGap - 10.0) / 22.0, 0.0, 1.0))
              : 4.2;
            liveInputs.up = false;
            liveInputs.sliderThrottle = shutoAutoThrSmooth;
            liveInputs.down = emergencyAeb || (curSpd > effTgtSpd + brkThresh);
            liveInputs.brakeAnalog = emergencyAeb ? 1.0 : (liveInputs.down ? THREE.MathUtils.clamp((curSpd - effTgtSpd - brkThresh * 0.85) * 0.22, 0.16, 0.92) : 0);
            liveInputs.shift = false;
            liveInputs.space = false;
            liveInputs.clutch = false;

            const autoWhy = emergencyAeb ? 'AEB' : ((isOvertake && typeof shutoAutoPolState !== 'undefined' && shutoAutoPolState.why) ? shutoAutoPolState.why : ((tgtSpd < vCruise - 0.5) ? 'FOLLOW' : ((vCurveCap < (isOvertake ? 65.5 : 33.0)) ? 'CURVE' : 'NONE')));
            inputState.shutoAutoPlanState = {
              status: emergencyAeb ? 'AEB BRAKE' : (isOvertake && typeof shutoAutoPolState !== 'undefined' ? shutoAutoPolState.status : (Math.abs(shutoAutoGoalLane - shutoAutoTargetLat) > 0.35 ? 'LANE CHANGE' : 'FSD CRUISE')),
              tgtSpdKmh: Math.round(effTgtSpd * 3.6),
              why: autoWhy,
              fDist: Math.round(fDist * 10) / 10,
              egoLat: qA.lat,
              goalLat: shutoAutoGoalLane,
              halfW: qA.half,
              kap: kapBlend,
              agents: agents.slice(0, 12)
            };
          }
        } else if (shutoAutoMode === 'off') {
          inputState.shutoAutoWasActive = false;
          inputState.shutoAutoPlanState = null;
        }
        if (!rollingAutoActive) liveInputs.sliderThrottle = Math.max(sliderThrottle, padState.throttle, touchGasAnalog);
        liveInputs.wheelDragActive = rollingAutoActive ? false : wheelDragActive;
        liveInputs.wheelManualDeg = wheelManualDeg;
        liveInputs.manualTrans = manualTrans;
        liveInputs.assistPct = assistPct;
        liveInputs.lsdLockPct = lsdLockPct;
        liveInputs.absEnabled = absEnabled;
        liveInputs.tcsEnabled = tcsEnabled;
        liveInputs.speedSteerEnabled = speedSteerEnabled;
        if (typeof mpState !== 'undefined' && mpState.active && mpState.phase === 'countdown') {
          liveInputs.up = false;
          liveInputs.down = false;
          liveInputs.space = false;
          liveInputs.sliderThrottle = 0;
          liveInputs.brakeAnalog = 1.0;
        }

        liveWorldRef.activeWorld = activeWorld;
        liveWorldRef.tougeClosestIdx = tougeClosestIdx;
        liveWorldRef.corkscrewClosestIdx = corkscrewClosestIdx;
        liveWorldRef.wipCircuitClosestIdx = wipCircuitClosestIdx;
        liveWorldRef.circuitClosestIdx = circuitClosestIdx;
        liveWorldRef.nringClosestIdx = nringClosestIdx;
        liveWorldRef.customNodes = customNodes;
        liveWorldRef.customClosestIdx = customClosestIdx;

        stepPhysicsCore({
          state,
          carParams: CAR_PARAMS,
          wheelOffsets: WHEEL_OFFSETS,
          inputs: liveInputs,
          settings: liveSettings,
          telemetry,
          events: liveEvents,
          world: liveWorldRef,
          nowMs: performance.now()
        }, dt);

        tougeState.tougeClosestIdx = liveWorldRef.tougeClosestIdx;
        corkscrewStateState.corkscrewClosestIdx = liveWorldRef.corkscrewClosestIdx;
        wipState.wipCircuitClosestIdx = liveWorldRef.wipCircuitClosestIdx;
        circuitState.circuitClosestIdx = liveWorldRef.circuitClosestIdx;
        nringState.nringClosestIdx = liveWorldRef.nringClosestIdx;
        customState.customClosestIdx = liveWorldRef.customClosestIdx;

        if (liveEvents.dragCamShiftX !== 0) {
          camPos.x += liveEvents.dragCamShiftX;
          camLook.x += liveEvents.dragCamShiftX;
        }
        if (liveEvents.bovPop) playBovOrPop(true);
        if (liveEvents.bovRelease) playBovOrPop(false);
        if (liveEvents.shiftClunk) playShiftClunk();
        if (liveEvents.impactStrength > 0) {
          playImpactSound(liveEvents.impactStrength);
          if (liveEvents.impactStrength > padPendingImpact) telemetryState.padPendingImpact = liveEvents.impactStrength;
        }
        if (liveEvents.wallHitLost > 0) {
          telemetryState.wallHitLostPts = liveEvents.wallHitLost;
          telemetryState.wallHitUntilMs = performance.now() + 1000;
        }
        if (window.__gt7OdoKm === undefined) window.__gt7OdoKm = 0;
        window.__gt7OdoKm += (Math.hypot(state.vx, state.vz) * dt) / 1000;
        for (let i = 0; i < liveEvents.smokeCount; i++) {
          const s = liveEvents.smokeList[i];
          spawnSmoke(s.x, s.y, s.z, s.intensity, s.vx, s.vz, s.groundY, s.temp);
        }
        if (liveEvents.skidResetMask) {
          for (let w = 0; w < 4; w++) {
            if (liveEvents.skidResetMask & (1 << w)) skidPrevPos[w].valid = false;
          }
        }
        for (let i = 0; i < liveEvents.skidCount; i++) {
          const sk = liveEvents.skidList[i];
          const prev = skidPrevPos[sk.wheelIdx];
          if (!prev.valid) {
            prev.x = sk.x; prev.y = sk.y; prev.z = sk.z; prev.valid = true;
          } else {
            const dx = sk.x - prev.x;
            const dz = sk.z - prev.z;
            const dist = Math.hypot(dx, dz);
            if (dist >= 0.40) {
              const midX = (prev.x + sk.x) * 0.5;
              const midY = (prev.y + sk.y) * 0.5;
              const midZ = (prev.z + sk.z) * 0.5;
              const segYaw = Math.atan2(dx, dz);
              addSkidMark(midX, midY, midZ, segYaw, sk.pitch, sk.roll, dist + 0.08);
              prev.x = sk.x; prev.y = sk.y; prev.z = sk.z;
            }
          }
        }
      }

export { liveEvents, liveWorldRef, stepPhysics };
