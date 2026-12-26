import * as THREE from 'three';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../render/reflection.ts';
import { glslNumber as number, glslVector as vector } from '../world/mirage/glsl.ts';
import { CLEAR_GLSL, drawFor, HOLDS_WATER, type CraftUniforms } from './craft-light.ts';
import { TRAIL } from './craft-trail.ts';
import { SOURCE_COUNT, THROW, THROW_GLSL } from './spray-shape.ts';

export const SHEET = {
  run: { name: 'craft-sheets', grid: [34, 11], curve: 1.35, order: 2 },
  crown: { name: 'craft-crown', grid: [22, 44], layers: [[1, 1, 1], [0.66, 1.2, 0.55]], order: 2.05, step: [0.05, 0.03], across: 7.2, along: 1.35 },
  tile: [2.7, 3.3],
  second: { scale: [2.3, 2.1], shift: [0.37, 0.61], share: 0.4, spread: 1.95, lumps: 0.7 },
  wear: { from: -0.4, to: 1.04, curve: 0.8, rim: [0.5, 0.3, 0.6], root: 0.42, soft: [0.24, 0.18] },
  even: [0.012, 0.05],
  thick: { from: 1.1, to: 0.26, curve: 0.5, streaks: [0.8, 1], rim: 0.3, body: [0.34, 1] },
  folds: { step: 0.055, high: [2.2, 2.6], shade: [0.34, 0.8], tile: 2.3, lean: [0.8, -0.6], deep: 0.5, tint: [0.84, 0.95, 1.04], crown: [0.36, 0.42] },
  tube: { round: 1.15, solid: 0.94, even: 0.6, edge: [0.42, 0.8], white: 0.75, faces: [0.1, 0.5] },
  side: 0.16,
  leaves: 0.05,
  faces: [0.03, 0.2],
  lumpy: { most: 0.92, by: 0.2 },
  lands: { high: [0.04, 0.3], from: [0.1, 0.4] },
  tears: { high: [0.8, 2.1], more: 0.95 },
  haze: { most: 0.22, from: 0.2 },
  near: [0.55, 2.1],
  under: [0, 0.75, 0.6],
  crownWear: { from: -0.12, to: 1.06, curve: 0.95, rim: 0.42, ends: 0.55, faces: [0, 0.3], scale: [1.42, 0.8], lumps: [0.24, 0.4], soft: [0.2, 0.1] },
  crownBody: 0.78,
  light: { onto: 0.86, through: 0.66, dims: 0.72, ahead: [7, 0.95], cavity: [0.4, 1.08], under: 0.66 },
} as const;

const { run, crown, wear, thick, haze, second, folds, crownWear, tube, light } = SHEET, pair = (values: readonly number[]): string => values.map(number).join(', ');

