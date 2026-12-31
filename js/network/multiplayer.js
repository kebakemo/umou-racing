import "../core/telemetry.js";
import { UmouSettings } from "../config.js";
import { liveSetup, CAR_PARAMS } from "../physics/tire.js";
import { renderer, scene } from "../graphics/renderer.js";
import { circuitNodes, circuitClosestIdx, circuitState } from "../tracks/circuit.js";
import { tougeNodes, tougeClosestIdx, tougeState } from "../tracks/touge.js";
import { nringNodes, nringBuilt, nringClosestIdx, nringCross, nringState } from "../tracks/nring.js";
import { carContactShadowMesh, jdmGroup, jdmPaintMatRef, keiPaintMatRef, r33PaintMatRef, jdmBrakeMat, factoryState } from "../vehicles/factory.js";
import { keiGroup, keiBrakeMat, coupeState } from "../vehicles/coupe.js";
import { hatchGroup, coupeGroup, crownGroup, mitsuIGroup, wagonrGroup, streetBrakeMat, streetPaintMats } from "../vehicles/truck.js";
import { r33Group, r33BrakeMat, compactState } from "../vehicles/compact.js";
import { cc0Group, cc0Loaded, selectCarEl } from "../vehicles/cad.js";
import { manualTrans, btnMt, hudTransMode, pauseActive, inputState } from "../core/input.js";
import { state, resetDynamicState } from "../core/state.js";
import { baylineNodes, baylineTrafficCars, baylineSameTrafficCars, baylineBuilt, baylineClosestIdx, baylineState } from "../tracks/bayline.js";
import { shutoBuilt, shutoNodes, shutoClosestIdx, shutoTrafficCars, shutoState } from "../tracks/shuto.js";
import { setupCacheVersion, customState } from "../tracks/custom.js";
import { spectateMode, raceState } from "../modes/race.js";
import { spatialWarpPending, hudState } from "../ui/hud.js";
import { menuActive, activeGameMode, MENU_REGISTRY, syncHudVisibilityForMenu, menuSubMode, menuCourseEl, renderMainMenu, carStudioOpen, carStudioEl, applyCarPaintColor, menuOverlayEl, updateMenuHeroLabel, menuState } from "../ui/menu.js";

export const multiplayerState = {
  get _sFpsFrames() { return _sFpsFrames; }, set _sFpsFrames(value) { _sFpsFrames = value; },
  get _sFpsT0() { return _sFpsT0; }, set _sFpsT0(value) { _sFpsT0 = value; },
};

