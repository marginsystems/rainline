import * as THREE from 'three';
import { vec } from '../../../sim/body.ts';
import { fixtureBox, registerFixture, type Fixture, type FixturePart, type RoadsideFixtures } from '../../../sim/world/roadside-impacts.ts';
import type { Road } from '../../../sim/world/roads.ts';
import { crossingPoint, signalAt, STREET_CROSSING, TOWN, type Crossing } from '../../../sim/world/town.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { boxes, type BoxPlacement } from '../coast/ribbon.ts';
import { roadPaint } from '../road-material.ts';
import { bindFixtureInstance, bindFixtureMesh, fixturePart } from './fixture-view.ts';
import { crossingBands, pedestrianIndicator } from './town-crossing-paint.ts';
import { buildViaduct, highwayApproaches, VIADUCT } from './town-viaduct.ts';
import { between, seededRandom } from '../random.ts';
import { surfaceMaps } from '../surfaces.ts';

const STREET = {
  roadPaint: 0xd8d8c9,
  housing: 0x252725,
  pole: 0x67716c,
  signalHeight: 4.75,
  signalMass: 68,
  pedestrianSignalMass: 19,
  boardMass: 52,
  signalReach: 5.4,
  signalLens: 0.175,
  signalSpacing: 0.39,
  visorArc: Math.PI * 1.28,
  visorLength: 0.23,
  visorShade: 0x262721,
  pushButton: 0xd2a048,
  buttonHeight: 1.05,
  gasket: 0x1b1b17,
  lensGain: 2.9,
  signalColour: [0xe92722, 0xffa526, 0x50cb89],
  signWidth: 7.5,
  signHeight: 2.1,
  signY: 4.1,
  signBackingDepth: 0.11,
  railStandOff: 0.042,
  railWidth: 0.88,
  railHeight: 0.087,
  railLevels: [-0.51, 0.54],
  postStandOff: 0.26,
  postTopFraction: 0.37,
  postWidth: 0.16,
  streetSupports: [-1.65, 0],
  highwaySupports: [-1.9, 1.9],
  foot: [0.36, 0.24, 0.36],
  collar: [0.27, 0.12, 0.28],
  mountingOffset: 0.055,
  mountingRange: 60,
  wearMarks: 34,
  wearMarkColour: 'rgba(111, 102, 83, 0.22)',
  wearMarkEdgeChance: 0.5,
  wearMarkEdgeDepth: 9,
  wearMarkBottomDepth: 8,
  wearMarkWidth: [2, 11],
  wearMarkHeight: [1, 3],
  bridgeGrey: 0x7f8079,
  lineHeight: 0.024,
  sidewalkPad: 25,
  tactileFromRoad: 0.51,
  tactileWidth: 0.54,
  tactileThickness: 0.014,
  tactileDotThickness: 0.012,
  tactileDotBlock: [0.087, 0.012, 0.09],
  utilityCover: 0x565759,
  bridgeClearSign: 'CLEARANCE  17 FT  2 IN',
} as const;

const yawAt = (point: Crossing): number => Math.atan2(point.tx, point.tz);
const part = (point: Crossing, t: number, s: number, y: number, size: BoxPlacement['size'], turn = 0): BoxPlacement => (
  { ...crossingPoint(point, t, s), y, yaw: yawAt(point) + turn, size }
);

