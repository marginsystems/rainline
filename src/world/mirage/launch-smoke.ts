import * as THREE from 'three';
import { lerp } from '../../../sim/math.ts';
import { puffSheets, type PuffSheets } from '../../fx/puff-sheets.ts';
import type { MirageUniforms } from './finish.ts';
import { glslNumber as number, glslVector as vector } from './glsl.ts';
import { PUFF_MOTION, PUFFS, type Puff } from './launch-puffs.ts';
import { DAY, NIGHT } from './sky.ts';
import type { Triple } from './solid.ts';
import { TURN_GLSL } from './turning.ts';

export const SMOKE = {
  white: 0.9,
  wind: [0.05, 0, 3.1],
  fire: { gain: 0.34, reach: 52, fades: 170, hot: [1, 0.82, 0.58], warm: [1, 0.42, 0.12], pale: [1, 0.6, 0.37], warms: [12, 55], pales: [95, 190], deep: [15, 85], even: [0.3, 0.05], inner: 0.8, fold: [0.5, 1], high: [2, 74], behind: [0.1, 1], faces: [-0.9, 0.5] },
  spark: { glow: [8.5, 3.3, 0.85], fall: 1.9, reach: 70 },
  lamps: { reach: 44, colour: [1, 0.93, 0.8], tall: 0.45, below: 0.34, aside: 0.2, under: 0.26, outshone: 0.2 },
  daySun: { share: 0.5, paler: 0.35 },
  dayAir: [0.152, 0.179, 0.22],
  dayTop: 0.6,
  dayGround: [0.1, 0.105, 0.1],
  moon: 0.6,
  nightAir: [0.026, 0.038, 0.047],
  nightTop: 0.85,
  nightRise: { share: [0.45, 1.45], over: [0, 95] },
  back: { least: 0.08, most: 0.92, thick: 3 },
  mix: { cell: 7, seed: 0.618034 },
  floor: 0.34,
  open: 0.35,
  close: 0.52,
  wear: [1.15, 0.38, 0.16],
  wearInside: 0.8,
  hazeMost: 0.6,
  hazier: [0.55, 0.5],
  thin: 4200,
  clear: 70,
  far: 1380,
  cell: 0.985,
  turn: 0.045,
  soft: { blur: 1.5, rim: [0.84, 0.04], steam: { blur: [1.1, 2.9], over: [0.4, 5], rim: 0.5 }, sheet: { blur: 0.4, rim: 0.8, away: [26, 84], share: [0.35, 0.62] }, day: { blur: 0.35, sheet: 0.15, bulk: 0.5 } },
  bulk: { share: 0.5, lit: [0.06, 0.94], over: [-0.7, 0.9], high: 10, round: [0.3, 1, 0.5] },
  moonrise: [0.2, 0.8],
  cut: { puff: 0.004, shown: 0.002 },
  tiny: 0.001,
} as const;

export interface SmokeLight {
  readonly tLight: THREE.IUniform<THREE.Texture>;
  readonly tShade: THREE.IUniform<THREE.Texture>;
  readonly tSoftLight: THREE.IUniform<THREE.Texture>;
  readonly tSoftShade: THREE.IUniform<THREE.Texture>;
  readonly uFire: THREE.IUniform<number>;
  readonly uFireFrom: THREE.IUniform<THREE.Vector3>;
  readonly uFireTo: THREE.IUniform<THREE.Vector3>;
  readonly uLamps: THREE.IUniform<number>;
  readonly uLampsAt: THREE.IUniform<THREE.Vector3>;
  readonly uPad: THREE.IUniform<number>;
}

export interface SmokeView {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  readonly until: number;
  readonly from: number;
  show(clock: number, amount: number): void;
}

const share = (value: number): number => Number(value.toFixed(6));

const sunOnWhite = (colour: number, strength: number, paler = 0): readonly [number, number, number] => {
  const { r, g, b } = new THREE.Color(colour).multiplyScalar(strength * SMOKE.white / Math.PI), grey = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return [lerp(r, grey, paler), lerp(g, grey, paler), lerp(b, grey, paler)];
};
export const steamSun = sunOnWhite(DAY.sunColour, DAY.sunIntensity * SMOKE.daySun.share, SMOKE.daySun.paler);

export function createSmokeLight(light: THREE.Texture, shade: THREE.Texture, lampsAt: THREE.Vector3, pad: number, { softLight, softShade }: Pick<PuffSheets, 'softLight' | 'softShade'> = puffSheets()): SmokeLight {
  return {
    tLight: { value: light }, tShade: { value: shade }, tSoftLight: { value: softLight }, tSoftShade: { value: softShade }, uFire: { value: 0 }, uFireFrom: { value: new THREE.Vector3(0, -1000, 0) }, uFireTo: { value: new THREE.Vector3(0, -1000, 0) },
    uLamps: { value: 1 }, uLampsAt: { value: lampsAt }, uPad: { value: pad },
  };
}

