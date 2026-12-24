import { glslNumber as number, glslVector as vector } from './glsl.ts';
import { RISE, TAKES } from './rise-plan.ts';
import { TURN_GLSL, TURNING } from './turning.ts';

export const DUST_SKIN = {
  sheet: { cells: 4, inside: 0.985, blur: 2.6, rim: [0.95, 0.42] },
  boxes: [[-0.66, -0.52, 0.95, 0.97], [-0.95, -0.84, 0.72, 0.74], [-0.7, -0.99, 0.57, 0.64], [-0.91, -0.91, 0.86, 0.91], [-0.92, -0.59, 0.68, 0.76], [-0.91, -0.95, 0.86, 0.97], [-0.99, -0.62, 0.78, 0.65], [-0.94, -0.61, 0.64, 0.82], [-0.57, -0.79, 0.78, 0.45], [-0.77, -0.72, 0.78, 0.95], [-0.95, -0.84, 0.87, 0.63], [-0.68, -0.85, 0.96, 0.75], [-0.78, -0.92, 0.92, 0.53], [-0.96, -0.75, 0.78, 0.83], [-0.71, -0.99, 0.65, 0.62], [-0.95, -0.83, 0.8, 0.82]],
  turn: 0.045,
  open: [0.24, 0.6],
  close: 0.56,
  near: [14, 40],
  pull: 0.3,
  least: 0.5,
  floor: 0.2,
  cut: 0.004,
  firm: [0.06, 0.72],
  wear: { least: 0.24, pace: 0.86, before: 0.3, after: 0.24, folds: 0.55 },
  bulk: { over: [-0.75, 0.7], per: 0.034, least: 0.3 },
  fold: { over: [0.06, 0.6], least: 0.2 },
  back: { least: 0.08, most: 0.92, thick: 3 },
  albedo: { low: [0.56, 0.525, 0.48], high: [0.74, 0.71, 0.665], over: [1, 26] },
  key: { day: [0.36, 0.347, 0.327], night: [0.05, 0.056, 0.066] },
  sky: { day: [0.15, 0.164, 0.186], night: [0.0135, 0.018, 0.026], least: 0.34 },
  under: { day: [0.05, 0.047, 0.043], night: [0.022, 0.0188, 0.0145] },
  through: { day: [0.12, 0.111, 0.099], night: [0.006, 0.007, 0.009] },
  low: { over: [2, 30], key: 0.6, sky: 0.72 },
  road: { metres: [40, 190], dark: 0.68, cool: [0.88, 0.96, 1.08] },
  haze: { clear: 60, most: 0.5 },
  early: {
    until: [0.44, 0.62], key: [0.352, 0.342, 0.314], sky: [0.11, 0.1145, 0.116], through: [0.094, 0.0895, 0.08],
    haze: { thick: 2.6, most: 0.5, colour: [0.222, 0.213, 0.192], own: 0.75 },
    join: { metres: [50, 170], front: 0.62, soft: 0.42, ball: 0.4, fold: [0.46, 0.42], open: [0.48, 0.35], shade: 0.1, over: [-0.5, 1] },
  },
  cloth: {
    strand: [0.5, 0.034], finer: [2.7, 2.4], share: 0.4, cover: [0.26, 0.64], frayed: [0.5, 1, 0.8], ends: [0.3, 1], uneven: 0.8, loose: 7, thins: 1.05, wider: 0.35, outward: 0.07, sill: [0, 5], key: [0.4, 0.85], sky: 0.85, melts: [0.3, 0.7],
  },
  earth: { soil: [0.17, 0.142, 0.115], stone: [0.42, 0.405, 0.385], stones: 0.42, broken: 0.35, grain: 1.7 },
} as const;

const span = ([from, to]: readonly [number, number]): string => `${number(from)}, ${number(to)}`;
const WAY = Math.hypot(...RISE.light), LIGHT = RISE.light.map((part) => Number((part / WAY).toFixed(6)));
const { albedo, back, bulk, cloth, early, earth, fold, haze, key, low, road, sheet, sky, through, under, wear } = DUST_SKIN;

const EARLY = `float earlyDust(){ return 1.0 - smoothstep(${span(early.until)}, uTurn); }`;

