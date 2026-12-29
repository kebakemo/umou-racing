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
                           'graphics/vehicle','tracks/manager','tracks/gridmap','tracks/spawn','tracks/nring','ui/menu']){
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
    browser.close()
    assert not errors, errors
