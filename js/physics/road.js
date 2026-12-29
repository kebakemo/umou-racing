// y = gx*x + gz*z + c. Velocities are horizontal world components (m/s).
export function applyPlane(st, gx, gz, dt, rate) {
  const sin=Math.sin(st.yaw), cos=Math.cos(st.yaw);
  const forward=gx*sin+gz*cos, left=gx*cos-gz*sin;
  const invNormal=1/Math.hypot(1,gx,gz);
  const alpha=st.prevRoadYValid ? -Math.expm1(-rate*dt) : 1;
  st.roadPitch+=(-Math.atan(forward)-st.roadPitch)*alpha;
  st.roadRoll+=(Math.atan(left/Math.hypot(1,forward))-st.roadRoll)*alpha;
  st.roadSlopeSin=forward/Math.hypot(1,forward);
  st.gradeX=gx;
  st.gradeZ=gz;
  st.normalY=invNormal;
  // Horizontal components of gravity projected onto the tangent plane.
  const impulse=9.81*dt*invNormal*invNormal*Math.min(1,st.contactScale??1);
  st.vx-=gx*impulse;
  st.vz-=gz*impulse;
}
export function followRoad(st,tx,tz,nx,nz,slope,bank,dt,rate){
  st.trackBank=Math.atan(bank);
  applyPlane(st,slope*tx+bank*nx,slope*tz+bank*nz,dt,rate);
}
export function verticalSpeed(st){
  return st.gradeX*st.vx+st.gradeZ*st.vz;
}
