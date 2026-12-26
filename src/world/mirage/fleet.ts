import * as THREE from 'three';
import { clamp, lerp } from '../../../sim/math.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { KINDS, planFleet, type BoatKind, type FleetBoat } from './anchorages.ts';
import { mirageAssets } from './assets.ts';
import { BOAT_CODES, BOAT_PARTS, BOAT_SORTS, LEISURE, leisureShape } from './boat-shapes.ts';
import { boatPose, buildWakes, COURSES, type Course } from './boat-wakes.ts';
import { finish, SLIM } from './finish.ts';
import { glslNumber as number, glslVector as vector } from './glsl.ts';
import { LAND } from './ground-plan.ts';
import { HARBOUR } from './harbour.ts';
import { buildLampPoints, type LampSpot } from './lamp-points.ts';
import { shapeOf } from './landmark-skin.ts';
import type { LandmarkMaker } from './landmarks.ts';

type Wave = readonly [size: number, pace: number, shift: number];
type Paint = readonly [number, number, number];

type Station = readonly [along: number, across: number];

const PAINTS: readonly Paint[] = [[0.03, 0.068, 0.14], [0.25, 0.05, 0.034], [0.045, 0.14, 0.13], [0.6, 0.58, 0.51], [0.085, 0.19, 0.28], [0.05, 0.095, 0.06], [0.29, 0.195, 0.085], [0.56, 0.55, 0.51], [0.86, 0.85, 0.81], [0.62, 0.68, 0.7], [0.02, 0.034, 0.06], [0.22, 0.022, 0.02]];
const SHEER: readonly Station[] = [[-5.4, 1.3], [-3.18, 1.12], [-0.74, 1.06], [1.48, 1.2], [3.48, 1.56], [4.81, 1.9], [5.7, 2.14]];

export const RIG = {
  parts: BOAT_PARTS,
  skin: { boot: 0.2, rail: 0.42, half: 1.8, deck: 2.2, orange: 1.6 },
  house: { half: 0.8955, taper: 0.024, along: [-3.96, -1.74], pale: 0.4 },
  tyre: [0.24, 0.235, 0.23],
  faded: [0.74, 0.88, 0.96],
  spar: [0.78, 0.86, 1],
  rope: { sides: 3, radius: 0.016, colour: [0.46, 0.41, 0.34] },
  stays: [
    [[0, 4.8, 1.35], [1.72, 1.14, 0.2]], [[0, 4.8, 1.35], [-1.72, 1.14, 0.2]], [[0, 5.7, 1.35], [0, 2.06, 5.35]],
    [[0.1, 1.94, 5.3], [0.2, 1.02, 6.7]], [[0.2, 1.02, 6.7], [0.32, 0.3, 8.3]], [[0.32, 0.3, 8.3], [0.46, -0.5, 10.6]],
  ],
  cover: { across: [-1.68, -1.6, -0.8, 0, 0.8, 1.6, 1.68], high: [0.9, 1.14, 1.32, 1.53, 1.32, 1.14, 0.9], along: [-1.45, -0.85, -0.25, 0.35, 0.95], sag: [0.05, -0.05, 0.03, -0.06, 0.04], tone: 0.92 },
} as const;

export const FLEET = {
  name: 'fishing-boat',
  part: 'Boat',
  names: { fisher: 'fishing-boats', leisure: 'yachts-and-launches' },
  paints: PAINTS,
  bare: [0.6, 0.6, 0.6],
  rough: { hull: 0.5, glass: 0.07 },
  codes: BOAT_CODES,
  pole: 0.05,
  fold: { metres: [60, 170], thin: [0.75, 1], mast: [0, 0.8], cabin: [0, 1, 0], pale: 0.8 },
  backdrop: [0.055, 0.07, 0.078],
  cover: { share: 0.55, cloths: [[0.34, 0.3, 0.225], [0.085, 0.15, 0.2], [0.095, 0.12, 0.085]] },
  roofs: { pale: 0.42, colour: [0.56, 0.55, 0.5], share: 0.86 },
  stripe: { from: 0.2, to: 0.35, light: [0.56, 0.52, 0.43], dark: [0.17, 0.045, 0.032], bright: 0.4 },
  wet: { from: 0.05, to: 0.19, dark: 0.28, green: [0.005, 0.011, 0.006], rough: 0.14 },
  wear: { blots: [1.3, 3.1], runs: [3.4, 0.45], rust: [0.17, 0.07, 0.03], from: [0.6, 0.86], share: 0.62, planks: 4, seam: 0.36, grime: [0.3, 0.86] },
  pane: { horizon: [0.5, 0.48, 0.45], zenith: [0.15, 0.26, 0.41], sea: [0.075, 0.13, 0.145], dusk: [1.05, 0.66, 0.42], least: 0.15, turn: [-0.2, 0.12] },
  sway: { roll: [0.05, 0.93, 0], pitch: [0.022, 0.71, 2], heave: [0.09, 1.1, 4], key: [0.137, 0.291], spread: Math.PI * 12 },
  cabin: { lit: 0.5, glow: [1.5, 0.86, 0.36] },
  lamp: { at: { fisher: [0, 5.98, 1.35], yacht: [0, 15.02, 0.72], launch: [0, 4.72, -3.95], dinghy: [0, 0.7, 0] }, colour: [2.5, 1.8, 1], metres: 4.6 },
} as const;

