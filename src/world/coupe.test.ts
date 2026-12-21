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

test('the four exported tread meshes meet the surface throughout a revolution under braking, steering and puncture', async () => {
  const { readFileSync } = await import('node:fs');
  const file = readFileSync('public/models/strada.glb');
  const end = file.readUInt32LE(12)+20;
  const doc = JSON.parse(file.toString('utf8',20,end));
  let wheels = 0;
  for (const node of doc.nodes) {
    if (!/^Wheel[FR][LR]$/.test(node.name)) continue;
    const hub = new T.Group(), spin = new T.Group();
    hub.add(spin);
    hub.position.fromArray(node.translation);
    const radius = hub.position.y;
    for (const child of node.children) {
      const part = doc.nodes[child];
      if (!part.name.endsWith('_Spin')) continue;
      for (const index of part.children) {
        const prim = doc.meshes[doc.nodes[index].mesh].primitives[0];
        if (doc.materials[prim.material].name !== 'Tyre') continue;
        const attr = doc.accessors[prim.attributes.POSITION];
        const view = doc.bufferViews[attr.bufferView];
        const start = file.byteOffset+end+8+(view.byteOffset??0)+(attr.byteOffset??0);
        const tyre = new T.Mesh(new T.BufferGeometry(),new T.MeshStandardMaterial());
        tyre.material.name = 'Tyre';
        tyre.geometry.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(file.buffer,start,attr.count*3),3));
        spin.add(tyre);
        const update = corner(new T.Group(),new T.Group(),hub,spin);
        const point = new T.Vector3();
        const tread = tyre.geometry.getAttribute('position');
        for (const flat of [0,0.035]) for (const slope of [-0.055,0,0.055]) for (let i=0;i<13;i++) {
          hub.position.y = radius-flat;
          hub.rotation.set(0,0.4,flat*1.7);
          spin.rotation.x = i*Math.PI*2/13;
          update(0.05,true,flat,slope,0);
          hub.updateMatrixWorld();
          let lowest = Infinity;
          for (let j=0;j<tread.count;j++) {
            point.fromBufferAttribute(tread,j).applyMatrix4(tyre.matrixWorld);
            lowest = Math.min(lowest,point.y-(point.x-hub.position.x)*slope);
          }
          assert.ok(Math.abs(lowest)<0.001, node.name+' contact '+lowest);
        }
        wheels++;
      }
    }
  }
  assert.equal(wheels,4);
});
