import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROOF, STATION } from '../../../sim/mirage/course.ts';
import { nightPhase, tilePhase, TRAIN_WAVE } from '../../../sim/mirage/world.ts';
import type { Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER, WATER_LAYER, type PlanarReflection } from '../../render/reflection.ts';
import { seededRandom } from '../random.ts';
import { surfaceMaps } from '../surfaces.ts';
import { givesLight } from './baked.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { NIGHT } from './night.ts';
import { hoop, sheet, type SheetPoint } from './panels.ts';
import { paintedTexture } from './signs.ts';
import type { Triple } from './solid.ts';
import { createTileField, type Tile, type TileField } from './tiles.ts';
import { tileOnViaduct, VIADUCT, viaductPath } from './viaduct.ts';

export const TRAIN = {
  coach: 24,
  gap: 0.7,
  slices: 8,
  tail: STATION.roofFrom - 34,
  coaches: 15,
  roofHalf: 2.66,
  half: 3.22,
  walkHalf: 0.6,
  rib: { every: 0.255, rise: 0.034 },
  belly: -3.7,
  windows: [-1.32, -2.34],
  steel: [0.7, 0.71, 0.72],
  stripe: [0.42, 0.075, 0.045],
  walk: [0.12, 0.122, 0.128],
  rubber: [0.03, 0.03, 0.032],
  windowGlow: 0.8,
  jitter: 22,
  overlap: { bend: 1.035, straight: 1.002 },
  otherSide: { seed: 0.43, delay: 5 },
  lateFade: 1.6,
  rail: -0.12,
  beam: { half: 2.5, depth: 1.5, metres: 6, pier: 24, drop: 0.3, walkway: { wider: 3.4, thick: 0.34, drop: 0.28 }, overlap: { bend: 1.05, straight: 1.003, from: 6 } },
  pier: { shaft: { y: -8.6, size: [2.6, 13.6, 1.9] }, head: { drop: 0.4, size: [5.4, 0.9, 2.3] }, foot: { y: -7.1, size: [5, 1.5, 4.4] } },
  track: { lateral: 0.9, wide: 0.09, tall: 0.2 },
  handrail: { out: 1.6, bars: [{ up: 0.98, thick: 0.06 }, { up: 0.5, thick: 0.04 }], post: { up: 0.44, thick: 0.07, tall: 1.12, shares: [0.25, 0.75] } },
  arch: { every: 19, from: 12, half: 4.6, top: 7.4, corner: 2.5, wide: 0.42, deep: 0.66, jitter: 10, lamps: [-2, 0, 2], lampDrop: 0.28, lampSize: [1.1, 0.07, 0.15], candela: 20 },
  archPaint: [[0.72, 0.19, 0.035], [0.035, 0.25, 0.25]],
  lampColour: [2.3, 1.8, 1.2],
  lampLight: [1.05, 0.74, 0.44],
  concrete: [0.86, 0.84, 0.8],
  pool: { from: [-14, 2], until: [-10, 8], least: 0.1, most: 0.9, falloff: 0.055, always: 0.05 },
  gain: { steel: 0.24, dark: 0.5, concrete: 0.3, roof: 0.12, bellows: 0.4, cab: 0.3 },
  finishes: {
    steel: { roughness: 0.3, metalness: 0.9 }, dark: { color: 0x17181a, roughness: 0.7, metalness: 0.3 }, roof: { roughness: 0.34, metalness: 0.85 }, bellows: { roughness: 0.9 },
    cab: { roughness: 0.36, metalness: 0.9 }, cabGlass: { color: 0x050607, roughness: 0.06, metalness: 0.2 }, arch: { color: 0xffffff, roughness: 0.42, metalness: 0.1 },
  },
  scan: { steel: 2, concrete: 4, steelGrain: 0.08, archGrain: 0.1 },
  roofWalk: { shade: [0.2, 0.3], studs: 9, studSize: 0.05, studShine: 0.5, roughness: 0.62 },
  roofMirror: { ripple: 0.035, sharp: { level: 1.6, share: 0.6 }, soft: { level: 3.4, share: 0.4 }, most: 4, straight: 0.14, graze: 0.8, grazePower: 4, tinted: 0.5, walkLoss: 0.6, from: 30, until: 10 },
  bellowsStretch: 1.3,
  cab: { nudge: 0.1, faceOut: 0.44, glass: { drop: 1.55, size: [4.6, 1.15, 0.12] }, lamps: { laterals: [-2.3, 2.3], drop: 2.85, sides: 20 }, tail: { size: [0.34, 0.34, 0.1], colour: [2.6, 0.16, 0.08] }, head: { size: [0.4, 0.4, 0.1], colour: [4, 3.6, 3] } },
  bogie: { offsets: [-4.2, 4.2], drop: 0.36, size: [4.3, 0.72, 3.4] },
  archGlow: { least: 0.1, most: 0.62, falloff: 0.22 },
} as const;