type Point = readonly [number, number, number];
type Kind = keyof typeof RIG.parts;

interface Outfit {
  readonly places: number[];
  readonly ways: number[];
  readonly shades: number[];
  readonly fits: number[];
  readonly faces: number[];
}

export const sheerAt = (along: number): number => SHEER.reduce((high, [z, y], i) => {
  const [before, low] = SHEER[i - 1] ?? [z, y];
  return along > before ? lerp(low, y, clamp((along - before) / Math.max(z - before, 1e-6), 0, 1)) : high;
}, SHEER[0]?.[1] ?? 0);

function kindOf([x, y, z]: Point, code: number, pale: number, red: boolean): Kind {
  const { skin, house } = RIG, painted = code > (codes.glass + codes.paint) / 2;
  if (painted) return y < skin.deck ? 'hull' : 'roof';
  if (red && y < skin.boot + 0.01 && Math.abs(x) < skin.half) return 'hull';
  return code < codes.near && pale > house.pale && Math.abs(x) < house.half - house.taper * y && z > house.along[0] && z < house.along[1] ? 'house' : 'none';
}

function layRope({ places, ways, shades, fits, faces }: Outfit, from: Point, to: Point): void {
  const { sides, radius, colour } = RIG.rope, first = places.length / 3, start = new THREE.Vector3(...from), end = new THREE.Vector3(...to), run = end.clone().sub(start).normalize(), side = new THREE.Vector3(1, 0, 0).addScaledVector(run, -run.x).normalize(), up = run.clone().cross(side), way = new THREE.Vector3();
  for (const point of [start, end]) for (let i = 0; i < sides; i++) {
    const turn = i / sides * Math.PI * 2;
    way.copy(side).multiplyScalar(Math.cos(turn)).addScaledVector(up, Math.sin(turn));
    places.push(point.x + way.x * radius, point.y + way.y * radius, point.z + way.z * radius);
    ways.push(way.x, way.y, way.z);
    shades.push(...colour, codes.pole);
    fits.push(RIG.parts.rope, 0, radius, BOAT_SORTS.always);
  }
  for (let i = 0; i < sides; i++) {
    const a = first + i, b = first + (i + 1) % sides;
    faces.push(a, b, a + sides, b, b + sides, a + sides);
  }
}

function layCover({ places, ways, shades, fits, faces }: Outfit): void {
  const { across, high, along, sag, tone } = RIG.cover, first = places.length / 3, grid = new THREE.BufferGeometry(), corners: number[] = [], rows: number[] = [];
  along.forEach((z, i) => across.forEach((x, k) => corners.push(x, (high[k] ?? 0) + (sag[i] ?? 0) * (1 - Math.abs(x) / RIG.skin.half), z)));
  for (let i = 0; i < along.length - 1; i++) for (let k = 0; k < across.length - 1; k++) {
    const a = i * across.length + k, b = a + across.length;
    rows.push(a, b, a + 1, a + 1, b, b + 1);
  }
  grid.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3)).setIndex(rows).computeVertexNormals();
  places.push(...corners);
  ways.push(...Array.from(grid.getAttribute('normal').array));
  for (let i = 0; i < corners.length / 3; i++) {
    shades.push(tone, tone, tone, 0);
    fits.push(RIG.parts.cover, 0, 0, BOAT_SORTS.always);
  }
  faces.push(...rows.map((corner) => corner + first));
}

