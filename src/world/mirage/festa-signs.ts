import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lerp, mod } from '../../../sim/math.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { between, seededRandom, type Random } from '../random.ts';
import { gateCloth, gateFeet, gateRopes } from './arrivo.ts';
import { DAY_FILL_GLSL } from './day-fill.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { glslNumber } from './glsl.ts';
import type { LandmarkMaker } from './landmarks.ts';
import { BOARD_SHEET, boardTexture, CLOTH_SHEET } from './festa-art.ts';
import { buildCloth, clothGeometry, type Cloth, type Hold } from './festa-cloth.ts';
import { hangOn, LAUNCH_DAY, planPoles, roadAt, ropeDrop } from './festa-plan.ts';
import { bannerPole, ball, beamBetween, facingBack, mast, RIG, rod, ropeAlong, sheetSpot, staff, standing, timberBox } from './festa-rig.ts';
import { buildVisitors, visitorCloth } from './festa-visitors.ts';
import { Solid, type Triple } from './solid.ts';

export const SIGNS = {
  seed: 1961,
  banner: { gap: 0.075, size: [0.92, 3.15], top: 6.4, steps: [8, 22], free: 0.25, pinned: 0.08, run: [1, 0.45], strength: [0.85, 1.15] },
  overhead: { start: { cell: CLOTH_SHEET.start, tall: 1.465, steps: [96, 6] }, town: { cell: CLOTH_SHEET.town, tall: 1.24, steps: [52, 6] }, free: 0.17, belly: [0.45, 0.55], run: [0.5, 0.2] },
  pennant: { every: 0.58, size: [0.37, 0.48], steps: [2, 4], free: 0.13, run: [0.3, 1.5], inset: 1.1, strength: [0.7, 1.3], taper: 0.96 },
  flag: { size: [1.5, 1], steps: [14, 8], free: 0.22, run: [-1, 0.25], gap: 0.03, below: 0.06, sag: 0.02, onBoard: 0.9, atLookout: 1.1 },
  lamps: { colour: [1, 0.72, 0.42], strength: 0.62, bounce: [0.17, 0.155, 0.13], pipe: { foot: 0.3, knee: [0.16, 0.14], bend: [0.24, 0.55], sides: 8 }, shade: { back: 0.05, sides: 16 }, bulb: 0.01 },
  pole: { sides: 12, ball: 0.8 },
  planks: { tilt: 0.03, seam: 0.006, tone: [0.93, 1.05] },
  rails: { inset: 0.4, shorter: 0.2, seed: 31, tone: 0.62 },
  stand: { head: [0.72, 0.05], above: 0.06, post: { thick: 1, seed: 41, tone: 0.6 }, brace: { thick: 0.8, seed: 51, tone: 0.55 }, tie: { thick: 0.6, seed: 61, tone: 0.55 } },
  cross: { top: -0.35, foot: 0.7, back: 0.6, thick: 0.55, seed: 81, apart: 10, tone: 0.58 },
  edge: { out: 0.035, front: 0.01, size: [0.07, 0.1, 0.12], seed: 71, tone: 0.72 },
  caps: { above: 0.045, front: 0.02, wider: 0.16, tall: 0.07, top: { deep: 0.2, seed: 75, tone: 0.7 }, foot: { deep: 0.16, seed: 76, tone: 0.66 } },
  paint: { rough: 0.48, flat: [0.88, 0.12], run: [6.1, 31, 17] },
  rope: { colour: [0.16, 0.14, 0.11], rough: 0.9, clear: 1.35 },
} as const;

const shifted = (place: THREE.Matrix4, x: number, y: number, z = 0): THREE.Matrix4 => place.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));

export function bannerHold(side: number): Hold {
  const { free, pinned } = SIGNS.banner;
  return (across, down) => free * (side > 0 ? across : 1 - across) * (pinned + (1 - pinned) * down);
}
export const overheadHold: Hold = (across, down) => SIGNS.overhead.free * Math.sin(Math.PI * down) * (SIGNS.overhead.belly[0] + SIGNS.overhead.belly[1] * Math.sin(Math.PI * across));
export const pennantHold: Hold = (_across, down) => SIGNS.pennant.free * down;
export const flagHold: Hold = (across) => SIGNS.flag.free * (1 - across);

export function flagOn(place: THREE.Matrix4, top: Triple, picture: number, phase: number, scale = 1): Cloth {
  const { size, steps, run, gap, below, sag } = SIGNS.flag, wide = size[0] * scale;
  return { place: shifted(place, top[0] - gap - wide / 2, top[1] - below, top[2]), size: [wide, size[1] * scale], cell: CLOTH_SHEET.flags[picture] ?? CLOTH_SHEET.flags[0], steps, hold: flagHold, run, strength: 1, phase, sag };
}

