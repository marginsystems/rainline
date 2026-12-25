import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mod } from '../../../sim/math.ts';
import { COURSE_METRES } from '../../../sim/mirage/course.ts';
import type { Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { DAY_FILL_GLSL } from './day-fill.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';
import { vergeHeight } from './ground-plan.ts';
import { GROUND_PARS, MASS, type LandAssets } from './land.ts';
import { extrude, type ProfilePoint } from './place.ts';
import { ROCKS } from './rocks.ts';
import { SCREE, screeLift } from './scree-plan.ts';

export const SCREE_LOOK = {
  grit: 1.7,
  stones: { metres: 6.4, turn: 0.7, middle: [0.127, 0.098, 0.058], share: 0.62 },
  tint: [1.15, 1.2, 1.45],
  litter: { metres: 3.1, from: 0.118, to: 0.165, colour: [0.105, 0.068, 0.033], grain: 6, share: 0.6 },
  relief: [1.1, 1.3],
  edge: { from: 0.07, ragged: 1.6 },
  shade: { from: 0.16, to: 0.7, dark: 0.5 },
  mass: [0.8, 1.06],
  thrown: 0.86,
} as const;

const { edge, litter, relief, shade, stones } = SCREE_LOOK;

export const SCREE_NORMAL = `vec2 screePlan = groundTurn(${n(stones.turn)}) * vMirage.xz;
vec3 screeGrit = texture2D(tSoil, vMirage.xz / ${n(SCREE_LOOK.grit)}).rgb, screeStones = texture2D(tSoil, screePlan / ${n(stones.metres)}).rgb, screeLeaves = texture2D(tGrass, vMirage.xz / ${n(litter.metres)}).rgb;
if (vHeap < ${n(edge.from)} + (groundLuma(screeStones) - ${n(stones.middle[1])}) * ${n(edge.ragged)}) discard;
vec3 screeUp = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
screeUp *= screeUp.y < 0.0 ? -1.0 : 1.0;
vec3 screeColour = screeGrit * mix(vec3(1.0), screeStones / ${v(stones.middle)}, ${n(stones.share)}) * ${v(SCREE_LOOK.tint)};
screeColour = mix(screeColour, ${v(litter.colour)} * (0.4 + groundLuma(screeGrit) * ${n(litter.grain)}), smoothstep(${n(litter.from)}, ${n(litter.to)}, groundLuma(screeLeaves)) * ${n(litter.share)});
diffuseColor.rgb = screeColour * (1.0 - ${n(shade.dark)} * smoothstep(${n(shade.from)}, ${n(shade.to)}, vHeap)) * mix(${n(SCREE_LOOK.mass[0])}, ${n(SCREE_LOOK.mass[1])}, massTone(vMirage));
vec2 screeLean = (texture2D(tSoilRelief, vMirage.xz / ${n(SCREE_LOOK.grit)}).xy * 2.0 - 1.0) * ${n(relief[0])} + (texture2D(tSoilRelief, screePlan / ${n(stones.metres)}).xy * 2.0 - 1.0) * ${n(relief[1])};
normal = normalize((viewMatrix * vec4(screeUp + vec3(screeLean.x, 0.0, screeLean.y), 0.0)).xyz);
nonPerturbedNormal = normalize((viewMatrix * vec4(screeUp, 0.0)).xyz);
${DAY_FILL_GLSL}`;

export const SCREE_LIT = `float screeOpen = mix(1.0 - ${n(SCREE_LOOK.thrown)} * massShade(vMirage, length(vViewPosition) * ${n(MASS.thrown.print)}) * smoothstep(0.0, ${n(shade.to)}, vHeap), 1.0, uTurn);
reflectedLight.directDiffuse *= screeOpen;
reflectedLight.directSpecular *= screeOpen;`;

export function screeProfile(station: number): ProfilePoint[] {
  const { bedded, dive } = SCREE;
  return SCREE.laterals.map((lateral, k) => ({ lateral, y: vergeHeight(lateral) + screeLift(station, lateral) - (k === 0 ? bedded : 0) - Math.max(0, lateral - dive.from) * dive.metres }));
}

export function buildScree(track: Track, land: LandAssets, shared: MirageUniforms): THREE.Mesh {
  const wide = SCREE.laterals.length, geometry = mergeGeometries(SCREE.spans.map(([from, to]) => {
    const strip = extrude(track, from, to, SCREE.step, screeProfile), stations = strip.getAttribute('uv'), heap = new Float32Array(stations.count), cut = new Float32Array(stations.count);
    for (let i = 0; i < heap.length; i++) {
      const station = mod(stations.getY(i), COURSE_METRES);
      heap[i] = i % wide / (wide - 1);
      cut[i] = station > ROCKS.cut.from && station < ROCKS.cut.to ? 1 : 0;
    }
    return strip.setAttribute('aHeap', new THREE.BufferAttribute(heap, 1)).setAttribute('aCut', new THREE.BufferAttribute(cut, 1));
  })), mesh = new THREE.Mesh(geometry, finish(new THREE.MeshStandardMaterial({ roughness: 0.97, side: THREE.DoubleSide }), shared, 'scree', {
    family: 'slopes', world: 'both', probes: true, uniforms: land.ground, vertex: { declare: 'attribute float aHeap;\nvarying float vHeap;', body: 'vHeap = aHeap;' }, declare: `varying float vHeap;\n${GROUND_PARS}`, normal: SCREE_NORMAL, lit: SCREE_LIT,
  }));
  mesh.name = 'flora';
  mesh.receiveShadow = true;
  mesh.layers.set(UNREFLECTED_LAYER);
  return mesh;
}