const DUST_LIGHT = `uniform vec3 fogColor; uniform float fogDensity;
${TURN_GLSL}
${EARLY}
vec3 dustGlow(vec3 day, vec3 early, vec3 late, float night){ return mix(mix(day, early, earlyDust()), late, night); }
vec3 dustLight(float key, float open, float below, float night, float high, float metres){
  float low = 1.0 - smoothstep(${span(low.over)}, high), dim = night * low * (1.0 - smoothstep(${span(road.metres)}, metres));
  vec3 lit = dustGlow(${vector(key.day)}, ${vector(early.key)}, ${vector(key.night)}, night) * key * mix(1.0, ${number(low.key)}, low) + dustGlow(${vector(sky.day)}, ${vector(early.sky)}, ${vector(sky.night)}, night) * mix(${number(sky.least)}, 1.0, open) * mix(1.0, ${number(low.sky)}, low);
  return (lit + mix(${vector(under.day)}, ${vector(under.night)}, night) * below * low) * mix(vec3(1.0), ${vector(road.cool)} * ${number(road.dark)}, dim);
}
vec3 dustColour(float high){ return mix(${vector(albedo.low)}, ${vector(albedo.high)}, smoothstep(${span(albedo.over)}, high)); }
vec3 dustAir(vec3 colour, float metres){
  float thick = earlyDust(), air = max(metres - ${number(haze.clear)}, 0.0) * fogDensity * mix(1.0, ${number(early.haze.thick)}, thick);
  return mix(colour, mix(fogColor, ${vector(early.haze.colour)}, thick * ${number(early.haze.own)}), min(1.0 - exp(-air * air), mix(${number(haze.most)}, ${number(early.haze.most)}, thick)));
}`;

const { rise, farMetres } = TURNING;
const LIFT_AT = `float liftAt(float turned, float away){
  float rest = 1.0 - clamp((turned - ${number(rise.waits)} * clamp(away / ${number(farMetres)}, 0.0, 1.0)) / ${number(1 - rise.waits)}, 0.0, 1.0);
  return ${number(-rise.metres)} * rest * rest * rest;
}`;

const GONE = 'gl_Position = vec4(2.0, 2.0, 2.0, 1.0);';

const PUFF_VARYINGS = 'varying vec4 vAt; varying vec4 vPuff; varying vec4 vKeyWay; varying vec4 vOver; varying vec4 vPlace;';

