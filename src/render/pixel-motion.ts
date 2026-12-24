import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { CameraShutter, SHUTTER } from './camera-shutter.ts';

export const MOTION_GLSL = `uniform sampler2D uHeatDepth; uniform vec2 uHeatClip, uScreenSize; uniform float uShutter;
uniform mat4 uPreviousClip, uVehicleFromClip;
uniform int uMovers;
uniform mat4 uMoverFromClip[${SHUTTER.movers}], uMoverPreviousClip[${SHUTTER.movers}];
uniform vec4 uMoverBounds[${SHUTTER.movers}], uMoverSizes[${SHUTTER.movers}], uMoverTreads[${SHUTTER.movers}], uTreads;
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
  return place.z < ${-SHUTTER.carHalfExtents[2]} && all(lessThan(abs(place - vec3(${SHUTTER.fireCentre.join(', ')})), vec3(${SHUTTER.fireHalfExtents.join(', ')})));
}
bool insideVehicle(vec2 uv, float depth){
  vec3 place = vehiclePlace(uv, depth);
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
vec2 trailOf(vec2 uv, float depth, int mover){
  if(mover < 0) return shutterTrail(uv, depth);
  return trailFrom(uMoverPreviousClip[max(mover, 0)] * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0), uv);
}
float sceneDistance(float depth){ return depth < 1.0 ? -perspectiveDepthToViewZ(depth, uHeatClip.x, uHeatClip.y) : uHeatClip.y; }`;

export const OWN_CAR = -1;

export const MOTION_FRAGMENT = `#include <packing>
varying vec2 vUv;
${MOTION_GLSL}
void main(){
  float depth = texelFetch(uHeatDepth, ivec2(gl_FragCoord.xy), 0).x;
  int mover = moverAt(vUv, depth);
  gl_FragColor = vec4(insideVehicle(vUv, depth) ? ${OWN_CAR.toFixed(1)} : sceneDistance(depth), trailOf(vUv, depth, mover) * uScreenSize, float(mover));
}`;

export class PixelMotionPass extends Pass {
  readonly uniforms: { [name: string]: THREE.IUniform };
  private readonly target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
  private readonly material: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;

  constructor(shutter = new CameraShutter(), depth: THREE.DepthTexture | null = null, near = 0.3, far = 1600) {
    super();
    this.needsSwap = false;
    this.uniforms = {
      uHeatDepth: { value: depth }, uHeatClip: { value: new THREE.Vector2(near, far) }, uScreenSize: { value: shutter.screenSize }, uShutter: { value: 0 },
      uPreviousClip: { value: shutter.previousClipFromClip }, uVehicleFromClip: { value: shutter.vehicleFromClip },
      uMovers: { value: 0 }, uMoverFromClip: { value: shutter.moverFromClip }, uMoverPreviousClip: { value: shutter.moverPreviousClip }, uMoverBounds: { value: shutter.moverBounds }, uMoverSizes: { value: shutter.moverSizes },
      uTreads: { value: shutter.treads }, uMoverTreads: { value: shutter.moverTreads },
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
