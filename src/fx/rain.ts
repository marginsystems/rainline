import * as THREE from 'three';
import { damp, smoothstep } from '../../sim/math.ts';
import { glslNumber as n } from '../world/mirage/glsl.ts';

export const RAIN = {
  drops: 9000,
  box: [70, 34, 70],
  fall: [-3.5, -17, 1.5],
  streakSeconds: 0.028,
  opacity: 0.36,
  widthMetres: 0.005,
  leastPixels: 1.25,
  faintest: 0.45,
  near: [1.6, 6],
  far: [17, 35],
  sky: { share: 0.3, from: 0.02, to: 0.4 },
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
  update(camera: THREE.Camera, seconds: number, strength: number): void;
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
    uStreak: { value: RAIN.streakSeconds },
    uOpacity: { value: RAIN.opacity as number },
    uColour: { value: new THREE.Color().setRGB(...colour) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `attribute vec2 aCorner; attribute float aSeed;
uniform float uTall; uniform float uTime; uniform vec3 uCamera; uniform vec3 uVelocity; uniform float uVelocityShare; uniform vec3 uBox; uniform vec3 uFall; uniform float uStreak;
varying vec3 vStreak;
void main(){
  vec3 fall = uFall * (0.7 + 0.6 * aSeed);
  vec3 drop = position * uBox + fall * uTime;
  drop.x += sin(uTime * 0.41 + position.z * 3.0) * 0.65;
  vec3 streak = (fall - uVelocity * uVelocityShare) * uStreak * mix(0.55, 1.4, aSeed);
  vec3 world = uCamera + mod(drop - uCamera + uBox * 0.5, uBox) - uBox * 0.5 - streak * aCorner.x;
  vec4 view = viewMatrix * vec4(world, 1.0);
  vec3 across = cross(mat3(viewMatrix) * streak, view.xyz);
  float reach = length(view.xyz), over = (world.y - uCamera.y) / max(reach, 0.1);
  float least = ${n(RAIN.leastPixels * 2)} * max(-view.z, 0.1) / max(projectionMatrix[1][1] * uTall, 1.0);
  float wide = max(${n(RAIN.widthMetres)}, least);
  float held = ${n(RAIN.widthMetres)} / wide;
  view.xyz += across / max(length(across), 0.00001) * aCorner.y * wide;
  vStreak = vec3(aCorner, held * mix(${n(RAIN.faintest)}, 1.0, aSeed) * mix(1.0, ${n(RAIN.sky.share)}, smoothstep(${n(RAIN.sky.from)}, ${n(RAIN.sky.to)}, over)) * smoothstep(${RAIN.near.map(n).join(', ')}, reach) * (1.0 - smoothstep(${RAIN.far.map(n).join(', ')}, reach)));
  gl_Position = projectionMatrix * view;
}`,
    fragmentShader: `uniform float uOpacity; uniform vec3 uColour; varying vec3 vStreak;
void main(){
  float soft = (1.0 - vStreak.y * vStreak.y) * 4.0 * vStreak.x * (1.0 - vStreak.x);
  gl_FragColor = vec4(uColour, uOpacity * vStreak.z * soft);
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
    update(camera, seconds, strength) {
      current.setFromMatrixPosition(camera.matrixWorld);
      const dt = seconds - lastSeconds;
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