export function puffGeometry(puffs: readonly Puff[]): THREE.InstancedBufferGeometry {
  const geometry = new THREE.InstancedBufferGeometry();
  const put = (name: string, pick: (puff: Puff, index: number) => readonly [number, number, number, number]): void => {
    geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(puffs.flatMap((puff, index) => [...pick(puff, index)])), 4));
  };
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  put('aFrom', ({ from, born }) => [...from, born]);
  put('aWay', ({ way, life }) => [...way, life]);
  put('aMove', ({ drag, rise, wind, floor }) => [drag, rise, wind, floor]);
  put('aSize', ({ size, grow, density }) => [size[0], size[1], grow, density]);
  put('aLook', ({ spin, heat }, index) => [index * SMOKE.mix.cell % PUFFS.cells, spin, heat, index * SMOKE.mix.seed % 1]);
  geometry.instanceCount = puffs.length;
  return geometry;
}

const VARYINGS = 'varying vec4 vAt; varying vec3 vPlace; varying vec3 vReal; varying vec4 vPuff; varying vec4 vSunWay; varying vec4 vFireWay; varying vec3 vLamps; varying vec3 vOver;';

const VERTEX = `attribute vec4 aFrom; attribute vec4 aWay; attribute vec4 aMove; attribute vec4 aSize; attribute vec4 aLook;
uniform float uClock; uniform float uLoop; uniform float uFire; uniform vec3 uFireFrom; uniform vec3 uFireTo; uniform float uLamps; uniform vec3 uLampsAt; uniform float uPad; uniform vec3 uDayWay; uniform float uTurn;
${VARYINGS}
void main(){
  float life = aWay.w, age = uLoop > 0.5 ? mod(uClock - aFrom.w, life) : uClock - aFrom.w;
  if (age <= 0.0 || age >= life) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vAt = vec4(0.0); vPlace = vec3(0.0); vPuff = vec4(0.0); vSunWay = vFireWay = vec4(0.0, 0.0, 1.0, 0.0); vReal = vLamps = vOver = vec3(0.0);
    return;
  }
  float size = mix(aSize.x, aSize.y, 1.0 - exp(-aSize.z * age));
  vec3 place = (modelMatrix * vec4(aFrom.xyz + aWay.xyz * (1.0 - exp(-aMove.x * age)), 1.0)).xyz + ${vector(SMOKE.wind)} * aMove.z * age;
  place.y += aMove.y * (1.0 - exp(-${number(PUFF_MOTION.calm)} * age)) / ${number(PUFF_MOTION.calm)};
  float ground = uPad + aMove.w;
  place.y = max(place.y, ground + size * ${number(PUFF_MOTION.sit)});
  vec3 way = place - cameraPosition;
  float metres = length(way), pull = min(1.0, ${number(SMOKE.far)} / metres);
  float spin = aLook.w * 6.2831853 + aLook.y * age * ${number(SMOKE.turn)}, c = cos(spin), s = sin(spin);
  vec2 corner = position.xy, turned = vec2(c * corner.x + s * corner.y, c * corner.y - s * corner.x);
  mat3 seen = mat3(viewMatrix);
  vec3 offset = (vec3(seen[0].x, seen[1].x, seen[2].x) * corner.x + vec3(seen[0].y, seen[1].y, seen[2].y) * corner.y) * size * 0.5;
  vec3 real = place + offset;
  vPlace = cameraPosition + (real - cameraPosition) * pull;
  gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
  float cell = aLook.x;
  vAt = vec4((vec2(mod(cell, 4.0), floor(cell * 0.25)) + 0.5 + vec2(turned.x, -turned.y) * ${number(0.5 * SMOKE.cell)}) * 0.25, turned);
  float share = age / life;
  vPuff = vec4(share, aSize.w * smoothstep(0.0, ${number(SMOKE.open)}, age) * (1.0 - smoothstep(${number(SMOKE.close)}, 1.0, share)) * exp(-max(metres - ${number(SMOKE.far)}, 0.0) / ${number(SMOKE.thin)}), (real.y - ground) / (size * ${number(SMOKE.floor)}), aLook.z * exp(-age * ${number(SMOKE.spark.fall)}) * min(uFire, 1.0) / (1.0 + dot(uFireTo - uLampsAt, uFireTo - uLampsAt) / ${number(SMOKE.spark.reach ** 2)}));
  vec3 sunny = normalize(mix(uDayWay, ${vector(new THREE.Vector3(...NIGHT.sun).normalize().toArray())}, smoothstep(${SMOKE.moonrise.map(number).join(', ')}, uTurn))), sun = seen * sunny;
  vec3 bulk = normalize((real - uLampsAt - vec3(0.0, ${number(SMOKE.bulk.high)}, 0.0)) * ${vector(SMOKE.bulk.round)} + vec3(0.0, ${number(SMOKE.tiny)}, 0.0));
  vSunWay = vec4(c * sun.x + s * sun.y, c * sun.y - s * sun.x, sun.z, mix(${SMOKE.bulk.lit.map(number).join(', ')}, smoothstep(${SMOKE.bulk.over.map(number).join(', ')}, dot(bulk, sunny))));
  vOver = vec3(c * seen[1].x + s * seen[1].y, c * seen[1].y - s * seen[1].x, seen[1].z);
  vReal = real;
  vec3 along = uFireTo - uFireFrom, inner = place + offset * ${number(SMOKE.fire.inner)};
  vec3 fireWay = uFireFrom + along * clamp(dot(inner - uFireFrom, along) / max(dot(along, along), ${number(SMOKE.tiny)}), 0.0, 1.0) - inner;
  float fireMetres = length(fireWay);
  vec3 fire = seen * (fireWay / max(fireMetres, ${number(SMOKE.tiny)}));
  vFireWay = vec4(c * fire.x + s * fire.y, c * fire.y - s * fire.x, fire.z, smoothstep(${SMOKE.soft.steam.over.map(number).join(', ')}, age));
  vec3 lampWay = real - uLampsAt;
  lampWay.y *= ${number(SMOKE.lamps.tall)};
  vLamps = ${vector(SMOKE.lamps.colour)} * uLamps / (1.0 + uFire * ${number(SMOKE.lamps.outshone)}) / (1.0 + dot(lampWay, lampWay) / ${number(SMOKE.lamps.reach ** 2)});
}`;

