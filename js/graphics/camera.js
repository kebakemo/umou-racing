import "../ui/settings.js";
import { camera, showcaseWorldGroup, showcaseTurntable, activeWorld, rendererState } from "./renderer.js";
import { nringAiCars } from "../tracks/nring.js";
import { carRoot, chassisGroup } from "../vehicles/factory.js";
import { selectCarEl } from "../vehicles/cad.js";
import { MAX_SMOKE, smokePool, smokeTime, smokeInstGeo, smOffsets, smScales, smRots, smAlphas, smAges, smSeeds, smGroundYs, smAttrOffset, smAttrScale, smAttrRot, smAttrAlpha, smAttrAge, smAttrSeed, smAttrGroundY, effectsState } from "./effects.js";
import { audioCtx, audioDebugState } from "../audio/engine.js";
import { keys, cameraMode, userCamFovBase, freeCam, sliderThrottle, touchGasAnalog, pauseActive, shiftLapTimersBy, inputState } from "../core/input.js";
import { wheelDragActive, wheelDragPointerId, raceTestState } from "../tracks/raceTest.js";
import { state } from "../core/state.js";
import { SHUTO_MAP } from "../tracks/expressway.js";
import { shutoQueryHint, shutoState } from "../tracks/shuto.js";
import { builderActive, builderCam, camPos, camLook } from "../tracks/custom.js";
import { renderPose } from "./vehicle.js";
import { nringRaceMode, racePhase, racePhaseTimer, spectateMode, spectateCarIdx, spectateAngleIdx, raceState } from "../modes/race.js";
import { prevCamPosAudio } from "../ui/hud.js";
import { droneCam, droneLook, updateDroneCamera } from "./drone.js";
import { menuActive, menuOrbitAngle, preDriveStage, carStudioOpen, studioCamMode, studioCustomYaw, studioCustomPitch, menuState } from "../ui/menu.js";
import { CAR_CAM_SPECS, camChaseYaw, camChaseY, camChaseDist, camChaseRoadPitch, camChaseInit, camOrbitY, camOrbitInit, camBumperY, camBumperPitch, camBumperInit, camHoodInit, prevCamRx, prevCamRz, menuCamInit, menuCamPos, menuCamLook, menuTgtPos, menuTgtLook, devState, settingsState } from "../ui/settings.js";
import { physicsAcc, lastTime, telemetryState } from "../core/telemetry.js";
import { mpState } from "../network/multiplayer.js";