export interface TrainView {
  readonly group: THREE.Group;
  readonly glowing: THREE.Object3D[];
  update(station: number, visible: boolean): void;
}

export const archStation = (i: number): number => STATION.roofFrom + TRAIN.arch.from + i * TRAIN.arch.every;

export const archCount = Math.floor((STATION.roofTo - 8 - archStation(0)) / TRAIN.arch.every) + 1;

const grey = (tint: Triple, share: number): Triple => [tint[0] * share, tint[1] * share, tint[2] * share];

function roofPanel(): THREE.BufferGeometry {
  const points: SheetPoint[] = [{ x: 0, y: 0.012, colour: TRAIN.walk }, { x: TRAIN.walkHalf, y: 0.012, colour: TRAIN.walk }, { x: TRAIN.walkHalf + 0.001, y: -0.03, colour: grey(TRAIN.steel, 0.5) }];
  const { every, rise } = TRAIN.rib;
  for (let x = TRAIN.walkHalf + 0.05; x + every < TRAIN.roofHalf; x += every) {
    points.push({ x, y: -0.03, colour: grey(TRAIN.steel, 0.72) }, { x: x + every * 0.32, y: -0.03, colour: grey(TRAIN.steel, 0.72) }, { x: x + every * 0.42, y: rise - 0.03, colour: TRAIN.steel }, { x: x + every * 0.86, y: rise - 0.03, colour: TRAIN.steel }, { x: x + every * 0.96, y: -0.03, colour: grey(TRAIN.steel, 0.8) });
  }
  points.push({ x: TRAIN.roofHalf, y: -0.02, colour: TRAIN.steel });
  return sheet(points, false);
}

function shoulderPanel(): THREE.BufferGeometry {
  const points: SheetPoint[] = [], wide = TRAIN.half - TRAIN.roofHalf;
  for (let i = 0; i <= 9; i++) {
    const angle = Math.PI / 2 * (1 - i / 9);
    points.push({ x: TRAIN.roofHalf + Math.cos(angle) * wide, y: -0.86 + Math.sin(angle) * 0.84, colour: TRAIN.steel });
  }
  points.push({ x: TRAIN.half, y: TRAIN.windows[0], colour: TRAIN.steel });
  return sheet(points, true);
}

function lowerPanel(): THREE.BufferGeometry {
  const points: SheetPoint[] = [{ x: TRAIN.half, y: TRAIN.windows[1], colour: TRAIN.stripe }, { x: TRAIN.half, y: -2.62, colour: TRAIN.stripe }];
  for (let y = -2.63; y > -3.3; y -= 0.11) points.push({ x: TRAIN.half, y, colour: grey(TRAIN.steel, 0.7) }, { x: TRAIN.half + 0.03, y: y - 0.03, colour: TRAIN.steel }, { x: TRAIN.half + 0.03, y: y - 0.075, colour: TRAIN.steel }, { x: TRAIN.half, y: y - 0.1, colour: grey(TRAIN.steel, 0.7) });
  points.push({ x: TRAIN.half - 0.1, y: -3.5, colour: grey(TRAIN.steel, 0.8) }, { x: TRAIN.half - 0.5, y: TRAIN.belly, colour: grey(TRAIN.steel, 0.5) }, { x: 0, y: TRAIN.belly, colour: TRAIN.rubber });
  return sheet(points, false);
}

const windowPanel = (): THREE.BufferGeometry => {
  const geometry = sheet([{ x: TRAIN.half + 0.004, y: TRAIN.windows[0] }, { x: TRAIN.half + 0.004, y: TRAIN.windows[1] }], false), uv = geometry.getAttribute('uv'), position = geometry.getAttribute('position');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getZ(i) + 0.5, (position.getY(i) - TRAIN.windows[1]) / (TRAIN.windows[0] - TRAIN.windows[1]));
  return geometry;
};

