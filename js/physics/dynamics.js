import { road, driveR10, locate as locateR10 } from '../tracks/r10/road.js';
import { along, crosses, driftFinish, endStop, hasKerb } from '../tracks/profile.js';
import { applyPlane, followRoad, verticalSpeed } from "./road.js";
import "../tracks/custom.js";
import { UmouSettings } from "../config.js";
import { TIRE_PRESETS, REAL_SETUP_DEFAULTS, CAR_ENGINE_SPECS, NRING_ORIG_ENGINE_SPECS, computeTheoreticalGearMaxSpeeds, getEnginePhysics, pacejka } from "./tire.js";
import { ARENA_HALF, COLLIDER_CELL } from "../tracks/yard.js";
import { nringCross, nringCrossSlope } from "../tracks/nring.js";
import { emitSparks } from "../vehicles/factory.js";
import { BAYLINE_DATA } from "../core/state.js";
import { baylineWorldGroup, baylineNodes, baylineRampNodes, baylineClosestIdx, baylineActiveRamp, baylineRampNodeIdx, baylineState } from "../tracks/bayline.js";
import { SHUTO_MAP } from "../tracks/expressway.js";
import { shutoRoadObj, shutoNodes, shutoQueryHint, shutoClosestIdx, shutoState } from "../tracks/shuto.js";
import { gridmapCones, getGridmapGround } from "../tracks/gridmap.js";
import { customClosed, WHEEL_OFFSETS, _pRawFz, _pFz, _pDriveW, _pWWFree, _pIWheel, _pWheelSpins, _pLsdBiasTorque, _pCollideCircles, _pSatAxesX, _pSatAxesZ } from "../tracks/custom.js";
import { currentLapGhostSamples, bestLapGhostSamples, currentLapNodeTimes, bestLapNodeTimes, navigationState } from "../ui/navigation.js";
import { activeRaceCourse, shutoRaceNodes, shutoRaceClosestIdx, isActiveRaceClosed, updateShutoRacePlayerClosest, nringRaceMode } from "../modes/race.js";
import { activeGameMode, handlingStyle, menuState } from "../ui/menu.js";
import { tireBarriers } from "../tracks/circuit.js";

