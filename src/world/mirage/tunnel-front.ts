import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Track } from '../../../sim/track.ts';
import { tiledTexture } from '../surfaces.ts';
import { DAY_FILL_GLSL } from './day-fill.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { frontPlates, plateSheet } from './front-plates.ts';
import { FRONT, frontStone } from './front-stone.ts';
import type { LandAssets } from './land.ts';
import { STONE_SHEET } from './masonry.ts';
import { mouths } from './mouth.ts';
import { TUNNEL } from './tunnel.ts';

export const WEAR = {
  relief: 1.3,
  rough: { stone: 0.94, plates: 0.62 },
  lean: [0.83, 0.37],
  noise: { level: 0.122, gain: 15 },
  patch: { metres: 19, soft: 5 },
  grain: { metres: 2.9, soft: 2 },
  run: { metres: [11, 120], soft: 5 },
  thread: { metres: [3.7, 70], soft: 4 },
  lime: { metres: [7.3, 90], soft: 5 },
  greyed: { share: 0.34, warm: [1.04, 1, 0.92] },
  cloud: [0.78, 0.36],
  soot: { colour: [0.24, 0.225, 0.215], share: 0.8, reach: [0.1, 2.7], rise: [4.4, 8.2], under: 0.42 },
  nook: { reach: 0.42, share: 0.5, ring: 0.3 },
  streak: { colour: [0.3, 0.275, 0.245], share: 0.8, metres: 3.6, from: 0.02 },
  bloom: { colour: [0.5, 0.475, 0.42], share: 0.4, metres: 3 },
  damp: { colour: [0.44, 0.43, 0.38], reach: [0.1, 2.5] },
  moss: [0.052, 0.06, 0.021],
  lichen: [0.2, 0.18, 0.125],
} as const;

const float = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const triple = (value: readonly number[]): string => `vec3(${value.map(float).join(', ')})`;
const pair = (value: readonly number[]): string => value.map(float).join(', ');
const noise = (place: string, soft: number): string => `stoneNoise(${place}, ${float(soft)})`;
const along = (metres: readonly number[], shift: number): string => `vec2(stoneAt.x / ${float(metres[0] ?? 1)} + ${float(shift)}, vWall.y / ${float(metres[1] ?? 1)})`;

const { patch, grain, run, thread, lime, greyed, cloud, soot, nook, streak, bloom, damp } = WEAR, { face, ring, pilaster } = FRONT, { wall, rise, bandTop } = TUNNEL;

export const FRONT_PARS = `uniform sampler2D tGrass;
varying vec4 vWall;
float stoneNoise(vec2 at, float soft){ return (dot(textureLod(tGrass, at, soft).rgb, vec3(0.2126, 0.7152, 0.0722)) - ${float(WEAR.noise.level)}) * ${float(WEAR.noise.gain)}; }`;

