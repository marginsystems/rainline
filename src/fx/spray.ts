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
  drops: { count: [12000, 3400], burst: [6400, 1900], cluster: 12, string: 0.13, loose: 0.06, phase: 0.03, radius: [0.002, 0.0084], most: 0.0017, few: 3.8, shutter: 0.0038, least: 0.62, alpha: 0.86, thinner: 0.8, clears: 0.12, edge: 2.1, jitter: [0.5, 0.5, 0.16], drag: [0.45, 1.5], rim: 0.6, order: 2.15 },
  mist: { count: [260, 75], burst: [150, 50], wide: [0.36, 0.95], grows: [1.8, 3.6], burstWide: [0.5, 1.2], burstGrows: [1.4, 3.2], high: [0.8, 1.75], beside: { high: 0.82, opacity: 0.56, wide: 1 }, astern: { high: 1, opacity: 0.72, wide: 1.4 }, long: [0.2, 0.6], shutter: 0.011, patch: [0.4, 0.32], opacity: 0.39, burstOpacity: 0.34, drag: [4.4, 7.6], rim: 0.9, order: 2.02, tail: 1.4, second: [0.52, 0.46], torn: [1.3, 2.4, 0.95, 0.3], dense: 0.86, fades: 1, corner: 0.72, lit: { shade: [0.6, 0.72, 0.82], sun: [1.2, 1.17, 1.12], round: 0.8, wrap: 0.35 }, sources: [0.36, 0.5, 0.58, 1], wash: { wide: 1.9, long: 0.3, opacity: 0.17, body: [0.72, 0.62, 0.42] } },
  life: { run: [0.24, 0.7], burst: [0.75, 1.5], mist: [0.34, 0.95], burstMist: [0.9, 2.3] },
  open: 0.03,
  gathers: [0.02, 0.13],
  body: { half: [0.95, 2.3], from: 0.06, reach: 0.42 },
  close: 0.5,
  near: { drops: [0.7, 2.2], mist: [1, 3.6] },
  sea: { mist: 0.3, under: 0.03 },
  light: { spark: [0.55, 1.5], drop: 0.78, mist: 0.74 },
} as const;

const { drops, mist, life, light, near, sea } = SPRAY, pair = (values: readonly number[]): string => values.map(number).join(', ');
const pick = (value: string, sources: readonly number[]): string => sources.slice(0, SOURCE_COUNT - 1).reduceRight((rest, until, source) => `(${value} < ${number(until)} ? ${source} : ${rest})`, String(SOURCE_COUNT - 1));

const launch = (sources: readonly number[], tail: number): string => `${THROW_GLSL}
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
    made = struck(${pick('aSeed.w', sources)}, side, pow(max(luck.x, 0.0), ${number(drops.edge)}), back);
    made.speed *= 1.0 + (luck.yzw - 0.5) * ${vector(drops.jitter)};
    made.speed.y *= aSeed.w < ${number(sources.at(-2) ?? 1)} ? 1.0 : ${number(tail)};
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

export const DROP_VERTEX = `${launch(SPRAY.sources, 1)}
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
  float alpha = ${number(drops.alpha)} * min(radius / drawn, 1.0) * pow(max(2.0 * drawn / (2.0 * drawn + longer), 0.0), ${number(drops.thinner)}) * smoothstep(${number(drops.clears)}, 1.0, clearView(drop.place));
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