export function fitOut(shape: THREE.BufferGeometry): THREE.BufferGeometry {
  const position = shape.getAttribute('position'), normal = shape.getAttribute('normal'), shade = shape.getAttribute('_shade'), index = shape.getIndex(), { skin, tyre, faded, spar } = RIG;
  const outfit: Outfit = { places: [], ways: [], shades: [], fits: [], faces: index ? Array.from(index.array) : Array.from({ length: position.count }, (_, i) => i) };
  for (let i = 0; i < position.count; i++) {
    const at: Point = [position.getX(i), position.getY(i), position.getZ(i)], r = shade.getX(i), g = shade.getY(i), b = shade.getZ(i), code = shade.getW(i), red = r > g * skin.orange, kind = kindOf(at, code, g, red);
    const orange = kind === 'none' && code < codes.near && red, timber = Math.abs(code - codes.pole) < codes.near, tint: Point = timber ? spar : !orange ? [1, 1, 1] : Math.abs(at[0]) > skin.half ? [tyre[0], tyre[1] * r / Math.max(g, 0.01), tyre[2] * r / Math.max(b, 0.01)] : faded;
    outfit.places.push(...at);
    outfit.ways.push(normal.getX(i), normal.getY(i), normal.getZ(i));
    outfit.shades.push(r * tint[0], g * tint[1], b * tint[2], code);
    outfit.fits.push(RIG.parts[kind], kind === 'hull' ? clamp((at[1] - skin.boot) / Math.max(sheerAt(at[2]) - skin.rail - skin.boot, 0.1), 0, 1) : 0, FLEET.pole, BOAT_SORTS.always);
  }
  for (const [from, to] of RIG.stays) layRope(outfit, from, to);
  layCover(outfit);
  const dressed = new THREE.BufferGeometry();
  dressed.setAttribute('position', new THREE.Float32BufferAttribute(outfit.places, 3));
  dressed.setAttribute('normal', new THREE.Float32BufferAttribute(outfit.ways, 3));
  dressed.setAttribute('_shade', new THREE.Float32BufferAttribute(outfit.shades, 4));
  dressed.setAttribute('_fit', new THREE.Float32BufferAttribute(outfit.fits, 4));
  return dressed.setIndex(outfit.faces);
}

const UP = new THREE.Vector3(0, 1, 0);

export const boatMatrix = ({ x, z, yaw, size }: FleetBoat): THREE.Matrix4 => new THREE.Matrix4().compose(new THREE.Vector3(x, LAND.seaLevel, z), new THREE.Quaternion().setFromAxisAngle(UP, yaw), new THREE.Vector3(size, size, size));

const { codes, sway, cabin, rough } = FLEET;

export const boatKey = ({ x, z }: Pick<FleetBoat, 'x' | 'z'>): number => THREE.MathUtils.euclideanModulo(x * sway.key[0] + z * sway.key[1], 1);

export interface Mast {
  readonly kind: BoatKind;
  readonly matrix: THREE.Matrix4;
  readonly key: number;
}

export const litMasts = (fleet: readonly FleetBoat[]): Mast[] => fleet.filter(({ lamp }) => lamp).map((boat) => ({ kind: boat.kind, matrix: boatMatrix(boat), key: boatKey(boat) }));

export function masthead({ kind, matrix, key }: Mast, seconds: number, target: THREE.Vector3): THREE.Vector3 {
  const share = KINDS[kind].sway, swing = ([size, pace, shift]: Wave): number => Math.sin(seconds * pace + key * sway.spread + shift) * size * share;
  const [x, y, z] = FLEET.lamp.at[kind], roll = swing(sway.roll), pitch = swing(sway.pitch), high = y + x * roll;
  return target.set(x - y * roll, high - z * pitch + swing(sway.heave), z + high * pitch).applyMatrix4(matrix);
}

const lampSpots = (masts: readonly Mast[]): LampSpot[] => masts.map((mast) => {
  const { x, y, z } = masthead(mast, 0, new THREE.Vector3());
  return { at: [x, y, z], colour: FLEET.lamp.colour, metres: FLEET.lamp.metres };
});

