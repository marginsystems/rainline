import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const RIDE = {
  shoulder: 0.055, staticSquash: 0.005, maxSquash: 0.009,
  loadGain: 0.042, armLength: 0.26, travel: 0.065, springLength: 0.21,
  wheelRatio: 1.35, glance: 0.42, lean: 0.005, tint: 0.76,
} as const;

export function cockpit(chassis: T.Group) {
  const shell = new T.Group();
  chassis.add(shell);
  const helmet = new T.Group(), steering = new T.Group();
  shell.add(helmet,steering);
  helmet.position.set(-0.36,0.992,-0.36);
  steering.position.set(-0.36,0.76,0.035);
  steering.rotation.x = 0.36;
  const fabric = 0x232834, piping = 0xe17f35, ivory = 0xe5dfcb, leather = 0x101319;
  const visor = new T.MeshPhysicalMaterial({ color: 0x233647, metalness: 0.55, roughness: 0.18, clearcoat: 1 });
  const paint = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.63 });
  const oval = (parent: T.Group, colour: number, x: number,y: number,z: number,w: number,h: number,d: number, tilt = 0) => {
    const geo = new T.SphereGeometry(1,32,20);
    const rgb = new T.Color(colour);
    geo.setAttribute('color',new T.Float32BufferAttribute(Array.from({length:geo.attributes.position?.count ?? 0},()=>rgb.toArray()).flat(),3));
    const part = new T.Mesh(geo,paint);
    part.scale.set(w,h,d);
    part.position.set(x,y,z);
    part.rotation.x = tilt;
    parent.add(part);
    return part;
  };
  oval(shell,leather,0,0.69,0.38,0.79,0.115,0.21);
  oval(shell,leather,0,0.44,-0.35,0.82,0.14,0.97);
  for (const side of [-1,1]) {
    oval(shell,leather,side*0.36,0.74,-0.61,0.252,0.33,0.09,-0.19);
    oval(shell,fabric,side*0.36,0.97,-0.68,0.117,0.1,0.065);
    oval(shell,fabric,-0.36+side*0.184,0.746,-0.29,0.065,0.078,0.185,-0.44);
    oval(shell,fabric,-0.36+side*0.16,0.701,-0.095,0.054,0.056,0.158,-0.45);
    oval(shell,piping,-0.36+side*0.102,0.752,-0.299,0.031,0.172,0.031,-0.3);
    oval(steering,leather,side*0.148,0,0,0.047,0.065,0.045);
  }
  oval(shell,fabric,-0.36,0.723,-0.41,0.207,0.221,0.122,-0.25);
  oval(helmet,ivory,0,0,0,0.129,0.151,0.148);
  oval(helmet,leather,0,-0.105,0.014,0.115,0.043,0.121);
  oval(helmet,piping,0,0.006,0,0.132,0.019,0.15);
  oval(steering,leather,0,0,0,0.15,0.035,0.025);
  oval(steering,piping,0,0.15,0,0.012,0.018,0.018);
  for (const group of [shell,helmet,steering]) {
    const parts = group.children.filter((child): child is T.Mesh => child instanceof T.Mesh);
    const geometries = parts.map(part => {
      part.updateMatrix();
      group.remove(part);
      return part.geometry.applyMatrix4(part.matrix);
    });
    group.add(new T.Mesh(mergeGeometries(geometries),paint));
    for (const geometry of geometries) geometry.dispose();
  }
  const shield = new T.Mesh(new T.SphereGeometry(1,48,24),visor);
  shield.position.set(0,0.021,0.059);
  shield.scale.set(0.128,0.058,0.108);
  helmet.add(shield);
  steering.add(new T.Mesh(new T.TorusGeometry(0.15,0.016,12,64),new T.MeshStandardMaterial({color:leather})));
  chassis.traverse(child => {
    if (child instanceof T.Mesh && child.material instanceof T.MeshStandardMaterial && child.material.name === 'Glass') {
      child.material.transparent = true;
      child.material.opacity = RIDE.tint;
      child.material.depthWrite = false;
      child.material.side = T.FrontSide;
    }
  });
  return (angle: number, slip: number, acceleration: number) => {
    steering.rotation.z = -angle*RIDE.wheelRatio;
    helmet.rotation.y = T.MathUtils.clamp(slip + angle,-RIDE.glance,RIDE.glance);
    helmet.rotation.z = T.MathUtils.clamp(acceleration*RIDE.lean,-0.1,0.1);
  };
}

export function corner(root: T.Group, asset: T.Group, pivot: T.Object3D, spin: T.Object3D) {
  const radius = pivot.position.y;
  const assembly = asset.clone();
  assembly.name = 'Inboard suspension';
  const side = Math.sign(pivot.position.x);
  assembly.scale.x = -side;
  root.add(assembly);
  const spring = assembly.getObjectByName('Spring'), arm = assembly.getObjectByName('Wishbone');
  const piston = assembly.getObjectByName('Piston'), seats = assembly.getObjectByName('Seats');
  const patches: { position: T.BufferAttribute; rest: T.BufferAttribute }[] = [];
  spin.traverse(child => {
    if (!(child instanceof T.Mesh) || Array.isArray(child.material) || child.material.name !== 'Tyre') return;
    child.geometry = child.geometry.clone();
    const position = child.geometry.getAttribute('position');
    patches.push({ position, rest: position.clone() });
  });
  return (travel: number, grounded: boolean, flat = 0, slopeX = 0, slopeZ = 0) => {
    const compression = T.MathUtils.clamp(travel,-RIDE.travel,RIDE.travel);
    const squash = grounded ? T.MathUtils.clamp(RIDE.staticSquash+compression*RIDE.loadGain,0,RIDE.maxSquash) : 0;
    pivot.position.y -= squash;
    assembly.position.copy(pivot.position);
    if (arm) {
      arm.rotation.z = -Math.atan2(compression,RIDE.armLength);
      arm.position.y = -0.14 * Math.sin(arm.rotation.z);
    }
    if (spring && seats) {
      spring.scale.y = seats.scale.y = 1-compression/RIDE.springLength;
      spring.position.y = seats.position.y = 0.05*(1-spring.scale.y);
    }
    if (piston) piston.position.y = -compression;
    const c = Math.cos(spin.rotation.x), s = Math.sin(spin.rotation.x);
    const steer = pivot.rotation.y, camber = pivot.rotation.z;
    const cross = slopeX*Math.cos(steer)-slopeZ*Math.sin(steer);
    const along = slopeX*Math.sin(steer)+slopeZ*Math.cos(steer);
    const lateral = Math.sin(camber)-cross*Math.cos(camber);
    const vertical = Math.cos(camber)+cross*Math.sin(camber);
    for (const {position,rest} of patches) {
      for (let i=0;i<rest.count;i++) {
        const x = rest.getX(i), y = rest.getY(i), z = rest.getZ(i);
        const bottom = -(y*c-z*s);
        const share = T.MathUtils.smoothstep(bottom,radius-RIDE.shoulder,radius);
        const sidewall = x*(1+share*squash*3);
        const depth = bottom + (squash+flat-radius-sidewall*lateral+(y*s+z*c)*along)/vertical;
        const rise = grounded ? Math.max(depth, squash*share*share*0.55) : 0;
        position.setXYZ(i,sidewall,y+c*rise,z-s*rise);
      }
      position.needsUpdate = true;
    }
  };
}