function outline(shrink: number): { readonly x: number; readonly y: number }[] {
  const points: { x: number; y: number }[] = [], half = TRAIN.half - shrink;
  for (let i = 0; i <= 8; i++) {
    const angle = Math.PI / 2 * (1 - i / 8);
    points.push({ x: half - 0.7 + Math.cos(angle) * 0.7, y: -0.72 - shrink + Math.sin(angle) * 0.7 });
  }
  points.push({ x: half, y: -3.4 }, { x: half - 0.4, y: TRAIN.belly + shrink });
  return [...points, ...points.map(({ x, y }) => ({ x: -x, y })).reverse()];
}

function bellows(): THREE.BufferGeometry {
  const points = outline(0.22).map(({ x, y }): SheetPoint => ({ x, y: y - 0.02, colour: TRAIN.rubber }));
  return sheet(points, true);
}

function cabEnd(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  outline(0.16).forEach(({ x, y }, i) => i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y));
  return new THREE.ExtrudeGeometry(shape, { depth: 0.5, bevelEnabled: true, bevelThickness: 0.42, bevelSize: 0.16, bevelSegments: 5 }).translate(0, 0, -0.5);
}

function windowTexture(): THREE.CanvasTexture {
  const random = seededRandom(17);
  return paintedTexture(1024, 256, (context) => {
    context.fillStyle = '#08090b';
    context.fillRect(0, 0, 1024, 256);
    for (let bay = 0; bay < 4; bay++) {
      const x = bay * 256;
      context.save();
      context.beginPath();
      context.roundRect(x + 16, 22, 224, 206, 26);
      context.clip();
      const glow = context.createLinearGradient(0, 20, 0, 230);
      glow.addColorStop(0, '#ffe3b4');
      glow.addColorStop(0.35, '#d9a469');
      glow.addColorStop(1, '#6d4526');
      context.fillStyle = glow;
      context.fillRect(x, 0, 256, 256);
      context.fillStyle = '#fff4d8';
      context.fillRect(x + 16, 26, 224, 9);
      context.fillStyle = '#4b2018';
      for (const seat of [34, 150]) {
        context.beginPath();
        context.roundRect(x + seat, 132, 66, 110, 16);
        context.fill();
      }
      if (random() < 0.75) {
        const at = x + 58 + random() * 110;
        context.fillStyle = '#1c1310';
        context.beginPath();
        context.arc(at, 110, 21, 0, Math.PI * 2);
        context.roundRect(at - 34, 136, 68, 110, 24);
        context.fill();
      }
      context.restore();
    }
  });
}

export function planCoaches(track: Track): { readonly skins: { readonly station: number; readonly seed: number; readonly delay: number; readonly long: number; readonly slice: number }[]; readonly gaps: number[]; readonly ends: readonly [number, number]; readonly path: ReturnType<typeof viaductPath> } {
  const random = seededRandom(31), path = viaductPath(track), skins: { station: number; seed: number; delay: number; long: number; slice: number }[] = [], gaps: number[] = [];
  const long = (TRAIN.coach - TRAIN.gap) / TRAIN.slices;
  for (let coach = 0; coach < TRAIN.coaches; coach++) {
    const from = TRAIN.tail + coach * TRAIN.coach;
    for (let slice = 0; slice < TRAIN.slices; slice++) skins.push({ station: from + TRAIN.gap / 2 + (slice + 0.5) * long, seed: random(), delay: random() * TRAIN.jitter, long, slice });
    if (coach > 0) gaps.push(from);
  }
  return { skins, gaps, ends: [TRAIN.tail, TRAIN.tail + TRAIN.coaches * TRAIN.coach], path };
}

