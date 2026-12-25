import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { bareModel } from '../../../test/bare-model.ts';
import { createMirageUniforms } from './finish.ts';
import { dressHelicopter, HELICOPTER_MODEL } from './helicopter-model.ts';

const model = await bareModel(`public/${HELICOPTER_MODEL.url}`);

function clothes(root: THREE.Object3D): Map<string, Set<THREE.Material>> {
  const worn = new Map<string, Set<THREE.Material>>();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const material: unknown = object.material;
    assert.ok(material instanceof THREE.MeshStandardMaterial, object.name);
    worn.set(material.name, (worn.get(material.name) ?? new Set<THREE.Material>()).add(material));
  });
  return worn;
}

test('the helicopter wears one finished material of each kind and leaves the loaded ones alone', () => {
  const { hull } = dressHelicopter(model, createMirageUniforms()), worn = clothes(hull), loaded = clothes(model);
  assert.deepEqual([...worn.keys()].toSorted(), ['Glass', 'Lit', 'Skin', 'Works']);
  for (const [kind, materials] of worn) {
    assert.equal(materials.size, 1, kind);
    for (const material of materials) assert.ok(!loaded.get(kind)?.has(material), kind);
  }
});

test('its painted skin has a clear coat and only its glass casts no shadow', () => {
  const { hull } = dressHelicopter(model, createMirageUniforms());
  for (const material of clothes(hull).get('Skin') ?? []) assert.ok(material instanceof THREE.MeshPhysicalMaterial && material.clearcoat > 0.5);
  hull.traverse((object) => {
    if (object instanceof THREE.Mesh) assert.equal(object.castShadow, object.material.name !== 'Glass', object.name);
  });
});

test('the turning parts stand on their pivots and the blades themselves are left to the blur', () => {
  const { hull, rotor, fan, camera, lamp } = dressHelicopter(model, createMirageUniforms());
  assert.ok(rotor.position.y > 1.5 && Math.abs(rotor.position.x) < 0.01);
  assert.ok(fan.position.z < -6 && camera.position.y < -0.8 && camera.position.z > 1.5 && lamp.position.y < -0.8);
  for (const name of HELICOPTER_MODEL.drawnByBlur) assert.equal(hull.getObjectByName(name)?.visible, false, name);
});

test('the air of the day lies on all of it, and none of it at night', () => {
  const { hull } = dressHelicopter(model, createMirageUniforms()), { colour, haze } = HELICOPTER_MODEL.dayAir;
  assert.ok(colour > 0.6 && colour < 1 && haze > 0 && haze < 0.4);
  for (const materials of clothes(hull).values()) for (const material of materials) {
    const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    Reflect.apply(material.onBeforeCompile, material, [shader, null]);
    assert.equal(shader.fragmentShader.split('* (1.0 - uTurn));').length, 2, material.name);
  }
});

test('its lamps are brighter at night, and a model without its parts is refused', () => {
  const { hull, setNight } = dressHelicopter(model, createMirageUniforms()), glow = (): number[] => [...clothes(hull).get('Lit') ?? []].map((material) => (material instanceof THREE.MeshStandardMaterial ? material.emissiveIntensity : 0));
  setNight(0);
  const [day = 0] = glow();
  setNight(1);
  assert.ok((glow()[0] ?? 0) > day * 2);
  assert.throws(() => dressHelicopter(new THREE.Group(), createMirageUniforms()), /no part/);
});
