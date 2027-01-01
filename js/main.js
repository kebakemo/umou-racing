import { cullDetails } from "./tracks/details.js";
import "./network/multiplayer.js";
import { GAME_VERSION, reportBootProgress, _bootStartMs } from "./config.js";
import { CAR_PARAMS } from "./physics/tire.js";
import { powerMode, renderer, isMobileLike, scene, timeOfDay, sunOffsetVec, skyUniforms, skyDomeMesh, currentEnvTex, dynCubeRT, dynCubeCam, dynPmrem, dynEnvTex, dynEnvFrame, flowReflUniforms, valleyMistMesh, patchSceneMaterialsForAtmos, camera, showcaseWorldGroup, activeWorld, handleResize, postFxReady, sceneRT, brightRT, blurHRT, blurVRT, postScene, postCamera, postQuad, brightMat, blurMat, compositeMat, eyeAdaptOffset, _postDrawSize, rendererState } from "./graphics/renderer.js";
import { syncDragLoop, resizePostFX, sunLight, SHADOW_RES, d, _sunUp, _sunRight, _sunOrthoUp, _sunFwd } from "./tracks/yard.js";
import { warpToWipCircuit } from "./tracks/wip.js";
import { updateNringChunks, nringAiCars, updateNringRacingLine, updateShutoRacingLine } from "./tracks/nring.js";
import { carRoot, updateSparks, headLightRig } from "./vehicles/factory.js";
import { selectCarEl } from "./vehicles/cad.js";
import { initAudio, updateAmbientPassByAudio } from "./audio/engine.js";
import { settingsPanel, nextTimeOfDay, setTimeOfDay, camFilterMode, setTcsEnabled, pollGamepad, pauseActive, inputState } from "./core/input.js";
import { shutoPoliceWatchMode, shutoPoliceIntroActive, applyShutoPoliceIntroCamera, shutoPoliceUnitPool, releaseAllPoliceVisuals, stepShutoPoliceChase, policeState } from "./ai/police.js";
import { stepRaceTest100 } from "./tracks/raceTest.js";
import { state } from "./core/state.js";
import { stepBaylineTraffic } from "./ai/traffic.js";
import { SHUTO_MAP } from "./tracks/expressway.js";
import { shutoWorldGroup, shutoRoadObj, shutoNodes, shutoQueryHint, shutoState } from "./tracks/shuto.js";
import { stepShutoTraffic } from "./ai/shutoTraffic.js";
import { warpToShuto } from "./tracks/spawn.js";
import { setLoadingState, hideLoadingScreen } from "./tracks/manager.js";
import { builderActive } from "./tracks/custom.js";
import { stepPhysics } from "./physics/player.js";
import { renderPose, prevRenderPose, syncCarVisuals, telemetry } from "./graphics/vehicle.js";
import { updateCourseNavi, updateProximityRadarAndDelta } from "./ui/navigation.js";
import { updateAiPassByAudio, stepNringAiPhysics, stepNringAi } from "./ai/race.js";
import { spectateMode, spectateCarIdx, updateNringRaceAndSpectate, raceState } from "./modes/race.js";
import { updateHUD, spatialWarpPending, updateAudio, hudState } from "./ui/hud.js";
import { menuActive, activeGameMode, selectedMenuCourse, MENU_REGISTRY, syncHudVisibilityForMenu, applyShutoPoliceWatchCamera, handlingStyle, preDriveStage, setTransmissionMode, updatePreDriveStage, carStudioOpen, studioRevHeld, studioBlipHeld, studioPedalFrac, menuState } from "./ui/menu.js";
import { devState } from "./ui/settings.js";
import { updateCamera, updateSmoke, verifyOpen, perfStats, verifyUI, countSceneObjects } from "./graphics/camera.js";
import { FIXED_DT, MAX_STEPS_PER_FRAME, physicsAcc, lastTime, shadowFrameParity, recordTelemetryLogFrame, lastPowerRenderMs, ultraNaviCounter, telemetryState } from "./core/telemetry.js";
import { stepMultiplayer, _simpleFpsEl, _sFpsFrames, _sFpsT0, multiplayerState } from "./network/multiplayer.js";

