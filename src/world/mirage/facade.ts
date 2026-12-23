import * as THREE from 'three';
import { surfaceMaps } from '../surfaces.ts';
import { finish, type FinishOptions, type MirageUniforms } from './finish.ts';
import { SHOP_SHEET, shopSigns } from './signs.ts';

export const FACADE = {
  storey: 3.3,
  bays: [3.6, 2.4, 3],
  roomDepth: 5.2,
  slab: 0.13,
  jamb: 0.045,
  litShare: [0.44, 0.3, 0.52],
  shopLit: 0.86,
  roomGain: 0.62,
  shopGain: 0.62,
  warm: [1, 0.66, 0.36],
  neutral: [1, 0.86, 0.68],
  cool: [0.6, 0.86, 1],
  glass: [0.012, 0.016, 0.02],
  shopBay: 5.2,
  signGain: 1.15,
  signFrom: 0.83,
  signTo: 0.985,
  paint: 1.9,
  calm: 0.72,
} as const;

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const vec3 = (value: readonly number[]): string => `vec3(${value.map(glsl).join(', ')})`;
const pick = (values: readonly number[], style: string): string => `(${style} < 0.5 ? ${glsl(values[0] ?? 0)} : ${style} < 1.5 ? ${glsl(values[1] ?? 0)} : ${glsl(values[2] ?? 0)})`;

const DECLARE = `uniform sampler2D tSigns;
varying vec4 vTag;
varying vec2 vFacade;
varying vec3 vFace;
float facadeHash(vec2 p){ return fract(sin(dot(p, vec2(41.31, 289.17))) * 15731.743); }
vec3 roomAt = vec3(0.0);
float roomSide = 0.0;
vec3 roomLight(vec2 inside, vec2 size, float depth, vec3 way, float seed, vec3 tint){
  vec3 from = vec3(inside * size, 0.0);
  vec3 reach = vec3((step(0.0, way.x) * size.x - from.x) / (abs(way.x) < 0.0001 ? 0.0001 : way.x), (step(0.0, way.y) * size.y - from.y) / (abs(way.y) < 0.0001 ? 0.0001 : way.y), depth / max(way.z, 0.02));
  float hit = min(min(reach.x, reach.y), reach.z);
  vec3 at = from + way * hit;
  roomAt = at;
  roomSide = hit == reach.y ? 0.0 : hit == reach.x ? 1.0 : 2.0;
  float fall = 1.0 / (1.0 + 0.22 * dot(at - vec3(size.x * 0.5, size.y * 0.92, depth * 0.45), at - vec3(size.x * 0.5, size.y * 0.92, depth * 0.45)));
  vec3 paint = mix(vec3(0.86, 0.8, 0.72), vec3(0.6, 0.66, 0.68), step(0.6, seed));
  if (hit == reach.y) paint = way.y > 0.0 ? vec3(0.95) : vec3(0.34, 0.25, 0.18);
  float lampAt = way.y > 0.0 && hit == reach.y ? 1.0 - smoothstep(0.25, 0.55, length((at.xz - vec2(size.x * 0.5, depth * 0.4)) / vec2(0.8, 0.8))) : 0.0;
  float shelf = hit == reach.z ? step(0.5, facadeHash(floor(at.xy * vec2(1.6, 2.2)) + seed * 71.0)) * step(at.y, size.y * 0.62) : 0.0;
  return tint * (paint * (0.16 + 1.5 * fall) * (1.0 - shelf * 0.72) + lampAt * 2.4);
}
vec3 shopLight(vec2 inside, vec2 size, vec3 way, float seed, vec3 tint){
  vec3 room = roomLight(inside, size, 6.0, way, seed, tint);
  float along = roomSide < 1.5 ? roomAt.z : roomAt.x, racks = step(0.5, roomSide) * step(0.25, roomAt.y) * step(roomAt.y, 2.35);
  vec2 slot = vec2(along * 3.1, roomAt.y * 2.6);
  float full = step(0.24, facadeHash(floor(slot) + seed * 37.0)) * step(abs(fract(slot.x) - 0.5), 0.2 + 0.26 * facadeHash(floor(slot) + 4.0)) * step(0.14, fract(slot.y)) * step(fract(slot.y), 0.5 + 0.46 * facadeHash(floor(slot) + 8.0));
  vec3 goods = vec3(0.62, 0.5, 0.38) * (0.35 + 0.65 * facadeHash(floor(slot) + 14.0)) + 0.07 * vec3(facadeHash(floor(slot) + 11.0), facadeHash(floor(slot) + 12.0), facadeHash(floor(slot) + 13.0));
  room *= mix(vec3(1.0), mix(vec3(0.34), goods, full), racks);
  vec3 near = vec3(inside * size, 0.0) + way * (0.9 / max(way.z, 0.05));
  float stand = near.x * 0.95, who = facadeHash(vec2(floor(stand), seed * 19.0));
  float lean = abs(fract(stand) - 0.5), tall = 0.5 + 1.15 * who, body = step(near.y, tall) * step(lean, mix(0.34, 0.13 + 0.05 * sin(near.y * 5.0), step(0.55, who))) * step(0.3, facadeHash(vec2(floor(stand), seed * 7.0)));
  vec3 cloth = mix(vec3(0.08, 0.07, 0.07), vec3(0.62, 0.3, 0.2), facadeHash(vec2(floor(stand), 3.0)));
  room = mix(room, tint * cloth * (0.35 + 0.5 * near.y / size.y), body);
  float bar = min(abs(inside.x - 0.34), abs(inside.x - 0.67)) * size.x;
  return room * smoothstep(0.03, 0.055, bar);
}`;