const { parts } = RIG, { stripe, wet, wear, pane, roofs, cover, fold } = FLEET;
const isPart = (part: number): string => `(step(${number(part - 0.5)}, _fit.x) * step(_fit.x, ${number(part + 0.5)}))`, isPaint = `step(${number((codes.glass + codes.paint) / 2)}, _shade.a)`, isGlass = `step(${number((codes.pole + codes.glass) / 2)}, _shade.a) * (1.0 - ${isPaint})`;
const wave = ([size, pace, shift]: Wave): string => `sin(uTime * ${number(pace)} + boatKey * ${number(sway.spread)} + ${number(shift)}) * ${number(size)} * _own.z`;

export const VERTEX = {
  declare: 'attribute vec4 _shade;\nattribute vec4 _fit;\nattribute vec4 _own;\nvarying vec3 vBoat;\nvarying float vPane;\nvarying vec4 vHull;\nvarying vec3 vFit;\nuniform float uTime;\nuniform float uTall;',
  body: `float boatKey = _own.x, boatDraw = fract(boatKey * 7.31), boatThick = 1.0;
vec3 boatColour = mix(instanceColor, ${vector(roofs.colour)}, ${isPart(parts.roof)} * step(${number(roofs.pale)}, fract(boatKey * 5.17)) * ${number(roofs.share)});
vBoat = _shade.rgb * _shade.rgb * mix(vec3(1.0), boatColour, ${isPaint});
vBoat *= mix(vec3(1.0), boatDraw < ${number(cover.share / 3)} ? ${vector(cover.cloths[0])} : boatDraw < ${number(cover.share * 2 / 3)} ? ${vector(cover.cloths[1])} : ${vector(cover.cloths[2])}, ${isPart(parts.cover)});
vPane = ${isGlass} * mix(0.02, 1.0, step(boatKey, ${number(cabin.lit)}));
vHull = vec4(position, boatKey);
vFit = vec3(_fit.xy, step(${number(stripe.bright)}, instanceColor.g));
float boatGone = step(0.5, _fit.w) * step(fract(_fit.w) > ${number(LEISURE.near)} ? ${number(LEISURE.both)} : ${number(LEISURE.near)}, abs(_fit.w - _own.y)) * step(${number(LEISURE.near)}, abs(_fit.w - _own.w));
transformed = mix(transformed, vec3(0.0, 0.5, 0.0), max(boatGone, ${isPart(parts.cover)} * step(${number(cover.share)}, boatDraw)));
if (abs(_shade.a - ${number(codes.pole)}) < ${number(codes.near)}) {
  float poleAway = max(-(viewMatrix * vec4(vMirage, 1.0)).z, 0.0), polePixel = ${number(SLIM.pixels)} * poleAway / max(projectionMatrix[1][1] * uTall, 0.001);
  float boatFold = ${isPart(parts.rope)} * step(0.5, _own.y) * smoothstep(${fold.metres.map(number).join(', ')}, poleAway);
  transformed += objectNormal * (max(0.0, polePixel - _fit.z) * (1.0 - smoothstep(${fold.thin.map(number).join(', ')}, boatFold)));
  transformed = mix(transformed, _own.y < ${number(LEISURE.launch.first - 0.5)} ? vec3(${number(fold.mast[0])}, transformed.y, ${number(fold.mast[1])}) : ${vector(fold.cabin)}, boatFold);
  boatThick = _fit.z / max(polePixel, _fit.z);
}
vBoat = mix(${vector(FLEET.backdrop)}, vBoat, mix(1.0, boatThick, max(${isPart(parts.rope)}, step(0.5, _own.y) * ${number(fold.pale)})));
float boatRoll = ${wave(sway.roll)}, boatPitch = ${wave(sway.pitch)};
transformed.xy += vec2(-transformed.y, transformed.x) * boatRoll;
transformed.yz += vec2(-transformed.z, transformed.y) * boatPitch;
transformed.y += ${wave(sway.heave)};`,
} as const;

export const FRAGMENT_PARS = `varying vec3 vBoat;
varying float vPane;
varying vec4 vHull;
varying vec3 vFit;
float boatNoise(vec2 at){
  vec2 cell = floor(at), part = fract(at);
  part = part * part * (3.0 - 2.0 * part);
  vec4 found = fract(sin(vec4(dot(cell, vec2(127.1, 311.7)), dot(cell + vec2(1.0, 0.0), vec2(127.1, 311.7)), dot(cell + vec2(0.0, 1.0), vec2(127.1, 311.7)), dot(cell + vec2(1.0, 1.0), vec2(127.1, 311.7)))) * 43758.5453);
  return mix(mix(found.x, found.y, part.x), mix(found.z, found.w, part.x), part.y);
}`;