import { routeGroup, updateR10 } from './tracks/r10/world.js';
function animate(now) {
        requestAnimationFrame(animate);
        if (powerMode !== 'normal') {
          const isIdleView = pauseActive || (menuActive && !carStudioOpen) || (settingsPanel && !settingsPanel.classList.contains('hidden'));
          const minIntervalMs = powerMode === 'ultra' ? (isIdleView ? 66 : 48) : 33;
          if (now - lastPowerRenderMs < minIntervalMs - 1.5) return;
          telemetryState.lastPowerRenderMs = now;
        }
        multiplayerState._sFpsFrames++;
        if (_simpleFpsEl && (now - _sFpsT0) >= 500) {
          const fps = Math.round((_sFpsFrames * 1000) / Math.max(1, now - _sFpsT0));
          _simpleFpsEl.textContent = fps + ' FPS';
          _simpleFpsEl.style.color = fps >= 50 ? '#34d399' : (fps >= 30 ? '#fbbf24' : '#fb7185');
          multiplayerState._sFpsFrames = 0;
          multiplayerState._sFpsT0 = now;
        }
        if (!lastTime) telemetryState.lastTime = now;
        const realDt = Math.max(0.0001, (now - lastTime) / 1000);
        const clampedDt = Math.min(realDt, powerMode === 'ultra' ? 0.09 : 0.05);
        telemetryState.lastTime = now;

        const tPhys0 = verifyOpen ? performance.now() : 0;
        let steps = 0;
        pollGamepad(now);
        if (menuActive && typeof preDriveStage !== 'undefined' && preDriveStage.active) updatePreDriveStage(clampedDt);
        if (menuActive && carStudioOpen) {
          const idleRpm = CAR_PARAMS.idleRpm || 900;
          const redRpm = CAR_PARAMS.redlineRpm || 8200;
          const effPedal = studioRevHeld ? 1.0 : (studioBlipHeld ? 0.52 : studioPedalFrac);
          const targetRpm = effPedal > 0.02
            ? (idleRpm + (redRpm - idleRpm) * Math.pow(effPedal, 0.82) + (effPedal > 0.92 ? Math.sin(now * 0.042) * 130 : 0))
            : idleRpm;
          const rpmRate = effPedal > 0.02 ? (1.8 + effPedal * 2.2) : 2.8;
          const prevBoost = state.boost;
          state.rpm += (targetRpm - state.rpm) * Math.min(1, clampedDt * rpmRate);
          const rpmSpool = THREE.MathUtils.clamp((state.rpm - 2200) / (redRpm - 2200), 0, 1);
          const targetBoost = effPedal > 0.15 ? (-0.35 + ((CAR_PARAMS.maxBoostBar || 1.15) * 0.72 + 0.35) * effPedal * rpmSpool) : -0.62;
          state.boost += (targetBoost - state.boost) * Math.min(1, clampedDt * (effPedal > 0.15 ? 3.5 : 7.5));
          state.throttle = effPedal;
          telemetry.effThrottle = effPedal;
          telemetry.engineLoad = 0.06 + effPedal * 0.86;
          telemetry.manifoldPressureKpa = 101.3 + state.boost * 100;
          telemetry.turboRpm = THREE.MathUtils.clamp(14000 + Math.max(0, state.boost + 0.3) * 85000, 14000, 145000);
          telemetry.bovVentFlow = (effPedal < 0.15 && prevBoost > 0.10) ? Math.min(1, prevBoost * 1.45) : Math.max(0, (telemetry.bovVentFlow || 0) - clampedDt * 3.8);
          telemetry.transRpm = state.rpm;
          telemetry.fuelCut = effPedal > 0.92 && state.rpm > redRpm - 220;
          state.roll = effPedal > 0.2 ? Math.sin(now * 0.025) * 0.008 * effPedal : state.roll * 0.88;
          const rpmPct = THREE.MathUtils.clamp(((state.rpm - idleRpm) / Math.max(1000, redRpm - idleRpm)) * 100, 5, 100);
          const barEl = document.getElementById('studio-rpm-bar');
          const rpmEl = document.getElementById('studio-rpm-val');
          const bstEl = document.getElementById('studio-boost-val');
          if (barEl) barEl.style.width = `${rpmPct.toFixed(1)}%`;
          const _rpmTxt = `${Math.round(state.rpm)} RPM`;
          if (rpmEl && rpmEl.__lastTxt !== _rpmTxt) { rpmEl.__lastTxt = _rpmTxt; rpmEl.textContent = _rpmTxt; }
          const _bstTxt = `${state.boost >= 0 ? '+' : ''}${state.boost.toFixed(2)}b`;
          if (bstEl && bstEl.__lastTxt !== _bstTxt) { bstEl.__lastTxt = _bstTxt; bstEl.textContent = _bstTxt; }
        }
        if (!menuActive && !builderActive && !pauseActive) {
          telemetryState.physicsAcc += clampedDt;
          while (physicsAcc >= FIXED_DT && steps < MAX_STEPS_PER_FRAME) {
            if (!spectateMode && !(typeof shutoPoliceWatchMode !== 'undefined' && shutoPoliceWatchMode)) {
              prevRenderPose.x = state.x; prevRenderPose.y = state.y; prevRenderPose.z = state.z;
              prevRenderPose.yaw = state.yaw; prevRenderPose.pitch = state.pitch; prevRenderPose.roll = state.roll;
              prevRenderPose.roadPitch = state.roadPitch; prevRenderPose.roadRoll = state.roadRoll; prevRenderPose.groundOffPitch = state.groundOffPitch || 0; prevRenderPose.groundOffRoll = state.groundOffRoll || 0;
              prevRenderPose.heave = state.heave || 0;
              prevRenderPose.valid = true;
              stepPhysics(FIXED_DT);
            }
            stepNringAiPhysics(FIXED_DT);
            telemetryState.physicsAcc -= FIXED_DT;
            steps++;
          }
        }
        const discardedMs = (steps >= MAX_STEPS_PER_FRAME) ? (physicsAcc * 1000) : 0;
        if (steps >= MAX_STEPS_PER_FRAME) telemetryState.physicsAcc = 0; // スパイラル防止
        const tPhys1 = verifyOpen ? performance.now() : 0;

        const warpJump = !prevRenderPose.valid || spatialWarpPending || Math.hypot(state.x - prevRenderPose.x, state.z - prevRenderPose.z) > 8.0;
        const rAlpha = warpJump ? 1.0 : THREE.MathUtils.clamp(physicsAcc / FIXED_DT, 0, 1);
        const lerpAng = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
        renderPose.x = THREE.MathUtils.lerp(prevRenderPose.x, state.x, rAlpha);
        renderPose.y = THREE.MathUtils.lerp(prevRenderPose.y, state.y, rAlpha);
        renderPose.z = THREE.MathUtils.lerp(prevRenderPose.z, state.z, rAlpha);
        renderPose.yaw = lerpAng(prevRenderPose.yaw, state.yaw, rAlpha);
        renderPose.pitch = THREE.MathUtils.lerp(prevRenderPose.pitch, state.pitch, rAlpha);
        renderPose.roll = THREE.MathUtils.lerp(prevRenderPose.roll, state.roll, rAlpha);
        renderPose.roadPitch = THREE.MathUtils.lerp(prevRenderPose.roadPitch, state.roadPitch, rAlpha);
        renderPose.roadRoll = THREE.MathUtils.lerp(prevRenderPose.roadRoll, state.roadRoll, rAlpha);
        renderPose.groundOffPitch = THREE.MathUtils.lerp(prevRenderPose.groundOffPitch || 0, state.groundOffPitch || 0, rAlpha);
        renderPose.groundOffRoll = THREE.MathUtils.lerp(prevRenderPose.groundOffRoll || 0, state.groundOffRoll || 0, rAlpha);
        renderPose.heave = THREE.MathUtils.lerp(prevRenderPose.heave, state.heave || 0, rAlpha);

        const simRunning = !menuActive && !builderActive && !pauseActive;
        syncCarVisuals(renderPose);
        updateHUD(now, clampedDt);
        if (simRunning && typeof recordTelemetryLogFrame === 'function') recordTelemetryLogFrame(now, realDt);
        telemetryState.shadowFrameParity = (shadowFrameParity + 1) % 12;
        telemetryState.ultraNaviCounter = (ultraNaviCounter + 1) & 3;
        if (ultraNaviCounter === 0) updateCourseNavi();
        updateAudio();
        updateAiPassByAudio();
        updateAmbientPassByAudio(now);
        if (simRunning) {
          if (powerMode !== 'ultra') updateSmoke(clampedDt);
          updateSparks(clampedDt);
          stepNringAi(clampedDt);
          if (activeWorld === 'bayline' && typeof stepBaylineTraffic === 'function') stepBaylineTraffic(clampedDt);
          if (activeWorld === 'shuto' && typeof stepShutoTraffic === 'function') stepShutoTraffic(clampedDt);
          if (activeWorld === 'shuto' && typeof stepShutoPoliceChase === 'function') stepShutoPoliceChase(clampedDt);
          if (activeWorld === 'test100' && typeof stepRaceTest100 === 'function') stepRaceTest100(clampedDt);
          if (activeWorld !== 'shuto' && typeof releaseAllPoliceVisuals === 'function' && typeof shutoPoliceUnitPool !== 'undefined' && (shutoPoliceUnitPool.some(u => u.inUse) || (typeof shutoPoliceIntroActive !== 'undefined' && shutoPoliceIntroActive))) {
            releaseAllPoliceVisuals();
          }
          updateNringRaceAndSpectate(clampedDt);
        }
        if (typeof stepMultiplayer === 'function') stepMultiplayer(now, clampedDt, simRunning);
        updateNringRacingLine(now, clampedDt);
        updateShutoRacingLine(now, clampedDt);
        updateProximityRadarAndDelta(clampedDt);
        updateCamera(clampedDt);
        syncDragLoop(activeWorld==='docks' && state.dragLoopKm);
        cullDetails(camera);
        if (activeWorld === 'shuto' && typeof shutoPoliceIntroActive !== 'undefined' && shutoPoliceIntroActive && typeof applyShutoPoliceIntroCamera === 'function') applyShutoPoliceIntroCamera(clampedDt);
        if (activeWorld === 'shuto' && typeof shutoPoliceWatchMode !== 'undefined' && shutoPoliceWatchMode && typeof applyShutoPoliceWatchCamera === 'function') applyShutoPoliceWatchCamera(clampedDt);
        if (activeWorld === 'nring' && typeof updateNringChunks === 'function') updateNringChunks(camera.position.x, camera.position.z, false);
        if (activeWorld === 'shuto' && typeof shutoWorldGroup !== 'undefined') {
          if (typeof shutoRoadObj !== 'undefined' && shutoRoadObj && shutoRoadObj.group && shutoRoadObj.group.userData && typeof shutoRoadObj.group.userData.updateChunks === 'function') shutoRoadObj.group.userData.updateChunks(camera.position.x, camera.position.z, false);
          if (shutoWorldGroup.userData.seaMesh) {
            const sx = Math.round(camera.position.x / 120) * 120;
            const sz = Math.round(camera.position.z / 120) * 120;
            shutoWorldGroup.userData.seaMesh.position.set(sx, -1.2, sz);
          }
          const inTunNow = !!(typeof shutoQueryHint !== 'undefined' && shutoQueryHint && shutoQueryHint.inTunnel);
          if (inTunNow) {
            const maxCamY = (shutoQueryHint.yc !== undefined ? shutoQueryHint.yc : state.y) + 5.1;
            if (camera.position.y > maxCamY) camera.position.y = maxCamY;
          }
          if (typeof headLightRig !== 'undefined' && timeOfDay !== 'night') {
            for (const sp of headLightRig.spots) { sp.intensity = inTunNow ? 4.8 : 0.0; sp.visible = true; }
            for (const cn of headLightRig.cones) cn.visible = inTunNow;
            for (const fl of (headLightRig.flares || [])) fl.visible = inTunNow;
            if (headLightRig.groundPool) headLightRig.groundPool.visible = inTunNow;
          }
        }
        skyUniforms.uTime.value = now * 0.001;
        skyDomeMesh.position.copy(camera.position);
        if (activeWorld === 'r10') updateR10(camera,scene,now,timeOfDay);
        else routeGroup.visible = false;
        if (powerMode !== 'ultra') {
          valleyMistMesh.position.set(camera.position.x, renderPose.y - 6.0, camera.position.z);
        }
        if (renderer.shadowMap.enabled) {
          const texelStep = (d * 2) / SHADOW_RES;
          _sunFwd.copy(sunOffsetVec).normalize();
          _sunRight.crossVectors(_sunUp, _sunFwd).normalize();
          _sunOrthoUp.crossVectors(_sunFwd, _sunRight).normalize();
          const _shFocus = (spectateMode && activeWorld === 'nring' && nringAiCars.length > 0)
            ? (nringAiCars.filter(a => a.active)[spectateCarIdx % Math.max(1, nringAiCars.filter(a => a.active).length)]?.root.position || renderPose)
            : renderPose;
          const _shYaw = (_shFocus === renderPose) ? (renderPose.yaw || 0) : 0;
          const _shFx = _shFocus.x + Math.sin(_shYaw) * 28.0;
          const _shFy = _shFocus.y;
          const _shFz = _shFocus.z + Math.cos(_shYaw) * 28.0;
          const uCoord = _shFx * _sunRight.x + _shFy * _sunRight.y + _shFz * _sunRight.z;
          const vCoord = _shFx * _sunOrthoUp.x + _shFy * _sunOrthoUp.y + _shFz * _sunOrthoUp.z;
          const wCoord = _shFx * _sunFwd.x + _shFy * _sunFwd.y + _shFz * _sunFwd.z;
          const uSnap = Math.round(uCoord / texelStep) * texelStep;
          const vSnap = Math.round(vCoord / texelStep) * texelStep;
          const snapX = _sunRight.x * uSnap + _sunOrthoUp.x * vSnap + _sunFwd.x * wCoord;
          const snapY = _sunRight.y * uSnap + _sunOrthoUp.y * vSnap + _sunFwd.y * wCoord;
          const snapZ = _sunRight.z * uSnap + _sunOrthoUp.z * vSnap + _sunFwd.z * wCoord;
          sunLight.target.position.set(snapX, snapY, snapZ);
          sunLight.position.set(snapX + sunOffsetVec.x, snapY + sunOffsetVec.y, snapZ + sunOffsetVec.z);
          if (!(menuActive && !carStudioOpen) || shadowFrameParity === 0) renderer.shadowMap.needsUpdate = true;
        }
        const skipUltraCoverRender = (powerMode === 'ultra') && (pauseActive || (settingsPanel && !settingsPanel.classList.contains('hidden')));
        if (typeof flowReflUniforms !== 'undefined') {
          const inShowroom = !!(typeof showcaseWorldGroup !== 'undefined' && showcaseWorldGroup.visible);
          flowReflUniforms.uFlowActive.value = (!inShowroom && simRunning) ? 1.0 : 0.0;
          flowReflUniforms.uFlowNight.value = (typeof timeOfDay !== 'undefined' && timeOfDay === 'night') ? 1.0 : ((typeof timeOfDay !== 'undefined' && timeOfDay === 'dusk') ? 0.55 : 0.0);
          if (!inShowroom && simRunning && !pauseActive) {
            flowReflUniforms.uFlowDist.value = (flowReflUniforms.uFlowDist.value + state.speed * Math.min(realDt, 0.05)) % 2000.0;
          }
          const fy = renderPose.yaw;
          flowReflUniforms.uFlowCarFwd.value.set(Math.sin(fy), Math.cos(fy));
          flowReflUniforms.uFlowCarRight.value.set(Math.cos(fy), -Math.sin(fy));
        }
        // Keep crisp rebuildEnvMap(currentEnvTex) intact instead of overwriting with blurry 64x64 dynCubeCam every 60 frames
        if (false && !skipUltraCoverRender && dynCubeCam && dynCubeRT && dynPmrem && powerMode === 'normal' && !showcaseWorldGroup.visible && simRunning) {
          const envMod = Math.abs(state.speed) < 1.5 && dynEnvTex ? (isMobileLike ? 240 : 160) : (isMobileLike ? 60 : 30);
          rendererState.dynEnvFrame = (dynEnvFrame + 1) % envMod;
          if (dynEnvFrame === 0) {
            try {
              const prevCarVis = carGroup.visible;
              const prevShadEn = renderer.shadowMap.enabled;
              const prevTone = renderer.toneMapping;
              carGroup.visible = false;
              renderer.shadowMap.enabled = false;
              renderer.toneMapping = THREE.NoToneMapping;
              dynCubeCam.position.set(renderPose.x, renderPose.y + 0.95, renderPose.z);
              dynCubeCam.update(renderer, scene);
              renderer.toneMapping = prevTone;
              renderer.shadowMap.enabled = prevShadEn;
              carGroup.visible = prevCarVis;
              renderer.setRenderTarget(null);
              const nextDynEnv = dynPmrem.fromCubemap(dynCubeRT.texture).texture;
              if (dynEnvTex && dynEnvTex !== currentEnvTex) dynEnvTex.dispose();
              rendererState.dynEnvTex = nextDynEnv;
              scene.environment = dynEnvTex;
            } catch (e) { console.warn('DynCubeCam update skipped:', e); }
          }
        } else if (showcaseWorldGroup.visible && currentEnvTex && scene.environment !== currentEnvTex) {
          scene.environment = currentEnvTex;
        }
        let mainCalls = 0, mainTris = 0;
        if (!skipUltraCoverRender) {
          const inTunAdapt = (activeWorld === 'shuto' && typeof shutoQueryHint !== 'undefined' && shutoQueryHint && shutoQueryHint.inTunnel && simRunning && !showcaseWorldGroup.visible);
          const targetAdapt = inTunAdapt ? (timeOfDay === 'night' ? 0.18 : 0.26) : 0.0;
          const adaptRate = inTunAdapt ? 1.45 : 2.35;
          rendererState.eyeAdaptOffset += (targetAdapt - eyeAdaptOffset) * Math.min(1, clampedDt * adaptRate);
          const needMobileBloom = (timeOfDay === 'night' || timeOfDay === 'dusk') || (typeof showcaseWorldGroup !== 'undefined' && showcaseWorldGroup.visible) || inTunAdapt || Math.abs(eyeAdaptOffset) > 0.02;
          if (isMobileLike && window.__fxSpeedBlurEnabled === undefined) window.__fxSpeedBlurEnabled = false;
          const needMobilePostFx = needMobileBloom || (window.__fxSpeedBlurEnabled !== false);
          const usePostFx = postFxReady && powerMode === 'normal' && !(isMobileLike && menuActive && !carStudioOpen) && (!isMobileLike || needMobilePostFx) && sceneRT && brightRT && blurHRT && blurVRT && postQuad;
          if (usePostFx) {
            renderer.getDrawingBufferSize(_postDrawSize);
            const expW = Math.max(2, Math.floor(_postDrawSize.x));
            const expH = Math.max(2, Math.floor(_postDrawSize.y));
            if (sceneRT.width !== expW || sceneRT.height !== expH) resizePostFX();
            compositeMat.uniforms.uTexelSize.value.set(1.0 / sceneRT.width, 1.0 / sceneRT.height);
            renderer.setRenderTarget(sceneRT);
            renderer.setScissorTest(false);
            renderer.clear(true, true, true);
            renderer.render(scene, camera);
            mainCalls = renderer.info.render.calls;
            mainTris = renderer.info.render.triangles;

            const runBloom = !isMobileLike || needMobileBloom;
            if (runBloom) {
              // Bright-pass (1/4 or 1/6 res)
              brightMat.uniforms.tDiffuse.value = sceneRT.texture;
              postQuad.material = brightMat;
              renderer.setRenderTarget(brightRT);
              renderer.clear(true, false, false);
              renderer.render(postScene, postCamera);

              // Separable Gaussian Blur H & V
              blurMat.uniforms.tDiffuse.value = brightRT.texture;
              blurMat.uniforms.uTexelDir.value.set(1.35 / brightRT.width, 0.0);
              postQuad.material = blurMat;
              renderer.setRenderTarget(blurHRT);
              renderer.clear(true, false, false);
              renderer.render(postScene, postCamera);

              blurMat.uniforms.tDiffuse.value = blurHRT.texture;
              blurMat.uniforms.uTexelDir.value.set(0.0, 1.35 / brightRT.height);
              renderer.setRenderTarget(blurVRT);
              renderer.clear(true, false, false);
              renderer.render(postScene, postCamera);
            }

            // Final Composite: HDR Bloom + Tunnel Eye Adaptation + Lightweight Velocity/Turn Motion Blur + ACES
            const blurOn = (window.__fxSpeedBlurEnabled !== false) && simRunning && !showcaseWorldGroup.visible;
            const spdNorm = blurOn ? THREE.MathUtils.clamp(((telemetry.kmh || 0) - 75) / 205, 0, 1) : 0;
            let turnBlurTarget = 0;
            if (blurOn && !warpJump) {
              const _bDir = animate._camDir || (animate._camDir = new THREE.Vector3());
              camera.getWorldDirection(_bDir);
              const curCamYaw = Math.atan2(_bDir.x, _bDir.z);
              if (animate._prevCamYaw !== undefined) {
                const dYaw = Math.atan2(Math.sin(curCamYaw - animate._prevCamYaw), Math.cos(curCamYaw - animate._prevCamYaw));
                const yawRate = dYaw / Math.max(0.008, realDt);
                turnBlurTarget = THREE.MathUtils.clamp(yawRate * 0.0045, -0.011, 0.011);
              }
              animate._prevCamYaw = curCamYaw;
            } else {
              animate._prevCamYaw = undefined;
            }
            animate._turnBlurSmoothed = (animate._turnBlurSmoothed || 0) + (turnBlurTarget - (animate._turnBlurSmoothed || 0)) * Math.min(1, clampedDt * 10.0);
            compositeMat.uniforms.tDiffuse.value = sceneRT.texture;
            compositeMat.uniforms.tBloom.value = blurVRT.texture;
            compositeMat.uniforms.uExposure.value = Math.max(0.65, (renderer.toneMappingExposure || 1.0) + eyeAdaptOffset);
            compositeMat.uniforms.uBloomStrength.value = runBloom ? ((timeOfDay === 'night' || inTunAdapt) ? 0.52 : (timeOfDay === 'dusk' ? 0.44 : 0.34)) : 0.0;
            compositeMat.uniforms.uSkipFxaa.value = (isMobileLike && !runBloom) ? 1.0 : 0.0;
            compositeMat.uniforms.uSpeedBlur.value = blurOn ? (spdNorm * spdNorm * 0.017) : 0.0;
            compositeMat.uniforms.uTurnBlur.value = blurOn ? animate._turnBlurSmoothed : 0.0;
            compositeMat.uniforms.uTime.value = now * 0.001;
            const isWangan = camFilterMode === 'wangan';
            const isGradeOff = camFilterMode === 'off';
            const isNightNow = timeOfDay === 'night' || inTunAdapt;
            const inStudioNow = showcaseWorldGroup.visible;
            const tintScale = inStudioNow ? 0.30 : 1.0;
            const gradeLerp = Math.min(1, clampedDt * 6.0);
            const targetGradeMix = isGradeOff ? 0.0 : 1.0;
            const targetContrast = isGradeOff ? 0.0 : (isWangan ? (isNightNow ? 0.32 : 0.28) : (isNightNow ? 0.24 : 0.20));
            const targetSat = isGradeOff ? 1.0 : (isWangan ? (isNightNow ? 1.14 : 1.10) : (isNightNow ? 1.04 : 1.06));
            const targetVig = (isGradeOff || window.__fxVignetteEnabled === false) ? 0.0 : (inStudioNow ? 0.10 : (isWangan ? 0.28 : 0.16));
            const targetGrain = (isGradeOff || window.__fxGrainEnabled === false) ? 0.0 : (inStudioNow ? 0.0 : (isWangan ? 0.013 : 0.006));
            compositeMat.uniforms.uGradeMix.value += (targetGradeMix - compositeMat.uniforms.uGradeMix.value) * gradeLerp;
            compositeMat.uniforms.uContrast.value += (targetContrast - compositeMat.uniforms.uContrast.value) * gradeLerp;
            compositeMat.uniforms.uSaturation.value += (targetSat - compositeMat.uniforms.uSaturation.value) * gradeLerp;
            compositeMat.uniforms.uVignette.value += (targetVig - compositeMat.uniforms.uVignette.value) * gradeLerp;
            compositeMat.uniforms.uGrain.value += (targetGrain - compositeMat.uniforms.uGrain.value) * gradeLerp;
            if (isWangan) {
              const sR = (isNightNow ? -0.032 : -0.024) * tintScale;
              const sG = (isNightNow ? 0.006 : 0.008) * tintScale;
              const sB = (isNightNow ? 0.042 : 0.030) * tintScale;
              const mR = (isNightNow ? -0.006 : 0.004) * tintScale;
              const mG = (isNightNow ? 0.002 : 0.000) * tintScale;
              const mB = (isNightNow ? 0.010 : -0.006) * tintScale;
              const hR = (isNightNow ? 0.052 : 0.040) * tintScale;
              const hG = (isNightNow ? 0.018 : 0.015) * tintScale;
              const hB = (isNightNow ? -0.034 : -0.026) * tintScale;
              compositeMat.uniforms.uShadowTint.value.set(
                THREE.MathUtils.lerp(compositeMat.uniforms.uShadowTint.value.x, sR, gradeLerp),
                THREE.MathUtils.lerp(compositeMat.uniforms.uShadowTint.value.y, sG, gradeLerp),
                THREE.MathUtils.lerp(compositeMat.uniforms.uShadowTint.value.z, sB, gradeLerp)
              );
              compositeMat.uniforms.uMidTint.value.set(
                THREE.MathUtils.lerp(compositeMat.uniforms.uMidTint.value.x, mR, gradeLerp),
                THREE.MathUtils.lerp(compositeMat.uniforms.uMidTint.value.y, mG, gradeLerp),
                THREE.MathUtils.lerp(compositeMat.uniforms.uMidTint.value.z, mB, gradeLerp)
              );
              compositeMat.uniforms.uHighlightTint.value.set(
                THREE.MathUtils.lerp(compositeMat.uniforms.uHighlightTint.value.x, hR, gradeLerp),
                THREE.MathUtils.lerp(compositeMat.uniforms.uHighlightTint.value.y, hG, gradeLerp),
                THREE.MathUtils.lerp(compositeMat.uniforms.uHighlightTint.value.z, hB, gradeLerp)
              );
            } else {
              const sR = (isNightNow ? -0.012 : -0.008) * tintScale;
              const sG = (isNightNow ? -0.006 : -0.004) * tintScale;
              const sB = (isNightNow ? 0.010 : 0.006) * tintScale;
              const hR = (isNightNow ? 0.016 : 0.012) * tintScale;
              const hG = (isNightNow ? 0.009 : 0.006) * tintScale;
              const hB = (isNightNow ? -0.005 : -0.006) * tintScale;
              compositeMat.uniforms.uShadowTint.value.set(
                THREE.MathUtils.lerp(compositeMat.uniforms.uShadowTint.value.x, sR, gradeLerp),
                THREE.MathUtils.lerp(compositeMat.uniforms.uShadowTint.value.y, sG, gradeLerp),
                THREE.MathUtils.lerp(compositeMat.uniforms.uShadowTint.value.z, sB, gradeLerp)
              );
              compositeMat.uniforms.uMidTint.value.set(
                THREE.MathUtils.lerp(compositeMat.uniforms.uMidTint.value.x, 0.0, gradeLerp),
                THREE.MathUtils.lerp(compositeMat.uniforms.uMidTint.value.y, 0.0, gradeLerp),
                THREE.MathUtils.lerp(compositeMat.uniforms.uMidTint.value.z, 0.0, gradeLerp)
              );
              compositeMat.uniforms.uHighlightTint.value.set(
                THREE.MathUtils.lerp(compositeMat.uniforms.uHighlightTint.value.x, hR, gradeLerp),
                THREE.MathUtils.lerp(compositeMat.uniforms.uHighlightTint.value.y, hG, gradeLerp),
                THREE.MathUtils.lerp(compositeMat.uniforms.uHighlightTint.value.z, hB, gradeLerp)
              );
            }
            postQuad.material = compositeMat;
            renderer.setRenderTarget(null);
            renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
            renderer.clear(true, true, false);
            renderer.render(postScene, postCamera);
          } else {
            renderer.setRenderTarget(null);
            renderer.setScissorTest(false);
            renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
            renderer.clear();
            renderer.render(scene, camera);
            mainCalls = renderer.info.render.calls;
            mainTris = renderer.info.render.triangles;
          }
        }

        let pipCalls = 0, pipTris = 0;
        if (!skipUltraCoverRender && (document.body.classList.contains('hud-non-touch') || document.body.classList.contains('tablet-ui')) && !menuActive && powerMode !== 'ultra' && !window.__mirrorCollapsed) {
          try {
            const vpEl = document.getElementById('rearview-mirror-viewport');
            if (vpEl && typeof THREE.WebGLRenderTarget === 'function' && typeof THREE.ShaderMaterial === 'function') {
              const rect = vpEl.getBoundingClientRect();
              if (rect.width > 40 && rect.height > 20) {
                if (!window.__mirrorSys) {
                  const mRt = new THREE.WebGLRenderTarget(480, 132, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
                  const mCam = new THREE.PerspectiveCamera(46, rect.width / rect.height, 0.4, 720);
                  const mMat = new THREE.ShaderMaterial({
                    uniforms: {
                      tMirror: { value: mRt.texture },
                      uExposure: { value: 1.0 }
                    },
                    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
                    fragmentShader: `
                      uniform sampler2D tMirror;
                      uniform float uExposure;
                      varying vec2 vUv;
                      void main(){
                        vec2 uv = vec2(1.0 - vUv.x, vUv.y);
                        vec3 col = texture2D(tMirror, uv).rgb * uExposure;
                        col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
                        col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
                        float dx = (vUv.x - 0.5) * 1.9;
                        float dy = (vUv.y - 0.5) * 1.9;
                        float vig = 1.0 - smoothstep(0.55, 1.25, sqrt(dx * dx + dy * dy)) * 0.24;
                        gl_FragColor = vec4(col * vig, 1.0);
                      }
                    `,
                    depthTest: false,
                    depthWrite: false
                  });
                  const mScene = new THREE.Scene();
                  const mOrtho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
                  const mQuad = new THREE.Mesh(new THREE.PlaneBufferGeometry(2, 2), mMat);
                  mQuad.frustumCulled = false;
                  mScene.add(mQuad);
                  window.__mirrorSys = { rt: mRt, cam: mCam, mat: mMat, scene: mScene, ortho: mOrtho, frame: 0 };
                }
                const ms = window.__mirrorSys;
                const mirInterval = isMobileLike ? 3 : 2;
                const doMirRender = (ms.frame % mirInterval) === 0;
                ms.frame++;
                if (doMirRender) {
                  ms.cam.aspect = rect.width / rect.height;
                  ms.cam.updateProjectionMatrix();
                  const fx = Math.sin(state.yaw);
                  const fz = Math.cos(state.yaw);
                  const mBaseY = (typeof carRoot !== 'undefined' && carRoot) ? carRoot.position.y : state.y;
                  const mBaseX = (typeof carRoot !== 'undefined' && carRoot) ? carRoot.position.x : state.x;
                  const mBaseZ = (typeof carRoot !== 'undefined' && carRoot) ? carRoot.position.z : state.z;
                  ms.cam.position.set(mBaseX - fx * 0.65, mBaseY + 1.56, mBaseZ - fz * 0.65);
                  ms.cam.lookAt(mBaseX - fx * 45.0, mBaseY + 1.35, mBaseZ - fz * 45.0);
                  ms.mat.uniforms.uExposure.value = Math.max(0.85, (renderer.toneMappingExposure || 1.0) + (typeof eyeAdaptOffset !== 'undefined' ? eyeAdaptOffset : 0));

                  const prevCarVisMir = (typeof carRoot !== 'undefined' && carRoot) ? carRoot.visible : true;
                  if (typeof carRoot !== 'undefined' && carRoot) carRoot.visible = false;
                  renderer.setRenderTarget(ms.rt);
                  renderer.setScissorTest(false);
                  renderer.clear(true, true, true);
                  renderer.render(scene, ms.cam);
                  if (typeof carRoot !== 'undefined' && carRoot) carRoot.visible = prevCarVisMir;
                }

                const cRect = renderer.domElement.getBoundingClientRect();
                const vx = Math.round(rect.left - cRect.left);
                const vy = Math.round(cRect.bottom - rect.bottom);
                const vw = Math.max(1, Math.round(rect.width));
                const vh = Math.max(1, Math.round(rect.height));
                const prevAutoClear = renderer.autoClear;
                renderer.autoClear = false;
                renderer.setRenderTarget(null);
                renderer.setScissorTest(true);
                renderer.setViewport(vx, vy, vw, vh);
                renderer.setScissor(vx, vy, vw, vh);
                renderer.render(ms.scene, ms.ortho);
                renderer.setScissorTest(false);
                renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
                renderer.autoClear = prevAutoClear;
              }
            }
          } catch (_mirErr) {}
        }

        if (verifyOpen) {
          const tEnd = performance.now();
          const realFtMs = realDt * 1000;
          perfStats.ftSamples.push(realFtMs);
          if (perfStats.ftSamples.length > 120) perfStats.ftSamples.shift();
          if (now - perfStats.lastVerifyHudMs >= 200) {
            perfStats.lastVerifyHudMs = now;
            const sorted = perfStats.ftSamples.slice().sort((a, b) => b - a);
            const avgFt = sorted.reduce((a, b) => a + b, 0) / sorted.length;
            const low1Ft = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.01))] || avgFt;
            if (verifyUI.fps) verifyUI.fps.textContent = Math.round(1000 / Math.max(1, realFtMs));
            if (verifyUI.avgFps) verifyUI.avgFps.textContent = Math.round(1000 / Math.max(1, avgFt));
            if (verifyUI.lowFps) verifyUI.lowFps.textContent = Math.round(1000 / Math.max(1, low1Ft));
            if (verifyUI.ft) verifyUI.ft.textContent = realFtMs.toFixed(1);
            if (verifyUI.pt) verifyUI.pt.textContent = (tPhys1 - tPhys0).toFixed(2);
            if (verifyUI.rt) verifyUI.rt.textContent = (tEnd - tPhys1).toFixed(2);
            if (verifyUI.dc) verifyUI.dc.textContent = mainCalls + pipCalls;
            if (verifyUI.tris) verifyUI.tris.textContent = mainTris + pipTris;
            if (verifyUI.objs) verifyUI.objs.textContent = countSceneObjects(scene);
            if (verifyUI.steps) verifyUI.steps.textContent = steps;
            if (verifyUI.disc) verifyUI.disc.textContent = discardedMs.toFixed(1);
            if (verifyUI.telLive) {
              verifyUI.telLive.textContent =
                `Spd:${telemetry.kmh.toFixed(1)}km/h | Slip:${telemetry.bodySlipDeg.toFixed(1)}° | Eng:${Math.round(telemetry.engineTorque)}Nm (${telemetry.powerKw.toFixed(1)}kW) | ` +
                `FL[${Math.round(telemetry.Fz[0])}N, Fx:${Math.round(telemetry.FLon[0])}, Fy:${Math.round(telemetry.FLat[0])}, α:${telemetry.alphaDeg[0].toFixed(1)}°, κ:${telemetry.kappa[0].toFixed(2)}] ` +
                `RL[${Math.round(telemetry.Fz[2])}N, Fx:${Math.round(telemetry.FLon[2])}, Fy:${Math.round(telemetry.FLat[2])}, α:${telemetry.alphaDeg[2].toFixed(1)}°, κ:${telemetry.kappa[2].toFixed(2)}]`;
            }
          }
        }
      }

      patchSceneMaterialsForAtmos(scene);
      function toggleGameFullscreen() {
        const el = document.documentElement;
        const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
        if (!fsEl) {
          const req = el.requestFullscreen || el.webkitRequestFullscreen;
          if (req) Promise.resolve(req.call(el)).catch(() => {});
        } else {
          const ex = document.exitFullscreen || document.webkitExitFullscreen;
          if (ex) Promise.resolve(ex.call(document)).catch(() => {});
        }
      }
      document.getElementById('btn-menu-fullscreen')?.addEventListener('click', toggleGameFullscreen);
      document.getElementById('btn-pause-fullscreen')?.addEventListener('click', toggleGameFullscreen);
      if (typeof ResizeObserver !== 'undefined') {
        try { new ResizeObserver(() => handleResize()).observe(document.documentElement); } catch (e) {}
      }

      async function finishInitialLoad() {
        handleResize();
        try {
          const qp = new URLSearchParams(window.location.search || '');
          if (qp.get('embed') === '1' || qp.get('gameonly') === '1') {
            document.getElementById('btn-menu-credit')?.classList.add('hidden');
          }
          if (qp.get('play') === '1') {
            const cid = qp.get('course') || 'docks';
            const course = MENU_REGISTRY.courses[cid] || MENU_REGISTRY.courses.docks;
            menuState.activeGameMode = cid === 'nring' ? 'timeattack' : cid === 'r10' ? 'drive' : 'drift';
            menuState.selectedMenuCourse = cid;
            menuState.menuActive = false;
            if (cid === 'r10') await course.warp(qp.get('spawn') || 'kajiki');
            else course.warp();
            syncHudVisibilityForMenu();
          }
        } catch (e) {}
        reportBootProgress(92, 'シェーダー事前コンパイル・最終チェック中...', 'コース・オーディオ・レンダラー準備完了', 'STEP 09/10');
        const _bootMs = Math.round(performance.now() - _bootStartMs);
        window.__lastLoadTiming = { world: 'boot', totalMs: _bootMs };
        setLoadingState(100, `起動完了 (${_bootMs}ms)`, `UMOU Racing ${GAME_VERSION}`, `初期構築: ${_bootMs}ms`, 'STEP 10/10');
        requestAnimationFrame((t) => {
          animate(t);
          setTimeout(hideLoadingScreen, 40);
        });
      }
      // ---- WIP Original Circuit (4-tap bottom-right of Main Menu) ----
      (function initWipCircuitTrigger() {
        const z = document.getElementById('wip-menu-tap-zone');
        if (!z) return;
        let taps = [];
        z.addEventListener('click', (e) => {
          e.stopPropagation();
          const now = Date.now();
          taps = taps.filter(t => now - t < 1800);
          taps.push(now);
          if (taps.length >= 4) {
            taps = [];
            try {
              if (selectCarEl) {
                selectCarEl.value = 'r33';
                selectCarEl.dispatchEvent(new Event('change'));
              }
            } catch (_) {}
            menuState.handlingStyle = 'grip';
            if (typeof setTransmissionMode === 'function') setTransmissionMode(false);
            if (typeof setTcsEnabled === 'function') setTcsEnabled(true);
            menuState.activeGameMode = 'timeattack';
            menuState.menuActive = false;
            try { initAudio(); } catch (_) {}
            if (typeof setTimeOfDay === 'function') setTimeOfDay('day');
            syncHudVisibilityForMenu();
            warpToWipCircuit();
          }
        });
      })();

      // ---- Developer Mode (4-tap bottom-left of Main Menu on non-mobile) ----
      (function initDevMode() {
        const tapZone = document.getElementById('dev-menu-tap-zone');
        const panel = document.getElementById('dev-mode-panel');
        const logBox = document.getElementById('dev-console-log');
        const cmdInput = document.getElementById('dev-console-input');
        const readoutEl = document.getElementById('dev-stat-readout');
        let tapTimes = [];

        function appendDevLog(kind, args) {
          if (!logBox) return;
          const row = document.createElement('div');
          const col = kind === 'error' ? 'text-rose-400' : (kind === 'warn' ? 'text-amber-300' : 'text-emerald-200');
          row.className = col;
          const msg = Array.from(args).map(a => {
            if (typeof a === 'object' && a !== null) { try { return JSON.stringify(a); } catch { return String(a); } }
            return String(a);
          }).join(' ');
          row.textContent = `[${kind.toUpperCase()}] ${msg.slice(0, 220)}`;
          logBox.appendChild(row);
          while (logBox.children.length > 80) logBox.removeChild(logBox.firstChild);
          logBox.scrollTop = logBox.scrollHeight;
        }
        const origLog = console.log, origWarn = console.warn, origErr = console.error;
        console.log = (...a) => { origLog.apply(console, a); appendDevLog('log', a); };
        console.warn = (...a) => { origWarn.apply(console, a); appendDevLog('warn', a); };
        console.error = (...a) => { origErr.apply(console, a); appendDevLog('error', a); };

        const isDevParamEnabled = new URLSearchParams(location.search).has('dev');
        if (tapZone && panel && isDevParamEnabled) {
          tapZone.addEventListener('click', () => {
            if (document.body.classList.contains('mobile-ui')) return;
            const now = performance.now();
            tapTimes = tapTimes.filter(t => now - t < 1800);
            tapTimes.push(now);
            if (tapTimes.length >= 4) {
              tapTimes = [];
              devState.unlocked = true;
              panel.classList.remove('hidden');
              console.log(`Developer Mode Unlocked! (${GAME_VERSION})`);
            }
          });
        }

        document.getElementById('btn-dev-close')?.addEventListener('click', () => panel?.classList.add('hidden'));
        document.getElementById('btn-dev-clear-log')?.addEventListener('click', () => { if (logBox) logBox.innerHTML = ''; });

        const btnFly = document.getElementById('btn-dev-freefly');
        btnFly?.addEventListener('click', () => {
          devState.freeFly = !devState.freeFly;
          if (devState.freeFly) {
            if (menuActive) {
              menuState.menuActive = false;
              if (typeof preDriveStage !== 'undefined') preDriveStage.active = false;
              warpToShuto();
              syncHudVisibilityForMenu();
            }
            devState.camPos.copy(camera.position);
          }
          btnFly.textContent = `🕊️ 自由飛行: ${devState.freeFly ? 'ON' : 'OFF'}`;
          btnFly.classList.toggle('border-sky-400', devState.freeFly);
        });

        function rebuildDevColliders() {
          if (devState.colGroup) { scene.remove(devState.colGroup); devState.colGroup = null; }
          if (!devState.showColliders) return;
          const cg = new THREE.Group();
          devState.colGroup = cg;
          if (typeof shutoRoadObj !== 'undefined' && shutoRoadObj && shutoRoadObj.nodes) {
            const wallPts = [];
            Object.values(shutoRoadObj.nodes).forEach(arr => {
              for (let i = 0; i < arr.length - 1; i++) {
                const a = arr[i], b = arr[i + 1];
                if (a.wallL && b.wallL) wallPts.push(a.x - a.nx * a.w * 0.5, a.y + 1.4, a.z - a.nz * a.w * 0.5, b.x - b.nx * b.w * 0.5, b.y + 1.4, b.z - b.nz * b.w * 0.5);
                if (a.wallR && b.wallR) wallPts.push(a.x + a.nx * a.w * 0.5, a.y + 1.4, a.z + a.nz * a.w * 0.5, b.x + b.nx * b.w * 0.5, b.y + 1.4, b.z + b.nz * b.w * 0.5);
              }
            });
            const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wallPts, 3));
            cg.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0xef4444 })));
          }
          if (typeof SHUTO_MAP !== 'undefined') {
            const cylMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true });
            (SHUTO_MAP._extraColliders || []).forEach(ec => {
              const _dr = ec.r + (ec.pad !== undefined ? ec.pad : 0.62);
              const m = new THREE.Mesh(new THREE.CylinderGeometry(_dr, _dr, ec.h || 4, 10), cylMat);
              m.position.set(ec.x, ec.y + (ec.h || 4) * 0.5, ec.z);
              cg.add(m);
            });
            const boxMat = new THREE.MeshBasicMaterial({ color: 0xe879f9, wireframe: true });
            (SHUTO_MAP.facilities || []).forEach(f => {
              const m = new THREE.Mesh(new THREE.BoxGeometry(f.wid + 1.9, f.h, f.len + 3.3), boxMat);
              m.position.set(f.x, (f.y || 3.5) + f.h * 0.5, f.z); m.rotation.y = f.yaw;
              cg.add(m);
            });
            const carParkMat = new THREE.MeshBasicMaterial({ color: 0xf97316, wireframe: true });
            (SHUTO_MAP._extraBoxColliders || []).forEach(b => {
              const m = new THREE.Mesh(new THREE.BoxGeometry(b.hw * 2, 1.8, b.hl * 2), carParkMat);
              m.position.set(b.x, (b.y || 3.5) + 0.9, b.z); m.rotation.y = b.yaw;
              cg.add(m);
            });
          }
          // Live Player Car OBB wireframe
          const pBox = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.4, 4.6), new THREE.MeshBasicMaterial({ color: 0xfacc15, wireframe: true }));
          devState.carBoxMesh = pBox;
          cg.add(pBox);
          scene.add(cg);
        }

        const btnCol = document.getElementById('btn-dev-colliders');
        btnCol?.addEventListener('click', () => {
          devState.showColliders = !devState.showColliders;
          rebuildDevColliders();
          btnCol.textContent = `📦 当たり判定: ${devState.showColliders ? 'ON' : 'OFF'}`;
          btnCol.classList.toggle('border-amber-400', devState.showColliders);
        });

        document.getElementById('btn-dev-tp-car')?.addEventListener('click', () => {
          state.x = devState.camPos.x; state.z = devState.camPos.z; state.y = devState.camPos.y;
          state.vx = 0; state.vz = 0; state.yaw = devState.yaw + Math.PI;
          shutoState.shutoQueryHint = null;
          console.log('Teleported car to', Math.round(state.x), Math.round(state.y), Math.round(state.z));
        });

        document.getElementById('btn-dev-shuto')?.addEventListener('click', () => {
          menuState.menuActive = false;
          if (typeof preDriveStage !== 'undefined') preDriveStage.active = false;
          warpToShuto();
          syncHudVisibilityForMenu();
          if (devState.showColliders) rebuildDevColliders();
        });

        const flySlider = document.getElementById('dev-fly-speed');
        const flyVal = document.getElementById('dev-fly-speed-val');
        flySlider?.addEventListener('input', () => {
          devState.flySpeed = Number(flySlider.value) || 65;
          if (flyVal) flyVal.textContent = `${devState.flySpeed}m/s`;
        });

        panel?.querySelectorAll('[data-dev-warp]').forEach(wb => {
          wb.addEventListener('click', () => {
            const loc = wb.getAttribute('data-dev-warp');
            if (loc === 'night') { if (typeof setTimeOfDay === 'function') setTimeOfDay(nextTimeOfDay(timeOfDay)); return; }
            if (activeWorld !== 'shuto') {
              menuState.menuActive = false;
              if (typeof preDriveStage !== 'undefined') preDriveStage.active = false;
              warpToShuto(); syncHudVisibilityForMenu();
            }
            const setPos = (nd, lat = 0) => {
              if (!nd) return;
              if (devState.freeFly) devState.camPos.set(nd.x + nd.nx * lat, nd.y + 16, nd.z + nd.nz * lat);
              else { state.x = nd.x + nd.nx * lat; state.z = nd.z + nd.nz * lat; state.y = nd.y; state.vx = 0; state.vz = 0; state.yaw = Math.atan2(nd.tx, nd.tz); shutoState.shutoQueryHint = null; }
            };
            if (loc === 'pa') setPos(shutoRoadObj?.nodes?.pa?.[210], -17.5);
            if (loc === 'jct') setPos(shutoNodes?.[5320], -3.5);
            if (loc === 'tsubasa') setPos(shutoRoadObj?.nodes?.wangan?.[2150], 0);
            if (loc === 'cbd') setPos(shutoNodes?.[4500], 0);
          });
        });

        // Free-Fly mouse look on canvas
        window.addEventListener('mousedown', e => { if (devState.freeFly && e.target === renderer.domElement) { devState.dragging = true; devState.lastX = e.clientX; devState.lastY = e.clientY; } });
        window.addEventListener('mouseup', () => { devState.dragging = false; });
        window.addEventListener('mousemove', e => {
          if (!devState.freeFly || !devState.dragging) return;
          devState.yaw -= (e.clientX - devState.lastX) * 0.004;
          devState.pitch = Math.max(-1.45, Math.min(1.45, devState.pitch - (e.clientY - devState.lastY) * 0.004));
          devState.lastX = e.clientX; devState.lastY = e.clientY;
        });

        function runDevCmd() {
          if (!isDevParamEnabled) return;
          const code = (cmdInput?.value || '').trim();
          if (!code) return;
          console.log('> ' + code);
          try { const res = (0, eval)(code); console.log(res); } catch (err) { console.error(err.message); }
          if (cmdInput) cmdInput.value = '';
        }
        document.getElementById('btn-dev-run')?.addEventListener('click', runDevCmd);
        cmdInput?.addEventListener('keydown', e => { if (e.key === 'Enter') runDevCmd(); });

        setInterval(() => {
          if (!devState.unlocked || panel?.classList.contains('hidden')) return;
          if (devState.carBoxMesh) {
            devState.carBoxMesh.position.set(state.x, state.y + 0.7, state.z);
            devState.carBoxMesh.rotation.y = state.yaw;
          }
          if (readoutEl) {
            const sg = (typeof shutoQueryHint !== 'undefined' && shutoQueryHint) ? `${shutoQueryHint.seg}[${shutoQueryHint.i}]` : activeWorld;
            readoutEl.textContent = `${sg} x:${Math.round(state.x)} y:${state.y.toFixed(1)} z:${Math.round(state.z)}`;
          }
        }, 120);
      })();

      if (document.readyState !== 'loading') finishInitialLoad();
      else document.addEventListener('DOMContentLoaded', finishInitialLoad, { once: true });