const VERTEX = `${THROW_GLSL}
${CLEAR_GLSL}
attribute vec4 aLayer;
varying vec4 vSheet;
varying vec4 vWear;
varying vec3 vPlace;
varying vec3 vNormal;
varying vec3 vBeside;
#ifdef BURST
vec3 crownAt(float side, float v, float u){
  Strike made = crowned(side, v, u, vec4(0.0));
  vec3 now, away = made.speed;
  away.y *= aLayer.z;
  return flown(made.from, away, made.drag, max(uClock - crownBorn(u), 0.0), now);
}
#endif
void main(){
  float u = position.x, v = position.y, side = aLayer.x;
#ifdef BURST
  float age = max(uClock - crownBorn(u), 0.0), share = age / ${number(THROW.crown.lasts)};
  vPlace = crownAt(side, v, u);
  float nextV = v < 0.5 ? v + ${number(crown.step[1])} : v - ${number(crown.step[1])}, nextU = u < 0.5 ? u + ${number(crown.step[0])} : u - ${number(crown.step[0])};
  vBeside = (crownAt(side, nextV, u) - vPlace) * (v < 0.5 ? 1.0 : -1.0);
  vNormal = cross(crownAt(side, v, nextU) - vPlace, vBeside);
  vSheet = vec4(vec2(v * ${number(crown.across / SHEET.tile[0])} + aLayer.y * 0.37 + side * 0.21, u * ${number(crown.along / SHEET.tile[1])} * 2.0 + aLayer.y * 0.61), u, clamp(share, 0.0, 1.0));
  vWear = vec4(1.0, aLayer.w * ${number(SHEET.crownBody)} * smoothstep(0.0, 0.05, uClock - uBurst[uBody].w), max(1.0 - smoothstep(0.0, 0.2, v), smoothstep(0.78, 1.0, v)), 0.0);
#else
  int source = int(aLayer.y + 0.5);
  vec4 look = SOURCE_LOOK[source];
  float age = min(look.x * pow(max(u, 0.0), ${number(run.curve)}), max(uClock - trailAt(1, trailLast()).y, 0.0)), back = trailSince(uClock - age);
  Strike made = struck(source, side, v, back);
  vec3 now;
  vPlace = flown(made.from, made.speed, made.drag, age, now);
  vBeside = made.beside + made.fans * (1.0 - exp(-made.drag * age)) / made.drag;
  vNormal = cross(now - made.ahead, vBeside);
  vSheet = vec4(v * look.y / ${number(SHEET.tile[0])} + aLayer.z, made.metre / ${number(SHEET.tile[1])} + aLayer.z * 3.7, v, clamp(age / look.x, 0.0, 1.0));
  vWear = vec4(min(made.keep, 1.3), look.z * smoothstep(0.0, 0.2, made.keep), 0.0, look.w);
#endif
  vBeside = length(vBeside) > 0.00001 ? normalize(vBeside) : vec3(1.0, 0.0, 0.0);
  vWear.y *= clearView(vPlace);
  vNormal = length(vNormal) > 0.00001 ? normalize(vNormal) : vec3(0.0, 1.0, 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
}`;