const MP_MAX_PLAYERS = 16;
      const MP_PREFIX = 'apexnight-mp-v1-';
      const MP_PUB_PREFIX = 'apexnight-pub-v1-';
      const MP_PUB_SLOTS = 8;
      const MP_SLOT_COLORS = [
        '#f97316', '#38bdf8', '#10b981', '#f43f5e', '#a855f7', '#eab308', '#14b8a6', '#ec4899',
        '#6366f1', '#84cc16', '#fb923c', '#22d3ee', '#34d399', '#fb7185', '#c084fc', '#fde047'
      ];
      const MP_COURSE_LIST = [
        { id: 'docks',   label: '埠頭コンテナヤード (800x800m)' },
        { id: 'circuit', label: '専用ドリフトコース (1.42km)' },
        { id: 'nring',   label: 'ニュルニュル北コース (20.75km)' },
        { id: 'shuto',   label: '羽毛高速 (湾岸JCT・ウモウPA / 20.18km)' },
        { id: 'corkscrew', label: '制作中サーキット (5.16km)' },
        { id: 'drag',    label: '港湾ドラッグコース (1000m)' }
      ];
      const MP_RACE_COURSE_LIST = MP_COURSE_LIST.filter(c => c.id !== 'docks' && c.id !== 'corkscrew');
      const MP_PAINTS = [
        { name: 'パールホワイト', hex: 0xe2e8f0 },
        { name: 'ベイサイドブルー', hex: 0x1d4ed8 },
        { name: 'ミッドナイトパープル', hex: 0x150522 },
        { name: 'ガングレー', hex: 0x475569 },
        { name: 'アクティブレッド', hex: 0xb91c1c },
        { name: 'イエロー', hex: 0xca8a04 }
      ];

      function escHtml(s) {
        return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      }
      function mpIsValidPacket(pkt) {
        return !!pkt && typeof pkt === 'object' && !Array.isArray(pkt) && typeof pkt.t === 'string' && pkt.t.length > 0 && pkt.t.length <= 24;
      }
      function mpSanitizePlayer(p) {
        if (!p || typeof p !== 'object') return null;
        const id = String(p.id || '').slice(0, 64);
        if (!id) return null;
        const rawCar = String(p.car || 'r33');
        return {
          id,
          slot: Math.max(0, Math.min(MP_MAX_PLAYERS - 1, (mpSanitizeNum(p.slot, 0, MP_MAX_PLAYERS - 1, 0) | 0))),
          name: mpSanitizeName(p.name),
          car: MP_ALLOWED_CARS.has(rawCar) ? rawCar : 'r33',
          color: (mpSanitizeNum(p.color, 0, 0xffffff, 0xe2e8f0) | 0),
          ready: !!p.ready,
          inGame: !!p.inGame,
          pingMs: Math.max(0, Math.min(9999, Math.round(mpSanitizeNum(p.pingMs, 0, 9999, 0)))),
          isHost: !!p.isHost,
          lap: Math.max(1, Math.min(99, (mpSanitizeNum(p.lap, 1, 99, 1) | 0))),
          prog: mpSanitizeNum(p.prog, -1e6, 1e6, 0),
          fin: !!p.fin,
          finMs: Math.max(0, mpSanitizeNum(p.finMs, 0, 86400000, 0))
        };
      }
      function genMpCode() {
        const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
        let out = '';
        for (let i = 0; i < 5; i++) out += chars[Math.floor(Math.random() * chars.length)];
        return out;
      }

      const mpState = {
        active: false,
        role: null, // 'host' | 'guest'
        phase: 'idle', // 'idle' | 'connecting' | 'lobby' | 'countdown' | 'racing'
        roomCode: '',
        roomName: '',
        isPublic: false,
        maxPlayers: 16,
        pubPeer: null,
        publicRooms: [],
        scanningPublic: false,
        peer: null,
        hostConn: null,
        conns: new Map(), // host: peerId -> { conn, slot, lastSeen, pingMs }
        players: new Map(), // id -> { id, slot, name, car, color, ready, pingMs, isHost, lap, prog, fin, finMs }
        remotes: new Map(), // id -> { mesh, wheels, brakeMat, shadow, labelSprite, snapBuf, lastSeq, x, y, z, yaw, pitch, roll, vx, vz, speed, wheelSpinAngle, car, color, name }
        myId: '',
        mySlot: 0,
        myName: UmouSettings.get('mpName', '') || ('Driver-' + Math.floor(100 + Math.random() * 900)),
        myColor: 0xe2e8f0,
        myReady: false,
        myInGame: false,
        loadingToken: 0,
        gridReadyPeers: new Set(),
        prepareTimer: null,
        lapSectors: 0,
        raceResultShown: false,
        allFinAt: 0,
        autoReturnTimer: null,
        visibilityGraceUntil: 0,
        pubScanner: null,
        course: 'circuit',
        mode: 'freerun', // 'freerun' | 'race'
        laps: 1,
        collision: false, // false = ghost, true = clean contact
        statusMsg: '',
        statusErr: false,
        seqOut: 0,
        lastPoseSentMs: 0,
        lastWorldSentMs: 0, lastTrafficSentMs: 0, trafficSeqOut: 0, trafficSeqIn: -1, trafficSnap: null,
        lastHeartbeatMs: 0,
        lastPingMs: 0,
        pingMs: 0,
        countdownEndMs: 0,
        raceStartMs: 0,
        spawnGhostUntil: 0,
        myLap: 1,
        myProg: 0,
        myFin: false,
        myFinMs: 0,
        prevNodeIdx: 0,
        lastHostSeenMs: 0,
        chatLog: [],
        heartbeatTimer: 0,
        standingsOpen: false,
        chatOpen: false
      };

      const MP_ALLOWED_CARS = new Set(['r33', 'jdm', 'kei', 'cc0', 'hatch', 'coupe', 'crown', 'mitsu_i', 'mitsu_i_cup', 'wagonr_custom']);
      const MP_ALLOWED_COURSES = new Set(MP_RACE_COURSE_LIST.map(c => c.id));
      function mpWrapAnglePi(a) {
        let x = Number(a);
        if (!Number.isFinite(x)) return 0;
        x = ((x + Math.PI) % (Math.PI * 2) + (Math.PI * 2)) % (Math.PI * 2) - Math.PI;
        return x;
      }
      function mpSanitizeNum(v, min, max, fallback = 0) {
        const n = Number(v);
        if (!Number.isFinite(n)) return fallback;
        return n < min ? min : (n > max ? max : n);
      }
      function mpSanitizeName(v) {
        return String(v || 'Driver').replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 12) || 'Driver';
      }
      function mpSanitizeChat(v) {
        return String(v || '').replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 80);
      }
      function mpValidateGuestPose(entry, pl, rem, pkt, nowMs) {
        if (!entry || !pl) return null;
        if (!entry.rl) entry.rl = { lastPoseMs: 0, lastChatMs: 0, lastProfMs: 0, lastWarpMs: 0, strikes: 0, lastX: null, lastZ: null, lastPoseT: 0, verifiedLap: 1 };
        const rl = entry.rl;
        if (nowMs - rl.lastPoseMs < 18) return null;
        rl.lastPoseMs = nowMs;

        const x = mpSanitizeNum(pkt.x, -25000, 25000, NaN);
        const y = mpSanitizeNum(pkt.y, -500, 1500, NaN);
        const z = mpSanitizeNum(pkt.z, -25000, 25000, NaN);
        const vx = mpSanitizeNum(pkt.vx, -145, 145, 0);
        const vz = mpSanitizeNum(pkt.vz, -145, 145, 0);
        const spd = mpSanitizeNum(pkt.spd, 0, 145, Math.hypot(vx, vz));
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
          rl.strikes++;
          return null;
        }

        const isWarp = !!pkt.warp && (nowMs - (rl.lastWarpMs || 0) >= 800);
        if (mpState.phase === 'countdown') {
          if (rem && rem.snapBuf && rem.snapBuf.length > 0 && mpState.countdownEndMs && (mpState.countdownEndMs - nowMs) < 2600) {
            const gp = getMpGridPose(mpState.course, pl.slot);
            if (!isWarp && Math.hypot(x - gp.x, z - gp.z) > 6.5) {
              rl.strikes++;
              return null;
            }
          }
        } else if (isWarp) {
          rl.lastWarpMs = nowMs;
          if (rem && rem.snapBuf) rem.snapBuf.length = 0;
        } else if (rl.lastX !== null && (nowMs - (mpState.raceStartMs || 0) > 3500)) {
          const dtS = Math.max(0.02, (nowMs - rl.lastPoseT) * 0.001);
          const dist = Math.hypot(x - rl.lastX, z - rl.lastZ);
          const impliedSpd = dist / dtS;
          if ((dist > 45 && dtS < 0.5) || impliedSpd > 140) {
            rl.strikes++;
            if (rl.strikes === 5) mpAddChat('ANTI-CHEAT', `${pl.name} に異常速度/テレポートを検知`, pl.slot);
            return null;
          }
        }
        rl.lastX = x; rl.lastZ = z; rl.lastPoseT = nowMs;
        rl.strikes = Math.max(0, rl.strikes - 0.05);

        let lap = mpSanitizeNum(pkt.lap, 1, 99, 1) | 0;
        let prog = mpSanitizeNum(pkt.prog, 0, 1e7, 0);
        let fin = !!pkt.fin;
        let finMs = mpSanitizeNum(pkt.finMs, 0, 3600000, 0);
        if (mpState.mode === 'race' && mpState.phase === 'racing') {
          if (lap > rl.verifiedLap + 1) lap = rl.verifiedLap;
          else rl.verifiedLap = Math.max(rl.verifiedLap, lap);
          const minLapMs = mpState.course === 'nring' ? 120000 : (mpState.course === 'bayline' || mpState.course === 'shuto' ? 65000 : 12000);
          if (fin && (nowMs - mpState.raceStartMs) < minLapMs * mpState.laps) {
            fin = false; finMs = 0;
            rl.strikes++;
          }
        }

        return {
          x, y, z, vx, vz, spd,
          yaw: mpWrapAnglePi(pkt.yaw),
          pitch: mpSanitizeNum(pkt.pitch, -1.5, 1.5, 0),
          roll: mpSanitizeNum(pkt.roll, -1.5, 1.5, 0),
          steer: mpSanitizeNum(pkt.steer, -1.2, 1.2, 0),
          brk: !!pkt.brk,
          warp: isWarp,
          lap, prog, fin, finMs
        };
      }

      const mpHudEl = document.getElementById('mp-ingame-hud');
      const mpCountdownEl = document.getElementById('mp-countdown');
      const mpCountdownTextEl = document.getElementById('mp-countdown-text');

      function mpToast(msg) {
        const el = document.getElementById('mp-hud-toast');
        if (!el) return;
        el.textContent = msg;
        el.classList.remove('hidden');
        clearTimeout(mpToast._t);
        mpToast._t = setTimeout(() => el.classList.add('hidden'), 3200);
      }

      function mpAddChat(name, text, slot) {
        const cleanName = String(name || 'Driver').slice(0, 14);
        const cleanText = String(text || '').slice(0, 80);
        if (!cleanText) return;
        mpState.chatLog.push({ name: cleanName, text: cleanText, color: MP_SLOT_COLORS[(slot || 0) % MP_SLOT_COLORS.length] });
        if (mpState.chatLog.length > 24) mpState.chatLog.shift();
        const logEl = document.getElementById('mp-hud-chat-log');
        if (logEl) {
          logEl.innerHTML = mpState.chatLog.map(m => `<div><span class="font-bold" style="color:${m.color}">${escHtml(m.name)}:</span> <span>${escHtml(m.text)}</span></div>`).join('');
          logEl.scrollTop = logEl.scrollHeight;
        }
        mpToast(`${cleanName}: ${cleanText}`);
      }

      function makeNameplateSprite(name, slot) {
        if (typeof document === 'undefined') return null;
        const c = document.createElement('canvas');
        c.width = 256; c.height = 48;
        const ctx = c.getContext('2d');
        const label = String(name || 'Driver').slice(0, 12);
        const dotCol = MP_SLOT_COLORS[(slot || 0) % 6];
        ctx.font = '600 22px system-ui, -apple-system, sans-serif';
        const tw = ctx.measureText(label).width;
        const startX = Math.max(18, (256 - (tw + 16)) * 0.5);
        // Clean floating text with subtle shadow and small slot dot (no heavy bordered box)
        ctx.fillStyle = dotCol;
        ctx.beginPath();
        ctx.arc(startX + 4, 24, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowColor = 'rgba(0,0,0,0.88)';
        ctx.shadowBlur = 6;
        ctx.shadowOffsetY = 1;
        ctx.fillStyle = 'rgba(248,250,252,0.95)';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, startX + 14, 24);
        const tex = new THREE.CanvasTexture(c);
        const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
        const sp = new THREE.Sprite(mat);
        sp.scale.set(1.25, 0.24, 1);
        sp.position.set(0, 1.66, 0);
        return sp;
      }

      function disposeRemoteMesh(rem) {
        if (!rem) return;
        if (rem.snapBuf) rem.snapBuf.length = 0;
        if (rem.ghostMats) rem.ghostMats.length = 0;
        if (rem.root && rem.root.parent) rem.root.parent.remove(rem.root);
        if (rem.root) {
          rem.root.traverse((o) => {
            if (o.geometry && o.userData && o.userData.clonedGeo && typeof o.geometry.dispose === 'function') {
              o.geometry.dispose();
            }
            if (o.material) {
              const mats = Array.isArray(o.material) ? o.material : [o.material];
              for (const m of mats) {
                if (!m) continue;
                if (m.map && o.isSprite && typeof m.map.dispose === 'function') {
                  m.map.dispose();
                  m.map = null;
                }
                if (m !== jdmBrakeMat && m !== r33BrakeMat && m !== streetBrakeMat && m !== keiBrakeMat) {
                  if (typeof m.dispose === 'function' && ((o.userData && o.userData.clonedMat) || o.isSprite)) m.dispose();
                }
              }
            }
          });
        }
      }

      function buildRemotePlayerMesh(player) {
        const root = new THREE.Group();
        root.rotation.order = 'YXZ';
        const chassis = new THREE.Group();
        chassis.rotation.order = 'YXZ';
        root.add(chassis);
        const shadow = carContactShadowMesh.clone();
        shadow.material = carContactShadowMesh.material.clone();
        shadow.userData.clonedMat = true;
        root.add(shadow);

        const srcMap = {
          r33: r33Group, jdm: jdmGroup, cc0: (cc0Loaded ? cc0Group : jdmGroup),
          hatch: hatchGroup, coupe: coupeGroup, crown: crownGroup,
          mitsu_i: mitsuIGroup, mitsu_i_cup: mitsuIGroup,
          wagonr_custom: wagonrGroup, kei: keiGroup
        };
        const srcGroup = srcMap[player.car] || r33Group;
        const clone = srcGroup.clone();
        clone.visible = true;
        if (player.car === 'mitsu_i' || player.car === 'mitsu_i_cup') {
          const aeroSub = clone.getObjectByName('mitsuICupAero');
          if (aeroSub) aeroSub.visible = (player.car === 'mitsu_i_cup');
        }

        const brakeMat = new THREE.MeshStandardMaterial({ color: 0x7a0d12, emissive: 0xff1616, emissiveIntensity: 0.15, roughness: 0.12, metalness: 0.15 });
        let clonedPaintMat = null;
        const paintHex = player.color ?? 0xe2e8f0;
        const basePaintRefs = [r33PaintMatRef, jdmPaintMatRef, keiPaintMatRef, hatchGroup.userData.paintMat, coupeGroup.userData.paintMat, crownGroup.userData.paintMat, mitsuIGroup.userData.paintMat, wagonrGroup.userData.paintMat];

        clone.traverse((obj) => {
          if (!obj.isMesh) return;
          obj.castShadow = false;
          obj.receiveShadow = false;
          const m = obj.material;
          if (!m) return;
          if (m === jdmBrakeMat || m === r33BrakeMat || m === streetBrakeMat || m === keiBrakeMat) {
            obj.material = brakeMat;
          } else if (basePaintRefs.includes(m) || streetPaintMats.includes(m)) {
            if (!clonedPaintMat) {
              clonedPaintMat = m.clone();
              clonedPaintMat.color.setHex(paintHex);
            }
            obj.material = clonedPaintMat;
            obj.userData.clonedMat = true;
          }
        });

        const wheels = ['FL', 'FR', 'RL', 'RR'].map((tag) => {
          const piv = clone.getObjectByName('aiWheel_' + tag);
          return piv ? { piv, spin: piv.getObjectByName('aiWheelSpin'), isFront: tag[0] === 'F' } : null;
        });

        const ghostMats = [];
        clone.traverse((o) => {
          if (o.isMesh && o.material) {
            const arr = Array.isArray(o.material) ? o.material : [o.material];
            const clonedArr = arr.map((m) => {
              if (!m) return m;
              if (m === brakeMat) {
                if (m.userData._origOpacity === undefined) {
                  m.userData._origOpacity = m.opacity;
                  m.userData._origTransparent = !!m.transparent;
                  m.userData._origDepthWrite = m.depthWrite !== false;
                }
                ghostMats.push(m);
                return m;
              }
              const cm = m.clone();
              cm.userData._origOpacity = cm.opacity;
              cm.userData._origTransparent = !!cm.transparent;
              cm.userData._origDepthWrite = cm.depthWrite !== false;
              ghostMats.push(cm);
              return cm;
            });
            o.material = Array.isArray(o.material) ? clonedArr : clonedArr[0];
            o.userData.clonedMat = true;
          }
        });
        chassis.add(clone);
        const labelSprite = makeNameplateSprite(player.name, player.slot);
        if (labelSprite) root.add(labelSprite);
        scene.add(root);

        return {
          root, chassis, shadow, brakeMat, wheels, labelSprite, ghostMats, isGhostVisual: null,
          car: player.car, color: paintHex, name: player.name, slot: player.slot,
          snapBuf: [], lastSeq: -1, jitterMs: 18, lastArrMs: 0,
          x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, vx: 0, vz: 0, speed: 0, wheelSpinAngle: 0
        };
      }

      function syncRemoteMeshes() {
        for (const [pid, rem] of mpState.remotes.entries()) {
          const pl = mpState.players.get(pid);
          if (!pl || pid === mpState.myId) {
            disposeRemoteMesh(rem);
            mpState.remotes.delete(pid);
          }
        }
        for (const [pid, pl] of mpState.players.entries()) {
          if (pid === mpState.myId) continue;
          const existing = mpState.remotes.get(pid);
          if (!existing || existing.car !== pl.car || existing.color !== pl.color || existing.name !== pl.name || existing.slot !== pl.slot) {
            if (existing) disposeRemoteMesh(existing);
            const built = buildRemotePlayerMesh(pl);
            if (existing) {
              built.snapBuf = existing.snapBuf;
              built.lastSeq = existing.lastSeq;
              built.x = existing.x; built.y = existing.y; built.z = existing.z;
              built.yaw = existing.yaw;
            }
            built.root.visible = (mpState.phase === 'countdown' || mpState.phase === 'racing');
            mpState.remotes.set(pid, built);
          } else {
            existing.root.visible = (mpState.phase === 'countdown' || mpState.phase === 'racing');
          }
        }
      }

      function getMpGridPose(courseId, slotIdx) {
        const col = slotIdx % 2 === 0 ? -2.1 : 2.1;
        const row = Math.floor(slotIdx / 2);
        const backM = row * 7.5;
        if (courseId === 'nring' && nringBuilt && nringNodes.length > 0) {
          const N = nringNodes.length;
          const baseIdx = ((N - 245) % N + N) % N;
          const idx = ((baseIdx - row * 4) % N + N) % N;
          const nd = nringNodes[idx];
          const lat = col * 0.95;
          return {
            x: nd.x + nd.nx * lat,
            y: nd.y + nringCross(nd, lat),
            z: nd.z + nd.nz * lat,
            yaw: Math.atan2(nd.tx, nd.tz),
            nodeIdx: idx
          };
        }
        if (courseId === 'circuit' && circuitNodes && circuitNodes.length > 0) {
          const N = circuitNodes.length;
          const idx = ((N - Math.round(backM / 2.5)) % N + N) % N;
          const nd = circuitNodes[idx];
          return { x: nd.x + nd.nx * col, y: nd.y, z: nd.z + nd.nz * col, yaw: Math.atan2(nd.tx, nd.tz), nodeIdx: idx };
        }
        if (courseId === 'touge' && tougeNodes && tougeNodes.length > 0) {
          const nd = tougeNodes[0];
          const nx = -nd.tz, nz = nd.tx;
          return {
            x: nd.x - nd.tx * backM + nx * (col * 0.72),
            y: nd.y,
            z: nd.z - nd.tz * backM + nz * (col * 0.72),
            yaw: Math.atan2(nd.tx, nd.tz),
            nodeIdx: 0
          };
        }
        if (courseId === 'bayline' && baylineBuilt && baylineNodes.length > 0) {
          const N = baylineNodes.length;
          const idx = ((N - row * 4) % N + N) % N;
          const nd = baylineNodes[idx];
          const lat = col * 0.95;
          return { x: nd.x + nd.nx * lat, y: nd.y + Math.sin(nd.bank || 0) * lat, z: nd.z + nd.nz * lat, yaw: Math.atan2(nd.tx, nd.tz), nodeIdx: idx };
        }
        if (courseId === 'shuto' && shutoBuilt && shutoNodes.length > 0) {
          const N = shutoNodes.length;
          const idx = ((N - row * 4) % N + N) % N;
          const nd = shutoNodes[idx];
          const lat = col * 0.95;
          return { x: nd.x + nd.nx * lat, y: nd.y + (nd.e || 0) * lat, z: nd.z + nd.nz * lat, yaw: Math.atan2(nd.tx, nd.tz), nodeIdx: idx };
        }
        if (courseId === 'drag') {
          return { x: 424 - backM, y: 0, z: -6 + col * 0.9, yaw: Math.PI / 2, nodeIdx: 0 };
        }
        // docks default
        return { x: col, y: 0, z: -backM, yaw: 0, nodeIdx: 0 };
      }

      function applyMpSpawnPose() {
        const gp = getMpGridPose(mpState.course, mpState.mySlot);
        state.x = gp.x; state.y = gp.y; state.z = gp.z;
        state.physY = gp.y; state.vy = 0;
        state.vx = 0; state.vz = 0;
        state.yaw = gp.yaw; state.yawRate = 0;
        state.pitch = 0; state.roll = 0; state.heave = 0; state.heaveVel = 0;
        state.prevRoadYValid = false; state.smoothRoadVyInit = false;
        state.contactScale = 1.0;
        hudState.spatialWarpPending = true;
        resetDynamicState();
        mpState.spawnGhostUntil = performance.now() + 2600;
        mpState.myLap = 1;
        mpState.myProg = 0;
        mpState.myFin = false;
        mpState.myFinMs = 0;
        mpState.prevNodeIdx = gp.nodeIdx || 0;
      }

      function warpToMpCourse(courseId, afterWarp) {
        const c = MENU_REGISTRY.courses[courseId] || MENU_REGISTRY.courses.docks;
        if (courseId === 'nring' && !nringBuilt) {
          window.__pendingMpWarpCallback = afterWarp;
          c.warp();
          return;
        }
        c.warp();
        if (afterWarp) afterWarp();
      }

      function mpSend(conn, obj) {
        if (!conn || !conn.open) return false;
        try {
          if (conn.dataChannel && conn.dataChannel.bufferedAmount > 49152 && (obj.t === 'pose' || obj.t === 'world' || obj.t === 'traffic')) return false;
          conn.send(obj);
          return true;
        } catch (e) {
          return false;
        }
      }

      function mpBroadcast(obj, excludePeerId = null) {
        for (const [pid, entry] of mpState.conns.entries()) {
          if (pid !== excludePeerId) mpSend(entry.conn, obj);
        }
      }

      function mpRosterPayload() {
        return {
          t: 'roster',
          roomName: mpState.roomName,
          isPublic: !!mpState.isPublic,
          maxPlayers: mpState.maxPlayers || MP_MAX_PLAYERS,
          course: mpState.course,
          mode: mpState.mode,
          laps: mpState.laps,
          collision: mpState.collision,
          physicsMode: mpState.physicsMode || liveSetup.physicsMode || 'real',
          phase: mpState.phase,
          countdownEndMs: mpState.countdownEndMs,
          players: Array.from(mpState.players.values())
        };
      }

      const MP_ICE_CONFIG = {
        iceCandidatePoolSize: 8,
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
          { urls: 'stun:stun2.l.google.com:19302' },
          { urls: 'stun:stun3.l.google.com:19302' },
          { urls: 'stun:stun.cloudflare.com:3478' }
        ]
      };
      const MP_PEER_OPTIONS = {
        host: '0.peerjs.com',
        port: 443,
        path: '/',
        secure: true,
        config: MP_ICE_CONFIG
      };
      let mpPubBc = null;
      function ensurePubBroadcastListener() {
        if (mpPubBc || typeof BroadcastChannel === 'undefined') return;
        try {
          mpPubBc = new BroadcastChannel('umou-pub-rooms-v1');
          mpPubBc.onmessage = (ev) => {
            const msg = ev && ev.data;
            if (!msg || typeof msg !== 'object') return;
            if (msg.t === 'pub_query' && mpState.active && mpState.role === 'host' && mpState.isPublic) {
              mpPubBc.postMessage({
                t: 'pub_announce',
                code: mpState.roomCode,
                name: mpState.roomName || (mpState.myName + 'のルーム'),
                host: mpState.myName,
                course: mpState.course,
                mode: mpState.mode,
                count: mpState.players.size,
                max: mpState.maxPlayers || MP_MAX_PLAYERS,
                local: (mpState.roomCode === 'LOCAL')
              });
            } else if (msg.t === 'pub_announce' && msg.code) {
              if (!mpState.publicRooms.some(r => r.code === msg.code)) {
                mpState.publicRooms.push({
                  code: String(msg.code).slice(0, 12),
                  name: String(msg.name || 'OPEN ROOM').slice(0, 20),
                  host: String(msg.host || 'Host').slice(0, 12),
                  course: String(msg.course || 'circuit'),
                  mode: String(msg.mode || 'freerun'),
                  count: Number(msg.count) || 1,
                  max: Number(msg.max) || MP_MAX_PLAYERS
                });
                if (menuActive && menuSubMode === 'multiplayer' && !mpState.active) renderMpLobbyView();
              }
            }
          };
        } catch (e) {}
      }
      ensurePubBroadcastListener();

      function stopPublicBeacon() {
        if (mpState.pubPeer) { try { mpState.pubPeer.destroy(); } catch (e) {} mpState.pubPeer = null; }
      }

      function syncPublicBeacon() {
        if (!mpState.active || mpState.role !== 'host' || !mpState.isPublic || typeof window.Peer === 'undefined') {
          stopPublicBeacon();
          return;
        }
        if (mpPubBc) {
          try {
            mpPubBc.postMessage({
              t: 'pub_announce',
              code: mpState.roomCode,
              name: mpState.roomName || (mpState.myName + 'のルーム'),
              host: mpState.myName,
              course: mpState.course,
              mode: mpState.mode,
              count: mpState.players.size,
              max: mpState.maxPlayers || MP_MAX_PLAYERS
            });
          } catch (_) {}
        }
        if (mpState.pubPeer && !mpState.pubPeer.destroyed) return;
        let slotTry = 1;
        const tryClaim = () => {
          if (!mpState.active || mpState.role !== 'host' || !mpState.isPublic || slotTry > MP_PUB_SLOTS) return;
          const pubId = MP_PUB_PREFIX + slotTry;
          slotTry++;
          const bp = new window.Peer(pubId, MP_PEER_OPTIONS);
          mpState.pubPeer = bp;
          bp.on('disconnected', () => {
            if (mpState.pubPeer === bp && mpState.active && mpState.isPublic && !bp.destroyed) {
              try { bp.reconnect(); } catch (_) {}
            }
          });
          bp.on('connection', (c) => {
            c.on('data', (pkt) => {
              if (pkt && pkt.t === 'probe') {
                try {
                  c.send({
                    t: 'probe_info',
                    code: mpState.roomCode,
                    name: mpState.roomName || (mpState.myName + 'のルーム'),
                    host: mpState.myName,
                    course: mpState.course,
                    mode: mpState.mode,
                    count: mpState.players.size,
                    max: mpState.maxPlayers || MP_MAX_PLAYERS
                  });
                } catch (_) {}
                setTimeout(() => { try { c.close(); } catch (_) {} }, 350);
              }
            });
          });
          bp.on('error', (err) => {
            if (mpState.pubPeer === bp) {
              try { bp.destroy(); } catch (_) {}
              mpState.pubPeer = null;
              if (err && err.type === 'unavailable-id') tryClaim();
            }
          });
        };
        tryClaim();
      }

      function mpScanPublicRooms() {
        if (mpState.scanningPublic) return;
        mpState.scanningPublic = true;
        mpState.lastPublicScanMs = performance.now();
        mpState.publicRooms = [];
        if (mpPubBc) {
          try { mpPubBc.postMessage({ t: 'pub_query' }); } catch (_) {}
        }
        if (typeof window.Peer === 'undefined') {
          mpState.scanningPublic = false;
          if (menuActive && menuSubMode === 'multiplayer' && !mpState.active) renderMpLobbyView();
          return;
        }
        if (menuActive && menuSubMode === 'multiplayer' && !mpState.active) renderMpLobbyView();
        if (mpState.pubScanner) { try { mpState.pubScanner.destroy(); } catch (_) {} mpState.pubScanner = null; }
        const scanner = new window.Peer(undefined, MP_PEER_OPTIONS);
        mpState.pubScanner = scanner;
        let finished = 0;
        let closed = false;
        const finishScan = () => {
          if (closed) return;
          closed = true;
          clearTimeout(overallTimer);
          mpState.scanningPublic = false;
          if (mpState.pubScanner === scanner) mpState.pubScanner = null;
          try { scanner.destroy(); } catch (_) {}
          if (menuActive && menuSubMode === 'multiplayer' && !mpState.active) renderMpLobbyView();
        };
        const doneOne = () => {
          finished++;
          if (finished >= MP_PUB_SLOTS) finishScan();
        };
        const overallTimer = setTimeout(finishScan, 2500);
        scanner.on('open', () => {
          for (let k = 1; k <= MP_PUB_SLOTS; k++) {
            const c = scanner.connect(MP_PUB_PREFIX + k, { reliable: true, serialization: 'json' });
            let slotDone = false;
            const finSlot = () => { if (!slotDone) { slotDone = true; clearTimeout(tmr); doneOne(); } };
            const tmr = setTimeout(() => { try { c.close(); } catch (_) {} finSlot(); }, 2200);
            c.on('open', () => { try { c.send({ t: 'probe' }); } catch (_) {} });
            c.on('data', (pkt) => {
              if (pkt && pkt.t === 'probe_info' && pkt.code) {
                if (!mpState.publicRooms.some(r => r.code === pkt.code)) {
                  mpState.publicRooms.push({
                    code: String(pkt.code).slice(0, 12),
                    name: String(pkt.name || 'OPEN ROOM').slice(0, 20),
                    host: String(pkt.host || 'Host').slice(0, 12),
                    course: String(pkt.course || 'circuit'),
                    mode: String(pkt.mode || 'freerun'),
                    count: Number(pkt.count) || 1,
                    max: Number(pkt.max) || MP_MAX_PLAYERS
                  });
                  if (menuActive && menuSubMode === 'multiplayer' && !mpState.active) renderMpLobbyView();
                }
                setTimeout(() => { try { c.close(); } catch (_) {} finSlot(); }, 100);
              }
            });
            c.on('error', finSlot);
          }
        });
        scanner.on('error', (err) => {
          if (err && err.type === 'peer-unavailable') {
            doneOne();
            return;
          }
          finishScan();
        });
      }

      function destroyMpSession(silentMsg = '') {
        if (mpState.bc) {
          try {
            if (mpState.role === 'host') mpState.bc.postMessage({ to: '*', from: mpState.myId, pkt: { t: 'host_closed' } });
            else mpState.bc.postMessage({ to: 'HOST', from: mpState.myId, pkt: { t: 'leave', id: mpState.myId } });
            mpState.bc.close();
          } catch (e) {}
          mpState.bc = null;
        }
        if (mpState.reconnectTimer) { clearTimeout(mpState.reconnectTimer); mpState.reconnectTimer = 0; }
        mpState.reconnectAttempts = 0;
        if (mpState.heartbeatTimer) { clearInterval(mpState.heartbeatTimer); mpState.heartbeatTimer = 0; }
        if (mpState.role === 'host') {
          mpBroadcast({ t: 'host_closed' });
        } else if (mpState.hostConn) {
          mpSend(mpState.hostConn, { t: 'leave', id: mpState.myId });
        }
        for (const entry of mpState.conns.values()) {
          try { entry.conn.close(); } catch (e) {}
        }
        mpState.conns.clear();
        if (mpState.hostConn) { try { mpState.hostConn.close(); } catch (e) {} mpState.hostConn = null; }
        stopPublicBeacon();
        if (mpState.pubScanner) { try { mpState.pubScanner.destroy(); } catch (e) {} mpState.pubScanner = null; }
        if (mpState.peer) { try { mpState.peer.destroy(); } catch (e) {} mpState.peer = null; }
        for (const rem of mpState.remotes.values()) disposeRemoteMesh(rem);
        mpState.remotes.clear();
        mpState.players.clear();
        if (mpState.prepareTimer) { clearTimeout(mpState.prepareTimer); mpState.prepareTimer = null; }
        if (mpState.autoReturnTimer) { clearTimeout(mpState.autoReturnTimer); mpState.autoReturnTimer = null; }
        mpState.gridReadyPeers.clear();
        mpState.active = false;
        mpState.role = null;
        mpState.phase = 'idle';
        mpState.myInGame = false;
        mpState.lapSectors = 0;
        mpState.raceResultShown = false;
        mpState.allFinAt = 0;
        mpState.roomCode = '';
        mpState.myReady = false;
        mpState.seqOut = 0;
        mpState.lastPoseSentMs = 0;
        mpState.lastWorldSentMs = 0;
        mpState.lastTrafficSentMs = 0;
        mpState.trafficSeqOut = 0;
        mpState.trafficSeqIn = -1;
        mpState.trafficSnap = null;
        if (mpHudEl) mpHudEl.classList.add('hidden');
        if (mpCountdownEl) mpCountdownEl.classList.add('hidden');
        if (silentMsg) { mpState.statusMsg = silentMsg; mpState.statusErr = true; }
        if (menuActive && menuSubMode === 'multiplayer') renderMpLobbyView();
      }

      function startMpHeartbeat() {
        if (mpState.heartbeatTimer) clearInterval(mpState.heartbeatTimer);
        mpState.heartbeatTimer = setInterval(() => {
          if (!mpState.active) return;
          const now = performance.now();
          const inVisGrace = (now < (mpState.visibilityGraceUntil || 0));
          if (mpState.role === 'host') {
            let changed = false;
            for (const [pid, entry] of mpState.conns.entries()) {
              if (!inVisGrace && (now - entry.lastSeen > 22000)) {
                try { entry.conn.close(); } catch (e) {}
                mpState.conns.delete(pid);
                mpState.players.delete(pid);
                changed = true;
              }
            }
            if (changed) {
              syncRemoteMeshes();
              mpBroadcast(mpRosterPayload());
              if (menuActive && menuSubMode === 'multiplayer') renderMpLobbyView();
            } else {
              mpBroadcast(mpRosterPayload());
            }
          } else if (mpState.role === 'guest') {
            if (!inVisGrace && mpState.lastHostSeenMs && (now - mpState.lastHostSeenMs > 22000)) {
              destroyMpSession('ホストとの接続が切断されました');
              menuState.menuActive = true;
              menuState.menuSubMode = 'multiplayer';
              syncHudVisibilityForMenu();
              renderMainMenu();
              return;
            }
            if (mpState.hostConn && mpState.hostConn.open) {
              mpSend(mpState.hostConn, { t: 'ping', ts: now });
            }
          }
        }, 1200);
      }

      function mpPrepareCourseOnClient(course, mode, laps, collision, onLoaded) {
        mpState.course = course;
        mpState.mode = mode;
        mpState.laps = laps;
        mpState.collision = collision;
        mpState.trafficSeqIn = -1;
        mpState.trafficSeqOut = 0;
        mpState.trafficSnap = null;
        mpState.lastTrafficSentMs = 0;
        mpState.lapSectors = 0;
        mpState.myLap = 1;
        mpState.myProg = 0;
        mpState.myFin = false;
        mpState.myFinMs = 0;
        mpState.prevNodeIdx = 0;
        mpState.raceResultShown = false;
        mpState.allFinAt = 0;
        if (mpState.autoReturnTimer) { clearTimeout(mpState.autoReturnTimer); mpState.autoReturnTimer = null; }

        menuState.menuActive = false;
        menuState.carStudioOpen = false;
        inputState.pauseActive = false;
        raceState.spectateMode = false;
        menuState.activeGameMode = mode === 'race' ? 'race' : 'drift';
        if (carStudioEl) carStudioEl.classList.add('hidden');
        if (menuOverlayEl) menuOverlayEl.classList.add('hidden');

        const chosenPhys = mpState.physicsMode || liveSetup.physicsMode;
        warpToMpCourse(course, () => {
          if (chosenPhys === 'real' || chosenPhys === 'existing') {
            liveSetup.physicsMode = chosenPhys;
            if (typeof setupCacheVersion !== 'undefined') customState.setupCacheVersion++;
            if (typeof syncTuningUiFromState === 'function') syncTuningUiFromState();
          }
          applyMpSpawnPose();
          syncRemoteMeshes();
          syncHudVisibilityForMenu();
          if (mpHudEl) mpHudEl.classList.remove('hidden');
          const roomEl = document.getElementById('mp-hud-room');
          if (roomEl) roomEl.textContent = `${mpState.roomName || ('ROOM: ' + mpState.roomCode)} (${mpState.roomCode})`;
          if (typeof onLoaded === 'function') onLoaded();
        });
      }

      function beginMpSessionOnClient(course, mode, laps, collision, countdownRemainMs, alreadyPrepared = false) {
        if (mpState.prepareTimer) { clearTimeout(mpState.prepareTimer); mpState.prepareTimer = null; }
        mpState.myInGame = true;
        const me = mpState.players.get(mpState.myId);
        if (me) {
          me.inGame = true;
          me.lap = 1; me.prog = 0; me.fin = false; me.finMs = 0;
        }
        const finalizeStart = () => {
          mpState.phase = countdownRemainMs > 100 ? 'countdown' : 'racing';
          mpState.countdownEndMs = performance.now() + Math.max(0, countdownRemainMs);
          mpState.raceStartMs = mpState.countdownEndMs;
          mpPushProfileUpdate();
          mpToast(mode === 'race' ? `オンラインレース (${laps}周) 開始！` : 'オンラインフリーラン開始！');
        };
        if (alreadyPrepared && mpState.course === course) {
          applyMpSpawnPose();
          syncRemoteMeshes();
          finalizeStart();
        } else {
          mpPrepareCourseOnClient(course, mode, laps, collision, finalizeStart);
        }
      }

      function mpReturnToLobbyFromRace(silent = false) {
        if (mpState.prepareTimer) { clearTimeout(mpState.prepareTimer); mpState.prepareTimer = null; }
        if (mpState.autoReturnTimer) { clearTimeout(mpState.autoReturnTimer); mpState.autoReturnTimer = null; }
        mpState.phase = 'lobby';
        mpState.myInGame = false;
        mpState.lapSectors = 0;
        mpState.raceResultShown = false;
        mpState.allFinAt = 0;
        const me = mpState.players.get(mpState.myId);
        if (me) {
          me.inGame = false;
          me.lap = 1; me.prog = 0; me.fin = false; me.finMs = 0;
        }
        if (mpState.role === 'host') {
          for (const pl of mpState.players.values()) {
            pl.lap = 1; pl.prog = 0; pl.fin = false; pl.finMs = 0;
            if (pl.id === mpState.myId) pl.inGame = false;
          }
          mpBroadcast(mpRosterPayload());
        } else {
          mpPushProfileUpdate();
        }
        if (mpHudEl) mpHudEl.classList.add('hidden');
        if (mpCountdownEl) mpCountdownEl.classList.add('hidden');
        menuState.menuActive = true;
        menuState.menuSubMode = 'multiplayer';
        syncHudVisibilityForMenu();
        renderMainMenu();
        if (!silent) mpToast('ロビーに戻りました');
      }

      function mpHandleHostPacket(peerId, conn, pkt) {
        if (!mpIsValidPacket(pkt)) return;
        const entry = mpState.conns.get(peerId);
        const nowH = performance.now();
        if (entry) entry.lastSeen = nowH;

        if (pkt.t === 'hello') {
          const maxP = mpState.maxPlayers || MP_MAX_PLAYERS;
          const existingPl = mpState.players.get(peerId);
          if (existingPl) {
            if (entry) entry.conn = conn;
            mpSend(conn, {
              t: 'welcome',
              youId: peerId, slot: existingPl.slot,
              roomName: mpState.roomName, isPublic: !!mpState.isPublic, maxPlayers: maxP,
              course: mpState.course, mode: mpState.mode, laps: mpState.laps, collision: mpState.collision,
              physicsMode: mpState.physicsMode || liveSetup.physicsMode || 'real',
              phase: mpState.phase,
              countdownRemainMs: Math.max(0, mpState.countdownEndMs - nowH),
              players: Array.from(mpState.players.values())
            });
            syncRemoteMeshes();
            mpBroadcast(mpRosterPayload());
            return;
          }
          if (mpState.players.size >= maxP) {
            mpSend(conn, { t: 'room_full', maxPlayers: maxP });
            setTimeout(() => { try { if (conn && conn.close) conn.close(); } catch (e) {} }, 200);
            return;
          }
          const slot = entry ? entry.slot : 1;
          const rawCar = String(pkt.car || 'r33');
          const pObj = {
            id: peerId, slot,
            name: mpSanitizeName(pkt.name),
            car: MP_ALLOWED_CARS.has(rawCar) ? rawCar : 'r33',
            color: (mpSanitizeNum(pkt.color, 0, 0xffffff, 0xe2e8f0) | 0),
            ready: false, pingMs: 0, isHost: false,
            lap: 1, prog: 0, fin: false, finMs: 0
          };
          mpState.players.set(peerId, pObj);
          mpSend(conn, {
            t: 'welcome',
            youId: peerId, slot,
            roomName: mpState.roomName, isPublic: !!mpState.isPublic, maxPlayers: maxP,
            course: mpState.course, mode: mpState.mode, laps: mpState.laps, collision: mpState.collision,
            physicsMode: mpState.physicsMode || liveSetup.physicsMode || 'real',
            phase: mpState.phase,
            countdownRemainMs: Math.max(0, mpState.countdownEndMs - nowH),
            players: Array.from(mpState.players.values())
          });
          syncRemoteMeshes();
          mpBroadcast(mpRosterPayload());
          mpAddChat('SYSTEM', `${pObj.name} が参加しました (${mpState.players.size}/${maxP})`, slot);
          if (menuActive && menuSubMode === 'multiplayer') renderMpLobbyView();
        } else if (pkt.t === 'profile') {
          const pl = mpState.players.get(peerId);
          if (pl && entry) {
            if (!entry.rl) entry.rl = { lastPoseMs: 0, lastChatMs: 0, lastProfMs: 0, lastWarpMs: 0, strikes: 0, lastX: null, lastZ: null, lastPoseT: 0, verifiedLap: 1 };
            const isInGameTransition = (pkt.inGame !== undefined && !!pkt.inGame !== !!pl.inGame);
            if (!isInGameTransition && (nowH - entry.rl.lastProfMs < 250)) return;
            entry.rl.lastProfMs = nowH;
            if (pkt.name !== undefined) pl.name = mpSanitizeName(pkt.name);
            if (pkt.car !== undefined) { const c = String(pkt.car); if (MP_ALLOWED_CARS.has(c)) pl.car = c; }
            if (pkt.color !== undefined) pl.color = (mpSanitizeNum(pkt.color, 0, 0xffffff, pl.color) | 0);
            if (pkt.ready !== undefined) pl.ready = !!pkt.ready;
            if (pkt.inGame !== undefined) pl.inGame = !!pkt.inGame;
            syncRemoteMeshes();
            mpBroadcast(mpRosterPayload());
            if (menuActive && menuSubMode === 'multiplayer') renderMpLobbyView();
          }
        } else if (pkt.t === 'pose') {
          let rem = mpState.remotes.get(peerId);
          if (!rem) { syncRemoteMeshes(); rem = mpState.remotes.get(peerId); }
          const pl = mpState.players.get(peerId);
          if (rem && typeof pkt.seq === 'number' && Number.isFinite(pkt.seq) && pkt.seq > rem.lastSeq) {
            const vPose = mpValidateGuestPose(entry, pl, rem, pkt, nowH);
            if (!vPose) {
              if (entry && entry.rl && entry.rl.strikes >= 8) {
                mpAddChat('ANTI-CHEAT', `${pl ? pl.name : 'Guest'} をチート検知により切断しました`, pl ? pl.slot : 1);
                try { if (conn && conn.close) conn.close(); } catch (e) {}
              }
              return;
            }
            rem.lastSeq = pkt.seq;
            if (vPose.warp) rem.snapBuf.length = 0;
            if (rem.lastArrMs > 0) {
              const interMs = nowH - rem.lastArrMs;
              const jSample = Math.min(100, Math.abs(interMs - 34));
              rem.jitterMs = (rem.jitterMs || 18) * 0.8 + jSample * 0.2;
            }
            rem.lastArrMs = nowH;
            rem.snapBuf.push({ t: nowH, ...vPose });
            if (rem.snapBuf.length > 6) rem.snapBuf.shift();
            if (pl) {
              pl.lap = vPose.lap;
              pl.prog = vPose.prog;
              pl.fin = vPose.fin;
              pl.finMs = vPose.finMs;
            }
          }
        } else if (pkt.t === 'ping') {
          if (entry) {
            if (!entry.rl) entry.rl = { lastPoseMs: 0, lastChatMs: 0, lastProfMs: 0, lastWarpMs: 0, strikes: 0, lastX: null, lastZ: null, lastPoseT: 0, verifiedLap: 1 };
            if (nowH - (entry.rl.lastPingInMs || 0) < 200) return;
            entry.rl.lastPingInMs = nowH;
          }
          mpSend(conn, { t: 'pong', ts: mpSanitizeNum(pkt.ts, 0, 1e15, nowH) });
        } else if (pkt.t === 'chat') {
          if (entry) {
            if (!entry.rl) entry.rl = { lastPoseMs: 0, lastChatMs: 0, lastProfMs: 0, lastWarpMs: 0, strikes: 0, lastX: null, lastZ: null, lastPoseT: 0, verifiedLap: 1 };
            if (nowH - entry.rl.lastChatMs < 450) return;
            entry.rl.lastChatMs = nowH;
          }
          const pl = mpState.players.get(peerId);
          const nm = pl ? pl.name : 'Driver';
          const sl = pl ? pl.slot : 1;
          const cleanTxt = mpSanitizeChat(pkt.text);
          if (!cleanTxt) return;
          mpAddChat(nm, cleanTxt, sl);
          mpBroadcast({ t: 'chat', name: nm, text: cleanTxt, slot: sl }, peerId);
        } else if (pkt.t === 'ready_to_grid') {
          if (mpState.phase === 'loading' && Number(pkt.token) === mpState.loadingToken) {
            mpState.gridReadyPeers.add(peerId);
            let allReady = mpState.gridReadyPeers.has(mpState.myId);
            if (allReady) {
              for (const pid of mpState.conns.keys()) {
                if (!mpState.gridReadyPeers.has(pid)) { allReady = false; break; }
              }
            }
            if (allReady) mpCommitCountdownStart(mpState.loadingToken);
          }
        } else if (pkt.t === 'leave') {
          const pl = mpState.players.get(peerId);
          if (pl) mpAddChat('SYSTEM', `${pl.name} が退出しました`, pl.slot);
          mpState.conns.delete(peerId);
          mpState.players.delete(peerId);
          syncRemoteMeshes();
          mpBroadcast(mpRosterPayload());
          if (menuActive && menuSubMode === 'multiplayer') renderMpLobbyView();
        }
      }

      function mpHandleGuestPacket(pkt, code, connectTimer) {
        if (!mpIsValidPacket(pkt)) return;
        const now = performance.now();
        mpState.lastHostSeenMs = now;

        if (pkt.t === 'room_full') {
          if (connectTimer) clearTimeout(connectTimer);
          const maxP = mpSanitizeNum(pkt.maxPlayers, 2, MP_MAX_PLAYERS, mpState.maxPlayers || MP_MAX_PLAYERS) | 0;
          destroyMpSession(`このルームは満員 (${maxP}/${maxP}) です`);
          return;
        }
        if (pkt.t === 'welcome') {
          if (connectTimer) clearTimeout(connectTimer);
          mpState.reconnectAttempts = 0;
          mpState.active = true;
          mpState.myId = pkt.youId;
          mpState.mySlot = pkt.slot;
          if (pkt.roomName) mpState.roomName = String(pkt.roomName).slice(0, 20);
          if (pkt.isPublic !== undefined) mpState.isPublic = !!pkt.isPublic;
          if (pkt.maxPlayers) mpState.maxPlayers = Math.max(2, Math.min(MP_MAX_PLAYERS, Number(pkt.maxPlayers)));
          mpState.course = pkt.course;
          mpState.mode = pkt.mode;
          mpState.laps = pkt.laps;
          mpState.collision = !!pkt.collision;
          if (pkt.physicsMode === 'real' || pkt.physicsMode === 'existing') mpState.physicsMode = pkt.physicsMode;
          mpState.players.clear();
          (Array.isArray(pkt.players) ? pkt.players.slice(0, MP_MAX_PLAYERS) : []).forEach(p => { const sp = mpSanitizePlayer(p); if (sp) mpState.players.set(sp.id, sp); });
          startMpHeartbeat();
          if (pkt.phase === 'racing' || pkt.phase === 'countdown') {
            if (menuActive || mpState.phase === 'connecting' || mpState.phase === 'lobby') {
              beginMpSessionOnClient(pkt.course, pkt.mode, pkt.laps, !!pkt.collision, pkt.countdownRemainMs || 0);
            } else {
              syncRemoteMeshes();
            }
          } else {
            mpState.phase = 'lobby';
            mpState.statusMsg = `ルーム ${code || mpState.roomCode} に参加しました！`;
            mpState.statusErr = false;
            renderMpLobbyView();
          }
        } else if (pkt.t === 'roster') {
          if (pkt.roomName) mpState.roomName = String(pkt.roomName).slice(0, 20);
          if (pkt.isPublic !== undefined) mpState.isPublic = !!pkt.isPublic;
          if (pkt.maxPlayers) mpState.maxPlayers = Math.max(2, Math.min(MP_MAX_PLAYERS, Number(pkt.maxPlayers)));
          mpState.course = pkt.course;
          mpState.mode = pkt.mode;
          mpState.laps = pkt.laps;
          mpState.collision = !!pkt.collision;
          if (pkt.physicsMode === 'real' || pkt.physicsMode === 'existing') mpState.physicsMode = pkt.physicsMode;
          mpState.players.clear();
          (Array.isArray(pkt.players) ? pkt.players.slice(0, MP_MAX_PLAYERS) : []).forEach(p => { const sp = mpSanitizePlayer(p); if (sp) mpState.players.set(sp.id, sp); });
          const me = mpState.players.get(mpState.myId);
          if (me) {
            mpState.mySlot = me.slot;
            mpState.myReady = !!me.ready;
          }
          syncRemoteMeshes();
          if (menuActive && menuSubMode === 'multiplayer') renderMpLobbyView();
        } else if (pkt.t === 'prepare_start') {
          if (pkt.physicsMode === 'real' || pkt.physicsMode === 'existing') mpState.physicsMode = pkt.physicsMode;
          mpState.loadingToken = Number(pkt.token) || 0;
          mpState.phase = 'loading';
          mpState.players.clear();
          (Array.isArray(pkt.players) ? pkt.players.slice(0, MP_MAX_PLAYERS) : []).forEach(p => { const sp = mpSanitizePlayer(p); if (sp) mpState.players.set(sp.id, sp); });
          const me = mpState.players.get(mpState.myId);
          if (me) mpState.mySlot = me.slot;
          if (mpCountdownEl) mpCountdownEl.classList.remove('hidden');
          if (mpCountdownTextEl) mpCountdownTextEl.textContent = 'コース読込中...';
          const tok = mpState.loadingToken;
          mpPrepareCourseOnClient(pkt.course, pkt.mode, pkt.laps, !!pkt.collision, () => {
            if (mpState.active && mpState.hostConn && mpState.loadingToken === tok) {
              mpSend(mpState.hostConn, { t: 'ready_to_grid', token: tok });
              if (mpCountdownTextEl && mpState.phase === 'loading') mpCountdownTextEl.textContent = '開始待機中...';
            }
          });
        } else if (pkt.t === 'start') {
          if (pkt.physicsMode === 'real' || pkt.physicsMode === 'existing') mpState.physicsMode = pkt.physicsMode;
          mpState.players.clear();
          (Array.isArray(pkt.players) ? pkt.players.slice(0, MP_MAX_PLAYERS) : []).forEach(p => { const sp = mpSanitizePlayer(p); if (sp) mpState.players.set(sp.id, sp); });
          const me = mpState.players.get(mpState.myId);
          if (me) mpState.mySlot = me.slot;
          const isPrepMatch = (mpState.phase === 'loading' && Number(pkt.token || 0) === mpState.loadingToken);
          beginMpSessionOnClient(pkt.course, pkt.mode, pkt.laps, !!pkt.collision, pkt.countdownMs || 3200, isPrepMatch);
        } else if (pkt.t === 'world') {
          const wList = Array.isArray(pkt.list) ? pkt.list.slice(0, MP_MAX_PLAYERS) : [];
          for (const item of wList) {
            if (!item || item.id === mpState.myId) continue;
            let rem = mpState.remotes.get(item.id);
            if (!rem) { syncRemoteMeshes(); rem = mpState.remotes.get(item.id); }
            if (rem && typeof item.seq === 'number' && Number.isFinite(item.seq) && item.seq > rem.lastSeq) {
              const sx = mpSanitizeNum(item.x, -25000, 25000, NaN);
              const sy = mpSanitizeNum(item.y, -500, 1500, NaN);
              const sz = mpSanitizeNum(item.z, -25000, 25000, NaN);
              if (!Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(sz)) continue;
              rem.lastSeq = item.seq;
              const lastSnap = rem.snapBuf.length ? rem.snapBuf[rem.snapBuf.length - 1] : null;
              if (item.warp || (lastSnap && Math.hypot(sx - lastSnap.x, sz - lastSnap.z) > 18.0)) {
                rem.snapBuf.length = 0;
              }
              if (rem.lastArrMs > 0) {
                const interMs = now - rem.lastArrMs;
                const jSample = Math.min(100, Math.abs(interMs - 40));
                rem.jitterMs = (rem.jitterMs || 18) * 0.8 + jSample * 0.2;
              }
              rem.lastArrMs = now;
              rem.snapBuf.push({
                t: now,
                x: sx, y: sy, z: sz,
                yaw: mpWrapAnglePi(item.yaw),
                pitch: mpSanitizeNum(item.pitch, -1.5, 1.5, 0),
                roll: mpSanitizeNum(item.roll, -1.5, 1.5, 0),
                vx: mpSanitizeNum(item.vx, -145, 145, 0),
                vz: mpSanitizeNum(item.vz, -145, 145, 0),
                steer: mpSanitizeNum(item.steer, -1.2, 1.2, 0),
                brk: !!item.brk,
                spd: mpSanitizeNum(item.spd, 0, 145, 0)
              });
              if (rem.snapBuf.length > 6) rem.snapBuf.shift();
            }
            const pl = mpState.players.get(item.id);
            if (pl) {
              pl.lap = item.lap || 1;
              pl.prog = item.prog || 0;
              pl.fin = !!item.fin;
              pl.finMs = item.finMs || 0;
            }
          }
        } else if (pkt.t === 'traffic') {
          if (typeof pkt.seq === 'number' && Number.isFinite(pkt.seq) && (pkt.seq > (mpState.trafficSeqIn ?? -1) || pkt.seq <= 3 || (mpState.trafficSnap && mpState.trafficSnap.c !== pkt.c))) {
            mpState.trafficSeqIn = pkt.seq;
            mpState.trafficSnap = { c: pkt.c, t: now, d: pkt.d, dOpp: pkt.dOpp };
          }
        } else if (pkt.t === 'pong') {
          mpState.pingMs = Math.max(1, Math.round(now - (pkt.ts || now)));
          const pEl = document.getElementById('mp-hud-ping');
          if (pEl) pEl.textContent = `${mpState.pingMs}ms`;
        } else if (pkt.t === 'chat') {
          mpAddChat(pkt.name, pkt.text, pkt.slot);
        } else if (pkt.t === 'host_closed') {
          if (connectTimer) clearTimeout(connectTimer);
          destroyMpSession('ホストがルームを解散しました');
          menuState.menuActive = true;
          menuState.menuSubMode = 'multiplayer';
          syncHudVisibilityForMenu();
          renderMainMenu();
        }
      }

      function mpCreateRoom(retryLeft = 3) {
        if (typeof window.Peer === 'undefined') {
          mpState.statusMsg = 'PeerJSライブラリの読み込みに失敗しました。通信環境をご確認ください。';
          mpState.statusErr = true;
          renderMpLobbyView();
          return;
        }
        const rnEl0 = document.getElementById('mp-room-name-input');
        const crsEl0 = document.getElementById('mp-pre-course');
        const mdEl0 = document.getElementById('mp-pre-mode');
        const pubEl0 = document.getElementById('mp-pre-public');
        const maxEl0 = document.getElementById('mp-pre-maxp');
        const colEl0 = document.getElementById('mp-pre-collision');
        const lapEl0 = document.getElementById('mp-pre-laps');
        if (rnEl0) mpState.roomName = rnEl0.value.trim().slice(0, 20);
        if (crsEl0) mpState.course = crsEl0.value;
        if (mdEl0) mpState.mode = mdEl0.value;
        if (pubEl0) mpState.isPublic = (pubEl0.value === '1');
        if (maxEl0) mpState.maxPlayers = Number(maxEl0.value) || MP_MAX_PLAYERS;
        if (colEl0) mpState.collision = (colEl0.value === '1');
        if (lapEl0) mpState.laps = Number(lapEl0.value) || 1;
        if (mpState.course === 'drag' || mpState.course === 'touge') mpState.laps = 1;
        const savedName = mpState.roomName;
        const savedPub = mpState.isPublic;
        const savedMax = mpState.maxPlayers || MP_MAX_PLAYERS;
        destroyMpSession();
        const code = genMpCode();
        mpState.role = 'host';
        mpState.phase = 'connecting';
        mpState.roomCode = code;
        mpState.roomName = savedName || `${mpState.myName}のルーム`;
        mpState.isPublic = !!savedPub;
        mpState.maxPlayers = Math.max(2, Math.min(MP_MAX_PLAYERS, Number(savedMax) || MP_MAX_PLAYERS));
        mpState.statusMsg = `ルーム「${mpState.roomName}」(${code}) を作成中...`;
        mpState.statusErr = false;
        renderMpLobbyView();

        const peer = new window.Peer(MP_PREFIX + code, MP_PEER_OPTIONS);
        mpState.peer = peer;

        const createTimer = setTimeout(() => {
          if (mpState.peer === peer && mpState.phase === 'connecting') {
            destroyMpSession('P2Pサーバー(0.peerjs.com)への接続がタイムアウトしました。通信環境やブラウザ制限をご確認いただくか、下の「同一端末マルチ」をお試しください。');
          }
        }, 7500);

        peer.on('open', (id) => {
          clearTimeout(createTimer);
          if (mpState.peer !== peer) return;
          mpState.active = true;
          mpState.phase = 'lobby';
          mpState.myId = id;
          mpState.mySlot = 0;
          mpState.statusMsg = mpState.isPublic
            ? `公開ルーム作成完了！「${mpState.roomName}」(コード: ${code})`
            : `ルーム作成完了！コード「${code}」を仲間に共有してください`;
          syncPublicBeacon();
          mpState.statusErr = false;
          mpState.players.set(id, {
            id, slot: 0, name: mpState.myName,
            car: selectCarEl ? selectCarEl.value : 'r33',
            color: mpState.myColor, ready: true, pingMs: 0, isHost: true,
            lap: 1, prog: 0, fin: false, finMs: 0
          });
          startMpHeartbeat();
          renderMpLobbyView();
        });

        peer.on('disconnected', () => {
          if (mpState.peer === peer && mpState.active && !peer.destroyed) {
            try { peer.reconnect(); } catch (e) {}
          }
        });

        peer.on('error', (err) => {
          clearTimeout(createTimer);
          if (mpState.peer !== peer) return;
          if (err && err.type === 'unavailable-id' && retryLeft > 0) {
            mpCreateRoom(retryLeft - 1);
            return;
          }
          mpState.statusMsg = `通信エラー: ${err?.type || err?.message || '接続できませんでした'}`;
          mpState.statusErr = true;
          mpState.phase = 'idle';
          mpState.active = false;
          renderMpLobbyView();
        });

        peer.on('connection', (conn) => {
          if (mpState.peer !== peer) return;
          conn.on('open', () => {
            const existingPl = mpState.players.get(conn.peer);
            if (existingPl) {
              const prevEntry = mpState.conns.get(conn.peer);
              const prevRl = prevEntry && prevEntry.rl ? prevEntry.rl : null;
              mpState.conns.set(conn.peer, { conn, slot: existingPl.slot, lastSeen: performance.now(), pingMs: existingPl.pingMs || 0, rl: prevRl });
              return;
            }
            const maxP = mpState.maxPlayers || MP_MAX_PLAYERS;
            if (mpState.players.size >= maxP) {
              mpSend(conn, { t: 'room_full', maxPlayers: maxP });
              setTimeout(() => { try { conn.close(); } catch (e) {} }, 250);
              return;
            }
            const usedSlots = new Set(Array.from(mpState.players.values()).map(p => p.slot));
            let freeSlot = 0;
            while (usedSlots.has(freeSlot) && freeSlot < maxP) freeSlot++;
            if (freeSlot >= maxP) {
              mpSend(conn, { t: 'room_full', maxPlayers: maxP });
              setTimeout(() => { try { conn.close(); } catch (e) {} }, 250);
              return;
            }
            mpState.conns.set(conn.peer, { conn, slot: freeSlot, lastSeen: performance.now(), pingMs: 0 });
          });

          conn.on('data', (pkt) => {
            mpHandleHostPacket(conn.peer, conn, pkt);
          });

          conn.on('error', () => {
            try { conn.close(); } catch (e) {}
          });

          conn.on('close', () => {
            const curEntry = mpState.conns.get(conn.peer);
            if (curEntry && curEntry.conn !== conn) return;
            const pl = mpState.players.get(conn.peer);
            if (pl) mpAddChat('SYSTEM', `${pl.name} が切断しました`, pl.slot);
            mpState.conns.delete(conn.peer);
            mpState.players.delete(conn.peer);
            syncRemoteMeshes();
            mpBroadcast(mpRosterPayload());
            if (menuActive && menuSubMode === 'multiplayer') renderMpLobbyView();
          });
        });
      }

      function mpJoinRoom(rawCode) {
        if (typeof window.Peer === 'undefined') {
          mpState.statusMsg = 'PeerJSライブラリの読み込みに失敗しました。通信環境をご確認ください。';
          mpState.statusErr = true;
          renderMpLobbyView();
          return;
        }
        const code = String(rawCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (code.length < 4) {
          mpState.statusMsg = '5桁のルームコードを入力してください';
          mpState.statusErr = true;
          renderMpLobbyView();
          return;
        }
        destroyMpSession();
        mpState.role = 'guest';
        mpState.phase = 'connecting';
        mpState.roomCode = code;
        mpState.statusMsg = `ルーム ${code} に接続中...`;
        mpState.statusErr = false;
        renderMpLobbyView();

        const peer = new window.Peer(undefined, MP_PEER_OPTIONS);
        mpState.peer = peer;
        mpState.reconnectAttempts = 0;

        const connectTimer = setTimeout(() => {
          if (mpState.peer === peer && mpState.phase === 'connecting') {
            destroyMpSession('接続がタイムアウトしました。コードを確認して再試行してください。');
          }
        }, 10000);

        function attachGuestConnHandlers(conn, isReconnect) {
          conn.on('open', () => {
            if (mpState.peer !== peer || mpState.hostConn !== conn) return;
            mpState.lastHostSeenMs = performance.now();
            mpState.reconnectAttempts = 0;
            mpSend(conn, {
              t: 'hello',
              name: mpState.myName,
              car: selectCarEl ? selectCarEl.value : 'r33',
              color: mpState.myColor
            });
            if (isReconnect) mpToast('ホストへ再接続しました！');
          });

          conn.on('data', (pkt) => {
            if (mpState.hostConn !== conn) return;
            mpHandleGuestPacket(pkt, code, connectTimer);
          });

          conn.on('error', () => {
            try { conn.close(); } catch (e) {}
          });

          conn.on('close', () => {
            if (mpState.hostConn !== conn) return;
            clearTimeout(connectTimer);
            if (mpState.active && mpState.peer && !mpState.peer.destroyed && mpState.roomCode) {
              const attempt = (mpState.reconnectAttempts || 0) + 1;
              if (attempt > 4) {
                destroyMpSession('ホストとの接続が切断されました');
                menuState.menuActive = true;
                menuState.menuSubMode = 'multiplayer';
                syncHudVisibilityForMenu();
                renderMainMenu();
                return;
              }
              mpState.reconnectAttempts = attempt;
              const delayMs = Math.min(5000, 1500 + attempt * 1000);
              mpToast(`通信が一時的に途切れました。再接続を試行中 (${attempt}/4)...`);
              if (mpState.reconnectTimer) clearTimeout(mpState.reconnectTimer);
              mpState.reconnectTimer = setTimeout(() => {
                mpState.reconnectTimer = 0;
                if (!mpState.active || mpState.peer !== peer || peer.destroyed) return;
                if (mpState.hostConn && mpState.hostConn.open) return;
                try {
                  const reConn = peer.connect(MP_PREFIX + mpState.roomCode, { reliable: true, serialization: 'json' });
                  mpState.hostConn = reConn;
                  attachGuestConnHandlers(reConn, true);
                } catch (e) {}
              }, delayMs);
            }
          });
        }

        peer.on('open', (id) => {
          if (mpState.peer !== peer) return;
          mpState.myId = id;
          const conn = peer.connect(MP_PREFIX + code, { reliable: true, serialization: 'json' });
          mpState.hostConn = conn;
          attachGuestConnHandlers(conn, false);
        });

        peer.on('disconnected', () => {
          if (mpState.peer === peer && mpState.active && !peer.destroyed) {
            try { peer.reconnect(); } catch (e) {}
          }
        });

        peer.on('error', (err) => {
          clearTimeout(connectTimer);
          destroyMpSession(`接続エラー: ${err?.type || err?.message || 'ルームが見つかりません'}`);
        });
      }

      function mpCreateLocalRoom() {
        if (typeof BroadcastChannel === 'undefined') {
          mpState.statusMsg = 'このブラウザはBroadcastChannelに対応していません';
          mpState.statusErr = true;
          renderMpLobbyView();
          return;
        }
        destroyMpSession();
        const code = 'LOCAL';
        const myId = 'bc-host-' + Math.random().toString(36).slice(2, 8);
        mpState.role = 'host';
        mpState.active = true;
        mpState.phase = 'lobby';
        mpState.roomCode = code;
        mpState.myId = myId;
        mpState.mySlot = 0;
        mpState.statusMsg = '同一端末マルチ(BroadcastChannel)起動中！別タブ/別ウィンドウで「同一端末に参加」を押してください';
        mpState.statusErr = false;
        mpState.players.set(myId, {
          id: myId, slot: 0, name: mpState.myName,
          car: selectCarEl ? selectCarEl.value : 'r33',
          color: mpState.myColor, ready: true, pingMs: 0, isHost: true,
          lap: 1, prog: 0, fin: false, finMs: 0
        });
        const bc = new BroadcastChannel('apexnight-mp-local-v1');
        mpState.bc = bc;
        bc.onmessage = (ev) => {
          const msg = ev.data;
          if (!msg || (msg.to !== 'HOST' && msg.to !== '*') || msg.from === myId) return;
          const from = msg.from;
          const pkt = msg.pkt;
          if (!mpIsValidPacket(pkt)) return;
          let entry = mpState.conns.get(from);
          if (!entry && pkt.t === 'hello') {
            const maxP = mpState.maxPlayers || MP_MAX_PLAYERS;
            if (mpState.players.size >= maxP) {
              bc.postMessage({ to: from, from: myId, pkt: { t: 'room_full', maxPlayers: maxP } });
              return;
            }
            const used = new Set(Array.from(mpState.players.values()).map(p => p.slot));
            let sl = 0; while (used.has(sl) && sl < maxP) sl++;
            const vConn = { open: true, send: (o) => bc.postMessage({ to: from, from: myId, pkt: o }), close: () => {} };
            entry = { conn: vConn, slot: sl, lastSeen: performance.now(), pingMs: 0 };
            mpState.conns.set(from, entry);
          }
          if (entry) mpHandleHostPacket(from, entry.conn, pkt);
        };
        startMpHeartbeat();
        renderMpLobbyView();
      }

      function mpJoinLocalRoom() {
        if (typeof BroadcastChannel === 'undefined') {
          mpState.statusMsg = 'このブラウザはBroadcastChannelに対応していません';
          mpState.statusErr = true;
          renderMpLobbyView();
          return;
        }
        destroyMpSession();
        const myId = 'bc-guest-' + Math.random().toString(36).slice(2, 8);
        mpState.role = 'guest';
        mpState.phase = 'connecting';
        mpState.roomCode = 'LOCAL';
        mpState.myId = myId;
        mpState.statusMsg = '同一端末ホストに接続中...';
        mpState.statusErr = false;
        renderMpLobbyView();
        const bc = new BroadcastChannel('apexnight-mp-local-v1');
        mpState.bc = bc;
        const vHostConn = { open: true, send: (o) => bc.postMessage({ to: 'HOST', from: myId, pkt: o }), close: () => {} };
        mpState.hostConn = vHostConn;
        const tmr = setTimeout(() => {
          if (mpState.bc === bc && mpState.phase === 'connecting') {
            destroyMpSession('同一端末ホストが見つかりません。別タブで「同一端末ルーム作成」を先に押してください。');
          }
        }, 3000);
        bc.onmessage = (ev) => {
          const msg = ev.data;
          if (!msg || (msg.to !== myId && msg.to !== '*') || msg.from === myId) return;
          mpHandleGuestPacket(msg.pkt, 'LOCAL', tmr);
        };
        vHostConn.send({ t: 'hello', name: mpState.myName, car: selectCarEl ? selectCarEl.value : 'r33', color: mpState.myColor });
      }

      function mpCommitCountdownStart(token) {
        if (mpState.role !== 'host' || !mpState.active || mpState.loadingToken !== token) return;
        if (mpState.prepareTimer) { clearTimeout(mpState.prepareTimer); mpState.prepareTimer = null; }
        const countdownMs = mpState.mode === 'race' ? 3400 : 1200;
        for (const pl of mpState.players.values()) {
          pl.lap = 1; pl.prog = 0; pl.fin = false; pl.finMs = 0; pl.inGame = true;
        }
        const payload = {
          t: 'start',
          token,
          course: mpState.course,
          mode: mpState.mode,
          laps: mpState.laps,
          collision: mpState.collision,
          physicsMode: mpState.physicsMode || liveSetup.physicsMode || 'real',
          countdownMs,
          players: Array.from(mpState.players.values())
        };
        mpBroadcast(payload);
        beginMpSessionOnClient(mpState.course, mpState.mode, mpState.laps, mpState.collision, countdownMs, true);
      }

      function mpHostStartSession() {
        if (mpState.role !== 'host' || !mpState.active) return;
        const token = ++mpState.loadingToken;
        mpState.gridReadyPeers.clear();
        if (mpState.prepareTimer) { clearTimeout(mpState.prepareTimer); mpState.prepareTimer = null; }
        const guestCount = mpState.conns.size;
        if (guestCount === 0) {
          mpCommitCountdownStart(token);
          return;
        }
        mpState.phase = 'loading';
        const prepPayload = {
          t: 'prepare_start',
          token,
          course: mpState.course,
          mode: mpState.mode,
          laps: mpState.laps,
          collision: mpState.collision,
          physicsMode: mpState.physicsMode || liveSetup.physicsMode || 'real',
          players: Array.from(mpState.players.values())
        };
        mpBroadcast(prepPayload);
        mpPrepareCourseOnClient(mpState.course, mpState.mode, mpState.laps, mpState.collision, () => {
          if (mpState.loadingToken !== token) return;
          mpState.gridReadyPeers.add(mpState.myId);
          if (mpCountdownEl) mpCountdownEl.classList.remove('hidden');
          if (mpCountdownTextEl) mpCountdownTextEl.textContent = '全員のコース読込を待機中...';
          let allReady = true;
          for (const pid of mpState.conns.keys()) {
            if (!mpState.gridReadyPeers.has(pid)) { allReady = false; break; }
          }
          if (allReady) mpCommitCountdownStart(token);
        });
        mpState.prepareTimer = setTimeout(() => {
          if (mpState.role === 'host' && mpState.phase === 'loading' && mpState.loadingToken === token) {
            mpCommitCountdownStart(token);
          }
        }, 12000);
      }

      function renderMpLobbyView() {
        if (!menuCourseEl) return;
        const curCar = selectCarEl ? selectCarEl.value : 'r33';
        const carOpts = MENU_REGISTRY.quickOptions[0].options.map(o => `<option value="${o.value}" ${o.value === curCar ? 'selected' : ''}>${escHtml(o.label)}</option>`).join('');
        const courseOpts = MP_RACE_COURSE_LIST.map(c => `<option value="${c.id}" ${c.id === mpState.course ? 'selected' : ''}>${escHtml(c.label)}</option>`).join('');

        let bodyHtml = `
          <div class="w-full p-3.5 rounded-[2px] bg-[#101318] border border-white/15 space-y-3">
            <div class="grid grid-cols-2 gap-2.5">
              <label class="flex flex-col gap-1">
                <span class="mono text-xs text-zinc-300 font-bold">ニックネーム</span>
                <input id="mp-name-input" type="text" maxlength="12" value="${escHtml(mpState.myName)}" class="bg-slate-900 border border-white/20 rounded-[2px] px-3 py-2 text-sm text-white font-bold outline-none" />
              </label>
              <label class="flex flex-col gap-1">
                <span class="mono text-xs text-zinc-300 font-bold">使用車種</span>
                <select id="mp-car-select" class="bg-slate-900 border border-white/20 rounded-[2px] px-3 py-2 text-sm text-white font-bold">${carOpts}</select>
              </label>
            </div>
            <div class="grid grid-cols-2 gap-2.5 items-center">
              <label class="flex flex-col gap-1">
                <span class="mono text-xs text-zinc-300 font-bold">シフト (AT/MT)</span>
                <select id="mp-trans-select" class="bg-slate-900 border border-white/20 rounded-[2px] px-3 py-2 text-sm text-white font-bold">
                  <option value="mt" ${manualTrans ? 'selected' : ''}>MT (マニュアル)</option>
                  <option value="at" ${!manualTrans ? 'selected' : ''}>AT (オートマ)</option>
                </select>
              </label>
              <label class="flex flex-col gap-1">
                <span class="mono text-xs text-zinc-300 font-bold">挙動プロファイル</span>
                <select id="mp-physics-select" class="bg-slate-900 border border-white/20 rounded-[2px] px-3 py-2 text-sm text-white font-bold">
                  <option value="real" ${(mpState.physicsMode || liveSetup.physicsMode) === 'real' ? 'selected' : ''}>リアル挙動 (グリップ精密)</option>
                  <option value="existing" ${(mpState.physicsMode || liveSetup.physicsMode) === 'existing' ? 'selected' : ''}>既存挙動 (標準ドリフト)</option>
                </select>
              </label>
            </div>
            <div class="flex items-center justify-between gap-2 pt-1">
              <span class="mono text-xs text-zinc-300 font-bold">ボディカラー</span>
              <div class="flex items-center gap-2 flex-wrap justify-end">
                ${MP_PAINTS.map(p => `<button data-mp-color="${p.hex}" title="${p.name}" class="mp-color-btn w-7 h-7 rounded-sm border-2 ${mpState.myColor === p.hex ? 'border-orange-400 scale-110' : 'border-white/25'}" style="background:#${p.hex.toString(16).padStart(6, '0')}"></button>`).join('')}
              </div>
            </div>
          </div>`;

        if (!mpState.active) {
          const pubHtml = mpState.publicRooms.length > 0
            ? mpState.publicRooms.map(r => {
                const cObj = MP_COURSE_LIST.find(c => c.id === r.course);
                return `<div class="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-slate-900/90 border border-emerald-500/25 text-[11px]">
                  <div class="min-w-0 flex-1">
                    <div class="font-bold text-white truncate">${escHtml(r.name)} <span class="mono text-[10px] text-emerald-300">(${r.count}/${r.max}人)</span></div>
                    <div class="mono text-[9px] text-slate-400 truncate">${escHtml(cObj ? cObj.label : r.course)} | HOST: ${escHtml(r.host)}</div>
                  </div>
                  <button data-pub-join="${escHtml(r.code)}" class="mp-pub-join-btn px-2.5 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[10px] shrink-0">参加</button>
                </div>`;
              }).join('')
            : `<div class="text-[10px] mono text-slate-500 py-1">${mpState.scanningPublic ? '公開ルームを検索中...' : '「公開ルーム検索」でオープン中の部屋を探せます'}</div>`;

          bodyHtml += `
            <div class="w-full p-4 rounded-[2px] bg-[#14171d] border border-white/15 space-y-3">
              <div class="text-sm font-black text-white border-b border-white/15 pb-1.5">ルームを作成（ホスト設定）</div>
              <div class="grid grid-cols-2 gap-2.5 text-xs">
                <label class="flex flex-col gap-1 col-span-2">
                  <span class="text-xs text-zinc-300 font-bold">ルーム名 (任意)</span>
                  <input id="mp-room-name-input" type="text" maxlength="20" value="${escHtml(mpState.roomName || (mpState.myName + 'のルーム'))}" placeholder="例: 深夜の湾岸ドライブ" class="bg-slate-900 border border-white/20 rounded-[2px] px-3 py-2.5 text-sm text-white font-bold outline-none" />
                </label>
                <label class="flex flex-col gap-1 col-span-2">
                  <span class="text-xs text-zinc-300 font-bold">コース</span>
                  <select id="mp-pre-course" class="bg-slate-900 border border-white/20 rounded-[2px] px-3 py-2.5 text-sm text-white font-bold">${courseOpts}</select>
                </label>
                <label class="flex flex-col gap-1">
                  <span class="text-xs text-zinc-300 font-bold">ルール</span>
                  <select id="mp-pre-mode" class="bg-slate-900 border border-white/20 rounded-[2px] px-3 py-2.5 text-sm text-white font-bold">
                    <option value="freerun" ${mpState.mode === 'freerun' ? 'selected' : ''}>フリーラン・ドリフト</option>
                    <option value="race" ${mpState.mode === 'race' ? 'selected' : ''}>オンラインレース</option>
                  </select>
                </label>
                <label class="flex flex-col gap-1">
                  <span class="text-xs text-zinc-300 font-bold">車両接触</span>
                  <select id="mp-pre-collision" class="bg-slate-900 border border-white/20 rounded-[2px] px-3 py-2.5 text-sm text-white font-bold">
                    <option value="0" ${!mpState.collision ? 'selected' : ''}>ゴースト (接触なし)</option>
                    <option value="1" ${mpState.collision ? 'selected' : ''}>あり (クリーンバトル)</option>
                  </select>
                </label>
                <label class="flex flex-col gap-1">
                  <span class="text-xs text-zinc-300 font-bold">公開設定</span>
                  <select id="mp-pre-public" class="bg-slate-900 border border-white/20 rounded-[2px] px-3 py-2.5 text-sm text-white font-bold">
                    <option value="0" ${!mpState.isPublic ? 'selected' : ''}>限定公開 (コード招待)</option>
                    <option value="1" ${mpState.isPublic ? 'selected' : ''}>オープン (誰でも参加可)</option>
                  </select>
                </label>
                <label class="flex flex-col gap-1">
                  <span class="text-xs text-zinc-300 font-bold">最大人数</span>
                  <select id="mp-pre-maxp" class="bg-slate-900 border border-white/20 rounded-[2px] px-3 py-2.5 text-sm text-white font-bold">
                    ${[2, 4, 6, 8, 12, 16].map(n => `<option value="${n}" ${(mpState.maxPlayers || 16) === n ? 'selected' : ''}>最大 ${n} 人</option>`).join('')}
                  </select>
                </label>
                ${mpState.mode === 'race' ? `
                <label class="flex flex-col gap-1 col-span-2">
                  <span class="text-xs text-zinc-300 font-bold">${(mpState.course === 'drag' || mpState.course === 'touge') ? 'レース形式 (一本道コースのため1本勝負)' : '周回数'}</span>
                  ${(mpState.course === 'drag' || mpState.course === 'touge')
                    ? `<select id="mp-pre-laps" class="bg-slate-900 border border-white/20 rounded-[2px] px-3 py-2.5 text-sm text-white font-bold"><option value="1" selected>1本勝負 (ゴール到達)</option></select>`
                    : `<select id="mp-pre-laps" class="bg-slate-900 border border-white/20 rounded-[2px] px-3 py-2.5 text-sm text-white font-bold">${[1, 2, 3, 5].map(l => `<option value="${l}" ${mpState.laps === l ? 'selected' : ''}>${l}周</option>`).join('')}</select>`}
                </label>` : ''}
              </div>
              <button id="mp-btn-create" ${mpState.phase === 'connecting' ? 'disabled' : ''} class="w-full py-3.5 px-5 rounded-[2px] bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] disabled:opacity-50 text-slate-950 font-black text-base tracking-wide shadow-lg transition">この設定でルームを作成 (最大${mpState.maxPlayers || 16}人)</button>
              <div class="flex items-center gap-2">
                <input id="mp-join-code" type="text" maxlength="6" placeholder="ルームコード (例: K7M9P)" class="flex-1 bg-slate-900 border border-white/20 rounded-[2px] px-3 py-3 mono text-sm text-white uppercase tracking-widest outline-none" />
                <button id="mp-btn-join" ${mpState.phase === 'connecting' ? 'disabled' : ''} class="px-5 py-3 rounded-[2px] bg-sky-500 hover:bg-sky-400 active:scale-[0.98] disabled:opacity-50 text-slate-950 font-black text-sm">参加 (GUEST)</button>
              </div>
              <div class="pt-2 border-t border-white/10 space-y-2">
                <div class="flex items-center justify-between">
                  <span class="mono text-xs text-emerald-300 font-bold">OPEN ROOMS (公開ルーム)</span>
                  <button id="mp-btn-scan-public" ${mpState.scanningPublic ? 'disabled' : ''} class="px-3 py-2 rounded bg-slate-800 hover:bg-slate-700 border border-emerald-400/40 mono text-xs text-emerald-300 font-bold">${mpState.scanningPublic ? '検索中...' : '公開ルーム検索'}</button>
                </div>
                <div class="space-y-1.5 max-h-36 overflow-y-auto">${pubHtml}</div>
              </div>
              <div class="pt-2 border-t border-white/10 grid grid-cols-2 gap-2">
                <button id="mp-btn-local-host" ${mpState.phase === 'connecting' ? 'disabled' : ''} class="py-3 px-3 rounded-[2px] bg-slate-800 hover:bg-slate-700 border border-white/20 text-xs mono text-slate-200 font-bold">同一端末ルーム作成</button>
                <button id="mp-btn-local-join" ${mpState.phase === 'connecting' ? 'disabled' : ''} class="py-3 px-3 rounded-[2px] bg-slate-800 hover:bg-slate-700 border border-white/20 text-xs mono text-sky-300 font-bold">同一端末に参加</button>
              </div>
              ${mpState.phase === 'connecting' ? `<button id="mp-btn-cancel" class="w-full py-2.5 rounded-[2px] bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-300 text-sm font-bold">接続をキャンセル</button>` : ''}
              ${mpState.statusMsg ? `<div class="mono text-xs ${mpState.statusErr ? 'text-rose-400' : 'text-emerald-300'}">${escHtml(mpState.statusMsg)}</div>` : ''}
            </div>`;
        } else {
          const isHost = mpState.role === 'host';
          const curMax = mpState.maxPlayers || MP_MAX_PLAYERS;
          const pArr = Array.from(mpState.players.values()).sort((a, b) => a.slot - b.slot);
          const slotsHtml = Array.from({ length: curMax }, (_, i) => {
            const p = pArr.find(x => x.slot === i);
            if (!p) {
              return `<div class="flex items-center justify-between px-2 py-1 rounded bg-slate-950/50 border border-white/5 text-[10px] mono text-slate-500"><span>#${i + 1} 空き</span><span>---</span></div>`;
            }
            const carLabel = (MENU_REGISTRY.quickOptions[0].options.find(o => o.value === p.car) || { label: p.car }).label;
            const badge = p.inGame ? '<span class="text-sky-400 font-bold">走行中</span>' : (p.isHost ? '<span class="text-orange-400 font-bold">HOST</span>' : (p.ready ? '<span class="text-emerald-400 font-bold">OK</span>' : '<span class="text-slate-400">待機</span>'));
            return `<div class="flex items-center justify-between px-2 py-1 rounded bg-slate-900/90 border border-white/10 text-[10px] mono">
              <span class="truncate max-w-[70%]"><span class="font-bold" style="color:${MP_SLOT_COLORS[i % MP_SLOT_COLORS.length]}">#${i + 1}</span> ${escHtml(p.name)} <span class="text-slate-400 text-[9px]">(${escHtml(carLabel)})</span></span>
              <span>${badge}</span>
            </div>`;
          }).join('');

          bodyHtml += `
            <div class="w-full p-2.5 rounded-[2px] bg-[#14171d] border border-emerald-500/40 space-y-2">
              <div class="flex items-center justify-between gap-2">
                <div class="min-w-0">
                  <div class="text-xs font-black text-white truncate">${escHtml(mpState.roomName || ('ROOM ' + mpState.roomCode))} <span class="mono text-[10px] px-1.5 py-0.5 rounded ${mpState.isPublic ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-300'}">${mpState.isPublic ? 'OPEN' : 'PRIVATE'}</span></div>
                  <div class="flex items-center gap-1.5 mt-0.5">
                    <span class="mono text-[10px] text-slate-400">CODE:</span>
                    <span class="mono text-xs font-black tracking-widest text-emerald-300">${escHtml(mpState.roomCode)}</span>
                    <button id="mp-btn-copy" class="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-white/15 mono text-[9px] text-slate-200">コピー</button>
                  </div>
                </div>
                <span class="mono text-xs font-bold text-white shrink-0">${mpState.players.size} / ${curMax} 人</span>
              </div>
              ${isHost ? `<div class="grid grid-cols-3 gap-1.5 text-[10px]">
                <input id="mp-host-roomname" type="text" maxlength="20" value="${escHtml(mpState.roomName)}" placeholder="ルーム名" class="bg-slate-900 border border-white/15 rounded-[2px] px-2 py-1 text-white font-bold outline-none" />
                <select id="mp-host-public" class="bg-slate-900 border border-white/15 rounded-[2px] px-1.5 py-1 text-white font-bold">
                  <option value="0" ${!mpState.isPublic ? 'selected' : ''}>限定公開</option>
                  <option value="1" ${mpState.isPublic ? 'selected' : ''}>オープン</option>
                </select>
                <select id="mp-host-maxp" class="bg-slate-900 border border-white/15 rounded-[2px] px-1.5 py-1 text-white font-bold">
                  ${[2, 4, 6, 8, 12, 16].map(n => `<option value="${n}" ${curMax === n ? 'selected' : ''}>最大${n}人</option>`).join('')}
                </select>
              </div>` : ''}
              <div class="grid grid-cols-2 gap-1.5 text-[11px]">
                <select id="mp-host-course" ${!isHost ? 'disabled' : ''} class="bg-slate-900 border border-white/15 rounded-[2px] px-2 py-1 text-white font-bold disabled:opacity-75">${courseOpts}</select>
                <select id="mp-host-mode" ${!isHost ? 'disabled' : ''} class="bg-slate-900 border border-white/15 rounded-[2px] px-2 py-1 text-white font-bold disabled:opacity-75">
                  <option value="freerun" ${mpState.mode === 'freerun' ? 'selected' : ''}>フリーラン・ドリフト</option>
                  <option value="race" ${mpState.mode === 'race' ? 'selected' : ''}>オンラインレース</option>
                </select>
              </div>
              <div class="flex items-center justify-between gap-2 text-[11px]">
                <select id="mp-host-collision" ${!isHost ? 'disabled' : ''} class="bg-slate-900 border border-white/15 rounded-[2px] px-2 py-1 text-white font-bold disabled:opacity-75 flex-1">
                  <option value="0" ${!mpState.collision ? 'selected' : ''}>車両接触: ゴースト (接触なし)</option>
                  <option value="1" ${mpState.collision ? 'selected' : ''}>車両接触: あり (クリーンバトル)</option>
                </select>
                ${mpState.mode === 'race' ? `<select id="mp-host-laps" ${!isHost ? 'disabled' : ''} class="bg-slate-900 border border-white/15 rounded-[2px] px-2 py-1 text-white font-bold disabled:opacity-75">
                  ${[1, 2, 3, 5].map(l => `<option value="${l}" ${mpState.laps === l ? 'selected' : ''}>${l}周</option>`).join('')}
                </select>` : ''}
              </div>
              <div class="grid grid-cols-2 gap-1 max-h-40 overflow-y-auto">${slotsHtml}</div>
              <div class="flex items-center gap-2 pt-1">
                ${isHost
                  ? `<button id="mp-btn-start" class="flex-1 py-3.5 rounded-[2px] bg-orange-500 hover:bg-orange-400 text-slate-950 font-black text-sm tracking-wider">全員で出走！ (START)</button>`
                  : `<button id="mp-btn-ready" class="flex-1 py-3.5 rounded-[2px] ${mpState.myReady ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-white border border-white/20'} font-black text-sm">${mpState.myReady ? '準備OK (解除)' : '準備OK (READY)'}</button>`
                }
                <button id="mp-btn-leave" class="px-4 py-3.5 rounded-[2px] bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-300 font-bold text-sm">${isHost ? '解散' : '退出'}</button>
              </div>
            </div>`;
        }

        menuCourseEl.innerHTML = bodyHtml;

        const nameEl = document.getElementById('mp-name-input');
        if (nameEl) {
          nameEl.addEventListener('change', () => {
            mpState.myName = nameEl.value.trim().slice(0, 12) || 'Driver';
            UmouSettings.set('mpName', mpState.myName);
            mpPushProfileUpdate();
          });
        }
        const physSel = document.getElementById('mp-physics-select');
        if (physSel) physSel.addEventListener('change', () => {
          mpState.physicsMode = physSel.value === 'existing' ? 'existing' : 'real';
          liveSetup.physicsMode = mpState.physicsMode;
          if (typeof setupCacheVersion !== 'undefined') customState.setupCacheVersion++;
          if (typeof syncTuningUiFromState === 'function') syncTuningUiFromState();
        });
        const mpTransSel = document.getElementById('mp-trans-select');
        if (mpTransSel) {
          mpTransSel.addEventListener('change', () => {
            inputState.manualTrans = (mpTransSel.value === 'mt');
            if (btnMt) {
              btnMt.textContent = manualTrans ? 'MT' : 'AT';
              btnMt.className = manualTrans
                ? 'px-1.5 py-1 rounded-md bg-orange-500/25 border border-orange-400/50 text-orange-300 text-[10px] font-bold'
                : 'px-1.5 py-1 rounded-md bg-sky-500/20 border border-sky-400/40 text-sky-300 text-[10px] font-bold';
            }
            if (hudTransMode) hudTransMode.textContent = manualTrans ? 'MT' : 'AT';
          });
        }
        const carSel = document.getElementById('mp-car-select');
        if (carSel) {
          carSel.addEventListener('change', () => {
            if (selectCarEl) { selectCarEl.value = carSel.value; selectCarEl.dispatchEvent(new Event('change')); }
            applyCarPaintColor(mpState.myColor);
            updateMenuHeroLabel();
            mpPushProfileUpdate();
          });
        }
        menuCourseEl.querySelectorAll('.mp-color-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            mpState.myColor = Number(btn.getAttribute('data-mp-color'));
            applyCarPaintColor(mpState.myColor);
            mpPushProfileUpdate();
            renderMpLobbyView();
          });
        });

        const rnPre = document.getElementById('mp-room-name-input');
        if (rnPre) rnPre.addEventListener('input', () => { mpState.roomName = rnPre.value.trim().slice(0, 20); });
        const pubPre = document.getElementById('mp-pre-public');
        if (pubPre) pubPre.addEventListener('change', () => { mpState.isPublic = (pubPre.value === '1'); });
        const maxPre = document.getElementById('mp-pre-maxp');
        if (maxPre) maxPre.addEventListener('change', () => { mpState.maxPlayers = Number(maxPre.value) || 16; renderMpLobbyView(); });
        const preCourse = document.getElementById('mp-pre-course');
        if (preCourse) preCourse.addEventListener('change', () => { mpState.course = preCourse.value; if (mpState.course === 'drag' || mpState.course === 'touge') mpState.laps = 1; renderMpLobbyView(); });
        const preMode = document.getElementById('mp-pre-mode');
        if (preMode) preMode.addEventListener('change', () => { mpState.mode = preMode.value; renderMpLobbyView(); });
        const preLaps = document.getElementById('mp-pre-laps');
        if (preLaps) preLaps.addEventListener('change', () => { mpState.laps = Number(preLaps.value) || 1; });
        const preCol = document.getElementById('mp-pre-collision');
        if (preCol) preCol.addEventListener('change', () => { mpState.collision = (preCol.value === '1'); });
        const scanBtn = document.getElementById('mp-btn-scan-public');
        if (scanBtn) scanBtn.addEventListener('click', () => mpScanPublicRooms());
        menuCourseEl.querySelectorAll('.mp-pub-join-btn').forEach(btn => {
          btn.addEventListener('click', () => mpJoinRoom(btn.getAttribute('data-pub-join') || ''));
        });
        const hrnEl = document.getElementById('mp-host-roomname');
        if (hrnEl) hrnEl.addEventListener('change', () => { mpState.roomName = hrnEl.value.trim().slice(0, 20) || (mpState.myName + 'のルーム'); mpBroadcast(mpRosterPayload()); renderMpLobbyView(); });
        const hpubEl = document.getElementById('mp-host-public');
        if (hpubEl) hpubEl.addEventListener('change', () => { mpState.isPublic = (hpubEl.value === '1'); syncPublicBeacon(); mpBroadcast(mpRosterPayload()); renderMpLobbyView(); });
        const hmaxEl = document.getElementById('mp-host-maxp');
        if (hmaxEl) hmaxEl.addEventListener('change', () => { mpState.maxPlayers = Math.max(mpState.players.size, Number(hmaxEl.value) || 16); mpBroadcast(mpRosterPayload()); renderMpLobbyView(); });
        const createBtn = document.getElementById('mp-btn-create');
        if (createBtn) createBtn.addEventListener('click', () => mpCreateRoom());
        const joinBtn = document.getElementById('mp-btn-join');
        if (joinBtn) joinBtn.addEventListener('click', () => {
          const codeEl = document.getElementById('mp-join-code');
          mpJoinRoom(codeEl ? codeEl.value : '');
        });
        const localHostBtn = document.getElementById('mp-btn-local-host');
        if (localHostBtn) localHostBtn.addEventListener('click', () => mpCreateLocalRoom());
        const localJoinBtn = document.getElementById('mp-btn-local-join');
        if (localJoinBtn) localJoinBtn.addEventListener('click', () => mpJoinLocalRoom());
        const cancelBtn = document.getElementById('mp-btn-cancel');
        if (cancelBtn) cancelBtn.addEventListener('click', () => destroyMpSession('接続をキャンセルしました'));
        const copyBtn = document.getElementById('mp-btn-copy');
        if (copyBtn) copyBtn.addEventListener('click', () => {
          if (navigator.clipboard) navigator.clipboard.writeText(mpState.roomCode).catch(() => {});
          copyBtn.textContent = 'コピー済!';
          setTimeout(() => { copyBtn.textContent = 'コピー'; }, 1400);
        });
        const mpResetReadyAndBroadcast = () => {
          let resetAny = false;
          for (const pl of mpState.players.values()) {
            if (!pl.isHost && pl.ready) { pl.ready = false; resetAny = true; }
          }
          if (resetAny) mpAddChat('SYSTEM', 'ホストがルールを変更したため準備状態をリセットしました');
          mpBroadcast(mpRosterPayload());
        };
        const hcEl = document.getElementById('mp-host-course');
        if (hcEl) hcEl.addEventListener('change', () => { mpState.course = hcEl.value; if (mpState.course === 'drag' || mpState.course === 'touge') mpState.laps = 1; mpResetReadyAndBroadcast(); renderMpLobbyView(); });
        const hmEl = document.getElementById('mp-host-mode');
        if (hmEl) hmEl.addEventListener('change', () => { mpState.mode = hmEl.value; mpResetReadyAndBroadcast(); renderMpLobbyView(); });
        const hcolEl = document.getElementById('mp-host-collision');
        if (hcolEl) hcolEl.addEventListener('change', () => { mpState.collision = hcolEl.value === '1'; mpResetReadyAndBroadcast(); renderMpLobbyView(); });
        const hlapEl = document.getElementById('mp-host-laps');
        if (hlapEl) hlapEl.addEventListener('change', () => { mpState.laps = Number(hlapEl.value) || 1; mpResetReadyAndBroadcast(); renderMpLobbyView(); });

        const startBtn = document.getElementById('mp-btn-start');
        if (startBtn) startBtn.addEventListener('click', () => mpHostStartSession());
        const readyBtn = document.getElementById('mp-btn-ready');
        if (readyBtn) readyBtn.addEventListener('click', () => {
          mpState.myReady = !mpState.myReady;
          mpPushProfileUpdate();
          renderMpLobbyView();
        });
        const leaveBtn = document.getElementById('mp-btn-leave');
        if (leaveBtn) leaveBtn.addEventListener('click', () => { destroyMpSession(); renderMpLobbyView(); });
      }

      function mpPushProfileUpdate() {
        const curCar = selectCarEl ? selectCarEl.value : 'r33';
        if (mpState.role === 'host' && mpState.active) {
          const me = mpState.players.get(mpState.myId);
          if (me) { me.name = mpState.myName; me.car = curCar; me.color = mpState.myColor; me.inGame = !!mpState.myInGame; }
          mpBroadcast(mpRosterPayload());
        } else if (mpState.role === 'guest' && mpState.active && mpState.hostConn) {
          mpSend(mpState.hostConn, { t: 'profile', name: mpState.myName, car: curCar, color: mpState.myColor, ready: mpState.myReady, inGame: !!mpState.myInGame });
        }
      }

      // In-Game MP HUD Listeners
      document.getElementById('mp-hud-toggle-list')?.addEventListener('click', () => {
        mpState.standingsOpen = !mpState.standingsOpen;
        document.getElementById('mp-hud-standings')?.classList.toggle('hidden', !mpState.standingsOpen);
      });
      document.getElementById('mp-hud-toggle-chat')?.addEventListener('click', () => {
        mpState.chatOpen = !mpState.chatOpen;
        document.getElementById('mp-hud-chat-box')?.classList.toggle('hidden', !mpState.chatOpen);
      });
      document.getElementById('mp-hud-toggle-menu')?.addEventListener('click', () => {
        document.getElementById('mp-hud-room-menu')?.classList.toggle('hidden');
      });
      document.getElementById('mp-hud-lobby')?.addEventListener('click', () => {
        mpReturnToLobbyFromRace(true);
      });
      document.getElementById('mp-hud-leave')?.addEventListener('click', () => {
        destroyMpSession();
        menuState.menuActive = true;
        menuState.menuSubMode = null;
        syncHudVisibilityForMenu();
        renderMainMenu();
      });
      document.querySelectorAll('.mp-emote-btn').forEach(b => {
        b.addEventListener('click', () => sendMpChat(b.getAttribute('data-mp-emote')));
      });
      document.getElementById('mp-hud-chat-send')?.addEventListener('click', () => {
        const inp = document.getElementById('mp-hud-chat-input');
        if (inp && inp.value.trim()) { sendMpChat(inp.value.trim()); inp.value = ''; }
      });
      document.getElementById('mp-hud-chat-input')?.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter' && !e.isComposing) {
          e.preventDefault();
          const inp = e.currentTarget;
          if (inp && inp.value.trim()) { sendMpChat(inp.value.trim()); inp.value = ''; }
        }
      });
      document.addEventListener('visibilitychange', () => {
        if (!mpState.active) return;
        const nowV = performance.now();
        mpState.visibilityGraceUntil = nowV + 12000;
        if (!document.hidden) {
          mpState.lastHostSeenMs = nowV;
          if (mpState.role === 'host') {
            for (const entry of mpState.conns.values()) entry.lastSeen = nowV;
          } else if (mpState.hostConn) {
            mpSend(mpState.hostConn, { t: 'ping', ts: nowV });
          }
        }
      });
      function sendMpChat(txt) {
        const clean = String(txt || '').trim().slice(0, 80);
        if (!clean || !mpState.active) return;
        mpAddChat(mpState.myName, clean, mpState.mySlot);
        if (mpState.role === 'host') mpBroadcast({ t: 'chat', name: mpState.myName, text: clean, slot: mpState.mySlot });
        else if (mpState.hostConn) mpSend(mpState.hostConn, { t: 'chat', text: clean });
      }
      window.addEventListener('beforeunload', () => { if (mpState.active) destroyMpSession(); });

      function stepMultiplayer(now, dt, simRunning) {
        if (mpState.active && (mpState.phase === 'racing' || mpState.phase === 'countdown')) {
          if (CAR_PARAMS.maxBoostBar > 2.35) CAR_PARAMS.maxBoostBar = 2.35;
          if (CAR_PARAMS.mass < 650) CAR_PARAMS.mass = 650;
          if (!Number.isFinite(state.vx) || !Number.isFinite(state.vz) || Math.hypot(state.vx, state.vz) > 145) {
            const sC = Math.hypot(state.vx, state.vz) || 1;
            state.vx = (state.vx / sC) * 140; state.vz = (state.vz / sC) * 140;
          }
        }
        if (!mpState.active || (mpState.phase !== 'countdown' && mpState.phase !== 'racing')) return;

        // 1. Countdown lock
        if (mpState.phase === 'countdown') {
          const rem = mpState.countdownEndMs - now;
          if (rem > 0) {
            if (mpCountdownEl) mpCountdownEl.classList.remove('hidden');
            if (mpCountdownTextEl) mpCountdownTextEl.textContent = String(Math.ceil(rem / 1000));
            state.vx = 0; state.vz = 0; state.pedalPos = 0;
          } else {
            mpState.phase = 'racing';
            if (mpCountdownTextEl) mpCountdownTextEl.textContent = 'GO!';
            setTimeout(() => { if (mpCountdownEl) mpCountdownEl.classList.add('hidden'); }, 750);
          }
        }

        // 2. Track lap/progress in MP Race (4-sector checkpoint gates)
        if (mpState.mode === 'race' && mpState.phase === 'racing' && !mpState.myFin) {
          const advanceLoopLap = (cur, N) => {
            const frac = N > 0 ? (cur / N) : 0;
            if (frac >= 0.20 && frac < 0.40) mpState.lapSectors |= 1;
            else if (frac >= 0.45 && frac < 0.65 && (mpState.lapSectors & 1)) mpState.lapSectors |= 2;
            else if (frac >= 0.70 && frac < 0.90 && (mpState.lapSectors & 2)) mpState.lapSectors |= 4;
            if (mpState.prevNodeIdx > N * 0.8 && cur < N * 0.2 && (mpState.lapSectors & 7) === 7) {
              mpState.myLap++;
              mpState.lapSectors = 0;
            }
            mpState.prevNodeIdx = cur;
            mpState.myProg = (mpState.myLap - 1) * N + cur;
            if (mpState.myLap > mpState.laps) {
              mpState.myFin = true;
              mpState.myFinMs = Math.round(now - mpState.raceStartMs);
              mpToast(`ゴール！ タイム ${(mpState.myFinMs / 1000).toFixed(2)}s`);
            }
          };
          if ((mpState.course === 'bayline' && baylineBuilt && baylineNodes.length > 0) || (mpState.course === 'shuto' && shutoBuilt && shutoNodes.length > 0)) {
            const arrN = mpState.course === 'bayline' ? baylineNodes : shutoNodes;
            const cur = mpState.course === 'bayline' ? (baylineClosestIdx || 0) : (shutoClosestIdx || 0);
            advanceLoopLap(cur, arrN.length);
          } else if (mpState.course === 'nring' && nringBuilt && nringNodes.length > 0) {
            advanceLoopLap(nringClosestIdx || 0, nringNodes.length);
          } else if (mpState.course === 'touge' && tougeNodes && tougeNodes.length > 0) {
            const N = tougeNodes.length;
            const cur = tougeClosestIdx || 0;
            mpState.myProg = cur;
            if (cur >= N - 8) {
              mpState.myFin = true;
              mpState.myFinMs = Math.round(now - mpState.raceStartMs);
              mpToast(`ゴール！ タイム ${(mpState.myFinMs / 1000).toFixed(2)}s`);
            }
          } else if (mpState.course === 'drag') {
            const totalDragDist = (state.dragLoopKm || 0) * 1000 + Math.max(0, state.x - 430);
            mpState.myProg = totalDragDist;
            if (totalDragDist >= 1000) {
              mpState.myFin = true;
              mpState.myFinMs = Math.round(now - mpState.raceStartMs);
              mpToast(`ゴール！ タイム ${(mpState.myFinMs / 1000).toFixed(2)}s`);
            }
          } else if (mpState.course === 'circuit' && circuitNodes && circuitNodes.length > 0) {
            advanceLoopLap(circuitClosestIdx || 0, circuitNodes.length);
          }
        }

        // 2b. Online race finish result & auto-return to lobby
        if (mpState.mode === 'race' && mpState.phase === 'racing') {
          const allPl = Array.from(mpState.players.values());
          const allFinished = allPl.length > 0 && allPl.every(p => p.fin);
          if (allFinished && !mpState.allFinAt) mpState.allFinAt = now;
          if (!mpState.raceResultShown && (allFinished || (mpState.myFin && (now - mpState.raceStartMs) > 0 && allPl.length === 1))) {
            mpState.raceResultShown = true;
            const ranked = allPl.slice().sort((a, b) => {
              if (a.fin && b.fin) return a.finMs - b.finMs;
              if (a.fin !== b.fin) return a.fin ? -1 : 1;
              return (b.prog || 0) - (a.prog || 0);
            });
            const summary = ranked.map((p, i) => `${i + 1}位:${p.name}`).join(' / ');
            mpToast(`レース終了！ ${summary}（8秒後にロビーへ戻ります）`);
            if (!mpState.autoReturnTimer) {
              mpState.autoReturnTimer = setTimeout(() => {
                if (mpState.active && mpState.phase === 'racing') mpReturnToLobbyFromRace(false);
              }, 8000);
            }
          }
        }

        // 3. Send local pose (30Hz) & Host world snapshot (25Hz)
        if (now - mpState.lastPoseSentMs >= 33) {
          mpState.lastPoseSentMs = now;
          mpState.seqOut++;
          const spd = Math.hypot(state.vx, state.vz);
          const isWarpPose = !!mpState.pendingWarpFlag;
          mpState.pendingWarpFlag = false;
          const myPose = {
            t: 'pose', seq: mpState.seqOut, warp: isWarpPose,
            x: +state.x.toFixed(3), y: +state.y.toFixed(3), z: +state.z.toFixed(3),
            yaw: +mpWrapAnglePi(state.yaw).toFixed(4),
            pitch: +((state.pitch || 0) + (state.roadPitch || 0)).toFixed(3),
            roll: +((state.roll || 0) + (state.roadRoll || 0)).toFixed(3),
            vx: +state.vx.toFixed(2), vz: +state.vz.toFixed(2),
            steer: +(state.steerAngle || 0).toFixed(3),
            brk: (state.brakePedalPos > 0.1 || state.ebrakePressure > 0.1),
            spd: +spd.toFixed(2),
            lap: mpState.myLap, prog: mpState.myProg, fin: mpState.myFin, finMs: mpState.myFinMs
          };
          if (mpState.role === 'guest' && mpState.hostConn) {
            mpSend(mpState.hostConn, myPose);
          } else if (mpState.role === 'host') {
            const me = mpState.players.get(mpState.myId);
            if (me) { me.lap = mpState.myLap; me.prog = mpState.myProg; me.fin = mpState.myFin; me.finMs = mpState.myFinMs; }
          }
        }

        const worldIntv = mpState.players.size > 8 ? 55 : 40;
        if (mpState.role === 'host' && now - mpState.lastWorldSentMs >= worldIntv) {
          mpState.lastWorldSentMs = now;
          const spd = Math.hypot(state.vx, state.vz);
          const isWarpHost = !!mpState.pendingHostWarpFlag;
          mpState.pendingHostWarpFlag = false;
          const list = [{
            id: mpState.myId, seq: mpState.seqOut, warp: isWarpHost,
            x: +state.x.toFixed(3), y: +state.y.toFixed(3), z: +state.z.toFixed(3),
            yaw: +mpWrapAnglePi(state.yaw).toFixed(4),
            pitch: +((state.pitch || 0) + (state.roadPitch || 0)).toFixed(3),
            roll: +((state.roll || 0) + (state.roadRoll || 0)).toFixed(3),
            vx: +state.vx.toFixed(2), vz: +state.vz.toFixed(2),
            steer: +(state.steerAngle || 0).toFixed(3),
            brk: (state.brakePedalPos > 0.1 || state.ebrakePressure > 0.1),
            spd: +spd.toFixed(2),
            lap: mpState.myLap, prog: mpState.myProg, fin: mpState.myFin, finMs: mpState.myFinMs
          }];
          for (const [pid, rem] of mpState.remotes.entries()) {
            const last = rem.snapBuf[rem.snapBuf.length - 1];
            const pl = mpState.players.get(pid);
            if (last) {
              const isRemWarp = !!last.warp;
              last.warp = false;
              list.push({
                id: pid, seq: rem.lastSeq, warp: isRemWarp,
                x: +last.x.toFixed(3), y: +last.y.toFixed(3), z: +last.z.toFixed(3),
                yaw: +last.yaw.toFixed(4), pitch: +last.pitch.toFixed(3), roll: +last.roll.toFixed(3),
                vx: +last.vx.toFixed(2), vz: +last.vz.toFixed(2),
                steer: +last.steer.toFixed(3), brk: !!last.brk, spd: +last.spd.toFixed(2),
                lap: pl ? pl.lap : 1, prog: pl ? pl.prog : 0, fin: pl ? pl.fin : false, finMs: pl ? pl.finMs : 0
              });
            }
          }
          mpBroadcast({ t: 'world', list });
        }

        // 3b. Host broadcasts authoritative traffic snapshot (12.5Hz) on Bayline / Shuto
        if (mpState.role === 'host' && (mpState.course === 'bayline' || mpState.course === 'shuto') && now - (mpState.lastTrafficSentMs || 0) >= 80) {
          mpState.lastTrafficSentMs = now;
          mpState.trafficSeqOut = (mpState.trafficSeqOut || 0) + 1;
          if (mpState.course === 'shuto' && shutoBuilt && shutoTrafficCars.length > 0) {
            const d = new Array(shutoTrafficCars.length * 5);
            for (let i = 0; i < shutoTrafficCars.length; i++) {
              const sc = shutoTrafficCars[i];
              const b = i * 5;
              d[b]     = Math.round(sc.nodeF * 100);
              d[b + 1] = Math.round(sc.laneOff * 100);
              d[b + 2] = Math.round(sc.speedMps * 10);
              d[b + 3] = Math.round((sc.smoothLaneYaw || 0) * 1000);
              d[b + 4] = (sc.blinkerDir > 0 ? 1 : (sc.blinkerDir < 0 ? 2 : 0)) | ((sc.brkLightTimer > 0) ? 4 : 0) | (sc.seg === 'wangan' ? 8 : 0);
            }
            mpBroadcast({ t: 'traffic', c: 'shuto', seq: mpState.trafficSeqOut, d });
          } else if (mpState.course === 'bayline' && baylineBuilt && baylineSameTrafficCars.length > 0) {
            const d = new Array(baylineSameTrafficCars.length * 5);
            for (let i = 0; i < baylineSameTrafficCars.length; i++) {
              const sc = baylineSameTrafficCars[i];
              const b = i * 5;
              d[b]     = Math.round(sc.nodeF * 100);
              d[b + 1] = Math.round(sc.laneOff * 100);
              d[b + 2] = Math.round(sc.speedMps * 10);
              d[b + 3] = Math.round((sc.smoothLaneYaw || 0) * 1000);
              d[b + 4] = (sc.blinkerDir > 0 ? 1 : (sc.blinkerDir < 0 ? 2 : 0)) | ((sc.brkLightTimer > 0) ? 4 : 0);
            }
            const dOpp = new Array(baylineTrafficCars.length * 2);
            for (let i = 0; i < baylineTrafficCars.length; i++) {
              const tc = baylineTrafficCars[i];
              dOpp[i * 2]     = Math.round(tc.nodeF * 100);
              dOpp[i * 2 + 1] = Math.round(tc.speedMps * 10);
            }
            mpBroadcast({ t: 'traffic', c: 'bayline', seq: mpState.trafficSeqOut, d, dOpp });
          }
        }

        // 4. Interpolate & animate all remote vehicles smoothly (adaptive 60-140ms jitter buffer + bounded 3D extrapolation)
        const lerpAng = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
        const isGhostNow = (!mpState.collision || now <= mpState.spawnGhostUntil);
        for (const [pid, rem] of mpState.remotes.entries()) {
          const buf = rem.snapBuf;
          if (buf.length === 0) { rem.root.visible = false; continue; }
          rem.root.visible = true;
          const bufDelayMs = THREE.MathUtils.clamp(60 + (rem.jitterMs || 18) * 1.15, 60, 140);
          const renderT = now - bufDelayMs;
          let tx = rem.x, ty = rem.y, tz = rem.z, tyaw = rem.yaw, tp = rem.pitch, tr = rem.roll, tsteer = 0, tbrk = false, tspd = rem.speed;
          if (buf.length === 1 || renderT <= buf[0].t) {
            const s = buf[0];
            tx = s.x; ty = s.y; tz = s.z; tyaw = s.yaw; tp = s.pitch; tr = s.roll; tsteer = s.steer; tbrk = s.brk; tspd = s.spd;
          } else if (renderT >= buf[buf.length - 1].t) {
            const s = buf[buf.length - 1];
            const sPrev = buf.length >= 2 ? buf[buf.length - 2] : null;
            const extSec = Math.min(0.18, (renderT - s.t) / 1000) * 0.85;
            tx = s.x + s.vx * extSec; tz = s.z + s.vz * extSec;
            if (sPrev && (s.t - sPrev.t) > 15 && Math.hypot(s.x - sPrev.x, s.z - sPrev.z) < 20) {
              const spanS = (s.t - sPrev.t) * 0.001;
              const vy = THREE.MathUtils.clamp((s.y - sPrev.y) / spanS, -8, 8);
              const dyaw = Math.atan2(Math.sin(s.yaw - sPrev.yaw), Math.cos(s.yaw - sPrev.yaw));
              const yawRate = THREE.MathUtils.clamp(dyaw / spanS, -3.5, 3.5);
              const pitchRate = THREE.MathUtils.clamp((s.pitch - sPrev.pitch) / spanS, -1.5, 1.5);
              ty = s.y + vy * extSec;
              tyaw = s.yaw + yawRate * extSec;
              tp = s.pitch + pitchRate * extSec;
            } else {
              ty = s.y; tyaw = s.yaw; tp = s.pitch;
            }
            tr = s.roll; tsteer = s.steer; tbrk = s.brk; tspd = s.spd;
          } else {
            let i = 0;
            while (i < buf.length - 2 && buf[i + 1].t < renderT) i++;
            const s0 = buf[i], s1 = buf[i + 1];
            const span = Math.max(1, s1.t - s0.t);
            const alpha = THREE.MathUtils.clamp((renderT - s0.t) / span, 0, 1);
            if (Math.hypot(s1.x - s0.x, s1.z - s0.z) > 15.0) {
              tx = s1.x; ty = s1.y; tz = s1.z; tyaw = s1.yaw; tp = s1.pitch; tr = s1.roll;
            } else {
              tx = THREE.MathUtils.lerp(s0.x, s1.x, alpha);
              ty = THREE.MathUtils.lerp(s0.y, s1.y, alpha);
              tz = THREE.MathUtils.lerp(s0.z, s1.z, alpha);
              tyaw = lerpAng(s0.yaw, s1.yaw, alpha);
              tp = THREE.MathUtils.lerp(s0.pitch, s1.pitch, alpha);
              tr = THREE.MathUtils.lerp(s0.roll, s1.roll, alpha);
            }
            tsteer = THREE.MathUtils.lerp(s0.steer, s1.steer, alpha);
            tbrk = s1.brk; tspd = s1.spd;
          }
          rem.x = tx; rem.y = ty; rem.z = tz; rem.yaw = tyaw; rem.pitch = tp; rem.roll = tr; rem.speed = tspd;
          rem.root.position.set(tx, ty, tz);
          rem.root.rotation.set(0, tyaw, 0);
          rem.chassis.rotation.set(tp, 0, tr);
          if (rem.ghostMats && rem.isGhostVisual !== isGhostNow) {
            rem.isGhostVisual = isGhostNow;
            for (const m of rem.ghostMats) {
              if (!m) continue;
              if (isGhostNow) {
                m.transparent = true;
                m.opacity = Math.min(m.userData._origOpacity ?? 1, 0.52);
                m.depthWrite = false;
              } else {
                m.opacity = m.userData._origOpacity ?? 1;
                m.transparent = !!m.userData._origTransparent;
                m.depthWrite = m.userData._origDepthWrite ?? true;
              }
              m.needsUpdate = true;
            }
          }
          if (rem.brakeMat) rem.brakeMat.emissiveIntensity = tbrk ? 1.85 : 0.16;
          rem.wheelSpinAngle = (rem.wheelSpinAngle + (tspd / 0.32) * dt) % (Math.PI * 2);
          for (const w of rem.wheels) {
            if (!w) continue;
            if (w.isFront) w.piv.rotation.y = tsteer;
            if (w.spin) w.spin.rotation.x = rem.wheelSpinAngle;
          }

          // Optional clean contact collision (only after 2.6s spawn ghosting)
          if (simRunning && mpState.collision && now > mpState.spawnGhostUntil) {
            const dx = state.x - tx, dz = state.z - tz;
            const dist = Math.hypot(dx, dz);
            const minSep = 1.95;
            if (dist > 0.05 && dist < minSep && Math.abs(state.y - ty) < 1.8) {
              const nx = dx / dist, nz = dz / dist;
              const overlap = minSep - dist;
              state.x += nx * overlap * 0.5;
              state.z += nz * overlap * 0.5;
              const lastS = buf[buf.length - 1];
              const rvx = lastS ? (lastS.vx || 0) : 0;
              const rvz = lastS ? (lastS.vz || 0) : 0;
              const relVn = (state.vx - rvx) * nx + (state.vz - rvz) * nz;
              if (relVn < 0) {
                const imp = Math.min(6.5, -relVn * 0.68);
                state.vx += nx * imp;
                state.vz += nz * imp;
              }
            }
          }
        }

        // 5. Update compact in-game HUD
        const cntEl = document.getElementById('mp-hud-count');
        if (cntEl) cntEl.textContent = `${mpState.players.size}/${mpState.maxPlayers || MP_MAX_PLAYERS}P`;
        if (mpState.standingsOpen) {
          const stEl = document.getElementById('mp-hud-standings');
          if (stEl) {
            const ranked = Array.from(mpState.players.values()).sort((a, b) => {
              if (a.fin && b.fin) return a.finMs - b.finMs;
              if (a.fin !== b.fin) return a.fin ? -1 : 1;
              return (b.prog || 0) - (a.prog || 0);
            });
            stEl.innerHTML = ranked.map((p, idx) => `<div class="flex items-center justify-between">
              <span><b style="color:${MP_SLOT_COLORS[p.slot % 6]}">${idx + 1}.</b> ${escHtml(p.name)}${p.id === mpState.myId ? ' (あなた)' : ''}</span>
              <span class="text-slate-400">${p.fin ? (p.finMs / 1000).toFixed(2) + 's' : (mpState.mode === 'race' ? `L${p.lap || 1}/${mpState.laps}` : 'RUN')}</span>
            </div>`).join('');
          }
        }
      }

      window.addEventListener('pagehide', () => {
        try { if (renderer && typeof renderer.dispose === 'function') renderer.dispose(); } catch (_) {}
      }, { once: true });
      const _simpleFpsEl = document.getElementById('simple-fps-badge');
      let _sFpsFrames = 0, _sFpsT0 = performance.now();

export { MP_SLOT_COLORS, mpState, mpScanPublicRooms, renderMpLobbyView, mpPushProfileUpdate, stepMultiplayer, _simpleFpsEl, _sFpsFrames, _sFpsT0 };
