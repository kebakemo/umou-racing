import "../../tests/physics.js";
import { GAME_VERSION, UmouSettings } from "../config.js";
import { REAL_SETUP_DEFAULTS, CAR_PARAMS } from "../physics/tire.js";
import { powerMode, renderer, isMobileLike, getNormalPixelRatio, timeOfDay, skyDomeMesh, valleyMistMesh, camera, activeWorld, handleResize, rendererState } from "../graphics/renderer.js";
import { sunLight } from "../tracks/yard.js";
import { selectCarEl } from "../vehicles/cad.js";
import { smokeMesh } from "../graphics/effects.js";
import { keys, applyCamColorGrade, absEnabled, tcsEnabled, speedSteerEnabled, manualTrans, joySteerVal, shutoAutoMode, shutoAutoPlanState, inputState } from "./input.js";
import { shutoPoliceActive, shutoPoliceUnits } from "../ai/police.js";
import { state } from "./state.js";
import { shutoRoadObj, shutoQueryHint, shutoTrafficCars, shutoState } from "../tracks/shuto.js";
import { liveSettings } from "../tracks/custom.js";
import { liveEvents } from "../physics/player.js";
import { telemetry } from "../graphics/vehicle.js";
import { activeGameMode, menuState } from "../ui/menu.js";

export const telemetryState = {
  get physicsAcc() { return physicsAcc; }, set physicsAcc(value) { physicsAcc = value; },
  get lastTime() { return lastTime; }, set lastTime(value) { lastTime = value; },
  get shadowFrameParity() { return shadowFrameParity; }, set shadowFrameParity(value) { shadowFrameParity = value; },
  get wrongWayStreak() { return wrongWayStreak; }, set wrongWayStreak(value) { wrongWayStreak = value; },
  get wallHitUntilMs() { return wallHitUntilMs; }, set wallHitUntilMs(value) { wallHitUntilMs = value; },
  get wallHitLostPts() { return wallHitLostPts; }, set wallHitLostPts(value) { wallHitLostPts = value; },
  get padPendingImpact() { return padPendingImpact; }, set padPendingImpact(value) { padPendingImpact = value; },
  get lastPowerRenderMs() { return lastPowerRenderMs; }, set lastPowerRenderMs(value) { lastPowerRenderMs = value; },
  get ultraNaviCounter() { return ultraNaviCounter; }, set ultraNaviCounter(value) { ultraNaviCounter = value; },
};