function bladeTexture(top: string, bottom: string, green: boolean, seed: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('street signs need a 2d canvas');
  context.fillStyle = green ? '#214f41' : '#ddac4c';
  context.fillRect(0, 0, canvas.width, canvas.height);
  const ink = green ? '#ededda' : '#252019';
  context.strokeStyle = ink;
  context.lineWidth = 5;
  context.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
  context.fillStyle = ink;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = 'bold 39px Arial';
  context.fillText(top, 256, 56, 470);
  context.font = 'bold 27px Arial';
  context.fillText(bottom, 256, 111, 465);
  const random = seededRandom(seed);
  context.fillStyle = STREET.wearMarkColour;
  for (let i = 0; i < STREET.wearMarks; i++) {
    const x = random() * canvas.width, edge = random() < STREET.wearMarkEdgeChance;
    context.fillRect(x, edge ? random() * STREET.wearMarkEdgeDepth : canvas.height - random() * STREET.wearMarkBottomDepth, between(random, ...STREET.wearMarkWidth), between(random, ...STREET.wearMarkHeight));
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function walkTexture(walk: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('pedestrian signals need a 2d canvas');
  ctx.fillStyle = '#151714';
  ctx.fillRect(0, 0, 64, 64);
  const ink = walk ? '#e6f3df' : '#f5752d';
  ctx.strokeStyle = ctx.fillStyle = ink;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = 6;
  ctx.beginPath();
  if (walk) {
    ctx.ellipse(34, 11, 4, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(31, 22); ctx.lineTo(28, 38); ctx.lineTo(17, 54);
    ctx.moveTo(28, 38); ctx.lineTo(39, 43); ctx.lineTo(45, 55);
    ctx.moveTo(31, 22); ctx.lineTo(21, 28); ctx.lineTo(16, 38);
    ctx.moveTo(31, 23); ctx.lineTo(40, 32); ctx.lineTo(46, 31);
  } else {
    ctx.roundRect(22, 30, 24, 19, 6);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(22, 38); ctx.lineTo(16, 29);
    for (const [x, y] of [[24, 17], [31, 12], [38, 14], [45, 21]] as const) {
      ctx.moveTo(x, 36);
      ctx.lineTo(x, y);
    }
  }
  ctx.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function countdownMaterial(digit: number): THREE.MeshBasicMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('pedestrian countdown requires 2d canvas');
  ctx.fillStyle = '#141512';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#ef872f';
  ctx.font = 'bold 51px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(digit), 32, 34);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map, toneMapped: false });
}

interface SignalFaces {
  readonly light: readonly THREE.InstancedMesh[];
  readonly pedestrian: readonly THREE.InstancedMesh[];
  readonly countdown: THREE.InstancedMesh;
}

function facingPlanes(geometry: THREE.BufferGeometry, poses: readonly BoxPlacement[], material: THREE.Material): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, poses.length);
  const position = new THREE.Vector3(), scale = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  const transform = new THREE.Matrix4(), orientation = new THREE.Quaternion();
  poses.forEach((pose, index) => mesh.setMatrixAt(index, transform.compose(position.set(pose.x, pose.y, pose.z), orientation.setFromAxisAngle(up, pose.yaw), scale)));
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

interface FixtureBinding {
  readonly fixture: Fixture;
  readonly body: FixturePart;
}

function colliderAt(pose: BoxPlacement) {
  return fixtureBox(pose.x, pose.y - pose.size[1] / 2, pose.z, pose.yaw, ...pose.size);
}

function signalFixture(registry: RoadsideFixtures, mast: BoxPlacement, mass: number, ...mounted: BoxPlacement[]): FixtureBinding {
  const fixture = registerFixture(registry, 'signal', [mast, ...mounted].map(colliderAt));
  return {
    fixture,
    body: fixturePart(fixture, vec(mast.x, mast.y, mast.z), vec(mast.size[0] / 2, mast.size[1] / 2, mast.size[2] / 2), mast.yaw, mass),
  };
}

function bindStreetBatch(poses: readonly BoxPlacement[], mesh: THREE.InstancedMesh, bindings: ReadonlyMap<BoxPlacement, FixtureBinding>): void {
  poses.forEach((pose, index) => {
    const binding = bindings.get(pose);
    if (binding) bindFixtureInstance(binding.fixture, binding.body, mesh, index);
  });
}

function signalFaces(point: Crossing, poles: BoxPlacement[], heads: BoxPlacement[], visors: BoxPlacement[], buttons: BoxPlacement[], group: THREE.Group, overlays: THREE.Object3D[], walking: readonly THREE.Material[], lensMaterials: readonly THREE.Material[], digits: readonly THREE.Material[], registry: RoadsideFixtures, bindings: Map<BoxPlacement, FixtureBinding>): SignalFaces {
  const lenses: BoxPlacement[][] = [[], [], []];
  const pedestrian: BoxPlacement[] = [], timers: BoxPlacement[] = [];
  const signals: FixtureBinding[] = [], crossings: FixtureBinding[] = [];
  const add = (batch: BoxPlacement[], pose: BoxPlacement, binding: FixtureBinding): void => {
    batch.push(pose);
    bindings.set(pose, binding);
  };
  for (const side of [-1, 1]) {
    const vergeSide = -side;
    const verge = (point.road.halfWidth + 1.05) * vergeSide;
    const facing = side > 0 ? Math.PI : 0;
    const s = side * TOWN.stopOffset;
    const arm = Math.min(STREET.signalReach, point.road.halfWidth * 0.82);
    const mast = part(point, verge, s, STREET.signalHeight / 2, [0.18, STREET.signalHeight, 0.18]);
    const crossarm = part(point, verge - vergeSide * arm / 2, s, STREET.signalHeight, [arm, 0.16, 0.16]);
    const trafficHead = part(point, verge - arm * vergeSide, s, STREET.signalHeight - 0.48, [0.57, 1.41, 0.4]);
    const trafficLight = signalFixture(registry, mast, STREET.signalMass, crossarm, trafficHead);
    signals.push(trafficLight);
    add(poles, mast, trafficLight);
    add(poles, crossarm, trafficLight);
    poles.push(part(point, verge, s, 0.16, [0.34, 0.32, 0.34]));
    add(heads, trafficHead, trafficLight);
    const walkFacing = vergeSide > 0 ? -Math.PI / 2 : Math.PI / 2;
    const walkPost = part(point, verge, -vergeSide * 0.75, 0.92, [0.12, 1.84, 0.12]);
    const walkHead = part(point, verge, -vergeSide * 0.55, 1.93, [0.75, 0.49, 0.38], Math.PI / 2);
    const walkLight = signalFixture(registry, walkPost, STREET.pedestrianSignalMass, walkHead);
    crossings.push(walkLight);
    add(heads, walkHead, walkLight);
    add(poles, walkPost, walkLight);
    pedestrian.push(part(point, verge - vergeSide * 0.21, -vergeSide * 0.75, 1.93, [1, 1, 1], walkFacing));
    timers.push(part(point, verge - vergeSide * 0.21, -vergeSide * 0.39, 1.93, [1, 1, 1], walkFacing));
    add(heads, part(point, verge - vergeSide * 0.085, -vergeSide * 0.75, STREET.buttonHeight, [0.12, 0.24, 0.185]), walkLight);
    add(buttons, part(point, verge - vergeSide * 0.17, -vergeSide * 0.75, STREET.buttonHeight, [0.047, 0.113, 0.106]), walkLight);
    for (let i = 0; i < STREET.signalColour.length; i++) {
      const y = STREET.signalHeight - 0.08 - i * STREET.signalSpacing;
      lenses[i]?.push(part(point, verge - arm * vergeSide, s - side * 0.212, y, [1, 1, 1], facing));
      add(visors, part(point, verge - arm * vergeSide, s - side * 0.212, y, [1, 1, 1], facing), trafficLight);
    }
  }
  const light = lenses.map((poses, index) => {
    const mesh = facingPlanes(new THREE.CircleGeometry(STREET.signalLens, 20), poses, lensMaterials[index] ?? new THREE.MeshBasicMaterial());
    const tint = new THREE.Color();
    signals.forEach(({ fixture }, index) => bindFixtureInstance(fixture, null, mesh, index));
    poses.forEach((_, side) => mesh.setColorAt(side, tint.setScalar(0.86 + (side + (point.offset % 4)) * 0.048)));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    overlays.push(mesh);
    group.add(mesh);
    return mesh;
  });
  const viewer = walking.map((material) => facingPlanes(new THREE.PlaneGeometry(0.33, 0.37), pedestrian, material));
  const digit = digits[0] ?? new THREE.MeshBasicMaterial();
  const countdown = facingPlanes(new THREE.PlaneGeometry(0.29, 0.36), timers, digit);
  for (const mesh of [...viewer, countdown]) {
    crossings.forEach(({ fixture }, index) => bindFixtureInstance(fixture, null, mesh, index));
  }
  countdown.visible = false;
  group.add(...viewer, countdown);
  overlays.push(...viewer, countdown);
  return { light, pedestrian: viewer, countdown };
}

export function buildTownStreets(crossings: readonly Crossing[], bridge: Crossing | null, registry: RoadsideFixtures, highway?: Road): {
  group: THREE.Group; overlays: THREE.Object3D[];
  detail(x: number, z: number, range: number): void;
  update(seconds: number): void; shelter(x: number, z: number): number;
} {
  const group = new THREE.Group();
  const markings: BoxPlacement[] = [], poles: BoxPlacement[] = [], heads: BoxPlacement[] = [], concrete: BoxPlacement[] = [];
  const overlays: THREE.Object3D[] = [];
  const utility: BoxPlacement[] = [], visors: BoxPlacement[] = [], buttons: BoxPlacement[] = [], tactile: BoxPlacement[] = [];
  const drains: BoxPlacement[] = [];
  const bindings = new Map<BoxPlacement, FixtureBinding>();
  const walking = [false, true].map((walk) => new THREE.MeshBasicMaterial({ map: walkTexture(walk), toneMapped: false }));
  const digits = Array.from({ length: TOWN.clearSeconds + 1 }, (_, digit) => countdownMaterial(digit));
  const signalColours = STREET.signalColour.map((colour) => ({
    bright: new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(STREET.lensGain) }),
    dark: new THREE.MeshStandardMaterial({ color: new THREE.Color(colour).multiplyScalar(0.13), roughness: 0.48 }),
  }));
  const signs: THREE.Mesh[] = [], attachments: BoxPlacement[][] = [];
  const sheet: BoxPlacement[] = [];
  const signGeometry = new THREE.PlaneGeometry(STREET.signWidth, STREET.signHeight);
  const signage = (point: Crossing, name: string, detail: string, lateral: number, along: number, y: number, supports: readonly number[]): void => {
    const isGreen = supports.length > 0;
    const seed = Math.imul(Math.round(point.x + lateral), 67) ^ Math.imul(Math.round(point.z + along), 293);
    const board = new THREE.Mesh(signGeometry, new THREE.MeshStandardMaterial({ map: bladeTexture(name, detail, isGreen, seed), roughness: 0.58, emissive: 0x444238, emissiveIntensity: 0.11 }));
    const p = crossingPoint(point, lateral, along);
    board.position.set(p.x, y, p.z);
    const approach = Math.sign(along);
    const turn = approach < 0 ? Math.PI : 0;
    board.rotation.y = yawAt(point) + turn;
    board.name = name;
    const backing = along - approach * STREET.signBackingDepth * 0.58;
    const signBack = part(point, lateral, backing, y, [STREET.signWidth, STREET.signHeight, STREET.signBackingDepth], turn);
    sheet.push(signBack);
    if (isGreen) {
      const mount: BoxPlacement[] = [], random = seededRandom(seed);
      const rear = backing - approach * (STREET.signBackingDepth / 2 + STREET.railStandOff);
      const mast = along - approach * STREET.postStandOff;
      const levels = STREET.railLevels.map(offset => y + offset + between(random, -STREET.mountingOffset, STREET.mountingOffset));
      for (const level of levels) mount.push(part(point, lateral, rear, level, [STREET.signWidth * STREET.railWidth, STREET.railHeight, 2 * STREET.railStandOff]));
      const posts: BoxPlacement[] = [];
      for (const offset of supports) {
        const top = y + STREET.signHeight * STREET.postTopFraction;
        const post = part(point, lateral + offset, mast, top / 2, [STREET.postWidth, top, STREET.postWidth]);
        posts.push(post);
        mount.push(post);
        mount.push(part(point, lateral + offset, mast, STREET.foot[1] / 2, STREET.foot));
        for (const level of levels) mount.push(part(point, lateral + offset, mast, level, STREET.collar));
      }
      const fixture = registerFixture(registry, 'sign', posts.map(colliderAt));
      const body = fixturePart(fixture, vec(signBack.x, (y + STREET.signHeight / 2) / 2, signBack.z), vec(STREET.signWidth / 2, (y + STREET.signHeight / 2) / 2, STREET.signBackingDepth / 2), signBack.yaw, STREET.boardMass);
      const binding = { fixture, body };
      for (const pose of [signBack, ...mount]) bindings.set(pose, binding);
      bindFixtureMesh(fixture, body, board);
      attachments.push(mount);
    }
    signs.push(board);
  };
  const faces = crossings.map((point, index) => {
    const width = point.road.halfWidth;
    for (const stripe of crossingBands(width, index === 0 || index === 3)) {
      markings.push(part(point, stripe.lateral, stripe.along, STREET.lineHeight, [stripe.width, 0.007, stripe.length]));
    }
    for (const side of [-1, 1]) {
      markings.push(part(point, -side * width / 2, -side * TOWN.stopOffset, STREET.lineHeight, [width - 0.15, 0.007, 0.39]));
      const curb = side * (width + TOWN.waitingInset);
      const street = point.road.kind === 'street';
      if (!street) concrete.push(part(point, curb + side * 0.45, 0, TOWN.curbHeight / 2, [2.1, TOWN.curbHeight, STREET.sidewalkPad]));
      const tactileLateral = side * (width + STREET.tactileFromRoad);
      const padY = street ? STREET_CROSSING.landingY : TOWN.curbHeight;
      tactile.push(part(point, tactileLateral, 0, padY + STREET.tactileThickness / 2, [STREET.tactileWidth, STREET.tactileThickness, TOWN.crossWidth * 0.84]));
      for (let row = -4; row <= 4; row++) for (const lateral of [-0.16, 0, 0.16]) {
        const dotY = padY + STREET.tactileThickness + STREET.tactileDotThickness / 2;
        tactile.push(part(point, tactileLateral + lateral, row * 0.28, dotY, [...STREET.tactileDotBlock]));
      }
      utility.push(part(point, side * (width - 0.45), side * (TOWN.stopOffset + 2.15), STREET.lineHeight, [0.61, 0.026, 0.91]));
      for (let slot = -2; slot <= 2; slot++) drains.push(part(point, side * (width - 0.45), side * (TOWN.stopOffset + 2.15) + slot * 0.13, STREET.lineHeight + 0.016, [0.49, 0.009, 0.046]));
    }
    if (index <= 2) {
      const border = -(width + 2.45);
      const s = -16;
      const destination = index === 0 ? 'HARBOR DISTRICT' : index === 1 ? 'DOWNTOWN' : 'CIVIC CENTER';
      signage(point, point.road.name.toUpperCase(), destination, border, s, STREET.signY, STREET.streetSupports);
    }
    return signalFaces(point, poles, heads, visors, buttons, group, overlays, walking, signalColours.map((colour) => colour.dark), digits, registry, bindings);
  });
  const viaduct = bridge ? buildViaduct(bridge) : null;
  if (bridge && viaduct) {
    group.add(viaduct.group);
    overlays.push(...viaduct.overlays);
    const length = TOWN.bridge.halfLength;
    const y = TOWN.bridge.clearance + VIADUCT.deck / 2 + 0.7;
    for (const side of [-1, 1]) signage(bridge, 'HARBOR VIADUCT', STREET.bridgeClearSign, 0, side * (length + 0.09), y, []);
  }
  const approach = highway ? highwayApproaches(highway) : null;
  if (approach) for (const board of approach.boards) {
    const offset = board.side * (board.point.road.halfWidth + 3.6);
    const facing = board.side * 0.22;
    signage(board.point, board.title, board.subtitle, offset, facing, STREET.signY, STREET.highwaySupports);
  }
  const paint = boxes(markings, roadPaint(STREET.roadPaint, 0.83));
  paint.receiveShadow = true;
  paint.layers.set(UNREFLECTED_LAYER);
  overlays.push(paint);
  const streetMetal = new THREE.MeshStandardMaterial({ color: STREET.pole, metalness: 0.45, roughness: 0.58 });
  const cement = boxes(concrete, new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', 1, 1), color: STREET.bridgeGrey, roughness: 0.9 }));
  cement.castShadow = true;
  cement.receiveShadow = true;
  const visorGeometry = new THREE.CylinderGeometry(STREET.signalLens * 1.17, STREET.signalLens * 1.17, STREET.visorLength, 12, 1, true, -STREET.visorArc / 2, STREET.visorArc);
  visorGeometry.rotateX(-Math.PI / 2).translate(0, 0, STREET.visorLength * 0.46);
  const visorBatch = facingPlanes(visorGeometry, visors, new THREE.MeshStandardMaterial({ color: STREET.visorShade, roughness: 0.69, side: THREE.DoubleSide }));
  const fittings = boxes([...buttons, ...tactile], new THREE.MeshStandardMaterial({ color: STREET.pushButton, roughness: 0.78 }));
  fittings.receiveShadow = true;
  const covers = boxes(utility, new THREE.MeshStandardMaterial({ color: STREET.utilityCover, roughness: 0.78, metalness: 0.4 }));
  const frames = boxes([...poles, ...sheet, ...(approach?.rails ?? [])], streetMetal);
  const housings = boxes(heads, new THREE.MeshStandardMaterial({ color: STREET.housing, roughness: 0.52 }));
  bindStreetBatch([...poles, ...sheet], frames, bindings);
  bindStreetBatch(heads, housings, bindings);
  bindStreetBatch(visors, visorBatch, bindings);
  bindStreetBatch(buttons, fittings, bindings);
  frames.castShadow = frames.receiveShadow = true;
  housings.castShadow = housings.receiveShadow = true;
  const mounts = attachments.map(parts => {
    const mesh = boxes(parts, streetMetal);
    bindStreetBatch(parts, mesh, bindings);
    mesh.computeBoundingSphere();
    mesh.frustumCulled = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return { mesh, origin: parts[0] };
  });
  group.add(paint, cement, covers, fittings, visorBatch, boxes(drains, new THREE.MeshStandardMaterial({ color: STREET.gasket, roughness: 0.91 })), frames, housings, ...signs);
  if (approach && approach.markers.length > 0) {
    const markers = boxes(approach.markers, new THREE.MeshStandardMaterial({ color: 0xc8b88a, roughness: 0.48, emissive: 0x665838, emissiveIntensity: 0.26 }));
    group.add(markers);
  }
  const shown: number[] = crossings.map(() => -1);
  return {
    group, overlays,
    detail(x, z, range) {
      const cutoff = Math.min(range, STREET.mountingRange) ** 2;
      for (const { mesh, origin } of mounts) mesh.visible = !!origin && (origin.x - x) ** 2 + (origin.z - z) ** 2 <= cutoff;
    },
    update(seconds) {
      viaduct?.update(seconds);
      crossings.forEach((crossing, i) => {
        const state = signalAt(seconds, crossing.offset);
        const face = faces[i];
        if (!face) return;
        const light = state.phase === 'green' ? 2 : state.phase === 'amber' ? 1 : 0;
        const indicator = pedestrianIndicator(state);
        const display = light + (indicator.stop ? 4 : 0) + (indicator.walk ? 8 : 0) + indicator.countdown * 16;
        if (shown[i] === display) return;
        shown[i] = display;
        face.light.forEach((lens, j) => {
          const colour = signalColours[j];
          if (colour) lens.material = j === light ? colour.bright : colour.dark;
        });
        face.pedestrian.forEach((sign, j) => { sign.visible = j === 1 ? indicator.walk : indicator.stop; });
        face.countdown.visible = indicator.countdown > 0;
        const digit = digits[indicator.countdown];
        if (digit) face.countdown.material = digit;
      });
    },
    shelter(x, z) {
      if (!bridge) return 0;
      const dx = x - bridge.x, dz = z - bridge.z;
      const side = Math.abs(dx * bridge.nx + dz * bridge.nz);
      const along = Math.abs(dx * bridge.tx + dz * bridge.tz);
      return side < bridge.road.halfWidth + TOWN.bridge.beyondCurb ? Math.max(0, Math.min(1, TOWN.bridge.halfLength - along)) : 0;
    },
  };
}
