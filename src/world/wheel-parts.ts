import * as THREE from 'three';

export const WHEEL_PARTS = {
  dots: 'Trim',
  caliper: {
    half: 0.56,
    steps: 16,
    lobes: 3,
    proud: 0.005,
    end: { from: 0.8, narrow: 0.34, thin: 0.2 },
    section: [[0.004, 0.14, 0.3], [0.004, 0.205, 0.3], [0.012, 0.213, 0.4], [0.056, 0.213, 0.65], [0.07, 0.203, 0.9], [0.075, 0.191, 1], [0.075, 0.159, 1], [0.069, 0.147, 0.9], [0.058, 0.14, 0.7]],
  },
  barrel: {
    rounds: 48,
    section: [[0.95, 0.9993, 1], [0.95, 0.948, 0.95], [0.833, 0.934, 0.85], [0.656, 0.91, 0.72], [0.533, 0.827, 0.55], [0.433, 0.806, 0.45], [-0.222, 0.806, 0.3], [-0.367, 0.876, 0.32], [-0.917, 0.897, 0.5], [-0.989, 0.96, 0.8], [-0.989, 0.9993, 1]],
  },
} as const;

type Point = readonly [across: number, radius: number];

interface Built {
  readonly position: number[];
  readonly normal: number[];
  readonly shade: number[];
  readonly index: number[];
}

const empty = (): Built => ({ position: [], normal: [], shade: [], index: [] });

function finish({ position, normal, shade, index }: Built): THREE.BufferGeometry {
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  shape.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(position.length / 3 * 2), 2));
  shape.setAttribute('_ao', new THREE.BufferAttribute(Uint8Array.from(shade, (share) => Math.round(share * 255)), 1, true));
  shape.setIndex(index);
  shape.computeBoundingSphere();
  return shape;
}

function strip(built: Built, rows: readonly (readonly [THREE.Vector3, THREE.Vector3])[], ways: readonly THREE.Vector3[], shades: readonly [number, number], turned: boolean): void {
  const first = built.position.length / 3;
  rows.forEach(([near, far], row) => {
    const way = ways[row] ?? new THREE.Vector3(1, 0, 0);
    built.position.push(...near.toArray(), ...far.toArray());
    built.normal.push(...way.toArray(), ...way.toArray());
    built.shade.push(...shades);
    if (row === 0) return;
    const at = first + row * 2;
    built.index.push(...(turned ? [at - 2, at, at - 1, at - 1, at, at + 1] : [at - 2, at - 1, at, at - 1, at + 1, at]));
  });
}

export function caliperShape(side: number): THREE.BufferGeometry {
  const { half, steps, lobes, proud, end, section } = WHEEL_PARTS.caliper, built = empty();
  const middle: Point = [section.reduce((sum, [across]) => sum + across, 0) / section.length, section.reduce((sum, [, radius]) => sum + radius, 0) / section.length], face = Math.max(...section.map(([across]) => across));
  const place = (corner: number, turn: number): THREE.Vector3 => {
    const [across, radius] = section[corner % section.length] ?? middle, share = Math.abs(turn) / half, close = THREE.MathUtils.smoothstep(share, end.from, 1);
    const out = across + (across === face ? proud * (0.5 + 0.5 * Math.cos(share * lobes * Math.PI)) : 0), x = middle[0] + (out - middle[0]) * (1 - close * end.thin), r = middle[1] + (radius - middle[1]) * (1 - close * end.narrow);
    return new THREE.Vector3(x * side, r * Math.sin(turn), -r * Math.cos(turn));
  };
  const turns = Array.from({ length: steps + 1 }, (_, i) => (i / steps * 2 - 1) * half), small = half / steps / 4;
  section.forEach((_, corner) => {
    const rows = turns.map((turn) => [place(corner, turn), place(corner + 1, turn)] as const);
    const ways = turns.map((turn, i) => {
      const [near, far] = rows[i] ?? [place(corner, turn), place(corner + 1, turn)], along = place(corner, turn + small).add(place(corner + 1, turn + small)).sub(place(corner, turn - small)).sub(place(corner + 1, turn - small));
      return new THREE.Vector3().subVectors(far, near).cross(along).multiplyScalar(-side).normalize();
    });
    strip(built, rows, ways, [section[corner]?.[2] ?? 1, section[(corner + 1) % section.length]?.[2] ?? 1], side > 0);
  });
  for (const turn of [-half, half]) {
    const first = built.position.length / 3, way = new THREE.Vector3(0, Math.cos(turn), Math.sin(turn)).multiplyScalar(Math.sign(turn));
    section.forEach(([, , shade], corner) => {
      built.position.push(...place(corner, turn).toArray());
      built.normal.push(...way.toArray());
      built.shade.push(shade);
      if (corner > 1) built.index.push(first, ...(turn * side > 0 ? [first + corner, first + corner - 1] : [first + corner - 1, first + corner]));
    });
  }
  return finish(built);
}

export function barrelShape(side: number, half: number, rim: number): THREE.BufferGeometry {
  const { rounds, section } = WHEEL_PARTS.barrel, built = empty(), around = Array.from({ length: rounds + 1 }, (_, i) => i / rounds * Math.PI * 2);
  section.forEach(([across, radius, shade], i) => {
    const next = section[i + 1];
    if (!next) return;
    const place = (x: number, r: number, turn: number): THREE.Vector3 => new THREE.Vector3(x * half * side, r * rim * Math.cos(turn), r * rim * Math.sin(turn));
    const [toAcross, toRadius, toShade] = next, along = (toAcross - across) * half, rise = (toRadius - radius) * rim, long = Math.hypot(along, rise);
    strip(built, around.map((turn) => [place(across, radius, turn), place(toAcross, toRadius, turn)]), around.map((turn) => new THREE.Vector3(-rise / long * side, along / long * Math.cos(turn), along / long * Math.sin(turn))), [shade, toShade], side > 0);
  });
  return finish(built);
}

export function shapeWheels(car: THREE.Object3D): void {
  const shapes = new Map<string, THREE.BufferGeometry>(), size = new THREE.Vector3();
  const once = (key: string, build: () => THREE.BufferGeometry): THREE.BufferGeometry => {
    const ready = shapes.get(key) ?? build();
    shapes.set(key, ready);
    return ready;
  };
  for (const wheel of car.children) {
    if (!wheel.name.startsWith('Wheel')) continue;
    const side = Math.sign(wheel.position.x) || 1, parts: THREE.Mesh[] = [];
    wheel.traverse((part) => { if (part instanceof THREE.Mesh) parts.push(part); });
    const tyre = parts.find(({ material }) => material instanceof THREE.Material && material.name === 'Tyre'), rim = parts.find(({ name, material }) => name.startsWith('Rim') && material instanceof THREE.Material && material.name === 'Rim');
    for (const part of parts) {
      if (!(part.material instanceof THREE.Material)) continue;
      if (part.material.name === 'Caliper') part.geometry = once(`caliper ${side}`, () => caliperShape(side));
      if (part.material.name === WHEEL_PARTS.dots) part.removeFromParent();
    }
    if (!tyre || !rim) continue;
    tyre.geometry.computeBoundingBox();
    rim.geometry.computeBoundingBox();
    const half = (tyre.geometry.boundingBox?.getSize(size).x ?? 0) / 2, radius = (rim.geometry.boundingBox?.getSize(size).y ?? 0) / 2;
    if (half > 0 && radius > 0) rim.geometry = once(`barrel ${side} ${half.toFixed(3)} ${radius.toFixed(3)}`, () => barrelShape(side, half, radius));
  }
}