function stepPhysicsCore(ctx, dt) {
        const st = ctx.state;
        const setup = ctx.settings.setup || REAL_SETUP_DEFAULTS;
        const isDriftMode = (typeof activeGameMode !== 'undefined' && activeGameMode === 'drift');
        const isSlideHandling = isDriftMode || (typeof handlingStyle !== 'undefined' && handlingStyle === 'slide');
        const isExplicitSlide = (typeof handlingStyle !== 'undefined' && handlingStyle === 'slide');
        const useUnifiedNonDrift = !isSlideHandling || !!(ctx.world && (ctx.world.activeWorld === 'nring' || ctx.world.activeWorld === 'wip_circuit' || (typeof nringRaceMode !== 'undefined' && nringRaceMode)));
        const isRealMode = setup.physicsMode === 'real' || (!isDriftMode && !(ctx.world && ctx.world.activeWorld === 'none'));
        let cp = ctx.carParams;
        if (isRealMode) {
          let cache = ctx._realCpCache;
          if (!cache) {
            cache = ctx._realCpCache = {
              cp: Object.assign({}, ctx.carParams, { gearRatios: [0, 0, 0, 0, 0], gearMaxSpeeds: [0, 0, 0, 0, 0] }),
              baseCarId: '', massKg: -1, izScale: -1, cgHeightM: -1, maxBoostBar: -1,
              redlineRpm: -1, finalDrive: -1, g1: -1, g2: -1, g3: -1, g4: -1, g5: -1,
              clutchMaxTorque: -1, brakeTorqueNm: -1, baseMass: -1, isNring: null
            };
          }
          const isNringWorld = useUnifiedNonDrift;
          if (cache.baseCarId !== ctx.carParams.carId || cache.baseMass !== ctx.carParams.mass ||
              cache.isNring !== isNringWorld ||
              cache.massKg !== setup.massKg || cache.izScale !== setup.izScale ||
              cache.cgHeightM !== setup.cgHeightM || cache.maxBoostBar !== setup.maxBoostBar ||
              cache.redlineRpm !== setup.redlineRpm || cache.finalDrive !== setup.finalDrive ||
              cache.g1 !== setup.gear1 || cache.g2 !== setup.gear2 || cache.g3 !== setup.gear3 ||
              cache.g4 !== setup.gear4 || cache.g5 !== setup.gear5 ||
              cache.clutchMaxTorque !== setup.clutchMaxTorque || cache.brakeTorqueNm !== setup.brakeTorqueNm) {
            const c = cache.cp;
            const gr = c.gearRatios;
            Object.assign(c, ctx.carParams);
            c.gearRatios = gr;
            gr[0] = setup.gear1; gr[1] = setup.gear2; gr[2] = setup.gear3; gr[3] = setup.gear4; gr[4] = setup.gear5;
            c.mass = setup.massKg;
            c.Iz = ctx.carParams.Iz * setup.izScale;
            c.cgHeight = setup.cgHeightM;
            c.maxBoostBar = setup.maxBoostBar;
            c.redlineRpm = setup.redlineRpm;
            c.finalDrive = setup.finalDrive;
            c.clutchMaxTorque = setup.clutchMaxTorque;
            c.brakeTorque = setup.brakeTorqueNm;
            if (isNringWorld) {
              const nOrig = NRING_ORIG_ENGINE_SPECS[c.carId];
              if (nOrig) {
                c.engineInertia = nOrig.engineInertia;
                c.drivetrainInertia = nOrig.drivetrainInertia;
                c.turboInertia = nOrig.turboInertia;
                c.vePeakRpm = nOrig.vePeakRpm;
                c.vePeak = nOrig.vePeak;
                c.baseBmepBar = nOrig.baseBmepBar;
                const curSpec = CAR_ENGINE_SPECS[c.carId];
                if (curSpec && Math.abs(setup.maxBoostBar - curSpec.maxBoostBar) < 1e-4) {
                  c.maxBoostBar = nOrig.maxBoostBar;
                }
              }
            }
            c.gearMaxSpeeds = computeTheoreticalGearMaxSpeeds(c);
            cache.baseCarId = ctx.carParams.carId; cache.baseMass = ctx.carParams.mass; cache.isNring = isNringWorld;
            cache.massKg = setup.massKg; cache.izScale = setup.izScale;
            cache.cgHeightM = setup.cgHeightM; cache.maxBoostBar = setup.maxBoostBar;
            cache.redlineRpm = setup.redlineRpm; cache.finalDrive = setup.finalDrive;
            cache.g1 = setup.gear1; cache.g2 = setup.gear2; cache.g3 = setup.gear3;
            cache.g4 = setup.gear4; cache.g5 = setup.gear5;
            cache.clutchMaxTorque = setup.clutchMaxTorque; cache.brakeTorqueNm = setup.brakeTorqueNm;
          }
          cp = cache.cp;
        }

        const wOff = ctx.wheelOffsets;
        const inp = ctx.inputs;
        const tel = ctx.telemetry;
        const ev = ctx.events;
        const wld = ctx.world;

        st.simTime = (st.simTime || 0) + dt;
        const nowMs = ctx.nowMs !== undefined ? ctx.nowMs : st.simTime * 1000;

        const tire = TIRE_PRESETS[ctx.settings.tireCompound] || TIRE_PRESETS.drift;
        const drivetrain = ctx.settings.drivetrain || 'rwd';
        const assistFactor = (inp.assistPct || 0) / 100;

        const sinY = Math.sin(st.yaw);
        const cosY = Math.cos(st.yaw);

        const vFwd = st.vx * sinY + st.vz * cosY;
        const vLat = st.vx * cosY - st.vz * sinY;
        const speed = Math.hypot(vFwd, vLat);

        // Speed-Sensitive Steering (Physics-based bicycle-model lateral-G ceiling in Real mode)
        let speedFactor = 1.0;
        let effectiveMaxSteer = cp.maxSteer;
        if (inp.speedSteerEnabled) {
          if (isRealMode) {
            // Responsive grip-matched speed-sensitive steering across low/mid/high speeds
            // Skip aggressive clamp when AI autopilot explicitly drives steering angle
            const vSafe = Math.max(6.0, speed);
            const baseAck = (cp.wheelbase * 14.2) / (vSafe * vSafe);
            const slipAllow = 0.030 / (1.0 + Math.pow(vSafe / 42.0, 1.05));
            const hairpinBoost = THREE.MathUtils.clamp((18.0 - speed) / 9.0, 0, 1) * 0.040;
            effectiveMaxSteer = THREE.MathUtils.clamp(baseAck + slipAllow + hairpinBoost, 0.012, cp.maxSteer);
            speedFactor = effectiveMaxSteer / cp.maxSteer;
          } else {
            speedFactor = 1.0 / (1.0 + Math.pow(Math.max(0, speed - 6) / 13.5, 1.45));
            effectiveMaxSteer = cp.maxSteer * Math.max(0.10, speedFactor);
          }
        }

        const steerInput = (inp.autopilotSteer != null) ? inp.autopilotSteer : ((inp.left ? 1 : 0) - (inp.right ? 1 : 0));
        const slipBody = speed > 2.5 ? Math.atan2(-vLat, Math.max(2.0, Math.abs(vFwd))) : 0;
        const absSlipB = Math.abs(slipBody);
        const counterDir = absSlipB > 0.08 ? -Math.sign(slipBody) : 0;
        // Cap counter-steer ceiling just below body slip angle (~0.92x) so button/key inputs don't over-counter and snap back
        const counterCeiling = Math.min(cp.maxSteer, Math.max(effectiveMaxSteer, absSlipB * 0.92 + 0.03));
        const slideUnlock = absSlipB > 0.08 ? THREE.MathUtils.clamp((absSlipB - 0.08) / 0.22, 0, 1) : 0;

        if (inp.wheelDragActive) {
          if (isRealMode) {
            const rawNorm = THREE.MathUtils.clamp(-(inp.wheelManualDeg || 0) / 450, -1, 1);
            const curvedNorm = rawNorm;
            const isWheelCounter = counterDir !== 0 && Math.sign(rawNorm) === counterDir;
            const maxWheelSteer = isWheelCounter ? THREE.MathUtils.lerp(effectiveMaxSteer, counterCeiling, slideUnlock) : effectiveMaxSteer;
            const directSteer = curvedNorm * maxWheelSteer;
            st.steerAngle += (directSteer - st.steerAngle) * Math.min(1, 22 * dt);
          } else {
            const directSteer = THREE.MathUtils.clamp(-((inp.wheelManualDeg || 0) / 450) * cp.maxSteer, -cp.maxSteer, cp.maxSteer);
            st.steerAngle += (directSteer - st.steerAngle) * Math.min(1, 22 * dt);
          }
        } else {
          const isCounterInput = counterDir !== 0 && Math.sign(steerInput) === counterDir;
          const driftEffectiveMax = isDriftMode ? Math.max(effectiveMaxSteer, Math.min(cp.maxSteer, 0.42)) : effectiveMaxSteer;
          let activeMaxSteer = inp.isRollingAutopilot
            ? Math.min(cp.maxSteer, 0.45)
            : (isCounterInput ? THREE.MathUtils.lerp(driftEffectiveMax, counterCeiling, slideUnlock) : driftEffectiveMax);
          if (st.isReverseGear && speed < 10.0) activeMaxSteer = Math.min(activeMaxSteer, 0.52);
          let targetSteer = steerInput * activeMaxSteer;
          const spinFade = THREE.MathUtils.clamp(1.0 - (absSlipB - 0.65) / 0.35, 0, 1);
          if (assistFactor > 0.01 && speed > 3.5) {
            if (isRealMode) {
              const csaThresh = isExplicitSlide ? 0.21 : (isSlideHandling ? 0.18 : 0.16);
              const csaRamp = isSlideHandling ? 0.16 : 0.14;
              if (!(inp.space || (st.ebrakePressure || 0) > 0.04) && absSlipB > csaThresh && vFwd > 3.0) {
                const overBlend = THREE.MathUtils.clamp((absSlipB - csaThresh) / csaRamp, 0, 1);
                const csaKp = 0.36 + 0.22 * assistFactor;
                const csaKd = 0.045 + 0.035 * assistFactor;
                const csaCap = Math.min(cp.maxSteer, effectiveMaxSteer * 1.45 + 0.06);
                const counterTarget = THREE.MathUtils.clamp((-csaKp * slipBody - csaKd * st.yawRate) * overBlend * spinFade, -csaCap, csaCap);
                if (steerInput === 0) {
                  targetSteer = counterTarget;
                } else if (Math.sign(steerInput) !== Math.sign(counterTarget)) {
                  const inwardCap = isSlideHandling ? 1.0 : (1.0 - overBlend * (0.06 + 0.08 * assistFactor));
                  const counterBlend = isSlideHandling ? 0 : (absSlipB > 0.22 ? THREE.MathUtils.clamp((absSlipB - 0.22) / 0.18, 0, 1) * (0.08 + 0.08 * assistFactor) : 0);
                  targetSteer = THREE.MathUtils.clamp(targetSteer * inwardCap + counterTarget * counterBlend, -cp.maxSteer, cp.maxSteer);
                } else {
                  const highSpdCounterCap = Math.min(cp.maxSteer, driftEffectiveMax * 1.65 + 0.07);
                  targetSteer = THREE.MathUtils.clamp(steerInput * highSpdCounterCap, -highSpdCounterCap, highSpdCounterCap);
                }
              }
            } else if (absSlipB > 0.16) {
              const overBlendEx = THREE.MathUtils.clamp((absSlipB - 0.16) / 0.16, 0, 1);
              const counterTarget = THREE.MathUtils.clamp((-0.65 * slipBody - 0.07 * st.yawRate) * assistFactor * overBlendEx * spinFade, -cp.maxSteer, cp.maxSteer);
              if (steerInput === 0) {
                targetSteer = counterTarget;
              } else if (Math.sign(steerInput) !== Math.sign(counterTarget) && !isSlideHandling) {
                targetSteer = THREE.MathUtils.clamp(targetSteer + counterTarget * 0.35, -cp.maxSteer, cp.maxSteer);
              }
            }
          }
          const slipReturnBoost = THREE.MathUtils.clamp((absSlipB - 0.16) / 0.14, 0, 1);
          const gripReturnRate = 6.5 + speedFactor * 5.0; // Calm stoic return at high speed (~7.0), clean at low speed (11.5)
          const alignAssistActive = assistFactor > 0.01 ? 1.0 : 0.35;
          const dynamicReturnRate = THREE.MathUtils.lerp(gripReturnRate, 8.0 + 4.5 * alignAssistActive, slipReturnBoost);
          const carSteerMul = cp.steerRateMul || 1.0;
          const flickBoost = isDriftMode ? 1.32 : 1.0;
          let steerRate;
          if (isRealMode) {
            if (steerInput !== 0) {
              const isOpposite = Math.abs(st.steerAngle) > 0.025 && Math.sign(steerInput) !== Math.sign(st.steerAngle);
              const baseTurnRate = 9.2 + speedFactor * 3.0 + (st.brakePedalPos || 0) * 0.8;
              const steerProgress = THREE.MathUtils.clamp(Math.abs(st.steerAngle) / Math.max(0.035, activeMaxSteer), 0, 1);
              const progressiveRamp = 0.92 + 0.08 * steerProgress;
              steerRate = (isOpposite ? 11.5 * flickBoost : (isCounterInput ? 8.2 * flickBoost : baseTurnRate * progressiveRamp)) * carSteerMul;
            } else {
              steerRate = dynamicReturnRate * carSteerMul;
            }
          } else {
            const isOppositeEx = steerInput !== 0 && Math.abs(st.steerAngle) > 0.025 && Math.sign(steerInput) !== Math.sign(st.steerAngle);
            steerRate = (steerInput !== 0 ? (isOppositeEx ? 9.8 * flickBoost : (isCounterInput ? 7.2 * flickBoost : (4.4 + (1 - speedFactor) * 1.7))) : Math.max(6.5, dynamicReturnRate)) * carSteerMul;
          }
          const effSteerRate = inp.isRollingAutopilot ? 18.0 : steerRate;
          st.steerAngle += (targetSteer - st.steerAngle) * Math.min(1, effSteerRate * dt);
          if (steerInput === 0 && speed > 2.5) {
            if (absSlipB <= 0.16) {
              // Normal grip release: aligning torque helps return to 0, strictly clamped so it never overshoots past center
              const prevS = st.steerAngle;
              if (Math.abs(prevS) > 1e-4) {
                const alignGain = (isRealMode ? 0.0012 : 0.0014) * (1.0 - speedFactor * 0.50);
                const alignStep = THREE.MathUtils.clamp(st.frontAlignTorque * alignGain, -1.2, 1.2) * dt;
                if (Math.sign(alignStep) === Math.sign(prevS)) {
                  const nextS = prevS - alignStep;
                  st.steerAngle = (Math.sign(nextS) === Math.sign(prevS)) ? nextS : 0;
                }
              }
            } else if (assistFactor <= 0.01) {
              // Genuine drift/oversteer (>9.2 deg) with CSA off: gentle self-steer that fades out in a spin
              const alignGainDrift = (isRealMode ? 0.0009 : 0.0010) * slipReturnBoost * spinFade;
              st.steerAngle -= THREE.MathUtils.clamp(st.frontAlignTorque * alignGainDrift, -0.9, 0.9) * dt;
            }
            st.steerAngle = THREE.MathUtils.clamp(st.steerAngle, -cp.maxSteer, cp.maxSteer);
          }
        }

        const syncedWheelDeg = -(st.steerAngle / cp.maxSteer) * 450;
        const tireDeg = (st.steerAngle * 180 / Math.PI);
        if (ev) ev.steerWheelDeg = syncedWheelDeg;
        tel.steerText = `${Math.round(syncedWheelDeg)}° (Tire ${tireDeg.toFixed(1)}°)`;

        // 4-Corner Spring-Damper Suspension Weight Transfer
        const staticFzTotal = cp.mass * 9.81;
        const baseFrontFz = staticFzTotal * (cp.lr / cp.wheelbase) * 0.5;
        const baseRearFz = staticFzTotal * (cp.lf / cp.wheelbase) * 0.5;

        let pitchStiff = cp.pitchStiffness, pitchDamp = cp.pitchDamping;
        let rollStiff = cp.rollStiffness, rollDamp = cp.rollDamping;
        let heaveStiff = 92, heaveDamp = 14.5;
        let springRatio = 1.0;
        let lltdFront = 0.56;
        let chassisFlexLag = 1.0;
        if (isRealMode) {
          const avgSpring = 0.5 * (setup.frontSpringNmm + setup.rearSpringNmm);
          springRatio = THREE.MathUtils.clamp(avgSpring / 72.0, 0.55, 2.2);
          const avgDamper = 0.5 * (setup.frontDamperRatio + setup.rearDamperRatio);
          pitchStiff = cp.pitchStiffness * springRatio * 1.48;
          pitchDamp = cp.pitchDamping * (avgDamper * 1.42) * Math.sqrt(springRatio);
          heaveStiff = 128 * springRatio;
          heaveDamp = 21.0 * (avgDamper * 1.35) * Math.sqrt(springRatio);
          // 3-springs-in-series Chassis Torsional Stiffness (K_phiF, K_chassis, K_phiR)
          const kRollTotal = Math.max(800, springRatio * 2400); // effective Nm/deg roll stiffness
          const kChassis = Math.max(4000, setup.chassisTorsionalNmDeg);
          const rigidLLTD = THREE.MathUtils.clamp(setup.arbFrontPct / 100, 0.25, 0.75);
          // Finite chassis torsional stiffness attenuates LLTD deviation from 50/50 and adds transient twist compliance
          const flexAtten = kChassis / (kChassis + 2.2 * kRollTotal);
          lltdFront = 0.50 + (rigidLLTD - 0.50) * flexAtten;
          chassisFlexLag = THREE.MathUtils.clamp(0.78 + 0.22 * flexAtten, 0.78, 1.0);
          rollStiff = cp.rollStiffness * springRatio * chassisFlexLag * 1.58;
          rollDamp = cp.rollDamping * (avgDamper * 1.44) * Math.sqrt(springRatio);
        } else {
          pitchStiff *= 1.48; pitchDamp *= 1.38;
          rollStiff *= 1.55; rollDamp *= 1.40;
          heaveStiff = 128; heaveDamp = 20.5;
        }

        const complianceScale = Math.pow(springRatio, -0.72);
        const pitchCompliance = 0.0036 * complianceScale;
        const rollCompliance = 0.0044 * complianceScale;
        const accelSquatScale = 0.84 - 0.16 * Math.tanh(st.azLocal * 0.5);
        // Phase 1: wider BCNR33 posture range + asymmetric bump/rebound damping + progressive bump stop
        const targetPitch = THREE.MathUtils.clamp(-st.azLocal * pitchCompliance * accelSquatScale, -0.044, 0.056);
        const targetRoll = THREE.MathUtils.clamp(st.axLocal * rollCompliance, -0.068, 0.068);
        const pErr = targetPitch - st.pitch;
        const rErr = targetRoll - st.roll;
        const pitchBumpExcess = Math.max(0, Math.abs(st.pitch) - 0.042);
        const rollBumpExcess = Math.max(0, Math.abs(st.roll) - 0.052);
        const pitchBumpStop = 1.0 + Math.pow(pitchBumpExcess / 0.030, 1.8) * 1.6;
        const rollBumpStop = 1.0 + Math.pow(rollBumpExcess / 0.030, 1.8) * 1.8;
        // Soften compression (bump: moving toward target) & stiffen rebound (returning/overshoot)
        const pitchDampEff = pitchDamp * ((st.pitchVel * pErr > 0) ? 0.82 : 1.28);
        const rollDampEff = rollDamp * ((st.rollVel * rErr > 0) ? 0.84 : 1.30);
        st.pitchVel += (pErr * pitchStiff * pitchBumpStop - st.pitchVel * pitchDampEff) * dt;
        st.pitch += st.pitchVel * dt;
        st.rollVel += (rErr * rollStiff * rollBumpStop - st.rollVel * rollDampEff) * dt;
        st.roll += st.rollVel * dt;

        // Real Aerodynamic Downforce: q = 0.5 * rho * V_fwd^2, per-car ClA, sideslip stall cos^2(beta), & pitch/rake aero balance shift
        const aeroMul = isRealMode ? setup.aeroDownforceMul : 1.0;
        let dfFront = 0, dfRear = 0, downforceTotal = 0;
        if (vFwd > 1.0) {
          const dynPress = 0.5 * 1.225 * vFwd * vFwd; // Pa (rho = 1.225 kg/m^3)
          const cosYawSlip = vFwd / Math.max(1.0, speed);
          const yawAeroEff = cosYawSlip * cosYawSlip; // Stall/separation at high drift slip angles
          const clFA = cp.aeroClFrontA !== undefined ? cp.aeroClFrontA : 0.14;
          const clRA = cp.aeroClRearA !== undefined ? cp.aeroClRearA : 0.24;
          // Nose-down pitch (+st.pitch) increases front splitter ground-effect & reduces rear wing effective angle slightly
          const rakeEffect = THREE.MathUtils.clamp(st.pitch * 1.8, -0.10, 0.10);
          const dfFrontTotal = dynPress * clFA * aeroMul * yawAeroEff * (1.0 + rakeEffect);
          const dfRearTotal  = dynPress * clRA * aeroMul * yawAeroEff * (1.0 - rakeEffect * 0.45);
          downforceTotal = dfFrontTotal + dfRearTotal;
          dfFront = dfFrontTotal * 0.5;
          dfRear  = dfRearTotal * 0.5;
        }
        const bankCos = st.prevRoadYValid && wld.activeWorld !== 'wip_circuit' ? (st.normalY ?? Math.cos(st.trackBank)) : Math.cos(st.trackBank);

        // Phase 2: Geometric anti-dive / anti-squat linkage ratio blended smoothly by longitudinal acceleration
        const brakeBiasAnti = THREE.MathUtils.clamp((setup.brakeBiasFrontPct || 66) / 100, 0.45, 0.78);
        const antiDiveGeom = isRealMode ? THREE.MathUtils.clamp(0.18 + (brakeBiasAnti - 0.55) * 0.35, 0.14, 0.30) : 0.0;
        const antiSquatGeom = isRealMode ? 0.34 : 0.22;
        const geomBrakeBlend = 0.5 + 0.5 * Math.tanh(-st.azLocal * 0.45);
        const antiDiveScale = 1.0 - antiDiveGeom;
        const antiSquatScale = 1.0 - antiSquatGeom;
        const longTransferScale = antiSquatScale + (antiDiveScale - antiSquatScale) * geomBrakeBlend;
        const dFzLong = (cp.mass * (-st.pitch / pitchCompliance) * cp.cgHeight * longTransferScale) / (2 * cp.wheelbase);
        const dFzLatTotal = (cp.mass * (st.roll / rollCompliance) * cp.cgHeight) / cp.trackWidth;
        const dFzLatFront = dFzLatTotal * lltdFront;
        const dFzLatRear = dFzLatTotal * (1.0 - lltdFront);

        let Fz;
        if (ctx.overrideFz) {
          Fz = _pFz;
          Fz[0] = ctx.overrideFz[0]; Fz[1] = ctx.overrideFz[1]; Fz[2] = ctx.overrideFz[2]; Fz[3] = ctx.overrideFz[3];
        } else {
          const cScale = st.contactScale !== undefined ? st.contactScale : 1.0;
          const targetTotalFz = cScale <= 1e-4 ? 0 : Math.max(0, (staticFzTotal * bankCos + downforceTotal) * cScale);

          // Phase 2: 4-wheel independent stroke (suspTravel/suspVel) + unsprung mass + tire vertical spring (2-stage, 2 substeps) + ARB
          if (!st.suspTravel) st.suspTravel = [0, 0, 0, 0];
          if (!st.suspVel) st.suspVel = [0, 0, 0, 0];
          if (!st.unsprungY) st.unsprungY = [0, 0, 0, 0];
          if (!st.unsprungV) st.unsprungV = [0, 0, 0, 0];
          if (!st.dFzBumpFilt) st.dFzBumpFilt = [0, 0, 0, 0];

          const kSpringF = isRealMode ? Math.max(32000, setup.frontSpringNmm * 1000) : 72000;
          const kSpringR = isRealMode ? Math.max(30000, setup.rearSpringNmm * 1000) : 68000;
          const dRatioF = isRealMode ? Math.max(0.55, setup.frontDamperRatio || 1.0) : 1.0;
          const dRatioR = isRealMode ? Math.max(0.55, setup.rearDamperRatio || 1.0) : 1.0;
          const mUnsprung = 42.0; // kg per corner (wheel + tire + rotor + caliper + hub)
          const kTire = 220000 * (isRealMode ? THREE.MathUtils.clamp((setup.tirePressureKpa || 220) / 220, 0.72, 1.32) : 1.0);
          const cTire = 950.0;
          const kArbTotal = isRealMode ? 36000 * springRatio : 32000;
          const kArbF = kArbTotal * lltdFront;
          const kArbR = kArbTotal * (1.0 - lltdFront);

          const wOffG = st.wheelGroundOffset;
          const off0 = wOffG ? (wOffG[0] || 0) : 0, off1 = wOffG ? (wOffG[1] || 0) : 0;
          const off2 = wOffG ? (wOffG[2] || 0) : 0, off3 = wOffG ? (wOffG[3] || 0) : 0;
          const meanOff = 0.25 * (off0 + off1 + off2 + off3);
          const relG = [off0 - meanOff, off1 - meanOff, off2 - meanOff, off3 - meanOff];

          // Body corner heave displacement induced by pitch & roll angles (positive = corner moving down = compression)
          const hBodyCorner = [
             wOff[0].z * st.pitch - wOff[0].x * st.roll,
             wOff[1].z * st.pitch - wOff[1].x * st.roll,
             wOff[2].z * st.pitch - wOff[2].x * st.roll,
             wOff[3].z * st.pitch - wOff[3].x * st.roll
          ];

          const subDt = dt * 0.5; // 480Hz effective symplectic integration for stiff tire spring stability
          for (let ss = 0; ss < 2; ss++) {
            const arbDiffF = st.suspTravel[0] - st.suspTravel[1];
            const arbDiffR = st.suspTravel[2] - st.suspTravel[3];
            for (let i = 0; i < 4; i++) {
              const isF = i < 2;
              const kS = isF ? kSpringF : kSpringR;
              const cBase = (isF ? dRatioF : dRatioR) * 2.0 * Math.sqrt(kS * (cp.mass * 0.25)) * 0.34;
              // Target compression = ground step - body corner height
              const uY = st.unsprungY[i];
              const uV = st.unsprungV[i];
              const gY = THREE.MathUtils.clamp(relG[i], -0.09, 0.09);
              const comp = uY + hBodyCorner[i];
              const compPrev = st.suspTravel[i];
              const compV = THREE.MathUtils.clamp((comp - compPrev) / Math.max(1e-4, subDt), -4.5, 4.5);
              // Asymmetric bump (compression) / rebound damping on each corner
              const cSusp = cBase * (compV >= 0 ? 0.82 : 1.28);
              const bumpExcess = Math.max(0, Math.abs(comp) - 0.055);
              const kBumpMul = 1.0 + Math.pow(bumpExcess / 0.030, 1.8) * 1.4;
              const arbSign = (i % 2 === 0) ? 1 : -1;
              const fArb = (isF ? kArbF * arbDiffF : kArbR * arbDiffR) * arbSign;
              const fSusp = comp * kS * kBumpMul + compV * cSusp + fArb;
              const fTire = (gY - uY) * kTire - uV * cTire;
              // Symplectic Euler on unsprung wheel mass
              const aU = THREE.MathUtils.clamp((fTire - fSusp) / mUnsprung, -180, 180);
              const nextUV = THREE.MathUtils.clamp(uV + aU * subDt, -6.0, 6.0);
              const nextUY = THREE.MathUtils.clamp(uY + nextUV * subDt, -0.085, 0.095);
              st.unsprungV[i] = nextUV;
              st.unsprungY[i] = nextUY;
              st.suspVel[i] = compV;
              st.suspTravel[i] = THREE.MathUtils.clamp(nextUY + hBodyCorner[i], -0.085, 0.095);
            }
          }

          // Vertical load perturbation from the 2-stage tire spring + unsprung dynamics (body pitch/roll transfer already in dFzLong/dFzLat)
          const bAlpha = Math.min(1, 42 * dt);
          for (let i = 0; i < 4; i++) {
            const gY = THREE.MathUtils.clamp(relG[i], -0.09, 0.09);
            const dynRoadFz = (gY - st.unsprungY[i]) * kTire * 0.14 + st.unsprungY[i] * (i < 2 ? kSpringF : kSpringR) * 0.34;
            const rB = THREE.MathUtils.clamp(dynRoadFz, -2200, 2200);
            st.dFzBumpFilt[i] += (rB - st.dFzBumpFilt[i]) * bAlpha;
          }
          const dFzBump0 = st.dFzBumpFilt[0], dFzBump1 = st.dFzBumpFilt[1];
          const dFzBump2 = st.dFzBumpFilt[2], dFzBump3 = st.dFzBumpFilt[3];
          _pRawFz[0] = baseFrontFz * bankCos + dfFront - dFzLong - dFzLatFront + dFzBump0;
          _pRawFz[1] = baseFrontFz * bankCos + dfFront - dFzLong + dFzLatFront + dFzBump1;
          _pRawFz[2] = baseRearFz  * bankCos + dfRear  + dFzLong - dFzLatRear  + dFzBump2;
          _pRawFz[3] = baseRearFz  * bankCos + dfRear  + dFzLong + dFzLatRear  + dFzBump3;
          let posSumFz = 0;
          for (let i = 0; i < 4; i++) {
            if (_pRawFz[i] < 0) _pRawFz[i] = 0;
            posSumFz += _pRawFz[i];
          }
          const fzScale = targetTotalFz <= 1e-4 ? 0 : (posSumFz > 1e-3 ? (targetTotalFz / posSumFz) : 1.0);
          _pFz[0] = _pRawFz[0] * fzScale; _pFz[1] = _pRawFz[1] * fzScale;
          _pFz[2] = _pRawFz[2] * fzScale; _pFz[3] = _pRawFz[3] * fzScale;
          Fz = _pFz;
        }

        // Driven axle weight distribution (aligned 100% between torque & angular velocity!)
        let fShare = cp.frontShare !== undefined ? cp.frontShare : 0.44;
        let rShare = cp.rearShare !== undefined ? cp.rearShare : 0.56;
        let etsLinePsi = 0;
        let etsActiveLsdPsi = 0;
        if (isRealMode && drivetrain === 'awd' && cp.awdType === 'viscous') {
          // Viscous Coupling Full-Time 4WD (e.g. Custom Wagon R): mechanical front preload + gentle slip-based coupling
          const wFL = st.wheelOmega[0], wFR = st.wheelOmega[1], wRL = st.wheelOmega[2], wRR = st.wheelOmega[3];
          const slipDiff = Math.max(0, 0.5 * (wRL + wRR) - 0.5 * (wFL + wFR));
          const targetF = THREE.MathUtils.clamp((cp.frontShare || 0.32) + slipDiff * 0.012, 0.28, 0.46);
          if (st.viscFrontShare === undefined) st.viscFrontShare = targetF;
          st.viscFrontShare += (targetF - st.viscFrontShare) * Math.min(1, 14.0 * dt);
          fShare = st.viscFrontShare;
          rShare = 1.0 - fShare;
          etsLinePsi = Math.round(fShare * 180);
          etsActiveLsdPsi = 0;
        } else if (isRealMode && drivetrain === 'awd') {
          // Real BCNR33 GT-R ATTESA E-TS PRO: 100Hz (10ms) MCU2 sampling + 28..250 psi hydraulic pump/solenoid actuator
          if (st.etsTimer === undefined) st.etsTimer = 0.01;
          if (st.etsTargetPsi === undefined) st.etsTargetPsi = 28;
          if (st.etsPressurePsi === undefined) st.etsPressurePsi = 28;
          if (st.etsALsdPsi === undefined) st.etsALsdPsi = 0;
          if (st.etsALsdTargetPsi === undefined) st.etsALsdTargetPsi = 0;
          if (st.prevLatG === undefined) st.prevLatG = 0;
          if (st.etsLatGFilt === undefined) st.etsLatGFilt = 0;
          st.etsTimer += dt;

          const isHandBraking = inp.space || (st.ebrakePressure || 0) > 0.08;
          const isFootBraking = inp.down || (inp.brakeAnalog || 0) > 0.2 || (st.brakePedalPos || 0) > 0.08;
          const basePreload = THREE.MathUtils.clamp(setup.awdFrontBiasBase, 0.0, 0.50);

          if (st.etsTimer >= 0.01) {
            st.etsTimer -= 0.01;
            const wFL = st.wheelOmega[0], wFR = st.wheelOmega[1];
            const wRL = st.wheelOmega[2], wRR = st.wheelOmega[3];
            const frontRefW = Math.min(wFL, wFR);
            const frontAvgW = 0.5 * (wFL + wFR);
            const rearMaxW = Math.max(wRL, wRR);
            const rearAvgW = 0.5 * (wRL + wRR);
            const slipDiffAvg = Math.max(0, rearAvgW - frontAvgW);
            const slipDiffPeak = Math.max(0, rearMaxW - frontRefW);
            const lonG = Math.max(0, (st.azLocal || 0) / 9.81);
            const latG = Math.abs(st.axLocal || 0) / 9.81;
            st.etsLatGFilt += (latG - st.etsLatGFilt) * 0.28; // LPF to suppress kerb/bump noise
            const latGDiff = Math.max(0, st.prevLatG - st.etsLatGFilt); // sudden lateral-G drop = tail-out / rear breakaway
            st.prevLatG = st.etsLatGFilt;

            if (isHandBraking) {
              st.etsTargetPsi = 0;
              st.etsALsdTargetPsi = 0;
            } else if (isFootBraking) {
              // Fail-safe solenoid holds ~28 psi standing pressure while releasing high-pressure lockup for 4ch ABS
              st.etsTargetPsi = 28;
              st.etsALsdTargetPsi = 0;
            } else {
              const gain = setup.awdTransferGain;
              const wheelSpinTerm = THREE.MathUtils.clamp((slipDiffAvg * 0.7 + slipDiffPeak * 0.3 - 0.6) / 7.5, 0, 1);
              const lonGTerm = THREE.MathUtils.clamp(lonG / 0.85, 0, 1);
              const tpsTerm = THREE.MathUtils.clamp(st.pedalPos || 0, 0, 1);
              const tailOutTerm = THREE.MathUtils.clamp((latGDiff - 0.015) / 0.08, 0, 1);
              // Gentle turn-in preservation while keeping strong 4WD front pull on throttle & slide
              const cornerSuppress = 1.0 - THREE.MathUtils.clamp((latG - 0.55) / 1.1, 0, 0.18);
              const totalDemand = THREE.MathUtils.clamp(
                (wheelSpinTerm * 0.75 + tailOutTerm * 0.65 + (lonGTerm * 0.48 + tpsTerm * 0.32) * cornerSuppress) * gain,
                0, 1
              );
              st.etsTargetPsi = 48 + totalDemand * (250 - 48);
              // E-TS PRO A-LSD target pressure: low during corner entry/coast, ramps up on throttle + wheelspin
              const rearLrDiff = Math.abs(wRL - wRR);
              const aLsdDemand = THREE.MathUtils.clamp(tpsTerm * 0.45 + lonGTerm * 0.35 + THREE.MathUtils.clamp(rearLrDiff / 6.0, 0, 0.5), 0, 1) * gain;
              st.etsALsdTargetPsi = (st.pedalPos || 0) > 0.08 ? aLsdDemand * 220 : 0;
            }
          }

          // Proportional solenoid valve & wet-clutch hydraulic actuator dynamics (28..250 psi)
          const psiRate = st.etsTargetPsi > st.etsPressurePsi ? 1950 : 920;
          if (st.etsPressurePsi < st.etsTargetPsi) {
            st.etsPressurePsi = Math.min(st.etsTargetPsi, st.etsPressurePsi + psiRate * dt);
          } else {
            st.etsPressurePsi = Math.max(st.etsTargetPsi, st.etsPressurePsi - psiRate * dt);
          }
          const aLsdRate = st.etsALsdTargetPsi > st.etsALsdPsi ? 1400 : 900;
          if (st.etsALsdPsi < st.etsALsdTargetPsi) {
            st.etsALsdPsi = Math.min(st.etsALsdTargetPsi, st.etsALsdPsi + aLsdRate * dt);
          } else {
            st.etsALsdPsi = Math.max(st.etsALsdTargetPsi, st.etsALsdPsi - aLsdRate * dt);
          }
          etsLinePsi = st.etsPressurePsi;
          etsActiveLsdPsi = st.etsALsdPsi;

          if (isHandBraking) {
            st.awdFrontShare = Math.max(0, (st.awdFrontShare !== undefined ? st.awdFrontShare : basePreload) - 18.0 * dt);
          } else {
            const hydNorm = THREE.MathUtils.clamp((etsLinePsi - 28) / (250 - 28), 0, 1);
            const targetF = THREE.MathUtils.clamp(basePreload + hydNorm * (0.50 - basePreload), basePreload, 0.50);
            if (st.awdFrontShare === undefined) st.awdFrontShare = targetF;
            st.awdFrontShare += (targetF - st.awdFrontShare) * Math.min(1, 24.0 * dt);
          }
          fShare = st.awdFrontShare;
          rShare = 1.0 - fShare;
        }
        if (drivetrain === 'fwd') {
          _pDriveW[0] = 0.5; _pDriveW[1] = 0.5; _pDriveW[2] = 0; _pDriveW[3] = 0;
        } else if (drivetrain === 'awd') {
          _pDriveW[0] = fShare * 0.5; _pDriveW[1] = fShare * 0.5; _pDriveW[2] = rShare * 0.5; _pDriveW[3] = rShare * 0.5;
        } else {
          _pDriveW[0] = 0; _pDriveW[1] = 0; _pDriveW[2] = 0.5; _pDriveW[3] = 0.5;
        }
        const driveWeight = _pDriveW;

        // Reverse vs Forward determination (requires holding brake < 0.5 m/s for 0.3s; W brakes to stop then shifts to forward)
        const brakeAnalog = inp.brakeAnalog !== undefined ? THREE.MathUtils.clamp(inp.brakeAnalog, 0, 1) : (inp.down ? 1 : 0);
        const downHeld = inp.down || brakeAnalog > 0.5;
        const upHeld = inp.up || (inp.sliderThrottle || 0) > 0.05;
        let rawFootBrake = 0;
        let reverseThrottleTarget = 0;
        if (st.isReverseGear) {
          if (upHeld) {
            rawFootBrake = 1.0;
            if (speed < 0.5 || vFwd >= -0.05) {
              st.isReverseGear = false;
              st.reverseHoldTime = 0;
              if (!inp.manualTrans) st.gear = 1;
            }
          } else if (downHeld) {
            const revSpd = Math.max(0, -vFwd);
            const revGov = THREE.MathUtils.clamp(1.0 - Math.max(0, revSpd - 7.5) / 3.8, 0.0, 1.0);
            reverseThrottleTarget = 0.52 * revGov * Math.max(inp.down ? 1 : 0, brakeAnalog);
          }
        } else {
          if (downHeld && speed < 0.5) {
            st.reverseHoldTime = (st.reverseHoldTime || 0) + dt;
            if (st.reverseHoldTime >= 0.3) {
              st.isReverseGear = true;
            }
          } else {
            st.reverseHoldTime = 0;
          }
          if (!st.isReverseGear) {
            rawFootBrake = brakeAnalog;
          }
        }
        const wantReverse = !!st.isReverseGear;
        if (st.brakePedalPos === undefined) st.brakePedalPos = 0;
        if (rawFootBrake > st.brakePedalPos) {
          // Progressive, gentle brake pedal build-up (soft initial bite -> smooth mid -> full pressure ~0.38s)
          const bRate = st.brakePedalPos < 0.25 ? 1.65 : (st.brakePedalPos < 0.65 ? 2.6 : 4.2);
          st.brakePedalPos = Math.min(rawFootBrake, st.brakePedalPos + bRate * dt);
        } else {
          // Crisp brake release (8.2/s) so front load releases cleanly without inducing lift-off oversteer
          st.brakePedalPos = Math.max(rawFootBrake, st.brakePedalPos - 8.2 * dt);
        }
        const footBrake = st.brakePedalPos;
        const handBrakeRaw = inp.space ? 1 : 0;
        const hbRate = handBrakeRaw > st.ebrakePressure ? 12.0 : 15.0;
        st.ebrakePressure += (handBrakeRaw - st.ebrakePressure) * Math.min(1, hbRate * dt);
        const handBrake = st.ebrakePressure > 0.04 ? 1 : 0;
        if (ev) ev.brakeLightOn = (footBrake > 0 || handBrake > 0);

        // Progressive Accelerator Pedal Depression Process (0 -> tip-in -> WOT, instead of instant 0/100)
        const targetPedal = wantReverse
          ? reverseThrottleTarget
          : (inp.up ? (inp.shift ? 0.55 : 1.0) : (inp.sliderThrottle || 0));
        if (st.pedalPos === undefined) st.pedalPos = 0;
        const usingSlider = !inp.up && !wantReverse && (inp.sliderThrottle || 0) > 0;
        if (usingSlider) {
          st.pedalPos += (targetPedal - st.pedalPos) * Math.min(1, 14.0 * dt);
        } else if (targetPedal > st.pedalPos) {
          // Gentle tip-in (2.3/s below 35%) for corner-exit feathering, then progressive push (3.5/s to 100%)
          const pressRate = isRealMode ? (st.pedalPos < 0.40 ? 1.75 : 2.6) : (st.pedalPos < 0.35 ? 2.3 : 3.5);
          st.pedalPos = Math.min(targetPedal, st.pedalPos + pressRate * dt);
        } else if (targetPedal < st.pedalPos) {
          // Crisp foot lift-off (9.5/s)
          st.pedalPos = Math.max(targetPedal, st.pedalPos - 9.5 * dt);
        }
        // In Real mode, apply progressive butterfly curve (finer low-throttle control, full 1.0 at WOT)
        let rawThrottle = isRealMode ? Math.pow(THREE.MathUtils.clamp(st.pedalPos, 0, 1), 1.35) : st.pedalPos;

        if (!st.tcsWheelBrake) st.tcsWheelBrake = [0, 0, 0, 0];
        st.tcsWheelBrake[0] = st.tcsWheelBrake[1] = st.tcsWheelBrake[2] = st.tcsWheelBrake[3] = 0;
        st.escActive = false;
        if (inp.tcsEnabled && !inp.space && !wantReverse && rawThrottle > 0.08) {
          // Real-car TCS + Brake-LSD (EDL/ABL): compares driven wheel speeds against non-driven axle (or chassis speed on AWD)
          let refSpeed = Math.max(0, vFwd);
          if (drivetrain === 'rwd') {
            const frontRef = 0.5 * (st.wheelOmega[0] + st.wheelOmega[1]) * cp.wheelRadius;
            if (frontRef > 1.0) refSpeed = Math.max(refSpeed * 0.5, frontRef);
          } else if (drivetrain === 'fwd') {
            const rearRef = 0.5 * (st.wheelOmega[2] + st.wheelOmega[3]) * cp.wheelRadius;
            if (rearRef > 1.0) refSpeed = Math.max(refSpeed * 0.5, rearRef);
          }
          let maxWheelSpin = 0;
          let sumWheelSpin = 0;
          let drivenCnt = 0;
          const wheelSpins = _pWheelSpins; wheelSpins.fill(0);
          for (let i = 0; i < 4; i++) {
            st.tcsWheelBrake[i] = 0;
            if (driveWeight[i] <= 0) continue;
            const w = wOff[i];
            const dWheel = st.wheelSteer ? (st.wheelSteer[i] || 0) : (w.isFront ? st.steerAngle : 0);
            const cD = Math.cos(dWheel), sD = Math.sin(dWheel);
            const hubVx = vLat + st.yawRate * w.z;
            const hubVz = vFwd - st.yawRate * w.x;
            const wFwdW = hubVz * cD + hubVx * sD;
            const localRef = Math.max(refSpeed, Math.abs(wFwdW), 2.6);
            const wSurf = st.wheelOmega[i] * cp.wheelRadius;
            const lonSpin = Math.max(0, (wSurf - Math.max(0, wFwdW)) / localRef);
            wheelSpins[i] = lonSpin;
            if (lonSpin > maxWheelSpin) maxWheelSpin = lonSpin;
            sumWheelSpin += lonSpin;
            drivenCnt++;
          }
          // Per-axle Brake-LSD (EDL): gently brake a spinning inside wheel to transfer torque across the diff
          const applyAxleBLsd = (iL, iR) => {
            if (driveWeight[iL] <= 0 || driveWeight[iR] <= 0) return;
            const diff = Math.abs(wheelSpins[iL] - wheelSpins[iR]);
            const edlDead = cp.carId === 'r33' ? 0.065 : 0.085;
            if (diff > edlDead) {
              const spinIdx = wheelSpins[iL] > wheelSpins[iR] ? iL : iR;
              const edlMul = cp.edlMul !== undefined ? cp.edlMul : 1.0;
              const bMax = cp.brakeTorque * (cp.carId === 'r33' ? 0.24 : 0.20) * edlMul;
              st.tcsWheelBrake[spinIdx] = THREE.MathUtils.clamp((diff - edlDead) * cp.mass * (cp.carId === 'r33' ? 0.95 : 0.78) * edlMul, 0, bMax);
            }
          };
          applyAxleBLsd(0, 1);
          applyAxleBLsd(2, 3);

          const avgWheelSpin = drivenCnt > 0 ? (sumWheelSpin / drivenCnt) : 0;
          const effWheelSpin = drivetrain === 'awd'
            ? (avgWheelSpin * 0.65 + maxWheelSpin * 0.35)
            : (avgWheelSpin * 0.58 + maxWheelSpin * 0.42);
          const prevSpin = st.prevEffWheelSpin !== undefined ? st.prevEffWheelSpin : effWheelSpin;
          const spinRate = (effWheelSpin - prevSpin) / Math.max(1e-4, dt);
          st.prevEffWheelSpin = effWheelSpin;
          const predictedSpin = effWheelSpin + Math.max(0, spinRate) * 0.042;

          // Tire-compound optimal traction slip band + launch allowance + cornering lateral-grip protection
          const tComp = ctx.settings.tireCompound;
          const compThresh = tComp === 'semislick' ? 0.080 : (tComp === 'street' ? 0.094 : 0.114);
          const isStrictAntiSpin = !isSlideHandling && cp.carId !== 'r33';
          const launchAllow = speed < 3.0 ? (isStrictAntiSpin ? 0.022 : 0.075) * (1 - speed / 3.0) : 0;
          const latG = Math.abs(st.axLocal || 0) / 9.81;
          const cornerTighten = drivetrain === 'fwd'
            ? THREE.MathUtils.clamp((latG - 0.22) * 0.032 + Math.abs(st.steerAngle) * 0.045, 0, 0.030)
            : THREE.MathUtils.clamp((latG - 0.28) * 0.024, 0, 0.022);
          const tcsSlipMul = cp.tcsSlipMul !== undefined ? cp.tcsSlipMul : 1.0;
          const rawBase = isStrictAntiSpin
            ? Math.max(0.038, (compThresh * 0.62 * tcsSlipMul) + launchAllow - cornerTighten)
            : Math.max(0.055, ((isRealMode ? Math.max(0.075, setup.tcsSlipThresh * 0.78) : compThresh) * tcsSlipMul) + launchAllow - cornerTighten);
          const baseThresh = rawBase;
          const excessSpin = predictedSpin - baseThresh;

          // Oversteer / yaw-stability torque trim on RWD/AWD when not in Drift mode
          const yawTrimTh = cp.carId === 'r33' ? 0.095 : 0.125;
          const yawTrim = (!isSlideHandling && drivetrain !== 'fwd' && speed > 4.0 && absSlipB > yawTrimTh)
            ? THREE.MathUtils.clamp((absSlipB - yawTrimTh) * (cp.carId === 'r33' ? 2.1 : 1.55), 0, cp.carId === 'r33' ? 0.52 : 0.42)
            : 0;

          if (excessSpin > 0 || yawTrim > 0.02) {
            const hardSpin = excessSpin > (isStrictAntiSpin ? 0.08 : 0.18);
            const tcsFloor = isStrictAntiSpin
              ? (hardSpin ? 0.05 : 0.14)
              : (hardSpin ? (isRealMode ? 0.24 : 0.26) : 0.48);
            const spinGain = isStrictAntiSpin ? (hardSpin ? 4.2 : 3.1) : (hardSpin ? 1.95 : 1.48);
            let spinTarget = excessSpin > 0
              ? THREE.MathUtils.clamp(1.0 - excessSpin * spinGain - Math.max(0, spinRate) * (isStrictAntiSpin ? 0.09 : 0.06), tcsFloor, 1.0)
              : 1.0;
            let tcsTarget = Math.min(spinTarget, 1.0 - yawTrim);
            if (isSlideHandling && absSlipB > 0.12) tcsTarget = Math.max(tcsTarget, 0.88);
            const cutRate = isStrictAntiSpin ? (hardSpin ? 34.0 : 24.0) : (hardSpin ? 21.0 : 13.0);
            const recRate = isStrictAntiSpin ? 7.5 : 8.5;
            st.tcsFactor += (tcsTarget - st.tcsFactor) * Math.min(1, (tcsTarget < st.tcsFactor ? cutRate : recRate) * dt);
            // Active brake-TCS clamp if a driven wheel still overspins despite throttle cut
            if (isStrictAntiSpin && speed > 2.5) {
              for (let i = 0; i < 4; i++) {
                if (driveWeight[i] > 0 && wheelSpins[i] > baseThresh + 0.03) {
                  const overW = wheelSpins[i] - (baseThresh + 0.03);
                  const bClamp = THREE.MathUtils.clamp(overW * cp.mass * 1.35, 0, cp.brakeTorque * 0.28);
                  if (bClamp > st.tcsWheelBrake[i]) st.tcsWheelBrake[i] = bClamp;
                }
              }
            }
          } else {
            st.tcsFactor += (1.0 - st.tcsFactor) * Math.min(1, 9.5 * dt);
          }
        } else {
          st.prevEffWheelSpin = 0;
          st.tcsFactor += (1.0 - st.tcsFactor) * Math.min(1, 10.0 * dt);
        }
        // ESC / VSC (Electronic Stability Control): outer-front single-wheel brake to counter oversteer even off-throttle or trail-braking
        if (inp.tcsEnabled && !isSlideHandling && !inp.space && !wantReverse && speed > 4.0) {
          const escTh = cp.escThresh !== undefined ? cp.escThresh : 0.085;
          const escG = cp.escGain !== undefined ? cp.escGain : 1.0;
          if (absSlipB > escTh && slipBody * st.yawRate > -0.02) {
            const escRamp = THREE.MathUtils.clamp((absSlipB - escTh) / 0.06, 0, 1);
            const escErr = Math.max(0, absSlipB - escTh) + Math.max(0, Math.abs(st.yawRate) * Math.sign(slipBody * st.yawRate) * (cp.carId === 'r33' ? 0.14 : 0.12)) * escRamp;
            const outerFrontIdx = slipBody > 0 ? 1 : 0; // +slipBody (nose left) -> brake FR (w.x < 0) for -yawTorque
            const escTorque = THREE.MathUtils.clamp(escErr * cp.mass * (cp.carId === 'r33' ? 1.45 : 1.25) * escG, 0, cp.brakeTorque * (cp.carId === 'r33' ? 0.34 : 0.30) * escG);
            if (escTorque > st.tcsWheelBrake[outerFrontIdx]) {
              st.tcsWheelBrake[outerFrontIdx] = escTorque;
            }
            if (escTorque > 20) st.escActive = true;
          }
        }
        const throttle = rawThrottle * st.tcsFactor;

        // Shift timer & rev limiter
        if (st.shiftTimer > 0) {
          st.shiftTimer = Math.max(0, st.shiftTimer - dt);
          if (st.shiftTimer === 0) {
            if (ev && st.shiftDir < 0 && st.rpm > 4800 && throttle < 0.25) {
              ev.bovPop = true;
            }
            st.shiftDir = 0;
          }
        }
        if (st.revCutTimer > 0) st.revCutTimer = Math.max(0, st.revCutTimer - dt);

        st.manifoldThrottle += (throttle - st.manifoldThrottle) * Math.min(1, 32 * dt);

        if (st.rpm >= cp.redlineRpm && !st.revLimiterActive) {
          st.revLimiterActive = true;
          if (ev) ev.bovPop = true;
        } else if (st.revLimiterActive && st.rpm <= cp.redlineRpm - 55) {
          st.revLimiterActive = false;
        }
        const isUpshiftCut = st.shiftTimer > 0 && st.shiftDir > 0;
        const isDownshiftBlip = st.shiftTimer > 0 && st.shiftDir < 0;
        let blipThrottle = 0;
        if (isDownshiftBlip && st.rpm < st.downshiftTargetRpm) {
          const rpmGap = st.downshiftTargetRpm - st.rpm;
          blipThrottle = THREE.MathUtils.clamp(0.45 + rpmGap / 1400, 0.45, 1.0);
        }
        const isManualMode = !!(inp.manualTrans && !inp.isRollingAutopilot);
        const isManualUpshiftCut = isUpshiftCut && isManualMode;
        const isAtUpshiftCut = isUpshiftCut && !isManualMode;
        const fuelCut = st.revLimiterActive || isManualUpshiftCut;
        let effThrottle = fuelCut ? 0 : Math.max(st.manifoldThrottle, blipThrottle);
        if (isAtUpshiftCut) effThrottle *= 0.25;

        // Physical Turbocharger & Intake Manifold Pressure (MAP)
        const P_ATM = 101.325;
        const prevMap = st.manifoldPressureKpa || P_ATM;
        const engPhysPre = getEnginePhysics(cp, st.rpm, prevMap, !fuelCut);
        const engineOmega = (st.rpm * Math.PI) / 30;
        const airFlowNorm = THREE.MathUtils.clamp((st.rpm / cp.redlineRpm) * engPhysPre.ve * (prevMap / P_ATM) * (0.20 + 0.80 * effThrottle), 0, 1.8);

        let compBoostBar = 0;
        if ((cp.maxBoostBar || 0) > 0) {
          const maxTRpm = cp.maxTurboRpm || 135000;
          const turbNorm = (st.turboRpm || 0) / maxTRpm;
          // Exhaust enthalpy depends on combustion torque + RPM (free-revving produces much less enthalpy than loaded pull!)
          const exhEnthalpy = (0.15 + 0.85 * airFlowNorm) * (0.30 + 0.70 * effThrottle) * (0.35 + 0.65 * (engPhysPre.indicatedTorque / Math.max(50, cp.displacementL * 110)));
          const wastegateOpen = THREE.MathUtils.clamp((st.boost - (cp.maxBoostBar - 0.12)) / 0.14, 0, 1);
          const turbineDrive = exhEnthalpy * (1.0 - wastegateOpen * 0.88) * 1.15;
          const compDrag = 0.08 * turbNorm + 0.85 * turbNorm * turbNorm;
          const dTurbo = ((turbineDrive - compDrag) * maxTRpm * 2.2 * (isRealMode ? setup.turboResponseMul : 1.0)) * dt;
          st.turboRpm = THREE.MathUtils.clamp((st.turboRpm || 0) + dTurbo, 8000, maxTRpm * 1.05);
          const tRatio = st.turboRpm / maxTRpm;
          compBoostBar = Math.max(0, (cp.maxBoostBar * 1.08) * Math.pow(tRatio, 1.85) - 0.04);
        } else {
          st.turboRpm = 0;
        }

        const pComp = P_ATM + compBoostBar * 100;
        const pVac = 34.0;
        const throttleArea = Math.pow(THREE.MathUtils.clamp(effThrottle, 0, 1), 0.72);
        const targetMapKpa = pVac + (pComp - pVac) * throttleArea;
        const mapTau = targetMapKpa > prevMap ? 26.0 : 34.0;
        st.manifoldPressureKpa = prevMap + (targetMapKpa - prevMap) * Math.min(1, mapTau * dt);
        st.boost = (st.manifoldPressureKpa - P_ATM) / 100;

        // Physical Blow-Off Valve (BOV) release proportional to excess pressure drop
        const bovDrop = (prevMap - st.manifoldPressureKpa);
        if (st.prevThrottle > 0.45 && throttle < 0.15 && st.boost > 0.25 && (cp.maxBoostBar || 0) > 0) {
          st.bovVentFlow = THREE.MathUtils.clamp((st.manifoldPressureKpa - P_ATM) / 100, 0.2, 1.5);
          if (ev) ev.bovRelease = true;
        } else {
          st.bovVentFlow = Math.max(0, (st.bovVentFlow || 0) - 6.0 * dt);
        }
        st.prevThrottle = throttle;

        // Engine Torque, Internal Friction, Pumping Loss & Idle Speed Control (ISC)
        const engPhys = getEnginePhysics(cp, st.rpm, st.manifoldPressureKpa, !fuelCut);
        const combustionT = engPhys.indicatedTorque * effThrottle;
        const frictionT = engPhys.frictionTorque;

        // Exhaust temperature & energy estimate (used by Digital Waveguide speed of sound!)
        const targetExhTemp = 290 + effThrottle * 420 + (st.rpm / cp.redlineRpm) * 190 + Math.max(0, st.boost) * 65;
        st.exhaustTempC = (st.exhaustTempC || 320) + (targetExhTemp - (st.exhaustTempC || 320)) * Math.min(1, 2.5 * dt);
        const exhaustEnergy = THREE.MathUtils.clamp(airFlowNorm * (0.4 + 0.6 * effThrottle), 0, 1.5);

        // Idle Speed Control (using deterministic simTime, never performance.now())
        const idleTarget = cp.idleRpm + Math.sin(st.simTime * 11.0) * 18;
        const idleSupportT = st.rpm < idleTarget ? (idleTarget - st.rpm) * 0.28 : 0;

        // Gear ratio (forward or reverse through full drivetrain!)
        const gearIdx = Math.max(0, Math.min(4, st.gear - 1));
        const absRatio = (wantReverse ? (cp.reverseRatio || 3.2) : cp.gearRatios[gearIdx]) * cp.finalDrive;
        const signedTotalRatio = wantReverse ? -absRatio : absRatio;

        // 1. Unconstrained Engine Acceleration
        const iscDrag = st.rpm > cp.idleRpm + 250 ? 0 : 0;
        const engineNetFreeT = combustionT + idleSupportT - frictionT;
        const wE_free = THREE.MathUtils.clamp(
          engineOmega + (engineNetFreeT / cp.engineInertia) * dt,
          (650 * Math.PI) / 30,
          ((cp.redlineRpm + 200) * Math.PI) / 30
        );

        // 2. Tire Forces & Unconstrained Wheel Integration (Pacejka + Friction Ellipse + ABS + 0N guard)
        let sumFx = 0;
        tel.maxLatSlipSpeed = 0;
        tel.maxLonSlipSpeed = 0;
        let sumFz = 0;
        let sumTorqueY = 0;
        let maxWheelSlipIntensity = 0;
        let avgSlipDeg = 0;
        let totalWheelFrictionPower = 0;
        const ratedLoad = staticFzTotal * 0.25;
        st.frontAlignTorque = 0;

        const wW_free = _pWWFree;
        const I_wheel_eff = _pIWheel;

        if (!st.absPressure) st.absPressure = [1, 1, 1, 1];
        const _prevRearMinP = Math.min(st.absPressure[2], st.absPressure[3]);
        const _prevRearAbsOn = !!(st.absActive && (st.absActive[2] || st.absActive[3]));
        for (let i = 0; i < 4; i++) {
          const w = wOff[i];
          I_wheel_eff[i] = cp.wheelInertia + (cp.drivetrainInertia || 0.12) * driveWeight[i];

          let delta = 0;
          if (w.isFront) {
            const absS = Math.abs(st.steerAngle);
            if (absS > 0.0005) {
              const isInner = (st.steerAngle > 0 && w.isLeft) || (st.steerAngle < 0 && !w.isLeft);
              if (isRealMode) {
                const turnR = cp.wheelbase / Math.tan(absS);
                const ackIn = Math.atan(cp.wheelbase / Math.max(0.45, turnR - cp.trackWidth * 0.5));
                const ackOut = Math.atan(cp.wheelbase / (turnR + cp.trackWidth * 0.5));
                const driftBlend = THREE.MathUtils.clamp((absS - 0.26) / 0.34, 0, 1);
                delta = Math.sign(st.steerAngle) * (isInner ? THREE.MathUtils.lerp(ackIn, absS * 1.01, driftBlend * 0.65) : THREE.MathUtils.lerp(ackOut, absS * 0.99, driftBlend * 0.65));
              } else if (absS > 0.001) {
                const driftBlend = THREE.MathUtils.clamp((absS - 0.16) / 0.28, 0, 1);
                const ackIn = THREE.MathUtils.lerp(1.08, 1.01, driftBlend);
                const ackOut = THREE.MathUtils.lerp(0.94, 0.99, driftBlend);
                delta = st.steerAngle * (isInner ? ackIn : ackOut);
              }
            }
          }
          if (isRealMode) {
            let toeDeg = w.isFront ? setup.frontToeDeg : setup.rearToeDeg;
            const compM = st.suspTravel ? (st.suspTravel[i] || 0) : 0; // + = bump/compression
            if (w.isFront) {
              // Subtle front bump-out keeps initial turn-in crisp under compression
              toeDeg += THREE.MathUtils.clamp(-compM * 0.9, -0.10, 0.06);
            } else {
              // Phase 3: R33 multi-link rear bump toe-in + mild braking compliance
              toeDeg += THREE.MathUtils.clamp(compM * 2.0, -0.06, 0.16) + footBrake * 0.06;
            }
            const toeRad = (toeDeg * Math.PI) / 180;
            delta += (w.isLeft ? -toeRad : toeRad); // positive toe = toe-in
          }
          st.wheelSteer[i] = delta;
          const cosD = Math.cos(delta);
          const sinD = Math.sin(delta);

          const hubVx = vLat + st.yawRate * w.z;
          const hubVz = vFwd - st.yawRate * w.x;
          const wFwd = hubVz * cosD + hubVx * sinD;
          const wLat = hubVx * cosD - hubVz * sinD;

          const lowSpdPad = Math.max(0, 1.0 - speed / 5.5);
          const vEps = 1.35 + 3.10 * lowSpdPad * lowSpdPad;
          const alpha = -Math.atan2(wLat, Math.hypot(wFwd, vEps));

          // ABS + EBD/CBC with slip ratio, wheel deceleration prediction, normal load, and mass-adaptive hydraulics
          if (!st.prevWheelOmega) st.prevWheelOmega = [st.wheelOmega[0], st.wheelOmega[1], st.wheelOmega[2], st.wheelOmega[3]];
          const wheelAlpha = (st.wheelOmega[i] - st.prevWheelOmega[i]) / Math.max(1e-4, dt);
          const steerAmt = THREE.MathUtils.clamp(Math.abs(st.steerAngle) / 0.26, 0, 1);
          const isInnerWheel = steerAmt > 0.04 && ((st.steerAngle > 0 && w.isLeft) || (st.steerAngle < 0 && !w.isLeft));
          const naturalFBias = cp.carId === 'r33'
            ? 0.58
            : THREE.MathUtils.clamp((cp.lr / Math.max(1.5, cp.wheelbase)) + 0.13, 0.62, 0.72);
          const fBias = isRealMode ? (setup.brakeBiasFrontPct / 100) : naturalFBias;
          let trailScale = 1.0;
          if (isRealMode || inp.absEnabled) {
            // EBD + Cornering Brake Control (CBC): scale rear pressure by dynamic axle load and cornering state
            const rearLoadScale = !w.isFront ? THREE.MathUtils.clamp(Fz[i] / Math.max(350, baseRearFz * 0.96), 0.46, 0.98) : 1.00;
            const innerCbc = isInnerWheel ? 0.93 : 1.0;
            const cbcM = cp.cbcMul !== undefined ? cp.cbcMul : 1.0;
            const cbcScale = (w.isFront ? (1.0 - steerAmt * 0.06) : (1.0 - steerAmt * (isExplicitSlide ? 0.18 : 0.24) * cbcM)) * innerCbc;
            trailScale = rearLoadScale * (inp.absEnabled ? cbcScale : (!w.isFront ? (1.0 - steerAmt * 0.25) : 1.0));
          }
          if (!st.absPressure) st.absPressure = [1, 1, 1, 1];
          let brakeT = footBrake * cp.brakeTorque * (w.isFront ? fBias : (1.0 - fBias)) * trailScale;
          if (st.tcsWheelBrake && st.tcsWheelBrake[i] > 0 && Fz[i] > 1e-3) {
            brakeT += st.tcsWheelBrake[i];
          }
          // Real-car 4-channel adaptive ABS: active above ~7.9 km/h (2.2 m/s) in forward or reverse braking
          const absRefV = Math.abs(wFwd);
          if (inp.absEnabled && footBrake > 0.05 && absRefV > 2.2 && Fz[i] > 1e-3) {
            const wSurfSigned = st.wheelOmega[i] * cp.wheelRadius;
            // Signed braking slip: negative when wheel is slower than ground in direction of travel
            const dirSign = Math.sign(wFwd) || 1;
            const lockRatio = ((wSurfSigned - wFwd) * dirSign) / Math.max(absRefV, 1.5);
            const tCompAbs = ctx.settings.tireCompound;
            const compAbsSlip = tCompAbs === 'semislick' ? -0.105 : (tCompAbs === 'street' ? -0.122 : -0.145);
            const absTM = cp.absTargetMul !== undefined ? cp.absTargetMul : 1.0;
            const absRM = cp.absRateMul !== undefined ? cp.absRateMul : 1.0;
            const baseSlip = (isRealMode ? -setup.absTargetSlip : compAbsSlip) * absTM * (isExplicitSlide ? 1.15 : 1.0);
            const slipYawGuard = (!isSlideHandling && absSlipB > 0.10) ? THREE.MathUtils.clamp((absSlipB - 0.10) * 0.14, 0, 0.035) : 0;
            const targetSlip = w.isFront
              ? Math.min(-0.072, baseSlip + steerAmt * 0.030 + slipYawGuard)
              : Math.min(-0.075, Math.max(-0.115, baseSlip * 0.88) + steerAmt * 0.010 + slipYawGuard);
            const massValveScale = THREE.MathUtils.clamp(1500 / Math.max(650, cp.mass), 1.0, 1.8) * absRM;
            const predictiveDump = (lockRatio < targetSlip * 1.02) && (wheelAlpha * dirSign < -115.0 * massValveScale);
            // 3-phase proportional + predictive hydraulic valve: DUMP / HOLD / BUILD (Sport ABS tuned)
            if (lockRatio < targetSlip - 0.028) {
              const excessLock = (targetSlip - 0.028) - lockRatio;
              st.absActive[i] = true;
              st.absPressure[i] = Math.max(0.30, st.absPressure[i] - (9.5 + excessLock * 68.0) * massValveScale * dt); // DUMP
            } else if (predictiveDump) {
              st.absActive[i] = true;
              st.absPressure[i] = Math.max(0.38, st.absPressure[i] - 6.5 * massValveScale * dt); // PREDICTIVE SOFT-DUMP
            } else if (lockRatio <= targetSlip + 0.022) {
              // HOLD: keep st.absPressure[i] steady in optimal peak-grip slip band
            } else {
              const recMargin = Math.max(0, lockRatio - targetSlip);
              st.absPressure[i] = Math.min(1.0, st.absPressure[i] + (16.5 + recMargin * 24.0) * dt); // BUILD
              if (st.absPressure[i] > 0.96 && lockRatio > targetSlip + 0.035) st.absActive[i] = false;
            }
            // High-speed front-axle yaw-balance cap: reduce single-wheel mask=1/2 pull/oscillation above ~130 km/h
            if (w.isFront && !isRealMode && absRefV > 36.0 && (st.absActive[0] || st.absActive[1])) {
              const frontMinP = Math.min(st.absPressure[0], st.absPressure[1]);
              st.absPressure[i] = Math.min(st.absPressure[i], frontMinP + 0.24);
            }
            // Rear-axle select-low stability: use pre-update rear min to keep RL/RR symmetric each step
            if (!w.isFront && _prevRearAbsOn) {
              st.absPressure[i] = Math.min(st.absPressure[i], _prevRearMinP + 0.18);
            }
            brakeT *= st.absPressure[i];
          } else {
            st.absActive[i] = false;
            st.absPressure[i] = Math.min(1.0, st.absPressure[i] + 14.5 * dt);
          }
          if (!w.isFront && st.ebrakePressure > 0.04) {
            brakeT += cp.ebrakeTorque * st.ebrakePressure;
          }
          // Brake rotor thermal & fade (>760C gradually reduces friction coefficient)
          const bT = st.brakeTemp ? st.brakeTemp[i] : 80;
          const brakeFadeMul = bT > 760 ? Math.max(0.85, 1.0 - (bT - 760) / 1400) : 1.0;
          brakeT *= brakeFadeMul;
          if (st.brakeTemp) {
            const bHeat = brakeT * Math.abs(st.wheelOmega[i]) * 0.00018 * dt;
            const bCool = (st.brakeTemp[i] - 35) * (0.04 + speed * 0.0055) * dt;
            st.brakeTemp[i] = THREE.MathUtils.clamp(st.brakeTemp[i] + bHeat - bCool, 30, 950);
          }

          // Zero-load guard: Fz <= 1e-3 produces zero tire force & zero friction power
          if (!st.wheelLonForce) st.wheelLonForce = [0, 0, 0, 0];
          if (Fz[i] <= 1e-3) {
            Fz[i] = 0;
            st.wheelLatForce[i] = 0;
            st.wheelLonForce[i] = 0;
            const prevOmega = st.wheelOmega[i];
          if (st.prevWheelOmega) st.prevWheelOmega[i] = prevOmega;
            let netFreeT = 0;
            if (brakeT > 0) {
              const brakeDir = Math.abs(prevOmega) > 0.2 ? Math.sign(prevOmega) : Math.sign(wFwd);
              netFreeT -= brakeDir * brakeT;
            }
            const nextO = prevOmega + (netFreeT / I_wheel_eff[i]) * dt;
            wW_free[i] = (brakeT > 0 && prevOmega * nextO <= 0) ? 0 : nextO;

            const coolOut = (st.tireTemp[i] - 34) * (0.045 + speed * 0.0022) * dt;
            st.tireTemp[i] = THREE.MathUtils.clamp(st.tireTemp[i] - coolOut, 30, 130);

            tel.Fz[i] = 0; tel.peakForce[i] = 0;
            tel.FLon[i] = 0; tel.FLat[i] = 0;
            tel.alphaDeg[i] = alpha * 180 / Math.PI;
            tel.kappa[i] = 0; tel.gripPct[i] = 0;
            tel.wheelFrictionPower[i] = 0;
            tel.wheelSlipSpeed[i] = 0;
            continue;
          }

          const loadRatio = Math.max(1e-4, Fz[i] / ratedLoad);
          const isOuter = (st.roll > 0 && !w.isLeft) || (st.roll < 0 && w.isLeft);
          const camberMul = w.isFront
            ? (1.0 + (isOuter ? Math.abs(delta) * 0.18 : -Math.abs(delta) * 0.04) - Math.abs(st.roll) * 0.25)
            : (1.0 - Math.abs(st.roll) * 0.45);
          if (!st.tireCoreTemp) st.tireCoreTemp = [45, 45, 45, 45];
          if (!st.brakeTemp) st.brakeTemp = [60, 60, 60, 60];
          const tEff = st.tireTemp[i] * 0.38 + st.tireCoreTemp[i] * 0.62;
          const tempGripMul = tEff < 72
            ? 0.97 + ((tEff - 30) / 42) * 0.07
            : tEff <= 108
              ? 1.04
              : Math.max(0.92, 1.04 - ((tEff - 108) / 35) * 0.12);
          let realCamberMul = camberMul;
          let pressureMu = 1.0;
          let pressureStiff = 1.0;
          if (isRealMode) {
            if (!st.wheelCamberRad) st.wheelCamberRad = [0, 0, 0, 0];
            const statCamRad = ((w.isFront ? setup.frontCamberDeg : setup.rearCamberDeg) * Math.PI) / 180;
            const compM = st.suspTravel ? (st.suspTravel[i] || 0) : 0; // + = compression
            // Phase 3: R33 multi-link camber gain in bump (-rad/m) combined with body roll inclination & caster
            const bumpCamberGain = w.isFront ? -0.78 : -0.62;
            const rollToGround = w.isLeft ? st.roll : -st.roll; // outer wheel tilts positive relative to ground
            const casterCam = w.isFront ? (isOuter ? -Math.abs(delta) * 0.22 : Math.abs(delta) * 0.08) : 0;
            const dynCamRad = THREE.MathUtils.clamp(statCamRad + compM * bumpCamberGain + rollToGround * 0.82 + casterCam, -0.18, 0.12);
            st.wheelCamberRad[i] = dynCamRad;
            const camOpt = isOuter ? -0.042 : 0.0;
            realCamberMul = THREE.MathUtils.clamp(1.04 - Math.abs(dynCamRad - camOpt) * 0.85, 0.84, 1.06);
            const pNorm = (setup.tirePressureKpa - 220) / 80; // 220 kPa optimal
            pressureMu = THREE.MathUtils.clamp(1.0 - 0.07 * pNorm * pNorm, 0.86, 1.0);
            pressureStiff = THREE.MathUtils.clamp(1.0 + 0.14 * pNorm, 0.82, 1.16);
          }
          const surfMu = st.wheelSurfaceMu ? (st.wheelSurfaceMu[i] || 1.0) : 1.0;
          const isMrCar = (cp.carId === 'cc0' || cp.carId === 'mitsu_i' || cp.carId === 'mitsu_i_cup');
          const slideRearBal = (isExplicitSlide && !w.isFront) ? (drivetrain === 'fwd' ? 0.91 : (isMrCar || drivetrain === 'awd' ? 0.95 : 0.94)) : 1.0;
          const carGripMul = (cp.gripMul !== undefined ? cp.gripMul : 1.0) * (w.isFront ? (cp.frontGripMul !== undefined ? cp.frontGripMul : 1.0) : (cp.rearGripMul !== undefined ? cp.rearGripMul : 1.0) * slideRearBal);
          const mu = tire.D_mu * surfMu * carGripMul * (isRealMode ? setup.tireMuMul * pressureMu : 1.0) * Math.pow(loadRatio, -tire.loadExp) * (w.isFront ? 1.0 : tire.rearGripMul) * realCamberMul * tempGripMul;
          const peakForce = mu * Fz[i];

          const wheelSurfSpeed = st.wheelOmega[i] * cp.wheelRadius;
          const denom = Math.max(Math.abs(wFwd), Math.abs(wheelSurfSpeed), 2.0 + 2.8 * lowSpdPad);
          const kappa = THREE.MathUtils.clamp((wheelSurfSpeed - wFwd) / denom, -1.2, 1.2);

          const stiffScale = isRealMode ? (setup.tireStiffMul * pressureStiff) : 1.0;
          const F_lon_pure = pacejka(kappa, tire.B_lon * stiffScale, tire.C_lon, peakForce, tire.E_lon);
          const absAlpha = Math.abs(alpha);
          const slideU = THREE.MathUtils.clamp((absAlpha - 0.35) / 1.0, 0, 1);
          const slideSmooth = slideU * slideU * (3.0 - 2.0 * slideU);
          const slideFalloff = absAlpha > 0.35 ? (1.0 - 0.20 * slideSmooth) : 1.0;
          const F_lat_pure = pacejka(alpha, tire.B_lat * stiffScale, tire.C_lat, peakForce * slideFalloff, tire.E_lat);

          const lonUtilization = peakForce > 1e-6 ? THREE.MathUtils.clamp(Math.abs(F_lon_pure) / peakForce, 0, 1) : 0;
          let F_lon, F_lat_target;
          if (isRealMode && !isExplicitSlide) {
            // Pacejka G_yk combined-slip model: braking slip softens front turn-in stiffness naturally (prevents snap oversteer)
            // while preserving rear lateral stability under moderate trail-braking
            const sinA = Math.sin(alpha);
            const sigma = Math.hypot(kappa, sinA);
            const bodySlipMag = speed > 3.0 ? Math.abs(Math.atan2(vLat, Math.max(2.0, Math.abs(vFwd)))) : 0;
            const brakeGuardFade = !handBrake ? THREE.MathUtils.clamp((footBrake - 0.04) / 0.18, 0, 1) : 0;
            const brakeYawGuard = brakeGuardFade > 0
              ? THREE.MathUtils.clamp((bodySlipMag - 0.28) / 0.20, 0, 1) * 0.45 * brakeGuardFade
              : 0;
            const g_yk = w.isFront
              ? (1.0 / (1.0 + Math.pow(Math.abs(kappa) / 0.20, 2.0) * 0.10 + brakeYawGuard))
              : (1.0 / (1.0 + Math.pow(Math.abs(kappa) / 0.26, 2.0) * 0.09));
            const F_lat_atten = F_lat_pure * g_yk;
            F_lon = F_lon_pure;
            F_lat_target = F_lat_atten;
            if (sigma > 1e-5 && peakForce > 1e-6) {
              const uMag = Math.hypot(F_lon_pure / peakForce, F_lat_atten / peakForce);
              if (uMag > 1e-6) {
                const ellipScale = uMag > 1.0 ? (1.0 / uMag) : 1.0;
                const F_ell_lon = F_lon_pure * ellipScale;
                const F_ell_lat = F_lat_atten * ellipScale;
                const F_comb_lon = Math.sign(kappa) * peakForce * (Math.abs(kappa) / sigma);
                const F_comb_lat = Math.sign(alpha) * peakForce * (Math.abs(sinA) / sigma);
                const blendComb = THREE.MathUtils.clamp((uMag - 0.88) / 0.45, 0, 1) * 0.18;
                F_lon = F_ell_lon + (F_comb_lon - F_ell_lon) * blendComb;
                F_lat_target = F_ell_lat + (F_comb_lat - F_ell_lat) * blendComb;
              }
            }
          } else if (isSlideHandling) {
            // True isotropic friction circle in Drift Mode / Slide Handling:
            // High lateral slip shares the tire grip budget with longitudinal force, so tires spin up & RPM climbs naturally when sideways!
            const sinA = Math.sin(alpha);
            const sigma = Math.hypot(kappa, sinA);
            const uMag = peakForce > 1e-6 ? Math.hypot(F_lon_pure / peakForce, F_lat_pure / peakForce) : 0;
            const ellipScale = uMag > 1.0 ? (1.0 / uMag) : 1.0;
            F_lon = F_lon_pure * ellipScale;
            F_lat_target = F_lat_pure * ellipScale;
            if (sigma > 1e-4 && uMag > 1.0 && peakForce > 1e-6) {
              const F_comb_lon = Math.sign(kappa) * peakForce * (Math.abs(kappa) / sigma);
              const F_comb_lat = Math.sign(alpha) * peakForce * (Math.abs(sinA) / sigma);
              const blendComb = THREE.MathUtils.clamp((uMag - 1.0) / 0.5, 0, 1) * 0.45;
              F_lon += (F_comb_lon - F_lon) * blendComb;
              F_lat_target += (F_comb_lat - F_lat_target) * blendComb;
            }
          } else {
            const latEllipseBudget = peakForce * Math.sqrt(Math.max(0, 1.0 - lonUtilization * lonUtilization));
            F_lon = Math.sign(F_lon_pure) * Math.min(Math.abs(F_lon_pure), peakForce);
            F_lat_target = Math.sign(F_lat_pure) * Math.min(Math.abs(F_lat_pure), latEllipseBudget);
          }

          if (!w.isFront && st.ebrakePressure > 0.25 && Math.abs(kappa) > 0.45) {
            const vHubMag = Math.hypot(wFwd, wLat);
            if (vHubMag > 0.8) {
              const lockBlend = THREE.MathUtils.clamp((Math.abs(kappa) - 0.45) / 0.45, 0, 1) * st.ebrakePressure;
              const slideForce = peakForce * 0.72;
              const F_lon_slide = -slideForce * (wFwd / vHubMag);
              const F_lat_slide = -slideForce * (wLat / vHubMag);
              F_lon = F_lon + (F_lon_slide - F_lon) * lockBlend;
              F_lat_target = F_lat_target + (F_lat_slide - F_lat_target) * lockBlend;
            }
          }

          const pRelaxNorm = isRealMode ? (((setup.tirePressureKpa || 220) - 220) / 80) : 0;
          const pRelaxScale = isRealMode ? THREE.MathUtils.clamp(1.0 - 0.34 * pRelaxNorm, 0.72, 1.34) : 1.0;
          const lonRelaxLen = 0.12 * pRelaxScale;
          const latRelaxLen = 0.28 * pRelaxScale;
          const lonRelaxRate = Math.min(1, (Math.max(3.5, Math.abs(wFwd)) / lonRelaxLen) * dt);
          st.wheelLonForce[i] += (F_lon - st.wheelLonForce[i]) * lonRelaxRate;
          F_lon = st.wheelLonForce[i];
          const latDropping = Math.abs(F_lat_target) < Math.abs(st.wheelLatForce[i]);
          const relaxRate = Math.min(1, (Math.max(3.0, Math.abs(wFwd)) / latRelaxLen) * (latDropping ? 0.78 : 1.0) * dt);
          st.wheelLatForce[i] += (F_lat_target - st.wheelLatForce[i]) * relaxRate;
          let F_lat = st.wheelLatForce[i];
          const fMag = Math.hypot(F_lon, F_lat);
          if (fMag > peakForce && fMag > 1e-6) {
            const fScale = peakForce / fMag;
            F_lon *= fScale;
            F_lat *= fScale;
            st.wheelLonForce[i] = F_lon;
            st.wheelLatForce[i] = F_lat;
          }

          if (w.isFront) {
            const trail = 0.042 * (1.0 - THREE.MathUtils.clamp(Math.abs(alpha) / 0.35, 0, 0.7));
            st.frontAlignTorque += F_lat * trail;
          }

          // Tire contact-patch slip velocity & dissipated friction power (>= 0)
          const vSlipLon = wheelSurfSpeed - wFwd;
          const vSlipLat = -wLat;
          const pDiss = Math.max(0, F_lon * vSlipLon + F_lat * (-wLat) * -1); // F_lon*vSlipLon - F_lat*wLat (both oppose slip)
          const pDissClean = Math.max(0, F_lon * vSlipLon - F_lat * wLat);
          totalWheelFrictionPower += pDissClean;
          tel.wheelFrictionPower[i] = pDissClean;
          tel.wheelSlipSpeed[i] = Math.hypot(vSlipLon, wLat);
          if (Math.abs(wLat) > (tel.maxLatSlipSpeed || 0)) tel.maxLatSlipSpeed = Math.abs(wLat);
          if (Math.abs(vSlipLon) > (tel.maxLonSlipSpeed || 0)) tel.maxLonSlipSpeed = Math.abs(vSlipLon);

          // Semi-implicit tire reaction integration on wheel i
          const reactionT = F_lon * cp.wheelRadius;
          let netWheelT = -reactionT;
          const prevOmega = st.wheelOmega[i];
          if (brakeT > 0) {
            const brakeDir = Math.abs(prevOmega) > 0.2 ? Math.sign(prevOmega) : Math.sign(wFwd);
            netWheelT -= brakeDir * brakeT;
          }
          const kLong = (cp.wheelRadius * cp.wheelRadius * tire.B_lon * tire.C_lon * peakForce) / denom;
          const kEff = kLong * Math.max(0.15, 1.0 - lonUtilization);
          const Iw = I_wheel_eff[i];
          const dOmega = ((netWheelT / Iw) * dt) / (1 + (dt * kEff) / Iw);
          const nextOmega = prevOmega + dOmega;
          wW_free[i] = (brakeT > 0 && prevOmega * nextOmega <= 0) ? 0 : nextOmega;

          const lowSpdScrubScale = wantReverse
            ? (speed < 10.0 ? 0.35 : 1.0)
            : THREE.MathUtils.clamp((speed - 1.5) / 8.5, 0.18, 1.0);
          const fLocalZ = F_lon * cosD - F_lat * sinD * lowSpdScrubScale;
          const fLocalX = F_lon * sinD + F_lat * cosD;

          sumFz += fLocalZ;
          sumFx += fLocalX;
          sumTorqueY += w.z * fLocalX - w.x * fLocalZ;

          const slipDeg = Math.abs(alpha * 180 / Math.PI);
          avgSlipDeg += slipDeg * 0.25;
          const slipIntensity = THREE.MathUtils.clamp(
            (Math.abs(kappa) * 0.8 + Math.max(0, slipDeg - 8) / 28) * (speed > 2.5 || Math.abs(wheelSurfSpeed) > 6 ? 1 : 0),
            0, 1
          );
          if (slipIntensity > maxWheelSlipIntensity) maxWheelSlipIntensity = slipIntensity;

          const slipWork = (Math.abs(kappa) * 2.2 + Math.min(1.5, Math.abs(alpha) * 2.4)) * (speed > 2.0 ? 1 : 0);
          // Effective tread capacity ~4 kJ/K. The slip-ratio model cannot add more energy than the contact dissipates.
          const dissipatedW = Math.abs(F_lon*(wheelSurfSpeed-wFwd)) + Math.abs(F_lat*wLat);
          const surfHeatIn = Math.min(slipWork*loadRatio*10.5, dissipatedW/4000)*dt;
          const surfToCore = (st.tireTemp[i] - st.tireCoreTemp[i]) * 0.22 * dt;
          // Include convection from the spinning tread even in a slow burnout.
          const airSpeed = Math.max(speed, 0.65*Math.abs(wheelSurfSpeed));
          const surfCool = (st.tireTemp[i] - 34) * (0.065 + airSpeed * 0.0030) * dt;
          st.tireTemp[i] = THREE.MathUtils.clamp(st.tireTemp[i] + surfHeatIn - surfToCore - surfCool, 30, 138);
          const coreCool = (st.tireCoreTemp[i] - 34) * (0.012 + speed * 0.0006) * dt;
          st.tireCoreTemp[i] = THREE.MathUtils.clamp(st.tireCoreTemp[i] + surfToCore * 0.45 - coreCool, 30, 122);

          tel.Fz[i] = Fz[i];
          tel.peakForce[i] = peakForce;
          tel.FLon[i] = F_lon;
          tel.FLat[i] = F_lat;
          tel.alphaDeg[i] = alpha * 180 / Math.PI;
          tel.kappa[i] = kappa;
          tel.gripPct[i] = peakForce > 1e-6 ? Math.min(100, Math.round((Math.hypot(F_lon, F_lat) / peakForce) * 100)) : 0;

          if (ev) {
            const isRearLocked = !w.isFront && st.ebrakePressure > 0.35 && speed > 3.0 && Math.abs(st.wheelOmega[i]) < 2.0;
            if ((isRearLocked && Math.random() < 0.22) || (slipIntensity > 0.38 && Math.random() < 0.11)) {
              const wxWorld = st.x + w.x * cosY + w.z * sinY;
              const wzWorld = st.z - w.x * sinY + w.z * cosY;
              if (true) {
                const wheelSurfaceVel = st.wheelOmega[i] * cp.wheelRadius;
                const spinExcess = Math.max(0, wheelSurfaceVel - vFwd);
                const ejectBack = Math.min(9.0, spinExcess * 0.28 + 1.2);
                const ejectVx = st.vx * 0.34 - sinY * ejectBack;
                const ejectVz = st.vz * 0.34 - cosY * ejectBack;
                if (ev.smokeList) {
                  let slot = ev.smokeList[ev.smokeCount];
                  if (!slot) { slot = {}; ev.smokeList[ev.smokeCount] = slot; }
                  slot.x = wxWorld; slot.y = st.y + 0.14; slot.z = wzWorld;
                  slot.intensity = isRearLocked ? Math.max(0.75, slipIntensity) : slipIntensity;
                  slot.vx = ejectVx; slot.vz = ejectVz; slot.groundY = st.y; slot.temp = st.tireTemp[i];
                  ev.smokeCount++;
                }
              }
            }
            if (isRearLocked || slipIntensity > 0.38) {
              if (ev.skidList) {
                const wxSkid = st.x + w.x * cosY + w.z * sinY;
                const wzSkid = st.z - w.x * sinY + w.z * cosY;
                let sSlot = ev.skidList[ev.skidCount];
                if (!sSlot) { sSlot = {}; ev.skidList[ev.skidCount] = sSlot; }
                sSlot.wheelIdx = i; sSlot.x = wxSkid; sSlot.y = st.y; sSlot.z = wzSkid;
                sSlot.yaw = st.yaw + delta; sSlot.pitch = st.roadPitch; sSlot.roll = st.roadRoll;
                ev.skidCount++;
              }
            } else if (ev.skidResetMask !== undefined) {
              ev.skidResetMask |= (1 << i);
            }
          }
        }

        // 3. Coupled 4-State Impulse Clutch + Reflected Drivetrain Inertia
        const ebrakeDisengage = (inp.ebrakeAutoClutch !== false) && st.ebrakePressure > 0.25;
        const isShiftClutchCut = st.shiftTimer > 0 && (isManualMode || st.shiftDir < 0);
        const atUpshiftBlend = (st.shiftTimer > 0 && !isManualMode && st.shiftDir > 0) ? 0.62 : 1.0;
        const clutchTarget = (inp.clutch || ebrakeDisengage || isShiftClutchCut) ? 0 : atUpshiftBlend;
        st.clutchBlend += (clutchTarget - st.clutchBlend) * Math.min(1, (isRealMode ? 7.5 : 14.0) * dt);

        const idleOmega = (cp.idleRpm * Math.PI) / 30;
        let drivetrainOmega_free = 0;
        let invITransRef = 0;
        for (let i = 0; i < 4; i++) {
          if (driveWeight[i] > 0) {
            drivetrainOmega_free += driveWeight[i] * wW_free[i];
            invITransRef += (driveWeight[i] * driveWeight[i]) / I_wheel_eff[i];
          }
        }
        invITransRef *= absRatio * absRatio;
        const I_trans_ref = invITransRef > 1e-9 ? (1.0 / invITransRef) : 1e6;
        const wIn_free = drivetrainOmega_free * signedTotalRatio;

        let rawClutchEngage = 0;
        let torqueConvMul = 1.0;
        if (!inp.clutch && !isShiftClutchCut && !ebrakeDisengage) {
          if (throttle > 0.02) {
            rawClutchEngage = (isRealMode
              ? THREE.MathUtils.clamp(throttle * 0.32 + speed * 0.14, 0.06, 1.0)
              : THREE.MathUtils.clamp(0.55 + speed * 0.16, 0.55, 1.0)) * st.clutchBlend;
          } else if (Math.abs(wIn_free) > idleOmega * 1.05) {
            rawClutchEngage = THREE.MathUtils.clamp((Math.abs(wIn_free) - idleOmega * 1.05) / (idleOmega * 0.45), 0.0, 1.0) * st.clutchBlend;
          }
          // AT Torque Converter fluid coupling: prevents RPM bog below stall speed and multiplies torque smoothly
          if (!inp.manualTrans && throttle > 0.02) {
            const stallOmega = ((cp.atStallRpm || 2800) * Math.PI) / 30;
            if (Math.abs(wIn_free) < stallOmega && wE_free > Math.abs(wIn_free)) {
              const stallRatio = THREE.MathUtils.clamp(Math.abs(wIn_free) / Math.max(1, stallOmega), 0, 1);
              rawClutchEngage = Math.min(rawClutchEngage, 0.28 + 0.52 * stallRatio);
              torqueConvMul = 1.0 + 0.42 * (1.0 - stallRatio);
            }
          }
        }
        // Hydraulic clutch pedal take-up smoothing (disengages fast, re-engages smoothly to prevent instantaneous crank-speed shock)
        if (st.smoothClutchEngage === undefined) st.smoothClutchEngage = rawClutchEngage;
        const engageRate = rawClutchEngage < st.smoothClutchEngage ? 44.0 : (isDriftMode ? (throttle > 0.35 ? 10.5 : 14.5) : 19.5);
        st.smoothClutchEngage += (rawClutchEngage - st.smoothClutchEngage) * Math.min(1, engageRate * dt);
        const clutchEngage = st.smoothClutchEngage;

        const I_eff = (cp.engineInertia * I_trans_ref) / (cp.engineInertia + I_trans_ref);
        const J_lock = I_eff * (wE_free - wIn_free);
        const maxClutchT = (cp.clutchMaxTorque || 980) * torqueConvMul;
        const J_max = clutchEngage * maxClutchT * dt;

        let J_clutch = 0;
        if (clutchEngage < 0.02) {
          st.clutchState = 'DISENGAGED';
          J_clutch = 0;
        } else if (clutchEngage < 0.98) {
          st.clutchState = 'SLIPPING';
          J_clutch = THREE.MathUtils.clamp(J_lock, -J_max, J_max);
        } else if (Math.abs(J_lock) <= J_max) {
          st.clutchState = 'LOCKED';
          J_clutch = J_lock;
        } else {
          st.clutchState = 'CAPACITY_SLIP';
          J_clutch = Math.sign(J_lock) * J_max * 0.88; // kinetic friction < static friction
        }

        const wE_new = THREE.MathUtils.clamp(
          wE_free - J_clutch / cp.engineInertia,
          (650 * Math.PI) / 30,
          ((cp.redlineRpm + 200) * Math.PI) / 30
        );
        st.rpm = (wE_new * 30) / Math.PI;
        const clutchTorque = J_clutch / dt;
        const transmittedAxleTorque = clutchTorque * torqueConvMul * signedTotalRatio;

        for (let i = 0; i < 4; i++) {
          let wNew = wW_free[i];
          if (driveWeight[i] > 0) {
            wNew += (J_clutch * signedTotalRatio * driveWeight[i]) / I_wheel_eff[i];
          }
          if (ctx.extraWheelTorque && ctx.extraWheelTorque[i]) {
            wNew += (ctx.extraWheelTorque[i] / I_wheel_eff[i]) * dt;
          }
          st.wheelOmega[i] = wNew;
          tel.driveT[i] = driveWeight[i] * transmittedAxleTorque + (ctx.extraWheelTorque ? (ctx.extraWheelTorque[i] || 0) : 0);
        }

        // 4. Mechanical 1.5-Way LSD (Existing unified vs Real separated Front/Rear per-axle torque)
        const lsdBiasTorque = _pLsdBiasTorque; lsdBiasTorque.fill(0);
        const applyAxleLsd = (iL, iR, capLsdT) => {
          const IL = I_wheel_eff[iL], IR = I_wheel_eff[iR];
          const I_lsd_eff = (IL * IR) / (IL + IR);
          const dW = st.wheelOmega[iL] - st.wheelOmega[iR];
          const J_lsd_lock = I_lsd_eff * dW;
          const J_lsd_max = capLsdT * dt;
          let J_lsd = 0;
          if (Math.abs(J_lsd_lock) <= J_lsd_max) J_lsd = J_lsd_lock;
          else J_lsd = Math.sign(J_lsd_lock) * J_lsd_max * 0.90;
          st.wheelOmega[iL] -= J_lsd / IL;
          st.wheelOmega[iR] += J_lsd / IR;
          const tLsd = J_lsd / dt;
          lsdBiasTorque[iL] = -tLsd;
          lsdBiasTorque[iR] =  tLsd;
        };
        const isAccelLsd = clutchTorque > 10 && throttle > 0.05;
        if (isRealMode) {
          // 4a. ATTESA E-TS Wet Multi-Plate Center Transfer Clutch (7 drive / 12 driven plates)
          // Physically transfers torque from faster-spinning rear propeller shaft to front propeller shaft
          if (drivetrain === 'awd' && !handBrake && etsLinePsi > 1) {
            const I_F = I_wheel_eff[0] + I_wheel_eff[1];
            const I_R = I_wheel_eff[2] + I_wheel_eff[3];
            const I_center_eff = (I_F * I_R) / (I_F + I_R);
            const wF_avg = 0.5 * (st.wheelOmega[0] + st.wheelOmega[1]);
            const wR_avg = 0.5 * (st.wheelOmega[2] + st.wheelOmega[3]);
            const dW_center = wR_avg - wF_avg;
            const capCenterT = (etsLinePsi / 250) * 1450 * setup.awdTransferGain * (dW_center >= 0 ? 1.0 : 0.20);
            const J_ets_lock = I_center_eff * dW_center;
            const J_ets_max = capCenterT * dt;
            const J_ets = Math.abs(J_ets_lock) <= J_ets_max ? J_ets_lock : Math.sign(J_ets_lock) * J_ets_max * 0.92;
            // Conserve angular momentum between rear & front axles
            st.wheelOmega[2] -= (0.5 * J_ets) / I_wheel_eff[2];
            st.wheelOmega[3] -= (0.5 * J_ets) / I_wheel_eff[3];
            st.wheelOmega[0] += (0.5 * J_ets) / I_wheel_eff[0];
            st.wheelOmega[1] += (0.5 * J_ets) / I_wheel_eff[1];
          }
          const ramp = isAccelLsd ? setup.lsdAccelRamp : setup.lsdDecelRamp;
          if ((drivetrain === 'rwd' || drivetrain === 'awd') && !handBrake && setup.rearLsdLockPct > 0) {
            const rf = setup.rearLsdLockPct / 100;
            const rAxT = (driveWeight[2] + driveWeight[3]) * transmittedAxleTorque;
            // E-TS PRO Active LSD adds hydraulically modulated rear locking torque under power
            const aLsdAddT = drivetrain === 'awd' ? (etsActiveLsdPsi / 220) * 180 : 0;
            applyAxleLsd(2, 3, rf * setup.lsdPreloadNm + rf * ramp * Math.abs(rAxT) + aLsdAddT);
          }
          if ((drivetrain === 'fwd' || drivetrain === 'awd') && setup.frontLsdLockPct > 0) {
            const ff = setup.frontLsdLockPct / 100;
            const fAxT = (driveWeight[0] + driveWeight[1]) * transmittedAxleTorque;
            applyAxleLsd(0, 1, ff * (setup.lsdPreloadNm * 0.25) + ff * (ramp * (isAccelLsd ? 0.45 : 0.25)) * Math.abs(fAxT));
          }
        } else {
          if (drivetrain === 'awd' && !handBrake) {
            const I_F = I_wheel_eff[0] + I_wheel_eff[1];
            const I_R = I_wheel_eff[2] + I_wheel_eff[3];
            const I_center_eff = (I_F * I_R) / (I_F + I_R);
            const dW_center = 0.5 * (st.wheelOmega[2] + st.wheelOmega[3]) - 0.5 * (st.wheelOmega[0] + st.wheelOmega[1]);
            const J_c = THREE.MathUtils.clamp(I_center_eff * dW_center, -650 * dt, 650 * dt);
            st.wheelOmega[2] -= (0.5 * J_c) / I_wheel_eff[2];
            st.wheelOmega[3] -= (0.5 * J_c) / I_wheel_eff[3];
            st.wheelOmega[0] += (0.5 * J_c) / I_wheel_eff[0];
            st.wheelOmega[1] += (0.5 * J_c) / I_wheel_eff[1];
          }
          const lsdLockPct = inp.lsdLockPct || 0;
          if (lsdLockPct > 0) {
            const lockFrac = lsdLockPct / 100;
            const rampScale = isAccelLsd ? 0.65 : 0.28;
            const capLsdT = lockFrac * 65 + lockFrac * rampScale * Math.abs(transmittedAxleTorque);
            if ((drivetrain === 'rwd' || drivetrain === 'awd') && !handBrake) applyAxleLsd(2, 3, capLsdT);
            if (drivetrain === 'fwd' || drivetrain === 'awd') applyAxleLsd(0, 1, capLsdT);
          }
        }
        for (let i = 0; i < 4; i++) {
          st.wheelOmega[i] = THREE.MathUtils.clamp(st.wheelOmega[i], -95, 320);
          st.wheelSpin[i] += st.wheelOmega[i] * dt;
          tel.lsdBiasTorque[i] = lsdBiasTorque[i];
        }

        // Aerodynamic drag & physical rolling resistance
        const inducedDragAdd = isRealMode ? Math.max(0, (setup.aeroDownforceMul - 1.0) * 0.035) : 0;
        const aeroDragEff = (cp.aeroDrag + inducedDragAdd) * (isRealMode ? setup.aeroDragMul : 1.0) * (wld.slipstreamDragFactor || 1.0);
        const rollRes = cp.rollingRes * cp.mass * 9.81;
        const dragZ = -vFwd * Math.abs(vFwd) * aeroDragEff - Math.sign(vFwd) * Math.min(rollRes, Math.abs(vFwd) * 400);
        const dragX = -vLat * Math.abs(vLat) * aeroDragEff * 0.5;
        sumFz += dragZ;
        sumFx += dragX;

        if (speed < 0.8 && throttle < 0.05 && !wantReverse && (Math.abs(st.roadSlopeSin || 0) < 0.01 || footBrake > 0.05 || handBrake > 0)) {
          st.vx *= 0.85;
          st.vz *= 0.85;
          st.yawRate *= 0.8;
          for (let i = 0; i < 4; i++) st.wheelOmega[i] *= 0.82;
        }

        const az = sumFz / cp.mass;
        const ax = sumFx / cp.mass;
        st.axLocal += (ax - st.axLocal) * Math.min(1, 24 * dt);
        st.azLocal += (az - st.azLocal) * Math.min(1, 24 * dt);

        const worldAx = ax * cosY + az * sinY;
        const worldAz = -ax * sinY + az * cosY;

        st.vx += worldAx * dt;
        st.vz += worldAz * dt;
        st.yawRate += (sumTorqueY / cp.Iz) * dt;
        // Semi-implicit low-speed tire contact-patch stabilization (only below 2.4 m/s so mid-speed drifts never stop abruptly)
        if (speed < 2.4 && !handBrake) {
          const lowSpdRatio = THREE.MathUtils.clamp(1.0 - speed / 2.4, 0, 1);
          const vLatPost = st.vx * cosY - st.vz * sinY;
          const vFwdPost = st.vx * sinY + st.vz * cosY;
          const latDamp = 1.0 / (1.0 + dt * (3.5 + 10.0 * lowSpdRatio) * lowSpdRatio);
          const activeSteerRelief = (Math.abs(st.steerAngle) > 0.04 || throttle > 0.08) ? 0.12 : 1.0;
          const yawDamp = 1.0 / (1.0 + dt * (9.5 + 18.0 * lowSpdRatio) * lowSpdRatio * activeSteerRelief);
          const vLatStab = vLatPost * latDamp;
          st.vx = vFwdPost * sinY + vLatStab * cosY;
          st.vz = vFwdPost * cosY - vLatStab * sinY;
          st.yawRate *= yawDamp;
        }
        // Rolling start: autopilot drives car smoothly during intro/countdown (no freeze)
        const stepX=st.x, stepZ=st.z;
        st.x += st.vx * dt;
        st.z += st.vz * dt;
        if (wld.activeWorld !== 'nring' && wld.activeWorld !== 'wip_circuit') {
          st.yawRate *= Math.pow(0.97, dt * 60 * (isRealMode ? 0.35 : 0.45));
        }
        st.yaw += st.yawRate * dt;

        // Three vehicle circles against static obstacles. Only the port needs a spatial hash.
        const obstacles=wld.activeWorld==='docks'?wld.colliders:wld.activeWorld==='circuit'?tireBarriers:null;
        if (obstacles?.length) {
          const cIdD = cp.carId || 'r33';
          // R33 tyre envelope: half the track plus half the 245 mm section.
          const cRadD = cIdD === 'kei' ? 0.74 : (cIdD === 'r33' ? Math.max(0.89, (cp.trackWidth + .245)/2) : 0.86);
          const cOffD = cIdD === 'kei' ? 0.96 : (cIdD === 'r33' ? 1.44 : 1.32);
          const reach = cRadD + cOffD;
          const COLLIDE_CIRCLES = _pCollideCircles;
          COLLIDE_CIRCLES[0].off = cOffD;  COLLIDE_CIRCLES[0].r = cRadD;
          COLLIDE_CIRCLES[1].off = 0.0;    COLLIDE_CIRCLES[1].r = cRadD;
          COLLIDE_CIRCLES[2].off = -cOffD; COLLIDE_CIRCLES[2].r = cRadD;
          const grid = wld.activeWorld==='docks'?wld.colliderGrid:null;
          const bucket = grid ? grid.get(`${Math.floor(st.x / COLLIDER_CELL)},${Math.floor(st.z / COLLIDER_CELL)}`) : null;
          const count = bucket ? bucket.length : (grid ? 0 : obstacles.length);
          for (let bi = 0; bi < count; bi++) {
            const c = bucket ? bucket[bi] : bi;
            const box = obstacles[c];
            if(wld.activeWorld==='docks' && st.dragLoopKm>0 && box.maxX<435)continue;
            if (st.x + reach < box.minX || st.x - reach > box.maxX || st.z + reach < box.minZ || st.z - reach > box.maxZ) continue;
            let bestPen = 0, bestNx = 0, bestNz = 0, bestOff = 0;
            for (let k = 0; k < 3; k++) {
              const cc = COLLIDE_CIRCLES[k];
              const px = st.x + sinY * cc.off;
              const pz = st.z + cosY * cc.off;
              let nx = 0, nz = 0, pen = 0;
              if (box.hw !== undefined) {
                const dxW = px - box.x, dzW = pz - box.z;
                const lx = dxW * box.cos - dzW * box.sin;
                const lz = dxW * box.sin + dzW * box.cos;
                const clx = THREE.MathUtils.clamp(lx, -box.hw, box.hw);
                const clz = THREE.MathUtils.clamp(lz, -box.hd, box.hd);
                const dlx = lx - clx, dlz = lz - clz;
                const d2 = dlx * dlx + dlz * dlz;
                if (d2 < 1e-9) {
                  const penX = box.hw - Math.abs(lx);
                  const penZ = box.hd - Math.abs(lz);
                  let lnx = 0, lnz = 0;
                  if (penX < penZ) { lnx = lx >= 0 ? 1 : -1; pen = penX + cc.r; }
                  else { lnz = lz >= 0 ? 1 : -1; pen = penZ + cc.r; }
                  nx = lnx * box.cos + lnz * box.sin;
                  nz = -lnx * box.sin + lnz * box.cos;
                } else if (d2 < cc.r * cc.r) {
                  const d = Math.sqrt(d2);
                  const lnx = dlx / d, lnz = dlz / d;
                  nx = lnx * box.cos + lnz * box.sin;
                  nz = -lnx * box.sin + lnz * box.cos;
                  pen = cc.r - d;
                }
              } else {
                const cx = THREE.MathUtils.clamp(px, box.minX, box.maxX);
                const cz = THREE.MathUtils.clamp(pz, box.minZ, box.maxZ);
                const dx = px - cx, dz = pz - cz;
                const d2 = dx * dx + dz * dz;
                if (d2 < 1e-9) {
                  const penLeft = px - box.minX, penRight = box.maxX - px;
                  const penTop = pz - box.minZ, penBot = box.maxZ - pz;
                  const minPen = Math.min(penLeft, penRight, penTop, penBot);
                  if (minPen === penLeft) { nx = -1; nz = 0; }
                  else if (minPen === penRight) { nx = 1; nz = 0; }
                  else if (minPen === penTop) { nx = 0; nz = -1; }
                  else { nx = 0; nz = 1; }
                  pen = minPen + cc.r;
                } else if (d2 < cc.r * cc.r) {
                  const d = Math.sqrt(d2);
                  nx = dx / d; nz = dz / d; pen = cc.r - d;
                }
              }
              if (pen > bestPen) { bestPen = pen; bestNx = nx; bestNz = nz; bestOff = cc.off; }
            }
            if (bestPen > 0) {
              st.x += bestNx * (bestPen + 0.003);
              st.z += bestNz * (bestPen + 0.003);
              const vn = st.vx * bestNx + st.vz * bestNz;
              if (vn < 0) {
                if (ev) ev.impactStrength = Math.max(ev.impactStrength, (-vn) / 14);
                const vtX = st.vx - vn * bestNx;
                const vtZ = st.vz - vn * bestNz;
                const rest = (-vn) > 2.5 ? 0.16 : 0.04;
                const bounce = (-vn) * rest;
                st.vx = vtX * 0.965 + bestNx * bounce;
                st.vz = vtZ * 0.965 + bestNz * bounce;
                if ((-vn) > 1.2) {
                  const torqueArm = (sinY * bestNz - cosY * bestNx) * bestOff;
                  st.yawRate = THREE.MathUtils.clamp(st.yawRate * 0.85 + torqueArm * (-vn) * 0.045, -2.2, 2.2);
                }
              }
            }
          }
        }

        // 4-Corner Oriented Car-Body Guardrail Solver (low-friction tangential glide + corner yaw alignment)
        st.cameraRail = null;
        const resolveTrackGuardrail = (cx, cz, nxU, nzU, latDist, wallLat, bankAngle, wallLOn = true, wallROn = true) => {
          if (!ctx.isAi && wld.activeWorld !== 'wip_circuit' && wld.activeWorld !== 'shuto') {
            st.cameraRail = {cx,cz,nx:nxU,nz:nzU,halfW:wallLat,wallL:wallLOn,wallR:wallROn};
          }
          const cIdG = cp.carId || 'r33';
          const halfW = cIdG === 'kei' ? 0.74 : (cIdG === 'r33' ? 0.89 : 0.86);
          const halfL = cIdG === 'kei' ? 1.70 : (cIdG === 'r33' ? 2.33 : 2.18);
          let worstPen = 0;
          let worstSign = 0;
          let worstCornerZ = 0;
          let worstPenL = 0, worstPenR = 0;
          for (let sx = -1; sx <= 1; sx += 2) {
            for (let sz = -1; sz <= 1; sz += 2) {
              const lx = sx * halfW;
              const lz = sz * halfL;
              const wxOff = lx * cosY + lz * sinY;
              const wzOff = -lx * sinY + lz * cosY;
              const cLat = latDist + wxOff * nxU + wzOff * nzU;
              if (cLat < 0 ? !wallLOn : !wallROn) continue;
              const pen = Math.abs(cLat) - wallLat;
              if (cLat < 0 && pen > worstPenL) worstPenL = pen;
              if (cLat >= 0 && pen > worstPenR) worstPenR = pen;
              if (pen > worstPen) {
                worstPen = pen;
                worstSign = Math.sign(cLat);
                worstCornerZ = lz;
              }
            }
          }
          if (worstPenL > 0 && worstPenR > 0) {
            st.x -= nxU * latDist;
            st.z -= nzU * latDist;
            st.yawRate *= 0.85;
            worstPen = 0;
          }
          if (worstPen > 0) {
            const wNx = nxU * worstSign;
            const wNz = nzU * worstSign;
            st.x -= wNx * (worstPen + 0.003);
            st.z -= wNz * (worstPen + 0.003);
            const vn = st.vx * wNx + st.vz * wNz;
            const fwdDotWall = sinY * wNx + cosY * wNz; // > 0 means nose points INTO wall
            const wallSide = wNx * cosY - wNz * sinY;   // > 0 means wall is on car's +x (left) side
            const awayYawSign = -(Math.sign(wallSide) || 1);
            if (vn > 0) {
              if (ev) ev.impactStrength = Math.max(ev.impactStrength, vn / 14);
              const vtX = st.vx - vn * wNx;
              const vtZ = st.vz - vn * wNz;
              const vtMag = Math.hypot(vtX, vtZ);
              const fricLoss = Math.min(0.003, 0.0005 + 0.002 * (vn / Math.max(5.0, vtMag)));
              const keep = 1.0 - fricLoss;
              // Pure physical restitution: gentle glide at low vn, natural damped bounce on hard crashes (no sudden launch!)
              const rest = vn > 6.0 ? 0.08 : 0.0;
              const bounce = vn * rest;
              st.vx = vtX * keep - wNx * bounce;
              st.vz = vtZ * keep - wNz * bounce;
              if (vn > 3.5 && typeof emitSparks === 'function') {
                emitSparks(st.x + wNx * halfW, st.y + 0.35, st.z + wNz * halfW, Math.min(10, Math.floor(vn * 0.8)), st.vx, st.vz);
              }
              // Align nose smoothly toward wall-parallel without violent spin-out (capped yawRate)
              if (Math.abs(wallSide) > 0.08 && st.yawRate * awayYawSign < 0) {
                st.yawRate *= (1 - Math.min(0.45, 16 * dt));
              }
              if (vn > 1.2 && Math.abs(fwdDotWall) > 0.10 && Math.abs(wallSide) > 0.08) {
                const alignDir = fwdDotWall > 0 ? awayYawSign : -awayYawSign;
                const kick = THREE.MathUtils.clamp(vn * 0.032 * Math.abs(fwdDotWall), 0, 0.35);
                st.yawRate = THREE.MathUtils.clamp(st.yawRate + alignDir * kick * Math.min(1, 20 * dt), -2.2, 2.2);
              }
            }
            // If stuck nose-first or tail-first at low speed and steering/reversing, allow clean pivot & escape
            if (speed < 7.0 && Math.abs(fwdDotWall) > 0.55) {
              st.yawRate = THREE.MathUtils.clamp(st.yawRate * 0.92, -1.8, 1.8);
            }
          }
        };

        st.gradeX = st.gradeZ = 0;
        st.normalY = 1;
        // Touge Mountain Pass Track Bounds, Slope Gravity, Gutter Hook
        if (wld.activeWorld === 'r10' && road.nodes.length) {
          driveR10(st,resolveTrackGuardrail,followRoad,dt);
        } else if ((wld.activeWorld === 'touge' && wld.tougeNodes && wld.tougeNodes.length > 0) ||
                   (wld.activeWorld === 'corkscrew' && wld.corkscrewNodes && wld.corkscrewNodes.length > 0) ||
                   (wld.activeWorld === 'wip_circuit' && wld.wipCircuitNodes && wld.wipCircuitNodes.length > 0)) {
          const isWIP = wld.activeWorld === 'wip_circuit';
          const isCS = wld.activeWorld === 'corkscrew';
          const tNodes = isWIP ? wld.wipCircuitNodes : (isCS ? wld.corkscrewNodes : wld.tougeNodes);
          const Ntot = tNodes.length;
          const N = Ntot - 1;
          const baseIdx = isWIP ? wld.wipCircuitClosestIdx : (isCS ? wld.corkscrewClosestIdx : wld.tougeClosestIdx);
          let bestIdx = baseIdx;
          let bestDistSq = Infinity;
          for (let off = -30; off <= 30; off++) {
            const idx = isCS ? ((baseIdx + off + Ntot) % Ntot) : THREE.MathUtils.clamp(baseIdx + off, 0, N);
            const dx = st.x - tNodes[idx].x;
            const dz = st.z - tNodes[idx].z;
            const d2 = dx * dx + dz * dz;
            if (d2 < bestDistSq) { bestDistSq = d2; bestIdx = idx; }
          }
          if (bestDistSq > 900) {
            for (let idx = 0; idx < Ntot; idx += 4) {
              const dx = st.x - tNodes[idx].x;
              const dz = st.z - tNodes[idx].z;
              const d2 = dx * dx + dz * dz;
              if (d2 < bestDistSq) { bestDistSq = d2; bestIdx = idx; }
            }
          }
          if (isWIP) wld.wipCircuitClosestIdx = bestIdx; else if (isCS) wld.corkscrewClosestIdx = bestIdx; else wld.tougeClosestIdx = bestIdx;
          const nd0 = tNodes[bestIdx];
          const fwdDot = (st.x - nd0.x) * nd0.tx + (st.z - nd0.z) * nd0.tz;
          const idxA = isCS ? ((fwdDot < 0 ? bestIdx - 1 + Ntot : bestIdx) % Ntot) : ((fwdDot < 0 && bestIdx > 0) ? bestIdx - 1 : Math.min(N - 1, bestIdx));
          const idxB = isCS ? ((idxA + 1) % Ntot) : (idxA + 1);
          const segA = tNodes[idxA];
          const segB = tNodes[idxB];
          const seg0 = tNodes[isCS ? ((idxA - 1 + Ntot) % Ntot) : Math.max(0, idxA - 1)];
          const seg3 = tNodes[isCS ? ((idxB + 1) % Ntot) : Math.min(N, idxB + 1)];
          const segDx = segB.x - segA.x;
          const segDz = segB.z - segA.z;
          const segLenSq = segDx * segDx + segDz * segDz || 1;
          const tSeg = THREE.MathUtils.clamp(((st.x - segA.x) * segDx + (st.z - segA.z) * segDz) / segLenSq, 0, 1);
          const t2 = tSeg * tSeg, t3 = t2 * tSeg;

          const cx = segA.x + segDx * tSeg;
          const cz = segA.z + segDz * tSeg;
          const cy = 0.5 * ((2 * segA.y) + (-seg0.y + segB.y) * tSeg + (2 * seg0.y - 5 * segA.y + 4 * segB.y - seg3.y) * t2 + (-seg0.y + 3 * segA.y - 3 * segB.y + seg3.y) * t3);
          const dcyDt = 0.5 * ((-seg0.y + segB.y) + 2 * (2 * seg0.y - 5 * segA.y + 4 * segB.y - seg3.y) * tSeg + 3 * (-seg0.y + 3 * segA.y - 3 * segB.y + seg3.y) * t2);
          const cw = segA.w + (segB.w - segA.w) * tSeg;
          const cbank = 0.5 * ((2 * segA.bank) + (-seg0.bank + segB.bank) * tSeg + (2 * seg0.bank - 5 * segA.bank + 4 * segB.bank - seg3.bank) * t2 + (-seg0.bank + 3 * segA.bank - 3 * segB.bank + seg3.bank) * t3);
          const cnx = segA.nx + (segB.nx - segA.nx) * tSeg;
          const cnz = segA.nz + (segB.nz - segA.nz) * tSeg;
          const nLen = Math.hypot(cnx, cnz) || 1;
          const nxU = cnx / nLen;
          const nzU = cnz / nLen;

          const latDist = (st.x - cx) * nxU + (st.z - cz) * nzU;
          const maxLat = cw * 0.5 + (isCS ? 4.8 : (isWIP ? (segA.tun ? 0.72 : (segA.noGrass ? 0.45 : 3.40)) : 1.02));
          resolveTrackGuardrail(cx, cz, nxU, nzU, latDist, maxLat, cbank);
          if (!isCS && !isWIP && st.cameraRail && bestIdx/Ntot>=.69 && bestIdx/Ntot<=.74) {
            st.cameraRail.isTunnel=true;
            st.cameraRail.y=cy;
            st.cameraRail.roof=5.05;
          }

          if (!isCS && bestIdx <= 1) {
            const backDot = (st.x - tNodes[0].x) * tNodes[0].tx + (st.z - tNodes[0].z) * tNodes[0].tz;
            if (backDot < -6) {
              st.x = tNodes[0].x - tNodes[0].tx * 6;
              st.z = tNodes[0].z - tNodes[0].tz * 6;
              st.vx *= 0.3; st.vz *= 0.3;
            }
          }

          if(!isCS && !isWIP && bestIdx>=N-1) endStop(st,tNodes[N]);
          const inGutter = !isCS && !isWIP && Math.abs(latDist) > cw * 0.5 && Math.abs(latDist) < cw * 0.5 + .65 && Math.abs(cbank) > 0.04 && Math.sign(latDist) === Math.sign(cbank);
          if (inGutter && speed > 6) {
            const hookPull = 6.2;
            st.vx -= hookPull * Math.sign(latDist) * nxU * dt;
            st.vz -= hookPull * Math.sign(latDist) * nzU * dt;
            if (!st.wasInGutter) {
              st.rollVel += Math.sign(latDist) * 0.46;
              st.pitchVel += 0.20;
              if (ev) ev.impactStrength = Math.max(ev.impactStrength, 0.22);
            }
            if (!inp.wheelDragActive && steerInput === 0) {
              st.steerAngle += Math.sign(latDist) * 0.012 * dt * 10;
            }
            st.wasInGutter = true;
          } else {
            st.wasInGutter = false;
          }

          st.trackBank = cbank;
          const bankHalf = (isCS || isWIP)
            ? (cbank * THREE.MathUtils.clamp(latDist, -cw * 0.5 - 5.2, cw * 0.5 + 5.2))
            : (Math.sin(cbank) * THREE.MathUtils.clamp(latDist, -cw * 0.5, cw * 0.5) * 0.65);
          st.y = cy + bankHalf;
          const segLen = Math.sqrt(segLenSq);
          const inRunout=!isCS && !isWIP && bestIdx>=N-1 && along(tNodes[N],st.x,st.z)>0;
          const slope = inRunout ? 0 : dcyDt / segLen;
          if (!isWIP) {
            const cross = isCS ? cbank : Math.sin(cbank)*0.65;
            followRoad(st,segDx/segLen,segDz/segLen,nxU,nzU,slope,cross,dt,18);
          } else {
            st.roadSlopeSin = slope / Math.hypot(1, slope);
            const segTx = segDx / segLen;
            const segTz = segDz / segLen;
            st.vx -= 9.81 * slope * segTx * dt;
            st.vz -= 9.81 * slope * segTz * dt;
            const bankPull = 9.81 * Math.sin(st.trackBank);
            st.vx -= bankPull * nxU * dt;
            st.vz -= bankPull * nzU * dt;

            const dhFwd = slope * (segTx * sinY + segTz * cosY);
            const bankLatSlope = (isCS || isWIP) ? cbank : (Math.sin(cbank) * 0.65);
            const dhLeft = slope * (segTx * cosY - segTz * sinY) + bankLatSlope * (nxU * cosY - nzU * sinY);
            const tgtRoadPitch = -Math.atan(dhFwd);
            const tgtRoadRoll = Math.atan(dhLeft);
            st.roadPitch += (tgtRoadPitch - st.roadPitch) * Math.min(1, 18 * dt);
            st.roadRoll += (tgtRoadRoll - st.roadRoll) * Math.min(1, 18 * dt);
          }

          if (isWIP) {
            tel.tougeSector = segA.name || 'WIP';
            if (bestIdx >= Ntot - 3) {
              const eN = tNodes[Ntot - 1];
              const fwdE = (st.x - eN.x) * eN.tx + (st.z - eN.z) * eN.tz;
              if (fwdE > -1.5) {
                st.x -= eN.tx * (fwdE + 1.5); st.z -= eN.tz * (fwdE + 1.5);
                const vfE = st.vx * eN.tx + st.vz * eN.tz;
                if (vfE > 0) { st.vx -= 1.2 * vfE * eN.tx; st.vz -= 1.2 * vfE * eN.tz; }
              }
            }
          } else if (isCS) {
            const sm = segA.s || 0;
            tel.tougeSector = sm < 480 ? 'Main Straight / T1 Crest' : (sm < 800 ? 'T2 Andretti Hairpin' : (sm < 1260 ? 'Turn 3 - 4' : (sm < 1820 ? 'Turn 5 - 6 Uphill' : (sm < 2140 ? 'Rahal Climb' : (sm < 2360 ? 'T8-8A The Corkscrew -20%' : (sm < 2680 ? 'T9 Rainey Curve' : (sm < 3020 ? 'Turn 10 Bowl' : 'T11 Final Hairpin')))))));
            const csCp = st.corkscrewCp || 0;
            if (csCp === 0 && sm >= 1000 && sm <= 1500) st.corkscrewCp = 1;
            else if (csCp === 1 && sm >= 2200 && sm <= 2700) st.corkscrewCp = 2;
            if (st.corkscrewCp === 2 && st.nurbLastIdx > Ntot * 0.85 && bestIdx < Ntot * 0.15 && vFwd > 1.0) {
              const lapSec = (nowMs - st.nurbStartTime) / 1000;
              if (lapSec > 30) {
                if (!st.nurbBestLap || lapSec < st.nurbBestLap) {
                  st.nurbBestLap = lapSec;
                  const mins = Math.floor(lapSec / 60);
                  const secs = (lapSec % 60).toFixed(2).padStart(5, '0');
                  tel.circuitBestText = `BEST ${mins}:${secs}`;
                  if (!ctx.overrideFz) UmouSettings.saveBestLap(wld.activeWorld, cp.carId || 'r33', lapSec);
                }
                st.nurbStartTime = nowMs;
                st.corkscrewCp = 0;
              }
            }
            st.nurbLastIdx = bestIdx;
          } else {
            tel.tougeSector = nd0.name;
          }
          tel.tougeAlt = Math.round(cy);
          tel.tougeSlope = slope;
        } else if (wld.activeWorld === 'nring' && wld.nringNodes && wld.nringNodes.length > 0) {
          // Nordschleife: closed 20.75 km loop, Catmull-Rom elevation, cross-section (crown/superelevation/bowl), 4-corner OBB armco walls
          const rNodes = wld.nringNodes;
          const N = rNodes.length;
          const RW = (i) => rNodes[((i % N) + N) % N];
          let bestIdx = wld.nringClosestIdx;
          let bestDistSq = Infinity;
          for (let off = -30; off <= 30; off++) {
            const idx = ((wld.nringClosestIdx + off) % N + N) % N;
            const dx = st.x - rNodes[idx].x;
            const dz = st.z - rNodes[idx].z;
            const d2 = dx * dx + dz * dz;
            if (d2 < bestDistSq) { bestDistSq = d2; bestIdx = idx; }
          }
          if (bestDistSq > 900) { // lost track (teleport etc.) -> global search
            for (let idx = 0; idx < N; idx += 4) {
              const dx = st.x - rNodes[idx].x, dz = st.z - rNodes[idx].z, d2 = dx * dx + dz * dz;
              if (d2 < bestDistSq) { bestDistSq = d2; bestIdx = idx; }
            }
          }
          wld.nringClosestIdx = bestIdx;
          const nd0 = rNodes[bestIdx];
          const fwdDot = (st.x - nd0.x) * nd0.tx + (st.z - nd0.z) * nd0.tz;
          const iA = fwdDot >= 0 ? bestIdx : bestIdx - 1;
          const segA = RW(iA), segB = RW(iA + 1), seg0 = RW(iA - 1), seg3 = RW(iA + 2);
          const segDx = segB.x - segA.x;
          const segDz = segB.z - segA.z;
          const segLenSq = segDx * segDx + segDz * segDz || 1;
          const tSeg = THREE.MathUtils.clamp(((st.x - segA.x) * segDx + (st.z - segA.z) * segDz) / segLenSq, 0, 1);
          const t2 = tSeg * tSeg, t3 = t2 * tSeg;
          const cx = segA.x + segDx * tSeg;
          const cz = segA.z + segDz * tSeg;
          const cy = 0.5 * ((2 * segA.y) + (-seg0.y + segB.y) * tSeg + (2 * seg0.y - 5 * segA.y + 4 * segB.y - seg3.y) * t2 + (-seg0.y + 3 * segA.y - 3 * segB.y + seg3.y) * t3);
          const dcyDt = 0.5 * ((-seg0.y + segB.y) + 2 * (2 * seg0.y - 5 * segA.y + 4 * segB.y - seg3.y) * tSeg + 3 * (-seg0.y + 3 * segA.y - 3 * segB.y + seg3.y) * t2);
          const cw = segA.w + (segB.w - segA.w) * tSeg;
          const xs = { // interpolated cross-section at the car
            w: cw,
            e: segA.e + (segB.e - segA.e) * tSeg,
            crown: segA.crown + (segB.crown - segA.crown) * tSeg,
            bowl: segA.bowl + (segB.bowl - segA.bowl) * tSeg
          };
          const ckap = segA.kap + (segB.kap - segA.kap) * tSeg;
          const cnx = segA.nx + (segB.nx - segA.nx) * tSeg;
          const cnz = segA.nz + (segB.nz - segA.nz) * tSeg;
          const nLen = Math.hypot(cnx, cnz) || 1;
          const nxU = cnx / nLen;
          const nzU = cnz / nLen;

          const latDist = (st.x - cx) * nxU + (st.z - cz) * nzU;
          // cross-section: crown / superelevation / bowl; slope sampled across the track width of the car (~1.5 m)
          const latSlope = (nringCrossSlope(xs, latDist - 0.75) + nringCrossSlope(xs, latDist + 0.75)) * 0.5;
          st.trackBank = Math.atan(latSlope);
          const maxLat = wld.isShutoRace ? Math.max(1.2, cw * 0.5 - 0.10) : (cw*.5 + (segA.railOffset??2.4)*(1-tSeg) + (segB.railOffset??2.4)*tSeg); // Shuto wall vs Bridge parapet vs Armco
          resolveTrackGuardrail(cx, cz, nxU, nzU, latDist, maxLat, st.trackBank);
          const onGrass = Math.abs(latDist) > cw * 0.5 + 1.0; // past the kerb strip
          if (onGrass && speed > 3) {
            st.vx *= (1 - 0.12 * dt);
            st.vz *= (1 - 0.12 * dt);
            st.rollVel += Math.sin(st.simTime * 70) * 0.25 * dt * 18;
            st.pitchVel += Math.cos(st.simTime * 95) * 0.18 * dt * 18;
          }

          // Karussell: inside concrete bowl -> extra centripetal support ("hook")
          const inBowl = (segA.karu || segB.karu) && Math.sign(latDist) === Math.sign(xs.bowl) && Math.abs(latDist) > cw * 0.08 && Math.abs(latDist) < cw * 0.5;
          if (inBowl && speed > 5) {
            const centre = Math.sign(latDist); // curve centre is on the low (inside) side
            const pull = Math.min(speed * speed * Math.abs(ckap), 7.5) * 0.3; // extra normal load of the dish (gravity part comes from the slope below)
            st.vx += pull * centre * nxU * dt;
            st.vz += pull * centre * nzU * dt;
            if (!st.wasInGutter) {
              st.rollVel += centre * 0.40;
              st.pitchVel += 0.18;
              if (ev) ev.impactStrength = Math.max(ev.impactStrength, 0.2);
            }
            st.wasInGutter = true;
          } else {
            st.wasInGutter = false;
          }

          const shoulder = THREE.MathUtils.clamp((Math.abs(latDist)-cw*.5)/2.4,0,1);
          const rawGroundY = cy + nringCross(xs, latDist) - .18*shoulder;
          if (st.prevRoadYValid && st.nringRoadY !== undefined && speed > 30 && Math.abs(rawGroundY - st.nringRoadY) < 0.25) {
            st.nringRoadY += (rawGroundY - st.nringRoadY) * Math.min(1, 110 * dt);
          } else {
            st.nringRoadY = rawGroundY;
          }
          st.y = st.nringRoadY;
          st._nringCx = cx; st._nringCz = cz;
          st._nringNx = nxU; st._nringNz = nzU;
          st._nringXs = xs;
          st._nringKerb = (tSeg < 0.5 ? segA.kerb : segB.kerb) || 0;
          st._nringDist = segA.dist + (segB.dist - segA.dist) * tSeg;
          const segLen = Math.sqrt(segLenSq);
          const slope = dcyDt / segLen;
          followRoad(st,segDx/segLen,segDz/segLen,nxU,nzU,slope,latSlope,dt,12);

          tel.nringSector = nd0.name;
          tel.nringAlt = Math.round(cy + (wld.nringYBase || 0));
          tel.nringSlope = slope;
          tel.nringKm = nd0.dist / 1000;
          tel.nringInBowl = inBowl && speed > 5;

          // Lap timing: T13 -> T13, only counted when the car has travelled the loop forwards
          if (!ctx.isAi) {
            const lapSec = (nowMs - st.nurbStartTime) / 1000;
            const crossedLine = st.nurbLastIdx > N * 0.95 && bestIdx < N * 0.05;
            if (crossedLine && lapSec <= 60) st.nurbStartTime = nowMs; // standing start: clock begins at the T13 line
            if (crossedLine && lapSec > 60) {
              if (!st.nurbBestLap || lapSec < st.nurbBestLap) {
                if (currentLapNodeTimes) navigationState.bestLapNodeTimes = new Float32Array(currentLapNodeTimes);
                if (currentLapGhostSamples && currentLapGhostSamples.length > 10) navigationState.bestLapGhostSamples = currentLapGhostSamples.slice();
              }
              navigationState.currentLapGhostSamples = [];
              if (currentLapNodeTimes) currentLapNodeTimes.fill(0);
              const mins = Math.floor(lapSec / 60);
              const secs = (lapSec % 60).toFixed(2).padStart(5, '0');
              tel.nringLastText = `LAST ${mins}:${secs}`;
              if (!st.nringBestSec || lapSec < st.nringBestSec) {
                st.nringBestSec = lapSec;
                st.nurbBestLap = lapSec;
                tel.nringBestText = `BEST ${mins}:${secs}`;
                if (!ctx.overrideFz) UmouSettings.saveBestLap('nring', cp.carId || 'r33', lapSec);
              }
              st.nurbStartTime = nowMs;
            }
          }
          st.nurbLastIdx = bestIdx;
        } else if (wld.activeWorld === 'custom' && wld.customNodes && wld.customNodes.length > 0) {
          const cNodes = wld.customNodes;
          const N = cNodes.length;
          const baseIdx = wld.customClosestIdx || 0;
          let bestIdx = baseIdx;
          let bestDistSq = Infinity;
          for (let off = -45; off <= 45; off++) {
            const idx = customClosed ? (((baseIdx + off) % N + N) % N) : Math.max(0, Math.min(N - 1, baseIdx + off));
            const dx = st.x - cNodes[idx].x, dz = st.z - cNodes[idx].z, d2 = dx * dx + dz * dz;
            if (d2 < bestDistSq) { bestDistSq = d2; bestIdx = idx; }
          }
          if (bestDistSq > 900) {
            for (let idx = 0; idx < N; idx += 4) {
              const dx = st.x - cNodes[idx].x, dz = st.z - cNodes[idx].z, d2 = dx * dx + dz * dz;
              if (d2 < bestDistSq) { bestDistSq = d2; bestIdx = idx; }
            }
          }
          wld.customClosestIdx = bestIdx;
          const nd0 = cNodes[bestIdx];
          const fwdDot = (st.x - nd0.x) * nd0.tx + (st.z - nd0.z) * nd0.tz;
          const iA = fwdDot >= 0 ? (customClosed ? bestIdx : Math.min(N-2,bestIdx)) : (customClosed ? (bestIdx - 1 + N) % N : Math.max(0, bestIdx - 1));
          if(!customClosed && bestIdx>=N-2){
            const last=cNodes[N-1];
            if(!st.customFinishAt && crosses(last,stepX,stepZ,st)) st.customFinishAt=nowMs;
            endStop(st,last);
          }
          const iB = customClosed ? (iA + 1) % N : Math.min(N - 1, iA + 1);
          const segA = cNodes[iA], segB = cNodes[iB];
          const segDx = segB.x - segA.x, segDz = segB.z - segA.z;
          const segLenSq = segDx * segDx + segDz * segDz || 1;
          const tSeg = THREE.MathUtils.clamp(((st.x - segA.x) * segDx + (st.z - segA.z) * segDz) / segLenSq, 0, 1);
          const cx = segA.x + segDx * tSeg, cz = segA.z + segDz * tSeg;
          const cy = segA.y + (segB.y - segA.y) * tSeg;
          const cw = segA.w;
          const cbank = segA.bank + (segB.bank - segA.bank) * tSeg;
          const cnx = segA.nx + (segB.nx - segA.nx) * tSeg;
          const cnz = segA.nz + (segB.nz - segA.nz) * tSeg;
          const nLen = Math.hypot(cnx, cnz) || 1;
          const nxU = cnx / nLen, nzU = cnz / nLen;
          const latDist = (st.x - cx) * nxU + (st.z - cz) * nzU;
          resolveTrackGuardrail(cx, cz, nxU, nzU, latDist, cw * 0.5 + 2.35, cbank);
          st.trackBank = cbank;
          st.y = cy + Math.sin(cbank) * THREE.MathUtils.clamp(latDist, -cw * 0.5, cw * 0.5) * 0.85;
          const segLen = Math.sqrt(segLenSq);
          const dySeg = segB.y - segA.y;
          const inRunout=!customClosed && bestIdx>=N-2 && along(cNodes[N-1],st.x,st.z)>0;
          const slope = inRunout ? 0 : dySeg / segLen;
          followRoad(st,segDx/segLen,segDz/segLen,nxU,nzU,slope,Math.sin(cbank)*0.85,dt,18);
        } else if (wld.activeWorld === 'bayline' && typeof baylineNodes !== 'undefined' && baylineNodes.length > 0) {
          const lot = BAYLINE_DATA.paLot;
          const lotY = lot.y || 2.5;
          const inPaLot = st.x >= lot.xMin - 4 && st.x <= lot.xMax + 4 && st.z >= lot.zMin - 2 && st.z <= lot.zMax + 4 && Math.abs(st.y - lotY) < 4.5;
          if (inPaLot && baylineActiveRamp < 0) {
            st.y = lotY; st.trackBank = 0; st.roadPitch = 0; st.roadRoll = 0; st.roadSlopeSin = 0;
            const inGateZ = st.z >= 190.2 && st.z <= 197.8;
            const cExtX = Math.abs(sinY) * 2.25 + Math.abs(cosY) * 0.90;
            const cExtZ = Math.abs(cosY) * 2.25 + Math.abs(sinY) * 0.90;
            if (!inGateZ) {
              if (st.x - cExtX < lot.xMin + 0.4) { st.x = lot.xMin + 0.4 + cExtX; if (st.vx < 0) st.vx *= -0.18; }
              if (st.x + cExtX > lot.xMax - 0.4) { st.x = lot.xMax - 0.4 - cExtX; if (st.vx > 0) st.vx *= -0.18; }
            }
            if (st.z - cExtZ < lot.zMin + 0.4) { st.z = lot.zMin + 0.4 + cExtZ; if (st.vz < 0) st.vz *= -0.18; }
            if (st.z + cExtZ > lot.zMax - 0.4) { st.z = lot.zMax - 0.4 - cExtZ; if (st.vz > 0) st.vz *= -0.18; }
            const paBoxCols = baylineWorldGroup.userData.paBoxCols || [];
            for (let bi = 0; bi < paBoxCols.length; bi++) {
              const bx = paBoxCols[bi];
              const dxB = st.x - bx.x, dzB = st.z - bx.z;
              const hx = bx.hw + cExtX, hz = bx.hd + cExtZ;
              if (Math.abs(dxB) < hx && Math.abs(dzB) < hz) {
                const ox = hx - Math.abs(dxB), oz = hz - Math.abs(dzB);
                if (ox < oz) {
                  st.x += dxB >= 0 ? ox : -ox;
                  if ((dxB >= 0 && st.vx < 0) || (dxB < 0 && st.vx > 0)) st.vx *= -0.22;
                } else {
                  st.z += dzB >= 0 ? oz : -oz;
                  if ((dzB >= 0 && st.vz < 0) || (dzB < 0 && st.vz > 0)) st.vz *= -0.22;
                }
              }
            }
            const paCylCols = baylineWorldGroup.userData.paCylCols || [];
            for (let ci = 0; ci < paCylCols.length; ci++) {
              const cc = paCylCols[ci];
              if (Math.abs(st.y - cc.y) > 3.5) continue;
              const dxC = st.x - cc.x, dzC = st.z - cc.z, minR = cc.r + 1.0;
              const d2C = dxC * dxC + dzC * dzC;
              if (d2C < minR * minR && d2C > 1e-6) {
                const dC = Math.sqrt(d2C), nxC = dxC / dC, nzC = dzC / dC;
                st.x = cc.x + nxC * minR; st.z = cc.z + nzC * minR;
                const vn = st.vx * nxC + st.vz * nzC;
                if (vn < 0) { st.vx -= 1.25 * vn * nxC; st.vz -= 1.25 * vn * nzC; }
              }
            }
            // Enter merge ramp smoothly when exiting PA gate on the east side
            if (st.x > lot.xMax - 1.5 && inGateZ && baylineRampNodes[1]) {
              baylineState.baylineActiveRamp = 1;
              baylineState.baylineRampNodeIdx = 0;
            }
            tel.circuitSector = '大黒PA';
          } else {
            // Sequential ramp tracking (only search local +-18 window along active ramp so overpasses never snap!)
            let bestRamp = null, bestRampD2 = 144.0;
            if (baylineActiveRamp >= 0 && baylineRampNodes[baylineActiveRamp]) {
              const rArr = baylineRampNodes[baylineActiveRamp];
              const lo = Math.max(0, baylineRampNodeIdx - 18), hi = Math.min(rArr.length - 1, baylineRampNodeIdx + 18);
              let bi = baylineRampNodeIdx, bd2 = Infinity;
              for (let ri = lo; ri <= hi; ri++) {
                const dx = st.x - rArr[ri].x, dz = st.z - rArr[ri].z, dy = st.y - rArr[ri].y;
                const d2 = dx * dx + dz * dz + dy * dy * 4.0;
                if (d2 < bd2) { bd2 = d2; bi = ri; }
              }
              baylineState.baylineRampNodeIdx = bi;
              bestRamp = { arr: rArr, idx: bi };
              bestRampD2 = bd2;
              if (baylineActiveRamp === 1 && bi <= 2 && st.x < lot.xMax - 2.0) { baylineState.baylineActiveRamp = -1; bestRamp = null; }
              else if (baylineActiveRamp === 0 && st.x >= lot.xMin + 1.0) { baylineState.baylineActiveRamp = -1; bestRamp = null; }
              else if (bi >= rArr.length - 4 && baylineActiveRamp === 1) {
                const dMainEnd = Math.hypot(st.x - (-185), st.z - 5.8);
                if (dMainEnd < 16.0) { baylineState.baylineActiveRamp = -1; bestRamp = null; }
              }
            } else {
              // Check gore crash cushion colliders on mainline
              const paCylColsMain = baylineWorldGroup.userData.paCylCols || [];
              for (let ci = 3; ci < paCylColsMain.length; ci++) {
                const cc = paCylColsMain[ci];
                if (Math.abs(st.y - cc.y) > 3.5) continue;
                const dxC = st.x - cc.x, dzC = st.z - cc.z, minR = cc.r + 1.05;
                const d2C = dxC * dxC + dzC * dzC;
                if (d2C < minR * minR && d2C > 1e-6) {
                  const dC = Math.sqrt(d2C), nxC = dxC / dC, nzC = dzC / dC;
                  st.x = cc.x + nxC * minR; st.z = cc.z + nzC * minR;
                  const vn = st.vx * nxC + st.vz * nzC;
                  if (vn < 0) { st.vx -= 1.28 * vn * nxC; st.vz -= 1.28 * vn * nzC; }
                }
              }
              // Enter PA exit ramp (index 0) cleanly when steering into right diverge lane (z > 3.8)
              if (st.z > 3.8 && st.x > -1475 && st.x < -1270 && Math.abs(st.y - 14.5) < 5.0 && baylineRampNodes[0]) {
                const rArr = baylineRampNodes[0];
                for (let ri = 1; ri < Math.min(60, rArr.length); ri++) {
                  const dx = st.x - rArr[ri].x, dz = st.z - rArr[ri].z, dy = st.y - rArr[ri].y;
                  const d2 = dx * dx + dz * dz + dy * dy * 5.0;
                  if (d2 < 85.0 && d2 < bestRampD2) {
                    bestRampD2 = d2;
                    bestRamp = { arr: rArr, idx: ri };
                    baylineState.baylineActiveRamp = 0;
                    baylineState.baylineRampNodeIdx = ri;
                  }
                }
              }
            }
            const N = baylineNodes.length;
            const baseIdx = baylineClosestIdx || 0;
            let bestIdx = baseIdx, bestMainD2 = Infinity;
            for (let off = -65; off <= 65; off++) {
              const idx = (baseIdx + off + N) % N;
              const dx = st.x - baylineNodes[idx].x, dz = st.z - baylineNodes[idx].z, dy = st.y - baylineNodes[idx].y;
              const d2 = dx * dx + dz * dz + dy * dy * 4.0;
              if (d2 < bestMainD2) { bestMainD2 = d2; bestIdx = idx; }
            }
            if (bestMainD2 > 1200) {
              for (let idx = 0; idx < N; idx += 6) {
                const dx = st.x - baylineNodes[idx].x, dz = st.z - baylineNodes[idx].z, dy = st.y - baylineNodes[idx].y;
                const d2 = dx * dx + dz * dz + dy * dy * 4.0;
                if (d2 < bestMainD2) { bestMainD2 = d2; bestIdx = idx; }
              }
            }
            baylineState.baylineClosestIdx = bestIdx;
            if (bestRamp) {
              const rArr = bestRamp.arr, ri = bestRamp.idx;
              const nd0 = rArr[ri];
              const fwdDot = (st.x - nd0.x) * nd0.tx + (st.z - nd0.z) * nd0.tz;
              const iA = fwdDot >= 0 ? Math.min(rArr.length - 2, ri) : Math.max(0, ri - 1);
              const segA = rArr[iA], segB = rArr[iA + 1];
              const segDx = segB.x - segA.x, segDz = segB.z - segA.z;
              const segLenSq = segDx * segDx + segDz * segDz || 1;
              const tSeg = THREE.MathUtils.clamp(((st.x - segA.x) * segDx + (st.z - segA.z) * segDz) / segLenSq, 0, 1);
              const cx = segA.x + segDx * tSeg, cz = segA.z + segDz * tSeg;
              const cy = segA.y + (segB.y - segA.y) * tSeg;
              const nxU = segA.nx + (segB.nx - segA.nx) * tSeg, nzU = segA.nz + (segB.nz - segA.nz) * tSeg;
              const nLen = Math.hypot(nxU, nzU) || 1;
              const latDist = (st.x - cx) * (nxU / nLen) + (st.z - cz) * (nzU / nLen);
              const atEnd = ri < 4 || ri > rArr.length - 5;
              const skipLeft = ((baylineActiveRamp === 0 && cx < -1398) || (baylineActiveRamp === 1 && cx > -232)) && latDist < 0;
              const skipGate = (baylineActiveRamp === 0 && ri > rArr.length - 4) || (baylineActiveRamp === 1 && ri < 3);
              if (!skipGate && !skipLeft) {
                resolveTrackGuardrail(cx, cz, nxU / nLen, nzU / nLen, latDist, segA.w * 0.5 + 0.08, 0);
              }
              const segLen = Math.sqrt(segLenSq);
              const rSlope = (segB.y - segA.y) / segLen;
              st.y = cy;
              st.trackBank = 0;
              followRoad(st,segDx/segLen,segDz/segLen,0,0,rSlope,0,dt,14);
              tel.circuitSector = segA.name;
            } else {
              const nd0 = baylineNodes[bestIdx];
              const fwdDot = (st.x - nd0.x) * nd0.tx + (st.z - nd0.z) * nd0.tz;
              const iA = fwdDot >= 0 ? bestIdx : (bestIdx - 1 + N) % N;
              const segA = baylineNodes[iA], segB = baylineNodes[(iA + 1) % N];
              const seg0 = baylineNodes[(iA - 1 + N) % N], seg3 = baylineNodes[(iA + 2) % N];
              const segDx = segB.x - segA.x, segDz = segB.z - segA.z;
              const segLenSq = segDx * segDx + segDz * segDz || 1;
              const tSeg = THREE.MathUtils.clamp(((st.x - segA.x) * segDx + (st.z - segA.z) * segDz) / segLenSq, 0, 1);
              const t2 = tSeg * tSeg, t3 = t2 * tSeg;
              const cx = segA.x + segDx * tSeg, cz = segA.z + segDz * tSeg;
              const cy = segA.y + (segB.y - segA.y) * tSeg;
              const dcyDt = segB.y - segA.y;
              const cbank = segA.bank + (segB.bank - segA.bank) * tSeg;
              const cnx = segA.nx + (segB.nx - segA.nx) * tSeg, cnz = segA.nz + (segB.nz - segA.nz) * tSeg;
              const nLen = Math.hypot(cnx, cnz) || 1;
              const nxU = cnx / nLen, nzU = cnz / nLen;
              const latDist = (st.x - cx) * nxU + (st.z - cz) * nzU;
              const isExitJunc = (cx > -1462 && cx < -1399) && Math.abs(cz) < 18 && latDist > 0;
              const isMergeJunc = (cx > -232 && cx < -183) && Math.abs(cz) < 18 && latDist > 0;
              if (!isExitJunc && !isMergeJunc) {
                resolveTrackGuardrail(cx, cz, nxU, nzU, latDist, segA.w * 0.5 + 0.08, cbank);
              } else {
                // Enforce the connecting ramp's outer right guardrail so there is zero unguarded gap into the sea
                const jRamp = baylineRampNodes[isExitJunc ? 0 : 1];
                if (jRamp && jRamp.length >= 2) {
                  let bestRi = 0, bestRd2 = Infinity;
                  const rLo = isExitJunc ? 0 : Math.max(0, jRamp.length - 16);
                  const rHi = isExitJunc ? Math.min(jRamp.length - 1, 16) : jRamp.length - 1;
                  for (let ri = rLo; ri <= rHi; ri++) {
                    const dxR = st.x - jRamp[ri].x, dzR = st.z - jRamp[ri].z;
                    const d2R = dxR * dxR + dzR * dzR;
                    if (d2R < bestRd2) { bestRd2 = d2R; bestRi = ri; }
                  }
                  const rNd = jRamp[bestRi];
                  const rFwd = (st.x - rNd.x) * rNd.tx + (st.z - rNd.z) * rNd.tz;
                  const rIa = rFwd >= 0 ? Math.min(jRamp.length - 2, bestRi) : Math.max(0, bestRi - 1);
                  const rA = jRamp[rIa], rB = jRamp[rIa + 1];
                  const rDx = rB.x - rA.x, rDz = rB.z - rA.z;
                  const rLenSq = rDx * rDx + rDz * rDz || 1;
                  const rT = THREE.MathUtils.clamp(((st.x - rA.x) * rDx + (st.z - rA.z) * rDz) / rLenSq, 0, 1);
                  const rCx = rA.x + rDx * rT, rCz = rA.z + rDz * rT;
                  const rNx = rA.nx + (rB.nx - rA.nx) * rT, rNz = rA.nz + (rB.nz - rA.nz) * rT;
                  const rNLen = Math.hypot(rNx, rNz) || 1;
                  const rNxU = rNx / rNLen, rNzU = rNz / rNLen;
                  const rLat = (st.x - rCx) * rNxU + (st.z - rCz) * rNzU;
                  if (rLat > 0) {
                    resolveTrackGuardrail(rCx, rCz, rNxU, rNzU, rLat, rA.w * 0.5 + 0.08, 0);
                  }
                } else {
                  resolveTrackGuardrail(cx, cz, nxU, nzU, latDist, segA.w * 0.5 + 0.08, cbank);
                }
              }
              st.trackBank = cbank;
              st.y = cy + Math.sin(cbank) * THREE.MathUtils.clamp(latDist, -segA.w * 0.5, segA.w * 0.5);
              const segLen = Math.sqrt(segLenSq);
              const slope = dcyDt / segLen;
              followRoad(st,segDx/segLen,segDz/segLen,nxU,nzU,slope,Math.sin(cbank),dt,12);
              tel.circuitSector = nd0.name;
              const lapSec = (nowMs - st.nurbStartTime) / 1000;
              if (st.nurbLastIdx > N * 0.90 && bestIdx < N * 0.10 && lapSec > 20) {
                if (!st.bestLapSec || lapSec < st.bestLapSec) {
                  st.bestLapSec = lapSec;
                  const mins = Math.floor(lapSec / 60);
                  const secs = (lapSec % 60).toFixed(2).padStart(5, '0');
                  tel.circuitBestText = `BEST ${mins}:${secs}`;
                  if (!ctx.overrideFz) UmouSettings.saveBestLap(wld.activeWorld, cp.carId || 'r33', lapSec);
                }
                st.nurbStartTime = nowMs;
              }
              st.nurbLastIdx = bestIdx;
            }
          }
        } else if (wld.activeWorld === 'shuto' && typeof shutoRoadObj !== 'undefined' && shutoRoadObj) {
          const q = shutoRoadObj.query(st.x, st.z, shutoQueryHint, st.y);
          if (q) {
            shutoState.shutoQueryHint = q;
            const ndArr = shutoRoadObj.nodes[q.seg] || shutoNodes;
            const N = ndArr.length;
            const isClosed = (q.seg === 'main' || q.seg === 'main_in' || q.seg === 'oval_pa');
            const nd0 = ndArr[q.i];
            const fwdDot = (st.x - nd0.x) * nd0.tx + (st.z - nd0.z) * nd0.tz;
            let iA = fwdDot >= 0 ? q.i : (isClosed ? (q.i - 1 + N) % N : Math.max(0, q.i - 1));
            let iB = isClosed ? (iA + 1) % N : Math.min(N - 1, iA + 1);
            if (iA === iB && iA > 0) { iA--; }
            const segA = ndArr[iA], segB = ndArr[iB];
            const segDx = segB.x - segA.x, segDz = segB.z - segA.z;
            const segLenSq = segDx * segDx + segDz * segDz || 1;
            const tSeg = THREE.MathUtils.clamp(((st.x - segA.x) * segDx + (st.z - segA.z) * segDz) / segLenSq, 0, 1);
            const cx = segA.x + segDx * tSeg, cz = segA.z + segDz * tSeg;
            const iPrev = isClosed ? (iA - 1 + N) % N : Math.max(0, iA - 1);
            const iNext = isClosed ? (iB + 1) % N : Math.min(N - 1, iB + 1);
            const seg0 = ndArr[iPrev], seg3 = ndArr[iNext];
            const t2 = tSeg * tSeg, t3 = t2 * tSeg;
            const cy = 0.5 * ((2 * segA.y) + (-seg0.y + segB.y) * tSeg + (2 * seg0.y - 5 * segA.y + 4 * segB.y - seg3.y) * t2 + (-seg0.y + 3 * segA.y - 3 * segB.y + seg3.y) * t3);
            const cnx = segA.nx + (segB.nx - segA.nx) * tSeg, cnz = segA.nz + (segB.nz - segA.nz) * tSeg;
            const nLen = Math.hypot(cnx, cnz) || 1;
            const nxU = cnx / nLen, nzU = cnz / nLen;
            const latDist = (st.x - cx) * nxU + (st.z - cz) * nzU;
            const bA = Math.atan(segA.e || 0), bB = Math.atan(segB.e || 0);
            const cbank = bA + (bB - bA) * tSeg;
            const halfW = (segA.w + (segB.w - segA.w) * tSeg) * 0.5;

            const _segWL = (segA.wallL !== undefined && segB.wallL !== undefined) ? !!(segA.wallL && segB.wallL) : (q.wallL !== undefined ? !!q.wallL : !!q.wallOn);
            const _segWR = (segA.wallR !== undefined && segB.wallR !== undefined) ? !!(segA.wallR && segB.wallR) : (q.wallR !== undefined ? !!q.wallR : !!q.wallOn);
            st._camRoad = {
              cx, cz, nx: nxU, nz: nzU, halfW, wallOn: q.wallOn, wallL: _segWL, wallR: _segWR, y: cy,
              isTunnel: !!(q.inTunnel || nd0.tun)
            };
            const _inShutoRace = (typeof nringRaceMode !== 'undefined' && nringRaceMode && typeof activeRaceCourse !== 'undefined' && activeRaceCourse !== 'nring' && typeof shutoRaceNodes !== 'undefined' && shutoRaceNodes.length > 2);
            if (_inShutoRace) {
              if (typeof updateShutoRacePlayerClosest === 'function') updateShutoRacePlayerClosest();
              const _rn = shutoRaceNodes;
              const _N = _rn.length;
              const _cl = isActiveRaceClosed();
              const _idx0 = Math.max(0, Math.min(_N - 1, shutoRaceClosestIdx || 0));
              const _nd0 = _rn[_idx0];
              const _fDot = (st.x - _nd0.x) * _nd0.tx + (st.z - _nd0.z) * _nd0.tz;
              const _iA = _cl ? (((_fDot >= 0 ? _idx0 : _idx0 - 1) % _N + _N) % _N) : Math.max(0, Math.min(_N - 2, _fDot >= 0 ? _idx0 : _idx0 - 1));
              const _iB = _cl ? ((_iA + 1) % _N) : Math.min(_N - 1, _iA + 1);
              const _rA = _rn[_iA], _rB = _rn[_iB];
              const _rdx = _rB.x - _rA.x, _rdz = _rB.z - _rA.z;
              const _rLen2 = _rdx * _rdx + _rdz * _rdz || 1;
              const _rt = THREE.MathUtils.clamp(((st.x - _rA.x) * _rdx + (st.z - _rA.z) * _rdz) / _rLen2, 0, 1);
              const _rcx = _rA.x + _rdx * _rt, _rcz = _rA.z + _rdz * _rt;
              const _rcnx = _rA.nx + (_rB.nx - _rA.nx) * _rt, _rcnz = _rA.nz + (_rB.nz - _rA.nz) * _rt;
              const _rnLen = Math.hypot(_rcnx, _rcnz) || 1;
              const _rnxU = _rcnx / _rnLen, _rnzU = _rcnz / _rnLen;
              const _rLat = (st.x - _rcx) * _rnxU + (st.z - _rcz) * _rnzU;
              const _rHalfW = (_rA.w + (_rB.w - _rA.w) * _rt) * 0.5;
              const _rBank = (_rA.bank || 0) + ((_rB.bank || 0) - (_rA.bank || 0)) * _rt;
              const _rSegWL = (_rA.wallL !== undefined && _rB.wallL !== undefined) ? !!(_rA.wallL && _rB.wallL) : (_rA.wallL !== undefined ? !!_rA.wallL : true);
              const _rSegWR = (_rA.wallR !== undefined && _rB.wallR !== undefined) ? !!(_rA.wallR && _rB.wallR) : (_rA.wallR !== undefined ? !!_rA.wallR : true);
              // β13.8: Shuto walls handled exclusively by 1-pass 2-circle capsule vs wallChains below (prevents double-bounce!)
            } else if (Math.abs(latDist) > halfW + (q.wallOn ? 1.2 : 3.2)) {
              st.vx *= Math.exp(-1.6 * dt);
              st.vz *= Math.exp(-1.6 * dt);
              if (Math.abs(latDist) > halfW + 24.0) {
                const sp = (SHUTO_MAP.spawns && SHUTO_MAP.spawns[0]) || { x: -355.38, z: 1834.53, y: 0, yaw: -0.2439 };
                st.x = sp.x; st.z = sp.z; st.y = sp.y || 0;
                st.vx = 0; st.vz = 0; st.yaw = sp.yaw || 0; st.yawRate = 0;
                shutoState.shutoQueryHint = null;
              }
            }

            // β13.8: 1-pass 2-Circle Capsule Car Body vs unified wallChains (ghost vertices, rounded open ends, zero bounce)
            let _wsHitThisStep = false;
            if (SHUTO_MAP._wallHash && SHUTO_MAP._wallSegments) {
              const _wCell = SHUTO_MAP._wallCell || 24;
              const _wBucket = SHUTO_MAP._wallHash.get(Math.floor(st.x / _wCell) * 73856093 ^ Math.floor(st.z / _wCell) * 19349663);
              if (_wBucket && _wBucket.length) {
                const _cIdW = cp.carId || 'r33';
                const _rW = _cIdW === 'kei' ? 0.74 : (_cIdW === 'r33' ? 0.89 : 0.86);
                const _hlW = _cIdW === 'kei' ? 1.70 : (_cIdW === 'r33' ? 2.33 : 2.18);
                const _cOffW = Math.max(0.5, _hlW - _rW);
                const _wSegs = SHUTO_MAP._wallSegments;
                let _bestPen = 0, _bestNx = 0, _bestNz = 0, _bestTag = '';
                for (let _bi = 0; _bi < _wBucket.length; _bi++) {
                  const _ws = _wSegs[_wBucket[_bi]];
                  if (Math.abs(st.y - (_ws.ay + _ws.by) * 0.5) > 2.2) continue;
                  if (_ws.kind === 'parapet') {
                    for (let _ci = -1; _ci <= 1; _ci += 2) {
                      const _cxW = st.x + _ci * _cOffW * sinY;
                      const _czW = st.z + _ci * _cOffW * cosY;
                      const _uW = ((_cxW - _ws.ax) * _ws.dx + (_czW - _ws.az) * _ws.dz) / _ws.lenSq;
                      if (_uW >= 0 && _uW <= 1) {
                        const _px = _ws.ax + _ws.dx * _uW, _pz = _ws.az + _ws.dz * _uW;
                        const _sDist = (_cxW - _px) * _ws.inx + (_czW - _pz) * _ws.inz;
                        if (_sDist < _rW && _sDist > -0.45) {
                          const _pen = _rW - _sDist;
                          if (_pen > _bestPen) { _bestPen = _pen; _bestNx = _ws.inx; _bestNz = _ws.inz; _bestTag = _ws.segId; }
                        }
                      } else {
                        const _px = _uW < 0 ? _ws.ax : _ws.bx, _pz = _uW < 0 ? _ws.az : _ws.bz;
                        const _dxE = _cxW - _px, _dzE = _czW - _pz, _d2E = _dxE * _dxE + _dzE * _dzE;
                        // On a convex bend a wheel can project beyond BOTH adjoining
                        // segments. Resolve the shared vertex only inside this wedge.
                        const neighbour=_uW<0?_ws.prev:_ws.next;
                        if(neighbour!==-1){
                          if(_d2E>=_rW*_rW || _dxE*_ws.inx+_dzE*_ws.inz<=0)continue;
                          const adj=_wSegs[neighbour];
                          const dot=(_cxW-adj.ax)*adj.dx+(_czW-adj.az)*adj.dz;
                          if(_uW<0 ? dot<=adj.lenSq : dot>=0)continue;
                        }
                        if (_d2E < _rW * _rW && _d2E > 1e-4) {
                          const _dE = Math.sqrt(_d2E), _pen = _rW - _dE;
                          if (_pen > _bestPen) { _bestPen = _pen; _bestNx = _dxE / _dE; _bestNz = _dzE / _dE; _bestTag = _ws.segId + ':end'; }
                        }
                      }
                    }
                  } else {
                    const _uC = ((st.x - _ws.ax) * _ws.dx + (st.z - _ws.az) * _ws.dz) / _ws.lenSq;
                    const _tW = THREE.MathUtils.clamp(_uC, 0, 1);
                    const _px = _ws.ax + _ws.dx * _tW, _pz = _ws.az + _ws.dz * _tW;
                    const _dxW = st.x - _px, _dzW = st.z - _pz;
                    const _minR = _ws.halfT + (_ws.kind === 'cap' ? 0.55 : _rW);
                    const _d2 = _dxW * _dxW + _dzW * _dzW;
                    if (_d2 < _minR * _minR && _d2 > 1e-4) {
                      const _d = Math.sqrt(_d2), _pen = _minR - _d;
                      if (_pen > _bestPen) { _bestPen = _pen; _bestNx = _dxW / _d; _bestNz = _dzW / _d; _bestTag = _ws.kind; }
                    }
                  }
                }
                if (_bestPen > 0) {
                  _wsHitThisStep = true;
                  const _push = Math.min(_bestPen, 0.18);
                  st.x += _bestNx * _push;
                  st.z += _bestNz * _push;
                  const _vn = st.vx * _bestNx + st.vz * _bestNz;
                  if (_vn < 0) {
                    const _imp = -_vn;
                    st.vx -= _vn * _bestNx;
                    st.vz -= _vn * _bestNz;
                    if (_imp > 3.5 && typeof emitSparks === 'function') {
                      emitSparks(st.x - _bestNx * _rW, st.y + 0.35, st.z - _bestNz * _rW, Math.min(8, Math.floor(_imp * 0.7)), st.vx, st.vz);
                    }
                    if (ev) ev.impactStrength = Math.max(ev.impactStrength, _imp / 14);
                  }
                  if (ev) ev.colHitTag = `WCHAIN(${_bestTag} pen=${_bestPen.toFixed(2)})`;
                }
              }
            }
            if (!_wsHitThisStep && SHUTO_MAP._extraColliders) {
              const exCols = SHUTO_MAP._extraColliders;
              for (let ei = 0; ei < exCols.length; ei++) {
                const ec = exCols[ei];
                let exX = ec.x, exZ = ec.z, exY = ec.y;
                if (ec.seg) {
                  const sdx = ec.bx - ec.ax, sdz = ec.bz - ec.az;
                  const sLen2 = sdx * sdx + sdz * sdz || 1e-6;
                  const tS = THREE.MathUtils.clamp(((st.x - ec.ax) * sdx + (st.z - ec.az) * sdz) / sLen2, 0, 1);
                  exX = ec.ax + sdx * tS;
                  exZ = ec.az + sdz * tS;
                  exY = ec.ay + (ec.by - ec.ay) * tS;
                }
                if (Math.abs(st.y - exY) > 3.5) continue;
                const dxE = st.x - exX, dzE = st.z - exZ;
                const minR = ec.r + (ec.pad !== undefined ? ec.pad : 0.62);
                const d2E = dxE * dxE + dzE * dzE;
                if (d2E < minR * minR && d2E > 1e-6) {
                  const dE = Math.sqrt(d2E);
                  const nxE = dxE / dE, nzE = dzE / dE;
                  const _pushE = Math.min(minR - dE, 0.18);
                  st.x += nxE * _pushE;
                  st.z += nzE * _pushE;
                  const vn = st.vx * nxE + st.vz * nzE;
                  if (vn < 0) {
                    const _imp = -vn;
                    st.vx -= vn * nxE;
                    st.vz -= vn * nzE;
                    const _spdNow = Math.hypot(st.vx, st.vz);
                    const _drag = Math.min(0.24, 0.02 + 0.18 * (_imp / Math.max(5.0, _spdNow + _imp)));
                    st.vx *= (1.0 - _drag);
                    st.vz *= (1.0 - _drag);
                    st.yawRate *= Math.max(0.55, 1.0 - _drag * 1.8);
                    if (ev) ev.impactStrength = Math.max(ev.impactStrength, _imp / 14);
                  }
                  if (ev) ev.colHitTag = `EXCOL(${ei} r=${ec.r.toFixed(2)})`;
                }
              }
            }
            if (q.seg === 'pa' && SHUTO_MAP.facilities) {
              for (let fi = 0; fi < SHUTO_MAP.facilities.length; fi++) {
                const f = SHUTO_MAP.facilities[fi];
                const dxF = st.x - f.x, dzF = st.z - f.z;
                if (dxF * dxF + dzF * dzF > 2500) continue;
                const cyF = Math.cos(f.yaw), syF = Math.sin(f.yaw);
                const lx = dxF * cyF - dzF * syF, lz = dxF * syF + dzF * cyF;
                const hx = f.wid * 0.5 + 0.95, hz = f.len * 0.5 + 1.65;
                if (Math.abs(lx) < hx && Math.abs(lz) < hz) {
                  const ox = hx - Math.abs(lx), oz = hz - Math.abs(lz);
                  let plx = 0, plz = 0;
                  if (ox < oz) plx = lx >= 0 ? ox : -ox; else plz = lz >= 0 ? oz : -oz;
                  const wx = plx * cyF + plz * syF, wz = -plx * syF + plz * cyF;
                  const nL = Math.hypot(wx, wz) || 1;
                  const _pushF = Math.min(nL, 0.18);
                  const nxW = wx / nL, nzW = wz / nL;
                  st.x += nxW * _pushF; st.z += nzW * _pushF;
                  const vn = st.vx * nxW + st.vz * nzW;
                  if (vn < 0) { st.vx -= vn * nxW; st.vz -= vn * nzW; }
                  if (ev) ev.colHitTag = `FAC(${f.name})`;
                }
              }
            }
            if (SHUTO_MAP._extraBoxColliders) {
                const bCols = SHUTO_MAP._extraBoxColliders;
                const _bCid = cp.carId || 'r33';
                const ahw = _bCid === 'kei' ? 0.74 : (_bCid === 'r33' ? 0.89 : 0.86);
                const ahl = _bCid === 'kei' ? 1.70 : (_bCid === 'r33' ? 2.33 : 2.18);
                const ca = Math.cos(st.yaw), sa = Math.sin(st.yaw);
                const axX = ca, axZ = -sa, azX = sa, azZ = ca;
                for (let bi = 0; bi < bCols.length; bi++) {
                  const b = bCols[bi];
                  if (b.y !== undefined && Math.abs(st.y - b.y) > 3.5) continue;
                  const dxB = st.x - b.x, dzB = st.z - b.z;
                  const _maxR = b.hw + b.hl + ahl + 1.0;
                  if (dxB * dxB + dzB * dzB > _maxR * _maxR) continue;
                  const cb = Math.cos(b.yaw), sb = Math.sin(b.yaw);
                  const bxX = cb, bxZ = -sb, bzX = sb, bzZ = cb;
                  let minOv = 1e9, minNx = 0, minNz = 0, hit = true;
                  _pSatAxesX[0] = bxX; _pSatAxesZ[0] = bxZ;
                  _pSatAxesX[1] = bzX; _pSatAxesZ[1] = bzZ;
                  _pSatAxesX[2] = axX; _pSatAxesZ[2] = axZ;
                  _pSatAxesX[3] = azX; _pSatAxesZ[3] = azZ;
                  for (let ai = 0; ai < 4; ai++) {
                    const ux = _pSatAxesX[ai], uz = _pSatAxesZ[ai];
                    const dist = dxB * ux + dzB * uz;
                    const rA = ahw * Math.abs(axX * ux + axZ * uz) + ahl * Math.abs(azX * ux + azZ * uz);
                    const rB = b.hw * Math.abs(bxX * ux + bxZ * uz) + b.hl * Math.abs(bzX * ux + bzZ * uz);
                    const ov = (rA + rB) - Math.abs(dist);
                    if (ov <= 0) { hit = false; break; }
                    if (ov < minOv) {
                      minOv = ov;
                      const sgn = dist >= 0 ? 1 : -1;
                      minNx = ux * sgn;
                      minNz = uz * sgn;
                    }
                  }
                  if (hit) {
                    const _pushB = Math.min(minOv, 0.18);
                    st.x += minNx * _pushB;
                    st.z += minNz * _pushB;
                    const vn = st.vx * minNx + st.vz * minNz;
                    if (vn < 0) { st.vx -= vn * minNx; st.vz -= vn * minNz; }
                    if (ev) ev.colHitTag = `BOX(${bi} x=${b.x.toFixed(1)},z=${b.z.toFixed(1)})`;
                  }
                }
            }

            if (wld.shutoRaceBlockers && wld.shutoRaceBlockers.length > 0) {
              for (let bi = 0; bi < wld.shutoRaceBlockers.length; bi++) {
                const b = wld.shutoRaceBlockers[bi];
                if (Math.abs(st.y - b.y) > 3.5) continue;
                const dxB = st.x - b.x, dzB = st.z - b.z;
                const lon = dxB * b.tx + dzB * b.tz;
                const lat = dxB * b.nx + dzB * b.nz;
                const _bcId = cp.carId || 'r33';
                const _bHalfW = _bcId === 'kei' ? 0.74 : (_bcId === 'r33' ? 0.89 : 0.86);
                const _bHalfL = _bcId === 'kei' ? 1.70 : (_bcId === 'r33' ? 2.33 : 2.18);
                const _barHalf = 0.55 + Math.abs(sinY * b.tx + cosY * b.tz) * _bHalfL + Math.abs(cosY * b.tx - sinY * b.tz) * _bHalfW;
                if (Math.abs(lon) < _barHalf && Math.abs(lat) < b.halfW + _bHalfW) {
                  const sgn = lon >= 0 ? 1 : -1;
                  const push = Math.min(_barHalf - Math.abs(lon), 0.18);
                  st.x += b.tx * sgn * push;
                  st.z += b.tz * sgn * push;
                  const vn = st.vx * b.tx + st.vz * b.tz;
                  if (vn * sgn < 0) {
                    st.vx -= vn * b.tx;
                    st.vz -= vn * b.tz;
                    st.vx *= 0.62;
                    st.vz *= 0.62;
                    st.yawRate *= 0.45;
                  }
                  if (ev) ev.colHitTag = `RACE_BARRIER(${b.label || 'CLOSED'})`;
                }
              }
            }
            st.trackBank = cbank;
            st.y = cy + Math.tan(cbank) * THREE.MathUtils.clamp(latDist, -halfW, halfW);
            const segLen = Math.sqrt(segLenSq);
            const dyDt = 0.5 * ((-seg0.y + segB.y) + 2 * (2 * seg0.y - 5 * segA.y + 4 * segB.y - seg3.y) * tSeg + 3 * (-seg0.y + 3 * segA.y - 3 * segB.y + seg3.y) * t2);
            const slope = dyDt / Math.max(0.5, segLen);
            followRoad(st,segDx/segLen,segDz/segLen,nxU,nzU,slope,Math.tan(cbank),dt,12);

            const jLabels = SHUTO_MAP._jctGraph && SHUTO_MAP._jctGraph.labels;
            if (q.seg === 'pa') {
              tel.circuitSector = 'ウモウPA';
            } else if (q.seg === 'wangan') {
              const sW = q.dist !== undefined ? q.dist : (q.i * 2);
              tel.circuitSector = sW < 1200 ? '湾岸JCT分岐' : (sW < 3400 ? '湾岸超高速ストレート' : (sW < 5200 ? 'つばさベイブリッジ' : (sW < 7200 ? 'お台場ベイカーブ' : '本線合流JCT')));
            } else if (q.seg === 'main_in') {
              const sDistIn = 12000 - (q.dist !== undefined ? q.dist : (q.i * 2));
              const secObj = (SHUTO_MAP.sectors || []).find(s => sDistIn >= s.s0 && sDistIn < s.s1);
              tel.circuitSector = (secObj ? secObj.jp : '羽毛本線') + ' (内回り)';
              const Nm = ndArr.length;
              const segCp = st.mainInCp || 0;
              if (segCp === 0 && q.i >= 1400 && q.i <= 2400) st.mainInCp = 1;
              else if (segCp === 1 && q.i >= 3000 && q.i <= 4000) st.mainInCp = 2;
              else if (segCp === 2 && q.i >= 4600 && q.i <= 5400) st.mainInCp = 3;
              const lapSec = (nowMs - st.nurbStartTime) / 1000;
              if (st.nurbLastSeg === 'main_in' && st.mainInCp === 3 && st.nurbLastIdx > Nm * 0.90 && q.i < Nm * 0.10 && vFwd > 1.0 && lapSec > 35) {
                const _cidIn = (cp && cp.carId) || 'r33';
                const _prevBestIn = !ctx.overrideFz ? UmouSettings.getBestLap('shuto_v2_main_in', _cidIn) : (st.bestLapSec || 0);
                if (!_prevBestIn || lapSec < _prevBestIn) {
                  st.bestLapSec = lapSec;
                  const mins = Math.floor(lapSec / 60);
                  const secs = (lapSec % 60).toFixed(2).padStart(5, '0');
                  tel.circuitBestText = `BEST ${mins}:${secs}`;
                  if (!ctx.overrideFz) UmouSettings.saveBestLap('shuto_v2_main_in', _cidIn, lapSec);
                }
                st.nurbStartTime = nowMs;
                st.mainInCp = 0;
              }
              st.nurbLastIdx = q.i;
            } else if (q.seg !== 'main') {
              tel.circuitSector = (jLabels && jLabels[q.seg]) || q.seg;
            } else {
              shutoState.shutoClosestIdx = q.i;
              const sDist = q.dist !== undefined ? q.dist : (q.i * 2);
              const secObj = (SHUTO_MAP.sectors || []).find(s => sDist >= s.s0 && sDist < s.s1);
              tel.circuitSector = secObj ? secObj.jp : '羽毛本線';
              const Nm = shutoNodes.length;
              const segCp = st.shutoCp || 0;
              if (segCp === 0 && q.i >= 1400 && q.i <= 2400) st.shutoCp = 1;
              else if (segCp === 1 && q.i >= 3000 && q.i <= 4000) st.shutoCp = 2;
              else if (segCp === 2 && q.i >= 4600 && q.i <= 5400) st.shutoCp = 3;
              const lapSec = (nowMs - st.nurbStartTime) / 1000;
              if (st.nurbLastSeg === 'main' && st.shutoCp === 3 && st.nurbLastIdx > Nm * 0.90 && q.i < Nm * 0.10 && vFwd > 1.0 && lapSec > 35) {
                const _cidMain = (cp && cp.carId) || 'r33';
                const _prevBestMain = !ctx.overrideFz ? UmouSettings.getBestLap('shuto_v2_main', _cidMain) : (st.bestLapSec || 0);
                if (!_prevBestMain || lapSec < _prevBestMain) {
                  st.bestLapSec = lapSec;
                  const mins = Math.floor(lapSec / 60);
                  const secs = (lapSec % 60).toFixed(2).padStart(5, '0');
                  tel.circuitBestText = `BEST ${mins}:${secs}`;
                  if (!ctx.overrideFz) UmouSettings.saveBestLap('shuto_v2_main', _cidMain, lapSec);
                }
                st.nurbStartTime = nowMs;
                st.shutoCp = 0;
              }
              st.nurbLastIdx = q.i;
            }
            st.nurbLastSeg = q.seg;
          }
        } else if (wld.activeWorld === 'circuit' && wld.circuitNodes && wld.circuitNodes.length > 0) {
          const cNodes = wld.circuitNodes;
          const N = cNodes.length;
          let bestIdx = wld.circuitClosestIdx;
          let bestDistSq = Infinity;
          const cBase = wld.circuitClosestIdx;
          for (let off = -45; off <= 45; off++) {
            const idx = (cBase + off + N) % N;
            const dx = st.x - cNodes[idx].x;
            const dz = st.z - cNodes[idx].z;
            const d2 = dx * dx + dz * dz;
            if (d2 < bestDistSq) { bestDistSq = d2; bestIdx = idx; }
          }
          if (bestDistSq > 900) {
            for (let idx = 0; idx < N; idx += 3) {
              const dx = st.x - cNodes[idx].x, dz = st.z - cNodes[idx].z, d2 = dx * dx + dz * dz;
              if (d2 < bestDistSq) { bestDistSq = d2; bestIdx = idx; }
            }
          }
          wld.circuitClosestIdx = bestIdx;
          const nd0 = cNodes[bestIdx];
          const ndPrev = cNodes[(bestIdx - 1 + N) % N];
          const ndAfter = cNodes[(bestIdx + 1) % N];
          const fwdDot = (st.x - nd0.x) * nd0.tx + (st.z - nd0.z) * nd0.tz;
          const segA = fwdDot >= 0 ? nd0 : ndPrev;
          const segB = fwdDot >= 0 ? ndAfter : nd0;

          const segDx = segB.x - segA.x;
          const segDz = segB.z - segA.z;
          const segLenSq = segDx * segDx + segDz * segDz || 1;
          const tSeg = THREE.MathUtils.clamp(((st.x - segA.x) * segDx + (st.z - segA.z) * segDz) / segLenSq, 0, 1);

          const cx = segA.x + segDx * tSeg;
          const cz = segA.z + segDz * tSeg;
          const cy = segA.y + (segB.y - segA.y) * tSeg;
          const cw = segA.w + (segB.w - segA.w) * tSeg;
          const cbank = segA.bank + (segB.bank - segA.bank) * tSeg;
          const cnx = segA.nx + (segB.nx - segA.nx) * tSeg;
          const cnz = segA.nz + (segB.nz - segA.nz) * tSeg;
          const nLen = Math.hypot(cnx, cnz) || 1;
          const nxU = cnx / nLen;
          const nzU = cnz / nLen;

          const latDist = (st.x - cx) * nxU + (st.z - cz) * nzU;
          const maxLat = cw * 0.5 + 2.75;
          resolveTrackGuardrail(cx, cz, nxU, nzU, latDist, maxLat, cbank);

          if (Math.abs(latDist) > cw * 0.46 && speed > 5) {
            st.rollVel += Math.sin(st.simTime * 80) * 0.36 * dt * 18;
            st.pitchVel += Math.cos(st.simTime * 110) * 0.24 * dt * 18;
          }
          // The two rendered edges are +1.0 and -0.4 times the nominal lift.
          // Interpolate the same plane across the full width, including its raised centre.
          const nSegLen = Math.sqrt(segLenSq) || 1;
          const nSlope = (segB.y - segA.y) / nSegLen;
          const nTx = (segB.x - segA.x) / nSegLen, nTz = (segB.z - segA.z) / nSegLen;
          const lateral = THREE.MathUtils.clamp(latDist,-cw/2,cw/2);
          st.y = cy + Math.sin(cbank)*(.15*cw+.7*lateral);
          followRoad(st,nTx,nTz,nxU,nzU,nSlope,.7*Math.sin(cbank),dt,18);

          tel.circuitSector = nd0.name;
          const lapSec = (nowMs - st.nurbStartTime) / 1000;
          if (driftFinish(st,cNodes,bestIdx,stepX,stepZ) && lapSec > 10) {
            if (!st.bestLapSec || lapSec < st.bestLapSec) {
              st.bestLapSec = lapSec;
              const mins = Math.floor(lapSec / 60);
              const secs = (lapSec % 60).toFixed(2).padStart(5, '0');
              tel.circuitBestText = `BEST ${mins}:${secs}`;
              if (!ctx.overrideFz) UmouSettings.saveBestLap(wld.activeWorld, cp.carId || 'r33', lapSec);
            }
            st.nurbStartTime = nowMs;
          }
          st.nurbLastIdx = bestIdx;
        } else if (wld.activeWorld === 'test100') {
          resolveTrackGuardrail(0,st.z,1,0,st.x,11.775,0);
          if(st.z>437.4){st.z=437.4;st.vz=Math.min(0,st.vz);}
          if(st.z< -37.4){st.z=-37.4;st.vz=Math.max(0,st.vz);}
          st.trackBank=st.roadPitch=st.roadRoll=st.roadSlopeSin=st.y=0;
        } else if (wld.activeWorld === 'docks' && st.x >= 392 && Math.abs(st.z)<19 && !wld.disableArenaBounds) {
          st.y = 0; st.trackBank = 0; st.roadPitch = 0; st.roadRoll = 0; st.roadSlopeSin = 0;

          if (st.x >= 1430 && st.dragLoopKm < 999) {
            st.x -= 1000;
            if (ev) ev.dragCamShiftX -= 1000;
            st.dragLoopKm += 1;
          } else if (st.x < 430 && st.dragLoopKm > 0) {
            st.x += 1000;
            if (ev) ev.dragCamShiftX += 1000;
            st.dragLoopKm -= 1;
          } else if (st.dragLoopKm >= 999) {
            st.x = Math.min(st.x, 1430);
          }
        } else if (wld.activeWorld === 'gridmap' && typeof getGridmapGround === 'function') {
          st.x = THREE.MathUtils.clamp(st.x, -492, 492);
          st.z = THREE.MathUtils.clamp(st.z, -492, 492);
          const gC = getGridmapGround(st.x, st.z);
          st.y = gC.y;
          st.trackBank = gC.bankRoll;
          applyPlane(st,gC.slopeX,gC.slopeZ,dt,18);
          // Slalom cone soft collision
          if (typeof gridmapCones !== 'undefined') {
            for (let ci = 0; ci < gridmapCones.length; ci++) {
              const cn = gridmapCones[ci];
              const dxC = st.x - cn.x, dzC = st.z - cn.z;
              if (dxC * dxC + dzC * dzC < 1.35 * 1.35) {
                st.vx *= 0.992; st.vz *= 0.992;
              }
            }
          }
          if (tel) {
            if (st.z < -45 && st.x < -20 && st.x > -90) tel.circuitSector = 'SUSPENSION TEST';
            else if (st.x > 55 && st.z < 20 && st.z > -120) tel.circuitSector = 'JUMP & DISTANCE';
            else if (st.x < -130 && st.z > -45 && st.z < 35) tel.circuitSector = 'HILL CLIMB GRADE';
            else if (st.x < -25 && st.z > 32 && st.z < 130) tel.circuitSector = st.z > 80 ? 'ICE PAD (μ=0.26)' : 'WET PAD (μ=0.55)';
            else if (st.z > 140) tel.circuitSector = 'SKIDPAD & BANK';
            else if (st.z < -250) tel.circuitSector = '0-400m TEST STRIP';
            else tel.circuitSector = 'GRIDMAP HUB';
          }
        } else if (!wld.disableArenaBounds) {
          const arenaHalf = wld.arenaHalf || ARENA_HALF;
          st.y = 0; st.trackBank = 0; st.roadPitch = 0; st.roadRoll = 0; st.roadSlopeSin = 0;
          st.x = Math.max(st.x, -arenaHalf + 3);
          if (Math.abs(st.z) >= 19) {
            st.x = Math.min(st.x, arenaHalf - 3);
          }
          st.z = THREE.MathUtils.clamp(st.z, -arenaHalf + 3, arenaHalf - 3);
        }

        // 4-Wheel Individual Contact Patch Detection (tarmac / rumble kerb / grass / bowl profile)
        if (!st.wheelSurfaceMu) st.wheelSurfaceMu = [1, 1, 1, 1];
        if (!st.wheelGroundOffset) st.wheelGroundOffset = [0, 0, 0, 0];
        if (!st.wheelOnKerb) st.wheelOnKerb = [false, false, false, false];
        if (!st.wheelOnGrass) st.wheelOnGrass = [false, false, false, false];
        if (wld.activeWorld === 'nring' && wld.nringNodes && wld.nringNodes.length > 0) {
          const ndW = wld.nringNodes[wld.nringClosestIdx];
          const xsW = st._nringXs || ndW;
          const cxW = st._nringCx !== undefined ? st._nringCx : ndW.x;
          const czW = st._nringCz !== undefined ? st._nringCz : ndW.z;
          const nxW = st._nringNx !== undefined ? st._nringNx : ndW.nx;
          const nzW = st._nringNz !== undefined ? st._nringNz : ndW.nz;
          const kerbW = st._nringKerb !== undefined ? st._nringKerb : ndW.kerb;
          const distW = st._nringDist !== undefined ? st._nringDist : ndW.dist;
          const hwW = xsW.w * 0.5;
          const cLatC = (st.x - cxW) * nxW + (st.z - czW) * nzW;
          const baseCrossC = nringCross(xsW, cLatC)-.18*THREE.MathUtils.clamp((Math.abs(cLatC)-hwW)/2.4,0,1);
          const baseSlopeC = nringCrossSlope(xsW, cLatC);
          for (let i = 0; i < 4; i++) {
            const w = WHEEL_OFFSETS[i];
            const wx = st.x + w.x * cosY + w.z * sinY;
            const wz = st.z - w.x * sinY + w.z * cosY;
            const wLat = (wx - cxW) * nxW + (wz - czW) * nzW;
            const absWL = Math.abs(wLat);
            const roadDelta = nringCross(xsW, wLat) - (baseCrossC + baseSlopeC * (wLat - cLatC));
            const onKerb = kerbW !== 0 && Math.sign(wLat) === kerbW && absWL >= hwW - 0.25 && absWL <= hwW + 0.95;
            const onGrassW = !onKerb && absWL > hwW;
            st.wheelOnKerb[i] = onKerb;
            st.wheelOnGrass[i] = onGrassW;
            if (onGrassW) {
              st.wheelSurfaceMu[i] = 0.76;
              const vergeFrac = THREE.MathUtils.clamp((absWL - hwW) / 2.4, 0, 1);
              st.wheelGroundOffset[i] = roadDelta - 0.18 * vergeFrac;
              if (speed > 2.5) {
                st.wheelOmega[i] *= (1 - 0.06 * dt);
                st.rollVel += (w.isLeft ? -1 : 1) * Math.sin(st.simTime * 68 + i) * 0.14 * dt * 18;
              }
            } else if (onKerb) {
              st.wheelSurfaceMu[i] = w.isFront ? 1.04 : 1.01;
              const kFrac = THREE.MathUtils.clamp((absWL - (hwW - 0.25)) / 1.20, 0, 1);
              const rib = Math.max(0, Math.sin((distW + w.z) * 3.8)) * 0.016;
              st.wheelGroundOffset[i] = roadDelta + 0.032 + kFrac * 0.030 + rib;
              if (speed > 3.5) {
                st.rollVel += (w.isLeft ? 1 : -1) * rib * 2.4 * dt * 18;
                st.pitchVel += (w.isFront ? -1 : 1) * rib * 1.6 * dt * 18;
              }
            } else {
              st.wheelSurfaceMu[i] = w.isFront ? 1.09 : 1.12;
              st.wheelGroundOffset[i] = roadDelta;
            }
          }
        } else if ((wld.activeWorld === 'touge' && wld.tougeNodes && wld.tougeNodes.length > 0) ||
                   (wld.activeWorld === 'corkscrew' && wld.corkscrewNodes && wld.corkscrewNodes.length > 0) ||
                   (wld.activeWorld === 'circuit' && wld.circuitNodes && wld.circuitNodes.length > 0) ||
                   (wld.activeWorld === 'custom' && wld.customNodes && wld.customNodes.length > 0)) {
          const ndW = wld.activeWorld === 'touge' ? wld.tougeNodes[wld.tougeClosestIdx] : (wld.activeWorld === 'corkscrew' ? wld.corkscrewNodes[wld.corkscrewClosestIdx] : (wld.activeWorld === 'custom' ? wld.customNodes[wld.customClosestIdx] : wld.circuitNodes[wld.circuitClosestIdx]));
          const nxW = ndW.nx, nzW = ndW.nz, hwW = ndW.w * 0.5;
          for (let i = 0; i < 4; i++) {
            const w = WHEEL_OFFSETS[i];
            const wx = st.x + w.x * cosY + w.z * sinY;
            const wz = st.z - w.x * sinY + w.z * cosY;
            const wLat = (wx - ndW.x) * nxW + (wz - ndW.z) * nzW;
            const absWL = Math.abs(wLat);
            const verge=absWL-hwW;
            const gutter=wld.activeWorld==='touge' && verge>0;
            const drift=wld.activeWorld==='circuit';
            const kerbed=drift || (wld.activeWorld==='corkscrew' && hasKerb(ndW));
            const onKerb=kerbed && verge>=0 && verge<=(drift?1.1:.95);
            const onGrassW=!gutter && !onKerb && verge>0;
            st.wheelOnKerb[i] = onKerb;
            st.wheelOnGrass[i] = onGrassW;
            if (gutter) {
              st.wheelSurfaceMu[i]=.88;
              st.wheelGroundOffset[i]=-.01-.11*Math.min(1,verge/.65);
            } else if (onGrassW) {
              st.wheelSurfaceMu[i] = 0.76;
              st.wheelGroundOffset[i] = wld.activeWorld === 'custom' ? -0.02 : -0.045;
              if (speed > 2.5) st.wheelOmega[i] *= (1 - 0.06 * dt);
            } else if (onKerb) {
              st.wheelSurfaceMu[i] = 0.93;
              const kFrac = THREE.MathUtils.clamp((absWL - (hwW - 0.25)) / 1.15, 0, 1);
              const rib = Math.max(0, Math.sin((wx + wz) * 3.6)) * 0.016;
              st.wheelGroundOffset[i] = 0.030 + kFrac * 0.026 + rib;
              if (speed > 3.5) st.rollVel += (w.isLeft ? 1 : -1) * rib * 2.2 * dt * 18;
            } else {
              st.wheelSurfaceMu[i] = 1.0;
              st.wheelGroundOffset[i] = 0;
            }
          }
        } else if (wld.activeWorld === 'r10' && road.nodes[road.index]?.site) {
          for (let i=0;i<4;i++) {
            const w=wOff[i],dx=w.x*cosY+w.z*sinY,dz=-w.x*sinY+w.z*cosY;
            const q=locateR10(road.nodes,road.index,st.x+dx,st.z+dz);
            st.wheelGroundOffset[i]=q.y-st.y-dx*st.gradeX-dz*st.gradeZ;
            st.wheelSurfaceMu[i]=1;
            st.wheelOnKerb[i]=st.wheelOnGrass[i]=false;
          }
        } else if (wld.activeWorld === 'gridmap' && typeof getGridmapGround === 'function') {
          const gCenterY = st.y;
          for (let i = 0; i < 4; i++) {
            const w = WHEEL_OFFSETS[i];
            const wx = st.x + w.x * cosY + w.z * sinY;
            const wz = st.z - w.x * sinY + w.z * cosY;
            const gw = getGridmapGround(wx, wz);
            st.wheelSurfaceMu[i] = gw.mu;
            st.wheelGroundOffset[i] = THREE.MathUtils.clamp(gw.y - gCenterY - (wx-st.x)*st.gradeX - (wz-st.z)*st.gradeZ, -0.45, 0.45);
            st.wheelOnKerb[i] = false;
            st.wheelOnGrass[i] = gw.mu < 0.7;
          }
        } else {
          for (let i = 0; i < 4; i++) {
            st.wheelSurfaceMu[i] = 1.0;
            st.wheelGroundOffset[i] = 0;
            st.wheelOnKerb[i] = false;
            st.wheelOnGrass[i] = false;
          }
        }
        {
          const gO = st.wheelGroundOffset;
          const fMean = 0.5 * ((gO[0] || 0) + (gO[1] || 0));
          const rMean = 0.5 * ((gO[2] || 0) + (gO[3] || 0));
          const lMean = 0.5 * ((gO[0] || 0) + (gO[2] || 0));
          const rSideMean = 0.5 * ((gO[1] || 0) + (gO[3] || 0));
          const tgtOffPitch = THREE.MathUtils.clamp(-Math.atan2(fMean - rMean, Math.max(1.2, cp.wheelbase)), -0.35, 0.35);
          const tgtOffRoll = THREE.MathUtils.clamp(Math.atan2(lMean - rSideMean, Math.max(1.0, cp.trackWidth)), -0.35, 0.35);
          const offAlpha = 1 - Math.exp(-16.0 * dt);
          st.groundOffPitch = (st.groundOffPitch || 0) + (tgtOffPitch - (st.groundOffPitch || 0)) * offAlpha;
          st.groundOffRoll = (st.groundOffRoll || 0) + (tgtOffRoll - (st.groundOffRoll || 0)) * offAlpha;
        }

        // Pure Single-Equation Vertical Suspension Physics (no jump triggers, no airborne state machine):
        // Tire normal load & wheel liftoff emerge continuously from 1-sided spring-damper compression
        const groundY = st.y;
        const slopeRoadVy = wld.activeWorld === 'wip_circuit' ? vFwd*(st.roadSlopeSin||0) : verticalSpeed(st);
        let actualRoadVy = (st.prevRoadYValid && st.prevGroundY !== undefined)
          ? THREE.MathUtils.clamp((groundY - st.prevGroundY) / dt, -25, 25)
          : slopeRoadVy;
        if (wld.activeWorld === 'gridmap' && actualRoadVy < -3.0) {
          actualRoadVy = slopeRoadVy;
        }
        if (wld.activeWorld === 'bayline' || wld.activeWorld === 'shuto') {
          actualRoadVy = THREE.MathUtils.clamp(actualRoadVy, slopeRoadVy - 0.35, slopeRoadVy + 0.35);
        }
        const roadVy = st.prevRoadYValid ? (wld.activeWorld === 'shuto' ? (0.85 * slopeRoadVy + 0.15 * actualRoadVy) : (0.35 * slopeRoadVy + 0.65 * actualRoadVy)) : slopeRoadVy;
        st.prevGroundY = groundY;
        if (st.prevRoadYValid) {
          const kCorner = isRealMode
            ? (0.5 * (setup.frontSpringNmm + setup.rearSpringNmm) * 1450)
            : 105000;
          const dampMul = isRealMode ? (0.5 * (setup.frontDamperRatio + setup.rearDamperRatio) * 1.38) : 1.32;
          const cBase = 2.0 * dampMul * Math.sqrt(kCorner * (cp.mass * 0.25));
          const sag0 = (cp.mass * 9.81) / (4 * kCorner);
          const bodyY = st.physY !== undefined ? st.physY : groundY;
          const comp = (groundY + sag0) - bodyY;
          const relVy = (st.vy || 0) - roadVy;
          const cEff = relVy > 0 ? (cBase * 1.25) : (cBase * 1.05);
          const bumpStopMul = comp > (sag0 + 0.08) ? 1.85 : 1.0;
          const fSpringTotal = comp > 0 ? Math.max(0, 4 * kCorner * bumpStopMul * comp - 4 * cEff * relVy) : 0;
          const aVert = (fSpringTotal - cp.mass * 9.81 - downforceTotal) / cp.mass;
          st.vy = (st.vy || 0) + aVert * dt;
          st.physY = bodyY + st.vy * dt;
          if (st.physY < groundY - 0.11) {
            st.physY = groundY - 0.11;
            if (st.vy < roadVy) st.vy = roadVy;
          }
          const eqLoad = Math.max(400, cp.mass * 9.81 + downforceTotal);
          // Tires remain in ground contact within normal suspension droop travel (90mm); only drop to 0 on true airborne crests
          const liftAboveGround = st.physY - groundY;
          const rawContactScale = liftAboveGround < 0.090
            ? THREE.MathUtils.clamp(fSpringTotal / eqLoad, 0.62, 1.35)
            : THREE.MathUtils.clamp(1.0 - (liftAboveGround - 0.090) / 0.045, 0.0, 0.62);
          st.contactScale = (st.contactScale !== undefined ? st.contactScale : 1.0) + (rawContactScale - (st.contactScale !== undefined ? st.contactScale : 1.0)) * Math.min(1, 24 * dt);
          // Smoothly lift chassis/tires above groundY only when suspension extends past droop sag
          const droopLift = st.physY - (groundY + sag0 * 0.75);
          st.y = droopLift > 0 ? (groundY + droopLift) : groundY;
          st.heave = THREE.MathUtils.clamp(st.physY - groundY, -0.055, sag0 * 0.75);
          if (fSpringTotal <= 1e-3) {
            st.pitchVel *= (1 - 1.8 * dt);
            st.rollVel *= (1 - 1.8 * dt);
          }
        } else {
          st.prevRoadYValid = true;
          st.physY = groundY;
          st.vy = roadVy;
          st.contactScale = 1.0;
          st.heave = 0;
        }
        st.prevRoadY = groundY;

        // Per-car redline-aware AT Transmission (theoretical gearMaxSpeeds + wheelspin inhibit + anti-hunting)
        let drivenAvgOmega = 0;
        for (let i = 0; i < 4; i++) drivenAvgOmega += driveWeight[i] * st.wheelOmega[i];
        const wheelSpeedKmh = Math.abs(drivenAvgOmega * cp.wheelRadius * 3.6);

        if (st.atLiftHoldTimer > 0) st.atLiftHoldTimer = Math.max(0, st.atLiftHoldTimer - dt);
        if (st.atHoldUpTimer > 0) st.atHoldUpTimer = Math.max(0, st.atHoldUpTimer - dt);
        if (st.atPrevRawThrottle !== undefined && st.atPrevRawThrottle > 0.42 && rawThrottle < 0.35) {
          st.atLiftHoldTimer = 1.15;
        }
        if (inp.isRollingAutopilot && !inp.autopilotPreLaunch && footBrake > 0.15) {
          st.atLiftHoldTimer = Math.max(st.atLiftHoldTimer || 0, 0.90);
        }
        st.atPrevRawThrottle = rawThrottle;

        if (st.atCooldown > 0) st.atCooldown = Math.max(0, st.atCooldown - dt);
        if (!isManualMode && st.shiftTimer <= 0 && st.atCooldown <= 0 && !wantReverse) {
          const groundKmh = speed * 3.6;
          const spanRpm = cp.redlineRpm - cp.idleRpm;
          // Smooth progressive upshift curve (no discontinuous cliff during autopilot modulation)
          const thrCurve = Math.pow(THREE.MathUtils.clamp(rawThrottle, 0, 1), 0.85);
          const isAutoPilotAt = !!inp.isRollingAutopilot && !inp.autopilotPreLaunch;
          const atUpBase = isAutoPilotAt ? 0.72 : (cp.atUpshiftBase !== undefined ? cp.atUpshiftBase : 0.60);
          const atUpSpan = isAutoPilotAt ? 0.26 : (cp.atUpshiftSpan !== undefined ? cp.atUpshiftSpan : 0.36);
          const upshiftRpm = cp.idleRpm + spanRpm * (atUpBase + thrCurve * atUpSpan);
          const curMaxKmh = cp.gearMaxSpeeds[st.gear - 1];
          const prevMaxKmh = st.gear > 1 ? cp.gearMaxSpeeds[st.gear - 2] : 0;
          const notExcessiveSpin = groundKmh > curMaxKmh * 0.56 || wheelSpeedKmh < curMaxKmh * 1.04;
          const holdGearInSlide = absSlipB > 0.14 && rawThrottle > 0.35 && st.rpm < cp.redlineRpm * 0.96;
          // Prevent unwanted upshift mid-corner/weave, on partial throttle, or right after lifting off
          const holdGearInCorner = (((Math.abs(st.steerAngle) > 0.065 && rawThrottle < 0.55) || (st.atLiftHoldTimer > 0) || (st.atHoldUpTimer > 0)) || !!inp.autopilotPreLaunch) && st.rpm < cp.redlineRpm * 0.94;

          const nearLimiter = st.rpm >= cp.redlineRpm * 0.94;
          if (st.gear < 5 && !holdGearInCorner && footBrake < 0.10 && (groundKmh > curMaxKmh * 0.35 && ((st.rpm >= upshiftRpm && !holdGearInSlide && groundKmh > curMaxKmh * 0.45 && notExcessiveSpin) || (nearLimiter && rawThrottle > 0.35)))) {
            st.gear++;
            st.shiftTimer = 0.055;
            st.shiftDir = 1;
            st.atCooldown = isAutoPilotAt ? 1.25 : 0.55;
            if (ev) {
              ev.shiftClunk = true;
              if (st.boost > 0.25 && st.rpm > 4800) ev.bovPop = true;
            }
          } else if (st.gear > 1) {
            const atKd = cp.atKickdown !== undefined ? cp.atKickdown : 0.72;
            const atBd = cp.atBrakeDown !== undefined ? cp.atBrakeDown : 0.56;
            const kickdownRpm = isAutoPilotAt
              ? (cp.idleRpm + spanRpm * 0.56)
              : (absSlipB > 0.14 ? cp.redlineRpm * Math.min(0.84, atKd + 0.06) : cp.redlineRpm * atKd);
            const kickdown = (isAutoPilotAt ? (rawThrottle > 0.85) : (rawThrottle > 0.60)) && st.rpm < kickdownRpm && groundKmh < prevMaxKmh * (isAutoPilotAt ? 0.70 : 0.88);
            const brakingDown = footBrake > (isAutoPilotAt ? 0.28 : 0.20) && st.rpm < cp.idleRpm + spanRpm * (isAutoPilotAt ? 0.50 : Math.min(0.66, atBd + 0.04)) && groundKmh < prevMaxKmh * (isAutoPilotAt ? 0.84 : 0.90);
            const decelDown = st.rpm < cp.idleRpm + spanRpm * (isAutoPilotAt ? 0.28 : 0.40) && groundKmh < prevMaxKmh * (isAutoPilotAt ? 0.72 : 0.82);
            const preLaunchDown = !!inp.autopilotPreLaunch && st.rpm < (cp.idleRpm + spanRpm * 0.56) && groundKmh < prevMaxKmh * 0.80;
            if (kickdown || brakingDown || decelDown || preLaunchDown) {
              const nextRatio = cp.gearRatios[st.gear - 2] * cp.finalDrive;
              const projectedRpm = (Math.max(0, drivenAvgOmega) * nextRatio * 30) / Math.PI;
              const maxProjFrac = (preLaunchDown || isAutoPilotAt) ? 0.84 : 0.92;
              if (projectedRpm < cp.redlineRpm * maxProjFrac) { // Prevent over-rev downshift!
                st.gear--;
                st.shiftTimer = 0.085;
                st.shiftDir = -1;
                st.atCooldown = brakingDown ? (isAutoPilotAt ? 0.95 : 0.38) : (isAutoPilotAt ? 1.25 : 0.48);
                st.atHoldUpTimer = isAutoPilotAt ? 0.95 : 0.65;
                st.downshiftTargetRpm = THREE.MathUtils.clamp(projectedRpm, cp.idleRpm, cp.redlineRpm - 250);
                if (ev) ev.shiftClunk = true;
              }
            }
          }
        }

        // Drift Scoring Logic (with wall hit confiscation & grass penalty)
        const kmh = speed * 3.6;
        const driftAngleDeg = Math.abs(Math.atan2(vLat, Math.max(2.0, Math.abs(vFwd))) * 180 / Math.PI);
        const isDrifting = kmh > 18 && driftAngleDeg > 14 && driftAngleDeg < 82;
        const hitWall = !!(ev && ev.impactStrength > 0.15);

        tel.isDrifting = isDrifting && !hitWall;
        tel.driftAngleDeg = driftAngleDeg;
        if (hitWall) {
          if (st.currentCombo > 0) {
            ev.wallHitLost = Math.round(st.currentCombo);
          }
          st.currentCombo = 0;
          st.driftTimer = 0;
          st.comboMult = 1.0;
        } else if (isDrifting) {
          const grassCount = st.wheelOnGrass
            ? ((st.wheelOnGrass[0] ? 1 : 0) + (st.wheelOnGrass[1] ? 1 : 0) + (st.wheelOnGrass[2] ? 1 : 0) + (st.wheelOnGrass[3] ? 1 : 0))
            : 0;
          const grassMul = grassCount >= 4 ? 0.0 : (grassCount >= 2 ? 0.5 : 1.0);
          if (grassMul > 0) {
            st.driftTimer += dt;
            st.comboMult = Math.min(5.0, 1.0 + Math.floor(st.driftTimer / 1.5) * 0.5);
            st.currentCombo += driftAngleDeg * kmh * 0.045 * dt * st.comboMult * grassMul;
          }
        } else {
          if (st.currentCombo > 50) {
            const pts = Math.round(st.currentCombo);
            st.totalScore += pts;
            if (pts > st.bestCombo) st.bestCombo = pts;
            tel.scoreDirty = true;
          }
          st.currentCombo = 0;
          st.driftTimer = 0;
          st.comboMult = 1.0;
        }

        const trueGroundKmh = speed * 3.6;
        st.displaySpeedKmh += (trueGroundKmh - st.displaySpeedKmh) * Math.min(1, 20.0 * dt);

        if (st.x >= 392 && st.dragRunning) {
          const totalDistM = Math.max(0, st.dragLoopKm * 1000 + (st.x - 430));
          const elapsed = (nowMs - st.dragStartTime) / 1000;
          if (!st.dragTime0100 && kmh >= 100) st.dragTime0100 = elapsed;
          if (!st.dragTime400 && totalDistM >= 400) { st.dragTime400 = elapsed; tel.drag400Kmh = kmh; }
          if (!st.dragTime1000 && totalDistM >= 1000) { st.dragTime1000 = elapsed; tel.drag1000Kmh = kmh; }
        }

        const totalFzAll = Fz[0] + Fz[1] + Fz[2] + Fz[3];
        tel.avgSlipDeg = avgSlipDeg;
        tel.engineTorque = combustionT - frictionT;
        tel.powerKw = (tel.engineTorque * st.rpm) / 9549.3;
        tel.bodySlipDeg = speed > 1.5 ? (Math.atan2(vLat, Math.abs(vFwd)) * 180 / Math.PI) : 0;
        tel.maxSlip = maxWheelSlipIntensity;
        tel.frontPct = totalFzAll > 1e-3 ? Math.round(((Fz[0] + Fz[1]) / totalFzAll) * 100) : 50;
        tel.speed = speed;
        tel.kmh = kmh;
        tel.effThrottle = effThrottle;
        tel.throttle = throttle;
        tel.handBrake = handBrake;
        tel.handBrakeRaw = handBrakeRaw;
        tel.isReversing = wantReverse;
        tel.clutchState = st.clutchState;
        tel.clutchEngage = clutchEngage;
        tel.clutchSlipOmega = wE_new - (drivenAvgOmega * signedTotalRatio);
        tel.transRpm = Math.abs(drivenAvgOmega * signedTotalRatio * 30 / Math.PI);
        tel.transmittedTorque = clutchTorque;
        tel.manifoldPressureKpa = st.manifoldPressureKpa;
        tel.exhaustEnergy = exhaustEnergy;
        tel.exhaustTempC = st.exhaustTempC;
        tel.turboRpm = st.turboRpm;
        tel.bovVentFlow = st.bovVentFlow;
        tel.fuelCut = fuelCut;
        tel.totalWheelFrictionPower = totalWheelFrictionPower;
        tel.engineLoad = THREE.MathUtils.clamp(effThrottle * (0.4 + 0.6 * (st.manifoldPressureKpa / P_ATM)), 0, 1.5);
      }

export { stepPhysicsCore };
