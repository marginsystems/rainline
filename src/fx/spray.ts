import * as THREE from 'three';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../render/reflection.ts';
import { between, seededRandom } from '../world/random.ts';
import { glslNumber as number, glslVector as vector } from '../world/mirage/glsl.ts';
import { CLEAR_GLSL, drawFor, HOLDS_WATER, type CraftUniforms } from './craft-light.ts';
import { TRAIL } from './craft-trail.ts';
import { SOURCE_COUNT, THROW, THROW_GLSL } from './spray-shape.ts';

export const SPRAY = {
  seed: 40917,
  sources: [0.42, 0.74, 0.84, 1],
  drops: { count: [9800, 2800], burst: [5200, 1600], cluster: 14, string: 0.1, loose: 0.03, phase: 0.025, radius: [0.0022, 0.0105], most: 0.0026, few: 3.4, shutter: 0.0046, least: 0.62, alpha: 0.95, thinner: 0.55, edge: 2.1, jitter: [0.55, 0.7, 0.16], drag: [0.45, 1.5], rim: 0.6, order: 2.15 },
  mist: { count: [210, 60], burst: [120, 40], wide: [0.2, 0.55], grows: [0.9, 2.3], burstWide: [0.3, 0.8], burstGrows: [1, 2.4], long: [2.6, 4.6], shutter: 0.011, tile: [1.7, 4.2], opacity: 0.36, burstOpacity: 0.3, drag: [2.6, 5], rim: 0.9, order: 1.95, wash: { wide: 3.3, long: 0.3, opacity: 0.2, body: [0.5, 0.75, 0.34] } },
  life: { run: [0.24, 0.7], burst: [0.75, 1.5], mist: [0.4, 1.05], burstMist: [0.9, 2.3] },
  open: 0.03,
  close: 0.5,
  near: { drops: [0.7, 2.2], mist: [1, 3.6] },
  sea: { mist: 0.3, under: 0.03 },
  light: { spark: [0.55, 1.5], drop: 0.78, mist: 0.5 },
} as const;

const { drops, mist, life, light, near, sea } = SPRAY, pair = (values: readonly number[]): string => values.map(number).join(', ');
const pick = (value: string): string => SPRAY.sources.slice(0, SOURCE_COUNT - 1).reduceRight((rest, until, source) => `(${value} < ${number(until)} ? ${source} : ${rest})`, String(SOURCE_COUNT - 1));

const LAUNCH = `${THROW_GLSL}
${CLEAR_GLSL}
attribute vec4 aSeed;
attribute vec4 aLuck;
uniform vec3 uEyeSpeed;
uniform float uTall;
struct Drop { vec3 place; vec3 now; float age; float share; float hard; bool shown; };
void vanish(){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }
Drop launched(vec2 run, vec2 burst, float rim, vec2 drags, float coarse){
  Drop drop;
  drop.shown = false;
  drop.place = drop.now = vec3(0.0);
  drop.age = drop.share = 0.0;
  drop.hard = 0.0;
  float side = aSeed.z < 0.5 ? -1.0 : 1.0;
#ifdef BURST
  float lasts = mix(burst.x, burst.y, aSeed.y), u = aSeed.x * rim, born = crownBorn(u), age = uClock - born;
  if (age <= 0.0 || age >= lasts || !trailHolds(born)) return drop;
  Strike made = crowned(side, aLuck.x, u, vec4(aLuck.yzw, 1.0));
#else
  float lasts = mix(run.x, run.y, aSeed.y), cycle = floor(uClock / lasts + aSeed.x), born = (cycle - aSeed.x) * lasts, age = uClock - born;
  vec4 luck = fract(aLuck + cycle * vec4(0.7548777, 0.5698403, 0.6180340, 0.3247180));
  if (!trailHolds(born)) return drop;
  float back = trailSince(born);
  Strike made;
  if (trailMix(2, back).y > 0.002) {
    made = struck(${pick('aSeed.w')}, side, pow(max(luck.x, 0.0), ${number(drops.edge)}), back);
    made.speed *= 1.0 + (luck.yzw - 0.5) * ${vector(drops.jitter)};
  } else made = torn(side, luck, back);
  if (fract(aLuck.w * 7.31 + aSeed.y * 3.77 + cycle * 0.6180340) >= made.keep) return drop;
#endif
  drop.place = flown(made.from, made.speed, mix(drags.y, drags.x, coarse), age, drop.now);
  if (made.hard < 0.5 && drop.place.y < SEA - ${number(sea.under)}) return drop;
  drop.age = age;
  drop.share = age / lasts;
  drop.hard = made.hard;
  drop.shown = true;
  return drop;
}
vec3 litDrop(vec3 place, float bright){
  float ahead = pow(max(dot(normalize(place - cameraPosition), SUN_WAY), 0.0), 6.0);
  return sunTone() * bright * (1.0 + 1.1 * ahead) + skyTone();
}`;