export const PUFF_VERTEX = `attribute vec4 aFrom; attribute vec4 aWay; attribute vec4 aMove; attribute vec4 aSize; attribute vec4 aLook; attribute vec2 aShape;
uniform float uClock; uniform float uTurn;
${EARLY}
${PUFF_VARYINGS}
const vec4 puffBox[${DUST_SKIN.boxes.length}] = vec4[${DUST_SKIN.boxes.length}](${DUST_SKIN.boxes.map(vector).join(', ')});
void main(){
  float age = uClock - aFrom.w, life = aWay.w;
  if (age <= 0.0 || age >= life) {
    ${GONE}
    vAt = vPuff = vec4(0.0); vKeyWay = vOver = vec4(0.0, 0.0, 1.0, 0.0); vPlace = vec4(0.0);
    return;
  }
  float gone = 1.0 - exp(-aMove.x * age), share = age / life, size = mix(aSize.x, aSize.y, 1.0 - exp(-aSize.z * age)), ground = aFrom.y - aMove.w * gone;
  vec3 place = vec3(aFrom.x + aWay.x * gone, ground + max(aWay.y * gone + aMove.y * age, size * ${number(RISE.sit)}), aFrom.z + aWay.z * gone) + ${vector(RISE.wind)} * aMove.z * age;
  float cell = floor(aLook.x), spin = fract(aLook.x) * 6.2831853 + aLook.y * age * ${number(DUST_SKIN.turn)}, c = cos(spin), s = sin(spin);
  vec4 box = puffBox[int(cell)];
  vec2 turned = mix(box.xy, box.zw, position.xy * 0.5 + 0.5), corner = vec2(c * turned.x - s * turned.y, s * turned.x + c * turned.y);
  mat3 seen = mat3(viewMatrix);
  vec3 offset = (vec3(seen[0].x, seen[1].x, seen[2].x) * corner.x * aShape.x + vec3(seen[0].y, seen[1].y, seen[2].y) * corner.y) * size * 0.5, light = ${vector(LIGHT)}, way = seen * light;
  float metres = distance(place, cameraPosition), joined = earlyDust() * (1.0 - aShape.y * ${number(early.join.front)}) * smoothstep(${span(early.join.metres)}, metres);
  vPlace = vec4(place + offset, joined);
  vec4 ahead = viewMatrix * vec4(vPlace.xyz, 1.0);
  gl_Position = projectionMatrix * ahead;
  float nearer = min(ahead.z + size * ${number(DUST_SKIN.pull)}, ${number(-DUST_SKIN.least)});
  gl_Position.z = (projectionMatrix[2].z * nearer + projectionMatrix[3].z) / -nearer * gl_Position.w;
  vAt = vec4((vec2(mod(cell, ${number(sheet.cells)}), floor(cell / ${number(sheet.cells)})) + 0.5 + vec2(turned.x, -turned.y) * ${number(0.5 * sheet.inside)}) / ${number(sheet.cells)}, turned);
  vPuff = vec4(share, aSize.w * smoothstep(0.0, mix(${DUST_SKIN.open.map(number).join(', ')}, aLook.z), age) * (1.0 - smoothstep(${number(DUST_SKIN.close)}, 1.0, share)) * smoothstep(${span(DUST_SKIN.near)}, metres), mix(aLook.z, 1.0, joined * ${number(early.join.soft)}), vPlace.y - ground);
  vKeyWay = vec4(c * way.x + s * way.y, c * way.y - s * way.x, way.z, aLook.w + dot(offset, light) * ${number(bulk.per)} * mix(1.0, ${number(early.join.ball)}, joined));
  vOver = vec4(c * seen[1].x + s * seen[1].y, c * seen[1].y - s * seen[1].x, seen[1].z, size * ${number(DUST_SKIN.floor)});
}`;

export const PUFF_FRAGMENT = `uniform sampler2D tLight; uniform sampler2D tShade;
${PUFF_VARYINGS}
${DUST_LIGHT}
float sixWay(vec3 way, vec3 near, vec3 far){
  vec3 up = max(way, vec3(0.0)), down = max(-way, vec3(0.0));
  return dot(up * up, near) + dot(down * down, far);
}
void main(){
  float thin = vPuff.z;
  vec4 near = texture2D(tLight, vAt.xy, thin * ${number(sheet.blur)});
  vec2 side = texture2D(tShade, vAt.xy, thin * ${number(sheet.blur)}).rg;
  near.a *= 1.0 - smoothstep(mix(${span(sheet.rim)}, thin), 1.0, length(vAt.zw));
  float worn = ${number(wear.least)} + vPuff.x * ${number(wear.pace)};
  float cover = near.a * smoothstep(worn - ${number(wear.before)}, worn + ${number(wear.after)}, mix(near.a, near.b, ${number(wear.folds)}));
  float alpha = mix(smoothstep(${span(DUST_SKIN.firm)}, cover), cover, thin) * vPuff.y * smoothstep(0.0, vOver.w, vPuff.w);
  if (alpha < ${number(DUST_SKIN.cut)}) discard;
  vec3 far = vec3(side, ${number(back.least)} + ${number(back.most)} * exp(-near.a * ${number(back.thick)}));
  float fold = mix(mix(${number(fold.least)}, 1.0, smoothstep(${span(fold.over)}, sixWay(vKeyWay.xyz, near.rgb, far))), ${number(early.join.fold[0])}, vPlace.w * ${number(early.join.fold[1])}), open = mix(sixWay(vOver.xyz, near.rgb, far), ${number(early.join.open[0])}, vPlace.w * ${number(early.join.open[1])}), below = sixWay(-vOver.xyz, near.rgb, far);
  vec3 toPlace = vPlace.xyz - cameraPosition;
  float metres = length(toPlace), night = nightAt(toPlace / metres);
  vec3 colour = dustLight(fold * mix(mix(${number(bulk.least)}, ${number(early.join.shade)}, vPlace.w), 1.0, smoothstep(mix(${number(bulk.over[0])}, ${number(early.join.over[0])}, vPlace.w), mix(${number(bulk.over[1])}, ${number(early.join.over[1])}, vPlace.w), vKeyWay.w)), open, below, night, vPuff.w, metres) + dustGlow(${vector(through.day)}, ${vector(early.through)}, ${vector(through.night)}, night) * far.z * open;
  gl_FragColor = vec4(dustAir(colour * dustColour(vPuff.w), metres) * alpha, alpha);
}`;

