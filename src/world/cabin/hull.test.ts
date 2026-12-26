import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRROR_LAYER, REFLECTED_LAYER, UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { keepOut, letIn } from '../../render/layer-hold.ts';
import { RIDE_POSE } from '../../ride-pose.ts';
import { Bodywork, COWL, createCowl, createHull, createLining, HULL, hullShape, LINING } from './hull.ts';

test('the shadow of the car is a closed shape about as big as the car', () => {
  const { points, faces } = hullShape(), edges = new Map<string, number>();
  for (let i = 0; i < faces.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
    const key = [faces[i + a] ?? -1, faces[i + b] ?? -1].sort((p, q) => p - q).join('-');
    edges.set(key, (edges.get(key) ?? 0) + 1);
  }
  assert.ok([...edges.values()].every((count) => count === 2));
  assert.equal(points.length, HULL.sections.length * 18);
  const box = new THREE.Box3().setFromArray(points).getSize(new THREE.Vector3());
  assert.ok(box.x > 1.8 && box.x < 2.1 && box.y < 1.1 && box.z > 4.2 && box.z < 4.8, box.toArray().join(' '));
});

test('the shadow caster draws nothing itself', () => {
  const hull = createHull();
  assert.ok(hull.geometry.getAttribute('position').array.every((value) => value === 0));
  assert.ok(hull.castShadow && hull.customDepthMaterial);
  assert.equal(hull.layers.mask, 1 << MIRROR_LAYER);
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.depth.vertexShader, fragmentShader: THREE.ShaderLib.depth.fragmentShader };
  Reflect.apply(hull.customDepthMaterial?.onBeforeCompile ?? (() => undefined), hull.customDepthMaterial, [shader, null]);
  assert.match(shader.vertexShader, /vec3 transformed = aPlace;/);
});

test('the lining is dark, lies just behind the panels and faces the seats', () => {
  const lining = createLining(), place = lining.geometry.getAttribute('position'), index = lining.geometry.getIndex(), corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const, seat = new THREE.Vector3(0.3, 0.5, 0), face = new THREE.Triangle(), out = new THREE.Vector3();
  assert.ok(index && index.count > 60 && lining.renderOrder < 0 && !lining.castShadow);
  assert.equal(lining.layers.mask, 1 << MIRROR_LAYER);
  for (let i = 0; i < index.count; i += 3) {
    corners.forEach((corner, k) => corner.fromBufferAttribute(place, index.getX(i + k)));
    assert.ok(face.set(...corners).getNormal(out).dot(seat.clone().sub(corners[0])) > 0, `face ${i / 3} looks away`);
  }
  const { min, max } = new THREE.Box3().setFromBufferAttribute(new THREE.Float32BufferAttribute(place.array, 3));
  assert.ok(Math.abs(min.y - LINING.low) < 1e-6 && Math.abs(max.y - LINING.roof.high) < 1e-6 && Math.abs(max.x - LINING.roof.half) < 1e-6 && Math.abs(min.z - LINING.from) < 1e-6 && Math.abs(max.z - LINING.to) < 1e-6, `${min.toArray()} to ${max.toArray()}`);
});

test('the floor of the cabin stays above the road however deep the body goes down on its springs', () => {
  const dive = 0.12;
  assert.ok(LINING.low - RIDE_POSE.squat - LINING.to * Math.tan(dive) > 0.1);
});

test('the plate under the bonnet is dark, throws no shadow and faces the camera above the lid', () => {
  const cowl = createCowl(), { min, max } = new THREE.Box3().setFromObject(cowl), { normal, position } = cowl.geometry.attributes;
  assert.ok(normal && position && !cowl.castShadow && cowl.layers.mask === 1 << REFLECTED_LAYER);
  for (let i = 0; i < position.count; i++) assert.ok(normal.getZ(i) < -0.99);
  assert.ok(Math.abs(min.z - COWL.at) < 1e-6 && Math.abs(max.z - COWL.at) < 1e-6 && Math.abs(max.y - COWL.top) < 1e-6 && Math.abs(max.x - COWL.half) < 1e-6);
});

test('the bodywork goes and comes back exactly as it was, and the lamps stay on', () => {
  const car = new THREE.Group(), inside = new THREE.Group(), seat = new THREE.Mesh(), door = new THREE.Mesh(), glow = new THREE.Mesh(), lamp = new THREE.SpotLight(), body = new Bodywork();
  glow.layers.set(UNREFLECTED_LAYER);
  door.layers.enable(3);
  inside.add(seat);
  car.add(inside, door, glow, lamp);
  const masks = [seat, door, glow, lamp].map(({ layers }) => layers.mask);
  body.show(car, inside, false);
  body.show(car, inside, false);
  assert.deepEqual([seat, door, glow, lamp].map(({ layers }) => layers.mask), [masks[0], 0, masks[2], masks[3]]);
  assert.ok(lamp.visible && door.visible);
  body.show(car, inside, true);
  assert.deepEqual([seat, door, glow, lamp].map(({ layers }) => layers.mask), masks);
});

test('a body part that is still being prepared stays out of the cockpit view and is back outside', () => {
  const car = new THREE.Group(), inside = new THREE.Group(), door = new THREE.Mesh(), body = new Bodywork();
  car.add(inside, door);
  keepOut(door);
  body.show(car, inside, false);
  letIn(door);
  assert.equal(door.layers.mask, 0);
  body.show(car, inside, true);
  assert.equal(door.layers.mask, 1);
});
