import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { CameraShutter, SHUTTER } from './camera-shutter.ts';
import { CRAFT_GLSL } from './craft-boxes.ts';

export const HELD = { share: 0.16, from: 0.05, to: 0.8 } as const;

export const HOLDS_SHAPE = {
  transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
} as const;

export const MOTION_GLSL = `uniform sampler2D uHeatDepth, uScene; uniform vec2 uHeatClip, uScreenSize; uniform float uShutter;
uniform mat4 uPreviousClip, uVehicleFromClip;
uniform int uMovers;
uniform mat4 uMoverFromClip[${SHUTTER.movers}], uMoverPreviousClip[${SHUTTER.movers}];
uniform vec4 uMoverBounds[${SHUTTER.movers}], uMoverSizes[${SHUTTER.movers}], uMoverTreads[${SHUTTER.movers}], uMoverWheels[${SHUTTER.movers}], uTreads;
uniform vec3 uMoverCalm[${SHUTTER.movers}];
uniform mat4 uSwingPreviousClip;
uniform vec4 uSwingBounds;
uniform vec2 uSwingPivot;
uniform float uSwing;
uniform vec4 uSunward;
uniform vec3 uMoverSunward[${SHUTTER.movers}];
${CRAFT_GLSL}
bool withinCar(vec3 place, vec3 reach, float middle, vec4 treads){
  vec2 axle = place.z > 0.0 ? treads.xy : treads.zw;
  float along = abs(place.z) - ${SHUTTER.tyreAxle}, tread = (place.x < 0.0 ? axle.x : axle.y) + along * along * ${SHUTTER.tyreRound} + ${SHUTTER.tyreClear};
  float underside = middle - reach.y, low = abs(place.x) > reach.x - ${SHUTTER.tyreReach} ? min(underside, tread) : underside;
  return place.y > low && place.y < middle + reach.y && all(lessThan(abs(place.xz), reach.xz));
}
vec3 vehiclePlace(vec2 uv, float depth){
  vec4 local = uVehicleFromClip * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0);
  return depth >= 1.0 || local.w <= 0.0 ? vec3(uHeatClip.y) : local.xyz / max(local.w, 0.000001);
}
bool exhaustFire(vec3 place){
  return place.z < uCraft.y && all(lessThan(abs(place - vec3(${SHUTTER.fireCentre.join(', ')})), vec3(${SHUTTER.fireHalfExtents.join(', ')})));
}
bool insideVehicle(vec2 uv, float depth){
  vec3 place = vehiclePlace(uv, depth);
  if(uCraft.x > 0.0 && dot(uCraftSea, vec4(place, 1.0)) < 0.0) return false;
  if(uCraft.x > 0.0 && withinCraft(place)) return true;
  return withinCar(place, vec3(${SHUTTER.carHalfExtents.join(', ')}), ${SHUTTER.carCentreY}, uTreads) || exhaustFire(place);
}
int moverAt(vec2 uv, float depth){
  if(depth >= 1.0) return -1;
  for(int i = 0; i < ${SHUTTER.movers}; i++){
    if(i >= uMovers) break;
    vec4 bounds = uMoverBounds[i];
    if(uv.x < bounds.x || uv.y < bounds.y || uv.x > bounds.z || uv.y > bounds.w) continue;
    vec4 local = uMoverFromClip[i] * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0);
    if(local.w <= 0.0) continue;
    if(withinCar(local.xyz / max(local.w, 0.000001), uMoverSizes[i].xyz, uMoverSizes[i].w, uMoverTreads[i])) return i;
  }
  return -1;
}
vec2 trailFrom(vec4 previous, vec2 uv){
  if(previous.w <= 0.0) return vec2(0.0);
  vec2 pixels = ((previous.xy / max(previous.w, 0.000001)) * 0.5 + 0.5 - uv) * uScreenSize * uShutter;
  float limit = uScreenSize.y * ${SHUTTER.maxScreenHeights};
  return pixels * min(1.0, limit / max(length(pixels), 0.001)) / uScreenSize;
}
vec2 shutterTrail(vec2 uv, float depth){
  if(depth >= 1.0) return vec2(0.0);
  return trailFrom(uPreviousClip * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0), uv);
}
vec2 swingTrail(vec2 uv, float depth){
  vec4 before = uSwingPreviousClip * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0);
  vec2 trail = ((before.xy / max(before.w, 0.000001)) * 0.5 + 0.5 - uv - uSwingPivot) * uShutter * uSwing * ${SHUTTER.swing.gain};
  return trail * min(1.0, ${SHUTTER.swing.most} * uScreenSize.y / max(length(trail * uScreenSize), 0.001));
}
float shadedBy(vec3 place, vec3 reach, float middle, vec3 sun){
  vec3 way = mix(sun, vec3(0.0001), lessThan(abs(sun), vec3(0.0001))), room = reach + ${SHUTTER.shade.margin}, from = place - vec3(0.0, middle, 0.0);
  vec3 first = (-room - from) / way, second = (room - from) / way, enter = min(first, second), leave = max(first, second);
  float inside = min(min(leave.x, leave.y), leave.z) - max(max(max(enter.x, enter.y), enter.z), 0.0);
  return smoothstep(0.0, ${SHUTTER.shade.soft}, inside) * (1.0 - smoothstep(${SHUTTER.beside.ground.map((metres) => metres.toFixed(2)).join(', ')}, abs(place.y)));
}
float calmRoad(vec2 uv, float depth, vec3 place){
  float away = length(max(abs(place.xz) - vec2(${SHUTTER.beside.half.map((metres) => metres.toFixed(2)).join(', ')}), 0.0)), shaded = 0.0;
  if(uSunward.w > 0.0 && depth < 1.0){
    shaded = shadedBy(place, vec3(${SHUTTER.carHalfExtents.join(', ')}), ${SHUTTER.carCentreY}, uSunward.xyz);
    for(int i = 0; i < ${SHUTTER.movers}; i++){
      if(i >= uMovers) break;
      vec4 local = uMoverFromClip[i] * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0);
      if(local.w <= 0.0) continue;
      shaded = max(shaded, shadedBy(local.xyz / max(local.w, 0.000001), uMoverSizes[i].xyz, uMoverSizes[i].w, uMoverSunward[i]) * uMoverCalm[i].x);
    }
  }
  float beside = (1.0 - smoothstep(0.0, ${SHUTTER.beside.reach.toFixed(2)}, away)) * (1.0 - smoothstep(${SHUTTER.beside.ground.map((metres) => metres.toFixed(2)).join(', ')}, abs(place.y)));
  return mix(${SHUTTER.middle.share}, 1.0, smoothstep(${SHUTTER.middle.from}, ${SHUTTER.middle.to}, abs(uv.x - 0.5))) * mix(1.0, ${SHUTTER.beside.share}, max(beside, shaded * uSunward.w));
}
vec2 calmTrail(vec2 trail, float calm){
  float pixels = length(trail * uScreenSize) * ${SHUTTER.calmShare};
  return trail * mix(1.0, ${SHUTTER.calmShare} / (1.0 + pixels / (uScreenSize.y * ${SHUTTER.calmHeights})), calm);
}
vec2 wheelTrail(mat4 fromClip, vec4 clip, vec4 wheels, vec4 treads, vec2 arcs){
  vec4 local = fromClip * clip;
  vec3 place = local.xyz / max(local.w, 0.000001);
  bool front = place.z > 0.0;
  vec2 hub = front ? wheels.xy : wheels.zw, axle = front ? treads.xy : treads.zw, arm = place.zy - hub - vec2(0.0, place.x < 0.0 ? axle.x : axle.y);
  float rim = (1.0 - smoothstep(${SHUTTER.spinRim.join(', ')}, length(arm) / max(hub.y, 0.001))) * step(${SHUTTER.spinInside}, abs(place.x));
  vec3 turned = vec3(0.0, arm.x, -arm.y) * (front ? arcs.x : arcs.y) * rim;
  vec3 across = fromClip[0].xyz - place * fromClip[0].w, up = fromClip[1].xyz - place * fromClip[1].w, away = fromClip[2].xyz - place * fromClip[2].w;
  vec3 aside = cross(up, away), above = cross(away, across);
  float room = dot(across, aside);
  return abs(room) > 0.000001 ? vec2(dot(turned, aside), dot(turned, above)) * local.w * 0.5 / room : vec2(0.0);
}
vec2 trailOf(vec2 uv, float depth, int mover){
  if(mover < 0) return shutterTrail(uv, depth);
  int car = max(mover, 0);
  vec4 clip = vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0);
  vec3 calm = uMoverCalm[car];
  return calmTrail(trailFrom(uMoverPreviousClip[car] * clip, uv), calm.x) + wheelTrail(uMoverFromClip[car], clip, uMoverWheels[car], uMoverTreads[car], calm.yz);
}
float solidShare(ivec2 at){ return smoothstep(${HELD.from}, ${HELD.to}, texelFetch(uScene, at, 0).a); }
float heldShare(float solid){ return mix(${HELD.share}, 1.0, solid); }
float sceneDistance(float depth){ return depth < 1.0 ? -perspectiveDepthToViewZ(depth, uHeatClip.x, uHeatClip.y) : uHeatClip.y; }`;

