"""Run against a local HTTP server with python tests/browser.py http://localhost:8000/"""
import sys, shutil
from playwright.sync_api import sync_playwright

with sync_playwright() as driver:
    browser = driver.chromium.launch(executable_path=shutil.which('chromium'),args=['--enable-unsafe-swiftshader'])
    page = browser.new_page(locale='ja-JP')
    errors = []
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
    browser.close()
    assert not errors, errors
