import * as THREE from 'three';
import { FLOAT } from '../../sim/mirage/craft.ts';
import { SEA_LEVEL } from '../../sim/mirage/sky-way.ts';
import { UNREFLECTED_LAYER } from '../render/reflection.ts';
import { glslNumber as number, glslVector as vector } from '../world/mirage/glsl.ts';
import { CRAFT_GLSL, drawFor, HASH_GLSL, HOLDS_WATER, type CraftUniforms } from './craft-light.ts';
import { TRAIL } from './craft-trail.ts';
import { lineIndex, WATERLINE_GLSL } from './waterline.ts';

export const WAKE = {
  name: 'craft-wake',
  columns: 56,
  near: { samples: 44, rows: 150 },
  order: -0.9,
  lift: 0.03,
  apart: 0.008,
  runs: [9, 34],
  opens: { core: 1.3, arms: 0.7 },
  arms: { rises: [0.012, 0.055], from: 1.44, pace: 2.7, curve: 0.86, speed: FLOAT.planes, slow: 0.6, high: 0.36, lasts: 0.95, wide: [0.17, 0.34], steepest: 1.1, outside: 0.55, inner: 2.4, foam: 1, foamLasts: 2.5 },
  room: [0.9, 2.5],
  wander: { metres: [7.9, 2.3, 0.74], share: [0.95, 0.5], lumps: [0.42, 1.16], from: 0.14, opens: 1.9, more: 0.5 },
  breaks: { after: [0.035, 0.13], patch: [0.34, 0.6], falls: 0.42, spreads: 2.5, foam: 0.62 },
  core: { half: [0.98, 1.35], curve: 0.75, ragged: [0.3, 0.85], metres: 1.7, foam: [1.14, 0.6], opens: [0.07, 0.6], stays: 0.35, lasts: 2.1 },
  mound: { high: 0.24, wide: [0.42, 0.95], rises: [0.03, 0.15], lasts: 0.8, metres: 1.5 },
  between: { foam: 0.62, lasts: 1.7 },
  landing: { foam: 0.5, from: [0.03, 0.16], lasts: 1.2 },
  slam: { full: 8, foam: 0.92, lasts: 2.4, tears: [0.35, 0.9], hole: [0.1, 0.36], half: 1.25 },
  rim: [0.82, 1],
  tail: [0.8, 0.99],
  lace: { fine: [2.1, 3.3], coarse: [4.7, 8.3], old: [0.05, 0.6], keep: 0.3, spread: 1.25, soft: [0.52, 0.34], even: [0.012, 0.06], thin: 0.5, milk: [0.3, 0.3, 0.45], drawn: 0.42 },
  boil: { coarse: [0.2, 0.2], fine: [0.06, 0.14], range: 3.4 },
  billow: { tile: [3.6, 5.2], high: 0.42, floor: 0.24, rim: [0.84, 1], lasts: 1.15, rises: [0.044, 0.1], share: [1, 0.9], reach: 0.07, level: 2.6, steepest: 1.7, folds: [0.16, 0.74], shut: 0.24, tint: [0.4, 0.68, 0.72], pale: 0.84, ridges: 0.6, casts: { metres: 0.42, level: 3, over: [-0.06, 0.16], least: 0.12 } },
  aerated: { day: [0.03, 0.108, 0.118], night: [0.004, 0.009, 0.013] },
  hollow: { day: [0.008, 0.036, 0.045], night: [0.002, 0.005, 0.008] },
  body: { core: 0.92, arms: 0.7, between: 0.6 },
  full: 0.5,
} as const;

const { arms, wander, breaks, core, mound, between, landing, slam, lace, boil, billow, aerated, hollow, body } = WAKE, pair = (values: readonly number[]): string => values.map(number).join(', ');

