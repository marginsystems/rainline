import * as THREE from 'three';

export const EVEN = { cell: 0.0002, crease: 0.82 } as const;

const spot = (place: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number): string => [place.getX(i), place.getY(i), place.getZ(i)].map((value) => Math.round(value / EVEN.cell)).join();

export function evenNormals(shape: THREE.BufferGeometry): number {
  const place = shape.getAttribute('position'), way = shape.getAttribute('normal'), order = shape.getIndex(), count = order?.count ?? place.count;
  const faces = new Map<string, THREE.Vector3[]>(), corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const, [a, b, c] = corners;
  for (let i = 0; i + 2 < count; i += 3) {
    const at = [0, 1, 2].map((k) => order?.getX(i + k) ?? i + k);
    corners.forEach((corner, k) => corner.fromBufferAttribute(place, at[k] ?? 0));
    const face = b.clone().sub(a).cross(c.clone().sub(a));
    for (const index of at) {
      const key = spot(place, index), known = faces.get(key);
      if (known) known.push(face);
      else faces.set(key, [face]);
    }
  }
  const own = new THREE.Vector3(), sum = new THREE.Vector3(), turned = new THREE.Vector3();
  let moved = 0;
  for (let i = 0; i < place.count; i++) {
    own.fromBufferAttribute(way, i);
    sum.set(0, 0, 0);
    for (const face of faces.get(spot(place, i)) ?? []) {
      const along = turned.copy(face).normalize().dot(own);
      if (Math.abs(along) > EVEN.crease) sum.addScaledVector(face, Math.sign(along));
    }
    if (sum.lengthSq() === 0) continue;
    sum.normalize();
    way.setXYZ(i, sum.x, sum.y, sum.z);
    moved += 1;
  }
  way.needsUpdate = true;
  return moved;
}

export function evenPanes(car: THREE.Object3D, names: readonly string[]): number {
  let moved = 0;
  car.traverse((node) => {
    if (node instanceof THREE.Mesh && node.geometry instanceof THREE.BufferGeometry && !Array.isArray(node.material) && names.includes(node.material.name)) moved += evenNormals(node.geometry);
  });
  return moved;
}
