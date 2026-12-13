// Units are CSS pixels, seconds and radians. A population can span multiple buffers.
struct Params {
  view: vec4f, // viewport, dt, time
  field: vec4f, // x, y, tool, radius
  motion: vec4f, // gravity, wind, turbulence, pointer strength
  dynamics: vec4f, // drag, spin, launch speed, bounce
  batch: vec4f, // mode (0 burst, 1 rain, 2 preview), seed, count, initialized prefix
  surface: vec4f, // opacity, roughness, metalness, IOR
  dimensions: vec4f, // size, thickness, variation, shape
  optics: vec4f, // reflection, ray count, transmission, pixel ratio
  palette: array<vec4f,8>,
  edits: vec4f, // age, change in burst power, fill viewport for live additions, reserved
}
struct Particle {
  pos: vec4f, // xyz and random phase
  vel: vec4f, // xyz and size variation
  angles: vec4f, // xyz and angular velocity
}
@group(0) @binding(0) var<uniform> u: Params;
@group(0) @binding(1) var<storage,read_write> state: array<Particle>;
@group(0) @binding(2) var<storage,read> pieces: array<Particle>;
@group(0) @binding(3) var world: texture_2d<f32>;
@group(0) @binding(4) var linearSampler: sampler;
var<private> seed:u32;
fn rand()->f32 {
  seed=seed*747796405u+2891336453u;
  let v=((seed>>((seed>>28u)+4u))^seed)*277803737u;
  return f32((v>>22u)^v)/4294967296.0;
}
@compute @workgroup_size(128)
fn simulate(@builtin(global_invocation_id) id:vec3u){
  if(id.x>=u32(u.batch.z)){return;}
  let size=u.view.xy;
  let idle=u.batch.x==2.;
  let burst=u.batch.x==0.;
  let dt=u.view.z*select(1.,.38,idle);
  var p=state[id.x];
  seed=id.x+u32(u.batch.y);
  let fresh=id.x>=u32(u.batch.w);
  // Replay only the launch vector when power changes. Keep the flake's
  // position, rotation, and velocity from gravity, gusts and cursor forces.
  var launch=vec2f(0.);
  if(fresh || (burst && u.edits.y!=0.)){
    let phase=rand()*6.28318;
    let angle=(rand()-.5)*3.62;
    let speed=(.27+.95*sqrt(rand()))*min(1500.,size.y*1.55);
    launch=vec2f(sin(angle)*speed*size.x/size.y*.78,-cos(angle)*speed);
    if(fresh){
      let start=size*vec2f(.5,.48)+vec2f(rand()-.5,rand()-.5)*vec2f(120.,38.);
      p.pos=vec4f(start,rand()-.5,phase);
      p.vel=vec4f(launch*u.dynamics.z,(rand()-.5)*3.,rand());
      if(!burst){
        p.pos.x=rand()*size.x;
        p.pos.y=select(-rand()*size.y,rand()*size.y,idle || u.edits.z>0.);
        p.vel=vec4f(rand()*80.-40.,rand()*120.+70.,rand()-.5,p.vel.w);
      }
      p.angles=vec4f(rand()*6.28,rand()*6.28,rand()*6.28,(rand()-.5)*10.);
    }
  }
  let t=u.view.w;
  let phase=p.pos.w;
  let flutter=sin(t*3.+phase+p.pos.x*.009+p.pos.y*.004);
  let gust=cos(t*1.6+p.pos.y*.011+phase*.3);
  let drag=u.dynamics.x*(1.35+p.vel.w+.65*abs(cos(p.angles.y)*cos(p.angles.x)));
  if(!fresh && burst && u.edits.y!=0.){
    p.vel+=vec4f(launch*u.edits.y*exp(-drag*u.edits.x),0.,0.);
  }
  if(dt==0.){state[id.x]=p;return;}
  var a=vec2f(0.,u.motion.x*55.)+vec2f(flutter*250.+gust*140.,gust*165.)*u.motion.z;
  let delta=p.pos.xy-u.field.xy;
  let distance=length(delta);
  let dir=delta/max(1.,distance);
  var force=dir;
  if(u.field.z==2.){force=-dir;}
  if(u.field.z==3.){force=vec2f(-dir.y,dir.x)-.44*dir;}
  if(u.field.z==4.){force=vec2f(1.,-.28);}
  if(u.field.z>0.){
    a+=force*u.motion.w*5000.*(1.-smoothstep(0.,u.field.w,distance));
  }
  let wind=vec2f(u.motion.y*48.,0.);
  let vel=(p.vel.xy+dt*(a+wind*drag))/(1.+drag*dt);
  p.vel=vec4f(vel,(p.vel.z+dt*(flutter*.5-p.pos.z*.95))/(1.+dt*1.6),p.vel.w);
  p.pos=vec4f(p.pos.xyz+p.vel.xyz*dt,phase);
  p.angles=vec4f(p.angles.xyz+dt*u.dynamics.y*vec3f(p.angles.w+.7*flutter,2.*gust+p.angles.w*.56,flutter+p.angles.w*.4),p.angles.w);
  if(u.dynamics.w>0. && p.pos.y>size.y-6. && p.vel.y>0.){
    p.pos.y=size.y-6.;p.vel.y*=-u.dynamics.w;p.vel.x*=.8;
  }
  if(!burst){
    p.pos.x=(p.pos.x+size.x+60.)%(size.x+40.)-20.;
    if(p.pos.y>size.y+25.){p.pos.y = -22.;}
    if(p.pos.y < -25. && u.motion.x<0.){p.pos.y=size.y+21.;}
  }
  state[id.x]=p;
}