export const OWN_CAR = -1;
export const OWN_FIRE = -2;

export const MOTION_FRAGMENT = `#include <packing>
varying vec2 vUv;
${MOTION_GLSL}
void main(){
  float depth = texelFetch(uHeatDepth, ivec2(gl_FragCoord.xy), 0).x;
  int mover = moverAt(vUv, depth);
  gl_FragColor = vec4(exhaustFire(vehiclePlace(vUv, depth)) ? ${OWN_FIRE.toFixed(1)} : insideVehicle(vUv, depth) ? ${OWN_CAR.toFixed(1)} : sceneDistance(depth), trailOf(vUv, depth, mover) * uScreenSize * heldShare(solidShare(ivec2(gl_FragCoord.xy))), float(mover));
}`;

export class PixelMotionPass extends Pass {
  readonly uniforms: { [name: string]: THREE.IUniform };
  private readonly target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
  private readonly material: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;

  constructor(shutter = new CameraShutter(), depth: THREE.DepthTexture | null = null, near = 0.3, far = 1600, scene: THREE.Texture | null = null) {
    super();
    this.needsSwap = false;
    this.uniforms = {
      uHeatDepth: { value: depth }, uScene: { value: scene }, uHeatClip: { value: new THREE.Vector2(near, far) }, uScreenSize: { value: shutter.screenSize }, uShutter: { value: 0 },
      uPreviousClip: { value: shutter.previousClipFromClip }, uVehicleFromClip: { value: shutter.vehicleFromClip },
      uMovers: { value: 0 }, uMoverFromClip: { value: shutter.moverFromClip }, uMoverPreviousClip: { value: shutter.moverPreviousClip }, uMoverBounds: { value: shutter.moverBounds }, uMoverSizes: { value: shutter.moverSizes },
      uTreads: { value: shutter.treads }, uMoverTreads: { value: shutter.moverTreads }, uMoverWheels: { value: shutter.moverWheels }, uMoverCalm: { value: shutter.moverCalm },
      uSwing: { value: 0 }, uSwingBounds: { value: shutter.swingBounds }, uSwingPivot: { value: shutter.swingPivot }, uSwingPreviousClip: { value: shutter.swingPreviousClip },
      uSunward: { value: shutter.sunward }, uMoverSunward: { value: shutter.moverSunward },
      uCraft: { value: shutter.craft.state }, uCraftSea: { value: shutter.craft.sea }, uCraftLow: { value: shutter.craft.low }, uCraftHigh: { value: shutter.craft.high },
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: MOTION_FRAGMENT,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  get texture(): THREE.Texture { return this.target.texture; }

  override setSize(width: number, height: number): void {
    this.target.setSize(width, height);
  }

  override render(renderer: THREE.WebGLRenderer): void {
    renderer.setRenderTarget(this.target);
    this.quad.render(renderer);
  }

  override dispose(): void {
    this.target.dispose();
    this.material.dispose();
    this.quad.dispose();
  }
}
