import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Spot = readonly [x: number, y: number, z: number];
type Tone = readonly [red: number, green: number, blue: number];

export const SITTERS = {
  people: [
    { skin: [0.27, 0.165, 0.115], hair: [0.018, 0.013, 0.01], shirt: [0.34, 0.4, 0.46] },
    { skin: [0.32, 0.205, 0.15], hair: [0.05, 0.03, 0.018], shirt: [0.46, 0.44, 0.38] },
    { skin: [0.22, 0.13, 0.088], hair: [0.012, 0.011, 0.011], shirt: [0.05, 0.075, 0.13] },
    { skin: [0.34, 0.235, 0.18], hair: [0.072, 0.068, 0.064], shirt: [0.16, 0.13, 0.095] },
    { skin: [0.28, 0.175, 0.125], hair: [0.03, 0.019, 0.012], shirt: [0.32, 0.075, 0.05] },
    { skin: [0.3, 0.19, 0.14], hair: [0.085, 0.045, 0.022], shirt: [0.3, 0.24, 0.1] },
  ],
  torso: { profile: [[0.135, -0.04], [0.158, 0.08], [0.15, 0.22], [0.182, 0.37], [0.172, 0.455], [0.092, 0.505], [0.06, 0.53], [0.058, 0.59]], sides: 14, across: 1.12, deep: 0.68, lean: -0.13, collar: 0.52 },
  head: { size: [0.076, 0.112, 0.096], at: [0, 0.655, 0.014], across: 14, down: 10, hairline: [0.14, 0.44], ears: 0.4 },
  arm: { shoulder: [0.185, 0.42, 0.0], elbow: [0.27, 0.2, 0.42], radius: [0.043, 0.031], sides: 7, hand: 0.037 },
  shade: { floor: 0.42, full: 0.45 },
} as const;

export interface Sitter {
  readonly at: Spot;
  readonly who: number;
  readonly hands?: readonly [Spot, Spot];
  readonly turn?: number;
}

function tinted(geometry: THREE.BufferGeometry, toneAt: (x: number, y: number, z: number) => Tone): THREE.BufferGeometry {
  const place = geometry.getAttribute('position'), colours = new Float32Array(place.count * 3);
  for (let i = 0; i < place.count; i++) colours.set(toneAt(place.getX(i), place.getY(i), place.getZ(i)), i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geometry.deleteAttribute('uv');
  return geometry;
}

const UP = new THREE.Vector3(0, 1, 0);

function limb(from: THREE.Vector3, to: THREE.Vector3, thick: number, thin: number, sides: number): THREE.BufferGeometry {
  const way = to.clone().sub(from), long = way.length();
  return new THREE.CylinderGeometry(thin, thick, long, sides, 1).translate(0, long / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, way.divideScalar(Math.max(long, 1e-4)))).translate(from.x, from.y, from.z);
}

export function sitter({ at, who, hands, turn = 0 }: Sitter): THREE.BufferGeometry {
  const { people, torso, head, arm, shade } = SITTERS, person = people[who % people.length] ?? people[0], pieces: THREE.BufferGeometry[] = [], [wide, high, deep] = head.size;
  const chest = new THREE.LatheGeometry(torso.profile.map(([radius, y]) => new THREE.Vector2(radius, y)), torso.sides).scale(torso.across, 1, torso.deep);
  pieces.push(tinted(chest, (_, y) => (y > torso.collar ? person.skin : person.shirt)));
  const skull = new THREE.SphereGeometry(1, head.across, head.down).scale(wide, high, deep);
  pieces.push(tinted(skull, (_, y, z) => (y / high > head.hairline[0] + head.hairline[1] * z / deep - (Math.abs(z / deep) < head.ears ? head.ears : 0) ? person.hair : person.skin)).translate(...head.at));
  for (const piece of pieces) piece.rotateX(torso.lean);
  hands?.forEach(([x, y, z], side) => {
    const way = side === 0 ? 1 : -1, shoulder = new THREE.Vector3(arm.shoulder[0] * way, arm.shoulder[1], arm.shoulder[2]).applyAxisAngle(new THREE.Vector3(1, 0, 0), torso.lean), hand = new THREE.Vector3(x - at[0], y - at[1], z - at[2]);
    const elbow = shoulder.clone().lerp(hand, arm.elbow[2]).add(new THREE.Vector3((arm.elbow[0] - arm.shoulder[0]) * way, -arm.elbow[1], 0));
    pieces.push(tinted(limb(shoulder, elbow, arm.radius[0], arm.radius[0], arm.sides), () => person.shirt), tinted(limb(elbow, hand, arm.radius[0], arm.radius[1], arm.sides), () => person.skin), tinted(new THREE.SphereGeometry(arm.hand, 7, 5).translate(hand.x, hand.y, hand.z), () => person.skin));
  });
  const whole = mergeGeometries(pieces), place = whole.getAttribute('position'), colours = whole.getAttribute('color');
  for (let i = 0; i < place.count; i++) {
    const lit = shade.floor + (1 - shade.floor) * Math.min(1, Math.max(0, place.getY(i) / shade.full));
    colours.setXYZ(i, colours.getX(i) * lit, colours.getY(i) * lit, colours.getZ(i) * lit);
  }
  return whole.rotateY(turn).translate(...at);
}

export function sitters(people: readonly Sitter[]): THREE.BufferGeometry {
  return mergeGeometries(people.map(sitter));
}