const FRAGMENT = `uniform sampler2D tLight; uniform sampler2D tShade; uniform sampler2D tSoftLight; uniform sampler2D tSoftShade; uniform float uAmount; uniform float uSoft; uniform float uFire; uniform vec3 uFireFrom; uniform vec3 uFireTo; uniform float uPad; uniform vec3 uTint; uniform vec3 fogColor; uniform float fogDensity;
${VARYINGS}
${TURN_GLSL}
float sixWay(vec3 way, vec3 near, vec3 far){
  vec3 up = max(way, vec3(0.0)), down = max(-way, vec3(0.0));
  return dot(up * up, near) + dot(down * down, far);
}
void main(){
  vec3 toPlace = vPlace - cameraPosition;
  float metres = length(toPlace), night = nightAt(toPlace / metres);
  vec3 along = uFireTo - uFireFrom, toFire = vReal - uFireFrom;
  toFire = along * clamp(dot(toFire, along) / max(dot(along, along), ${number(SMOKE.tiny)}), 0.0, 1.0) - toFire;
  float fireMetres = length(toFire), veiled = uSoft > 0.5 ? 0.0 : mix(${SMOKE.soft.sheet.share.map(number).join(', ')}, max(vFireWay.w, smoothstep(${SMOKE.soft.sheet.away.map(number).join(', ')}, fireMetres))) * mix(${number(SMOKE.soft.day.sheet)}, 1.0, night);
  float blur = uSoft > 0.5 ? ${number(SMOKE.soft.blur)} : mix(${SMOKE.soft.steam.blur.map(number).join(', ')}, vFireWay.w) * mix(${number(SMOKE.soft.day.blur)}, 1.0, night), rim = uSoft > 0.5 ? ${number(SMOKE.soft.rim[1])} : mix(${number(SMOKE.soft.rim[0])}, ${number(SMOKE.soft.steam.rim)}, vFireWay.w);
  vec4 near = texture2D(tLight, vAt.xy, blur);
  float outward = length(vAt.zw);
  near.a *= 1.0 - smoothstep(rim, 1.0, outward);
  vec2 shade = texture2D(tShade, vAt.xy, blur).rg;
  vec4 veil = texture2D(tSoftLight, vAt.xy, ${number(SMOKE.soft.sheet.blur)});
  veil.a *= 1.0 - smoothstep(${number(SMOKE.soft.sheet.rim)}, 1.0, outward);
  near = mix(near, veil, veiled);
  shade = mix(shade, texture2D(tSoftShade, vAt.xy, ${number(SMOKE.soft.sheet.blur)}).rg, veiled);
  if (near.a < ${number(SMOKE.cut.puff)}) discard;
  vec3 far = vec3(shade, ${number(SMOKE.back.least)} + ${number(SMOKE.back.most)} * exp(-near.a * ${number(SMOKE.back.thick)}));
  float worn = vPuff.x * ${number(SMOKE.wear[0])};
  float cover = near.a * smoothstep(worn - ${number(SMOKE.wear[1])}, worn + ${number(SMOKE.wear[2])}, mix(near.b * ${number(SMOKE.wearInside)} + near.a * ${number(share(1 - SMOKE.wearInside))}, near.a, veiled));
  float alpha = cover * vPuff.y * uAmount * smoothstep(0.0, 1.0, vPuff.z);
  if (alpha < ${number(SMOKE.cut.shown)}) discard;
  float even = (near.r + near.g + near.b + shade.r + shade.g) * ${number(1 / 5)}, over = sixWay(vOver, near.rgb, far), under = sixWay(-vOver, near.rgb, far), sun = mix(sixWay(vSunWay.xyz, near.rgb, far), vSunWay.w, uSoft > 0.5 ? 0.0 : ${number(SMOKE.bulk.share)} * mix(${number(SMOKE.soft.day.bulk)}, 1.0, night));
  vec3 day = ${vector(steamSun)} * sun + ${vector(SMOKE.dayAir)} * mix(even, over, ${number(SMOKE.dayTop)}) + ${vector(SMOKE.dayGround)} * under;
  vec3 dark = ${vector(sunOnWhite(NIGHT.sunColour, NIGHT.sunIntensity * SMOKE.moon))} * sun + ${vector(SMOKE.nightAir)} * mix(even, over, ${number(SMOKE.nightTop)}) * mix(${SMOKE.nightRise.share.map(number).join(', ')}, smoothstep(${SMOKE.nightRise.over.map(number).join(', ')}, vReal.y - uPad)) + vLamps * (near.b * ${number(SMOKE.lamps.below)} + (near.r + shade.r) * ${number(SMOKE.lamps.aside)} + under * ${number(SMOKE.lamps.under)});
  vec3 tint = mix(mix(${vector(SMOKE.fire.hot)}, ${vector(SMOKE.fire.warm)}, smoothstep(${SMOKE.fire.warms.map(number).join(', ')}, fireMetres)), ${vector(SMOKE.fire.pale)}, smoothstep(${SMOKE.fire.pales.map(number).join(', ')}, fireMetres));
  float deep = smoothstep(${SMOKE.fire.deep.map(number).join(', ')}, fireMetres), faces = dot(toFire, cameraPosition - vReal) / max(fireMetres * distance(cameraPosition, vReal), ${number(SMOKE.tiny)});
  float glow = uFire * ${number(SMOKE.fire.gain)} * exp(-fireMetres / ${number(SMOKE.fire.fades)}) / (1.0 + fireMetres * fireMetres / ${number(SMOKE.fire.reach ** 2)}) * mix(${SMOKE.fire.fold.map(number).join(', ')}, smoothstep(${SMOKE.fire.high.map(number).join(', ')}, vReal.y - uPad)) * mix(1.0, mix(${SMOKE.fire.behind.map(number).join(', ')}, smoothstep(${SMOKE.fire.faces.map(number).join(', ')}, faces)), deep);
  vec3 colour = mix(day, dark, night) * uTint + tint * glow * mix(sixWay(vFireWay.xyz, near.rgb, far), even, mix(${SMOKE.fire.even.map(number).join(', ')}, deep));
  colour += ${vector(SMOKE.spark.glow)} * vPuff.w * even;
  float air = max(metres - ${number(SMOKE.clear)}, 0.0) * mix(${SMOKE.hazier.map(number).join(', ')}, night), haze = min(1.0 - exp(-fogDensity * fogDensity * air * air), ${number(SMOKE.hazeMost)});
  gl_FragColor = vec4(mix(colour, fogColor, haze) * alpha, alpha);
}`;

export function buildSmoke(name: string, puffs: readonly Puff[], light: SmokeLight, shared: MirageUniforms, order: number, loop = false, tint: Triple = [1, 1, 1]): SmokeView {
  const clock = { value: 0 }, amount = { value: 1 };
  const uniforms = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...light, uTurn: shared.uTurn, uDayWay: shared.uDayWay, uClock: clock, uAmount: amount, uLoop: { value: loop ? 1 : 0 }, uSoft: { value: loop ? 1 : 0 }, uTint: { value: new THREE.Vector3(...tint) } };
  const material = new THREE.ShaderMaterial({ name, uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, fog: true, transparent: true, premultipliedAlpha: true, depthWrite: false });
  const mesh = new THREE.Mesh(puffGeometry(puffs), material), from = loop ? -Infinity : Math.min(...puffs.map(({ born }) => born)), until = loop ? Infinity : Math.max(...puffs.map(({ born, life }) => born + life));
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  mesh.visible = false;
  return {
    mesh, from, until,
    show(at, share) {
      clock.value = at;
      amount.value = share;
      mesh.visible = share > 0 && at > from && at < until;
    },
  };
}
