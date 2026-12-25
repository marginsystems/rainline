import * as THREE from 'three';
import { mod, smoothstep } from '../../../sim/math.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { POINT_GLSL, POINT_SCALE } from '../../render/point-size.ts';
import { between, seededRandom } from '../random.ts';
import { glslNumber as glsl } from './glsl.ts';
import { LAND } from './ground-plan.ts';
import { festivalClock } from './festival-clock.ts';
import type { LandmarkMaker } from './landmarks.ts';

export const FIREWORKS = {
  seed: 7641,
  shells: [
    { station: 1550, side: -109, height: 56, speed: 33, time: 0, coral: 0.13 },
    { station: 1682, side: 72, height: 78, speed: 30, time: 1.13, coral: 0.04 },
    { station: 1642, side: -77, height: 71, speed: 27, time: 2.16, coral: 0.72 },
    { station: 1590, side: -136, height: 48, speed: 23, time: 2.72, coral: 0.12 },
    { station: 1670, side: 66, height: 60, speed: 24, time: 4.03, coral: 0.42 },
  ],
  cycle: 5.35,
  begin: [1050, 1180],
  end: [1430, 1530],
  pace: 50,
  anchor: 1220,
  night: 0.52,
  rise: 1.65,
  stars: 72,
  trail: 24,
  streak: 38,
  interval: 0.021,
  drift: 1.8,
  drag: 0.84,
  gravity: 9.81,
  jitter: 0.23,
  radius: [0.67, 1.1],
  lifetime: [1.75, 2.68],
  burn: [0.63, 1.15],
  gold: [4.8, 2.34, 0.63],
  coral: [4.3, 0.74, 0.38],
  pixels: [4.5, 16],
  diameter: 1.95,
  order: -4,
} as const;

const show = FIREWORKS;

function stars(track: Track): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry(), random = seededRandom(show.seed);
  const positions: number[] = [], paths: number[] = [], times: number[] = [], tones: number[] = [];
  for (const shell of show.shells) {
    const here = frameAlong(track, shell.station, { x: 0, z: 0, tx: 0, tz: 0, nx: 0, nz: 0 });
    const x = here.x + here.nx * shell.side, z = here.z + here.nz * shell.side;
    for (let star = 0; star <= show.stars; star++) {
      const tracer = star === show.stars, count = tracer ? show.streak : show.trail;
      const up = 2 * random() - 1, angle = random() * Math.PI * 2;
      const speed = shell.speed * between(random, ...show.radius), out = Math.sqrt(1 - up * up) * speed;
      const life = between(random, ...show.lifetime), delay = tracer ? 0 : random() * show.jitter;
      const colour = !tracer && random() < shell.coral ? show.coral : show.gold;
      const burn = between(random, ...show.burn);
      for (let i = 0; i < count; i++) {
        positions.push(x, shell.height, z);
        paths.push(Math.sin(angle) * out, up * speed, Math.cos(angle) * out, tracer ? 1 : 0);
        times.push(shell.time + delay, life, i * show.interval, i / count);
        tones.push(colour[0] * burn, colour[1] * burn, colour[2] * burn);
      }
    }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aPath', new THREE.Float32BufferAttribute(paths, 4));
  geometry.setAttribute('aTime', new THREE.Float32BufferAttribute(times, 4));
  geometry.setAttribute('aTone', new THREE.Float32BufferAttribute(tones, 3));
  return geometry;
}

const VERTEX = `attribute vec4 aPath;
attribute vec4 aTime;
attribute vec3 aTone;
uniform float uClock;
uniform float uHeight;
uniform float uLight;
varying vec3 vTone;
${POINT_GLSL}
void main(){
  float rise = ${glsl(show.rise)}, gravity = ${glsl(show.gravity)};
  float age = mod(uClock - aTime.x - aTime.z + rise, ${glsl(show.cycle)}) - rise;
  bool tracer = aPath.w > 0.5;
  if ((tracer && age >= 0.0) || (!tracer && (age < 0.0 || age >= aTime.y))) {
    vTone = vec3(0.0);
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    pointSize(1.0);
    return;
  }
  vec3 at = position;
  float burn;
  if (tracer) {
    float t = age + rise;
    at.y = mix(${glsl(LAND.seaLevel)}, position.y, t / rise) - 0.5 * gravity * t * age;
    at.z += age * ${glsl(show.drift)};
    burn = smoothstep(0.0, 0.25, t) * (1.0 - smoothstep(-0.18, 0.0, age));
  } else {
    float drag = ${glsl(show.drag)}, travel = (1.0 - exp(-drag * age)) / drag;
    at += aPath.xyz * travel;
    at.z += ${glsl(show.drift)} * age;
    at.y -= gravity * (age - travel) / drag;
    burn = smoothstep(0.0, 0.22, age) * (1.0 - smoothstep(0.42, 1.0, age / aTime.y));
  }
  vec4 eye = modelViewMatrix * vec4(at, 1.0);
  float trail = aTime.w, head = exp(-trail * 14.0);
  float size = ${glsl(show.diameter)} * (0.62 + 0.38 * head) * uHeight * projectionMatrix[1][1] * 0.5 / max(-eye.z, 1.0);
  float cover = pointSize(clamp(size, ${show.pixels.map(glsl).join(', ')}));
  float heat = head + 0.29 * (1.0 - trail) * (1.0 - trail);
  float air = exp(-dot(eye.xyz, eye.xyz) * 0.000002);
  vTone = aTone * mix(vec3(1.0, 0.32, 0.1), vec3(1.0), 1.0 - trail) * heat * air * uLight * burn * cover;
  gl_Position = projectionMatrix * eye;
}`;

const FRAGMENT = `varying vec3 vTone;
void main(){
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = dot(p, p);
  float glow = exp(-d * 14.0) + 0.18 * exp(-d * 3.5);
  gl_FragColor = vec4(vTone * glow * (1.0 - smoothstep(0.6, 1.0, d)), 1.0);
}`;

export const buildFestaFireworks: LandmarkMaker = ({ track, stage }) => {
  const group = new THREE.Group();
  const uniforms = { uClock: { value: 0 }, uLight: { value: 0 }, uHeight: { value: 1 }, uPointScale: POINT_SCALE };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
  const sparks = new THREE.Points(stars(track), material);
  sparks.frustumCulled = false;
  sparks.renderOrder = show.order;
  group.name = 'Festa fireworks';
  group.add(sparks);
  group.visible = false;
  const display = festivalClock();
  return {
    group, overlays: [sparks],
    update(view) {
      const { station, night } = view;
      const strength = smoothstep(...show.begin, station) * (1 - smoothstep(...show.end, station)) * smoothstep(show.night, 1, night);
      uniforms.uLight.value = display.advance(view, strength, (station - show.anchor) / show.pace);
      uniforms.uClock.value = mod(display.seconds, show.cycle);
      group.visible = uniforms.uLight.value > 0;
      if (group.visible) uniforms.uHeight.value = stage.drawnSize().height;
    },
  };
};