export const FRONT_WEAR = `vec2 stoneAt = vWall.xy + vWall.z * vec2(${pair(WEAR.lean)});
vec3 stoneWay = inverseTransformDirection(nonPerturbedNormal, viewMatrix);
float stonePatch = ${noise(`stoneAt / ${float(patch.metres)}`, patch.soft)}, stoneGrain = ${noise(`stoneAt / ${float(grain.metres)}`, grain.soft)};
float stoneRun = ${noise(along(run.metres, 0), run.soft)}, stoneThread = ${noise(along(thread.metres, 0.21), thread.soft)}, stoneLime = ${noise(along(lime.metres, 0.37), lime.soft)};
float stoneLight = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)), stoneJoint = 1.0 - smoothstep(0.03, 0.15, stoneLight);
diffuseColor.rgb = mix(diffuseColor.rgb, stoneLight * ${triple(greyed.warm)}, ${float(greyed.share)});
float stoneFlat = smoothstep(0.45, 0.85, stoneWay.y), stoneFace = 1.0 - smoothstep(0.3, 0.7, abs(stoneWay.y));
float stoneLedge = max(vWall.w - vWall.y, 0.0);
diffuseColor.rgb *= ${float(cloud[0])} + ${float(cloud[1])} * clamp(stonePatch + 0.5, 0.0, 1.0) + 0.1 * stoneGrain;
float stoneDrip = smoothstep(${float(streak.from)}, ${float(streak.from + 0.62)}, stoneRun + 0.45 * stoneThread + 0.34 - stoneLedge / ${float(streak.metres)}) * stoneFace;
diffuseColor.rgb *= mix(vec3(1.0), ${triple(streak.colour)}, stoneDrip * ${float(streak.share)});
float stoneBloom = smoothstep(0.35, 1.0, stoneLime + 0.4 * stoneThread + 0.36 - stoneLedge / ${float(bloom.metres)}) * stoneFace * (1.0 - stoneJoint);
diffuseColor.rgb = mix(diffuseColor.rgb, ${triple(bloom.colour)}, stoneBloom * ${float(bloom.share)});
vec2 stoneUp = vec2(vWall.x, max(vWall.y - ${float(bandTop)}, 0.0)), stoneWide = vec2(${pair([wall, rise])});
float stoneRing = length(stoneUp / stoneWide), stoneOff = (stoneRing - 1.0) * stoneRing / max(length(stoneUp / (stoneWide * stoneWide)), 1e-4);
float stoneSoot = (1.0 - smoothstep(${pair(soot.reach)}, stoneOff - 0.8 * stonePatch - 0.4 * stoneRun)) * smoothstep(${pair(soot.rise)}, vWall.y) * mix(${float(soot.under)}, 1.0, stoneFace);
diffuseColor.rgb *= mix(vec3(1.0), ${triple(soot.colour)}, stoneSoot * ${float(soot.share)});
float stoneBack = 1.0 - smoothstep(${pair([face + 0.03, face + 0.1])}, vWall.z);
float stoneNook = max(1.0 - smoothstep(0.0, ${float(nook.reach)}, stoneLedge), stoneBack * max(1.0 - smoothstep(${pair([ring.outer, ring.outer + nook.ring])}, stoneOff), 1.0 - smoothstep(0.0, ${float(nook.ring)}, abs(${float(pilaster.from)} - abs(vWall.x)))));
diffuseColor.rgb *= 1.0 - stoneNook * stoneFace * ${float(nook.share)};
float stoneDamp = 1.0 - smoothstep(${pair(damp.reach)}, vWall.y + 1.1 * stonePatch + 0.3 * stoneGrain);
diffuseColor.rgb *= mix(vec3(1.0), ${triple(damp.colour)}, stoneDamp);
float stoneMoss = clamp(stoneDamp * (0.35 * smoothstep(0.0, 0.8, stoneGrain + stonePatch) + 0.75 * stoneJoint) + stoneFlat * smoothstep(-0.4, 0.5, stoneGrain + stonePatch * 0.6) * 0.7, 0.0, 0.85);
diffuseColor.rgb = mix(diffuseColor.rgb, ${triple(WEAR.moss)}, stoneMoss);
diffuseColor.rgb = mix(diffuseColor.rgb, ${triple(WEAR.lichen)}, stoneFlat * (1.0 - stoneMoss) * 0.6);
${DAY_FILL_GLSL}`;

const LEVEL = { size: 1, colour: [128, 128, 255, 255] } as const;

function levelTexture(): THREE.DataTexture {
  const texture = new THREE.DataTexture(new Uint8Array(LEVEL.colour), LEVEL.size, LEVEL.size);
  texture.needsUpdate = true;
  return texture;
}

export function buildTunnelFront(track: Track, shared: MirageUniforms, land: LandAssets): { readonly stone: THREE.Mesh; readonly plates: THREE.Mesh } {
  const ends = mouths(track), worn = (map: THREE.Texture, normalMap: THREE.Texture, roughness: number): THREE.MeshStandardMaterial => finish(new THREE.MeshStandardMaterial({ map, normalMap, normalScale: new THREE.Vector2(WEAR.relief, WEAR.relief), roughness, vertexColors: true }), shared, 'tunnel-front', {
    family: 'fronts', baked: true, uniforms: land.ground, vertex: { declare: 'attribute vec4 aWall;\nvarying vec4 vWall;', body: 'vWall = aWall;' }, declare: FRONT_PARS, fragment: FRONT_WEAR,
  });
  return {
    stone: new THREE.Mesh(mergeGeometries(ends.map(frontStone)), worn(tiledTexture(STONE_SHEET.colour, true, 1, 1), tiledTexture(STONE_SHEET.normal, false, 1, 1), WEAR.rough.stone)),
    plates: new THREE.Mesh(mergeGeometries(ends.map(frontPlates)), worn(plateSheet(), levelTexture(), WEAR.rough.plates)),
  };
}