const FRAGMENT = `vec3 wallGrain = texture2D(map, vMapUv).rgb, wallCalm = texture2D(map, vMapUv, 7.0).rgb;
diffuseColor.rgb *= mix(vec3(1.0), wallCalm / max(wallGrain, vec3(0.05)), ${glsl(FACADE.calm)});
if (abs(vFace.y) < 0.5 && vFacade.y >= vTag.w) {
  float seed = vTag.x, style = vTag.y, shopTop = vTag.z;
  vec3 out3 = normalize(vFace), along = vec3(out3.z, 0.0, -out3.x);
  vec3 ray = normalize(vMirage - cameraPosition);
  vec3 way = vec3(-dot(ray, along), ray.y, max(-dot(ray, out3), 0.02));
  bool shop = vFacade.y < shopTop;
  vec2 size = shop ? vec2(${glsl(FACADE.shopBay)}, shopTop) : vec2(${pick(FACADE.bays, 'style')}, ${glsl(FACADE.storey)});
  vec2 grid = vec2(vFacade.x, shop ? vFacade.y : vFacade.y - shopTop) / size, cell = floor(grid), inside = fract(grid);
  vec2 blur = max(fwidth(vFacade) / size, vec2(0.0001));
  float crisp = 1.0 - smoothstep(0.3, 0.95, max(blur.x, blur.y));
  float jamb = shop ? 0.035 : style < 0.5 ? 0.24 : ${glsl(FACADE.jamb)}, sill = shop ? 0.06 : style < 0.5 ? 0.2 : ${glsl(FACADE.slab)}, head = shop ? 0.78 : style < 0.5 ? 0.86 : 0.97;
  float pane = smoothstep(jamb - blur.x, jamb + blur.x, inside.x) * (1.0 - smoothstep(1.0 - jamb - blur.x, 1.0 - jamb + blur.x, inside.x))
    * smoothstep(sill - blur.y, sill + blur.y, inside.y) * (1.0 - smoothstep(head - blur.y, head + blur.y, inside.y));
  float mullion = shop ? 1.0 : 1.0 - (1.0 - smoothstep(0.012, 0.012 + blur.x, abs(inside.x - 0.5))) * 0.85;
  float who = facadeHash(cell + seed * 53.0), whoFloor = facadeHash(vec2(cell.y, seed * 91.0)), share = shop ? ${glsl(FACADE.shopLit)} : ${pick(FACADE.litShare, 'style')} * (0.5 + 1.0 * whoFloor);
  float lit = step(who, share);
  float warmth = facadeHash(cell * 1.7 + seed * 17.0);
  vec3 tint = warmth < 0.44 ? ${vec3(FACADE.warm)} : warmth < 0.68 ? ${vec3(FACADE.neutral)} : ${vec3(FACADE.cool)};
  if (style > 0.5 && style < 1.5 && !shop) tint = mix(tint, ${vec3(FACADE.cool)}, 0.7);
  float level = 0.3 + 0.9 * facadeHash(cell * 2.3 + 7.0);
  vec3 room = shop ? shopLight(inside, size, way, facadeHash(cell + 3.1), tint) : roomLight(inside, size, ${glsl(FACADE.roomDepth)}, way, facadeHash(cell + 3.1), tint);
  float curtain = shop ? 0.0 : step(0.42, facadeHash(cell * 3.7 + seed)) * smoothstep(0.16, 0.2, abs(inside.x - 0.5) + 0.22 * facadeHash(cell + 19.0));
  room = mix(room, tint * (0.42 + 0.12 * sin(inside.x * size.x * 34.0)), curtain * 0.8);
  vec3 mean = ${vec3(FACADE.warm)} * share * 0.62 * (shop ? 0.7 : style < 0.5 ? 0.3 : 0.66) * 0.5;
  float gain = shop ? ${glsl(FACADE.shopGain)} : ${glsl(FACADE.roomGain)};
  diffuseColor.rgb = mix(diffuseColor.rgb, ${vec3(FACADE.glass)}, pane * crisp);
  roughnessFactor = mix(roughnessFactor, 0.07, pane * crisp);
  totalEmissiveRadiance += mix(mean, room * lit * level * pane * mullion, crisp) * gain;
  vec2 signPlace = vec2(1.0 - inside.x, (inside.y - ${glsl(FACADE.signFrom)}) / ${glsl(FACADE.signTo - FACADE.signFrom)}), signScale = vec2(${glsl(SHOP_SHEET.columns)}, ${glsl(SHOP_SHEET.rows)});
  vec2 signEast = dFdx(vFacade) / size * vec2(-1.0, 1.0), signNorth = dFdy(vFacade) / size * vec2(-1.0, 1.0);
  if (shop && signPlace.y > 0.0 && signPlace.y < 1.0 && inside.x > 0.03 && inside.x < 0.97 && facadeHash(cell + seed * 9.0) > 0.22) {
    float hue = facadeHash(cell + seed * 31.0) * signScale.x * signScale.y;
    vec2 signSquare = vec2(mod(floor(hue), signScale.x), floor(hue / signScale.x)), signGrow = vec2(1.0, 1.0 / ${glsl(FACADE.signTo - FACADE.signFrom)}) / signScale;
    vec3 sign = texture2DGradEXT(tSigns, (signSquare + clamp(signPlace, 0.01, 0.99)) / signScale, signEast * signGrow, signNorth * signGrow).rgb;
    diffuseColor.rgb = sign * 0.5;
    roughnessFactor = 0.4;
    totalEmissiveRadiance = sign * ${glsl(FACADE.signGain)} * (0.55 + 0.6 * facadeHash(cell + 5.0));
  }
}`;

export const FACADE_VERTEX = {
  declare: 'attribute vec4 aTag;\nvarying vec4 vTag;\nvarying vec2 vFacade;\nvarying vec3 vFace;',
  body: 'vTag = aTag;\nvFacade = uv;\nvFace = normal;',
} as const;

export function facadeMaterial(shared: MirageUniforms, key: string, options: FinishOptions): THREE.MeshStandardMaterial {
  const maps = surfaceMaps('concrete', 1 / 4);
  return finish(new THREE.MeshStandardMaterial({ map: maps.map, normalMap: maps.normalMap, normalScale: new THREE.Vector2(0.5, 0.5), color: new THREE.Color().setScalar(FACADE.paint), vertexColors: true, roughness: 0.86 }), shared, key, {
    ...options, uniforms: { ...options.uniforms, tSigns: { value: shopSigns() } }, declare: DECLARE, fragment: FRAGMENT, vertex: FACADE_VERTEX,
  });
}