export const DROP_VERTEX = `${LAUNCH}
varying vec2 vAt;
varying vec4 vTone;
void main(){
  vAt = position.xy;
  vTone = vec4(0.0);
  float coarse = pow(max(fract(aLuck.z * 13.7 + aSeed.x * 5.3 + aLuck.x * 29.1), 0.0), ${number(drops.few)});
  Drop drop = launched(vec2(${pair(life.run)}), vec2(${pair(life.burst)}), ${number(drops.rim)}, vec2(${pair(drops.drag)}), 0.2 + 0.8 * coarse);
  if (!drop.shown) { vanish(); return; }
  vec3 streak = (drop.now - uEyeSpeed) * ${number(drops.shutter * 0.5)};
  vec4 a = projectionMatrix * viewMatrix * vec4(drop.place - streak, 1.0), b = projectionMatrix * viewMatrix * vec4(drop.place + streak, 1.0);
  if (min(a.w, b.w) < ${number(near.drops[0])}) { vanish(); return; }
  vec2 grid = vec2(uTall * projectionMatrix[1][1] / projectionMatrix[0][0], uTall) * 0.5, from = a.xy / a.w * grid, to = b.xy / b.w * grid, line = to - from;
  float longer = length(line), depth = 0.5 * (a.w + b.w), radius = min(mix(${pair(drops.radius)}, coarse) * 0.5 * projectionMatrix[1][1] / depth, ${number(drops.most)}) * uTall, drawn = max(radius, ${number(drops.least)});
  vec2 way = longer > 0.01 ? line / longer : vec2(1.0, 0.0), across = vec2(-way.y, way.x), place = (position.x < 0.0 ? from - way * drawn : to + way * drawn) + across * position.y * drawn;
  vec4 end = position.x < 0.0 ? a : b;
  gl_Position = vec4(place / grid * end.w, end.z, end.w);
  float alpha = ${number(drops.alpha)} * min(radius / drawn, 1.0) * pow(max(2.0 * drawn / (2.0 * drawn + longer), 0.0), ${number(drops.thinner)}) * clearView(drop.place);
  alpha *= smoothstep(0.0, ${number(SPRAY.open)}, drop.age) * (1.0 - smoothstep(${number(SPRAY.close)}, 1.0, drop.share)) * smoothstep(${pair(near.drops)}, depth);
  float spark = mix(${pair(light.spark)}, fract(aLuck.y * 17.3 + aSeed.x * 91.7));
  vTone = vec4(throughAir(litDrop(drop.place, spark * ${number(light.drop)}) * mix(1.0, 0.6, max(drop.hard, 0.0)), depth), alpha);
}`;

export const DROP_FRAGMENT = `varying vec2 vAt;
varying vec4 vTone;
void main(){
  float alpha = vTone.a * (1.0 - smoothstep(0.25, 1.0, abs(vAt.y) / max(1.0 - vAt.x * vAt.x, 0.05)));
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(vTone.rgb * alpha, alpha);
}`;

export const MIST_VERTEX = `${LAUNCH}
varying vec2 vAt;
varying vec2 vPart;
varying vec4 vTone;
varying vec3 vWear;
void main(){
  vAt = position.xy;
  vPart = vec2(0.0);
  vWear = vec3(0.0);
  vTone = vec4(0.0);
  Drop drop = launched(vec2(${pair(life.mist)}), vec2(${pair(life.burstMist)}), ${number(mist.rim)}, vec2(${pair(mist.drag)}), aLuck.z);
  if (!drop.shown || drop.hard > 0.5) { vanish(); return; }
#ifdef BURST
  float wide = mix(${pair(mist.burstWide)}, aLuck.x) + mix(${pair(mist.burstGrows)}, aLuck.y) * drop.age, alpha = ${number(mist.burstOpacity)};
#else
  float wide = mix(${pair(mist.wide)}, aLuck.x) + mix(${pair(mist.grows)}, aLuck.y) * drop.age, alpha = ${number(mist.opacity)};
#endif
  float wash = step(drop.hard, -0.5);
  wide *= mix(1.0, ${number(mist.wash.wide)}, wash);
  alpha *= mix(1.0, ${number(mist.wash.opacity)}, wash);
  vec4 seen = viewMatrix * vec4(drop.place, 1.0);
  vec2 flight = (viewMatrix * vec4(drop.now / max(length(drop.now), 0.5), 0.0)).xy, smeared = (viewMatrix * vec4(drop.now - uEyeSpeed, 0.0)).xy * ${number(mist.shutter * 0.5)};
  vec2 stretch = flight * wide * mix(${pair(mist.long)}, aLuck.w) * mix(0.5, ${number(mist.wash.long)}, wash) + smeared * (dot(flight, smeared) < 0.0 ? -1.0 : 1.0);
  float metres = length(stretch);
  vec2 way = metres > 0.02 ? stretch / metres : vec2(0.8, 0.6), halves = vec2(wide * 0.5 + metres, wide * 0.5);
  vec2 offset = way * position.x * halves.x + vec2(-way.y, way.x) * position.y * halves.y;
  vec3 place = drop.place + transpose(mat3(viewMatrix)) * vec3(offset, 0.0);
  gl_Position = projectionMatrix * vec4(seen.xy + offset, seen.zw);
  vPart = position.yx * halves.yx / ${vector(mist.tile)} + fract(aLuck.xy * 31.7 + aSeed.yw * 17.3);
  vWear = vec3(drop.share, (place.y - SEA) / ${number(sea.mist)}, wash);
  alpha *= smoothstep(0.0, ${number(SPRAY.open)}, drop.age) * (1.0 - smoothstep(0.35, 1.0, drop.share)) * smoothstep(${pair(near.mist)}, -seen.z) * clearView(drop.place);
  vTone = vec4(throughAir(litDrop(drop.place, ${number(light.mist)}), -seen.z), alpha);
}`;

