// Cross-section of the south skidpad. Keep the original quadratic banking,
// roll over the crest with continuous grade, and return to flat pavement.
export function bowlSurface(x,z){
  const r=Math.hypot(x,z);
  if(z<=0||r<=92||r>=146)return null;
  const u=Math.min(1,z/25);
  const fade=u*u*(3-2*u), df=6*u*(1-u)/25;
  const a=6.8/(22*22);
  let h,dr;
  if(r<110){
    h=a*(r-92)**2;
    dr=2*a*(r-92);
  }else if(r<116){
    const t=(r-110)/6, h0=a*18**2, b=6*36*a;
    h=h0+(6.8-h0)*t*t*(3-2*t)+b*t*(1-t)**2;
    dr=((6.8-h0)*6*t*(1-t)+b*(1-t)*(1-3*t))/6;
  }else{
    const t=(r-116)/30;
    h=6.8*(1-t*t*(3-2*t));
    dr=-6.8*6*t*(1-t)/30;
  }
  return {y:fade*h,slopeX:fade*dr*x/r,slopeZ:fade*dr*z/r+df*h,bankRoll:Math.atan(fade*dr)};
}
