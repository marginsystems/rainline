import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as T from 'three';
import { corner } from './coupe.ts';

function axle(): T.Group {
  const asset = new T.Group();
  for (const name of ['Spring', 'Wishbone', 'Piston', 'Seats']) {
    const part = new T.Object3D();
    part.name = name;
    asset.add(part);
  }
  return asset;
}

test('the arm, the spring and the piston follow the hub and stop at the end of their travel', () => {
  const root = new T.Group(), hub = new T.Group();
  hub.position.set(0.84, 0.325, 1.32);
  const move = corner(root, axle(), hub), assembly = root.getObjectByName('Inboard suspension');
  assert.ok(assembly);
  const spring = assembly.getObjectByName('Spring'), arm = assembly.getObjectByName('Wishbone'), piston = assembly.getObjectByName('Piston');
  assert.ok(spring && arm && piston);
  assert.equal(assembly.scale.x, -1);
  move(0);
  assert.ok(assembly.position.equals(hub.position));
  assert.ok(Math.abs(spring.scale.y - 1) < 1e-9 && Math.abs(arm.rotation.z) < 1e-9);
  hub.position.y = 0.36;
  move(0.035);
  assert.equal(assembly.position.y, 0.36);
  assert.ok(spring.scale.y < 1 && arm.rotation.z < 0 && Math.abs(piston.position.y + 0.035) < 1e-9);
  const pressed = spring.scale.y;
  move(-0.035);
  assert.ok(spring.scale.y > 1 && arm.rotation.z > 0);
  move(0.4);
  const stopped = spring.scale.y;
  assert.ok(stopped < pressed);
  move(0.9);
  assert.equal(spring.scale.y, stopped);
});
