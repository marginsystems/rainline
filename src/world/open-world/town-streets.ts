import * as THREE from 'three';
import { crossingPoint, signalAt, TOWN, type Crossing, type SignalPhase } from '../../../sim/world/town.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { boxes, type BoxPlacement } from '../coast/ribbon.ts';
import { surfaceMaps } from '../surfaces.ts';

const STREET = {
  roadPaint: 0xd8d8c9,
  housing: 0x252725,
  pole: 0x67716c,
  signalHeight: 4.75,
  signalReach: 5.4,
  signalLens: 0.175,
  signalSpacing: 0.39,
  lensGain: 2.9,
  signalColour: [0xe92722, 0xffa526, 0x50cb89],
  signWidth: 7.5,
  signHeight: 2.1,
  signY: 4.1,
  signBackingDepth: 0.11,
  bridgeGrey: 0x7f8079,
  zebraSpacing: 0.86,
  zebraWidth: 0.42,
  lineHeight: 0.024,
  sidewalkPad: 25,
  bridgeDeck: 0.88,
  bridgeRailHeight: 1.14,
  utilityCover: 0x565759,
  bridgeClearSign: 'CLEARANCE  17 FT  2 IN',
} as const;

const yawAt = (point: Crossing): number => Math.atan2(point.tx, point.tz);
const part = (point: Crossing, t: number, s: number, y: number, size: BoxPlacement['size'], turn = 0): BoxPlacement => (
  { ...crossingPoint(point, t, s), y, yaw: yawAt(point) + turn, size }
);

function bladeTexture(top: string, bottom: string, green: boolean): THREE.CanvasTexture {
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

interface SignalFaces {
  readonly light: readonly THREE.InstancedMesh[];
  readonly pedestrian: readonly THREE.InstancedMesh[];
}

function facingPlanes(geometry: THREE.BufferGeometry, poses: readonly BoxPlacement[], material: THREE.Material): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, poses.length);
  const position = new THREE.Vector3(), scale = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  const transform = new THREE.Matrix4(), orientation = new THREE.Quaternion();
  poses.forEach((pose, index) => mesh.setMatrixAt(index, transform.compose(position.set(pose.x, pose.y, pose.z), orientation.setFromAxisAngle(up, pose.yaw), scale)));
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

function signalFaces(point: Crossing, poles: BoxPlacement[], heads: BoxPlacement[], group: THREE.Group, overlays: THREE.Object3D[], walking: readonly THREE.Material[], lensMaterials: readonly THREE.Material[]): SignalFaces {
  const lenses: BoxPlacement[][] = [[], [], []];
  const pedestrian: BoxPlacement[] = [];
  for (const side of [-1, 1]) {
    const vergeSide = -side;
    const verge = (point.road.halfWidth + 1.05) * vergeSide;
    const facing = side > 0 ? Math.PI : 0;
    const s = side * TOWN.stopOffset;
    const arm = Math.min(STREET.signalReach, point.road.halfWidth * 0.82);
    poles.push(part(point, verge, s, STREET.signalHeight / 2, [0.18, STREET.signalHeight, 0.18]));
    poles.push(part(point, verge - vergeSide * arm / 2, s, STREET.signalHeight, [arm, 0.16, 0.16]));
    poles.push(part(point, verge, s, 0.16, [0.34, 0.32, 0.34]));
    heads.push(part(point, verge - arm * vergeSide, s, STREET.signalHeight - 0.48, [0.57, 1.41, 0.4]));
    heads.push(part(point, verge, -vergeSide * 0.75, 1.93, [0.36, 0.43, 0.45], Math.PI / 2));
    poles.push(part(point, verge, -vergeSide * 0.75, 0.92, [0.12, 1.84, 0.12]));
    pedestrian.push(part(point, verge - vergeSide * 0.25, -vergeSide * 0.75, 1.93, [1, 1, 1], vergeSide > 0 ? -Math.PI / 2 : Math.PI / 2));
    for (let i = 0; i < STREET.signalColour.length; i++) {
      const y = STREET.signalHeight - 0.08 - i * STREET.signalSpacing;
      lenses[i]?.push(part(point, verge - arm * vergeSide, s - side * 0.212, y, [1, 1, 1], facing));
      heads.push(part(point, verge - arm * vergeSide, s - side * 0.24, y + 0.195, [0.46, 0.064, 0.26]));
    }
  }
  const light = lenses.map((poses, index) => {
    const mesh = facingPlanes(new THREE.CircleGeometry(STREET.signalLens, 20), poses, lensMaterials[index] ?? new THREE.MeshBasicMaterial());
    overlays.push(mesh);
    group.add(mesh);
    return mesh;
  });
  const viewer = walking.map((material) => facingPlanes(new THREE.PlaneGeometry(0.33, 0.37), pedestrian, material));
  group.add(...viewer);
  overlays.push(...viewer);
  return { light, pedestrian: viewer };
}