struct Out{
  @builtin(position) screen:vec4f,
  @location(0) local:vec3f,
  @location(1) @interpolate(flat) x:vec3f,
  @location(2) @interpolate(flat) y:vec3f,
  @location(3) @interpolate(flat) n:vec3f,
  @location(4) @interpolate(flat) extent:vec3f,
  @location(5) @interpolate(flat) tint:vec3f,
}
@vertex fn vertex(@builtin(vertex_index) vi:u32,@builtin(instance_index) i:u32)->Out{
  let p=pieces[i];
  let c=cos(p.angles.xyz);
  let s=sin(p.angles.xyz);
  let x=vec3f(c.z*c.y,s.z*c.y,-s.y);
  let y=vec3f(c.z*s.y*s.x-s.z*c.x,s.z*s.y*s.x+c.z*c.x,c.y*s.x);
  let n=cross(x,y);
  let radius=u.dimensions.x*.5*(1.+(p.vel.w-.5)*u.dimensions.z*1.6)*clamp(1.+p.pos.z*.52,.5,1.8);
  let shape=u.dimensions.w;
  var ratio=vec2f(.54,1.);
  if(shape==1. || shape==2.){ratio=vec2f(.81);}
  if(shape==3.){ratio=vec2f(.31,1.52);}
  if(shape==4.){ratio=vec2f(.31+.63*p.vel.w,1.);}
  let extent=vec3f(ratio*radius,max(.16,u.dimensions.y*radius));
  let bound=abs(x.xy)*extent.x+abs(y.xy)*extent.y+abs(n.xy)*extent.z;
  let offset=(vec2f(f32(vi&1u),f32(vi>>1u))*2.-1.)*bound;
  let clip=(p.pos.xy+offset)/u.view.xy*2.-1.;
  var o:Out;
  o.screen=vec4f(clip.x,-clip.y,clamp(.5-p.pos.z*.3,0.,1.),1.);
  o.local=vec3f(offset,0.);
  o.x=x;o.y=y;o.n=n;o.extent=extent;
  o.tint=u.palette[i%8u].xyz;
  return o;
}
fn environment(d:vec3f)->vec3f{
  let uv=vec2f(.5+atan2(d.x,d.z)*.15915,.5+asin(clamp(d.y,-1.,1.))*.31831);
  let sampleColor=textureSampleLevel(world,linearSampler,uv,0.).rgb;
  let light=max(0.,dot(d,normalize(vec3f(-.5,-.7,.6))));
  return sampleColor*.83+vec3f(pow(light,26.)*.58+pow(light,215.)*2.7);
}
// A round flake intersects an infinite cylinder clipped to two parallel caps.
fn cylinder(o:vec3f,d:vec3f,radius:f32)->vec2f{
  let a=max(dot(d.xy,d.xy),1e-12);
  let b=dot(o.xy,d.xy);
  let c=dot(o.xy,o.xy)-radius*radius;
  let det=b*b-a*c;
  let root=sqrt(max(det,0.));
  return select(vec2f(1e6,-1e6),(-b+vec2f(-root,root))/a,det>=0.);
}
fn surfaceNormal(uv:vec3f,roundFlake:bool)->vec3f{
  var normal=sign(uv)*smoothstep(vec3f(.87),vec3f(.999),abs(uv));
  if(roundFlake){
    normal=vec3f(uv.xy*smoothstep(.87,.999,length(uv.xy)),normal.z);
  }
  return normal;
}
// Orthographic primary ray transformed into the flake's local coordinates.
// The slab intervals give both surface hits, including edge-on views.
@fragment fn trace(v:Out)->@location(0) vec4f{
  let basis=mat3x3f(v.x,v.y,v.n);
  let o=v.local*basis;
  let ray=vec3f(0.,0.,-1.);
  let d=ray*basis+vec3f(1e-7);
  let a=(-v.extent-o)/d;
  let b=(v.extent-o)/d;
  let low=min(a,b);let high=max(a,b);
  var enter=max(max(low.x,low.y),low.z);
  var leave=min(min(high.x,high.y),high.z);
  let disc=u.dimensions.w==2.;
  if(disc){
    let roots=cylinder(o,d,v.extent.x);
    enter=max(roots.x,low.z);
    leave=min(roots.y,high.z);
  }
  if(enter>leave){discard;}
  let hit=o+d*enter;
  let uv=hit/v.extent;
  let edge=select(max(abs(uv.x),abs(uv.y)),length(uv.xy),disc);
  let side=smoothstep(.82,1.,edge);
  // A subtly bowed sheet sweeps a bright band across the face as it turns.
  let fold=select(.15,.38,u.dimensions.w==3.);
  let bend=vec3f(uv.x*.06,uv.y*fold,0.);
  let normal=normalize(basis*(surfaceNormal(uv,disc)+bend));
  let N=faceForward(normal,ray,normal);
  let rough=u.surface.y;
  let metal=u.surface.z;
  let ior=u.surface.w;
  let fresnel=pow((ior-1.)/(ior+1.),2.);
  let F=fresnel+(1.-fresnel)*pow(1.-abs(N.z),5.);
  let light=dot(N,normalize(vec3f(-.45,-.7,.8)));
  var gloss=vec3f(0.);
  var through=vec3f(0.);
  let samples=i32(u.optics.y);
  let uvScreen=v.screen.xy/u.optics.w/u.view.xy;
  for(var i=0;i<samples;i++){
    let angle=f32(i)*2.39996;
    let jitter=vec3f(cos(angle),sin(angle),0.)*rough*sqrt(f32(i)/f32(samples));
    let m=normalize(N+jitter);
    let r=reflect(ray,m);
    let strip=smoothstep(.86,1.,1.-abs(r.y+.38+r.x*.25));
    gloss+=environment(r)*(.61+.39*r.y)+vec3f(strip*.7);
    if(u.optics.z>0.){
      let transmitted=refract(ray,m,1./ior);
      let internal=transmitted*basis+vec3f(1e-7);
      let far=(sign(internal)*v.extent-hit)/internal;
      var distance=max(.0,min(min(far.x,far.y),far.z));
      if(disc){distance=max(.0,min(cylinder(hit,internal,v.extent.x).y,far.z));}
      let exitUV=(hit+internal*distance)/v.extent;
      let back=normalize(basis*surfaceNormal(exitUV,disc));
      let outRay=refract(transmitted,-back,ior);
      let offset=transmitted.xy*distance/u.view.xy+outRay.xy*.085+jitter.xy*.065;
      let env=textureSampleLevel(world,linearSampler,uvScreen+offset,0.).rgb;
      through+=select(environment(reflect(transmitted,back)),env,dot(outRay,outRay)>.01);
    }
  }
  gloss/=f32(samples);through/=f32(samples);
  let diffuse=v.tint*(.84+.3*light);
  let foil=v.tint*(.47+gloss*1.22+light*.29);
  let body=mix(diffuse,foil,metal);
  var color=mix(body,through*mix(v.tint,vec3f(1.),.28),u.optics.z);
  color+=gloss*u.optics.x*(F*.75+.035+side*.27)*(1.-rough*.65);
  color+=vec3f(.65,.86,1.)*side*u.optics.z*u.optics.x*(.48+.35*light);
  color+=vec3f(max(0.,max(gloss.r,gloss.g)-1.1)*u.optics.x*(1.-rough));
  let opacity=u.surface.x*(1.+(1.-u.surface.x)*clamp((F+.48*side)*u.optics.x,0.,1.));
  return vec4f(clamp(color,vec3f(0.),vec3f(1.))*opacity,opacity);
}