export const MIST_VERTEX = `${launch(mist.sources, mist.tail)}
varying vec2 vAt;
varying vec2 vPart;
varying vec4 vTone;
varying vec3 vWear;
varying vec3 vSun;
void main(){
  vAt = position.xy;
  vPart = vec2(0.0);
  vWear = vSun = vec3(0.0);
  vTone = vec4(0.0);
  Drop drop = launched(vec2(${pair(life.mist)}), vec2(${pair(life.burstMist)}), ${number(mist.rim)}, vec2(${pair(mist.drag)}), aLuck.z);
  if (!drop.shown || drop.hard > 0.5) { vanish(); return; }
#ifdef BURST
  float wide = mix(${pair(mist.burstWide)}, aLuck.x) + mix(${pair(mist.burstGrows)}, aLuck.y) * drop.age, alpha = ${number(mist.burstOpacity)};
#else
  vec3 flank = aSeed.w < ${number(mist.sources[2])} ? ${vector([mist.beside.high, mist.beside.opacity, mist.beside.wide])} : ${vector([mist.astern.high, mist.astern.opacity, mist.astern.wide])};
  float wide = (mix(${pair(mist.wide)}, aLuck.x) + mix(${pair(mist.grows)}, aLuck.y) * drop.age) * flank.z, alpha = ${number(mist.opacity)} * flank.y * (1.0 - smoothstep(${pair(mist.high)}, (drop.place.y - SEA) / flank.x));
#endif
  float wash = step(drop.hard, -0.5);
  wide *= mix(1.0, ${number(mist.wash.wide)}, wash);
  alpha *= mix(1.0, ${number(mist.wash.opacity)}, wash);
  vec4 seen = viewMatrix * vec4(drop.place, 1.0);
  vec2 flight = (viewMatrix * vec4(drop.now / max(length(drop.now), 0.5), 0.0)).xy, smeared = (viewMatrix * vec4(drop.now - uEyeSpeed, 0.0)).xy * ${number(mist.shutter * 0.5)};
  vec2 stretch = flight * wide * mix(${pair(mist.long)}, aLuck.w) * mix(0.5, ${number(mist.wash.long)}, wash) + smeared * (dot(flight, smeared) < 0.0 ? -1.0 : 1.0);
  float metres = length(stretch);
  vec2 way = metres > 0.02 ? stretch / metres : vec2(0.8, 0.6), halves = vec2(wide * 0.5 + metres, wide * 0.5);
  vec3 sunward = mat3(viewMatrix) * SUN_WAY;
  vSun = vec3(dot(sunward.xy, way), dot(sunward.xy, vec2(-way.y, way.x)), sunward.z);
  vec2 offset = way * position.x * halves.x + vec2(-way.y, way.x) * position.y * halves.y;
  vec3 place = drop.place + transpose(mat3(viewMatrix)) * vec3(offset, 0.0);
  gl_Position = projectionMatrix * vec4(seen.xy + offset, seen.zw);
  vPart = position.yx * ${vector(mist.patch)} * mix(0.75, 1.25, fract(aLuck.w * 5.3 + aSeed.x * 3.1)) + fract(aLuck.xy * 31.7 + aSeed.yw * 17.3);
  vWear = vec3(drop.share, (place.y - SEA) / ${number(sea.mist)}, wash);
  vec4 car = trailAt(0, 0);
  vec2 off = drop.place.xz - car.xz, ahead = vec2(sin(car.w), cos(car.w));
  float room = length(max(abs(vec2(dot(off, vec2(ahead.y, -ahead.x)), dot(off, ahead))) - ${vector(SPRAY.body.half)}, 0.0));
  alpha *= smoothstep(${number(SPRAY.body.from)}, ${number(SPRAY.body.from)} + ${number(SPRAY.body.reach)} * wide, room);
  alpha *= smoothstep(${pair(SPRAY.gathers)}, drop.age) * (1.0 - smoothstep(0.35, 1.0, drop.share)) * smoothstep(${pair(near.mist)}, -seen.z) * clearView(drop.place) * clearView(mix(drop.place, place, ${number(mist.corner)}));
  vTone = vec4(throughAir(litDrop(drop.place, ${number(light.mist)}), -seen.z), alpha);
}`;

export const MIST_FRAGMENT = `uniform sampler2D tSpray;
varying vec2 vAt;
varying vec2 vPart;
varying vec4 vTone;
varying vec3 vWear;
varying vec3 vSun;
void main(){
  vec3 one = texture2D(tSpray, vPart).rgb, two = texture2D(tSpray, vPart * ${vector(mist.second)} + 0.29).rgb;
  float inside = 1.0 - dot(vAt, vAt), dense = (two.b - 0.5) * ${number(mist.torn[0])} + (one.b - 0.5) * ${number(mist.torn[1])} + inside * ${number(mist.torn[2])} - ${number(mist.torn[3])} - vWear.x * 0.22;
  dense = mix(dense, two.b * ${number(mist.wash.body[0])} + inside * ${number(mist.wash.body[1])} - ${number(mist.wash.body[2])}, vWear.z);
  float alpha = vTone.a * smoothstep(0.0, ${number(mist.dense)}, dense) * smoothstep(0.0, ${number(mist.fades)}, inside) * clamp(vWear.y + 0.25, 0.0, 1.0);
  if (alpha < 0.003) discard;
  vec3 bulge = vec3((vAt + (vec2(one.b, two.b) - 0.5) * 0.7) * ${number(mist.lit.round)}, sqrt(max(inside, 0.0)));
  float lit = smoothstep(-${number(mist.lit.wrap)}, 1.0, dot(bulge, vSun));
  gl_FragColor = vec4(vTone.rgb * mix(mix(${vector(mist.lit.shade)}, ${vector(mist.lit.sun)}, lit), vec3(1.0), vWear.z) * alpha, alpha);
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