export function planCloth(track: Track, random: Random): Cloth[] {
  const cloths: Cloth[] = [], { banner, overhead, pennant, flag } = SIGNS, { poles, bunting, board, lookout } = LAUNCH_DAY, half = poles.mast;
  for (const { station, side, picture } of planPoles()) cloths.push({
    place: shifted(standing(track, station, side > 0 ? poles.hill : poles.bay), side * (banner.gap + banner.size[0] / 2), banner.top), size: banner.size, cell: CLOTH_SHEET.banners[picture] ?? CLOTH_SHEET.banners[0], steps: banner.steps,
    hold: bannerHold(side), run: [side * banner.run[0], banner.run[1]], strength: between(random, ...banner.strength), phase: random(),
  });
  for (const { station, high, wide, sag, picture } of LAUNCH_DAY.overhead) {
    const look = overhead[picture], hang = hangOn(wide, half, sag);
    cloths.push({ place: shifted(standing(track, station), 0, high - hang.end), size: [wide, look.tall], cell: look.cell, steps: look.steps, hold: overheadHold, run: overhead.run, strength: 1, phase: random(), sag: hang.sag });
  }
  for (const { station, high, sag } of bunting) {
    const place = standing(track, station), last = half - pennant.inset;
    for (let x = -last, i = 0; x <= last; x += pennant.every, i++) cloths.push({ place: shifted(place, x, high - ropeDrop(x, half, sag)), size: pennant.size, cell: CLOTH_SHEET.swatches[i % CLOTH_SHEET.swatches.length] ?? CLOTH_SHEET.swatches[0], steps: pennant.steps, hold: pennantHold, run: pennant.run, strength: between(random, ...pennant.strength), phase: random(), taper: pennant.taper });
  }
  const panel = facingBack(track, board.station, board.lateral, board.low, board.faces);
  board.flags.forEach((x, i) => cloths.push(flagOn(panel, [x, board.size[1] + RIG.staff.high, -RIG.timber.back], i % CLOTH_SHEET.flags.length, random(), flag.onBoard)));
  for (const [station, picture] of lookout.flags) cloths.push(flagOn(standing(track, station, poles.bay), [0, RIG.pole.high, 0], picture, random(), flag.atLookout));
  return cloths;
}

export function planRig(track: Track): THREE.BufferGeometry[] {
  const { poles, bunting, board, lookout } = LAUNCH_DAY, { white, iron, enamel, bulb, lamp } = RIG, parts: THREE.BufferGeometry[] = [], add = (place: THREE.Matrix4, pieces: readonly THREE.BufferGeometry[]): void => { for (const piece of pieces) parts.push(piece.applyMatrix4(place)); };
  for (const { station, side } of planPoles()) add(standing(track, station, side > 0 ? poles.hill : poles.bay), bannerPole(side));
  for (const { station, high } of [...LAUNCH_DAY.overhead, ...bunting]) for (const lateral of [poles.mast, -poles.mast]) add(standing(track, station, lateral), mast(high));
  for (const [station] of lookout.flags) add(standing(track, station, poles.bay), [rod([0, -RIG.pole.sunk, 0], [0, RIG.pole.high, 0], RIG.pole.radius, white, SIGNS.pole.sides), ball([0, RIG.pole.high + RIG.pole.ball * SIGNS.pole.ball, 0], RIG.pole.ball, RIG.brass)]);
  const panel = facingBack(track, board.station, board.lateral, board.low, board.faces), top = board.size[1], back = -RIG.timber.back;
  for (const x of board.flags) add(panel, staff([x, top, back]));
  for (const x of lamp.spots) {
    const [wide, narrow, tall] = lamp.shade, y = top + lamp.rise, pipe = [lamp.tube, lamp.tube] as const, { pipe: { foot, knee, bend, sides }, shade, bulb: sunk } = SIGNS.lamps, low = [x, y + knee[0], back + knee[1]] as const, high = [x, y + bend[0], lamp.out * bend[1]] as const;
    add(panel, [rod([x, top - foot, back], low, pipe, iron, sides), rod(low, high, pipe, iron, sides), rod(high, [x, y + tall, lamp.out], pipe, iron, sides), rod([x, y + tall, lamp.out], [x, y, lamp.out - shade.back], [narrow, wide], enamel, shade.sides), ball([x, y - sunk, lamp.out - shade.back], lamp.bulb, bulb)]);
  }
  return parts;
}

