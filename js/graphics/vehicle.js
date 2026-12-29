import "../physics/player.js";
import { liveSetup } from "../physics/tire.js";
import { powerMode, timeOfDay, rendererState } from "./renderer.js";
import { carRoot, chassisGroup, carContactShadowMesh, exhaustFlameMat, exhaustFlameMesh, emitSparks, jdmWheels, jdmBrakeMat, factoryState } from "../vehicles/factory.js";
import { keiWheels, keiBrakeMat, coupeState } from "../vehicles/coupe.js";
import { hatchWheels, coupeWheels, crownWheels, mitsuIWheels, wagonrWheels, streetBrakeMat } from "../vehicles/truck.js";
import { r33Wheels, r33BrakeMat, compactState } from "../vehicles/compact.js";
import { cc0Wheels } from "../vehicles/cad.js";
import { steerWheelSvg } from "../tracks/raceTest.js";
import { state } from "../core/state.js";
import { liveEvents } from "../physics/player.js";

const renderPose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, roadPitch: 0, roadRoll: 0, groundOffPitch: 0, groundOffRoll: 0, heave: 0 };
      const prevRenderPose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, roadPitch: 0, roadRoll: 0, groundOffPitch: 0, groundOffRoll: 0, heave: 0, valid: false };
      function syncCarVisuals(pose) {
        const p = pose || state;
        steerWheelSvg.style.transform = `rotate(${liveEvents.steerWheelDeg.toFixed(1)}deg)`;
        const brkEmissive = liveEvents.brakeLightOn ? 2.6 : (timeOfDay === 'night' ? 0.92 : (timeOfDay === 'dusk' ? 0.62 : 0.08));
        if (jdmBrakeMat) jdmBrakeMat.emissiveIntensity = brkEmissive;
        if (keiBrakeMat) keiBrakeMat.emissiveIntensity = brkEmissive;
        if (r33BrakeMat) r33BrakeMat.emissiveIntensity = brkEmissive;
        if (streetBrakeMat) streetBrakeMat.emissiveIntensity = brkEmissive;
        if (typeof exhaustFlameMesh !== 'undefined') {
          if (liveEvents.bovPop || state.revLimiterActive) window.__flameUntil = performance.now() + 120;
          const flameOn = (window.__flameUntil || 0) > performance.now() && powerMode !== 'ultra';
          exhaustFlameMesh.visible = flameOn;
          if (flameOn) {
            const flScale = 0.7 + Math.random() * 0.7;
            exhaustFlameMesh.scale.set(0.85, flScale, 0.85);
            exhaustFlameMat.opacity = 0.65 + Math.random() * 0.35;
          }
        }
        if (liveEvents.impactStrength > 0.18) {
          emitSparks(p.x, p.y, p.z, Math.min(18, Math.round(liveEvents.impactStrength * 16)), state.vx, state.vz);
        }

        const bodyHeave = THREE.MathUtils.clamp(p.heave || 0, -0.030, 0.026);
        const rideOffsetM = THREE.MathUtils.clamp((liveSetup.rideHeightMm || 0) * 0.001, -0.055, 0.035);
        const wheelOffsetM = THREE.MathUtils.clamp((liveSetup.wheelOffsetMm || 0) * 0.001, -0.015, 0.045);
        const fCamRad = THREE.MathUtils.degToRad(liveSetup.frontCamberDeg ?? -2.2);
        const rCamRad = THREE.MathUtils.degToRad(liveSetup.rearCamberDeg ?? -1.6);
        const totalRoadPitch = (p.roadPitch || 0) + (p.groundOffPitch || 0);
        const totalRoadRoll = (p.roadRoll || 0) + (p.groundOffRoll || 0);
        const gOffArr = state.wheelGroundOffset;
        const gMeanOff = gOffArr ? 0.25 * ((gOffArr[0] || 0) + (gOffArr[1] || 0) + (gOffArr[2] || 0) + (gOffArr[3] || 0)) : 0;
        carRoot.position.set(p.x, p.y + gMeanOff, p.z);
        carRoot.rotation.y = p.yaw;
        chassisGroup.position.y = bodyHeave + rideOffsetM;
        chassisGroup.rotation.x = (p.pitch || 0) + totalRoadPitch;
        chassisGroup.rotation.z = (p.roll || 0) + totalRoadRoll;
        if (carContactShadowMesh) {
          carContactShadowMesh.position.y = 0.032;
          carContactShadowMesh.rotation.x = -Math.PI / 2 + totalRoadPitch;
          carContactShadowMesh.rotation.z = totalRoadRoll;
          const baseAo = timeOfDay === 'night' ? 0.62 : 0.88;
          carContactShadowMesh.material.opacity = THREE.MathUtils.clamp(baseAo - bodyHeave * 2.5, 0.40, 0.94);
        }

        const jwArr = [jdmWheels.fl, jdmWheels.fr, jdmWheels.rl, jdmWheels.rr];
        const kwArr = [keiWheels.fl, keiWheels.fr, keiWheels.rl, keiWheels.rr];
        const rwArr = [r33Wheels.fl, r33Wheels.fr, r33Wheels.rl, r33Wheels.rr];
        const cwArr = [cc0Wheels.fl, cc0Wheels.fr, cc0Wheels.rl, cc0Wheels.rr];
        const stArrs = [
          [hatchWheels.fl, hatchWheels.fr, hatchWheels.rl, hatchWheels.rr],
          [coupeWheels.fl, coupeWheels.fr, coupeWheels.rl, coupeWheels.rr],
          [crownWheels.fl, crownWheels.fr, crownWheels.rl, crownWheels.rr],
          [mitsuIWheels.fl, mitsuIWheels.fr, mitsuIWheels.rl, mitsuIWheels.rr],
          [wagonrWheels.fl, wagonrWheels.fr, wagonrWheels.rl, wagonrWheels.rr]
        ];
        const applyWheelSusp = (w, idx) => {
          if (w.userData.baseY === undefined) w.userData.baseY = w.position.y;
          if (w.userData.baseX === undefined) w.userData.baseX = w.position.x;
          const isLeft = w.userData.isLeft !== undefined ? w.userData.isLeft : (w.userData.baseX >= 0);
          w.position.x = w.userData.baseX + (isLeft ? wheelOffsetM : -wheelOffsetM);
          const camRad = idx < 2 ? fCamRad : rCamRad;
          if (w.userData.camberGroup) {
            w.userData.camberGroup.rotation.z = isLeft ? -camRad : camRad;
          }
          const gOff = state.wheelGroundOffset ? (state.wheelGroundOffset[idx] || 0) : 0;
          const planeOff = gMeanOff - w.position.z * (p.groundOffPitch || 0) + w.position.x * (p.groundOffRoll || 0);
          const residualOff = gOff - planeOff;
          const travel = THREE.MathUtils.clamp(-bodyHeave - rideOffsetM + residualOff + w.position.z * (p.pitch || 0) - w.position.x * (p.roll || 0), -0.16, 0.16);
          w.position.y = w.userData.baseY + travel;
        };
        for (let i = 0; i < 4; i++) {
          const isFront = i < 2;
          if (jwArr[i]) {
            if (isFront) jwArr[i].rotation.y = state.wheelSteer[i];
            jwArr[i].userData.spin.rotation.x = state.wheelSpin[i];
            applyWheelSusp(jwArr[i], i);
          }
          if (kwArr[i]) {
            if (isFront) kwArr[i].rotation.y = state.wheelSteer[i];
            kwArr[i].userData.spin.rotation.x = state.wheelSpin[i];
            applyWheelSusp(kwArr[i], i);
          }
          if (rwArr[i]) {
            if (isFront) rwArr[i].rotation.y = state.wheelSteer[i];
            rwArr[i].userData.spin.rotation.x = state.wheelSpin[i];
            applyWheelSusp(rwArr[i], i);
          }
          const bGlow = state.brakeTemp ? THREE.MathUtils.clamp((state.brakeTemp[i] - 310) / 520, 0, 1) : 0;
          for (let s = 0; s < stArrs.length; s++) {
            const sw = stArrs[s][i];
            if (sw) {
              if (isFront) sw.rotation.y = state.wheelSteer[i];
              sw.userData.spin.rotation.x = state.wheelSpin[i];
              applyWheelSusp(sw, i);
              if (sw.userData.rotorMat) {
                sw.userData.rotorMat.emissive.setRGB(1.0, 0.22 + 0.30 * bGlow, 0.02);
                sw.userData.rotorMat.emissiveIntensity = bGlow * 2.6;
              }
            }
          }
          [jwArr[i], rwArr[i]].forEach((wh) => {
            if (wh && wh.userData && wh.userData.rotorMat) {
              wh.userData.rotorMat.emissive.setRGB(1.0, 0.22 + 0.30 * bGlow, 0.02);
              wh.userData.rotorMat.emissiveIntensity = bGlow * 2.6;
            }
          });
          if (cwArr[i]) {
            if (isFront) cwArr[i].rotation.y = state.wheelSteer[i];
            if (cwArr[i].userData && cwArr[i].userData.spin) cwArr[i].userData.spin.rotation.x = state.wheelSpin[i]; else cwArr[i].rotation.x = state.wheelSpin[i];
            applyWheelSusp(cwArr[i], i);
          }
        }
      }

      // Cached DOM References & Telemetry State (decoupled from 240Hz physics loop!)
      const UI = {
        fz:   ['fl', 'fr', 'rl', 'rr'].map(t => document.getElementById(`fz-${t}`)),
        grip: ['fl', 'fr', 'rl', 'rr'].map(t => document.getElementById(`grip-${t}`)),
        temp: ['fl', 'fr', 'rl', 'rr'].map(t => document.getElementById(`temp-${t}`)),
        speed: document.getElementById('hud-speed'),
        gear:  document.getElementById('hud-gear'),
        rpm:   document.getElementById('hud-rpm'),
        boost: document.getElementById('hud-boost'),
        tachoNeedle: document.getElementById('tacho-needle'),
        speedNeedle: document.getElementById('speed-needle'),
        driftBadge: document.getElementById('drift-badge'),
        driftPoints: document.getElementById('drift-points'),
        driftMult: document.getElementById('drift-mult'),
        driftAngle: document.getElementById('drift-angle-live'),
        scoreTotal: document.getElementById('score-total'),
        wallHitMsg: document.getElementById('wall-hit-msg'),
        scoreBest: document.getElementById('score-best'),
        dragPanel: document.getElementById('drag-panel'),
        dragDist: document.getElementById('drag-dist'),
        drag0100: document.getElementById('drag-0-100'),
        drag400: document.getElementById('drag-400'),
        drag1000: document.getElementById('drag-1000'),
        telSlip: document.getElementById('tel-slip'),
        telG: document.getElementById('tel-g'),
        telWt: document.getElementById('tel-wt'),
        tougeGutter: document.getElementById('touge-gutter'),
        tougeSector: document.getElementById('touge-sector'),
        tougeAlt: document.getElementById('touge-alt'),
        tougeGrade: document.getElementById('touge-grade'),
        tougeTime: document.getElementById('touge-time'),
        tougeBest: document.getElementById('touge-best'),
        tougeMinimap: document.getElementById('touge-minimap'),
        baylineSector: document.getElementById('bayline-sector'),
        baylineBest: document.getElementById('bayline-best'),
        baylineTime: document.getElementById('bayline-time'),
        customTime: document.getElementById('custom-time'),
        customBest: document.getElementById('custom-best'),
        circuitSector: document.getElementById('circuit-sector'),
        circuitLapTime: document.getElementById('circuit-lap-time'),
        circuitBestLap: document.getElementById('circuit-best-lap'),
        circuitMinimap: document.getElementById('circuit-minimap'),
        baylineMinimap: document.getElementById('bayline-minimap'),
        nringSector: document.getElementById('nring-sector'),
        nringKm: document.getElementById('nring-km'),
        nringAlt: document.getElementById('nring-alt'),
        nringGrade: document.getElementById('nring-grade'),
        nringTime: document.getElementById('nring-time'),
        nringBest: document.getElementById('nring-best'),
        nringLast: document.getElementById('nring-last'),
        nringBowl: document.getElementById('nring-bowl'),
        nringMinimap: document.getElementById('nring-minimap'),
        gt7RevTicks: document.getElementById('gt7-rev-ticks'),
        gt7TachoArc: document.getElementById('gt7-tacho-arc'),
        gt7SpeedArc: document.getElementById('gt7-speed-arc'),
        gt7BoostArc: document.getElementById('gt7-boost-arc'),
        gt7SteerDot: document.getElementById('gt7-steer-dot'),
        gt7BrkBar: document.getElementById('gt7-brk-bar'),
        gt7AbsBar: document.getElementById('gt7-abs-bar'),
        gt7ThrBar: document.getElementById('gt7-thr-bar'),
        gt7TcsBar: document.getElementById('gt7-tcs-bar'),
        gt7Odo: document.getElementById('gt7-odo'),
        gt7TireCompF: document.getElementById('gt7-tire-comp-f'),
        gt7TireCompR: document.getElementById('gt7-tire-comp-r'),
        gt7Tires: ['fl', 'fr', 'rl', 'rr'].map(tKey => document.getElementById(`gt7-tire-${tKey}`)),
        indAbs: document.getElementById('ind-abs'),
        indTcs: document.getElementById('ind-tcs'),
        indCsa: document.getElementById('ind-csa'),
        tunTelSpd: document.getElementById('tun-tel-spd'),
        hudWrongWay: document.getElementById('hud-wrong-way'),
        tmComp: document.getElementById('tm-comp'),
        tmG: document.getElementById('tm-g'),
        tmSlip: document.getElementById('tm-slip'),
        tmWt: document.getElementById('tm-wt'),
        tmTemp: ['fl', 'fr', 'rl', 'rr'].map(k => document.getElementById(`tm-temp-${k}`)),
        tmGrip: ['fl', 'fr', 'rl', 'rr'].map(k => document.getElementById(`tm-grip-${k}`)),
        tmFz: ['fl', 'fr', 'rl', 'rr'].map(k => document.getElementById(`tm-fz-${k}`)),
        tmBlock: ['fl', 'fr', 'rl', 'rr'].map(k => document.getElementById(`tm-block-${k}`))
      };

      var telemetry = {
        Fz: [0, 0, 0, 0], FLon: [0, 0, 0, 0], FLat: [0, 0, 0, 0],
        alphaDeg: [0, 0, 0, 0], kappa: [0, 0, 0, 0], driveT: [0, 0, 0, 0],         lsdBiasTorque: [0, 0, 0, 0], peakForce: [0, 0, 0, 0],
        wheelFrictionPower: [0, 0, 0, 0], wheelSlipSpeed: [0, 0, 0, 0], totalWheelFrictionPower: 0,
        clutchState: 'LOCKED', clutchEngage: 1, clutchSlipOmega: 0, transRpm: 900, transmittedTorque: 0,
        manifoldPressureKpa: 38, exhaustEnergy: 0, exhaustTempC: 320, turboRpm: 12000, bovVentFlow: 0,
        fuelCut: false, engineLoad: 0,
        gripPct: [0, 0, 0, 0], engineTorque: 0, powerKw: 0, bodySlipDeg: 0,
        maxSlip: 0, avgSlipDeg: 0, frontPct: 50,
        speed: 0, kmh: 0, driftAngleDeg: 0, isDrifting: false,
        effThrottle: 0, throttle: 0, handBrake: 0, handBrakeRaw: false,
        isReversing: false, scoreDirty: false, steerText: '',
        tougeSector: '', tougeAlt: 0, tougeSlope: 0,
        circuitSector: '', circuitBestText: '',
        nringSector: '', nringAlt: 0, nringSlope: 0, nringKm: 0, nringInBowl: false, nringBestText: '', nringLastText: '',
        drag400Kmh: 0, drag1000Kmh: 0,
        lastSlowHudMs: 0, prevClass: {}
      };

      function setClassIfChanged(key, el, cls) {
        if (el && telemetry.prevClass[key] !== cls) {
          el.className = cls;
          telemetry.prevClass[key] = cls;
        }
      }

      let naviRangeMeters = 320;
      const naviCanvasEl = document.getElementById('course-navi-canvas');
      const naviNextTurnEl = document.getElementById('navi-next-turn');
      const btnNaviZoomEl = document.getElementById('btn-navi-zoom');
      if (btnNaviZoomEl) {
        btnNaviZoomEl.addEventListener('click', () => {
          naviRangeMeters = naviRangeMeters === 320 ? 520 : naviRangeMeters === 520 ? 200 : 320;
          btnNaviZoomEl.textContent = `${naviRangeMeters}m`;
        });
      }

export { renderPose, prevRenderPose, syncCarVisuals, UI, telemetry, setClassIfChanged, naviRangeMeters, naviCanvasEl, naviNextTurnEl };