const FIXED_DT = 1 / 240;
      const MAX_STEPS_PER_FRAME = 24;
      let physicsAcc = 0;
      let lastTime = 0;
      let shadowFrameParity = 0;
      let wrongWayStreak = 0;
      let wallHitUntilMs = 0;
      let wallHitLostPts = 0;
      let padPendingImpact = 0;
      // ============================================================
      // ULTRA-DETAILED TELEMETRY & EVENT RECORDER (Start/Stop/Copy)
      // ============================================================
      let logRecording = false;
      let logStartMs = 0;
      let logHeader = '';
      let logSamples = [];
      let logSkipCnt = 0;
      let logEvents = [];
      let logStats = null;
      let logPrevState = { gear: 1, rev: false, wallT: 0, kerb: 0, grass: 0, abs: 0, spin: false, unload: false, brkOn: false, brkPeak: 0, brkStartT: 0 };
      let logShutoMode = false;
      let logPoliceMode = false;
      let logPoliceSamples = [];
      let logPoliceStats = null;
      let logTrafficPrevDs = new Map();
      let logTrafficLastPassT = new Map();

      const btnLogRec = document.getElementById('btn-log-rec');
      const logRecDot = document.getElementById('log-rec-dot');
      const logRecLabel = document.getElementById('log-rec-label');
      const btnLogCopy = document.getElementById('btn-log-copy');
      const logCopyModal = document.getElementById('log-copy-modal');
      const logCopyTA = document.getElementById('log-copy-textarea');
      const logCopyStatus = document.getElementById('log-copy-status');

      function updateLogButtonsUI() {
        if (logRecLabel) {
          if (logRecording) {
            const sec = ((performance.now() - logStartMs) / 1000).toFixed(1);
            if (logShutoMode && logStats) {
              logRecLabel.textContent = `STOP ${sec}s (${logStats.passes || 0}抜)`;
            } else {
              logRecLabel.textContent = `STOP ${sec}s (${logSamples.length})`;
            }
          } else {
            logRecLabel.textContent = (typeof activeWorld !== 'undefined' && activeWorld === 'shuto') ? 'REC(追抜)' : 'REC';
          }
        }
        if (logRecDot) {
          logRecDot.className = logRecording
            ? 'w-2 h-2 rounded-sm bg-rose-500 animate-pulse'
            : 'w-2 h-2 rounded-full bg-rose-500';
        }
        if (btnLogRec) {
          btnLogRec.classList.toggle('border-rose-500/80', logRecording);
          btnLogRec.classList.toggle('text-rose-300', logRecording);
        }
        if (btnLogCopy) {
          const hasData = !logRecording && logSamples.length > 0;
          btnLogCopy.classList.toggle('hidden', !hasData);
          if (hasData) btnLogCopy.textContent = `COPY (${logSamples.length})`;
        }
      }

      function startTelemetryLog() {
        logRecording = true;
        logStartMs = performance.now();
        logSamples = [];
        logEvents = [];
        logSkipCnt = 0;
        logShutoMode = (activeWorld === 'shuto');
        logPoliceMode = logShutoMode && (typeof shutoPoliceActive !== 'undefined' && shutoPoliceActive);
        logPoliceSamples = [];
        logPoliceStats = logPoliceMode ? { maxUnits: 0, frames: 0, sumKmh: 0, maxKmh: 0, minDist: 9999, maxYawDeg: 0, maxLatV: 0, wallHits: 0, trafHits: 0 } : null;
        logTrafficPrevDs = new Map();
        logTrafficLastPassT = new Map();
        logStats = {
          maxKmh: 0, sumKmh: 0, frames: 0, maxLatG: 0, maxBrakeG: 0, maxYawRate: 0, maxSlipDeg: 0,
          minContactScale: 99, wallHits: 0, colHits: 0, absCount: 0,
          passes: 0, minPassLatGap: 99, sumPassRelKmh: 0, sumPassThr: 0, brkFrames: 0, fullThrFrames: 0,
          gearFrames: [0, 0, 0, 0, 0],
          sumAbsSteer: 0, maxSteerDeg: 0, maxSteerRate: 0, jerkyFrames: 0, steerFlips: 0, goalFlips: 0,
          straddleFrames: 0, nearWallFrames: 0, heavyBrkFrames: 0, pedOverlapFrames: 0,
          prevSteerDeg: null, prevGoalLat: null, prevT: null, durSec: 0,
          whyCounts: {}
        };
        logPrevState = { gear: state.gear, rev: !!state.isReverseGear, wallT: wallHitUntilMs, kerb: 0, grass: 0, abs: 0, spin: false, unload: false, brkOn: false, brkPeak: 0, brkStartT: 0 };
        const s = liveSettings.setup || REAL_SETUP_DEFAULTS;
        logHeader = [
          logShutoMode ? `# UMOU Racing SHUTO OVERTAKE ANALYSIS LOG (${GAME_VERSION})` : `# UMOU Racing ULTRA-DETAILED TELEMETRY LOG (${GAME_VERSION})`,
          `timestamp=${new Date().toISOString()}`,
          `world=${activeWorld} | mode=${activeGameMode} | car=${selectCarEl ? selectCarEl.value : 'r33'} | drive=${liveSettings.drivetrain} | tire=${liveSettings.tireCompound} | trans=${manualTrans ? 'MT' : 'AT'} | autoMode=${typeof shutoAutoMode !== 'undefined' ? shutoAutoMode : 'off'}`,
          `assists: CSA=${document.getElementById('range-assist')?.value || 50}% | ABS=${absEnabled} | TCS=${tcsEnabled} | SpeedSteer=${speedSteerEnabled} | LSD=${document.getElementById('range-lsd')?.value || 80}%`
        ].join('\n');
        updateLogButtonsUI();
      }

      function stopTelemetryLog() {
        logRecording = false;
        updateLogButtonsUI();
      }

      function buildTelemetryLogText() {
        const stS = logStats || { maxKmh: 0, sumKmh: 0, frames: 0, maxLatG: 0, maxBrakeG: 0, maxYawRate: 0, maxSlipDeg: 0, minContactScale: 1, wallHits: 0, passes: 0, minPassLatGap: 99, sumPassRelKmh: 0, sumPassThr: 0, brkFrames: 0, fullThrFrames: 0, gearFrames: [0,0,0,0,0] };
        if (logShutoMode) {
          const fr = Math.max(1, stS.frames || 1);
          const avgKmh = (stS.sumKmh / fr).toFixed(1);
          const brkPct = ((stS.brkFrames / fr) * 100).toFixed(1);
          const wotPct = ((stS.fullThrFrames / fr) * 100).toFixed(1);
          const gTot = Math.max(1, stS.gearFrames.reduce((a, b) => a + b, 0));
          const gDist = stS.gearFrames.map((g, i) => `G${i+1}:${Math.round((g/gTot)*100)}%`).join(' ');
          const avgPassRel = stS.passes > 0 ? (stS.sumPassRelKmh / stS.passes).toFixed(1) : '0.0';
          const avgPassThr = stS.passes > 0 ? (stS.sumPassThr / stS.passes).toFixed(2) : '0.00';
          const minLatStr = stS.minPassLatGap < 90 ? stS.minPassLatGap.toFixed(2) + 'm' : 'N/A';
          const durS = Math.max(0.01, stS.durSec || (fr / 60));
          const ppm = ((stS.passes / durS) * 60).toFixed(1);
          const avgSteer = ((stS.sumAbsSteer || 0) / fr).toFixed(2);
          const jerkyPct = (((stS.jerkyFrames || 0) / fr) * 100).toFixed(1);
          const flipPct = (((stS.steerFlips || 0) / fr) * 100).toFixed(1);
          const gFlipPct = (((stS.goalFlips || 0) / fr) * 100).toFixed(1);
          const stradPct = (((stS.straddleFrames || 0) / fr) * 100).toFixed(1);
          const nWallPct = (((stS.nearWallFrames || 0) / fr) * 100).toFixed(1);
          const hBrkPct = (((stS.heavyBrkFrames || 0) / fr) * 100).toFixed(1);
          const ovlPct = (((stS.pedOverlapFrames || 0) / fr) * 100).toFixed(1);
          const whyEnts = Object.entries(stS.whyCounts || {}).sort((a, b) => b[1] - a[1]);
          const whyStr = whyEnts.length > 0 ? whyEnts.map(([k, v]) => `${k}:${((v / fr) * 100).toFixed(1)}%`).join(' ') : '-';
          const summary = [
            `[OVERTAKE_SUMMARY]`,
            `passes=${stS.passes} (${ppm}/min) | minPassLatGap=${minLatStr} | avgPassRelKmh=+${avgPassRel} | avgPassThr=${avgPassThr} | avgKmh=${avgKmh} | maxKmh=${stS.maxKmh.toFixed(1)} | wotTime=${wotPct}% | brakeTime=${brkPct}% | maxLatG=${stS.maxLatG.toFixed(2)} | wallHits=${stS.wallHits} | colHits=${stS.colHits || 0}`,
            `gearDist: ${gDist}`,
            ``,
            `[SKILL_METRICS]`,
            `colHits=${stS.colHits || 0} | absCount=${stS.absCount || 0} | heavyBrk=${hBrkPct}% | thrBrkOverlap=${ovlPct}%`,
            `avgSteer=${avgSteer}deg | maxSteer=${(stS.maxSteerDeg || 0).toFixed(2)}deg | maxSteerRate=${(stS.maxSteerRate || 0).toFixed(1)}deg/s | jerky=${jerkyPct}% | steerFlips=${stS.steerFlips || 0} (${flipPct}%) | goalFlips=${stS.goalFlips || 0} (${gFlipPct}%)`,
            `straddle=${stradPct}% | nearWall=${nWallPct}%`,
            `autoWhy: ${whyStr}`
          ].join('\n');
          const evBlock = `[OVERTAKE_EVENTS]\n` + (logEvents.length > 0 ? logEvents.join('\n') : '(none)');
          const cols = [
            't_s','kmh','seg','idx','lat','halfW','kap','thr','brk','steerDeg','gear','rpm','auto',
            'autoWhy','autoTgtKmh','autoGoalLat','autoFDist',
            'n1_ds','n1_lat','n1_kmh','n2_ds','n2_lat','n2_kmh','n3_ds','n3_lat','n3_kmh','near25'
          ].join('\t');
          let outTxt = `${logHeader}\n\n${summary}\n\n${evBlock}\n\n[SHUTO_SAMPLES_TSV]\n${cols}\n${logSamples.join('\n')}`;
          if (logPoliceMode && logPoliceStats) {
            const pFr = Math.max(1, logPoliceStats.frames || 1);
            const pAvg = (logPoliceStats.sumKmh / pFr).toFixed(1);
            const pMinD = logPoliceStats.minDist < 9000 ? logPoliceStats.minDist.toFixed(1) + 'm' : 'N/A';
            const pSum = [
              `[POLICE_SUMMARY]`,
              `units=${logPoliceStats.maxUnits} | avgKmh=${pAvg} | maxKmh=${logPoliceStats.maxKmh.toFixed(1)} | minDist=${pMinD} | maxYawDeg=${logPoliceStats.maxYawDeg.toFixed(1)} | maxLatV=${logPoliceStats.maxLatV.toFixed(2)} | wallHits=${logPoliceStats.wallHits} | trafHits=${logPoliceStats.trafHits}`
            ].join('\n');
            const pCols = ['t_s','uid','kmh','dsToP','distP','seg','idx','lat','planLat','lagLat','steerDeg','yawDeg','vLat','gear','dir'].join('\t');
            outTxt += `\n\n${pSum}\n\n[POLICE_SAMPLES_TSV]\n${pCols}\n${logPoliceSamples.join('\n')}`;
          }
          return outTxt;
        }
        const summary = [
          `[SUMMARY]`,
          `samples=${logSamples.length} | events=${logEvents.length} | maxKmh=${stS.maxKmh.toFixed(1)} | maxLatG=${stS.maxLatG.toFixed(2)} | maxBrakeG=${stS.maxBrakeG.toFixed(2)} | maxYawRate=${stS.maxYawRate.toFixed(2)} | maxSlipDeg=${stS.maxSlipDeg.toFixed(1)} | minContactScale=${stS.minContactScale.toFixed(3)} | wallHits=${stS.wallHits}`
        ].join('\n');
        const evBlock = `[EVENTS]\n` + (logEvents.length > 0 ? logEvents.join('\n') : '(none)');
        const cols = [
          't_s','dt_ms','world','sector','km','kmh','vFwd','vLat','yawDeg','yawRate','bodySlipDeg',
          'pitchDeg','rollDeg','heaveMm','physY','groundY','contactScale','slopePct','bankDeg',
          'inUp','inDn','inL','inR','joySteer','pedal','brakePedal','ebrake','steerWhlDeg','tireDeg',
          'gear','rpm','boostBar','clutch','awdF','axG','azG','tcsFac',
          'Fz_FL','Fz_FR','Fz_RL','Fz_RR',
          'aDeg_FL','aDeg_FR','aDeg_RL','aDeg_RR',
          'kap_FL','kap_FR','kap_RL','kap_RR',
          'FLat_FL','FLat_FR','FLat_RL','FLat_RR',
          'FLon_FL','FLon_FR','FLon_RL','FLon_RR',
          'temp_FL','temp_FR','temp_RL','temp_RR',
          'mu_FL','mu_FR','mu_RL','mu_RR',
          'absMask','kerbMask','grassMask','posX','posZ','shutoSeg','shutoIdx','shutoLat','shutoWall'
        ].join('\t');
        return `${logHeader}\n\n${summary}\n\n${evBlock}\n\n[SAMPLES_TSV]\n${cols}\n${logSamples.join('\n')}`;
      }

      function recordTelemetryLogFrame(nowMs, realDt) {
        if (!logRecording) return;
        if (logSamples.length >= 18000) { stopTelemetryLog(); return; }
        const tSec = ((nowMs - logStartMs) / 1000).toFixed(3);
        const sinY = Math.sin(state.yaw), cosY = Math.cos(state.yaw);
        const vFwd = state.vx * sinY + state.vz * cosY;
        const vLat = state.vx * cosY - state.vz * sinY;
        const spd = Math.hypot(vFwd, vLat);
        const kmh = spd * 3.6;
        const bodySlipDeg = spd > 1.5 ? (Math.atan2(-vLat, Math.max(1.5, Math.abs(vFwd))) * 180 / Math.PI) : 0;
        const axG = (state.axLocal || 0) / 9.81;
        const azG = (state.azLocal || 0) / 9.81;
        const absB = Math.abs(bodySlipDeg);

        if (kmh > logStats.maxKmh) logStats.maxKmh = kmh;
        logStats.sumKmh += kmh;
        logStats.frames++;
        if ((state.brakePedalPos || 0) > 0.05) logStats.brkFrames++;
        if ((state.pedalPos || 0) > 0.85) logStats.fullThrFrames++;
        if (!state.isReverseGear && state.gear >= 1 && state.gear <= 5) logStats.gearFrames[state.gear - 1]++;
        if (Math.abs(axG) > logStats.maxLatG) logStats.maxLatG = Math.abs(axG);
        if (-azG > logStats.maxBrakeG) logStats.maxBrakeG = -azG;
        if (Math.abs(state.yawRate) > logStats.maxYawRate) logStats.maxYawRate = Math.abs(state.yawRate);
        if (absB > logStats.maxSlipDeg) logStats.maxSlipDeg = absB;
        const cs = state.contactScale !== undefined ? state.contactScale : 1.0;
        if (cs < logStats.minContactScale) logStats.minContactScale = cs;

        // Discrete events
        const kerbM = (state.wheelOnKerb ? ((state.wheelOnKerb[0]?1:0)|(state.wheelOnKerb[1]?2:0)|(state.wheelOnKerb[2]?4:0)|(state.wheelOnKerb[3]?8:0)) : 0);
        const grassM = (state.wheelOnGrass ? ((state.wheelOnGrass[0]?1:0)|(state.wheelOnGrass[1]?2:0)|(state.wheelOnGrass[2]?4:0)|(state.wheelOnGrass[3]?8:0)) : 0);
        const absM = (state.absActive ? ((state.absActive[0]?1:0)|(state.absActive[1]?2:0)|(state.absActive[2]?4:0)|(state.absActive[3]?8:0)) : 0);

        if (state.gear !== logPrevState.gear || !!state.isReverseGear !== logPrevState.rev) {
          logEvents.push(`${tSec}s	SHIFT	${logPrevState.rev?'R':logPrevState.gear} -> ${state.isReverseGear?'R':state.gear}	kmh=${kmh.toFixed(1)}	rpm=${Math.round(state.rpm)}`);
          logPrevState.gear = state.gear; logPrevState.rev = !!state.isReverseGear;
        }
        if (liveEvents.colHitTag && liveEvents.colHitTag !== logPrevState.colTag) {
          logStats.colHits = (logStats.colHits || 0) + 1;
          logEvents.push(`${tSec}s\tCOL_HIT\t${liveEvents.colHitTag}\tkmh=${kmh.toFixed(1)}\tpos=(${state.x.toFixed(2)},${state.z.toFixed(2)})`);
        }
        logPrevState.colTag = liveEvents.colHitTag || '';
        if (wallHitUntilMs > logPrevState.wallT) {
          logStats.wallHits++;
          logEvents.push(`${tSec}s	WALL_HIT	kmh=${kmh.toFixed(1)}	slip=${bodySlipDeg.toFixed(1)}deg	sector=${telemetry.nringSector || activeWorld}`);
          logPrevState.wallT = wallHitUntilMs;
        }
        if (kerbM !== logPrevState.kerb) {
          logEvents.push(`${tSec}s	KERB	mask=${kerbM}	kmh=${kmh.toFixed(1)}`);
          logPrevState.kerb = kerbM;
        }
        if (grassM !== logPrevState.grass) {
          logEvents.push(`${tSec}s	GRASS	mask=${grassM}	kmh=${kmh.toFixed(1)}`);
          logPrevState.grass = grassM;
        }
        if (absM !== logPrevState.abs) {
          if (absM > 0 && logPrevState.abs === 0) logStats.absCount = (logStats.absCount || 0) + 1;
          logEvents.push(`${tSec}s	ABS	mask=${absM}	kmh=${kmh.toFixed(1)}`);
          logPrevState.abs = absM;
        }
        if (absB > 25 && !logPrevState.spin) {
          logEvents.push(`${tSec}s	HIGH_SLIP	slip=${bodySlipDeg.toFixed(1)}deg	kmh=${kmh.toFixed(1)}	yawRate=${state.yawRate.toFixed(2)}`);
          logPrevState.spin = true;
        } else if (absB < 12) {
          logPrevState.spin = false;
        }
        if (cs < 0.5 && !logPrevState.unload) {
          logEvents.push(`${tSec}s	UNLOAD	contactScale=${cs.toFixed(3)}	kmh=${kmh.toFixed(1)}`);
          logPrevState.unload = true;
        } else if (cs > 0.75) {
          logPrevState.unload = false;
        }

        const sector = activeWorld === 'nring' ? (telemetry.nringSector || '-') : (activeWorld === 'touge' ? (telemetry.tougeSector || '-') : (activeWorld === 'circuit' ? (telemetry.circuitSector || '-') : activeWorld));
        const km = activeWorld === 'nring' ? (telemetry.nringKm || 0).toFixed(3) : '0.000';
        const rad2deg = 180 / Math.PI;
        const Fz = telemetry.Fz, aD = telemetry.alphaDeg, kap = telemetry.kappa, fL = telemetry.FLat, fN = telemetry.FLon, tp = state.tireTemp, mu = state.wheelSurfaceMu;
        const row = [
          tSec, (realDt * 1000).toFixed(1), activeWorld, sector, km,
          kmh.toFixed(1), vFwd.toFixed(2), vLat.toFixed(2), (state.yaw * rad2deg).toFixed(1), state.yawRate.toFixed(3), bodySlipDeg.toFixed(1),
          ((state.pitch || 0) * rad2deg).toFixed(2), ((state.roll || 0) * rad2deg).toFixed(2), ((state.heave || 0) * 1000).toFixed(1),
          (state.physY !== undefined ? state.physY : state.y).toFixed(3), state.y.toFixed(3), cs.toFixed(3),
          ((state.roadSlopeSin || 0) * 100).toFixed(2), ((state.trackBank || 0) * rad2deg).toFixed(2),
          keys.up?1:0, keys.down?1:0, keys.left?1:0, keys.right?1:0, (typeof joySteerVal !== 'undefined' ? joySteerVal : 0).toFixed(2),
          (state.pedalPos || 0).toFixed(2), (state.brakePedalPos || 0).toFixed(2), (state.ebrakePressure || 0).toFixed(2),
          Math.round(-(state.steerAngle / CAR_PARAMS.maxSteer) * 450), (state.steerAngle * rad2deg).toFixed(2),
          state.isReverseGear ? 'R' : state.gear, Math.round(state.rpm), (state.boost || 0).toFixed(2),
          telemetry.clutchState || 'LOCKED', (state.awdFrontShare !== undefined ? state.awdFrontShare : 0.42).toFixed(2),
          axG.toFixed(2), azG.toFixed(2), (state.tcsFactor !== undefined ? state.tcsFactor : 1).toFixed(2),
          Math.round(Fz[0]), Math.round(Fz[1]), Math.round(Fz[2]), Math.round(Fz[3]),
          aD[0].toFixed(1), aD[1].toFixed(1), aD[2].toFixed(1), aD[3].toFixed(1),
          kap[0].toFixed(3), kap[1].toFixed(3), kap[2].toFixed(3), kap[3].toFixed(3),
          Math.round(fL[0]), Math.round(fL[1]), Math.round(fL[2]), Math.round(fL[3]),
          Math.round(fN[0]), Math.round(fN[1]), Math.round(fN[2]), Math.round(fN[3]),
          Math.round(tp[0]), Math.round(tp[1]), Math.round(tp[2]), Math.round(tp[3]),
          mu[0].toFixed(2), mu[1].toFixed(2), mu[2].toFixed(2), mu[3].toFixed(2),
          absM, kerbM, grassM,
          state.x.toFixed(2), state.z.toFixed(2),
          (typeof shutoQueryHint !== 'undefined' && shutoQueryHint) ? shutoQueryHint.seg : '-',
          (typeof shutoQueryHint !== 'undefined' && shutoQueryHint) ? shutoQueryHint.i : -1,
          (typeof shutoQueryHint !== 'undefined' && shutoQueryHint && shutoQueryHint.lat !== undefined) ? shutoQueryHint.lat.toFixed(2) : '0',
          (typeof shutoQueryHint !== 'undefined' && shutoQueryHint) ? (shutoQueryHint.wallOn ? 1 : 0) : 0
        ].join('\t');
        if (logShutoMode) {
          const qH = (typeof shutoQueryHint !== 'undefined' && shutoQueryHint) ? shutoQueryHint : null;
          const mySeg = qH ? qH.seg : '-';
          const myIdx = qH ? (qH.i | 0) : -1;
          const myLat = (qH && qH.lat !== undefined) ? qH.lat : 0;
          const myHalf = (qH && qH.half !== undefined) ? qH.half : 6.5;
          const myKap = (qH && qH.kap !== undefined) ? qH.kap : 0;
          const thrNow = state.pedalPos || 0;
          const brkNow = state.brakePedalPos || 0;
          const steerDegNow = (state.steerAngle || 0) * (180 / Math.PI);
          const tNumNow = (nowMs - logStartMs) / 1000;
          logStats.durSec = Math.max(logStats.durSec || 0, tNumNow);
          logStats.sumAbsSteer = (logStats.sumAbsSteer || 0) + Math.abs(steerDegNow);
          if (Math.abs(steerDegNow) > (logStats.maxSteerDeg || 0)) logStats.maxSteerDeg = Math.abs(steerDegNow);
          if (logStats.prevSteerDeg !== null && logStats.prevT !== null) {
            const dtM = Math.max(0.01, tNumNow - logStats.prevT);
            const sRate = Math.abs(steerDegNow - logStats.prevSteerDeg) / dtM;
            if (sRate > (logStats.maxSteerRate || 0)) logStats.maxSteerRate = sRate;
            if (sRate >= 25.0) logStats.jerkyFrames = (logStats.jerkyFrames || 0) + 1;
            if (steerDegNow * logStats.prevSteerDeg < 0 && Math.abs(steerDegNow - logStats.prevSteerDeg) >= 2.0) logStats.steerFlips = (logStats.steerFlips || 0) + 1;
          }
          logStats.prevSteerDeg = steerDegNow;
          logStats.prevT = tNumNow;
          if (Math.abs(myLat) > 0.9 && Math.abs(myLat) < 2.6) logStats.straddleFrames = (logStats.straddleFrames || 0) + 1;
          if (Math.abs(myLat) >= Math.max(4.0, myHalf - 1.5)) logStats.nearWallFrames = (logStats.nearWallFrames || 0) + 1;
          if (brkNow >= 0.50) logStats.heavyBrkFrames = (logStats.heavyBrkFrames || 0) + 1;
          if (thrNow > 0.05 && brkNow > 0.05) logStats.pedOverlapFrames = (logStats.pedOverlapFrames || 0) + 1;
          const psM = (typeof shutoAutoPlanState !== 'undefined' && shutoAutoPlanState) ? shutoAutoPlanState : null;
          if (psM && psM.why) logStats.whyCounts[psM.why] = (logStats.whyCounts[psM.why] || 0) + 1;
          if (psM && typeof psM.goalLat === 'number') {
            if (logStats.prevGoalLat !== null && Math.abs(psM.goalLat - logStats.prevGoalLat) >= 1.5) logStats.goalFlips = (logStats.goalFlips || 0) + 1;
            logStats.prevGoalLat = psM.goalLat;
          }

          // Brake onset / release event logging
          if (brkNow > 0.06 && !logPrevState.brkOn) {
            logPrevState.brkOn = true;
            logPrevState.brkPeak = brkNow;
            logPrevState.brkStartT = tSec;
            logPrevState.brkStartKmh = kmh;
          } else if (logPrevState.brkOn) {
            if (brkNow > logPrevState.brkPeak) logPrevState.brkPeak = brkNow;
            if (brkNow <= 0.03) {
              logPrevState.brkOn = false;
              const psB = (typeof shutoAutoPlanState !== 'undefined' && shutoAutoPlanState) ? shutoAutoPlanState : null;
              const autoBrkInfo = psB ? `\twhy=${psB.why}\ttgt=${psB.tgtSpdKmh}\tfDist=${psB.fDist}` : '';
              logEvents.push(`${logPrevState.brkStartT}s->${tSec}s\tBRAKE\tkmh=${logPrevState.brkStartKmh.toFixed(0)}->${kmh.toFixed(0)}\tpeak=${logPrevState.brkPeak.toFixed(2)}\tseg=${mySeg}\tkap=${myKap.toFixed(4)}${autoBrkInfo}`);
            }
          }

          // Track nearby traffic cars & detect PASS events
          const nearCars = [];
          if (typeof shutoTrafficCars !== 'undefined' && typeof shutoRoadObj !== 'undefined' && shutoRoadObj && qH) {
            const myArr = shutoRoadObj.nodes[mySeg];
            const myN = myArr ? myArr.length : 1;
            const myClosed = (mySeg === 'main' || mySeg === 'main_in' || mySeg === 'oval_pa');
            const isNightRec = (typeof timeOfDay !== 'undefined' && timeOfDay === 'night');
            for (let ti = 0; ti < shutoTrafficCars.length; ti++) {
              if ((shutoTrafficCars[ti].seg === 'main' || shutoTrafficCars[ti].seg === 'main_in') && (isNightRec ? ((ti % 9) >= 4) : ((ti % 3) === 2))) continue;
              const tc = shutoTrafficCars[ti];
              if (tc.seg !== mySeg) continue;
              let dNode = tc.nodeF - myIdx;
              if (myClosed) { if (dNode < -myN * 0.5) dNode += myN; if (dNode > myN * 0.5) dNode -= myN; }
              const ds = dNode * 2.0;
              const prevDs = logTrafficPrevDs.get(ti);
              logTrafficPrevDs.set(ti, ds);
              if (prevDs !== undefined && prevDs > 0 && prevDs < 25 && ds <= 0 && ds > -15 && Math.abs(tc.laneOff - myLat) < 10.0) {
                const latGap = Math.abs(tc.laneOff - myLat);
                const carKmh = (tc.speedMps || 20) * 3.6;
                const relKmh = kmh - carKmh;
                const _tPassNow = Number(tSec);
                const _lastPassT = logTrafficLastPassT.get(ti);
                if (relKmh > 5 && (_lastPassT === undefined || (_tPassNow - _lastPassT) >= 2.5)) {
                  logTrafficLastPassT.set(ti, _tPassNow);
                  logStats.passes++;
                  if (latGap < logStats.minPassLatGap) logStats.minPassLatGap = latGap;
                  logStats.sumPassRelKmh += relKmh;
                  logStats.sumPassThr += thrNow;
                  logEvents.push(`${tSec}s\tPASS\t#${ti}\tkmh=${kmh.toFixed(0)}(+${relKmh.toFixed(0)})\tlatGap=${latGap.toFixed(2)}m\tmyLat=${myLat.toFixed(2)}\tcarLat=${tc.laneOff.toFixed(2)}\tthr=${thrNow.toFixed(2)}\tbrk=${brkNow.toFixed(2)}\tsteer=${steerDegNow.toFixed(1)}deg\tkap=${myKap.toFixed(4)}`);
                }
              }
              if (ds > -15 && ds < 220) {
                const _tcLatLog = (typeof tc._actualLat === 'number') ? tc._actualLat : (tc.laneOff || 0);
                nearCars.push({ ds, lat: _tcLatLog, kmh: (tc.speedMps || 20) * 3.6 });
              }
            }
            nearCars.sort((a, b) => Math.abs(a.ds) - Math.abs(b.ds));
          }

          if ((logSamples.length === 0) || ((logSkipCnt = (logSkipCnt || 0) + 1) % 4 === 0)) {
            const n1 = nearCars[0], n2 = nearCars[1], n3 = nearCars[2];
            const psA = (typeof shutoAutoPlanState !== 'undefined' && shutoAutoPlanState && typeof shutoAutoMode !== 'undefined' && shutoAutoMode !== 'off') ? shutoAutoPlanState : null;
            const shRow = [
              tSec, kmh.toFixed(1), mySeg, myIdx, myLat.toFixed(2), myHalf.toFixed(2), myKap.toFixed(5),
              thrNow.toFixed(2), brkNow.toFixed(2), steerDegNow.toFixed(2),
              state.isReverseGear ? 'R' : state.gear, Math.round(state.rpm),
              (typeof shutoAutoMode !== 'undefined' ? shutoAutoMode : 'off'),
              psA ? psA.why : '-', psA ? psA.tgtSpdKmh : '-', psA ? psA.goalLat.toFixed(2) : '-', psA ? psA.fDist.toFixed(1) : '-',
              n1 ? n1.ds.toFixed(1) : '-', n1 ? n1.lat.toFixed(2) : '-', n1 ? n1.kmh.toFixed(0) : '-',
              n2 ? n2.ds.toFixed(1) : '-', n2 ? n2.lat.toFixed(2) : '-', n2 ? n2.kmh.toFixed(0) : '-',
              n3 ? n3.ds.toFixed(1) : '-', n3 ? n3.lat.toFixed(2) : '-', n3 ? n3.kmh.toFixed(0) : '-',
              nearCars.length > 0 ? nearCars.slice(0, 25).map(c => `${c.ds.toFixed(1)},${c.lat.toFixed(2)},${c.kmh.toFixed(0)}`).join(';') : '-'
            ].join('\t');
            logSamples.push(shRow);
          }
          if (logPoliceMode && logPoliceStats && typeof shutoPoliceUnits !== 'undefined' && shutoPoliceUnits.length > 0) {
            const _recPolSample = (logSamples.length === 1) || ((logSkipCnt % 4) === 0);
            if (shutoPoliceUnits.length > logPoliceStats.maxUnits) logPoliceStats.maxUnits = shutoPoliceUnits.length;
            for (let pi = 0; pi < shutoPoliceUnits.length; pi++) {
              const pu = shutoPoliceUnits[pi];
              if (!pu) continue;
              const pKmh = (pu.spd || 0) * 3.6;
              const pYawDeg = (pu._yawOff || 0) * 57.29578;
              const pVlat = Math.abs(pu._vLat || 0);
              let pDs = 0, pDist = 9999;
              if (pu.seg === mySeg && typeof shutoRoadObj !== 'undefined' && shutoRoadObj && shutoRoadObj.nodes && shutoRoadObj.nodes[mySeg]) {
                const _pArr = shutoRoadObj.nodes[mySeg];
                const _pN = _pArr ? _pArr.length : 1;
                const _pClosed = (mySeg === 'main' || mySeg === 'main_in' || mySeg === 'oval_pa');
                let dnP = myIdx - pu.idxF;
                if (_pClosed) { if (dnP < -_pN * 0.5) dnP += _pN; if (dnP > _pN * 0.5) dnP -= _pN; }
                pDs = dnP * 2.0;
                pDist = Math.hypot(pDs, myLat - (pu.lat || 0));
              }
              logPoliceStats.frames++;
              logPoliceStats.sumKmh += pKmh;
              if (pKmh > logPoliceStats.maxKmh) logPoliceStats.maxKmh = pKmh;
              if (pDist < logPoliceStats.minDist) logPoliceStats.minDist = pDist;
              if (Math.abs(pYawDeg) > logPoliceStats.maxYawDeg) logPoliceStats.maxYawDeg = Math.abs(pYawDeg);
              if (pVlat > logPoliceStats.maxLatV) logPoliceStats.maxLatV = pVlat;
              if (pu._logWallHit) {
                pu._logWallHit = false;
                logPoliceStats.wallHits++;
                logEvents.push(`${tSec}s\tPOL_WALL\t#P${pi}\tkmh=${pKmh.toFixed(1)}\tseg=${pu.seg}\tidx=${Math.floor(pu.idxF)}\tlat=${(pu.lat || 0).toFixed(2)}`);
              }
              if (pu._logTrafHit) {
                pu._logTrafHit = false;
                logPoliceStats.trafHits++;
                logEvents.push(`${tSec}s\tPOL_COL\t#P${pi}\tkmh=${pKmh.toFixed(1)}\tseg=${pu.seg}\tidx=${Math.floor(pu.idxF)}\tlat=${(pu.lat || 0).toFixed(2)}`);
              }
              if (_recPolSample) {
                logPoliceSamples.push([
                  tSec, `P${pi}`, pKmh.toFixed(1), pDs.toFixed(1), (pDist < 9000 ? pDist.toFixed(1) : '-'),
                  pu.seg, Math.floor(pu.idxF), (pu.lat || 0).toFixed(2),
                  (typeof pu._planLat === 'number' ? pu._planLat.toFixed(2) : '-'),
                  (typeof pu._targetLatLag === 'number' ? pu._targetLatLag.toFixed(2) : '-'),
                  ((pu._steer || 0) * 57.29578).toFixed(2), pYawDeg.toFixed(2),
                  (pu._vLat || 0).toFixed(2), (typeof pu._gear === 'number' ? pu._gear + 1 : '-'), (pu.dir || 1)
                ].join('\t'));
              }
            }
          }
        } else {
          if ((logSamples.length === 0) || ((logSkipCnt = (logSkipCnt || 0) + 1) % 4 === 0)) logSamples.push(row);
        }
        if ((logSamples.length & 7) === 0) updateLogButtonsUI();
      }

      if (btnLogRec) {
        btnLogRec.addEventListener('click', () => {
          if (logRecording) stopTelemetryLog();
          else startTelemetryLog();
        });
      }
      if (btnLogCopy) {
        btnLogCopy.addEventListener('click', async () => {
          const txt = buildTelemetryLogText();
          let copied = false;
          try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
              await navigator.clipboard.writeText(txt);
              copied = true;
            }
          } catch (_) {}
          if (copied) {
            btnLogCopy.textContent = 'COPIED!';
            setTimeout(updateLogButtonsUI, 1400);
          } else if (logCopyModal && logCopyTA) {
            logCopyTA.value = txt;
            logCopyModal.classList.remove('hidden');
            logCopyTA.focus();
            logCopyTA.select();
            if (logCopyStatus) logCopyStatus.textContent = `${logSamples.length}サンプル / ${txt.length}文字`;
          }
        });
      }
      document.getElementById('btn-log-modal-close')?.addEventListener('click', () => logCopyModal?.classList.add('hidden'));
      document.getElementById('btn-log-modal-copy')?.addEventListener('click', () => {
        if (!logCopyTA) return;
        logCopyTA.focus();
        logCopyTA.select();
        try { document.execCommand('copy'); if (logCopyStatus) logCopyStatus.textContent = 'コピーしました！'; } catch (_) {}
      });

      // powerMode declared earlier at renderer init
      let lastPowerRenderMs = 0;
      let ultraNaviCounter = 0;
      const selectPowerModeEl = document.getElementById('select-power-mode');
      const powerModeBadgeEl = document.getElementById('power-mode-badge');
      const powerModeDescEl = document.getElementById('power-mode-desc');

      function getEffectiveCameraFar(baseFar) {
        if (powerMode === 'ultra') return Math.min(baseFar, 420);
        if (powerMode === 'eco') return Math.min(baseFar, 680);
        return baseFar;
      }

      function applyPowerMode(mode, skipSave) {
        rendererState.powerMode = (mode === 'eco' || mode === 'ultra') ? mode : 'normal';
        if (selectPowerModeEl && selectPowerModeEl.value !== powerMode) {
          selectPowerModeEl.value = powerMode;
        }
        if (powerMode === 'ultra') {
          renderer.setPixelRatio(0.50);
          renderer.shadowMap.enabled = false;
          sunLight.castShadow = false;
          camera.far = 420;
          skyDomeMesh.scale.setScalar(0.42);
          smokeMesh.visible = false;
          valleyMistMesh.visible = false;
          if (powerModeBadgeEl) {
            powerModeBadgeEl.textContent = '超絶節電';
            powerModeBadgeEl.className = 'mono text-[10px] px-2 py-0.5 rounded-[2px] border border-emerald-400/50 bg-emerald-500/20 text-emerald-300 font-bold';
          }
          if (powerModeDescEl) {
            powerModeDescEl.textContent = '20fps制限・待機10fps・解像度0.5x・影/煙/霧/PiP全OFFでバッテリー消費を最小限に抑えます。';
          }
        } else if (powerMode === 'eco') {
          renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobileLike ? 0.80 : 0.95));
          renderer.shadowMap.enabled = false;
          sunLight.castShadow = false;
          camera.far = 680;
          skyDomeMesh.scale.setScalar(0.72);
          smokeMesh.visible = true;
          valleyMistMesh.visible = (activeWorld === 'touge' || activeWorld === 'nring');
          if (powerModeBadgeEl) {
            powerModeBadgeEl.textContent = '節電 30FPS';
            powerModeBadgeEl.className = 'mono text-[10px] px-2 py-0.5 rounded-[2px] border border-sky-400/40 bg-sky-500/15 text-sky-300 font-bold';
          }
          if (powerModeDescEl) {
            powerModeDescEl.textContent = '30fps上限・影OFF・解像度80%で発熱と消費電力を抑えます。';
          }
        } else {
          renderer.setPixelRatio(getNormalPixelRatio());
          renderer.shadowMap.enabled = true;
          sunLight.castShadow = true;
          renderer.shadowMap.needsUpdate = true;
          camera.far = 950;
          skyDomeMesh.scale.setScalar(1.0);
          smokeMesh.visible = true;
          valleyMistMesh.visible = (activeWorld === 'touge' || activeWorld === 'nring');
          if (powerModeBadgeEl) {
            powerModeBadgeEl.textContent = '通常';
            powerModeBadgeEl.className = 'mono text-[10px] px-2 py-0.5 rounded-[2px] border border-white/15 bg-white/5 text-zinc-300 font-bold';
          }
          if (powerModeDescEl) {
            powerModeDescEl.textContent = '標準の描画品質とフレームレートで動作します。';
          }
        }
        handleResize();
        if (typeof applyCamColorGrade === 'function') applyCamColorGrade();
        if (!skipSave) {
          UmouSettings.set('powerMode', powerMode);
        }
      }
      if (selectPowerModeEl) {
        selectPowerModeEl.addEventListener('change', () => applyPowerMode(selectPowerModeEl.value));
      }
      const savedPowerMode = UmouSettings.get('powerMode', 'normal');
      if (savedPowerMode && savedPowerMode !== 'normal') applyPowerMode(savedPowerMode, true);

      // ============================================================
      // ONLINE MULTIPLAYER ENGINE (MAX 6 PLAYERS, HOST-RELAY WEBRTC)
      // ============================================================

export { FIXED_DT, MAX_STEPS_PER_FRAME, physicsAcc, lastTime, shadowFrameParity, wrongWayStreak, wallHitUntilMs, wallHitLostPts, padPendingImpact, logRecording, logPoliceMode, recordTelemetryLogFrame, lastPowerRenderMs, ultraNaviCounter, getEffectiveCameraFar, applyPowerMode };