const NOISE = `float dustNoise(vec2 p){
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(shardHash(i), shardHash(i + vec2(1.0, 0.0)), f.x), mix(shardHash(i + vec2(0.0, 1.0)), shardHash(i + vec2(1.0, 1.0)), f.x), f.y);
}`;

const CLOTH_VARYINGS = 'varying vec4 vCloth; varying vec4 vFlow; varying vec4 vPlace;';

export const CLOTH_VERTEX = `attribute vec4 aAt; attribute vec4 aCloth; attribute vec4 aFlow; attribute float aSoft;
uniform float uClock; uniform float uTurn;
${CLOTH_VARYINGS}
${LIFT_AT}
void main(){
  float age = uClock - aAt.w, foot = min(aFlow.y * age, aCloth.w), head = aFlow.y * max(age - aFlow.x, 0.0);
  if (age <= 0.0 || head >= aCloth.w) {
    ${GONE}
    vCloth = vFlow = vPlace = vec4(0.0);
    return;
  }
  float down = mix(head, foot, 0.5 - position.y * 0.5), wide = aCloth.z * 0.5 * (1.0 + down / aCloth.w * ${number(cloth.wider)});
  vPlace = vec4(aAt.x, aAt.y - down + liftAt(uTurn, distance(aAt.xz, cameraPosition.xz)), aAt.z, aSoft);
  vPlace.xz += aCloth.xy * position.x * wide + vec2(-aCloth.y, aCloth.x) * down * ${number(cloth.outward)};
  gl_Position = projectionMatrix * viewMatrix * vec4(vPlace.xyz, 1.0);
  vCloth = vec4(position.x * wide, position.x, down, down - aFlow.y * age);
  vFlow = vec4(head, foot, aFlow.z * exp(-down / aCloth.w * ${number(cloth.thins)}) * smoothstep(${span(cloth.sill)}, vPlace.y - aFlow.w), fract(float(gl_InstanceID) * 0.618034));
}`;

export const CLOTH_FRAGMENT = `${CLOTH_VARYINGS}
${DUST_LIGHT}
${NOISE}
void main(){
  vec2 spot = vec2(vCloth.x, vCloth.w) * ${vector(cloth.strand)} + vFlow.w * vec2(37.0, 91.0);
  float fine = mix(dustNoise(spot * ${vector(cloth.finer)} + 5.3), 0.5, smoothstep(${span(cloth.melts)}, fwidth(vCloth.x) * ${number(Number((cloth.strand[0] * cloth.finer[0]).toFixed(4)))}));
  float strands = dustNoise(spot), body = mix(strands, fine, ${number(cloth.share)});
  float alpha = smoothstep(${span(cloth.cover)}, body) * vFlow.z * (1.0 - smoothstep(${number(cloth.frayed[0])}, ${number(cloth.frayed[1])}, abs(vCloth.y) + (strands - 0.5) * ${number(cloth.frayed[2])}));
  alpha *= (1.0 - smoothstep(${span(cloth.ends)}, (vCloth.z - vFlow.x) / max(vFlow.y - vFlow.x, 0.1) + (strands - 0.5) * ${number(cloth.uneven)})) * smoothstep(0.0, ${number(cloth.loose)}, vCloth.z - vFlow.x + max(${number(cloth.loose)} - vFlow.x, 0.0));
  alpha *= smoothstep(0.0, vPlace.w, vCloth.z);
  if (alpha < ${number(DUST_SKIN.cut)}) discard;
  vec3 toPlace = vPlace.xyz - cameraPosition;
  float metres = length(toPlace), night = nightAt(toPlace / metres);
  gl_FragColor = vec4(dustAir(dustLight(mix(${span(cloth.key)}, body), ${number(cloth.sky)}, 0.0, night, ${number(low.over[1])}, metres) * ${vector(albedo.high)}, metres) * alpha, alpha);
}`;