const SHAPE = `struct Arm { float x; float wide; float high; float patch2; };
float armReach(float age, float speed){
  return ${number(arms.from)} + ${number(arms.pace)} * pow(max(age, 0.0), ${number(arms.curve)}) * mix(${number(arms.slow)}, 1.0, smoothstep(${pair(arms.speed)}, speed));
}
float wakeWide(float age, float speed){ return armReach(age, speed) + ${number(WAKE.room[0])} + ${number(WAKE.room[1])} * pow(max(age, 0.0), 0.8); }
Arm armOf(float side, float metre, float age, float speed){
  float slow = wander(metre / ${number(wander.metres[0])} + side * 37.0 + 60.0), quick = wander(metre / ${number(wander.metres[1])} + side * 53.0 + 90.0), broken = smoothstep(${pair(breaks.after)}, age);
  Arm arm;
  arm.x = armReach(age, speed) + ((slow - 0.5) * ${number(wander.share[0])} + (quick - 0.5) * ${number(wander.share[1])}) * (${number(wander.from)} + (1.0 - exp(-age * ${number(wander.opens)})) * (1.0 + ${number(wander.more)} * age));
  arm.wide = (${number(arms.wide[0])} + ${number(arms.wide[1])} * age) * (0.62 + 0.8 * slow);
  arm.patch2 = mix(1.0, smoothstep(${pair(breaks.patch)}, quick * 0.7 + slow * 0.3), broken);
  arm.high = ${number(arms.high)} * (0.3 + 1.1 * quick) * mix(${pair(wander.lumps)}, wander(metre / ${number(wander.metres[2])} + side * 53.0 + 90.0)) * mix(1.0, ${number(breaks.falls)} * (0.35 + arm.patch2), broken) * smoothstep(${pair(arms.rises)}, age) * exp(-age / ${number(arms.lasts)});
  return arm;
}
float wakeRelief(float x, float metre, float age, float wide, vec4 force){
  float side = x < 0.0 ? -1.0 : 1.0, outside = 1.0 - ${number(arms.outside)} * force.z * side;
  Arm arm = armOf(side, metre, age, force.w);
  float high = arm.high * bell(abs(x), arm.x, arm.wide) * outside;
  high += ${number(mound.high)} * (0.45 + wander(metre / ${number(mound.metres)} + 20.0)) * bell(x, (wander(metre / 3.7 + 7.0) - 0.5) * 0.5, ${number(mound.wide[0])} + ${number(mound.wide[1])} * age) * smoothstep(${pair(mound.rises)}, age) * exp(-age / ${number(mound.lasts)});
  return high * force.x * smoothstep(${pair(WAKE.runs)}, force.w) * (1.0 - smoothstep(${pair(WAKE.rim)}, abs(x) / wide));
}
float billowHigh(float x, float age, float wide, vec4 force){
  float aside = abs(x) / max(wide, 0.1);
  return ${number(billow.high)} * mix(${pair(billow.share)}, smoothstep(0.3, 0.75, aside)) * smoothstep(${pair(billow.rises)}, age) * exp(-age / ${number(billow.lasts)}) * force.x * smoothstep(${pair(WAKE.runs)}, force.w) * (1.0 - smoothstep(${pair(billow.rim)}, aside));
}
vec2 billowAt(float x, float metre){ return vec2(x, metre) / ${vector(billow.tile)}; }`;

