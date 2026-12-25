import * as THREE from 'three';
import type { Kit } from './kit.ts';

export const POT = {
  piece: 'pot-a',
  sides: 16,
  clay: { u: 0.97, v: 0.5 },
  earth: { u: 0.86, v: 0.5, tone: 0.1 },
  wall: [[0, 0], [0.15, 0], [0.206, 0.3], [0.236, 0.304], [0.242, 0.382], [0.212, 0.386], [0.2, 0.33]],
  soil: 0.33,
  foot: 0.62,
} as const;

function part(outline: readonly (readonly [number, number])[], { u, v }: { readonly u: number; readonly v: number }, tone: (y: number) => number): THREE.BufferGeometry {
  const lathe = new THREE.LatheGeometry(outline.map(([x, y]) => new THREE.Vector2(x, y)), POT.sides), { count } = lathe.getAttribute('position'), uvs = new Float32Array(count * 2), tones = new Uint8Array(count * 4), positions = lathe.getAttribute('position');
  for (let i = 0; i < count; i++) {
    uvs.set([u, v], i * 2);
    tones.set([Math.round(tone(positions.getY(i)) * 255), 0, 0, 0], i * 4);
  }
  return lathe.setAttribute('uv', new THREE.BufferAttribute(uvs, 2)).setAttribute('color', new THREE.BufferAttribute(tones, 4, true));
}

export function potKit(): Kit {
  const { wall, clay, earth, soil, foot } = POT, high = Math.max(...wall.map(([, y]) => y)), inner = wall[wall.length - 1]?.[0] ?? 0;
  const shell = part(wall, clay, (y) => foot + (1 - foot) * y / high), top = part([[inner, soil], [0, soil]], earth, () => earth.tone);
  return new Map([[`${POT.piece}-near`, [{ material: 'wood', geometry: joined([shell, top]) }]]]);
}

function joined(parts: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const whole = new THREE.BufferGeometry(), index: number[] = [];
  let before = 0;
  for (const one of parts) {
    for (const corner of one.getIndex()?.array ?? []) index.push(corner + before);
    before += one.getAttribute('position').count;
  }
  for (const [name, wide] of [['position', 3], ['normal', 3], ['uv', 2]] as const) whole.setAttribute(name, new THREE.BufferAttribute(Float32Array.from(parts.flatMap((one) => [...one.getAttribute(name).array])), wide));
  whole.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from(parts.flatMap((one) => [...one.getAttribute('color').array])), 4, true));
  whole.setIndex(index).normalizeNormals();
  return whole;
}