export const FRAGMENT = `vec2 boatGrain = max(vec2(fwidth(vHull.z) + fwidth(vHull.x), fwidth(vHull.y)), vec2(0.004));
float boatSeam = vFit.y * ${number(wear.planks)}, boatSeamSoft = fwidth(boatSeam), boatUp = vHull.y, boatSoft = boatGrain.y;
float boatSkin = step(0.5, vFit.x) * step(vFit.x, 1.5), boatHouse = step(1.5, vFit.x) * step(vFit.x, 2.5), boatPane = step(0.01, vPane);
float boatFine = 1.0 - smoothstep(0.1, 0.34, boatGrain.x), boatSide = sign(vHull.x) * 3.0 + vHull.w * 57.0;
float boatBlot = mix(0.5, boatNoise(vec2(vHull.z * ${number(wear.blots[0])} + boatSide, boatUp * ${number(wear.blots[1])})), 1.0 - smoothstep(0.3, 0.8, boatGrain.x));
float boatRun = mix(0.5, boatNoise(vec2((vHull.z + vHull.x * boatHouse) * ${number(wear.runs[0])} + boatSide, boatUp * ${number(wear.runs[1])})), boatFine);
vec3 boatCoat = vBoat * (0.82 + 0.32 * boatBlot);
boatCoat *= 1.0 - ${number(wear.seam)} * (1.0 - smoothstep(0.03, 0.09 + boatSeamSoft, min(fract(boatSeam), 1.0 - fract(boatSeam)))) * (1.0 - smoothstep(0.2, 0.6, boatSeamSoft)) * step(0.02, vFit.y);
boatCoat = mix(boatCoat, ${vector(wear.rust)}, smoothstep(${wear.from.map(number).join(', ')}, boatRun) * smoothstep(0.0, 0.8, vFit.y) * ${number(wear.share)});
boatCoat *= mix(0.6, 1.0, smoothstep(${wear.grime.map(number).join(', ')}, boatUp + boatBlot * 0.3));
vec3 boatBand = mix(${vector(stripe.light)}, ${vector(stripe.dark)}, vFit.z) * (0.7 + 0.4 * boatBlot);
boatCoat = mix(boatCoat, boatBand, smoothstep(${number(stripe.from)} - boatSoft, ${number(stripe.from)} + boatSoft, boatUp) * (1.0 - smoothstep(${number(stripe.to)} - boatSoft, ${number(stripe.to)} + boatSoft, boatUp)));
float boatWet = boatSkin * (1.0 - smoothstep(${number(wet.from)} - boatSoft, ${number(wet.to)} + boatSoft, boatUp + (boatBlot - 0.5) * 0.08));
boatCoat = mix(boatCoat, boatCoat * ${number(wet.dark)} + ${vector(wet.green)}, boatWet);
vec3 boatWall = vBoat * (0.8 + 0.24 * boatBlot) * mix(vec3(0.62, 0.55, 0.46), vec3(1.0), smoothstep(0.45, 1.25, boatUp + boatBlot * 0.4)) * mix(vec3(1.0), vec3(0.7, 0.62, 0.53), smoothstep(0.56, 0.84, boatRun) * 0.7);
diffuseColor.rgb = mix(mix(vBoat, boatCoat, boatSkin), boatWall, boatHouse);
roughnessFactor = mix(mix(roughnessFactor, ${number(wet.rough)}, boatWet), ${number(rough.glass)}, boatPane);
vec3 boatLook = normalize(vMirage - cameraPosition), boatWay = inverseTransformDirection(normal, viewMatrix), boatBack = reflect(boatLook, boatWay);
vec3 boatSky = mix(${vector(pane.sea)}, mix(${vector(pane.horizon)}, ${vector(pane.zenith)}, smoothstep(0.05, 0.7, boatBack.y)), smoothstep(${pane.turn.map(number).join(', ')}, boatBack.y)) * mix(vec3(1.0), ${vector(pane.dusk)}, uDusk);
totalEmissiveRadiance += boatSky * boatPane * (1.0 - uTurn) * (${number(pane.least)} + ${number(1 - pane.least)} * pow(max(1.0 - abs(dot(boatLook, boatWay)), 0.0), 3.0));
totalEmissiveRadiance += ${vector(cabin.glow)} * vPane * uTurn;`;

