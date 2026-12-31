import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closedLength, dashSpans, crosses, driftFinish, endStop, hasKerb, lateralHeight, orientedBox, RUNOUT } from '../js/tracks/profile.js';
import { boxHit } from '../js/graphics/clearance.js';

const line={x:0,z:0,tx:0,tz:1,nx:-1,nz:0,w:12};
const nodes=Array(720).fill(line);

test('周長は最後のサンプルから起点までを含む',()=>{
  assert.equal(closedLength([{x:0,z:0},{x:3,z:4,dist:100}]),105);
});

test('ゴールは道路幅の内側での正方向の通過だけを数える',()=>{
  assert.equal(crosses(line,0,-.1,{x:0,z:-.01}),false);
  assert.equal(crosses(line,0,.1,{x:0,z:-.1}),false);
  assert.equal(crosses(line,7,-.1,{x:7,z:.1}),false);
  assert.equal(crosses(line,0,-.1,{x:0,z:0}),true);
  assert.equal(crosses(line,0,0,{x:0,z:.1}),false);
});

test('ドリフトはスタート付近の往復やチェックポイントの飛ばしで記録しない',()=>{
  const car={x:0,z:.61};
  const pass=i=>driftFinish(car,nodes,i,0,-.6);
  for(const i of [719,1,540,360,180,0])assert.equal(pass(i),false);
  assert.equal(car.driftPhase,1);
  for(const i of [360,540])assert.equal(pass(i),false);
  assert.equal(pass(0),true);
  assert.equal(pass(0),false);
  assert.equal(car.driftPhase,0);
});

test('開放コースは減速帯の終端で車体を止め、戻る方向の速度を保つ',()=>{
  const car={x:1,z:20,vx:2,vz:40};
  endStop(car,line);
  assert.equal(car.z,RUNOUT-2.4);
  assert.equal(car.vz,0);
  assert.equal(car.vx,2);
  car.vz=-3;
  endStop(car,line);
  assert.equal(car.vz,-3);
});

test('ドリフトの路面高は左右の縁石と中央で同じ横断面を使う',()=>{
  const n={w:16,bank:.12},h=Math.sin(n.bank)*8;
  for(const [x,y] of [[8,h],[-8,-.4*h],[0,.3*h]])assert.ok(Math.abs(lateralHeight(n,x)-y)<1e-10);
});

test('旧GPの直線に縁石判定を作らない',()=>{
  assert.equal(hasKerb({kap:0,s:22}),false);
  assert.equal(hasKerb({kap:-.01,s:22}),true);
  assert.equal(hasKerb({kap:0,s:2190}),true);
});

test('斜めの障害物をカメラが横切らず、上方は遮らない',()=>{
  const b=orientedBox(0,0,2,6,4,Math.PI/4,2);
  const sweep=y=>boxHit({x:-4,y,z:0},{x:4,y,z:0},b,0);
  assert.ok(Math.abs(sweep(3)-(4-Math.SQRT2)/8)<1e-8);
  assert.equal(sweep(5),1);
  assert.equal(sweep(1),1);
  assert.ok(b.maxX>2.82 && b.minZ< -2.82);
});

test('OvalとTechの周回境界でも破線は約6 m、間隔は約3 m',()=>{
  for(const [n,length] of [[490,1470.13],[607,1821.80],[711,1862.97]]){
    const runs=[];
    for(let i=0;i<n;i++){
      for(const [a,b] of dashSpans(length*i/n,length*(i+1)/n,length)){
        const x=(i+a)*length/n,y=(i+b)*length/n;
        if(runs.length && Math.abs(runs.at(-1)[1]-x)<1e-6)runs.at(-1)[1]=y;
        else runs.push([x,y]);
      }
    }
    assert.equal(runs.length,Math.round(length/9));
    assert.ok(runs.every(([x,y])=>Math.abs(y-x-6)<.02));
    assert.ok(Math.abs(length-runs.at(-1)[1]-3)<.02);
  }
});
