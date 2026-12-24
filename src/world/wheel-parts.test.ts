import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { barrelShape, caliperShape, shapeWheels, WHEEL_PARTS } from './wheel-parts.ts';

const WHEEL = { front: { half: 0.137, rim: 0.277 }, rear: { half: 0.18, rim: 0.299 }, rotor: { radius: 0.212, across: [0.018, 0.045] }, lip: 0.258 } as const;

function facesOut(shape: THREE.BufferGeometry): void {
  const place = shape.getAttribute('position'), way = shape.getAttribute('normal'), index = shape.getIndex(), [a, b, c, out] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  assert.ok(index && index.count > 0);
  for (let i = 0; i < way.count; i++) assert.ok(Math.abs(out.fromBufferAttribute(way, i).length() - 1) < 1e-4, `${i}`);
  for (let i = 0; i < index.count; i += 3) {
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    out.set(0, 0, 0);
    for (const corner of corners) out.add(b.fromBufferAttribute(way, corner));
    [a, b, c].forEach((point, k) => point.fromBufferAttribute(place, corners[k] ?? 0));
    assert.ok(b.sub(a).cross(c.sub(a)).dot(out) > 0, `${i}`);
  }
}

test('caliper and barrel show their front to the outside on both sides of the car', () => {
  for (const side of [-1, 1]) for (const shape of [caliperShape(side), barrelShape(side, WHEEL.rear.half, WHEEL.rear.rim)]) facesOut(shape);
});

test('the caliper hugs the brake disc, turns with it, and touches neither barrel nor spokes', () => {
  const { section, proud } = WHEEL_PARTS.caliper, across = section.map(([x]) => x), radii = section.map(([, radius]) => radius), least = Math.min(...WHEEL_PARTS.barrel.section.map(([, radius]) => radius));
  assert.ok(Math.min(...across) < WHEEL.rotor.across[0] && Math.max(...across) > WHEEL.rotor.across[1] && Math.max(...radii) > WHEEL.rotor.radius);
  for (const { rim, half } of [WHEEL.front, WHEEL.rear]) assert.ok(Math.max(...radii) < least * rim - 0.005 && Math.max(...across) + proud < half * 0.7);
  const place = caliperShape(1).getAttribute('position');
  for (let i = 0; i < place.count; i++) assert.ok(place.getX(i) > 0 && place.getZ(i) < -0.1, `${i}`);
});

test('the barrel reaches the tyre at both ends and closes the slit behind the lip, and is darkest where it is deepest', () => {
  const { section } = WHEEL_PARTS.barrel, outer = section[1], well = section.reduce((dark, point) => (point[2] < dark[2] ? point : dark));
  for (const { half, rim } of [WHEEL.front, WHEEL.rear]) {
    const shape = barrelShape(1, half, rim);
    shape.computeBoundingBox();
    const { min, max } = shape.boundingBox ?? new THREE.Box3();
    assert.ok(max.x < half && min.x > -half && max.y < rim && max.y > rim - 0.001);
    assert.ok(outer[0] * half > half * 0.9 && outer[1] * WHEEL.rear.rim > WHEEL.lip);
  }
  assert.ok(well[0] < 0 && well[2] < 0.4 && section[0][2] === 1);
});

test('all four wheels get the new parts, two shapes for each side, and a model without wheels is left alone', () => {
  const car = new THREE.Group(), paint = (name: string): THREE.Material => Object.assign(new THREE.MeshPhysicalMaterial(), { name }), boxes = new Map<string, THREE.Mesh>();
  for (const [name, x, { half, rim }] of [['WheelFL', -0.9, WHEEL.front], ['WheelFR', 0.9, WHEEL.front], ['WheelRL', -0.93, WHEEL.rear], ['WheelRR', 0.93, WHEEL.rear]] as const) {
    const wheel = new THREE.Group(), spin = new THREE.Group();
    wheel.name = name;
    wheel.position.x = x;
    spin.name = `${name}_Spin`;
    for (const [part, material, wide, tall, parent] of [['Caliper', 'Caliper', 0.07, 0.2, wheel], ['Rim', 'Rim', half * 1.8, rim * 2, spin], ['Forging', 'Rim', half, rim * 2, spin], ['Tyre', 'Tyre', half * 2, 0.72, spin], ['Trim.001', 'Trim', 0.002, 0.38, spin]] as const) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(wide, tall, tall), paint(material));
      mesh.name = part;
      parent.add(mesh);
      boxes.set(`${name} ${part}`, mesh);
    }
    car.add(wheel.add(spin));
  }
  const trim = new THREE.Mesh(new THREE.BoxGeometry(), paint('Trim'));
  car.add(trim);
  const spokes = boxes.get('WheelRR Forging')?.geometry, before = new THREE.Group().add(new THREE.Mesh(spokes));
  shapeWheels(car);
  assert.equal(boxes.get('WheelRR Forging')?.geometry, spokes);
  assert.ok(trim.parent === car && [...boxes].every(([name, { parent }]) => (parent === null) === name.includes('Trim')), 'only the loose dots on the brake discs go, their holes are drawn on the disc');
  assert.equal(boxes.get('WheelFL Caliper')?.geometry, boxes.get('WheelRL Caliper')?.geometry);
  assert.notEqual(boxes.get('WheelFL Caliper')?.geometry, boxes.get('WheelFR Caliper')?.geometry);
  assert.equal(new Set([...boxes].filter(([name]) => name.endsWith(' Rim')).map(([, { geometry }]) => geometry)).size, 4);
  for (const [name, { geometry }] of boxes) if (/Rim|Caliper/.test(name)) assert.ok(geometry.hasAttribute('_ao') && !(geometry instanceof THREE.BoxGeometry), name);
  shapeWheels(before);
  assert.equal(before.children.length, 1);
});