const ROCK_VARYINGS = 'varying vec4 vFace; varying vec4 vPlace;';
const TURN_ABOUT = 'vec3 turnAbout(vec3 v, vec3 axis, float angle){ float c = cos(angle), s = sin(angle); return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c); }';

export const CLOD_VERTEX = `attribute vec4 aAt; attribute vec4 aFly; attribute vec4 aLump; attribute vec2 aSpin;
uniform float uClock;
${ROCK_VARYINGS}
${LIFT_AT}
${TURN_ABOUT}
void main(){
  float age = uClock - aAt.w;
  vec3 place = aAt.xyz + aFly.xyz * age;
  place.y += liftAt(aAt.w / ${number(TAKES)}, distance(aAt.xz, cameraPosition.xz)) - ${number(RISE.clods.falls / 2)} * age * age;
  if (age <= 0.0 || place.y < aLump.w) {
    ${GONE}
    vFace = vPlace = vec4(0.0);
    return;
  }
  vec3 axis = normalize(vec3(sin(aFly.w), cos(aFly.w * 1.7), sin(aFly.w * 2.3) + 0.1));
  float angle = aSpin.x * age + aFly.w;
  vPlace = vec4(place + turnAbout(position * aLump.xyz * 0.5, axis, angle), 100.0);
  vFace = vec4(turnAbout(normalize(normal / aLump.xyz), axis, angle), aSpin.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPlace.xyz, 1.0);
}`;

export const SLAB_VERTEX = `attribute vec4 aAt; attribute vec4 aOut; attribute vec4 aBlock;
uniform float uClock;
${ROCK_VARYINGS}
${TURN_ABOUT}
void main(){
  float age = uClock - aAt.w, up = smoothstep(0.0, ${number(RISE.slabs.takes)}, age) * (1.0 - smoothstep(${span(RISE.slabs.sinks)}, age));
  if (up <= 0.0) {
    ${GONE}
    vFace = vPlace = vec4(0.0);
    return;
  }
  vec3 out3 = vec3(aOut.x, 0.0, aOut.y), side = vec3(aOut.y, 0.0, -aOut.x), lump = position * aBlock.xyz * 0.5, face = normalize(normal / aBlock.xyz);
  float lean = aOut.z * up, high = mix(${number(-RISE.slabs.buried)}, aOut.w, up);
  vPlace = vec4(aAt.xyz + vec3(0.0, high, 0.0) + turnAbout(side * lump.x + vec3(0.0, lump.y, 0.0) + out3 * lump.z, side, lean), 0.0);
  vPlace.w = vPlace.y - aAt.y;
  vFace = vec4(turnAbout(side * face.x + vec3(0.0, face.y, 0.0) + out3 * face.z, side, lean), aBlock.w);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPlace.xyz, 1.0);
}`;

export const ROCK_FRAGMENT = `${ROCK_VARYINGS}
${DUST_LIGHT}
${NOISE}
void main(){
  vec3 face = normalize(vFace.xyz), toPlace = vPlace.xyz - cameraPosition;
  float metres = length(toPlace), night = nightAt(toPlace / metres), grain = mix(dustNoise((vPlace.xz + vPlace.y) * ${number(earth.grain)}), 0.5, smoothstep(0.3, 0.8, fwidth(vPlace.y) * ${number(earth.grain)}));
  vec3 stuff = mix(${vector(earth.soil)}, ${vector(earth.stone)}, step(${number(1 - earth.stones)}, vFace.w)) * (1.0 + (grain - 0.5) * ${number(earth.broken)});
  gl_FragColor = vec4(dustAir(stuff * dustLight(max(dot(face, ${vector(LIGHT)}), 0.0), 0.5 + 0.5 * face.y, 0.5 - 0.5 * face.y, night, vPlace.w, metres), metres), 1.0);
}`;