const VERTEX = `uniform sampler2D tSpray;
${CRAFT_GLSL}
${HASH_GLSL}
${WATERLINE_GLSL}
${SHAPE}
varying vec4 vRun;
varying vec4 vForce;
varying vec3 vPlace;
varying vec2 vLeft;
varying float vTail;
varying vec3 vStart;
void main(){
  int last = trailLast();
  vec4 car = trailAt(0, 0);
  mat3 pose = poseOf(car.w, trailAt(1, 0).w, trailAt(2, 0).x);
  float high = car.y - ${number(SEA_LEVEL)};
  vStart = max(-vec3(cutsAt(${lineIndex('keel')}, pose, high, 0.0), cutsAt(${lineIndex('sponson')}, pose, high, -1.0), cutsAt(${lineIndex('sponson')}, pose, high, 1.0)), vec3(0.0));
  float back = min(position.y, float(last));
  int near = int(floor(back));
  vec4 at = trailMix(0, back), run = trailMix(1, back), force = trailMix(2, back), more = trailMix(3, back);
  vec2 way = trailAt(0, max(near - 1, 0)).xz - trailAt(0, min(near + 2, last)).xz;
  float metres = length(way);
  way = metres > 0.05 ? way / metres : vec2(sin(at.w), cos(at.w));
  vLeft = vec2(way.y, -way.x);
  float age = max(uClock - run.y, 0.0), wide = wakeWide(age, run.z), x = position.x * wide;
  vForce = vec4(force.y, force.z, more.w, run.z);
  vRun = vec4(run.x, x, age, wide);
  vTail = 1.0 - smoothstep(${pair(WAKE.tail)}, position.y / ${number(TRAIL.samples - 1)});
  vPlace = vec3(at.x + vLeft.x * x, ${number(SEA_LEVEL + WAKE.lift)} + float(uBody) * ${number(WAKE.apart)} + wakeRelief(x, run.x, age, wide, vForce) + max(textureLod(tSpray, billowAt(x, run.x), ${number(billow.level)}).b - ${number(billow.floor)}, 0.0) * billowHigh(x, age, wide, vForce), at.z + vLeft.y * x);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
}`;