interface Place {
  readonly mesh: keyof typeof FLEET.names;
  readonly sort: number;
  readonly tender: number;
}

interface Afloat {
  readonly own: readonly [key: number, sort: number, sway: number, tender: number];
  readonly paint: number;
  readonly matrix: THREE.Matrix4;
}

export const PLACES: Readonly<Record<BoatKind, Place>> = {
  fisher: { mesh: 'fisher', sort: 0, tender: 0 },
  yacht: { mesh: 'leisure', sort: LEISURE.yacht.first, tender: LEISURE.yacht.tender },
  launch: { mesh: 'leisure', sort: LEISURE.launch.first, tender: LEISURE.launch.tender },
  dinghy: { mesh: 'leisure', sort: LEISURE.launch.second, tender: 0 },
};

const atRest = (boat: FleetBoat): Afloat => ({ own: [boatKey(boat), PLACES[boat.kind].sort, KINDS[boat.kind].sway, boat.tender ? PLACES[boat.kind].tender : 0], paint: boat.paint, matrix: boatMatrix(boat) });
const underWay = (course: Course): Afloat => ({ own: [course.key, course.kind === 'yacht' ? LEISURE.yacht.second : PLACES[course.kind].sort, KINDS[course.kind].sway, 0], paint: course.paint, matrix: boatPose(course, 0, new THREE.Matrix4()) });

function boatsMesh(name: string, shape: THREE.BufferGeometry, boats: readonly Afloat[], material: THREE.Material): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(shape, material, boats.length), paint = new THREE.Color();
  shape.setAttribute('_own', new THREE.InstancedBufferAttribute(new Float32Array(boats.flatMap(({ own }) => [...own])), 4));
  boats.forEach((boat, i) => {
    mesh.setMatrixAt(i, boat.matrix);
    mesh.setColorAt(i, paint.setRGB(...(FLEET.paints[boat.paint] ?? FLEET.bare)));
  });
  mesh.name = name;
  mesh.receiveShadow = true;
  mesh.layers.set(UNREFLECTED_LAYER);
  mesh.layers.enable(WATER_LAYER);
  mesh.computeBoundingSphere();
  return mesh;
}

export const buildFleet: LandmarkMaker = ({ track, shared, stage }) => {
  const group = new THREE.Group(), fleet = planFleet(track, mirageAssets().land.shore), masts = litMasts(fleet), lamps = buildLampPoints(lampSpots(masts)), head = new THREE.Vector3(), pose = new THREE.Matrix4(), wakes = buildWakes(shared);
  const material = finish(new THREE.MeshStandardMaterial({ roughness: rough.hull }), shared, FLEET.name, { family: 'fittings', probes: true, vertex: VERTEX, declare: FRAGMENT_PARS, fragment: FRAGMENT });
  const shapes = { fisher: () => fitOut(shapeOf(mirageAssets().boat, FLEET.part)), leisure: leisureShape } as const;
  const moving: { readonly mesh: THREE.InstancedMesh; readonly slot: number; readonly course: Course }[] = [];
  for (const drawn of ['fisher', 'leisure'] as const) {
    const still = fleet.filter(({ kind }) => PLACES[kind].mesh === drawn).map(atRest), courses = COURSES.filter(({ kind }) => PLACES[kind].mesh === drawn), mesh = boatsMesh(FLEET.names[drawn], shapes[drawn](), [...still, ...courses.map(underWay)], material);
    courses.forEach((course, i) => {
      moving.push({ mesh, slot: still.length + i, course });
      mesh.boundingSphere?.union(wakes.around(course));
    });
    group.add(mesh);
  }
  group.name = 'fleet';
  group.add(wakes.mesh, lamps.points);
  return {
    group,
    overlays: [group],
    update({ station, night }) {
      group.visible = station < HARBOUR.hidden[0] || station > HARBOUR.hidden[1];
      if (!group.visible) return;
      const seconds = shared.uTime.value;
      for (const { mesh, slot, course } of moving) {
        mesh.setMatrixAt(slot, boatPose(course, seconds, pose));
        mesh.instanceMatrix.needsUpdate = true;
      }
      wakes.update(night);
      lamps.update(night, seconds, stage.drawnSize().height);
      if (lamps.points.visible) masts.forEach((mast, i) => lamps.move(i, masthead(mast, seconds, head)));
    },
  };
};
