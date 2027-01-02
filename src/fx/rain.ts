import * as THREE from 'three';
import { damp, smoothstep } from '../../sim/math.ts';
import { glslNumber as n } from '../world/mirage/glsl.ts';

export const RAIN = {
  drops: 9000,
  box: [70, 34, 70],
  fall: [-3.5, -17, 1.5],
  streakSeconds: 0.028,
  opacity: 0.4,
  widthMetres: 0.005,
  leastPixels: 1.25,
  near: [0.7, 2.4],
  far: [20, 35],
  sky: { share: 0.1, from: -0.01, to: 0.24 },
  length: [0.26, 1.4],
  bright: [0.18, 1.15],
  gust: { own: [3.2, 2.2], swell: [2.4, 1.6], pace: [1.7, 1.1] },
  defocus: { metres: 0.022, from: 1.2, to: 5 },
  veil: { metres: 0.05, from: 12, to: 30 },
  keeps: 0.72,
  lamps: { apart: 27, dim: 0.6, lit: 1.45, top: [6.5, 11] },
  headlights: { near: [4, 9], far: [18, 30], wide: [0.16, 0.5], high: [-0.02, 0.14], gain: 1.0, warm: [1.14, 1.0, 0.8] },
  broken: { turns: [6, 19], deep: 0.9, gone: [0.8, 2.2] },
  shown: [0.06, 0.32],
  velocityStreakShare: 0.45,
  maxCameraSpeed: 65,
  teleportMetres: 18,
  minDeltaSeconds: 1e-4,
  maxDeltaSeconds: 0.25,
  velocityDampRate: 8,
  visibleThreshold: 0.01,
} as const;

export const rainShown = (strength: number): number => strength * smoothstep(...RAIN.shown, strength);

export interface Rain {
  readonly object: THREE.Mesh;
  update(camera: THREE.Camera, seconds: number, strength: number, night?: number, inversion?: number): void;
  dispose(): void;
}

