import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as T from 'three';
import { corner } from './coupe.ts';

test('only the contact patch flexes under load, and droop restores the tyre', () => {
  const hub = new T.Group(), spin = new T.Group();
  hub.position.set(0.84,0.325,1.32);
  const tyre = new T.Mesh(new T.BufferGeometry(),new T.MeshStandardMaterial());
  tyre.material.name = 'Tyre';
  tyre.geometry.setAttribute('position',new T.Float32BufferAttribute([0.1,-0.325,0,0.1,0.325,0],3));
  spin.add(tyre);
  const update = corner(new T.Group(),new T.Group(),hub,spin);
  update(0.05,true);
  const points = tyre.geometry.getAttribute('position');
  assert.ok(Math.abs(points.getY(0)+hub.position.y)<0.00001);
  assert.ok(points.getX(0)>0.1 && points.getX(0)<0.103);
  assert.ok(Math.abs(points.getY(1)-0.325)<0.00001);
  spin.rotation.x = Math.PI;
  hub.position.y = 0.325;
  update(0,true);
  assert.ok(points.getX(0)<points.getX(1));
  update(0,false);
  assert.equal(points.getX(0),points.getX(1));
});