const FRAGMENT = `uniform sampler2D tSpray;
${THROW_GLSL}
varying vec4 vSheet;
varying vec4 vWear;
varying vec3 vPlace;
varying vec3 vNormal;
varying vec3 vBeside;
vec3 curtainLit(vec3 normal, vec3 view, float thick, float cavity){
  float lit = dot(normal, SUN_WAY), ahead = pow(max(dot(-view, SUN_WAY), 0.0), ${number(light.ahead[0])}), open = mix(${pair(light.cavity)}, cavity);
  float sunny = max(lit, 0.0) * ${number(light.onto)} + max(-lit, 0.0) * ${number(light.through)} * (1.0 - ${number(light.dims)} * thick) + ahead * ${number(light.ahead[1])} * (1.0 - 0.7 * thick);
  return skyTone() * open * mix(${number(light.under)}, 1.0, normal.y * 0.5 + 0.5) + sunTone() * sunny * open;
}
void main(){
  vec3 toEye = cameraPosition - vPlace;
  float away = length(toEye), grown = vSheet.w, shown = vWear.y * smoothstep(${pair(SHEET.near)}, away);
  if (shown < 0.004) discard;
  vec3 view = toEye / max(away, 0.001);
  float faces = abs(dot(normalize(vNormal), view));
#ifdef BURST
  vec2 cloth = vSheet.xy * ${vector(crownWear.scale)}, softs = ${vector(crownWear.soft)}, lumps = ${vector(crownWear.lumps)};
  shown *= smoothstep(${pair(crownWear.faces)}, faces);
#else
  vec2 cloth = vSheet.xy, softs = ${vector(wear.soft)}, lumps = ${vector([second.lumps, SHEET.lumpy.most])};
  shown *= mix(smoothstep(${pair(SHEET.faces)}, faces), smoothstep(${pair(tube.faces)}, faces), step(0.01, vWear.w));
#endif
  vec3 one = texture2D(tSpray, cloth).rgb, two = texture2D(tSpray, cloth * ${vector(second.scale)} + ${vector(second.shift)}).rgb;
  float order = clamp((mix(mix(one.r, two.r, ${number(second.share)}), mix(one.b, two.b, 0.35), lumps.x) - 0.5) * ${number(second.spread)} + 0.5, 0.0, 1.0), footprint = sqrt(length(dFdx(cloth)) * length(dFdy(cloth)));
#ifdef BURST
  float rim = 1.0 - smoothstep(0.0, 0.3, vSheet.z), cut = mix(${number(crownWear.from)}, ${number(crownWear.to)}, pow(max(grown, 0.0), ${number(crownWear.curve)})) + rim * ${number(crownWear.rim)} + vWear.z * ${number(crownWear.ends)};
#else
  float rim = 1.0 - smoothstep(0.0, ${number(wear.rim[0])}, vSheet.z), root = smoothstep(0.62, 1.0, vSheet.z) * smoothstep(0.0, ${number(SHEET.leaves)}, grown), around = vWear.w * smoothstep(0.35, 1.0, abs(vSheet.z * 2.0 - 1.0));
  shown *= mix(smoothstep(0.0, ${number(SHEET.side)}, vSheet.z) * (1.0 - smoothstep(${number(1 - SHEET.side * 2)}, 1.0, vSheet.z) * smoothstep(0.0, ${number(SHEET.leaves)}, grown)), 1.0, vWear.w);
  shown *= mix(1.0, smoothstep(${pair(SHEET.lands.high)}, vPlace.y - SEA), smoothstep(${pair(SHEET.lands.from)}, grown));
  float cut = mix(${number(wear.from)}, ${number(wear.to)}, pow(max(grown, 0.0), ${number(wear.curve)})) + (rim * (${number(wear.rim[1])} + ${number(wear.rim[2])} * grown) + root * ${number(wear.root)}) * (1.0 - vWear.w) + around * mix(${pair(tube.edge)}, grown) + (1.0 - min(vWear.x, 1.0)) * 0.5 + smoothstep(${pair(SHEET.tears.high)}, vPlace.y - SEA) * ${number(SHEET.tears.more)};
#endif
  float soft = mix(softs.x, softs.y, grown), film = smoothstep(cut - soft, cut + soft, order), edge = film * (1.0 - smoothstep(cut + soft, cut + soft * 2.5 + 0.12, order));
  film = mix(film, clamp(1.0 - cut, 0.0, 1.0), smoothstep(${pair(SHEET.even)}, footprint));
  vec2 fold = (one.b - vec2(texture2D(tSpray, cloth + vec2(${number(folds.step)}, 0.0)).b, texture2D(tSpray, cloth + vec2(0.0, ${number(folds.step)})).b)) * ${vector(folds.high)};
#ifdef BURST
  fold *= ${number(folds.crown[0])};
#endif
  float streaks = mix(one.g, two.g, 0.45), body = clamp(mix(${number(thick.from)}, ${number(thick.to)}, pow(max(grown, 0.0), ${number(thick.curve)})) * mix(${pair(thick.streaks)}, streaks) * 1.3 + edge * ${number(thick.rim)}, 0.0, 1.0);
  body = max(body, vWear.w * ${number(tube.solid)} * (1.0 - grown * 0.6));
  float mist = ${number(haze.most)} * smoothstep(${number(haze.from)}, 1.0, one.b) * (1.0 - smoothstep(0.55, 1.0, grown)) * smoothstep(0.0, 0.14, grown) * mix(1.0 - rim, 1.0, vWear.w) * (1.0 - vWear.z);
  float alpha = max(film * mix(${pair(thick.body)}, body), mist) * shown;
  if (alpha < 0.004) discard;
  vec3 normal = normalize(vNormal);
  normal = dot(normal, view) < 0.0 ? -normal : normal;
  normal = normalize(normal + vBeside * (fold.x + vWear.w * (vSheet.z * 2.0 - 1.0) * ${number(tube.round)}) + cross(normal, vBeside) * fold.y);
  float deep = mix(${number(SHEET.under[2])}, 1.0, smoothstep(${number(SHEET.under[0])}, ${number(SHEET.under[1])}, vPlace.y - SEA));
  float grain = mix(streaks, smoothstep(${pair(folds.shade)}, mix(one.b, two.b, 0.35)), lumps.y * smoothstep(0.0, ${number(SHEET.lumpy.by)}, grown));
  float shade = smoothstep(${pair(folds.shade)}, texture2D(tSpray, (vPlace.xz + vPlace.y * ${vector(folds.lean)}) / ${number(folds.tile)}).b);
#ifdef BURST
  shade = mix(1.0, shade, ${number(folds.crown[1])});
#endif
  shade = mix(shade, 1.0, vWear.w * ${number(tube.even)});
  vec3 colour = curtainLit(normal, view, body * film, mix(grain, 1.0, vWear.w * ${number(tube.even)})) * deep * mix(${number(folds.deep)} * ${vector(folds.tint)}, vec3(1.0), shade);
  colour = mix(colour, frothLit(normal, 0.55 + 0.45 * grain), vWear.w * ${number(tube.white)});
  gl_FragColor = vec4(throughAir(colour, away) * alpha, alpha);
}`;