export function createRain(colour: readonly [number, number, number], density = 1): Rain {
  const positions = new Float32Array(RAIN.drops * 12), corners = new Float32Array(RAIN.drops * 8), seeds = new Float32Array(RAIN.drops * 4), index = new Uint16Array(RAIN.drops * 6);
  for (let i = 0; i < RAIN.drops; i++) {
    const place = [Math.random(), Math.random(), Math.random()], seed = Math.random(), first = i * 4;
    for (let corner = 0; corner < 4; corner++) positions.set(place, (first + corner) * 3);
    corners.set([0, -1, 0, 1, 1, -1, 1, 1], i * 8);
    seeds.fill(seed, first, first + 4);
    index.set([first, first + 1, first + 2, first + 2, first + 1, first + 3], i * 6);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aCorner', new THREE.BufferAttribute(corners, 2));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  const tall = { value: 1080 }, viewport = new THREE.Vector4();
  const uniforms = {
    uTall: tall,
    uTime: { value: 0 },
    uCamera: { value: new THREE.Vector3() },
    uVelocity: { value: new THREE.Vector3() },
    uVelocityShare: { value: RAIN.velocityStreakShare },
    uBox: { value: new THREE.Vector3(...RAIN.box) },
    uFall: { value: new THREE.Vector3(...RAIN.fall) },
    uDrift: { value: new THREE.Vector3() },
    uStreak: { value: RAIN.streakSeconds },
    uOpacity: { value: RAIN.opacity as number },
    uNight: { value: 1 },
    uColour: { value: new THREE.Color().setRGB(...colour) },
  };
  const { gust, defocus, veil, lamps, headlights, broken, sky } = RAIN, pair = (values: readonly number[]): string => values.map(n).join(', ');
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    vertexShader: `attribute vec2 aCorner; attribute float aSeed;
uniform float uTall; uniform float uTime; uniform vec3 uCamera; uniform vec3 uVelocity; uniform float uVelocityShare; uniform vec3 uBox; uniform vec3 uFall; uniform float uStreak; uniform float uNight;
uniform vec3 uDrift;
varying vec3 vStreak; varying vec4 vBreak;
void main(){
  vec4 own = fract(aSeed * vec4(17.13, 41.71, 89.37, 157.53));
  vec3 fall = uFall * (0.7 + 0.6 * aSeed);
  vec3 drop = position * uBox + uDrift * (0.7 + 0.6 * aSeed);
  drop.x += sin(uTime * 0.41 + position.z * 3.0) * 0.65;
  vec3 slant = vec3((own.x - 0.5) * ${n(gust.own[0])} + sin(uTime * ${n(gust.pace[0])} + position.z * 19.0) * ${n(gust.swell[0])}, 0.0, (own.y - 0.5) * ${n(gust.own[1])} + cos(uTime * ${n(gust.pace[1])} + position.x * 17.0) * ${n(gust.swell[1])});
  vec3 streak = (fall + slant - uVelocity * uVelocityShare) * uStreak * mix(${pair(RAIN.length)}, own.z);
  vec3 world = uCamera + mod(drop - uCamera + uBox * 0.5, uBox) - uBox * 0.5 - streak * aCorner.x;
  vec4 view = viewMatrix * vec4(world, 1.0);
  vec3 across = cross(mat3(viewMatrix) * streak, view.xyz);
  float reach = length(view.xyz), over = (world.y - uCamera.y) / max(reach, 0.1);
  float least = ${n(RAIN.leastPixels * 2)} * max(-view.z, 0.1) / max(projectionMatrix[1][1] * uTall, 1.0);
  float wide = max(${n(RAIN.widthMetres)}, least);
  float held = ${n(RAIN.widthMetres)} / wide;
  float drawn = wide + ${n(defocus.metres)} * (1.0 - smoothstep(${n(defocus.from)}, ${n(defocus.to)}, reach)) + ${n(veil.metres)} * smoothstep(${n(veil.from)}, ${n(veil.to)}, reach);
  view.xyz += across / max(length(across), 0.00001) * aCorner.y * drawn;
  float spread = pow(max(wide / drawn, 0.0), ${n(RAIN.keeps)});
  vec2 pool = world.xz * ${n(Math.PI * 2 / lamps.apart)};
  float lamp = smoothstep(-0.2, 0.75, sin(pool.x + 1.7 * sin(pool.y * 0.37)) * sin(pool.y + 1.3 * sin(pool.x * 0.53)));
  float lit = mix(1.0, mix(${n(lamps.dim)}, ${n(lamps.lit)}, lamp), uNight * (1.0 - smoothstep(${pair(lamps.top)}, world.y - uCamera.y)));
  float ahead = max(-view.z, 0.1);
  float beam = uNight * smoothstep(${pair(headlights.near)}, -view.z) * (1.0 - smoothstep(${pair(headlights.far)}, -view.z)) * (1.0 - smoothstep(${pair(headlights.wide)}, abs(view.x) / ahead)) * (1.0 - smoothstep(${pair(headlights.high)}, view.y / ahead));
  float against = mix(mix(1.0, ${n(sky.share)}, uNight * smoothstep(${n(sky.from)}, ${n(sky.to)}, over)), 1.0, beam);
  float bright = mix(${pair(RAIN.bright)}, own.w * own.w);
  vStreak = vec3(aCorner, min(held * spread * bright * lit * (1.0 + ${n(headlights.gain)} * beam) * against, 2.4) * smoothstep(${pair(RAIN.near)}, reach) * (1.0 - smoothstep(${pair(RAIN.far)}, reach)));
  vBreak = vec4(mix(${pair(broken.turns)}, own.x), ${n(broken.deep)} * own.y, own.z * 6.2832, beam);
  gl_Position = projectionMatrix * view;
}`,
    fragmentShader: `uniform float uOpacity; uniform vec3 uColour; varying vec3 vStreak; varying vec4 vBreak;
void main(){
  float soft = (1.0 - vStreak.y * vStreak.y) * 4.0 * vStreak.x * (1.0 - vStreak.x);
  float along = vStreak.x * vBreak.x + vBreak.z;
  float wobble = vBreak.y * (1.0 - smoothstep(${pair(broken.gone)}, fwidth(along)));
  float beads = 1.0 - wobble * (0.5 + 0.5 * sin(along) * sin(along * 0.43 + 1.7));
  vec3 colour = uColour * mix(vec3(1.0), vec3(${pair(headlights.warm)}) * 1.35, vBreak.w);
  gl_FragColor = vec4(colour, min(uOpacity * vStreak.z * soft * beads, 0.85));
}`,
  });
  geometry.setDrawRange(0, Math.round(RAIN.drops * Math.max(0, Math.min(1, density))) * 6);
  const object = new THREE.Mesh(geometry, material);
  object.frustumCulled = false;
  object.onBeforeRender = (renderer) => { tall.value = Math.max(1, renderer.getCurrentViewport(viewport).w); };
  const current = new THREE.Vector3();
  const previous = new THREE.Vector3();
  let lastSeconds = Number.NaN;
  return {
    object,
    update(camera, seconds, strength, night = 1, inversion = 0) {
      current.setFromMatrixPosition(camera.matrixWorld);
      const dt = seconds - lastSeconds;
      const [windX, speed, windZ] = RAIN.fall, axis = camera.matrixWorld.elements;
      const across = speed * Math.sin(inversion) / Math.max(0.001, Math.hypot(axis[8], axis[10]));
      const fall = uniforms.uFall.value.set(windX - axis[10] * across, speed * Math.cos(inversion), windZ + axis[8] * across);
      if (Number.isFinite(dt)) uniforms.uDrift.value.addScaledVector(fall, dt);
      else uniforms.uDrift.value.copy(fall).multiplyScalar(seconds);
      if (Number.isFinite(dt) && dt > RAIN.minDeltaSeconds && dt < RAIN.maxDeltaSeconds) {
        const dx = current.x - previous.x, dy = current.y - previous.y, dz = current.z - previous.z;
        const jump = Math.hypot(dx, dy, dz);
        if (jump <= RAIN.teleportMetres) {
          const speed = jump / dt;
          const cap = speed > RAIN.maxCameraSpeed ? RAIN.maxCameraSpeed / speed : 1;
          uniforms.uVelocity.value.set(
            damp(uniforms.uVelocity.value.x, (dx / dt) * cap, RAIN.velocityDampRate, dt),
            damp(uniforms.uVelocity.value.y, (dy / dt) * cap, RAIN.velocityDampRate, dt),
            damp(uniforms.uVelocity.value.z, (dz / dt) * cap, RAIN.velocityDampRate, dt),
          );
        } else {
          uniforms.uVelocity.value.set(0, 0, 0);
        }
      } else {
        uniforms.uVelocity.value.set(0, 0, 0);
      }
      previous.copy(current);
      lastSeconds = seconds;
      uniforms.uTime.value = seconds;
      uniforms.uCamera.value.copy(current);
      uniforms.uNight.value = night;
      const shown = rainShown(strength);
      uniforms.uOpacity.value = RAIN.opacity * shown;
      object.visible = shown > RAIN.visibleThreshold;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