export function buildTownStreets(crossings: readonly Crossing[], bridge: Crossing | null): {
  group: THREE.Group; overlays: THREE.Object3D[];
  update(seconds: number): void; shelter(x: number, z: number): number;
} {
  const group = new THREE.Group();
  const markings: BoxPlacement[] = [], poles: BoxPlacement[] = [], heads: BoxPlacement[] = [], concrete: BoxPlacement[] = [], rails: BoxPlacement[] = [];
  const overlays: THREE.Object3D[] = [];
  const utility: BoxPlacement[] = [];
  const walking = [false, true].map((walk) => new THREE.MeshBasicMaterial({ map: walkTexture(walk), toneMapped: false }));
  const signalColours = STREET.signalColour.map((colour) => ({
    bright: new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(STREET.lensGain) }),
    dark: new THREE.MeshStandardMaterial({ color: new THREE.Color(colour).multiplyScalar(0.13), roughness: 0.48 }),
  }));
  const signs: THREE.Mesh[] = [];
  const signGeometry = new THREE.PlaneGeometry(STREET.signWidth, STREET.signHeight);
  const signage = (point: Crossing, name: string, detail: string, lateral: number, along: number, y: number, isGreen = true): void => {
    const board = new THREE.Mesh(signGeometry, new THREE.MeshStandardMaterial({ map: bladeTexture(name, detail, isGreen), roughness: 0.58, emissive: 0x444238, emissiveIntensity: 0.11 }));
    const p = crossingPoint(point, lateral, along);
    board.position.set(p.x, y, p.z);
    const approach = Math.sign(along);
    const turn = approach < 0 ? Math.PI : 0;
    board.rotation.y = yawAt(point) + turn;
    board.name = name;
    const backing = along - approach * STREET.signBackingDepth * 0.58;
    heads.push(part(point, lateral, backing, y, [STREET.signWidth, STREET.signHeight, STREET.signBackingDepth], turn));
    signs.push(board);
  };
  const faces = crossings.map((point, index) => {
    const width = point.road.halfWidth;
    for (let x = -width + STREET.zebraSpacing; x <= width - STREET.zebraSpacing; x += STREET.zebraSpacing) {
      markings.push(part(point, x, 0, STREET.lineHeight, [STREET.zebraWidth, 0.007, TOWN.crossWidth]));
    }
    for (const side of [-1, 1]) {
      markings.push(part(point, -side * width / 2, -side * TOWN.stopOffset, STREET.lineHeight, [width - 0.15, 0.007, 0.39]));
      const curb = side * (width + TOWN.waitingInset);
      if (point.road.kind !== 'street') concrete.push(part(point, curb + side * 0.45, 0, TOWN.curbHeight / 2, [2.1, TOWN.curbHeight, STREET.sidewalkPad]));
      concrete.push(part(point, curb - side * 0.42, 0, 0.047, [0.64, 0.092, TOWN.crossWidth]));
      utility.push(part(point, side * (width - 0.45), side * (TOWN.stopOffset + 2.15), STREET.lineHeight, [0.61, 0.026, 0.91]));
      for (let slot = -2; slot <= 2; slot++) markings.push(part(point, side * (width - 0.45), side * (TOWN.stopOffset + 2.15) + slot * 0.13, STREET.lineHeight + 0.016, [0.49, 0.009, 0.046]));
    }
    if (index <= 2) {
      const border = -(width + 2.45);
      const s = -16;
      const destination = index === 0 ? 'HARBOR DISTRICT' : index === 1 ? 'DOWNTOWN' : 'CIVIC CENTER';
      poles.push(part(point, border, s, STREET.signY / 2, [0.16, STREET.signY, 0.16]));
      signage(point, point.road.name.toUpperCase(), destination, border, s, STREET.signY);
    }
    return signalFaces(point, poles, heads, group, overlays, walking, signalColours.map((colour) => colour.dark));
  });
  if (bridge) {
    const width = bridge.road.halfWidth + TOWN.bridge.beyondCurb;
    const length = TOWN.bridge.halfLength;
    const y = TOWN.bridge.clearance + STREET.bridgeDeck / 2;
    concrete.push(part(bridge, 0, 0, y, [width * 2, STREET.bridgeDeck, length * 2]));
    for (const side of [-1, 1]) {
      for (const [offset, supportWidth, depth] of TOWN.bridge.supports) {
        concrete.push(part(bridge, side * (bridge.road.halfWidth + offset), 0, y / 2, [supportWidth, y, depth]));
      }
      rails.push(part(bridge, 0, side * (length - 0.16), y + STREET.bridgeDeck / 2 + STREET.bridgeRailHeight, [width * 2, 0.13, 0.15]));
      for (let at = -width; at <= width; at += 1.6) rails.push(part(bridge, at, side * (length - 0.16), y + STREET.bridgeDeck / 2 + STREET.bridgeRailHeight / 2, [0.11, STREET.bridgeRailHeight, 0.14]));
      signage(bridge, 'HARBOR VIADUCT', STREET.bridgeClearSign, 0, side * (length + 0.03), y + 0.64, false);
    }
  }
  const paint = boxes(markings, new THREE.MeshStandardMaterial({ color: STREET.roadPaint, roughness: 0.9 }));
  paint.receiveShadow = true;
  paint.layers.set(UNREFLECTED_LAYER);
  overlays.push(paint);
  const streetMetal = new THREE.MeshStandardMaterial({ color: STREET.pole, metalness: 0.45, roughness: 0.58 });
  const cement = boxes(concrete, new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', 1, 1), color: STREET.bridgeGrey, roughness: 0.9 }));
  cement.castShadow = true;
  cement.receiveShadow = true;
  const covers = boxes(utility, new THREE.MeshStandardMaterial({ color: STREET.utilityCover, roughness: 0.78, metalness: 0.4 }));
  group.add(paint, cement, covers, boxes([...poles, ...rails], streetMetal), boxes(heads, new THREE.MeshStandardMaterial({ color: STREET.housing, roughness: 0.52 })), ...signs);
  const shown: (SignalPhase | null)[] = crossings.map(() => null);
  return {
    group, overlays,
    update(seconds) {
      crossings.forEach((crossing, i) => {
        const state = signalAt(seconds, crossing.offset);
        const face = faces[i];
        if (!face || shown[i] === state.phase) return;
        shown[i] = state.phase;
        const light = state.phase === 'green' ? 2 : state.phase === 'amber' ? 1 : 0;
        face.light.forEach((lens, j) => {
          const colour = signalColours[j];
          if (colour) lens.material = j === light ? colour.bright : colour.dark;
        });
        face.pedestrian.forEach((sign, j) => { sign.visible = j === (state.phase === 'walk' ? 1 : 0); });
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
