import "../graphics/effects.js";
import { activeWorld, rendererState } from "../graphics/renderer.js";
import { pauseActive, inputState } from "../core/input.js";
import { state } from "../core/state.js";
import { menuActive, menuState } from "../ui/menu.js";

export const engineState = {
  get prevHandbrakeAudio() { return prevHandbrakeAudio; }, set prevHandbrakeAudio(value) { prevHandbrakeAudio = value; },
};

let audioCtx = null;
      let masterGain = null;
      let masterComp = null;

      let noiseBufferGlobal = null;
      let isMuted = false;
      let lastImpactAudioTime = 0;
      let prevHandbrakeAudio = false;

      const CAR_ACOUSTIC_PROFILES = {
        r33: {
          carId: 'r33', cylinders: 6,
          // RB26DETT: deeply muffled twin-turbo + 60.5mm front pipe + JASMA resonator (warm, zero chiptune buzz)
          cylLengthsM:    [0.52, 0.48, 0.50, 0.52, 0.48, 0.50],
          cylGains:       [1.01, 0.99, 1.02, 1.01, 0.99, 1.02],
          cylBrightness:  [0.98, 0.97, 0.98, 0.98, 0.97, 0.98],
          cylPulseWidths: [2.36, 2.38, 2.35, 2.38, 2.36, 2.35],
          frontPipeM: 1.62, tailPipeM: 0.66, helmholtzHz: 62, intakeHelmholtzHz: 185,
          exhaustDamp: 0.88, turboBlades: 10, gearTeeth: [14, 19, 24, 28, 32]
        },
        jdm: {
          carId: 'jdm', cylinders: 4,
          cylLengthsM:    [0.46, 0.44, 0.45, 0.47],
          cylGains:       [1.01, 0.98, 1.02, 0.99],
          cylBrightness:  [0.99, 0.97, 0.99, 0.98],
          cylPulseWidths: [2.38, 2.40, 2.36, 2.40],
          frontPipeM: 1.44, tailPipeM: 0.58, helmholtzHz: 78, intakeHelmholtzHz: 175,
          exhaustDamp: 0.85, turboBlades: 9, gearTeeth: [13, 18, 23, 27, 31]
        },
        kei: {
          carId: 'kei', cylinders: 3,
          cylLengthsM:    [0.34, 0.35, 0.345],
          cylGains:       [1.00, 0.98, 1.01],
          cylBrightness:  [1.02, 0.99, 1.01],
          cylPulseWidths: [2.35, 2.38, 2.32],
          frontPipeM: 0.92, tailPipeM: 0.28, helmholtzHz: 158, intakeHelmholtzHz: 230,
          exhaustDamp: 0.80, turboBlades: 0, gearTeeth: [12, 17, 22, 26, 30]
        },
        cc0: {
          carId: 'cc0', cylinders: 4,
          cylLengthsM:    [0.48, 0.46, 0.47, 0.49],
          cylGains:       [1.00, 0.98, 1.02, 0.99],
          cylBrightness:  [1.01, 0.99, 1.01, 0.98],
          cylPulseWidths: [2.20, 2.24, 2.18, 2.22],
          frontPipeM: 1.38, tailPipeM: 0.52, helmholtzHz: 88, intakeHelmholtzHz: 188,
          exhaustDamp: 0.83, turboBlades: 9, gearTeeth: [14, 19, 24, 28, 32]
        },
        hatch: {
          carId: 'hatch', cylinders: 4,
          cylLengthsM:    [0.44, 0.43, 0.45, 0.44],
          cylGains:       [1.00, 0.99, 1.01, 0.99],
          cylBrightness:  [1.01, 1.00, 1.01, 0.99],
          cylPulseWidths: [2.24, 2.26, 2.22, 2.25],
          frontPipeM: 1.18, tailPipeM: 0.38, helmholtzHz: 142, intakeHelmholtzHz: 210,
          exhaustDamp: 0.84, turboBlades: 0, gearTeeth: [13, 18, 23, 27, 31]
        },
        coupe: {
          carId: 'coupe', cylinders: 4,
          cylLengthsM:    [0.45, 0.43, 0.44, 0.46],
          cylGains:       [1.01, 0.98, 1.02, 0.99],
          cylBrightness:  [1.02, 1.00, 1.02, 1.00],
          cylPulseWidths: [2.18, 2.22, 2.16, 2.20],
          frontPipeM: 1.32, tailPipeM: 0.50, helmholtzHz: 96, intakeHelmholtzHz: 205,
          exhaustDamp: 0.82, turboBlades: 0, gearTeeth: [14, 19, 24, 28, 32]
        },
        crown: {
          carId: 'crown', cylinders: 6,
          cylLengthsM:    [0.54, 0.53, 0.55, 0.52, 0.54, 0.53],
          cylGains:       [1.00, 0.99, 1.01, 0.98, 1.00, 0.99],
          cylBrightness:  [0.98, 0.97, 0.99, 0.97, 0.98, 0.98],
          cylPulseWidths: [2.28, 2.30, 2.26, 2.31, 2.28, 2.29],
          frontPipeM: 1.58, tailPipeM: 0.62, helmholtzHz: 66, intakeHelmholtzHz: 168,
          exhaustDamp: 0.88, turboBlades: 0, gearTeeth: [14, 19, 24, 28, 33]
        },
        mitsu_i: {
          carId: 'mitsu_i', cylinders: 3,
          cylLengthsM:    [0.33, 0.34, 0.335],
          cylGains:       [1.00, 0.98, 1.01],
          cylBrightness:  [1.01, 0.99, 1.00],
          cylPulseWidths: [2.32, 2.35, 2.30],
          frontPipeM: 0.84, tailPipeM: 0.26, helmholtzHz: 150, intakeHelmholtzHz: 222,
          exhaustDamp: 0.83, turboBlades: 7, gearTeeth: [12, 17, 22, 26, 30]
        },
        mitsu_i_cup: {
          carId: 'mitsu_i_cup', cylinders: 3,
          cylLengthsM:    [0.33, 0.34, 0.335],
          cylGains:       [1.01, 0.99, 1.02],
          cylBrightness:  [1.03, 1.00, 1.02],
          cylPulseWidths: [2.26, 2.29, 2.24],
          frontPipeM: 0.86, tailPipeM: 0.30, helmholtzHz: 142, intakeHelmholtzHz: 215,
          exhaustDamp: 0.80, turboBlades: 9, gearTeeth: [12, 17, 22, 26, 30]
        },
        wagonr_custom: {
          carId: 'wagonr_custom', cylinders: 3,
          cylLengthsM:    [0.36, 0.35, 0.37],
          cylGains:       [1.02, 0.98, 1.02],
          cylBrightness:  [1.03, 1.00, 1.02],
          cylPulseWidths: [2.22, 2.26, 2.20],
          frontPipeM: 1.06, tailPipeM: 0.46, helmholtzHz: 86, intakeHelmholtzHz: 205,
          exhaustDamp: 0.78, turboBlades: 9, gearTeeth: [12, 17, 22, 26, 30]
        }
      };

      let spatialConvolver = null, spatialWetGain = null, spatialDryGain = null;
      let tunnelConvolver = null, tunnelWetGain = null, reverbDampLP = null, cabinFilter = null;
      let lastIrWorld = '';
      function buildProceduralIR(ctx, worldName) {
        const sr = ctx.sampleRate;
        const isTunnel = worldName === 'tunnel';
        const isDocks = worldName === 'docks';
        const dur = isTunnel ? 1.05 : (isDocks ? 0.44 : 0.26);
        const len = Math.floor(sr * dur);
        const buf = ctx.createBuffer(2, len, sr);
        const tapsL = isTunnel
          ? [[0.008, 0.52], [0.019, 0.44], [0.033, 0.36], [0.054, 0.29], [0.082, 0.22], [0.125, 0.16], [0.185, 0.11]]
          : (isDocks
            ? [[0.013, 0.44], [0.028, 0.32], [0.046, 0.23], [0.072, 0.15], [0.110, 0.09]]
            : [[0.016, 0.24], [0.039, 0.12], [0.071, 0.06]]);
        const tapsR = isTunnel
          ? [[0.011, 0.50], [0.023, 0.42], [0.039, 0.34], [0.061, 0.27], [0.091, 0.20], [0.138, 0.14], [0.198, 0.10]]
          : (isDocks
            ? [[0.017, 0.41], [0.034, 0.30], [0.053, 0.21], [0.081, 0.14], [0.121, 0.08]]
            : [[0.021, 0.22], [0.047, 0.11], [0.080, 0.05]]);
        const decay = isTunnel ? 3.9 : (isDocks ? 10.5 : 17.5);
        const tailAmp = isTunnel ? 0.15 : (isDocks ? 0.085 : 0.032);
        for (let c = 0; c < 2; c++) {
          const ch = buf.getChannelData(c);
          const taps = c === 0 ? tapsL : tapsR;
          for (let k = 0; k < taps.length; k++) {
            const idx = Math.min(len - 1, Math.floor(taps[k][0] * sr));
            ch[idx] += taps[k][1];
          }
          let seed = c === 0 ? 135792468 : 246813579;
          let lp = 0;
          const lpAlpha = isTunnel ? 0.28 : (isDocks ? 0.45 : 0.55);
          for (let i = 1; i < len; i++) {
            seed = (seed * 1664525 + 1013904223) | 0;
            const n = ((seed >>> 0) / 4294967296) * 2 - 1;
            lp += (n - lp) * lpAlpha;
            const tSec = i / sr;
            ch[i] += lp * Math.exp(-decay * tSec) * tailAmp;
          }
        }
        return buf;
      }

      function updateSpatialIR(worldName) {
        if (!audioCtx || !spatialConvolver || lastIrWorld === worldName) return;
        lastIrWorld = worldName;
        spatialConvolver.buffer = buildProceduralIR(audioCtx, worldName);
        if (spatialWetGain) {
          spatialWetGain.gain.setTargetAtTime(worldName === 'docks' ? 0.10 : 0.04, audioCtx.currentTime, 0.08);
        }
      }

      function syncAudioListenerFromCamera(cam) {
        if (!audioCtx || !audioCtx.listener || !cam) return;
        const l = audioCtx.listener;
        const t = audioCtx.currentTime;
        cam.updateMatrixWorld();
        const me = cam.matrixWorld.elements;
        const fx = -me[8], fy = -me[9], fz = -me[10];
        const ux = me[4], uy = me[5], uz = me[6];
        if (l.positionX && l.forwardX && l.upX) {
          l.positionX.setValueAtTime(cam.position.x, t);
          l.positionY.setValueAtTime(cam.position.y, t);
          l.positionZ.setValueAtTime(cam.position.z, t);
          l.forwardX.setValueAtTime(fx, t);
          l.forwardY.setValueAtTime(fy, t);
          l.forwardZ.setValueAtTime(fz, t);
          l.upX.setValueAtTime(ux, t);
          l.upY.setValueAtTime(uy, t);
          l.upZ.setValueAtTime(uz, t);
        } else {
          if (typeof l.setPosition === 'function') l.setPosition(cam.position.x, cam.position.y, cam.position.z);
          if (typeof l.setOrientation === 'function') l.setOrientation(fx, fy, fz, ux, uy, uz);
        }
      }

      // Reusable DSP kernel (used directly on main-thread fallback AND serialized to AudioWorklet)

        const audioDebugState = {
        exh: 1, int: 1, mech: 1, gear: 1, turbo: 1,
        intakeRelGain: 0.10 // subtle natural airbox induction
      };

      class WaveguideEngineKernel {
        constructor(sr) {
          this.sr = sr || 48000;
          this.crankPhase = 0;
          this.rngState = 1234567;
          // Exhaust & Intake waveguide ring buffers (ZERO GC)
          this.cylFwd = Array.from({length: 6}, () => new Float32Array(512));
          this.cylBack = Array.from({length: 6}, () => new Float32Array(512));
          this.cylPtr = new Int32Array(6);
          this.fpFwd = new Float32Array(2048);
          this.fpBack = new Float32Array(2048);
          this.fpPtr = 0;
          this.tpFwd = new Float32Array(1024);
          this.tpBack = new Float32Array(1024);
          this.tpPtr = 0;

          // 5 Independent Spatial Emitter Propagation Ring Buffers (32768 smp = 0.68s = 234m at 48kHz)
          this.EMIT_MASK = 32767;
          this.emitBufs = Array.from({length: 5}, () => new Float32Array(32768));
          this.emitPtr = 0;

          // Per-emitter smoothed spatial path parameters (L, R, Ground, Wall, AirLP)
          this.sDelL = new Float32Array([480, 480, 480, 480, 480]);
          this.sDelR = new Float32Array([480, 480, 480, 480, 480]);
          this.sGainL = new Float32Array([0.5, 0.2, 0.2, 0.15, 0.15]);
          this.sGainR = new Float32Array([0.5, 0.2, 0.2, 0.15, 0.15]);
          this.sDelGnd = new Float32Array([520, 520, 520, 520, 520]);
          this.sGainGnd = new Float32Array([0.1, 0.05, 0.05, 0.04, 0.04]);
          this.sDelWall = new Float32Array([1400, 1400, 1400, 1400, 1400]);
          this.sGainWall = new Float32Array([0, 0, 0, 0, 0]);
          this.sAirAlpha = new Float32Array([0.85, 0.85, 0.85, 0.85, 0.85]);

          this.tDelL = new Float32Array([480, 480, 480, 480, 480]);
          this.tDelR = new Float32Array([480, 480, 480, 480, 480]);
          this.tGainL = new Float32Array([0.5, 0.2, 0.2, 0.15, 0.15]);
          this.tGainR = new Float32Array([0.5, 0.2, 0.2, 0.15, 0.15]);
          this.tDelGnd = new Float32Array([520, 520, 520, 520, 520]);
          this.tGainGnd = new Float32Array([0.1, 0.05, 0.05, 0.04, 0.04]);
          this.tDelWall = new Float32Array([1400, 1400, 1400, 1400, 1400]);
          this.tGainWall = new Float32Array([0, 0, 0, 0, 0]);
          this.tAirAlpha = new Float32Array([0.85, 0.85, 0.85, 0.85, 0.85]);

          this.lpAirL = new Float32Array(5);
          this.lpAirR = new Float32Array(5);

          // Filter & Resonator states
          this.lpExh = 0; this.lpExh2 = 0; this.lpExh3 = 0; this.lpExh4 = 0; this.lpGas = 0; this.lpWall = 0; this.lpTurb = 0;
          this.dcXL = 0; this.dcYL = 0; this.dcXR = 0; this.dcYR = 0;
          this.micHpXL = 0; this.micHpYL = 0; this.micHpXR = 0; this.micHpYR = 0;
          this.camWindLp = 0; this.windHissHp = 0; this.windBandLp = 0;
          this.tireScrubLp = 0; this.tireScrubHp = 0;
          this.kerbPhase = 0; this.kerbThumpEnv = 0; this.kerbRes = 0; this.kerbResV = 0;
          this.gravelLp = 0; this.gravelPing = 0; this.gravelBp = 0; this.iceLp = 0;
          this.scrapeBp1 = 0; this.scrapeBp2 = 0; this.scrapeLp0 = 0; this.brakePhase = 0;
          this.sTireL = 0; this.sTireR = 0; this.sTirePitch = 0.5;
          // 4-wheel real-time dynamic tire synthesis states (ZERO GC)
          this.wSlip = new Float32Array(4); this.tWSlip = new Float32Array(4);
          this.wLoad = new Float32Array([0.7, 0.7, 0.7, 0.7]); this.tWLoad = new Float32Array([0.7, 0.7, 0.7, 0.7]);
          this.wDry = new Float32Array([1, 1, 1, 1]); this.tWDry = new Float32Array([1, 1, 1, 1]);
          this.wPan = new Float32Array([-0.5, 0.5, -0.5, 0.5]); this.tWPan = new Float32Array([-0.5, 0.5, -0.5, 0.5]);
          this.wGain = new Float32Array([0.6, 0.6, 0.6, 0.6]); this.tWGain = new Float32Array([0.6, 0.6, 0.6, 0.6]);
          this.wAir = new Float32Array([0.85, 0.85, 0.85, 0.85]); this.tWAir = new Float32Array([0.85, 0.85, 0.85, 0.85]);
          this.tSpdMs = 0; this.sSpdMs = 0; this.tCompPitch = 1.0;
          this.wSqPh = new Float32Array(4);
          this.wSqPh2 = new Float32Array([0.21, 0.53, 0.79, 0.11]);
          this.wSqPh3 = new Float32Array([0.67, 0.14, 0.42, 0.88]);
          this.wCtrlLp = new Float32Array(4);
          this.wCtrlLp2 = new Float32Array(4);
          this.wLugZ = new Float32Array(4);
          this.wM1X = new Float32Array(4); this.wM1V = new Float32Array(4);
          this.wM2X = new Float32Array(4); this.wM2V = new Float32Array(4);
          this.wJudPh = new Float32Array([0.1, 0.37, 0.63, 0.89]);
          this.wJudJitter = new Float32Array([1.0, 1.03, 0.97, 1.05]);
          this.wTreadPh = new Float32Array([0.0, 0.25, 0.5, 0.75]);
          this.wWanderPh = new Float32Array([0.0, 1.4, 2.7, 4.1]);
          this.wScLp = new Float32Array(4); this.wScBp = new Float32Array(4);
          this.wBp1Lp = new Float32Array(4); this.wBp1Bp = new Float32Array(4);
          this.wBp1bLp = new Float32Array(4); this.wBp1bBp = new Float32Array(4);
          this.wBp2Lp = new Float32Array(4); this.wBp2Bp = new Float32Array(4);
          this.wBp2bLp = new Float32Array(4); this.wBp2bBp = new Float32Array(4);
          this.wWellLp = new Float32Array(4); this.wWellBp = new Float32Array(4);
          this.wAirLpL = new Float32Array(4); this.wAirLpR = new Float32Array(4);
          this.sWet = 0; this.sIce = 0; this.sKerb = 0; this.sKerbPan = 0; this.sKerbHz = 20;
          this.sGrass = 0; this.sScrape = 0; this.sScrapePan = 0; this.sBrakeSq = 0;
          this.tTireL = 0; this.tTireR = 0; this.tTirePitch = 0.5;
          this.tWet = 0; this.tIce = 0; this.tKerb = 0; this.tKerbPan = 0; this.tKerbHz = 20;
          this.tGrass = 0; this.tScrape = 0; this.tScrapePan = 0; this.tBrakeSq = 0;
          this.helmX1 = 0; this.helmX2 = 0; this.helmY1 = 0; this.helmY2 = 0;
          this.inResX1 = 0; this.inResX2 = 0; this.inResY1 = 0; this.inResY2 = 0;
          this.turbPhase = 0; this.gearPhase = 0; this.bovPhase = 0;
          this.cylJitter = new Float32Array([1.0, 0.98, 1.02, 0.99, 1.01, 0.97]);
          this.cylPrevP = new Float32Array(6);
          this.popEnv = 0; this.overrunArm = 0; this.prevThrAudio = 0;
          this.bodyResX1 = 0; this.bodyResX2 = 0; this.bodyResY1 = 0; this.bodyResY2 = 0;
          this.subResX1 = 0; this.subResX2 = 0; this.subResY1 = 0; this.subResY2 = 0;
          this.fm42X1 = 0; this.fm42X2 = 0; this.fm42Y1 = 0; this.fm42Y2 = 0;
          this.fm195X1 = 0; this.fm195X2 = 0; this.fm195Y1 = 0; this.fm195Y2 = 0;
          this.fm420X1 = 0; this.fm420X2 = 0; this.fm420Y1 = 0; this.fm420Y2 = 0;
          this.fm740X1 = 0; this.fm740X2 = 0; this.fm740Y1 = 0; this.fm740Y2 = 0;
          this.flutterPhase = 0; this.vtEnv = 0; this.bpTurb = 0;

          // Smoothed engine parameters
          this.sRpm = 900; this.sThr = 0; this.sMap = 38; this.sBoost = -0.6;
          this.sTurboRpm = 0; this.sLoad = 0; this.sTransRpm = 900; this.sTransT = 0;
          this.sExhTemp = 320; this.sBov = 0; this.sCamWind = 0;
          this.tRpm = 900; this.tThr = 0; this.tMap = 38; this.tBoost = -0.6;
          this.tTurboRpm = 0; this.tLoad = 0; this.tTransRpm = 900; this.tTransT = 0;
          this.tExhTemp = 320; this.tBov = 0; this.tCamWind = 0;

          this.fuelCut = false; this.isMuted = false;
          this.gExh = 1; this.gInt = 0.08; this.gMech = 1; this.gGear = 1; this.gTurbo = 1;
          this.cylCount = 6; this.turboBlades = 10; this.gearTeeth = 14;
          this.cylLengthsM = [0.54, 0.52, 0.50, 0.50, 0.52, 0.54];
          this.cylGains = [1.01, 0.99, 1.02, 0.98, 1.01, 0.99];
          this.cylBrightness = [1.0, 1.0, 1.0, 1.0, 1.0, 1.0];
          this.cylPulseWidths = [2.15, 2.18, 2.12, 2.20, 2.14, 2.17];
          this.frontPipeM = 1.38; this.tailPipeM = 0.44;
          this.helmholtzHz = 118; this.intakeHelmholtzHz = 185; this.exhaustDamp = 0.84;
          this.warpFade = 0;
        }
        rand() {
          this.rngState = (this.rngState * 1664525 + 1013904223) | 0;
          return ((this.rngState >>> 0) / 4294967296) * 2 - 1;
        }
        readDelay(buf, ptr, mask, dSamples) {
          const d = Math.max(1, Math.min(mask - 2, dSamples));
          const i0 = Math.floor(d);
          const frac = d - i0;
          const idx0 = (ptr - i0) & mask;
          const idx1 = (ptr - i0 - 1) & mask;
          return buf[idx0] + (buf[idx1] - buf[idx0]) * frac;
        }
        applyState(d) {
          if (!d) return;
          this.tRpm = d.rpm; this.tThr = d.throttle; this.tMap = d.mapKpa || 101;
          this.tBoost = d.boost; this.tTurboRpm = d.turboRpm || 0;
          this.tLoad = d.engineLoad || 0; this.tTransRpm = d.transRpm || 900;
          this.tTransT = d.transmittedTorque || 0; this.tExhTemp = d.exhaustTempC || 320;
          this.tBov = d.bovVentFlow || 0;
          this.tCamWind = d.camWindSpeed || 0;
          const fx = d.fx;
          if (fx) {
            this.tTireL = fx.tireL || 0; this.tTireR = fx.tireR || 0; this.tTirePitch = fx.tirePitch !== undefined ? fx.tirePitch : 0.5;
            this.tWet = fx.wet || 0; this.tIce = fx.ice || 0;
            this.tKerb = fx.kerb || 0; this.tKerbPan = fx.kerbPan || 0; this.tKerbHz = fx.kerbHz || 20;
            this.tGrass = fx.grass || 0;
            this.tScrape = fx.scrape || 0; this.tScrapePan = fx.scrapePan || 0;
            this.tBrakeSq = fx.brakeSq || 0;
            this.tSpdMs = fx.spdMs || 0;
            this.tCompPitch = fx.compPitch || 1.0;
            if (fx.wSlip) {
              for (let wi = 0; wi < 4; wi++) {
                this.tWSlip[wi] = fx.wSlip[wi] || 0;
                this.tWLoad[wi] = fx.wLoad ? (fx.wLoad[wi] || 0.7) : 0.7;
                this.tWDry[wi] = fx.wDry ? (fx.wDry[wi] !== undefined ? fx.wDry[wi] : 1) : 1;
                this.tWPan[wi] = fx.wPan ? (fx.wPan[wi] || 0) : (wi % 2 === 0 ? -0.4 : 0.4);
                this.tWGain[wi] = fx.wGain ? (fx.wGain[wi] || 0.6) : 0.6;
                this.tWAir[wi] = fx.wAir ? (fx.wAir[wi] || 0.85) : 0.85;
              }
            } else {
              this.tWSlip[0] = this.tWSlip[1] = this.tWSlip[2] = this.tWSlip[3] = 0;
            }
          } else {
            this.tTireL = 0; this.tTireR = 0; this.tWet = 0; this.tIce = 0;
            this.tKerb = 0; this.tGrass = 0; this.tScrape = 0; this.tBrakeSq = 0;
            this.tWSlip[0] = this.tWSlip[1] = this.tWSlip[2] = this.tWSlip[3] = 0;
          }
          this.fuelCut = !!d.fuelCut; this.isMuted = !!d.isMuted;
          if (d.resetSmooth) {
            this.sRpm = this.tRpm; this.sThr = this.tThr; this.sMap = this.tMap;
            this.sBoost = this.tBoost; this.sTurboRpm = this.tTurboRpm; this.sLoad = this.tLoad;
            this.sTransRpm = this.tTransRpm; this.sTransT = this.tTransT;
          }
          if (d.srcGains) {
            this.gExh = d.srcGains.exh;
            this.gInt = d.srcGains.int;
            this.gMech = d.srcGains.mech;
            this.gGear = d.srcGains.gear;
            this.gTurbo = d.srcGains.turbo;
          }
          if (d.profile) {
            const p = d.profile;
            this.cylCount = p.cylinders;
            this.turboBlades = p.turboBlades || 0;
            this.gearTeeth = p.gearTeeth ? p.gearTeeth[Math.max(0, Math.min(4, (d.gear || 1) - 1))] : 18;
            this.cylLengthsM = p.cylLengthsM;
            this.cylGains = p.cylGains;
            this.cylBrightness = p.cylBrightness || [1.0, 1.0, 1.0, 1.0, 1.0, 1.0];
            this.cylPulseWidths = p.cylPulseWidths;
            this.frontPipeM = p.frontPipeM;
            this.tailPipeM = p.tailPipeM;
            this.helmholtzHz = p.helmholtzHz;
            this.intakeHelmholtzHz = p.intakeHelmholtzHz;
            this.exhaustDamp = p.exhaustDamp;
          }
          if (d.spatial) {
            const sp = d.spatial;
            for (let e = 0; e < 5; e++) {
              this.tDelL[e] = sp.delL[e];
              this.tDelR[e] = sp.delR[e];
              this.tGainL[e] = sp.gainL[e];
              this.tGainR[e] = sp.gainR[e];
              this.tDelGnd[e] = sp.delGnd[e];
              this.tGainGnd[e] = sp.gainGnd[e];
              this.tDelWall[e] = sp.delWall[e];
              this.tGainWall[e] = sp.gainWall[e];
              this.tAirAlpha[e] = sp.airAlpha[e];
            }
            if (sp.warpReset) {
              // Snap delays immediately on camera cut / map warp + apply brief fade to prevent Doppler spike!
              for (let e = 0; e < 5; e++) {
                this.sDelL[e] = this.tDelL[e]; this.sDelR[e] = this.tDelR[e];
                this.sDelGnd[e] = this.tDelGnd[e]; this.sDelWall[e] = this.tDelWall[e];
              }
              this.warpFade = 1.0;
            }
          }
        }
        renderBlock(buf) {
          // Mono convenience wrapper (used by legacy mono callers/tests)
          const tmpR = new Float32Array(buf.length);
          this.renderStereoBlock(buf, tmpR);
          for (let i = 0; i < buf.length; i++) buf[i] = 0.5 * (buf[i] + tmpR[i]);
        }
        renderStereoBlock(outL, outR) {
          const n = outL.length;
          if (this.isMuted) { outL.fill(0); outR.fill(0); return; }
          const sr = this.sr;
          const FOUR_PI = Math.PI * 4;
          const TWO_PI = Math.PI * 2;
          const CYL_3 = [0, (Math.PI * 4) / 3, (Math.PI * 8) / 3];
          const CYL_4 = [0, Math.PI, Math.PI * 2, Math.PI * 3];
          const CYL_6 = [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3, Math.PI * 2, (Math.PI * 8) / 3, (Math.PI * 10) / 3];
          const offsets = this.cylCount === 3 ? CYL_3 : this.cylCount === 6 ? CYL_6 : CYL_4;
          const nCyl = this.cylCount;
          const pLerp = Math.min(1, 35 / sr);
          const delLerp = Math.min(1, 55 / sr);

          const wH = TWO_PI * this.helmholtzHz / sr;
          const alphaH = Math.sin(wH) / (2 * 3.5);
          const invA0H = 1 / (1 + alphaH);
          const b0H = alphaH * invA0H * 0.85;
          const a1H = (-2 * Math.cos(wH)) * invA0H;
          const a2H = (1 - alphaH) * invA0H;

          const wIn = TWO_PI * this.intakeHelmholtzHz / sr;
          const alphaIn = Math.sin(wIn) / (2 * 1.05);
          const invA0In = 1 / (1 + alphaIn);
          const b0In = alphaIn * invA0In * 0.65;
          const a1In = (-2 * Math.cos(wIn)) * invA0In;
          const a2In = (1 - alphaIn) * invA0In;

          const micHpCoeff = 1 - (TWO_PI * 42) / sr;

          // Precompute Multi-Formant Exhaust & Chassis Resonance Bank outside sample loop (zero per-sample trig)
          const wBody = TWO_PI * 148 / sr, bwBody = Math.sin(wBody) * 0.30, a0B = 1 + bwBody;
          const b0B = bwBody / a0B, a1B = (-2 * Math.cos(wBody)) / a0B, a2B = (1 - bwBody) / a0B;
          const wSub = TWO_PI * 82 / sr, bwSub = Math.sin(wSub) * 0.42, a0S = 1 + bwSub;
          const b0S = bwSub / a0S, a1S = (-2 * Math.cos(wSub)) / a0S, a2S = (1 - bwSub) / a0S;
          const w42 = TWO_PI * 44 / sr, bw42 = Math.sin(w42) * 0.45, a042 = 1 + bw42;
          const b042 = bw42 / a042, a142 = (-2 * Math.cos(w42)) / a042, a242 = (1 - bw42) / a042;
          const w195 = TWO_PI * 195 / sr, bw195 = Math.sin(w195) * 0.28, a0195 = 1 + bw195;
          const b0195 = bw195 / a0195, a1195 = (-2 * Math.cos(w195)) / a0195, a2195 = (1 - bw195) / a0195;
          const w420 = TWO_PI * 420 / sr, bw420 = Math.sin(w420) * 0.26, a0420 = 1 + bw420;
          const b0420 = bw420 / a0420, a1420 = (-2 * Math.cos(w420)) / a0420, a2420 = (1 - bw420) / a0420;
          const w740 = TWO_PI * 740 / sr, bw740 = Math.sin(w740) * 0.24, a0740 = 1 + bw740;
          const b0740 = bw740 / a0740, a1740 = (-2 * Math.cos(w740)) / a0740, a2740 = (1 - bw740) / a0740;

          for (let i = 0; i < n; i++) {
            this.sRpm += (this.tRpm - this.sRpm) * pLerp;
            this.sThr += (this.tThr - this.sThr) * pLerp;
            this.sMap += (this.tMap - this.sMap) * pLerp;
            this.sBoost += (this.tBoost - this.sBoost) * pLerp;
            this.sTurboRpm += (this.tTurboRpm - this.sTurboRpm) * pLerp;
            this.sLoad += (this.tLoad - this.sLoad) * pLerp;
            this.sTransRpm += (this.tTransRpm - this.sTransRpm) * pLerp;
            this.sTransT += (this.tTransT - this.sTransT) * pLerp;
            this.sExhTemp += (this.tExhTemp - this.sExhTemp) * pLerp;
            this.sBov += (this.tBov - this.sBov) * pLerp;
            this.sCamWind += (this.tCamWind - this.sCamWind) * pLerp;

            const rpm = Math.max(400, this.sRpm);
            const rpmNorm = Math.min(1, Math.max(0, (rpm - 800) / 7400));
            const dPhase = ((rpm / 60) * TWO_PI) / sr;
            this.crankPhase += dPhase;
            if (this.crankPhase >= FOUR_PI) this.crankPhase -= FOUR_PI;

            const cSound = 331.3 * Math.sqrt(1 + Math.max(20, this.sExhTemp) / 273.15);
            const mapNorm = Math.max(0.78, Math.min(1.60, 0.68 + (this.sMap / 101.325) * 0.45));
            const fuelScale = this.fuelCut ? 0.54 : 1.0;

            const rawRnd = this.rand();
            this.lpTurb += 0.16 * (rawRnd - this.lpTurb);
            this.bpTurb += 0.38 * ((rawRnd - this.lpTurb) - this.bpTurb);

            // Overrun / lift-off arming for authentic exhaust crackles & pops
            if (this.sThr > 0.28 && rpm > 2600) {
              this.overrunArm = Math.min(1.0, this.overrunArm + 0.0004);
            } else {
              this.overrunArm = Math.max(0.0, this.overrunArm - 0.000018);
            }
            if ((this.sThr < 0.05 && rpm > 4400 && this.overrunArm > 0.45) || (this.fuelCut && rpm > 5600)) {
              const popProb = (this.fuelCut ? 0.00006 : 0.00003) * (0.3 + 0.7 * this.overrunArm);
              if ((this.rand() + 1.0) * 0.5 < popProb) {
                this.popEnv = Math.min(0.65, this.popEnv + 0.30 + 0.25 * Math.abs(this.rand()));
              }
            }
            this.popEnv *= 0.9945;
            this.prevThrAudio = this.sThr;

            // 1. Per-cylinder blowdown pressure pulses with cycle-to-cycle combustion jitter
            let jSum = 0;
            let intakePulse = 0;
            const Y_cyl = 1.0;
            const Y_fp = 2.6;

            this.lpGas += 0.095 * (rawRnd - this.lpGas);
            for (let c = 0; c < nCyl; c++) {
              let p = this.crankPhase - offsets[c];
              if (p < 0) p += FOUR_PI;
              if (p < this.cylPrevP[c]) {
                this.cylJitter[c] = (c % 2 === 0 ? 1.05 : 0.95) + this.rand() * (0.045 + 0.025 * (1.0 - rpmNorm));
                this.vtEnv = Math.min(1.0, this.vtEnv + 0.45);
              }
              this.cylPrevP[c] = p;
              let cylExh = 0;
              const pw = this.cylPulseWidths[c] || 2.15;
              if (p < pw) {
                const u = p / pw;
                // Physical unipolar exhaust blowdown puff (no synthetic sine-stack buzz):
                // steep valve opening + smooth pressure decay + organic combustion turbulence
                const br = this.cylBrightness[c] || 1.0;
                const rise = Math.min(1.0, u / (0.14 / Math.max(0.85, br)));
                const puff = rise * rise * (3.0 - 2.0 * rise) * Math.exp((-3.1 * br) * u);
                const subTail = Math.sin(Math.PI * u) * (0.55 - 0.35 * u);
                const turb = (this.lpGas * 0.28 + this.bpTurb * 0.12) * (0.30 + 0.70 * this.sThr);
                const rawPulse = (puff * (0.68 + 0.32 * this.sLoad) + subTail * 0.24 + turb * puff) * this.cylGains[c] * this.cylJitter[c] * mapNorm * fuelScale;
                const drv = 1.25 + 0.85 * this.sLoad + 0.35 * rpmNorm;
                const xDrv = rawPulse * drv;
                cylExh = Math.tanh(xDrv + 0.16 * xDrv * xDrv) / drv;
              }
              let pIn = p - 2.6;
              if (pIn < 0) pIn += FOUR_PI;
              if (pIn < 1.8) {
                const uIn = pIn / 1.8;
                intakePulse += Math.sin(Math.PI * uIn) * (0.18 + 0.82 * this.sThr) * this.cylGains[c];
              }

              const ptrC = this.cylPtr[c];
              const dC = (this.cylLengthsM[c] / cSound) * sr;
              const pArriving = this.readDelay(this.cylFwd[c], ptrC, 511, dC);
              const pRefBack = this.readDelay(this.cylBack[c], ptrC, 511, dC);
              this.cylFwd[c][ptrC] = cylExh + 0.24 * pRefBack;
              jSum += Y_cyl * pArriving;
              this.cylPtr[c] = (ptrC + 1) & 511;
            }

            // 2. Exhaust Waveguide Emitter [0]
            const dFp = (this.frontPipeM / cSound) * sr;
            const dTp = (this.tailPipeM / cSound) * sr;
            const fpBackArr = this.readDelay(this.fpBack, this.fpPtr, 2047, dFp);
            const pJunction = (2 * jSum + 2 * Y_fp * fpBackArr) / (nCyl * Y_cyl + Y_fp);

            for (let c = 0; c < nCyl; c++) {
              const ptrPrev = (this.cylPtr[c] - 1) & 511;
              const pArr = this.readDelay(this.cylFwd[c], ptrPrev, 511, (this.cylLengthsM[c] / cSound) * sr);
              this.cylBack[c][ptrPrev] = (pJunction - pArr) * 0.42;
            }

            const turbAtten = this.turboBlades > 0 ? (1.0 - 0.20 * Math.min(1, this.sTurboRpm / 130000)) : 1.0;
            const fpWave = (pJunction - fpBackArr) * this.exhaustDamp * turbAtten;
            this.fpFwd[this.fpPtr] = fpWave;
            const fpArr = this.readDelay(this.fpFwd, this.fpPtr, 2047, dFp);

            // 2-pole (-12 dB/oct) dynamic sports-muffler filter: preserves upper combustion growl/howl while taming harshness
            const isTurboMuffled = this.turboBlades > 0;
            const mufCutoff = isTurboMuffled
              ? (260 + rpmNorm * (520 + 620 * this.sThr) + this.sThr * 240)
              : (320 + rpmNorm * (680 + 820 * this.sThr) + this.sThr * 310);
            const mufAlpha = Math.min(0.45, (TWO_PI * mufCutoff) / sr);
            this.lpExh  += mufAlpha * (fpArr - this.lpExh);
            this.lpExh2 += mufAlpha * (this.lpExh - this.lpExh2);
            const helmOut = b0H * (this.lpExh - this.helmX2) - a1H * this.helmY1 - a2H * this.helmY2;
            this.helmX2 = this.helmX1; this.helmX1 = this.lpExh;
            this.helmY2 = this.helmY1; this.helmY1 = helmOut;
            if (rpm < 2200) this.popEnv *= 0.85;
            const popBurst = this.popEnv > 0.02 ? Math.min(0.50, this.popEnv * (0.45 + 0.55 * Math.abs(this.lpTurb))) : 0;
            const tpIn = this.lpExh2 - helmOut * 0.44 + popBurst * 0.42;

            this.tpFwd[this.tpPtr] = tpIn;
            const tpArr = this.readDelay(this.tpFwd, this.tpPtr, 1023, dTp);
            this.lpWall += 0.24 * (tpArr - this.lpWall);
            const rOpen = -0.50 * this.lpWall;
            this.tpBack[this.tpPtr] = rOpen;
            this.fpBack[this.fpPtr] = Math.tanh(rOpen * 0.28);
            const pipeRaw = tpArr - rOpen;

            // Multi-formant acoustic body & exhaust chamber resonances (75Hz punch, 148Hz body, 195Hz warmth, 420Hz growl, 740Hz scream)
            const bodyRes = b0B * (pipeRaw - this.bodyResX2) - a1B * this.bodyResY1 - a2B * this.bodyResY2;
            this.bodyResX2 = this.bodyResX1; this.bodyResX1 = pipeRaw; this.bodyResY2 = this.bodyResY1; this.bodyResY1 = bodyRes;
            const subRes = b0S * (pipeRaw - this.subResX2) - a1S * this.subResY1 - a2S * this.subResY2;
            this.subResX2 = this.subResX1; this.subResX1 = pipeRaw; this.subResY2 = this.subResY1; this.subResY1 = subRes;
            const fm42 = b042 * (pipeRaw - this.fm42X2) - a142 * this.fm42Y1 - a242 * this.fm42Y2;
            this.fm42X2 = this.fm42X1; this.fm42X1 = pipeRaw; this.fm42Y2 = this.fm42Y1; this.fm42Y1 = fm42;
            const fm195 = b0195 * (pipeRaw - this.fm195X2) - a1195 * this.fm195Y1 - a2195 * this.fm195Y2;
            this.fm195X2 = this.fm195X1; this.fm195X1 = pipeRaw; this.fm195Y2 = this.fm195Y1; this.fm195Y1 = fm195;
            const fm420 = b0420 * (pipeRaw - this.fm420X2) - a1420 * this.fm420Y1 - a2420 * this.fm420Y2;
            this.fm420X2 = this.fm420X1; this.fm420X1 = pipeRaw; this.fm420Y2 = this.fm420Y1; this.fm420Y1 = fm420;
            const fm740 = b0740 * (pipeRaw - this.fm740X2) - a1740 * this.fm740Y1 - a2740 * this.fm740Y2;
            this.fm740X2 = this.fm740X1; this.fm740X1 = pipeRaw; this.fm740Y2 = this.fm740Y1; this.fm740Y1 = fm740;

            const pulseMod = 0.45 + 0.55 * Math.min(1.5, Math.abs(pipeRaw) * 2.2);
            const airRush = this.bpTurb * pulseMod * (0.010 + 0.048 * rpmNorm * rpmNorm * (0.25 + 0.75 * this.sLoad));
            const lowGrowlWeight = Math.pow(Math.max(0.0, 1.0 - rpmNorm * 0.85), 1.15);
            const highSingWeight = Math.pow(Math.max(0.0, rpmNorm - 0.35) / 0.65, 1.25);
            const burbleOrder = nCyl === 4 ? 1.0 : (nCyl === 3 ? 0.5 : 1.5);
            const burbleLope = 1.0 + (0.20 * lowGrowlWeight + 0.08 * this.sLoad) * Math.sin(this.crankPhase * burbleOrder);
            const overrunBurble = (this.sThr < 0.05 && rpm > 3600)
              ? (0.14 * Math.max(0, Math.sin(this.crankPhase * 0.5 + 0.7)) * (0.4 + 0.6 * Math.abs(this.lpGas)))
              : 0;
            const idlePresence = 1.0 + 0.28 * (1.0 - rpmNorm * 0.80);
            const growlGain = 0.16 + 0.20 * this.sLoad;
            const howlGain = 0.08 + 0.22 * highSingWeight * (0.35 + 0.65 * this.sThr);
            const formantSum = fm42 * 0.45 + subRes * 0.65 + bodyRes * 0.48 + fm195 * 0.26 + fm420 * growlGain + fm740 * howlGain;
            const exhMixed = ((pipeRaw * 1.28 + formantSum * 0.65) * burbleLope) * idlePresence + airRush + (popBurst * 0.22 + overrunBurble * 0.12);
            const exhaustSig = Math.tanh(exhMixed * (0.95 + 0.38 * this.sLoad)) * this.gExh;

            this.fpPtr = (this.fpPtr + 1) & 2047;
            this.tpPtr = (this.tpPtr + 1) & 1023;

            // 3. Intake Emitter [1] (natural airbox whoosh & subtle induction texture, no boomy sine horn)
            const inAir = (this.lpTurb * 0.08 + this.bpTurb * 0.16) * (0.15 + 0.85 * this.sThr);
            const inSrc = intakePulse * (0.32 + 0.30 * rpmNorm) + inAir;
            const inRes = b0In * (inSrc - this.inResX2) - a1In * this.inResY1 - a2In * this.inResY2;
            this.inResX2 = this.inResX1; this.inResX1 = inSrc;
            this.inResY2 = this.inResY1; this.inResY1 = inRes;
            const intakeSig = Math.tanh((inRes * 0.55 + inAir * 0.85) * (0.15 + 0.85 * this.sThr)) * this.gInt;

            // 4. Mechanical Block Emitter [2] (valve-train ticks + damped block thump, no continuous synth sine)
            this.vtEnv *= 0.982;
            const vtClick = (this.bpTurb * 0.018 + this.lpGas * 0.012) * this.vtEnv * (0.45 + 0.85 * rpmNorm);
            const mechSig = vtClick * this.gMech;

            const gearFreq = Math.min(0.40 * sr, (this.sTransRpm / 60) * this.gearTeeth * 0.28);
            this.gearPhase += (TWO_PI * gearFreq) / sr;
            if (this.gearPhase >= TWO_PI) this.gearPhase -= TWO_PI;
            const gearSig = Math.sin(this.gearPhase) * (0.014 + 0.010 * rpmNorm) * Math.min(1, Math.abs(this.sTransT) / 280) * this.gGear;

            // 5. Turbo Emitter [3] (mostly broadband compressor air rush + subtle blade whistle)
            let turboSig = 0;
            if (this.turboBlades > 0 && this.sTurboRpm > 12000) {
              const fBpf = (this.sTurboRpm / 60) * this.turboBlades;
              const nyqFade = Math.max(0, Math.min(1, 1.0 - (fBpf / (0.42 * sr))));
              const fSafe = Math.min(fBpf, 0.40 * sr);
              this.turbPhase += (TWO_PI * fSafe) / sr;
              if (this.turbPhase >= TWO_PI) this.turbPhase -= TWO_PI;
              const boostNorm = Math.max(0, (this.sBoost + 0.15) / 1.4);
              turboSig = (Math.sin(this.turbPhase) * 0.022 * boostNorm * nyqFade + this.bpTurb * 0.048 * boostNorm * this.sThr) * this.gTurbo;
            }
            if (this.sBov > 0.02) {
              // Real RB26 Compressor Surge / Wastegate Flutter ("Stututu..." 15Hz chatter + pitch drop)
              this.flutterPhase += (TWO_PI * (13.5 + 5.5 * this.sBov)) / sr;
              if (this.flutterPhase >= TWO_PI) this.flutterPhase -= TWO_PI;
              const chatter = Math.pow(0.5 + 0.5 * Math.cos(this.flutterPhase), 2.1);
              this.bovPhase += (TWO_PI * (960 + 880 * this.sBov)) / sr;
              if (this.bovPhase >= TWO_PI) this.bovPhase -= TWO_PI;
              const surgeTone = Math.sin(this.bovPhase) * 0.32 + this.bpTurb * 0.55 + this.lpTurb * 0.25;
              turboSig += surgeTone * chatter * this.sBov * 0.18 * this.gTurbo;
            } else {
              this.flutterPhase = 0;
            }

            // Write 5 independent emitters into pre-allocated propagation ring buffers
            const ep = this.emitPtr;
            this.emitBufs[0][ep] = exhaustSig;
            this.emitBufs[1][ep] = intakeSig;
            this.emitBufs[2][ep] = mechSig;
            this.emitBufs[3][ep] = turboSig;
            this.emitBufs[4][ep] = gearSig;

            // Spatial Propagation + Virtual Stereo Camera Mic L/R Readout
            let mixL = 0, mixR = 0;
            for (let e = 0; e < 5; e++) {
              this.sDelL[e] += (this.tDelL[e] - this.sDelL[e]) * delLerp;
              this.sDelR[e] += (this.tDelR[e] - this.sDelR[e]) * delLerp;
              this.sGainL[e] += (this.tGainL[e] - this.sGainL[e]) * pLerp;
              this.sGainR[e] += (this.tGainR[e] - this.sGainR[e]) * pLerp;
              this.sDelGnd[e] += (this.tDelGnd[e] - this.sDelGnd[e]) * delLerp;
              this.sGainGnd[e] += (this.tGainGnd[e] - this.sGainGnd[e]) * pLerp;
              this.sDelWall[e] += (this.tDelWall[e] - this.sDelWall[e]) * delLerp;
              this.sGainWall[e] += (this.tGainWall[e] - this.sGainWall[e]) * pLerp;
              this.sAirAlpha[e] += (this.tAirAlpha[e] - this.sAirAlpha[e]) * pLerp;

              const eb = this.emitBufs[e];
              const dL = this.readDelay(eb, ep, this.EMIT_MASK, this.sDelL[e]);
              const dR = this.readDelay(eb, ep, this.EMIT_MASK, this.sDelR[e]);
              const gnd = this.readDelay(eb, ep, this.EMIT_MASK, this.sDelGnd[e]) * this.sGainGnd[e];
              const wal = this.sGainWall[e] > 0.001 ? this.readDelay(eb, ep, this.EMIT_MASK, this.sDelWall[e]) * this.sGainWall[e] : 0;

              const aAir = this.sAirAlpha[e];
              this.lpAirL[e] += aAir * ((dL * this.sGainL[e] + gnd + wal) - this.lpAirL[e]);
              this.lpAirR[e] += aAir * ((dR * this.sGainR[e] + gnd + wal) - this.lpAirR[e]);
              mixL += this.lpAirL[e];
              mixR += this.lpAirR[e];
            }
            this.emitPtr = (ep + 1) & this.EMIT_MASK;

            // Smooth non-engine fx targets
            this.sTireL += (this.tTireL - this.sTireL) * 0.004;
            this.sTireR += (this.tTireR - this.sTireR) * 0.004;
            this.sTirePitch += (this.tTirePitch - this.sTirePitch) * 0.002;
            this.sWet += (this.tWet - this.sWet) * 0.003;
            this.sIce += (this.tIce - this.sIce) * 0.003;
            this.sKerb += (this.tKerb - this.sKerb) * 0.006;
            this.sKerbPan += (this.tKerbPan - this.sKerbPan) * 0.004;
            this.sKerbHz += (this.tKerbHz - this.sKerbHz) * 0.004;
            this.sGrass += (this.tGrass - this.sGrass) * 0.004;
            this.sScrape += (this.tScrape - this.sScrape) * 0.006;
            this.sScrapePan += (this.tScrapePan - this.sScrapePan) * 0.004;
            this.sBrakeSq += (this.tBrakeSq - this.sBrakeSq) * 0.005;

            const fxRnd = this.rand();
            // 1. High-speed Aerodynamic Wind (audible only at genuinely high speeds > 140 km/h, zero vacuum-cleaner whoosh)
            if (this.sCamWind > 12.0) {
              this.camWindLp += 0.022 * (fxRnd - this.camWindLp);
              this.windBandLp += 0.10 * (fxRnd - this.windBandLp);
              this.windHissHp += 0.035 * (this.windBandLp - this.windHissHp);
              const hissBand = this.windBandLp - this.windHissHp;
              const roadLvl = Math.min(0.022, Math.pow(Math.max(0, this.sCamWind - 12) / 70, 1.5) * 0.022);
              const windLvl = Math.min(0.048, Math.pow(Math.max(0, this.sCamWind - 32) / 55, 2.2) * 0.048);
              const hissLvl = Math.min(0.010, Math.pow(Math.max(0, this.sCamWind - 40) / 55, 2.0) * 0.010);
              mixL += this.camWindLp * (roadLvl + windLvl) + hissBand * hissLvl;
              mixR += this.camWindLp * (roadLvl * 0.92 - windLvl * 0.65) - hissBand * hissLvl * 0.75;
            }

            // 3. Wet Spray & Ice Scrape (Band-limited, non-harsh)
            if (this.sWet > 0.004) {
              this.windBandLp += 0.16 * (fxRnd - this.windBandLp);
              this.windHissHp += 0.05 * (this.windBandLp - this.windHissHp);
              const wetSig = (this.windBandLp - this.windHissHp) * Math.min(0.055, this.sWet * 0.055);
              mixL += wetSig; mixR += wetSig * 0.94;
            }
            if (this.sIce > 0.004) {
              this.iceLp += 0.26 * (fxRnd - this.iceLp);
              this.tireScrubHp += 0.07 * (this.iceLp - this.tireScrubHp);
              const iceCrisp = (this.iceLp - this.tireScrubHp) * Math.min(0.052, this.sIce * 0.052);
              mixL += iceCrisp; mixR += iceCrisp * 0.95;
            }

            // 4. Speed-Synced Kerb Rumble (Controlled ~110Hz suspension thump, zero clipping)
            if (this.sKerb > 0.004) {
              this.kerbPhase += this.sKerbHz / sr;
              if (this.kerbPhase >= 1.0) {
                this.kerbPhase -= 1.0;
                this.kerbThumpEnv = Math.min(1.0, this.sKerb);
                this.kerbResV += 0.055 * this.sKerb;
              }
              this.kerbThumpEnv *= 0.990;
              const kerbAcc = -0.00022 * this.kerbRes - 0.024 * this.kerbResV;
              this.kerbResV += kerbAcc;
              this.kerbRes += this.kerbResV;
              this.gravelLp += 0.06 * (fxRnd - this.gravelLp);
              const kSig = Math.max(-0.08, Math.min(0.08, this.kerbRes * 0.045 + this.gravelLp * this.kerbThumpEnv * 0.025));
              const kL = 0.5 * (1 - this.sKerbPan * 0.65);
              const kR = 0.5 * (1 + this.sKerbPan * 0.65);
              mixL += kSig * kL; mixR += kSig * kR;
            }

            // 5. Grass / Gravel Off-Track (Warm low rumble + band-limited stone ticks)
            if (this.sGrass > 0.004) {
              this.gravelLp += 0.024 * (fxRnd - this.gravelLp);
              if (Math.abs(fxRnd) > 0.972) this.gravelPing = Math.min(1.0, this.gravelPing + 0.25 * this.sGrass);
              this.gravelPing *= 0.985;
              this.gravelBp += 0.14 * (fxRnd * this.gravelPing - this.gravelBp);
              const gSig = this.gravelLp * this.sGrass * 0.065 + this.gravelBp * 0.042;
              mixL += gSig; mixR += gSig * 0.93;
            }

            // 6. Continuous Wall Scrape (Smooth mid-band friction rasp, zero raw white static)
            if (this.sScrape > 0.004) {
              this.scrapeLp0 += 0.025 * (fxRnd - this.scrapeLp0);
              this.scrapeBp1 += 0.14 * (fxRnd - this.scrapeBp1);
              this.scrapeBp2 += 0.24 * (fxRnd - this.scrapeBp2);
              const scr = ((this.scrapeBp1 - this.scrapeLp0) * 0.048 + (this.scrapeBp2 - this.scrapeBp1) * 0.028) * Math.min(1.0, this.sScrape);
              const sL = 0.5 * (1 - this.sScrapePan * 0.7);
              const sR = 0.5 * (1 + this.sScrapePan * 0.7);
              mixL += scr * sL; mixR += scr * sR;
            }

            // 7. Subtle Low-Speed Brake Pad Friction (Removed piercing 4.9kHz pure sine)
            if (this.sBrakeSq > 0.004) {
              this.scrapeBp1 += 0.09 * (fxRnd - this.scrapeBp1);
              this.scrapeLp0 += 0.025 * (this.scrapeBp1 - this.scrapeLp0);
              const bSig = (this.scrapeBp1 - this.scrapeLp0) * this.sBrakeSq * 0.022;
              mixL += bSig; mixR += bSig;
            }

            // Warp / camera-cut crossfade
            let fadeMul = 1.0;
            if (this.warpFade > 0) {
              this.warpFade = Math.max(0, this.warpFade - 25 / sr);
              fadeMul = 1.0 - this.warpFade;
            }

            // Virtual Mic frequency response (42Hz subsonic rolloff) + Recording circuit soft peak guard
            const hpL = mixL - this.micHpXL + micHpCoeff * this.micHpYL;
            this.micHpXL = mixL; this.micHpYL = hpL;
            const hpR = mixR - this.micHpXR + micHpCoeff * this.micHpYR;
            this.micHpXR = mixR; this.micHpYR = hpR;

            const limL = Math.tanh(hpL * fadeMul * 0.70) / 0.70;
            const limR = Math.tanh(hpR * fadeMul * 0.70) / 0.70;
            const dcL = limL - this.dcXL + 0.995 * this.dcYL; this.dcXL = limL; this.dcYL = dcL;
            const dcR = limR - this.dcXR + 0.995 * this.dcYR; this.dcXR = limR; this.dcYR = dcR;

            outL[i] = Math.max(-0.98, Math.min(0.98, dcL * 0.92));
            outR[i] = Math.max(-0.98, Math.min(0.98, dcR * 0.92));
          }
        }
      }

      function initAudio() {
        if (audioCtx) {
          if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
          return;
        }
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        audioCtx = new AC();
        if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});

        // iOS / iPadOS Safari silent-buffer unlock inside user gesture
        try {
          const unlockBuf = audioCtx.createBuffer(1, 1, audioCtx.sampleRate);
          const unlockSrc = audioCtx.createBufferSource();
          unlockSrc.buffer = unlockBuf;
          unlockSrc.connect(audioCtx.destination);
          unlockSrc.start(0);
        } catch (e) {}

        const comp = audioCtx.createDynamicsCompressor();
        comp.threshold.value = -10;
        comp.knee.value = 14;
        comp.ratio.value = 3.2;
        comp.attack.value = 0.004;
        comp.release.value = 0.14;
        masterComp = comp;

        const bassBoost = audioCtx.createBiquadFilter();
        bassBoost.type = 'lowshelf';
        bassBoost.frequency.value = 90;
        bassBoost.gain.value = 11.5;

        const micPresence = audioCtx.createBiquadFilter();
        micPresence.type = 'peaking';
        micPresence.frequency.value = 950;
        micPresence.Q.value = 0.85;
        micPresence.gain.value = 2.2;

        const airTame = audioCtx.createBiquadFilter();
        airTame.type = 'highshelf';
        airTame.frequency.value = 1800;
        airTame.gain.value = -8.2;

        masterGain = audioCtx.createGain();
        masterGain.gain.value = isMuted ? 0 : 1.12;

        cabinFilter = audioCtx.createBiquadFilter();
        cabinFilter.type = 'lowpass';
        cabinFilter.frequency.value = 18500;
        cabinFilter.Q.value = 0.65;

        // Dual Procedural Stereo Impulse Response (Outdoor + Tunnel Crossfade) with wet damping
        try {
          spatialConvolver = audioCtx.createConvolver();
          spatialWetGain = audioCtx.createGain();
          spatialWetGain.gain.value = 0.10;
          spatialDryGain = audioCtx.createGain();
          spatialDryGain.gain.value = 0.94;
          tunnelConvolver = audioCtx.createConvolver();
          tunnelConvolver.buffer = buildProceduralIR(audioCtx, 'tunnel');
          tunnelWetGain = audioCtx.createGain();
          tunnelWetGain.gain.value = 0.0;
          reverbDampLP = audioCtx.createBiquadFilter();
          reverbDampLP.type = 'lowpass';
          reverbDampLP.frequency.value = 3200;
          reverbDampLP.Q.value = 0.7;

          updateSpatialIR(activeWorld || 'docks');

          comp.connect(spatialDryGain);
          spatialDryGain.connect(bassBoost);
          comp.connect(spatialConvolver);
          spatialConvolver.connect(spatialWetGain);
          spatialWetGain.connect(reverbDampLP);
          comp.connect(tunnelConvolver);
          tunnelConvolver.connect(tunnelWetGain);
          tunnelWetGain.connect(reverbDampLP);
          reverbDampLP.connect(bassBoost);
        } catch (e) {
          comp.connect(bassBoost);
        }
        bassBoost.connect(micPresence);
        micPresence.connect(airTame);
        airTame.connect(cabinFilter);
        cabinFilter.connect(masterGain);
        masterGain.connect(audioCtx.destination);

        const bufSize = audioCtx.sampleRate * 2;
        noiseBufferGlobal = audioCtx.createBuffer(1, bufSize, audioCtx.sampleRate);
        const out = noiseBufferGlobal.getChannelData(0);
        for (let i = 0; i < bufSize; i++) out[i] = Math.random() * 2 - 1;

        window.__activeAudioMode = 'none'; // 'none' | 'worklet' | 'fallback'
        function stopFallbackEngine() {
          if (window.__fallbackProc) {
            try { window.__fallbackProc.onaudioprocess = null; window.__fallbackProc.disconnect(); } catch (e) {}
            window.__fallbackProc = null;
          }
          window.__fallbackKernel = null;
          if (window.__fallbackOsc) {
            try { window.__fallbackOsc.osc.stop(); window.__fallbackOsc.g.disconnect(); } catch (e) {}
            window.__fallbackOsc = null;
          }
          window.__engineFallbackActive = false;
        }
        function stopWorkletEngine() {
          if (window.__engineWorkletNode) {
            try { window.__engineWorkletNode.port.onmessage = null; window.__engineWorkletNode.disconnect(); } catch (e) {}
            window.__engineWorkletNode = null;
          }
        }

        function startFallbackEngine() {
          if (window.__activeAudioMode === 'worklet' || window.__activeAudioMode === 'fallback' || !audioCtx) return;
          window.__activeAudioMode = 'fallback';
          window.__engineFallbackActive = true;
          if (typeof audioCtx.createScriptProcessor === 'function') {
            const proc = audioCtx.createScriptProcessor(1024, 0, 2);
            window.__fallbackProc = proc;
            const kernel = new WaveguideEngineKernel(audioCtx.sampleRate);
            window.__fallbackKernel = kernel;
            proc.onaudioprocess = (ev) => {
              kernel.renderStereoBlock(ev.outputBuffer.getChannelData(0), ev.outputBuffer.getChannelData(1));
            };
            proc.connect(comp);
          } else {
            const osc = audioCtx.createOscillator();
            osc.type = 'sawtooth';
            const lp = audioCtx.createBiquadFilter();
            lp.type = 'lowpass'; lp.frequency.value = 420;
            const g = audioCtx.createGain(); g.gain.value = 0.15;
            osc.connect(lp); lp.connect(g); g.connect(comp);
            osc.start();
            window.__fallbackOsc = { osc, lp, g };
          }
        }

        if (audioCtx.audioWorklet && typeof Blob !== 'undefined' && typeof AudioWorkletNode !== 'undefined') {
          try {
            const workletCode = WaveguideEngineKernel.toString() + `
              class EngineSynthProcessor extends AudioWorkletProcessor {
                constructor() {
                  super();
                  this.kernel = new WaveguideEngineKernel(sampleRate);
                  this.port.onmessage = (e) => { this.kernel.applyState(e.data); };
                }
                process(inputs, outputs) {
                  const out = outputs[0];
                  if (!out || !out[0]) return true;
                  if (out[1]) this.kernel.renderStereoBlock(out[0], out[1]);
                  else this.kernel.renderBlock(out[0]);
                  return true;
                }
              }
              registerProcessor('engine-synth-processor', EngineSynthProcessor);
            `;
            const blobUrl = URL.createObjectURL(new Blob([workletCode], { type: 'application/javascript' }));
            // Watchdog: if AudioWorklet hasn't loaded within 450ms, start fallback exclusively
            setTimeout(() => {
              if (window.__activeAudioMode === 'none') {
                startFallbackEngine();
              }
            }, 450);
            audioCtx.audioWorklet.addModule(blobUrl).then(() => {
              // If fallback started while Worklet was loading, cleanly tear down fallback before activating Worklet
              if (window.__activeAudioMode === 'fallback') {
                stopFallbackEngine();
              }
              const node = new AudioWorkletNode(audioCtx, 'engine-synth-processor', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
              node.onprocessorerror = () => {
                stopWorkletEngine();
                window.__activeAudioMode = 'none';
                startFallbackEngine();
              };
              node.connect(comp);
              window.__engineWorkletNode = node;
              window.__activeAudioMode = 'worklet';
              URL.revokeObjectURL(blobUrl);
            }).catch(() => {
              URL.revokeObjectURL(blobUrl);
              startFallbackEngine();
            });
          } catch (e) {
            startFallbackEngine();
          }
        } else {
          startFallbackEngine();
        }

      }

      function playBovOrPop(isPop) {
        if (!audioCtx || isMuted || !noiseBufferGlobal) return;
        const now = audioCtx.currentTime;
        if (isPop) {
          const osc = audioCtx.createOscillator();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(145, now);
          osc.frequency.exponentialRampToValueAtTime(48, now + 0.085);
          const og = audioCtx.createGain();
          og.gain.setValueAtTime(0.14, now);
          og.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
          osc.connect(og); og.connect(masterComp || masterGain);
          osc.start(now); osc.stop(now + 0.095);

          const nSrc = audioCtx.createBufferSource();
          nSrc.buffer = noiseBufferGlobal;
          const bp = audioCtx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(680, now);
          bp.frequency.exponentialRampToValueAtTime(140, now + 0.09);
          bp.Q.value = 1.6;
          const g = audioCtx.createGain();
          g.gain.setValueAtTime(0.14, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.10);
          nSrc.connect(bp); bp.connect(g); g.connect(masterComp || masterGain);
          nSrc.start(now); nSrc.stop(now + 0.105);
        } else {
          // Physical BOV flutter proportional to released manifold pressure
          const boostScale = THREE.MathUtils.clamp(0.4 + Math.max(0, state.boost) * 0.7, 0.4, 1.3);
          for (let p = 0; p < 4; p++) {
            const t = now + p * 0.052;
            const nSrc = audioCtx.createBufferSource();
            nSrc.buffer = noiseBufferGlobal;
            const bp = audioCtx.createBiquadFilter();
            bp.type = 'bandpass';
            bp.frequency.setValueAtTime(2150 - p * 310, t);
            bp.Q.value = 4.2;
            const g = audioCtx.createGain();
            g.gain.setValueAtTime((0.06 * boostScale) / (p * 0.75 + 1), t);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.048);
            nSrc.connect(bp); bp.connect(g); g.connect(masterComp || masterGain);
            nSrc.start(t); nSrc.stop(t + 0.052);
          }
        }
      }

      let lastSuspThumpMs = 0;
      let lastAbsPulseMs = 0;
      function playShiftClunk() {
        if (!audioCtx || isMuted) return;
        const now = audioCtx.currentTime;
        // Mechanical synchro/dog engagement thud
        const osc = audioCtx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(185, now);
        osc.frequency.exponentialRampToValueAtTime(64, now + 0.06);
        const g = audioCtx.createGain();
        g.gain.setValueAtTime(0.10, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
        osc.connect(g); g.connect(masterComp || masterGain);
        osc.start(now); osc.stop(now + 0.07);
        // Linkage metallic click
        if (noiseBufferGlobal) {
          const nSrc = audioCtx.createBufferSource(); nSrc.buffer = noiseBufferGlobal;
          const bp = audioCtx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1950; bp.Q.value = 3.2;
          const ng = audioCtx.createGain();
          ng.gain.setValueAtTime(0.08, now);
          ng.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
          nSrc.connect(bp); bp.connect(ng); ng.connect(masterComp || masterGain);
          nSrc.start(now); nSrc.stop(now + 0.032);
        }
      }

      function playSuspThump(intensity = 0.5) {
        if (!audioCtx || isMuted || !noiseBufferGlobal) return;
        const nowMs = performance.now();
        if (nowMs - lastSuspThumpMs < 110) return;
        lastSuspThumpMs = nowMs;
        const now = audioCtx.currentTime;
        const amp = THREE.MathUtils.clamp(intensity, 0.12, 1.0);
        const osc = audioCtx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(68, now);
        osc.frequency.exponentialRampToValueAtTime(28, now + 0.14);
        const og = audioCtx.createGain();
        og.gain.setValueAtTime(0.11 * amp, now);
        og.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
        osc.connect(og); og.connect(masterComp || masterGain);
        osc.start(now); osc.stop(now + 0.16);

        const nSrc = audioCtx.createBufferSource(); nSrc.buffer = noiseBufferGlobal;
        const bp = audioCtx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 190; bp.Q.value = 1.4;
        const ng = audioCtx.createGain();
        ng.gain.setValueAtTime(0.07 * amp, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        nSrc.connect(bp); bp.connect(ng); ng.connect(masterComp || masterGain);
        nSrc.start(now); nSrc.stop(now + 0.12);
      }

      function playAbsPulse() {
        if (!audioCtx || isMuted || !noiseBufferGlobal) return;
        const nowMs = performance.now();
        if (nowMs - lastAbsPulseMs < 68) return; // ~14.7 Hz hydraulic solenoid pulse
        lastAbsPulseMs = nowMs;
        const now = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(165, now);
        osc.frequency.exponentialRampToValueAtTime(75, now + 0.032);
        const og = audioCtx.createGain();
        og.gain.setValueAtTime(0.055, now);
        og.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
        osc.connect(og); og.connect(masterComp || masterGain);
        osc.start(now); osc.stop(now + 0.04);

        const nSrc = audioCtx.createBufferSource(); nSrc.buffer = noiseBufferGlobal;
        const bp = audioCtx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1550; bp.Q.value = 2.8;
        const ng = audioCtx.createGain();
        ng.gain.setValueAtTime(0.035, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.025);
        nSrc.connect(bp); bp.connect(ng); ng.connect(masterComp || masterGain);
        nSrc.start(now); nSrc.stop(now + 0.03);
      }


      const PASSBY_CAR_TYPES = [
        // 0: I6 Twin-Turbo (RB26 style)
        { baseMin: 86, baseMax: 106, harmMul: 2.0, subMul: 0.5, harmType: 'triangle', harmGain: 0.52, bodyHz: 135, lpPeak: 1450, spdMin: 46, spdMax: 74 },
        // 1: High-rev NA I4
        { baseMin: 126, baseMax: 152, harmMul: 2.0, subMul: 0.5, harmType: 'sawtooth', harmGain: 0.34, bodyHz: 175, lpPeak: 1750, spdMin: 42, spdMax: 66 },
        // 2: Deep V8 / Big Bore
        { baseMin: 62, baseMax: 78, harmMul: 1.5, subMul: 0.5, harmType: 'triangle', harmGain: 0.62, bodyHz: 95, lpPeak: 1100, spdMin: 44, spdMax: 70 },
        // 3: 3-Cyl Kei / Compact Turbo
        { baseMin: 110, baseMax: 134, harmMul: 1.5, subMul: 0.75, harmType: 'triangle', harmGain: 0.48, bodyHz: 155, lpPeak: 1480, spdMin: 36, spdMax: 56 },
        // 4: Flat / V6 Sport
        { baseMin: 98, baseMax: 122, harmMul: 3.0, subMul: 0.5, harmType: 'triangle', harmGain: 0.30, bodyHz: 145, lpPeak: 1620, spdMin: 48, spdMax: 76 }
      ];

      let passByShaperCurve = null;
      function getPassByShaperCurve() {
        if (passByShaperCurve) return passByShaperCurve;
        const n = 256;
        passByShaperCurve = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          const x = (i / (n - 1)) * 2 - 1;
          passByShaperCurve[i] = Math.tanh(1.75 * x + 0.22 * x * x);
        }
        return passByShaperCurve;
      }

      const ambientCarNextMs = [0, 0, 0, 0, 0];
      function playMenuPassByCar(typeIdx) {
        if (!audioCtx || isMuted || !noiseBufferGlobal) return 3500;
        const spec = PASSBY_CAR_TYPES[typeIdx % PASSBY_CAR_TYPES.length];
        const t0 = audioCtx.currentTime + 0.03;
        const dir = Math.random() < 0.5 ? 1 : -1;
        const isVeryDistant = Math.random() < 0.48; // ~half of passes are far across the track
        const speedMs = spec.spdMin + Math.random() * (spec.spdMax - spec.spdMin);
        const totalDur = (isVeryDistant ? 6.8 : 5.2) + Math.random() * 2.6; // 5.2 - 9.4s
        const peakU = 0.46 + Math.random() * 0.10;
        const tPeak = t0 + totalDur * peakU;
        const tEnd = t0 + totalDur;

        const baseFreq = spec.baseMin + Math.random() * (spec.baseMax - spec.baseMin);
        const dopplerRatio = 1 + speedMs / 340;
        const fStart = baseFreq * 0.64 * dopplerRatio;
        const fPeakPre = baseFreq * 1.06 * dopplerRatio * 0.96;
        const fRecede = (baseFreq * 1.10) / dopplerRatio;

        const pan = audioCtx.createStereoPanner ? audioCtx.createStereoPanner() : null;
        const panSpan = isVeryDistant ? 0.62 : 0.88;
        if (pan) {
          pan.pan.setValueAtTime(-panSpan * dir, t0);
          pan.pan.linearRampToValueAtTime(0, tPeak);
          pan.pan.linearRampToValueAtTime(panSpan * dir, tEnd);
          pan.connect(masterComp || masterGain);
        }
        const dest = pan || (masterComp || masterGain);

        const osc1 = audioCtx.createOscillator();
        osc1.type = 'sawtooth';
        const osc2 = audioCtx.createOscillator();
        osc2.type = spec.harmType;
        const oscSub = audioCtx.createOscillator();
        oscSub.type = 'sine';

        // Occasional realistic upshift during approach or after pass-by
        const doShift = Math.random() < 0.55;
        const shiftU = doShift ? (Math.random() < 0.5 ? (0.30 + Math.random() * 0.08) : (0.64 + Math.random() * 0.08)) : -1;
        const schedulePitch = (osc, mul) => {
          osc.frequency.setValueAtTime(fStart * mul, t0);
          if (shiftU > 0 && shiftU < peakU) {
            const tSh = t0 + totalDur * shiftU;
            const fPreSh = fStart * Math.pow(fPeakPre / fStart, shiftU / peakU) * 1.08;
            osc.frequency.exponentialRampToValueAtTime(fPreSh * mul, tSh);
            osc.frequency.exponentialRampToValueAtTime(fPreSh * 0.76 * mul, tSh + 0.09);
            osc.frequency.exponentialRampToValueAtTime(fPeakPre * mul, tPeak - 0.25);
          } else {
            osc.frequency.exponentialRampToValueAtTime(fPeakPre * mul, tPeak - 0.25);
          }
          if (shiftU > peakU) {
            const tSh = t0 + totalDur * shiftU;
            osc.frequency.exponentialRampToValueAtTime(fRecede * 1.05 * mul, tSh);
            osc.frequency.exponentialRampToValueAtTime(fRecede * 0.78 * mul, tSh + 0.09);
            osc.frequency.exponentialRampToValueAtTime(fRecede * 0.88 * mul, tEnd);
          } else {
            osc.frequency.exponentialRampToValueAtTime(fRecede * mul, tPeak + 0.50);
            osc.frequency.exponentialRampToValueAtTime(fRecede * 1.04 * mul, tEnd);
          }
        };
        schedulePitch(osc1, 1.0);
        schedulePitch(osc2, spec.harmMul);
        schedulePitch(oscSub, spec.subMul);

        // Subtle mechanical combustion flutter LFO
        const lfo = audioCtx.createOscillator();
        lfo.frequency.value = 15 + Math.random() * 8;
        const lfoGain = audioCtx.createGain();
        lfoGain.gain.value = 18;
        lfo.connect(lfoGain);
        lfoGain.connect(osc1.detune);
        lfoGain.connect(osc2.detune);

        const g1 = audioCtx.createGain(); g1.gain.value = 0.78;
        const g2 = audioCtx.createGain(); g2.gain.value = spec.harmGain * 0.68;
        const gSub = audioCtx.createGain(); gSub.gain.value = 0.42;

        // Nonlinear exhaust saturation + muffler body resonance + distance air absorption
        const shaper = audioCtx.createWaveShaper();
        shaper.curve = getPassByShaperCurve();
        const bodyRes = audioCtx.createBiquadFilter();
        bodyRes.type = 'peaking';
        bodyRes.frequency.value = spec.bodyHz;
        bodyRes.Q.value = 1.6;
        bodyRes.gain.value = 4.5;

        const lp = audioCtx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.Q.value = 0.65;
        const farCut = isVeryDistant ? 115 : 145;
        const peakCut = isVeryDistant ? (480 + Math.random() * 260) : (spec.lpPeak + Math.random() * 220);
        lp.frequency.setValueAtTime(farCut, t0);
        lp.frequency.exponentialRampToValueAtTime(farCut * 2.1, t0 + totalDur * 0.28);
        lp.frequency.exponentialRampToValueAtTime(peakCut, tPeak);
        lp.frequency.exponentialRampToValueAtTime(farCut * 1.9, t0 + totalDur * 0.74);
        lp.frequency.exponentialRampToValueAtTime(farCut * 0.9, tEnd);

        const peakAmp = isVeryDistant ? (0.009 + Math.random() * 0.005) : (0.015 + Math.random() * 0.008);
        const N_CURVE = 72;
        const engCurve = new Float32Array(N_CURVE);
        const airCurve = new Float32Array(N_CURVE);
        const widthTerm = isVeryDistant ? 0.24 : 0.16;
        for (let k = 0; k < N_CURVE; k++) {
          const u = k / (N_CURVE - 1);
          const distTerm = (u - peakU) / widthTerm;
          const invDist = 1.0 / (1.0 + distTerm * distTerm);
          const edgeIn = Math.min(1.0, u / 0.16);
          const edgeOut = Math.min(1.0, (1.0 - u) / 0.18);
          const taper = (0.5 - 0.5 * Math.cos(Math.PI * edgeIn)) * (0.5 - 0.5 * Math.cos(Math.PI * edgeOut));
          const env = invDist * taper;
          const shiftDip = (shiftU > 0 && Math.abs(u - shiftU) < 0.018) ? 0.45 : 1.0;
          engCurve[k] = peakAmp * env * shiftDip;
          airCurve[k] = peakAmp * (isVeryDistant ? 0.22 : 0.38) * Math.pow(env, 1.2);
        }

        const engGain = audioCtx.createGain();
        engGain.gain.setValueAtTime(0, t0);
        engGain.gain.setValueCurveAtTime(engCurve, t0, totalDur);

        osc1.connect(g1); g1.connect(shaper);
        osc2.connect(g2); g2.connect(shaper);
        oscSub.connect(gSub); gSub.connect(shaper);
        shaper.connect(bodyRes);
        bodyRes.connect(lp);
        lp.connect(engGain);
        engGain.connect(dest);
        if (spatialConvolver && isVeryDistant) {
          const revSend = audioCtx.createGain();
          revSend.gain.value = 0.24;
          engGain.connect(revSend);
          revSend.connect(spatialConvolver);
        }

        osc1.start(t0); osc1.stop(tEnd + 0.04);
        osc2.start(t0); osc2.stop(tEnd + 0.04);
        oscSub.start(t0); oscSub.stop(tEnd + 0.04);
        lfo.start(t0); lfo.stop(tEnd + 0.04);

        const nSrc = audioCtx.createBufferSource();
        nSrc.buffer = noiseBufferGlobal;
        nSrc.loop = true;
        const bp = audioCtx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 0.80;
        bp.frequency.setValueAtTime(320, t0);
        bp.frequency.exponentialRampToValueAtTime(isVeryDistant ? 680 : 1200, tPeak);
        bp.frequency.exponentialRampToValueAtTime(240, tEnd);

        const nGain = audioCtx.createGain();
        nGain.gain.setValueAtTime(0, t0);
        nGain.gain.setValueCurveAtTime(airCurve, t0, totalDur);

        nSrc.connect(bp);
        bp.connect(nGain);
        nGain.connect(dest);
        nSrc.start(t0, Math.random() * 1.5); nSrc.stop(tEnd + 0.04);

        return totalDur * 1000;
      }


      let nextDistantRoamMs = 0;
      let lastPassByStartMs = 0;
      function playDistantCircuitCar() {
        if (!audioCtx || isMuted || !noiseBufferGlobal) return 22000;
        const spec = PASSBY_CAR_TYPES[Math.floor(Math.random() * PASSBY_CAR_TYPES.length)];
        const totalDur = 22.0 + Math.random() * 8.0; // 22 - 30s continuous distant stint
        const t0 = audioCtx.currentTime + 0.05;
        const tEnd = t0 + totalDur;
        const dir = Math.random() < 0.5 ? 1 : -1;

        const pan = audioCtx.createStereoPanner ? audioCtx.createStereoPanner() : null;
        if (pan) {
          pan.pan.setValueAtTime(-0.36 * dir, t0);
          pan.pan.linearRampToValueAtTime(0.36 * dir, tEnd);
          pan.connect(masterComp || masterGain);
        }
        const dest = pan || (masterComp || masterGain);

        const osc1 = audioCtx.createOscillator();
        osc1.type = 'sawtooth';
        const osc2 = audioCtx.createOscillator();
        osc2.type = spec.harmType;
        const oscSub = audioCtx.createOscillator();
        oscSub.type = 'sine';

        // Continuous distant circuit driving: multi-gear upshifts on straights + braking downshift blips for corners
        const baseFreq = spec.baseMin + Math.random() * (spec.baseMax - spec.baseMin);
        const pitchEvents = []; // { t, mul }
        const gainDips = [];    // { t, width, depth }
        let tCur = 0;
        let curMul = 0.72;
        while (tCur < totalDur - 1.2) {
          const r = Math.random();
          if (r < 0.58) {
            // Pull hard through a gear then crisp upshift
            const leg = 1.8 + Math.random() * 2.2;
            const tShift = Math.min(totalDur - 0.6, tCur + leg);
            const topMul = Math.min(1.55, curMul * (1.26 + Math.random() * 0.22));
            pitchEvents.push({ t: tShift, mul: topMul });
            gainDips.push({ t: tShift / totalDur, w: 0.008, d: 0.38 });
            curMul = Math.max(0.68, topMul * 0.72);
            pitchEvents.push({ t: Math.min(totalDur, tShift + 0.10), mul: curMul });
            tCur = tShift + 0.12;
          } else {
            // Corner entry: lift off + heel-toe downshift blip + corner exit acceleration
            const decelDur = 1.1 + Math.random() * 0.8;
            const tApex = Math.min(totalDur - 0.8, tCur + decelDur);
            const midDrop = Math.max(0.56, curMul * 0.78);
            const tBlip = tCur + decelDur * 0.55;
            pitchEvents.push({ t: tBlip - 0.05, mul: midDrop });
            pitchEvents.push({ t: tBlip + 0.04, mul: midDrop * 1.24 }); // rev-match blip!
            curMul = Math.max(0.60, midDrop * 0.92);
            pitchEvents.push({ t: tApex, mul: curMul });
            tCur = tApex;
          }
        }

        const applyTrajectory = (osc, mult) => {
          osc.frequency.setValueAtTime(baseFreq * 0.72 * mult, t0);
          for (const ev of pitchEvents) {
            osc.frequency.exponentialRampToValueAtTime(Math.max(24, baseFreq * ev.mul * mult), t0 + ev.t);
          }
        };
        applyTrajectory(osc1, 1.0);
        applyTrajectory(osc2, spec.harmMul);
        applyTrajectory(oscSub, spec.subMul);

        const lfo = audioCtx.createOscillator();
        lfo.frequency.value = 14 + Math.random() * 7;
        const lfoGain = audioCtx.createGain();
        lfoGain.gain.value = 15;
        lfo.connect(lfoGain);
        lfoGain.connect(osc1.detune);
        lfoGain.connect(osc2.detune);

        const g1 = audioCtx.createGain(); g1.gain.value = 0.76;
        const g2 = audioCtx.createGain(); g2.gain.value = spec.harmGain * 0.58;
        const gSub = audioCtx.createGain(); gSub.gain.value = 0.45;

        const shaper = audioCtx.createWaveShaper();
        shaper.curve = getPassByShaperCurve();
        const lp = audioCtx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.Q.value = 0.65;
        lp.frequency.setValueAtTime(210, t0);
        lp.frequency.linearRampToValueAtTime(380 + Math.random() * 140, t0 + totalDur * 0.5);
        lp.frequency.linearRampToValueAtTime(200, tEnd);

        // Smooth crossfade-friendly envelope (3.5s fade-in, steady distant presence, 3.5s fade-out)
        const N_C = 96;
        const curve = new Float32Array(N_C);
        const peakAmp = 0.0062 + Math.random() * 0.0025;
        for (let k = 0; k < N_C; k++) {
          const u = k / (N_C - 1);
          const fadeIn = Math.min(1.0, u / 0.14);
          const fadeOut = Math.min(1.0, (1.0 - u) / 0.14);
          const swell = 0.76 + 0.24 * Math.sin(Math.PI * u * 3.0 + 0.5);
          let env = (0.5 - 0.5 * Math.cos(Math.PI * fadeIn)) * (0.5 - 0.5 * Math.cos(Math.PI * fadeOut)) * swell;
          for (const gd of gainDips) {
            if (Math.abs(u - gd.t) < gd.w) env *= gd.d;
          }
          curve[k] = peakAmp * env;
        }
        const gain = audioCtx.createGain();
        gain.gain.setValueAtTime(0, t0);
        gain.gain.setValueCurveAtTime(curve, t0, totalDur);

        osc1.connect(g1); g1.connect(shaper);
        osc2.connect(g2); g2.connect(shaper);
        oscSub.connect(gSub); gSub.connect(shaper);
        shaper.connect(lp);
        lp.connect(gain);
        gain.connect(dest);
        if (spatialConvolver) {
          const revSend = audioCtx.createGain();
          revSend.gain.value = 0.38;
          gain.connect(revSend);
          revSend.connect(spatialConvolver);
        }
        osc1.start(t0); osc1.stop(tEnd + 0.06);
        osc2.start(t0); osc2.stop(tEnd + 0.06);
        oscSub.start(t0); oscSub.stop(tEnd + 0.06);
        lfo.start(t0); lfo.stop(tEnd + 0.06);
        return totalDur * 1000;
      }

      function updateAmbientPassByAudio(nowMs) {
        if (!(menuActive || pauseActive) || !audioCtx || audioCtx.state !== 'running' || isMuted) {
          return;
        }
        if (ambientCarNextMs[0] <= 0) {
          // Stagger initial arrivals wide apart so they don't clump
          const initOffsets = [600, 4200, 8100, 12400, 16800];
          for (let i = 0; i < 5; i++) {
            ambientCarNextMs[i] = nowMs + initOffsets[i] + Math.random() * 1600;
          }
          nextDistantRoamMs = nowMs + 250;
          return;
        }
        for (let i = 0; i < 5; i++) {
          if (nowMs >= ambientCarNextMs[i]) {
            // Anti-clump guard: usually keep >=2.4s spacing, with ~25% chance to overlap/race together
            if (nowMs - lastPassByStartMs < 2400 && Math.random() < 0.75) {
              ambientCarNextMs[i] = nowMs + 2200 + Math.random() * 3800;
              continue;
            }
            const durMs = playMenuPassByCar(i);
            lastPassByStartMs = nowMs;
            ambientCarNextMs[i] = nowMs + durMs + (5500 + Math.random() * 11500);
          }
        }
        // Continuous crossfaded distant track runner (always audible far away with gear shifts)
        if (nowMs >= nextDistantRoamMs) {
          const roamDurMs = playDistantCircuitCar();
          nextDistantRoamMs = nowMs + roamDurMs * 0.84; // 16% overlap crossfade = uninterrupted distant running
        }
      }

      function playHandbrakeClick() {
        if (!audioCtx || isMuted || !noiseBufferGlobal) return;
        const now = audioCtx.currentTime;
        for (let r = 0; r < 2; r++) {
          const t = now + r * 0.028;
          const nSrc = audioCtx.createBufferSource();
          nSrc.buffer = noiseBufferGlobal;
          const bp = audioCtx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = 1850 + r * 350;
          bp.Q.value = 6.0;
          const g = audioCtx.createGain();
          g.gain.setValueAtTime(0.12, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.02);
          nSrc.connect(bp); bp.connect(g); g.connect(masterComp || masterGain);
          nSrc.start(t); nSrc.stop(t + 0.024);
        }
      }

      function playImpactSound(intensity = 0.6) {
        if (!audioCtx || isMuted || !noiseBufferGlobal) return;
        const nowMs = performance.now();
        if (nowMs - lastImpactAudioTime < 180) return;
        lastImpactAudioTime = nowMs;
        const now = audioCtx.currentTime;
        const amp = THREE.MathUtils.clamp(intensity, 0.15, 1.0);
        const osc = audioCtx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(105, now);
        osc.frequency.exponentialRampToValueAtTime(34, now + 0.14);
        const og = audioCtx.createGain();
        og.gain.setValueAtTime(0.35 * amp, now);
        og.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
        osc.connect(og); og.connect(masterComp || masterGain);
        osc.start(now); osc.stop(now + 0.16);

        const nSrc = audioCtx.createBufferSource();
        nSrc.buffer = noiseBufferGlobal;
        const bp = audioCtx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 460;
        bp.Q.value = 1.5;
        const ng = audioCtx.createGain();
        ng.gain.setValueAtTime(0.28 * amp, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        nSrc.connect(bp); bp.connect(ng); ng.connect(masterComp || masterGain);
        nSrc.start(now); nSrc.stop(now + 0.14);
      }

      ['pointerdown', 'touchstart', 'keydown'].forEach((evName) => {
        window.addEventListener(evName, () => {
          if (!audioCtx || audioCtx.state === 'suspended') initAudio();
        }, { passive: true });
      });

      document.getElementById('btn-mute').addEventListener('click', () => {
        initAudio();
        isMuted = !isMuted;
        document.getElementById('btn-mute').textContent = isMuted ? 'MUTE' : 'SND';
        if (audioCtx && masterGain) {
          masterGain.gain.setTargetAtTime(isMuted ? 0 : 1.12, audioCtx.currentTime, 0.04);
        }
      });

      // ============================================================
      // 6. INPUT HANDLING & CAMERA MODES
      // ============================================================

export { audioCtx, masterGain, masterComp, isMuted, prevHandbrakeAudio, CAR_ACOUSTIC_PROFILES, spatialWetGain, tunnelWetGain, cabinFilter, updateSpatialIR, syncAudioListenerFromCamera, audioDebugState, WaveguideEngineKernel, initAudio, playBovOrPop, playShiftClunk, playSuspThump, playAbsPulse, updateAmbientPassByAudio, playHandbrakeClick, playImpactSound };