export function planRopes(track: Track): THREE.Matrix4[] {
  const half = LAUNCH_DAY.poles.mast, line = (station: number, high: number, sag: number): THREE.Matrix4[] => ropeAlong((share) => {
    const x = (share * 2 - 1) * half;
    return [x, high - ropeDrop(x, half, sag), 0];
  }, standing(track, station));
  return [...LAUNCH_DAY.overhead.flatMap(({ station, high, sag, picture }) => [...line(station, high, sag), ...line(station, high - SIGNS.overhead[picture].tall, sag)]), ...LAUNCH_DAY.bunting.flatMap(({ station, high, sag }) => line(station, high, sag))];
}

export function planBoard(track: Track, random: Random): Solid {
  const solid = new Solid(), { station, lateral, low, faces, size: [wide, tall], sunk } = LAUNCH_DAY.board, { thick, uneven, rail, post, brace, crossed } = RIG.timber, { board, planks, studs } = BOARD_SHEET, panel = facingBack(track, station, lateral, low, faces), row = tall / planks, { planks: plank, rails, stand: frame, cross, edge, caps } = SIGNS;
  for (let i = 0; i < planks; i++) {
    const place = shifted(panel, between(random, -uneven, uneven), tall - (i + 0.5) * row, between(random, 0, uneven)).multiply(new THREE.Matrix4().makeRotationX(between(random, -plank.tilt, plank.tilt)));
    timberBox(solid, place, [wide, row - plank.seam, thick], { seed: i, tone: between(random, ...plank.tone), front: [board[0], board[1] + i * board[3] / planks, board[2], board[3] / planks] });
  }
  const at = (x: number, y: number, z: number): Triple => new THREE.Vector3(x, y, z).applyMatrix4(panel).toArray(), deep = -thick - rail[0] - post / 2, stand = studs.map((stud) => (stud - 0.5) * wide);
  for (const [i, y] of [rails.inset, tall / 2, tall - rails.inset].entries()) timberBox(solid, shifted(panel, 0, y, -(thick + rail[0]) / 2), [wide - rails.shorter, rail[1], rail[0]], { seed: rails.seed + i, tone: rails.tone });
  stand.forEach((x, i) => {
    const head: Triple = [x, tall * frame.head[0], deep - frame.head[1]], foot: Triple = [x, -sunk, deep - brace.out], tie = lerp(head[2], foot[2], brace.tie), level = lerp(head[1], foot[1], brace.tie);
    beamBetween(solid, at(x, -sunk, deep), at(x, tall + frame.above, deep), post * frame.post.thick, frame.post.seed + i, frame.post.tone);
    beamBetween(solid, at(...head), at(...foot), post * frame.brace.thick, frame.brace.seed + i, frame.brace.tone);
    beamBetween(solid, at(x, level, deep), at(x, level, tie), post * frame.tie.thick, frame.tie.seed + i, frame.tie.tone);
  });
  for (const [from, to] of crossed) for (const [high, end] of [[cross.top, -sunk * cross.foot], [-sunk * cross.foot, cross.top]] as const) beamBetween(solid, at(stand[from] ?? 0, high, deep - post * cross.back), at(stand[to] ?? 0, end, deep - post * cross.back), post * cross.thick, cross.seed + from + Math.round(high * cross.apart), cross.tone);
  for (const side of [-1, 1]) timberBox(solid, shifted(panel, side * (wide / 2 + edge.out), tall / 2, edge.front), [edge.size[0], tall + edge.size[1], edge.size[2]], { seed: edge.seed + side, tone: edge.tone });
  for (const [cap, y] of [[caps.top, tall + caps.above], [caps.foot, -caps.above]] as const) timberBox(solid, shifted(panel, 0, y, caps.front), [wide + caps.wider, caps.tall, cap.deep], { seed: cap.seed, tone: cap.tone });
  return solid;
}