function updateCamera(dt) {
        if (devState.freeFly) {
          const safeDt = Math.min(0.05, Math.max(0.001, dt || 0.016));
          const spd = devState.flySpeed * (keys['ShiftLeft'] || keys['ShiftRight'] ? 2.5 : 1.0);
          const fwdX = -Math.sin(devState.yaw) * Math.cos(devState.pitch);
          const fwdY = Math.sin(devState.pitch);
          const fwdZ = -Math.cos(devState.yaw) * Math.cos(devState.pitch);
          const rgtX = Math.cos(devState.yaw), rgtZ = -Math.sin(devState.yaw);
          if (keys['KeyW'] || keys['ArrowUp']) { devState.camPos.x += fwdX * spd * safeDt; devState.camPos.y += fwdY * spd * safeDt; devState.camPos.z += fwdZ * spd * safeDt; }
          if (keys['KeyS'] || keys['ArrowDown']) { devState.camPos.x -= fwdX * spd * safeDt; devState.camPos.y -= fwdY * spd * safeDt; devState.camPos.z -= fwdZ * spd * safeDt; }
          if (keys['KeyD'] || keys['ArrowRight']) { devState.camPos.x += rgtX * spd * safeDt; devState.camPos.z += rgtZ * spd * safeDt; }
          if (keys['KeyA'] || keys['ArrowLeft']) { devState.camPos.x -= rgtX * spd * safeDt; devState.camPos.z -= rgtZ * spd * safeDt; }
          if (keys['Space'] || keys['KeyE']) devState.camPos.y += spd * safeDt;
          if (keys['KeyQ'] || keys['ControlLeft']) devState.camPos.y -= spd * safeDt;
          camera.up.set(0, 1, 0);
          camera.position.copy(devState.camPos);
          camera.lookAt(devState.camPos.x + fwdX * 10, devState.camPos.y + fwdY * 10, devState.camPos.z + fwdZ * 10);
          return;
        }
        if (menuActive) {
          const safeDt = Math.min(0.05, Math.max(0.001, dt || 0.016));
          const camAlpha = 1 - Math.exp(-7.5 * safeDt);
          const isPd = typeof preDriveStage !== 'undefined' && preDriveStage.active;
          if (!carStudioOpen || (studioCamMode === 'orbit' && studioCustomYaw === null)) {
            menuState.menuOrbitAngle += safeDt * (isPd ? 0.14 : 0.24);
          }
          if (showcaseWorldGroup.visible) {
            if (isPd) {
              showcaseWorldGroup.position.lerp(new THREE.Vector3(0, 0, 0), camAlpha);
              const diffRot = Math.atan2(Math.sin(0 - showcaseTurntable.rotation.y), Math.cos(0 - showcaseTurntable.rotation.y));
              showcaseTurntable.rotation.y += diffRot * camAlpha;
            } else {
              showcaseWorldGroup.position.set(state.x, state.y, state.z);
              const tgtRot = -(menuOrbitAngle - state.yaw);
              const diffRot = Math.atan2(Math.sin(tgtRot - showcaseTurntable.rotation.y), Math.cos(tgtRot - showcaseTurntable.rotation.y));
              showcaseTurntable.rotation.y += diffRot * camAlpha;
            }
          }
          const isPortraitMenu = window.innerWidth < window.innerHeight;
          const isMobileMenu = isPortraitMenu || window.innerWidth < 768;
          const asp = Math.max(0.42, camera.aspect || (window.innerWidth / Math.max(1, window.innerHeight)));
          const pdStepAngleOff = isPd
            ? (preDriveStage.step === 'trans' ? 0.22 : (preDriveStage.step === 'course' ? -0.35 : (preDriveStage.step === 'time' ? 0.45 : 0)))
            : 0;
          const activeAng = isPd
            ? (isMobileMenu ? (Math.sin(menuOrbitAngle) * 0.04 + pdStepAngleOff * 0.4) : (0.44 + Math.sin(menuOrbitAngle) * 0.10 + pdStepAngleOff))
            : (carStudioOpen && studioCamMode === 'front') ? (state.yaw + 0.35)
            : (carStudioOpen && studioCamMode === 'rear') ? (state.yaw + Math.PI - 0.35)
            : (carStudioOpen && studioCamMode === 'wheel') ? (state.yaw + Math.PI * 0.52)
            : (carStudioOpen && studioCustomYaw !== null ? studioCustomYaw : menuOrbitAngle);
          const isWheelFocus = !isPd && carStudioOpen && studioCamMode === 'wheel';
          const targetFov = (isPd && isPortraitMenu) ? 50 : (isPortraitMenu ? 44 : 44);
          const halfFovRad = THREE.MathUtils.degToRad(targetFov * 0.5);
          const portraitFitDist = 2.35 + (1.38 / (asp * Math.tan(halfFovRad)));
          const pdStepDistBoost = isPd && preDriveStage.step === 'course' ? 0.75 : (isPd && preDriveStage.step === 'time' ? 1.15 : 0);
          const dist = isPd
            ? (isPortraitMenu ? Math.max(7.2, Math.min(9.6, portraitFitDist)) : 7.2) + pdStepDistBoost
            : (isWheelFocus ? 3.55 : (isPortraitMenu ? 5.3 : (asp < 1.55 ? 7.6 : 6.9)));
          const camH = isPd
            ? (isPortraitMenu ? 1.05 : 1.10) + (preDriveStage.step === 'course' ? 0.35 : (preDriveStage.step === 'time' ? 0.55 : 0))
            : (isWheelFocus ? 0.42 : (isPortraitMenu ? 0.58 : (carStudioOpen && studioCustomYaw !== null ? Math.max(0.45, dist * Math.sin(studioCustomPitch)) : 0.76)));
          const sinO = Math.sin(activeAng);
          const cosO = Math.cos(activeAng);
          const focusX = isPd ? 0 : state.x;
          const focusY = isPd ? 0 : state.y;
          const focusZ = isPd ? 0 : state.z;
          const cx = focusX + sinO * dist;
          const cz = focusZ + cosO * dist;
          const fwdX = -sinO, fwdZ = -cosO;
          const rightX = -fwdZ, rightZ = fwdX;
          const shiftR = (isPd || isPortraitMenu) ? 0.0 : (asp < 1.45 ? 1.35 : 1.55);
          const lookY = isPd && isPortraitMenu ? 0.38 : (isPortraitMenu ? 0.55 : 0.62);
          menuTgtPos.set(cx, focusY + camH, cz);
          menuTgtLook.set(focusX + rightX * shiftR, focusY + lookY, focusZ + rightZ * shiftR);
          if (!menuCamInit) {
            menuCamPos.copy(menuTgtPos);
            menuCamLook.copy(menuTgtLook);
            settingsState.menuCamInit = true;
          } else {
            menuCamPos.lerp(menuTgtPos, camAlpha);
            menuCamLook.lerp(menuTgtLook, camAlpha);
          }
          camera.up.set(0, 1, 0);
          camera.position.copy(menuCamPos);
          camera.lookAt(menuCamLook);
          camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, camAlpha);
          camera.updateProjectionMatrix();
          return;
        }
        settingsState.menuCamInit = false;
        if (typeof builderActive !== 'undefined' && builderActive) {
          const horiz = Math.cos(builderCam.pitch) * builderCam.dist;
          const vert = Math.sin(builderCam.pitch) * builderCam.dist;
          const tgtPos = new THREE.Vector3(
            builderCam.look.x + Math.sin(builderCam.yaw) * horiz,
            builderCam.look.y + vert,
            builderCam.look.z + Math.cos(builderCam.yaw) * horiz
          );
          camera.up.set(0, 1, 0);
          camera.position.lerp(tgtPos, 1 - Math.exp(-14 * dt));
          camera.lookAt(builderCam.look);
          camera.fov = THREE.MathUtils.lerp(camera.fov, 56, 0.15);
          camera.updateProjectionMatrix();
          return;
        }
        if (cameraMode === 'drone') updateDroneCamera(dt);
        if (nringRaceMode && racePhase === 'finished') {
          camera.up.set(0, 1, 0);
          const irx = renderPose ? renderPose.x : state.x;
          const iry = renderPose ? renderPose.y : state.y;
          const irz = renderPose ? renderPose.z : state.z;
          const ang = (state.yaw || 0) + racePhaseTimer * 0.45 + 0.5;
          camera.position.set(irx + Math.sin(ang) * 6.5, iry + 2.1, irz + Math.cos(ang) * 6.5);
          camera.lookAt(irx, iry + 0.85, irz);
          camera.fov = THREE.MathUtils.lerp(camera.fov, 48, 0.12);
          camera.updateProjectionMatrix();
          return;
        }
        if (nringRaceMode && racePhase === 'intro') {
          camera.up.set(0, 1, 0);
          const irx = renderPose ? renderPose.x : state.x;
          const iry = renderPose ? renderPose.y : state.y;
          const irz = renderPose ? renderPose.z : state.z;
          const iryaw = renderPose ? renderPose.yaw : state.yaw;
          const fwdX = Math.sin(iryaw), fwdZ = Math.cos(iryaw);
          const rgtX = Math.cos(iryaw), rgtZ = -Math.sin(iryaw);
          if (racePhaseTimer < 3.5) {
            // Cut 1 (3.5s): GT7 Helicopter high sweeping reveal of the entire rolling pack
            const u = racePhaseTimer / 3.5;
            const sideDist = THREE.MathUtils.lerp(-14.0, 7.5, u);
            const fwdDist = THREE.MathUtils.lerp(22.0, 9.0, u);
            camera.position.set(irx + fwdX * fwdDist + rgtX * sideDist, iry + THREE.MathUtils.lerp(8.2, 4.2, u), irz + fwdZ * fwdDist + rgtZ * sideDist);
            camera.lookAt(irx + fwdX * 11.0, iry + 0.8, irz + fwdZ * 11.0);
            camera.fov = THREE.MathUtils.lerp(camera.fov, 44, 0.14);
          } else if (racePhaseTimer < 7.0) {
            // Cut 2 (3.5s): GT7 Low telephoto front 3/4 tracking shot looking back down the staggered grid
            const u = (racePhaseTimer - 3.5) / 3.5;
            const fwdDist = THREE.MathUtils.lerp(13.5, 6.8, u);
            const sideDist = THREE.MathUtils.lerp(2.6, 3.9, u);
            camera.position.set(irx + fwdX * fwdDist + rgtX * sideDist, iry + THREE.MathUtils.lerp(1.15, 1.45, u), irz + fwdZ * fwdDist + rgtZ * sideDist);
            camera.lookAt(irx + fwdX * 1.8, iry + 0.68, irz + fwdZ * 1.8);
            camera.fov = THREE.MathUtils.lerp(camera.fov, 38, 0.14);
          } else if (racePhaseTimer < 10.5) {
            // Cut 3 (3.5s): GT7 Low wheel-level side tracking pan as pack enters Hohenrain-Schikane
            const u = (racePhaseTimer - 7.0) / 3.5;
            const sideDist = THREE.MathUtils.lerp(-3.2, -2.5, u);
            const fwdDist = THREE.MathUtils.lerp(2.8, -2.2, u);
            camera.position.set(irx + fwdX * fwdDist + rgtX * sideDist, iry + THREE.MathUtils.lerp(0.68, 0.85, u), irz + fwdZ * fwdDist + rgtZ * sideDist);
            camera.lookAt(irx + fwdX * 1.2, iry + 0.58, irz + fwdZ * 1.2);
            camera.fov = THREE.MathUtils.lerp(camera.fov, 42, 0.14);
          } else if (racePhaseTimer < 13.8) {
            // Cut 4 (3.3s): Elevated rear-3/4 corner exit shot watching cars sweep out toward T13
            const u = (racePhaseTimer - 10.5) / 3.3;
            const sideDist = THREE.MathUtils.lerp(6.8, 3.6, u);
            const backDist = THREE.MathUtils.lerp(9.5, 6.8, u);
            camera.position.set(irx - fwdX * backDist + rgtX * sideDist, iry + THREE.MathUtils.lerp(3.2, 2.3, u), irz - fwdZ * backDist + rgtZ * sideDist);
            camera.lookAt(irx + fwdX * 9.0, iry + 0.75, irz + fwdZ * 9.0);
            camera.fov = THREE.MathUtils.lerp(camera.fov, 48, 0.14);
          } else {
            // Cut 5 (2.7s): GT7 signature cubic-eased swoop behind player car settling into chase view
            const u = THREE.MathUtils.clamp((racePhaseTimer - 13.8) / 2.7, 0, 1);
            const ease = 1 - Math.pow(1 - u, 3);
            const sideDist = THREE.MathUtils.lerp(3.0, 0.0, ease);
            const backDist = THREE.MathUtils.lerp(7.2, 5.95, ease);
            const h = THREE.MathUtils.lerp(2.35, 2.08, ease);
            camera.position.set(irx - fwdX * backDist + rgtX * sideDist, iry + h, irz - fwdZ * backDist + rgtZ * sideDist);
            camera.lookAt(irx + fwdX * 4.5, iry + 1.02, irz + fwdZ * 4.5);
            camera.fov = THREE.MathUtils.lerp(camera.fov, 60, 0.18);
            settingsState.camChaseYaw = iryaw; settingsState.camChaseY = iry; settingsState.camChaseInit = true;
          }
          camera.updateProjectionMatrix();
          return;
        }
        if (spectateMode && activeWorld === 'nring') {
          const activeList = nringAiCars.filter(a => a.active);
          const ai = activeList[spectateCarIdx % Math.max(1, activeList.length)];
          if (ai) {
            const ax = ai.root.position.x, ay = ai.root.position.y, az = ai.root.position.z;
            const sy = Math.sin(ai.yaw), cy = Math.cos(ai.yaw);
            const rxVec = cy, rzVec = -sy;
            camera.up.set(0, 1, 0);
            if (spectateAngleIdx === 0) {
              camera.position.set(ax - sy * 5.2 + rxVec * 0.6, ay + 1.55, az - cy * 5.2 + rzVec * 0.6);
              camera.lookAt(ax + sy * 6.0, ay + 0.75, az + cy * 6.0);
              camera.fov = 58;
            } else if (spectateAngleIdx === 1) {
              camera.position.set(ax + sy * 5.6 + rxVec * 1.6, ay + 1.25, az + cy * 5.6 + rzVec * 1.6);
              camera.lookAt(ax, ay + 0.72, az);
              camera.fov = 50;
            } else if (spectateAngleIdx === 2) {
              camera.position.set(ax - sy * 10.5 + rxVec * 9.0, ay + 8.5, az - cy * 10.5 + rzVec * 9.0);
              camera.lookAt(ax + sy * 4.0, ay + 0.6, az + cy * 4.0);
              camera.fov = 48;
            } else {
              ai.root.updateMatrixWorld(true);
              const aiBody = ai.chassis || ai.root;
              const _sHoodPos = new THREE.Vector3(0, 1.18, 0.65);
              const _sHoodLook = new THREE.Vector3(0, 0.85, 22.0);
              const _sHoodUp = new THREE.Vector3(0, 1, 0).transformDirection(aiBody.matrixWorld);
              aiBody.localToWorld(_sHoodPos);
              aiBody.localToWorld(_sHoodLook);
              camera.up.copy(_sHoodUp);
              camera.position.copy(_sHoodPos);
              camera.lookAt(_sHoodLook);
              camera.fov = 66;
            }
            camera.updateProjectionMatrix();
            return;
          }
        }
        const rx = renderPose ? renderPose.x : state.x;
        const ry = renderPose ? renderPose.y : state.y;
        const rz = renderPose ? renderPose.z : state.z;
        const ryaw = renderPose ? renderPose.yaw : state.yaw;
        const rpitch = renderPose ? renderPose.pitch : (state.pitch || 0);
        const rroll = renderPose ? renderPose.roll : (state.roll || 0);
        const rRoadPitch = renderPose ? renderPose.roadPitch : (state.roadPitch || 0);
        const rRoadRoll = renderPose ? renderPose.roadRoll : (state.roadRoll || 0);
        const rHeave = renderPose ? (renderPose.heave || 0) : (state.heave || 0);
        const sinY = Math.sin(ryaw);
        const cosY = Math.cos(ryaw);
        const camWarp = !camChaseInit || Math.hypot(rx - prevCamRx, rz - prevCamRz) > 8.0;
        settingsState.prevCamRx = rx; settingsState.prevCamRz = rz;

        const curCarCamId = selectCarEl ? selectCarEl.value : 'r33';
        const carCam = CAR_CAM_SPECS[curCarCamId] || CAR_CAM_SPECS.r33;

        if (cameraMode === 'hood') {
          // Rigidly bolted to car body (chassisGroup) with zero lag/floating
          const hoodFwd = carCam.hoodFwd, hoodH = carCam.hoodY;
          const speed = Math.hypot(state.vx, state.vz);
          const lookDist = 28;
          carRoot.updateMatrixWorld(true);
          const _hoodPos = new THREE.Vector3(0, hoodH, hoodFwd);
          const _hoodLook = new THREE.Vector3(0, hoodH - carCam.hoodLookDrop, hoodFwd + lookDist);
          const _hoodUp = new THREE.Vector3(0, 1, 0).transformDirection(chassisGroup.matrixWorld);
          chassisGroup.localToWorld(_hoodPos);
          chassisGroup.localToWorld(_hoodLook);
          camera.up.copy(_hoodUp);
          camera.position.copy(_hoodPos);
          camera.lookAt(_hoodLook);
          camera.fov = THREE.MathUtils.lerp(camera.fov, Math.min(98, userCamFovBase + 4 + Math.min(10, speed * 0.26)), 1 - Math.exp(-8.0 * dt));
          camera.updateProjectionMatrix();
          settingsState.camHoodInit = true;
          settingsState.camChaseInit = false;
          settingsState.camBumperInit = false;
        } else if (cameraMode === 'bumper') {
          // Rigidly locked front bumper view (per-car exact nose Z & bumper Y)
          const bumperFwd = carCam.bumperFwd;
          const speed = Math.hypot(state.vx, state.vz);
          const bx = rx + sinY * bumperFwd;
          const bz = rz + cosY * bumperFwd;
          const lookDist = 26;
          const lx = bx + sinY * lookDist;
          const lz = bz + cosY * lookDist;
          if (!camBumperInit || camWarp) {
            settingsState.camBumperY = ry;
            settingsState.camBumperPitch = rRoadPitch;
            settingsState.camBumperInit = true;
          } else {
            settingsState.camBumperY += (ry - camBumperY) * (1 - Math.exp(-32.0 * dt));
            settingsState.camBumperPitch += (rRoadPitch - camBumperPitch) * (1 - Math.exp(-16.0 * dt));
          }
          const camY = camBumperY + carCam.bumperY;
          const lookY = camY - Math.sin(camBumperPitch) * lookDist - 0.14;
          camera.up.set(0, 1, 0);
          camera.position.set(bx, camY, bz);
          camera.lookAt(lx, lookY, lz);
          camera.fov = THREE.MathUtils.lerp(camera.fov, Math.min(104, userCamFovBase + 8 + Math.min(12, speed * 0.30)), 1 - Math.exp(-8.0 * dt));
          camera.updateProjectionMatrix();
          settingsState.camChaseInit = false;
          settingsState.camHoodInit = false;
        } else if (cameraMode === 'drone') {
          camera.up.copy(droneCam.up);
          camera.position.copy(droneCam.position);
          camera.lookAt(droneLook);
          camera.fov = droneCam.fov;
          camera.updateProjectionMatrix();
          settingsState.camChaseInit = false;
          settingsState.camHoodInit = false;
        } else if (cameraMode === 'orbit') {
          if (!camOrbitInit || camWarp) {
            settingsState.camOrbitY = ry;
            settingsState.camOrbitInit = true;
          } else {
            settingsState.camOrbitY += (ry - camOrbitY) * (1 - Math.exp(-16.0 * dt));
          }
          const orbitDist = freeCam.dist * carCam.chaseDistScale;
          const horiz = Math.cos(freeCam.pitch) * orbitDist;
          const vert = Math.sin(freeCam.pitch) * orbitDist;
          camPos.set(
            rx + Math.sin(freeCam.yaw) * horiz,
            Math.max(0.25, camOrbitY + carCam.orbitY + vert),
            rz + Math.cos(freeCam.yaw) * horiz
          );
          if (activeWorld === 'shuto' && state._camRoad) {
            const cr = state._camRoad;
            {
              const safeHalf = Math.max(1.2, cr.halfW - 0.65);
              const camLat = (camPos.x - cr.cx) * cr.nx + (camPos.z - cr.cz) * cr.nz;
              const _camWallOn = camLat >= 0
                ? (cr.wallR !== undefined ? !!cr.wallR : !!cr.wallOn)
                : (cr.wallL !== undefined ? !!cr.wallL : !!cr.wallOn);
              if (_camWallOn && Math.abs(camLat) > safeHalf) {
                const signL = camLat >= 0 ? 1 : -1;
                const push = Math.abs(camLat) - safeHalf;
                camPos.x -= cr.nx * signL * push;
                camPos.z -= cr.nz * signL * push;
              }
            }
            if (camPos.y < cr.y + 0.65) camPos.y = cr.y + 0.65;
          }
          camLook.set(rx, camOrbitY + carCam.orbitY, rz);
          camera.up.set(0, 1, 0);
          camera.position.copy(camPos);
          camera.lookAt(camLook);
          camera.fov = THREE.MathUtils.lerp(camera.fov, Math.max(46, userCamFovBase - 6), 1 - Math.exp(-8.0 * dt));
          camera.updateProjectionMatrix();
          settingsState.camChaseInit = false;
          settingsState.camBumperInit = false;
          settingsState.camHoodInit = false;
        } else {
          // Natural GT7-style Chase View: car sits cleanly in lower third so forward road is clearly visible,
          // with per-car distance/height tuning and closer framing on iPad.
          const safeCamDt = Math.min(0.05, Math.max(0.001, dt || 0.016));
          const speed = Math.hypot(state.vx, state.vz);
          const vFwdCam = state.vx * sinY + state.vz * cosY;
          const slipBlend = THREE.MathUtils.clamp((speed - 4.0) / 6.0, 0, 1) * THREE.MathUtils.clamp((vFwdCam - 1.0) / 2.5, 0, 1);
          let targetChaseYaw = ryaw;
          if (slipBlend > 0.001) {
            const moveYaw = Math.atan2(state.vx, state.vz);
            let slipDiff = moveYaw - ryaw;
            while (slipDiff > Math.PI) slipDiff -= Math.PI * 2;
            while (slipDiff < -Math.PI) slipDiff += Math.PI * 2;
            targetChaseYaw = ryaw + THREE.MathUtils.clamp(slipDiff, -0.55, 0.55) * 0.22 * slipBlend;
          }
          const isTabletCam = document.body.classList.contains('tablet-ui') || ((('ontouchstart' in window) || (navigator.maxTouchPoints > 0)) && window.innerWidth > 860 && Math.min(window.innerWidth, window.innerHeight) > 540);
          const desiredChaseDist = (isTabletCam
            ? (4.75 + Math.min(0.75, speed * 0.013))
            : (5.45 + Math.min(0.90, speed * 0.015))) * carCam.chaseDistScale;
          if (camWarp) {
            settingsState.camChaseYaw = targetChaseYaw;
            settingsState.camChaseY = ry;
            settingsState.camChaseDist = desiredChaseDist;
            settingsState.camChaseRoadPitch = rRoadPitch;
            settingsState.camChaseInit = true;
          } else {
            let dCY = targetChaseYaw - camChaseYaw;
            while (dCY > Math.PI) dCY -= Math.PI * 2;
            while (dCY < -Math.PI) dCY += Math.PI * 2;
            settingsState.camChaseYaw += dCY * (1 - Math.exp(-11.5 * safeCamDt));
            settingsState.camChaseY += (ry - camChaseY) * (1 - Math.exp(-13.0 * safeCamDt));
            settingsState.camChaseDist += (desiredChaseDist - camChaseDist) * (1 - Math.exp(-8.0 * safeCamDt));
            settingsState.camChaseRoadPitch += (rRoadPitch - camChaseRoadPitch) * (1 - Math.exp(-10.0 * safeCamDt));
          }
          settingsState.camBumperInit = false;
          settingsState.camHoodInit = false;
          settingsState.camOrbitInit = false;
          const cSin = Math.sin(camChaseYaw);
          const cCos = Math.cos(camChaseYaw);
          const chaseH = (isTabletCam ? (1.84 + Math.min(0.20, speed * 0.0035)) : (1.96 + Math.min(0.24, speed * 0.004))) + carCam.chaseHOff - THREE.MathUtils.clamp(camChaseRoadPitch * 1.4, -0.35, 0.35);
          const lookFwd = isTabletCam ? 5.6 : 5.4;
          const lookYOff = (isTabletCam ? 1.44 : 1.48) + carCam.chaseHOff * 0.5 - THREE.MathUtils.clamp(camChaseRoadPitch * 2.2, -0.6, 0.6);
          camPos.set(rx - cSin * camChaseDist, camChaseY + chaseH, rz - cCos * camChaseDist);
          camLook.set(rx + cSin * lookFwd, camChaseY + lookYOff, rz + cCos * lookFwd);

          // Fast, jitter-free wall & tunnel & PA building anti-clipping using already-resolved road frame
          if (activeWorld === 'shuto' && state._camRoad) {
            const cr = state._camRoad;
            {
              const safeHalf = Math.max(1.2, cr.halfW - 0.65);
              const camLat = (camPos.x - cr.cx) * cr.nx + (camPos.z - cr.cz) * cr.nz;
              const _camWallOn = camLat >= 0
                ? (cr.wallR !== undefined ? !!cr.wallR : !!cr.wallOn)
                : (cr.wallL !== undefined ? !!cr.wallL : !!cr.wallOn);
              if (_camWallOn && Math.abs(camLat) > safeHalf) {
                const signL = camLat >= 0 ? 1 : -1;
                const push = Math.abs(camLat) - safeHalf;
                camPos.x -= cr.nx * signL * push;
                camPos.z -= cr.nz * signL * push;
                camPos.y += Math.min(1.2, push * 0.22);
              }
            }
            const minCamY = cr.y + 0.70;
            if (camPos.y < minCamY) camPos.y = minCamY;
            if (cr.isTunnel) {
              const maxTunY = cr.y + SHUTO_MAP.tunnel.roof_h - 0.65;
              if (camPos.y > maxTunY) camPos.y = maxTunY;
            }
            if (shutoQueryHint && shutoQueryHint.seg === 'pa' && SHUTO_MAP.facilities) {
              for (let fi = 0; fi < SHUTO_MAP.facilities.length; fi++) {
                const f = SHUTO_MAP.facilities[fi];
                const dxF = camPos.x - f.x, dzF = camPos.z - f.z;
                if (dxF * dxF + dzF * dzF > 1200) continue;
                const cyF = Math.cos(f.yaw), syF = Math.sin(f.yaw);
                const lx = dxF * cyF - dzF * syF, lz = dxF * syF + dzF * cyF;
                const hx = f.wid * 0.5 + 0.65, hz = f.len * 0.5 + 0.65;
                if (Math.abs(lx) < hx && Math.abs(lz) < hz && camPos.y < f.y + f.h + 0.5) {
                  const ox = hx - Math.abs(lx), oz = hz - Math.abs(lz);
                  let plx = 0, plz = 0;
                  if (ox < oz) plx = lx >= 0 ? ox : -ox; else plz = lz >= 0 ? oz : -oz;
                  camPos.x += plx * cyF + plz * syF;
                  camPos.z += -plx * syF + plz * cyF;
                }
              }
            }
          } else {
            if (camPos.y < camChaseY + 0.65) camPos.y = camChaseY + 0.65;
          }

          camera.up.set(0, 1, 0);
          camera.position.copy(camPos);
          camera.lookAt(camLook);
          camera.fov = THREE.MathUtils.lerp(camera.fov, Math.min(104, userCamFovBase + Math.min(13, speed * 0.28)), 1 - Math.exp(-6.5 * safeCamDt));
          camera.updateProjectionMatrix();
        }
      }

      function updateSmoke(dt) {
        const safeDt = Math.min(0.05, dt);
        effectsState.smokeTime += safeDt;
        const drag = Math.exp(-2.2 * safeDt);
        const vyDrag = Math.exp(-1.4 * safeDt);
        let activeCount = 0;
        for (let i = 0; i < MAX_SMOKE; i++) {
          const p = smokePool[i];
          if (!p.active) continue;
          p.life -= safeDt;
          if (p.life <= 0) {
            p.active = false;
            continue;
          }
          const age = 1 - p.life / p.maxLife;
          const turb = (1.4 + age * 1.8) * safeDt;
          const ph = p.seed * 6.283 + smokeTime * 1.6;
          p.vx = p.vx * drag + Math.sin(ph + p.z * 0.35) * turb;
          p.vy = p.vy * vyDrag + 0.92 * (1 - age * 0.55) * safeDt;
          p.vz = p.vz * drag + Math.cos(ph + p.x * 0.35) * turb;

          p.x += p.vx * safeDt;
          p.y += p.vy * safeDt;
          p.z += p.vz * safeDt;
          if (p.y < p.groundY + 0.08) {
            p.y = p.groundY + 0.08;
            if (p.vy < 0) p.vy *= -0.15;
          }
          p.scale += p.growth * (1 - age * 0.62) * safeDt;
          p.rot += p.spin * (1 - age * 0.5) * safeDt;

          const fadeIn = Math.min(1, age / 0.08);
          const fadeOut = Math.pow(Math.max(0, 1 - age), 1.35);

          const out = activeCount++;
          const o3 = out * 3;
          smOffsets[o3] = p.x;
          smOffsets[o3 + 1] = p.y;
          smOffsets[o3 + 2] = p.z;
          smScales[out] = p.scale;
          smRots[out] = p.rot;
          smAlphas[out] = p.baseAlpha * fadeIn * fadeOut;
          smAges[out] = age;
          smSeeds[out] = p.seed;
          smGroundYs[out] = p.groundY;
        }
        smokeInstGeo.instanceCount = activeCount;
        if (activeCount > 0) {
          smAttrOffset.needsUpdate = true;
          smAttrScale.needsUpdate = true;
          smAttrRot.needsUpdate = true;
          smAttrAlpha.needsUpdate = true;
          smAttrAge.needsUpdate = true;
          smAttrSeed.needsUpdate = true;
          smAttrGroundY.needsUpdate = true;
        }
      }

      function clearAllInputs() {
        keys.up = keys.down = keys.left = keys.right = keys.space = keys.shift = keys.clutch = false;
        inputState.sliderThrottle = 0;
        inputState.touchGasAnalog = 0;
        if (typeof window.__resetGasPedal === 'function') window.__resetGasPedal();
        if (window.__touchResetters) window.__touchResetters.forEach(fn => fn());
        raceTestState.wheelDragActive = false;
        raceTestState.wheelDragPointerId = null;
      }
      window.addEventListener('blur', clearAllInputs);
      let _hiddenStartedAt = 0;
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          _hiddenStartedAt = performance.now();
          clearAllInputs();
        } else {
          if (_hiddenStartedAt > 0) {
            const awayMs = performance.now() - _hiddenStartedAt;
            _hiddenStartedAt = 0;
            const inMp = (typeof mpState !== 'undefined' && mpState.active);
            if (!inMp && !pauseActive && !builderActive && awayMs > 0) {
              shiftLapTimersBy(awayMs);
            }
          }
          telemetryState.lastTime = 0;
          telemetryState.physicsAcc = 0;
          prevCamPosAudio.tMs = performance.now();
          if (audioCtx && audioCtx.state === 'suspended') {
            audioCtx.resume().catch(() => {});
          }
          if (window.__engineWorkletNode) {
            window.__engineWorkletNode.port.postMessage({ resetSmooth: true });
          }
        }
      });

      const verifyModal = document.getElementById('verify-modal');
      let verifyOpen = false;
      const perfStats = { ftSamples: [], lastVerifyHudMs: 0 };
      const verifyUI = {
        fps: document.getElementById('vf-fps'),
        avgFps: document.getElementById('vf-avg-fps'),
        lowFps: document.getElementById('vf-low-fps'),
        ft: document.getElementById('vf-ft'),
        pt: document.getElementById('vf-pt'),
        rt: document.getElementById('vf-rt'),
        dc: document.getElementById('vf-dc'),
        tris: document.getElementById('vf-tris'),
        objs: document.getElementById('vf-objs'),
        steps: document.getElementById('vf-steps'),
        disc: document.getElementById('vf-disc'),
        telLive: document.getElementById('verify-tel-live')
      };
      function countSceneObjects(root) {
        let cnt = 0;
        root.traverse(() => { cnt++; });
        return cnt;
      }
      document.querySelectorAll('.aud-src-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const k = btn.getAttribute('data-src');
          audioDebugState[k] = audioDebugState[k] > 0 ? 0 : 1;
          const on = audioDebugState[k] > 0;
          const labels = { exh: '排気', int: '吸気', mech: '機械', gear: 'ギア', turbo: 'ターボ' };
          btn.textContent = `${labels[k]}:${on ? 'ON' : 'OFF'}`;
          btn.className = on
            ? 'aud-src-btn px-2 py-0.5 rounded bg-emerald-500/25 text-emerald-300 border border-emerald-400/40'
            : 'aud-src-btn px-2 py-0.5 rounded bg-slate-800 text-slate-500 border border-white/10';
        });
      });
      document.querySelectorAll('.aud-int-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          audioDebugState.intakeRelGain = Number(btn.getAttribute('data-intgain'));
          document.querySelectorAll('.aud-int-btn').forEach((b) => {
            b.className = b === btn
              ? 'aud-int-btn px-2 py-0.5 rounded bg-sky-500/30 text-sky-300 border border-sky-400/50'
              : 'aud-int-btn px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-white/15';
          });
        });
      });
      document.getElementById('btn-verify').addEventListener('click', () => {
        verifyOpen = true;
        perfStats.lastVerifyHudMs = 0;
        verifyModal.classList.remove('hidden');
      });
      document.getElementById('btn-close-verify').addEventListener('click', () => {
        verifyOpen = false;
        verifyModal.classList.add('hidden');
      });

export { updateCamera, updateSmoke, clearAllInputs, verifyOpen, perfStats, verifyUI, countSceneObjects };