const FRAGMENT = `uniform sampler2D tFoam;
uniform sampler2D tSpray;
${CRAFT_GLSL}
${HASH_GLSL}
${SHAPE}
varying vec4 vRun;
varying vec4 vForce;
varying vec3 vPlace;
varying vec2 vLeft;
varying float vTail;
varying vec3 vStart;
void main(){
  float held = smoothstep(0.0, ${number(WAKE.full)}, vForce.x) * vTail;
  if (held < 0.004) discard;
  float metre = vRun.x, x = vRun.y, age = vRun.z, wide = max(vRun.w, 0.1), side = x < 0.0 ? -1.0 : 1.0, aside = abs(x), outside = 1.0 - ${number(arms.outside)} * vForce.z * side;
  vec3 toEye = cameraPosition - vPlace;
  float away = length(toEye), pixel = max(length(dFdx(vPlace.xz)), length(dFdy(vPlace.xz))), gone = uTrail[uBody].z - metre, behind = smoothstep(vStart.x, vStart.x + ${number(WAKE.opens.core)}, gone), begun = side < 0.0 ? vStart.y : vStart.z, beside = smoothstep(begun, begun + ${number(WAKE.opens.arms)}, gone);
  vec3 view = toEye / max(away, 0.001);
  Arm arm = armOf(side, metre, age, vForce.w);
  float old = smoothstep(${pair(lace.old)}, age);
  float across = x + side * step(arm.x, aside) * arm.high * (1.0 - bell(aside, arm.x, arm.wide)) * outside * vForce.x * smoothstep(${pair(WAKE.runs)}, vForce.w);
  vec3 fine = texture2D(tFoam, vec2(across, metre) / ${vector(lace.fine)}).rgb, coarse = texture2D(tFoam, vec2(across, metre) / ${vector(lace.coarse)} + 0.31).rgb;
  vec2 lump = billowAt(x, metre), sunny = vec2(dot(SUN_WAY.xz, vLeft), dot(SUN_WAY.xz, vec2(-vLeft.y, vLeft.x)));
  sunny /= max(length(sunny), 0.01);
  vec3 torn = texture2D(tSpray, lump).rgb;
  float share = mix(0.45, ${number(1 - lace.keep)}, old), order = clamp((mix(mix(fine.r, coarse.r, share), torn.r, ${number(lace.drawn)} * (1.0 - 0.5 * old)) - 0.5) * mix(1.1, ${number(lace.spread)}, old) + 0.5, 0.0, 1.0);
  float ragged = (wander(metre / ${number(core.metres)} + side * 19.0 + 30.0) - 0.5) * (${number(core.ragged[0])} + ${number(core.ragged[1])} * min(age, 1.4)), half2 = ${number(core.half[0])} + ${number(core.half[1])} * pow(max(age, 0.0), ${number(core.curve)}) + ragged;
  float inside = 1.0 - smoothstep(half2 - 0.22 - 0.5 * min(age, 1.2), half2 + 0.12 + 0.4 * min(age, 1.2), aside), middle = inside * mix(${pair(core.foam)}, smoothstep(${pair(core.opens)}, age)) * exp(-max(age - ${number(core.stays)}, 0.0) / ${number(core.lasts)});
  float crest = bell(aside, arm.x, arm.wide * mix(${number(arms.inner)}, 1.2, step(arm.x, aside))), fallen = bell(aside, arm.x - arm.wide * 0.8, arm.wide * ${number(breaks.spreads)}) * arm.patch2 * ${number(breaks.foam)} * smoothstep(${pair(breaks.after)}, age);
  float line = max(crest * arm.patch2 * ${number(arms.foam)}, fallen) * outside * exp(-age / ${number(arms.foamLasts)});
  float room = 1.0 - smoothstep(-0.4, 0.3, aside - arm.x), spread = room * ${number(between.foam)} * exp(-age / ${number(between.lasts)});
  float flecks = smoothstep(half2 - 0.2, half2 + 0.5, aside) * (1.0 - smoothstep(0.55, 1.0, aside / wide)) * ${number(landing.foam)} * smoothstep(${pair(landing.from)}, age) * exp(-age / ${number(landing.lasts)}) * outside;
  float hit = min(vForce.y / ${number(slam.full)}, 1.0), struck = hit * (1.0 - smoothstep(0.6, 0.95, aside / wide)) * ${number(slam.foam)} * exp(-age / ${number(slam.lasts)}), hole = smoothstep(${pair(slam.tears)}, hit) * (1.0 - smoothstep(${pair(slam.hole)}, age)) * (1.0 - smoothstep(${number(slam.half * 0.7)}, ${number(slam.half * 1.3)}, aside));
  middle *= behind;
  line = max(line, 0.0) * beside;
  spread *= behind;
  flecks *= beside;
  float amount = clamp((1.0 - (1.0 - middle) * (1.0 - line) * (1.0 - spread) * (1.0 - flecks)) * step(0.0001, middle + line + spread + flecks), 0.0, 1.08);
  amount = max(amount, struck * behind) * (1.0 - 0.94 * hole) * held;
  float soft = mix(${pair(lace.soft)}, old), cut = 1.0 - amount, foam = smoothstep(cut - soft * 0.5, cut + soft * 0.5, order) * smoothstep(0.0, 0.05, amount);
  foam = mix(foam, clamp(amount, 0.0, 1.0), smoothstep(${pair(lace.even)}, pixel / ${number(lace.coarse[0])}));
  float cover = foam * mix(1.0, mix(${number(lace.thin)}, 1.0, smoothstep(0.0, 0.34, order - cut)), old);
  float reach = max(0.05, pixel), relief = (wakeRelief(x + reach, metre, age, wide, vForce) - wakeRelief(x - reach, metre, age, wide, vForce)) / (2.0 * reach);
  relief /= sqrt(1.0 + relief * relief / ${number(arms.steepest ** 2)});
  vec2 slope = (fine.gb - 0.5) * mix(${pair(boil.fine)}, old) + (coarse.gb - 0.5) * mix(${pair(boil.coarse)}, old);
  slope *= ${number(boil.range * 2)} * foam * (1.0 - smoothstep(${pair(lace.even)}, pixel / ${number(lace.fine[0])} * 0.4));
  vec3 before = texture2D(tSpray, lump + sunny * ${number(billow.reach)} / ${vector(billow.tile)}).rgb;
  float swell = torn.b, tall = billowHigh(x, age, wide, vForce), climbs = (before.b - swell + (before.r - torn.r) * ${number(billow.ridges)}) * tall / ${number(billow.reach)};
  climbs /= sqrt(1.0 + climbs * climbs / ${number(billow.steepest ** 2)});
  slope += sunny * climbs;
  float casts = (textureLod(tSpray, lump + sunny * ${number(billow.casts.metres)} / ${vector(billow.tile)}, ${number(billow.casts.level)}).b - swell) * tall, lies = mix(1.0, ${number(billow.casts.least)}, smoothstep(${pair(billow.casts.over)}, casts));
  vec2 lean = vLeft * (relief + slope.x) + vec2(-vLeft.y, vLeft.x) * slope.y;
  vec3 normal = normalize(vec3(-lean.x, 1.0, -lean.y));
  float mirror = 0.02 + 0.98 * pow(max(1.0 - clamp(dot(normal, view), 0.0, 1.0), 0.0), 5.0), cavity = clamp(mix(${number(lace.milk[0])} + fine.r * ${number(lace.milk[1])} + coarse.r * ${number(lace.milk[2])}, smoothstep(0.0, 0.5, order - cut), old), 0.0, 1.0);
  float open = mix(1.0, smoothstep(${pair(billow.folds)}, swell), clamp(tall / ${number(billow.high)} * 1.4, 0.0, 1.0));
  cavity *= mix(${number(billow.shut)}, 1.0, open);
  vec3 froth = frothShaded(normal, cavity, lies) * mix(${vector(billow.tint)}, vec3(${number(billow.pale)}), open), deep = mix(mix(${vector(hollow.night)}, ${vector(hollow.day)}, uDaylight), mix(${vector(aerated.night)}, ${vector(aerated.day)}, uDaylight), (1.0 - hole) * smoothstep(0.05, 0.75, order)), water = mix(deep * (0.5 + 0.75 * max(dot(normal, SUN_WAY), 0.0) / SUN_WAY.y), skyTone(), mirror * 0.7);
  float wet = held * max(behind * inside * ${number(body.core)} * exp(-age / ${number(core.lasts)}), max(beside * crest * ${number(body.arms)} * exp(-age / ${number(arms.lasts)}), behind * room * ${number(body.between)} * exp(-age / ${number(between.lasts)})));
  float alpha = max(cover, wet);
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(throughAir(mix(water, froth, cover / max(alpha, 0.001)), away) * alpha, alpha);
}`;