export const MIST_FRAGMENT = `uniform sampler2D tSpray;
varying vec2 vAt;
varying vec2 vPart;
varying vec4 vTone;
varying vec3 vWear;
void main(){
  vec3 one = texture2D(tSpray, vPart).rgb, two = texture2D(tSpray, vPart * vec2(0.46, 0.38) + 0.29).rgb;
  float inside = 1.0 - dot(vAt, vAt), dense = two.b * 0.62 + one.r * 0.34 + one.b * 0.24 + (inside - 1.0) * 0.72 - vWear.x * 0.22;
  dense = mix(dense, two.b * ${number(mist.wash.body[0])} + inside * ${number(mist.wash.body[1])} - ${number(mist.wash.body[2])}, vWear.z);
  float alpha = vTone.a * smoothstep(0.02, 0.62, dense) * smoothstep(0.0, 0.22, inside) * clamp(vWear.y + 0.25, 0.0, 1.0);
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(vTone.rgb * mix(mix(0.82, 1.1, one.g), 1.0, vWear.z) * alpha, alpha);
}`;

export function sprayGeometry(count: number, cluster: number, seed: number = SPRAY.seed): THREE.InstancedBufferGeometry {
  const random = seededRandom(seed), geometry = new THREE.InstancedBufferGeometry(), seeds = new Float32Array(count * 4), lucks = new Float32Array(count * 4), first = [0, 0, 0, 0], luck = [0, 0, 0, 0], lean = [0, 0, 0, 0];
  for (let i = 0; i < count; i++) {
    const at = i % cluster / cluster;
    if (i % cluster === 0) for (let k = 0; k < 4; k++) {
      first[k] = random();
      luck[k] = random();
      lean[k] = between(random, -1, 1);
    }
    for (let k = 0; k < 4; k++) {
      seeds[i * 4 + k] = first[k] ?? 0;
      const value = (luck[k] ?? 0) + (cluster > 1 ? at * (lean[k] ?? 0) * drops.string + between(random, -1, 1) * drops.loose : 0);
      lucks[i * 4 + k] = Math.min(1, Math.max(0, value));
    }
    if (cluster > 1) seeds[i * 4] = Math.min(1, Math.max(0, (first[0] ?? 0) + (random() - 0.5) * drops.phase));
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  geometry.setAttribute('aLuck', new THREE.InstancedBufferAttribute(lucks, 4));
  geometry.instanceCount = count;
  return geometry;
}

export interface Sprays {
  readonly running: readonly (readonly THREE.Mesh[])[];
  readonly bursts: readonly (readonly THREE.Mesh[])[];
}

export function buildSprays(uniforms: CraftUniforms): Sprays {
  const make = (name: string, vertexShader: string, fragmentShader: string, counts: readonly [number, number], cluster: number, order: number, burst: boolean): THREE.Mesh[] => {
    const own = { value: 0 }, material = new THREE.ShaderMaterial({ name, uniforms: { ...uniforms, uOwn: own }, vertexShader, fragmentShader, defines: burst ? { BURST: 1 } : {}, fog: true, side: THREE.DoubleSide, ...HOLDS_WATER });
    const [mine, theirs] = counts.map((count) => sprayGeometry(count, cluster));
    return Array.from({ length: TRAIL.bodies }, (_, body) => {
      const mesh = new THREE.Mesh(body === 0 ? mine : theirs, material);
      mesh.name = `${name}-${body}`;
      mesh.renderOrder = order;
      mesh.layers.set(UNREFLECTED_LAYER);
      if (cluster === 1) mesh.layers.enable(WATER_LAYER);
      drawFor(mesh, material, uniforms, body, own);
      return mesh;
    });
  };
  const kinds = (burst: boolean): THREE.Mesh[][] => {
    const at = burst ? 'burst' : 'count', before = burst ? 'craft-burst' : 'craft';
    return [make(`${before}-mist`, MIST_VERTEX, MIST_FRAGMENT, mist[at], 1, mist.order, burst), make(`${before}-drops`, DROP_VERTEX, DROP_FRAGMENT, drops[at], drops.cluster, drops.order, burst)];
  };
  const byBody = (made: readonly (readonly THREE.Mesh[])[]): THREE.Mesh[][] => Array.from({ length: TRAIL.bodies }, (_, body) => made.flatMap((kind) => kind[body] ?? []));
  return { running: byBody(kinds(false)), bursts: byBody(kinds(true)) };
}

export const SPRAY_LASTS = { run: Math.max(life.run[1], life.mist[1]), burst: Math.max(life.burst[1], life.burstMist[1]) + THROW.crown.over } as const;
