import * as THREE from 'three';

export const COLOURS = {
  seed: 3629, share: 0.42, scale: [0.82, 1], size: [1.31, 1.43], point: 0.45,
  columns: 24, rows: 28, fold: 0.039, waves: 3.5, ripple: 1.8, flex: 0.7,
  seam: 0.06, tuck: 0.08, stripe: 0.09, centre: 0.435, rays: 8, disc: 0.13, sun: 0.27,
  palettes: [
    { field: 0xb32f16, border: 0xf5a53a, emblem: 0xffecc1 },
    { field: 0x105965, border: 0xf8d388, emblem: 0xffae30 },
  ],
} as const;

export function balconyColours(palette: typeof COLOURS.palettes[number], phase: number): THREE.BufferGeometry {
  const { size: [width, height], point, columns, rows, fold, waves, ripple, flex, stripe, centre, rays, disc, sun, seam, tuck } = COLOURS;
  const cloth = new THREE.PlaneGeometry(width, height, columns, rows);
  const position = cloth.getAttribute('position'), uv = cloth.getAttribute('uv'), dye = new Float32Array(position.count * 3), wind = new Float32Array(position.count * 2);
  const field = new THREE.Color(palette.field), border = new THREE.Color(palette.border), emblem = new THREE.Color(palette.emblem);
  for (let i = 0; i < position.count; i++) {
    const u = uv.getX(i), down = 1 - uv.getY(i), x = u - 0.5, y = down - centre;
    const angle = Math.atan2(y, x), radius = Math.hypot(x, y), ray = Math.cos(rays * angle);
    const edge = Math.min(u, 1 - u, 1 - down);
    const thread = edge < stripe ? border : radius < disc ? emblem : radius < disc + (sun - disc) * (1 + ray) / 2 ? border : field;
    thread.toArray(dye, i * 3);
    const crease = fold * (1 + Math.sin(u * waves * Math.PI * 2 + down * ripple)) * down;
    position.setXYZ(i, x * width, -height * down - point * (1 - Math.abs(x * 2)) * down ** 3, crease - tuck * Math.max(0, 1 - down / seam));
    uv.setY(i, down);
    wind.set([phase, flex], i * 2);
  }
  cloth.setAttribute('color', new THREE.BufferAttribute(dye, 3));
  cloth.setAttribute('aLinen', new THREE.BufferAttribute(wind, 2));
  cloth.computeVertexNormals();
  return cloth;
}