export const wakeRows = (samples: number = TRAIL.samples): number[] => {
  const { samples: near, rows } = WAKE.near, dense = Math.min(near, samples - 1);
  return [...Array.from({ length: rows }, (_, i) => dense * (i / rows) ** 1.25), ...Array.from({ length: samples - dense }, (_, i) => dense + i)];
};

export function wakeGeometry(columns: number = WAKE.columns, rows: readonly number[] = wakeRows()): THREE.BufferGeometry {
  const places = new Float32Array((columns + 1) * rows.length * 3), faces: number[] = [];
  rows.forEach((back, row) => {
    for (let column = 0; column <= columns; column++) {
      const at = (row * (columns + 1) + column) * 3;
      places[at] = column / columns * 2 - 1;
      places[at + 1] = back;
      if (row === rows.length - 1 || column === columns) continue;
      const a = at / 3, b = a + columns + 1;
      faces.push(a, a + 1, b, a + 1, b + 1, b);
    }
  });
  return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(places, 3)).setIndex(faces);
}

export function buildWakes(uniforms: CraftUniforms): THREE.Mesh[] {
  const geometry = wakeGeometry(), material = new THREE.ShaderMaterial({ name: WAKE.name, uniforms: { ...uniforms }, vertexShader: VERTEX, fragmentShader: FRAGMENT, fog: true, side: THREE.DoubleSide, ...HOLDS_WATER, depthWrite: true });
  return Array.from({ length: TRAIL.bodies }, (_, body) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `${WAKE.name}-${body}`;
    mesh.renderOrder = WAKE.order;
    mesh.layers.set(UNREFLECTED_LAYER);
    drawFor(mesh, material, uniforms, body);
    return mesh;
  });
}

export const WAKE_SHADERS = { vertex: VERTEX, fragment: FRAGMENT } as const;