export function buildTrain(track: Track, shared: MirageUniforms, reflection: PlanarReflection): TrainView {
  const group = new THREE.Group(), glowing: THREE.Object3D[] = [], random = seededRandom(37), { skins, gaps, ends, path } = planCoaches(track);
  const start = path(archStation(0)), span = { uTrain: { value: new THREE.Vector4(start.x, start.z, start.tx, start.tz) } };
  const declare = 'uniform vec4 uTrain;';
  const [lampR, lampG, lampB] = TRAIN.lampLight, { pool, gain: gains, finishes, scan, roofWalk, roofMirror, cab, bogie, archGlow } = TRAIN;
  const lamplight = (gain: number): string => `
float trainAlong = dot(vMirage.xz - uTrain.xy, uTrain.zw);
float trainGap = abs(fract(trainAlong / ${TRAIN.arch.every.toFixed(1)} + 0.5) - 0.5) * ${TRAIN.arch.every.toFixed(1)};
float trainSpan = smoothstep(${pool.from.map((metres) => metres.toFixed(1)).join(', ')}, trainAlong) * (1.0 - smoothstep(${pool.until.map((metres) => (archCount * TRAIN.arch.every + metres).toFixed(1)).join(', ')}, trainAlong));
float trainPool = (${pool.least} + ${pool.most} / (1.0 + trainGap * trainGap * ${pool.falloff})) * trainSpan + ${pool.always};
totalEmissiveRadiance += diffuseColor.rgb * vec3(${lampR}, ${lampG}, ${lampB}) * trainPool * ${gain.toFixed(2)};`;
  const lit = (material: THREE.MeshStandardMaterial, key: string, gain: number, { boxed = false, slim = false } = {}): THREE.MeshStandardMaterial => finish(material, shared, `train-${key}`, { declare, uniforms: span, fragment: lamplight(gain), boxed, slim });
  const steel = lit(new THREE.MeshStandardMaterial({ vertexColors: true, ...finishes.steel, normalMap: surfaceMaps('concrete', 1 / scan.steel).normalMap, normalScale: new THREE.Vector2(scan.steelGrain, scan.steelGrain) }), 'steel', gains.steel);
  const dark = lit(new THREE.MeshStandardMaterial(finishes.dark), 'dark', gains.dark);
  const railing = lit(new THREE.MeshStandardMaterial(finishes.dark), 'railing', gains.dark, { slim: true });
  const concrete = lit(new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', 1 / scan.concrete), color: new THREE.Color().setRGB(...TRAIN.concrete), roughness: 1 }), 'concrete', gains.concrete, { boxed: true });

  const skin: TileField[] = [], fading: TileField[] = [];
  const add = (field: TileField, into: TileField[], shines = false): TileField => {
    group.add(field.mesh);
    field.mesh.receiveShadow = !shines;
    if (shines) glowing.push(field.mesh);
    into.push(field);
    return field;
  };
  const both = (y: number): Tile[] => skins.flatMap((slice) => [1, -1].map((side) => tileOnViaduct(path, {
    station: slice.station, lateral: 0, y, size: [1, 1, slice.long * (slice.station > VIADUCT.leaveAt || slice.station < VIADUCT.joinAt ? TRAIN.overlap.bend : TRAIN.overlap.straight)], turn: side > 0 ? 0 : Math.PI, side, seed: (slice.seed + (side > 0 ? 0 : TRAIN.otherSide.seed)) % 1, delay: slice.delay + (side > 0 ? 0 : TRAIN.otherSide.delay),
  })));
  const top = ROOF.height;
  const mirror = { ...span, tRoofMirror: { value: reflection.target.texture }, uRoofMirror: { value: reflection.textureMatrix }, uRoofOn: { value: 0 } };
  const wetRoof = finish(new THREE.MeshStandardMaterial({ vertexColors: true, ...finishes.roof }), shared, 'train-roof', {
    declare: `${declare}\nuniform sampler2D tRoofMirror; uniform mat4 uRoofMirror; uniform float uRoofOn;`, uniforms: mirror,
    fragment: `float walkway = 1.0 - smoothstep(${roofWalk.shade.join(', ')}, diffuseColor.r);
vec2 walkGrip = fract(vMirage.xz * ${roofWalk.studs.toFixed(1)}) - 0.5;
diffuseColor.rgb *= 1.0 + walkway * ${roofWalk.studShine} * step(dot(walkGrip, walkGrip), ${roofWalk.studSize});
roughnessFactor = mix(roughnessFactor, ${roofWalk.roughness}, walkway);
metalnessFactor *= 1.0 - walkway;
${lamplight(gains.roof)}
vec3 roofWay = normalize(cameraPosition - vMirage);
vec4 roofSeen = uRoofMirror * vec4(vMirage, 1.0);
vec2 roofAt = roofSeen.xy / max(roofSeen.w, 0.001) + (inverseTransformDirection(normal, viewMatrix).xz * ${roofMirror.ripple});
float roofGraze = pow(max(1.0 - clamp(roofWay.y, 0.0, 1.0), 0.0), ${roofMirror.grazePower.toFixed(1)});
vec3 roofShine = textureLod(tRoofMirror, clamp(roofAt, vec2(0.004), vec2(0.996)), ${roofMirror.sharp.level}).rgb * ${roofMirror.sharp.share} + textureLod(tRoofMirror, clamp(roofAt, vec2(0.004), vec2(0.996)), ${roofMirror.soft.level}).rgb * ${roofMirror.soft.share};
totalEmissiveRadiance += min(roofShine, vec3(${roofMirror.most.toFixed(1)})) * (${roofMirror.straight} + ${roofMirror.graze} * roofGraze) * mix(vec3(1.0), diffuseColor.rgb, ${roofMirror.tinted}) * (1.0 - ${roofMirror.walkLoss} * walkway) * uRoofOn;`,
  });
  const roof = add(createTileField(both(top), wetRoof, 'fold', roofPanel()), skin);
  roof.mesh.layers.set(UNREFLECTED_LAYER);
  roof.mesh.layers.enable(WATER_LAYER);
  add(createTileField(both(top), steel, 'fold', mergeGeometries([shoulderPanel(), lowerPanel()])), skin);
  const glass = windowTexture();
  add(createTileField(both(top), new THREE.MeshBasicMaterial({ map: glass, color: new THREE.Color().setScalar(TRAIN.windowGlow) }), 'fold', windowPanel()), skin, true);
  const small = (station: number, lateral: number, y: number, size: Triple, extra: { turn?: number; lean?: number; delay?: number } = {}): Tile => tileOnViaduct(path, { station, lateral, y, size, seed: random(), delay: random() * TRAIN.jitter, ...extra });
  add(createTileField(gaps.map((at) => small(at, 0, top, [1, 1, TRAIN.gap * TRAIN.bellowsStretch])), lit(new THREE.MeshStandardMaterial({ vertexColors: true, ...finishes.bellows, side: THREE.DoubleSide }), 'bellows', gains.bellows), 'fold', bellows()), skin);
  add(createTileField([small(ends[0] + cab.nudge, 0, top, [1, 1, 1], { turn: Math.PI }), small(ends[1] - cab.nudge, 0, top, [1, 1, 1])], lit(new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...TRAIN.steel), ...finishes.cab }), 'cab', gains.cab), 'fold', cabEnd()), skin);
  add(createTileField([small(ends[0] - cab.faceOut, 0, top - cab.glass.drop, cab.glass.size), small(ends[1] + cab.faceOut, 0, top - cab.glass.drop, cab.glass.size)], new THREE.MeshStandardMaterial(finishes.cabGlass), 'fold', new THREE.BoxGeometry(1, 1, 1)), skin);
  const lamp = (colour: Triple): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...colour) });
  const disc = (): THREE.BufferGeometry => new THREE.CylinderGeometry(0.5, 0.5, 1, cab.lamps.sides).rotateX(Math.PI / 2);
  add(createTileField(cab.lamps.laterals.map((side) => small(ends[0] - cab.faceOut, side, top - cab.lamps.drop, cab.tail.size)), lamp(cab.tail.colour), 'fold', disc()), skin, true);
  add(createTileField(cab.lamps.laterals.map((side) => small(ends[1] + cab.faceOut, side, top - cab.lamps.drop, cab.head.size)), lamp(cab.head.colour), 'fold', disc()), skin, true);
  add(createTileField(gaps.flatMap((at) => bogie.offsets.map((off) => small(at + off, 0, top + TRAIN.belly - bogie.drop, bogie.size))), dark, 'fold', new THREE.BoxGeometry(1, 1, 1)), skin);

  const beams: Tile[] = [], rails: Tile[] = [], piers: Tile[] = [], posts: Tile[] = [], { beam, handrail, pier } = TRAIN, under = TRAIN.rail - beam.drop, edge = beam.half + handrail.out;
  for (let station: number = VIADUCT.from; station < VIADUCT.to; station += beam.metres) {
    const middle = station + beam.metres / 2, delay = random() * TRAIN.jitter, long = beam.metres * (station > VIADUCT.leaveAt - beam.overlap.from || station < VIADUCT.joinAt ? beam.overlap.bend : beam.overlap.straight);
    beams.push(small(middle, 0, under - beam.depth / 2, [beam.half * 2, beam.depth, long], { delay }), small(middle, 0, TRAIN.rail - beam.walkway.drop, [beam.half * 2 + beam.walkway.wider, beam.walkway.thick, long], { delay }));
    for (const side of [-1, 1]) {
      rails.push(small(middle, side * TRAIN.track.lateral, TRAIN.rail, [TRAIN.track.wide, TRAIN.track.tall, long], { delay }));
      for (const { up, thick } of handrail.bars) rails.push(small(middle, side * edge, TRAIN.rail + up, [thick, thick, long], { delay }));
      for (const share of handrail.post.shares) posts.push(small(station + beam.metres * share, side * edge, TRAIN.rail + handrail.post.up, [handrail.post.thick, handrail.post.tall, handrail.post.thick], { delay }));
    }
    if (Math.round((station - VIADUCT.from) / beam.metres) % (beam.pier / beam.metres) === 0) piers.push(small(station, 0, pier.shaft.y, pier.shaft.size, { delay }), small(station, 0, under - beam.depth - pier.head.drop, pier.head.size, { delay }), small(station, 0, pier.foot.y, pier.foot.size, { delay }));
  }
  add(createTileField([...beams, ...piers], concrete, 'sink', new THREE.BoxGeometry(1, 1, 1)), fading);
  add(createTileField([...rails, ...posts], railing, 'sink', new THREE.BoxGeometry(1, 1, 1)), fading);

  const { arch } = TRAIN, arches: Tile[] = [], fixtures: Tile[] = [], tints: THREE.Color[] = [];
  for (let i = 0; i < archCount; i++) {
    const delay = random() * arch.jitter, [r, g, b] = TRAIN.archPaint[i % 2] ?? TRAIN.archPaint[0];
    arches.push(small(archStation(i), 0, top, [1, 1, 1], { delay }));
    tints.push(new THREE.Color().setRGB(r, g, b));
    for (const at of arch.lamps) fixtures.push(small(archStation(i), at, top + arch.top - arch.lampDrop, arch.lampSize, { delay }));
  }
  const paint = finish(new THREE.MeshStandardMaterial({ ...finishes.arch, normalMap: surfaceMaps('concrete', 1 / scan.steel).normalMap, normalScale: new THREE.Vector2(scan.archGrain, scan.archGrain) }), shared, 'train-arch', {
    fragment: `float archDrop = ${(top + arch.top).toFixed(2)} - vMirage.y;
totalEmissiveRadiance += diffuseColor.rgb * vec3(${lampR}, ${lampG}, ${lampB}) * (${archGlow.least} + ${archGlow.most} * exp(-archDrop * ${archGlow.falloff}));`,
  });
  const hoops = add(createTileField(arches, paint, 'lift', hoop(arch.half, under - top, arch.top, arch.corner, arch.wide, arch.deep)), fading);
  tints.forEach((tint, i) => hoops.mesh.setColorAt(i, tint));
  hoops.mesh.castShadow = true;
  givesLight(add(createTileField(fixtures, lamp(TRAIN.lampColour), 'lift', new THREE.BoxGeometry(1, 1, 1)), fading, true).mesh, { candela: arch.candela, colour: NIGHT.streetLight });

  return {
    group, glowing,
    update(station, visible) {
      group.visible = visible && station > NIGHT.from;
      mirror.uRoofOn.value = station > STATION.rampTo - roofMirror.from && station < STATION.roofTo + roofMirror.until ? 1 : 0;
      if (!group.visible) return;
      for (const field of fading) field.update((tile) => 1 - nightPhase(station, tile.station, tile.delay * TRAIN.lateFade));
      for (const field of skin) field.update((tile) => Math.max(1 - nightPhase(Math.min(station, STATION.roofFrom), tile.station, tile.delay), tilePhase(TRAIN_WAVE, station, tile.station, tile.delay)));
    },
  };
}
