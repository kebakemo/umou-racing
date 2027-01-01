"""Run against a local HTTP server with python tests/browser.py http://localhost:8000/"""
import sys, shutil
from playwright.sync_api import sync_playwright

with sync_playwright() as driver:
    browser = driver.chromium.launch(executable_path=shutil.which('chromium'),args=['--enable-unsafe-swiftshader'])
    page = browser.new_page(locale='ja-JP')
    errors = []
    page.on('console', lambda m: errors.append(m.text[:500]) if 'shader error' in m.text or 'INVALID_OPERATION' in m.text else None)
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('response', lambda r: errors.append(r.url) if r.status >= 400 and r.url.startswith(sys.argv[1]) else None)
    # Single-step the simulation for deterministic checks without continuous rendering.
    page.add_init_script('window.requestAnimationFrame=()=>0')
    page.goto(sys.argv[1], wait_until='domcontentloaded', timeout=180000)
    results = page.evaluate("""()=>{
        document.querySelector('#btn-run-verify').click();
        return Array.from(document.querySelector('#verify-results').children, x=>x.textContent);
    }""")
    print(*results, sep='\n')
    assert len(results)==29 and not any('FAIL' in row for row in results), errors
    page.evaluate("""async()=>{
        window.M={};
        for(const path of ['core/state','core/input','physics/player','graphics/renderer','graphics/camera',
                           'graphics/vehicle','tracks/manager','tracks/gridmap','tracks/spawn','tracks/nring','tracks/shuto','tracks/yard','tracks/circuit','ui/menu']){
            M[path.split('/')[1]]=await import('./js/'+path+'.js');
        }
        M.menu.menuState.menuActive=false;
    }""")
    for world, action in [('docks','spawn.switchToDocks'),('gridmap','gridmap.warpToGridmap'),
                          ('circuit','manager.warpToDriftCircuit'),('touge','manager.warpToTouge'),
                          ('corkscrew','manager.warpToCorkscrew'),('nring','manager.warpToNring'),
                          ('shuto','spawn.warpToShuto')]:
        if world=='nring':
            page.evaluate('M.nring.buildNringWorld()')
        result = page.evaluate("""action=>{
            const [module,fn]=action.split('.');
            M[module][fn]();
            const s=M.state.state,{camera,scene}=M.renderer;
            let chunks=0;
            scene.traverseVisible(o=>{
                if(o.isInstancedMesh && !o.instanceMatrix.array.every(Number.isFinite)){
                    throw Error('Invalid instance transform in '+M.renderer.activeWorld);
                }
                if(o.name==='Roadside details'){
                    if(!Number.isFinite(o.geometry.boundingSphere.radius))throw Error('Invalid geometry');
                    chunks++;
                }
            });
            M.input.keys.up=true;
            for(let i=0;i<240;i++) M.player.stepPhysics(1/240);
            Object.assign(M.vehicle.renderPose,s);
            M.vehicle.syncCarVisuals(M.vehicle.renderPose);
            for(const mode of ['chase','bumper','hood','orbit','drone']){
                M.input.setCameraMode(mode);
                M.camera.updateCamera(.016);
                if(![s.x,s.y,s.z,s.vx,s.vz,s.roadRoll,s.roadPitch,...camera.position.toArray(),
                     ...camera.quaternion.toArray()].every(Number.isFinite))throw Error('Non-finite '+mode);
            }
            return [M.renderer.activeWorld,chunks,Math.hypot(s.vx,s.vz)];
        }""",action)
        print(result)
        assert result[0]==world and result[1]>0 and result[2]>0
    # Repeat the tunnel orbit that used to pass through the Harumi roof.
    page.evaluate("""()=>{
        const s=M.state.state;
        for(const seg of ['main','east_out']){
            const nodes=M.shuto.shutoRoadObj.nodes[seg];
            const i=seg==='main'?3600:nodes.findIndex(n=>n.tun)+30;
            const n=nodes[i];
            M.shuto.shutoState.shutoQueryHint={seg,i};
            Object.assign(s,{x:n.x,y:n.y,z:n.z,vx:0,vz:0,yaw:Math.atan2(n.tx,n.tz),prevRoadYValid:false});
            M.player.stepPhysics(1/240);
            Object.assign(M.vehicle.renderPose,s);
            M.input.setCameraMode('orbit');
            Object.assign(M.input.freeCam,{pitch:1.1,dist:10,yaw:s.yaw});
            M.camera.updateCamera(1/60);
            if(!s._camRoad?.isTunnel || !(M.renderer.camera.position.y-n.y<=5.2))
                throw Error('Tunnel clearance '+seg);
        }
        if(M.circuit.tireBarriers.length!==16)throw Error('Missing tyre barriers');
        M.spawn.switchToDocks();
        Object.assign(s,{x:1429.99,y:0,z:0,yaw:Math.PI/2,vx:12,vz:0});
        M.player.stepPhysics(1/240);
        if(s.dragLoopKm!==1 || Math.abs(s.x-430)>.1)throw Error('Drag distance wrap');
        M.yard.syncDragLoop(s.dragLoopKm);
        M.spawn.switchToDocks();
        M.yard.syncDragLoop(s.dragLoopKm);
        if(s.dragLoopKm!==0 || s.dragRunning)throw Error('Port re-entry');
    }""")
    # Head-on and reversing contact at a convex joint near the eastbound branch.
    page.evaluate("""async()=>{
        const {createSimContext}=await import('./tests/physics.js');
        const {stepPhysicsCore}=await import('./js/physics/dynamics.js');
        const seg='east_out',i=45,n=M.shuto.shutoRoadObj.nodes[seg][i],edge=n.w/2-.08;
        for(const direction of [-1,1]){
            const c=createSimContext({}),s=c.state;
            c.world.activeWorld='shuto';
            M.shuto.shutoState.shutoQueryHint={seg,i};
            Object.assign(s,{x:n.x+n.nx*(edge-2.5),z:n.z+n.nz*(edge-2.5),y:n.y,
                vx:n.nx*9,vz:n.nz*9,yaw:Math.atan2(n.nx*direction,n.nz*direction),
                wheelOmega:Array(4).fill(27*direction)});
            for(let j=0;j<48;j++){
                stepPhysicsCore(c,1/240);
                const remaining=edge-(s.x-n.x)*n.nx-(s.z-n.z)*n.nz;
                if(!(remaining>2.25))throw Error('Wall joint penetration '+remaining);
            }
        }
    }""")
    # Both directions, chunk turnover, all starts and tunnel clearance.
    print(page.evaluate("""async()=>{
        const {road,spots}=await import('./js/tracks/r10/road.js');
        const {updateR10,routeGroup}=await import('./js/tracks/r10/world.js');
        const {camera,scene}=M.renderer,s=M.state.state;
        for(const spot of spots){
            await M.manager.warpToR10(spot.id);
            if(M.renderer.activeWorld!=='r10'||!routeGroup.visible)throw Error('Route 10 load');
            const x=s.x,z=s.z;
            M.input.keys.up=true;
            for(let j=0;j<240;j++)M.player.stepPhysics(1/240);
            if(!(Math.hypot(s.x-x,s.z-z)>.1&&road.dir===spot.dir))throw Error(spot.id+' acceleration');
            Object.assign(M.vehicle.renderPose,s);
            M.vehicle.syncCarVisuals(M.vehicle.renderPose);
            for(const mode of ['chase','bumper','hood','orbit','drone']){
                M.input.setCameraMode(mode);
                M.camera.updateCamera(1/60);
                if(!camera.position.toArray().every(Number.isFinite))throw Error('R10 camera '+mode);
            }
            updateR10(camera,scene,500);
            if(spot.id==='aira'||spot.id==='school-return'){
                const r=M.renderer.renderer;
                M.input.setCameraMode('chase');
                M.camera.updateCamera(1/60);
                const sky=routeGroup.children.find(m=>m.material?.uniforms?.sky);
                for(const mode of ['dusk','night','day']){
                    M.input.setTimeOfDay(mode);
                    updateR10(camera,scene,500,mode);
                    if(!sky||sky.visible!==(mode==='day'))throw Error('R10 sky '+mode);
                }
                r.clear();
                r.render(scene,camera);
                if(r.getContext().getError()!==0)throw Error('R10 WebGL render');
            }
            routeGroup.traverseVisible(m=>{
                if(m.geometry && !m.geometry.attributes.position.array.every(Number.isFinite))throw Error('R10 geometry');
                if(m.isInstancedMesh&&!m.instanceMatrix.array.every(Number.isFinite))throw Error('R10 transform');
            });
        }
        M.input.keys.up=false;
        let samples=0;
        for(const dir of [1,-1]){
            for(let i=dir>0?4:road.nodes.length-5;i>=4&&i<road.nodes.length-4;i+=dir*4){
                const n=road.nodes[i],d=-dir*(n.hw-n.verge-1.55);
                const x=n.x+n.nx*d,z=n.z+n.nz*d;
                Object.assign(s,{x,z,y:n.y,yaw:Math.atan2(dir*n.tx,dir*n.tz),vx:0,vz:0,
                                 yawRate:0,prevRoadYValid:false,physY:n.y,vy:0,airborne:false});
                M.player.stepPhysics(1/240);
                if(!(Math.hypot(s.x-x,s.z-z)<.15&&Math.abs(s.y-(n.y-(n.fall||0)*(Math.hypot(d,.65)-.65)))<.03&&Math.abs(i-road.index)<=1))
                    throw Error('Route 10 road contact '+i+' '+JSON.stringify([x,z,s.x,s.z,s.y,n.y,road.index]));
                if(n.tunnel && i%8===4){
                    Object.assign(M.vehicle.renderPose,s);
                    M.input.setCameraMode('orbit');
                    Object.assign(M.input.freeCam,{pitch:1.1,dist:10,yaw:s.yaw});
                    M.camera.updateCamera(1/60);
                    if(!s.cameraRail?.isTunnel||!(camera.position.y-n.y<=5.15))throw Error('Torigoe roof '+i);
                }
                samples++;
            }
        }
        const {testAira}=await import('./tests/aira.js');
        const runs=await testAira();
        M.manager.warpToTouge();
        if(routeGroup.visible)throw Error('Route stayed visible');
        return 'Route 10: '+spots.length+' spawns, '+samples+' road contact checks, continuous runs '+JSON.stringify(runs);
    }"""))
    browser.close()
    assert not errors, errors