export function pastePosters(track: Track, solid: Solid, random: Random): void {
  const { from, each, pictures, wall, off, y: [low, high], tilt, size: [wide, tall] } = LAUNCH_DAY.posters;
  pictures.forEach((picture, i) => {
    const station = from + i * each, y = between(random, low, high), lateral = wall.foot + wall.lean * (y - wall.y) - off, at = frameAlong(track, mod(station, track.length), { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), cell = BOARD_SHEET.posters[picture] ?? BOARD_SHEET.posters[0];
    const place = new THREE.Matrix4().makeBasis(new THREE.Vector3(at.tx, 0, at.tz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-at.nx, 0, -at.nz)).setPosition(at.x + at.nx * lateral, roadAt(station) + y, at.z + at.nz * lateral).multiply(new THREE.Matrix4().makeRotationX(-wall.lean)).multiply(new THREE.Matrix4().makeRotationZ(between(random, -tilt, tilt)));
    const corner = (x: number, up: number): Triple => new THREE.Vector3(x * wide / 2, up * tall / 2, 0).applyMatrix4(place).toArray();
    solid.face([corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], [sheetSpot(cell, 0, 0), sheetSpot(cell, 1, 0), sheetSpot(cell, 1, 1), sheetSpot(cell, 0, 1)]);
  });
}

function boardSkin(shared: MirageUniforms): THREE.MeshStandardMaterial {
  const { size: [wide, tall] } = LAUNCH_DAY.board, { spots, rise, out } = RIG.lamp, { colour, strength, bounce } = SIGNS.lamps, cell = BOARD_SHEET.board[3] / BOARD_SHEET.size[1];
  return finish(new THREE.MeshStandardMaterial({ map: boardTexture(), vertexColors: true, roughness: 0.94, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), shared, 'festa-board', {
    world: 'day', probes: true, open: 1, vertex: { declare: 'attribute vec4 aTag;\nvarying float vPanel;', body: 'vPanel = aTag.x;' }, declare: 'varying float vPanel;',
    fragment: `vec2 panelAt = vec2((vMapUv.x - 0.5) * ${glslNumber(wide)}, (vMapUv.y - ${glslNumber(1 - cell)}) * ${glslNumber(tall / cell)});
float panelGlow = 0.0;
${spots.map((x) => `{ vec3 away = vec3(panelAt - vec2(${glslNumber(x)}, ${glslNumber(tall + rise)}), ${glslNumber(out)}); float far = dot(away, away); panelGlow += ${glslNumber(out)} / (far * sqrt(far)); }`).join('\n')}
totalEmissiveRadiance += diffuseColor.rgb * (vec3(${colour.map(glslNumber).join(', ')}) * panelGlow * ${glslNumber(strength)} + vec3(${bounce.map(glslNumber).join(', ')})) * vPanel * (1.0 - uTurn);
${DAY_FILL_GLSL}`,
  });
}

export const buildLaunchSigns: LandmarkMaker = ({ track, shared, stage }) => {
  const group = new THREE.Group(), random = seededRandom(SIGNS.seed), show = <T extends THREE.Mesh>(mesh: T, name: string, shadow: boolean): T => {
    mesh.name = name;
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.layers.set(UNREFLECTED_LAYER);
    group.add(mesh);
    return mesh;
  };
  const cloth = buildCloth([...[...planCloth(track, random), ...gateCloth(track)].map(clothGeometry), ...visitorCloth(track)], shared), visitors = buildVisitors(track, shared, stage), boards = planBoard(track, random), ropes = [...planRopes(track), ...gateRopes(track)];
  pastePosters(track, boards, random);
  show(new THREE.Mesh(boards.geometry(), boardSkin(shared)), 'festa-board', true);
  show(new THREE.Mesh(mergeGeometries([...planRig(track), ...gateFeet(track)]), finish(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: SIGNS.paint.rough }), shared, 'festa-rig', {
    world: 'day', probes: true, open: 1, fragment: `totalEmissiveRadiance += max(diffuseColor.rgb - 1.0, vec3(0.0));
diffuseColor.rgb = min(diffuseColor.rgb, vec3(1.0)) * (${glslNumber(SIGNS.paint.flat[0])} + ${glslNumber(SIGNS.paint.flat[1])} * sin(vMirage.y * ${glslNumber(SIGNS.paint.run[0])} + dot(vMirage.xz, vec2(${glslNumber(SIGNS.paint.run[1])}, ${glslNumber(SIGNS.paint.run[2])}))));
${DAY_FILL_GLSL}`,
  })), 'festa-rig', true);
  const lines = show(new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), finish(new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...SIGNS.rope.colour), roughness: SIGNS.rope.rough, transparent: true, depthWrite: false }), shared, 'festa-rope', { family: 'ropes', world: 'day', slim: true, fragment: `diffuseColor.a *= clamp(vSlim * ${glslNumber(SIGNS.rope.clear)}, 0.0, 1.0);` }), ropes.length), 'festa-rope', false);
  ropes.forEach((rope, i) => lines.setMatrixAt(i, rope));
  group.name = 'festa-signs';
  group.add(cloth.mesh, visitors.group);
  return {
    group,
    overlays: [lines, cloth.mesh, ...visitors.overlays],
    update({ dt, night, speed, car, eye }) {
      group.visible = night < 1;
      if (!group.visible) return;
      cloth.follow(dt, car, speed);
      visitors.update(dt, eye);
    },
  };
};