export function sheetGeometry([columns, rows]: readonly [number, number], layers: readonly (readonly number[])[]): THREE.InstancedBufferGeometry {
  const geometry = new THREE.InstancedBufferGeometry(), places = new Float32Array((columns + 1) * (rows + 1) * 3), faces: number[] = [];
  for (let row = 0; row <= rows; row++) for (let column = 0; column <= columns; column++) {
    const corner = row * (columns + 1) + column;
    places[corner * 3] = column / columns;
    places[corner * 3 + 1] = row / rows;
    if (row === rows || column === columns) continue;
    const over = corner + columns + 1;
    faces.push(corner, corner + 1, over, corner + 1, over + 1, over);
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(places, 3));
  geometry.setAttribute('aLayer', new THREE.InstancedBufferAttribute(Float32Array.from(layers.flat()), 4));
  geometry.setIndex(faces);
  geometry.instanceCount = layers.length;
  return geometry;
}

const SIDES = [-1, 1] as const;

export const runLayers = (): number[][] => Array.from({ length: SOURCE_COUNT }, (_, source) => SIDES.map((side) => [side, source, source * 0.271 + (side > 0 ? 0.13 : 0.58), 0])).flat();
export const crownLayers = (): number[][] => crown.layers.flatMap(([tall, , opacity], layer) => SIDES.map((side) => [side, layer * 2 + (side > 0 ? 1 : 0), tall, opacity]));

export interface Sheets {
  readonly running: readonly THREE.Mesh[];
  readonly crowns: readonly THREE.Mesh[];
}

export function buildSheets(uniforms: CraftUniforms): Sheets {
  const make = (name: string, geometry: THREE.InstancedBufferGeometry, order: number, defines: Readonly<Record<string, number>>): THREE.Mesh[] => {
    const own = { value: 0 }, material = new THREE.ShaderMaterial({ name, uniforms: { ...uniforms, uOwn: own }, vertexShader: VERTEX, fragmentShader: FRAGMENT, defines: { ...defines }, fog: true, side: THREE.DoubleSide, ...HOLDS_WATER });
    return Array.from({ length: TRAIL.bodies }, (_, body) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = `${name}-${body}`;
      mesh.renderOrder = order;
      mesh.layers.set(UNREFLECTED_LAYER);
      mesh.layers.enable(WATER_LAYER);
      drawFor(mesh, material, uniforms, body, own);
      return mesh;
    });
  };
  return { running: make(run.name, sheetGeometry(run.grid, runLayers()), run.order, {}), crowns: make(crown.name, sheetGeometry(crown.grid, crownLayers()), crown.order, { BURST: 1 }) };
}

export const SHEET_SHADERS = { vertex: VERTEX, fragment: FRAGMENT } as const;
