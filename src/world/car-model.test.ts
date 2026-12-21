import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DoubleSide, Mesh, Raycaster, Texture, Vector3, type Intersection } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CAR_LOOK, shouldTriggerBackfire } from './car-model.ts';
import { HATCH_MOTION } from './car-hatch.ts';
import { carbonSpoilerFinish, CARBON_SPOILER_MATERIAL } from './car-spoiler.ts';
import { EXHAUST_OUTLET_NAMES } from './exhaust-backfire.ts';

const glb = readFileSync(new URL('../../public/models/car.glb', import.meta.url));
const { nodes, scenes, meshes, materials }: {
  nodes: { name: string; children?: number[]; mesh?: number }[];
  scenes: { nodes: number[] }[];
  meshes: { primitives: { material: number }[] }[];
  materials: { name: string; emissiveTexture?: object; normalTexture?: object; pbrMetallicRoughness?: { baseColorTexture?: object; metallicRoughnessTexture?: object } }[];
} = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));

test('the shipped coupe provides both exhaust outlet markers', () => {
  const rootNames = scenes[0]?.nodes.map((index) => nodes[index]?.name);
  for (const name of EXHAUST_OUTLET_NAMES) assert.ok(rootNames?.includes(name), name);
});

test('the cargo liner stays on the body while the glass and high stop lamp travel with the hatch', () => {
  const hinge = nodes.find((node) => node.name === HATCH_MOTION.name);
  const lid = hinge?.children?.map((index) => nodes[index]).find((node) => node?.name === 'RearHatch');
  const body = nodes.find((node) => node.name === 'Body');
  assert.ok(lid?.mesh !== undefined && body?.mesh !== undefined);
  const lidMaterials = meshes[lid.mesh]?.primitives.map(({ material }) => materials[material]?.name) ?? [];
  const bodyMaterials = meshes[body.mesh]?.primitives.map(({ material }) => materials[material]?.name) ?? [];
  assert.ok(lidMaterials.includes('Glass') && lidMaterials.includes('BrakeLens'));
  assert.ok(bodyMaterials.includes('CargoCarpet') && !lidMaterials.includes('CargoCarpet'));
  for (const name of ['Taillight', 'BrakeLens']) {
    const lens = materials.find((material) => material.name === name);
    assert.ok(lens?.emissiveTexture && lens.normalTexture, name);
  }
});

test('the open hatch exposes the recessed carpeted cargo floor', async () => {
  const loader = new GLTFLoader().register(() => ({ name: 'GeometryTest', loadTexture: async () => new Texture() }));
  const { scene } = await loader.parseAsync(Uint8Array.from(glb).buffer, '');
  const hatch = scene.getObjectByName(HATCH_MOTION.name);
  assert.ok(hatch);
  hatch.rotation.x = HATCH_MOTION.openRadians;
  scene.traverse((part) => {
    if (part instanceof Mesh && !Array.isArray(part.material)) part.material.side = DoubleSide;
  });
  scene.updateMatrixWorld(true);
  for (const [x, z] of [[0, -1.5], [0.25, -1.65], [-0.25, -1.65], [0, -1.92]] as const) {
    const ray = new Raycaster(new Vector3(x, 1.5, z), new Vector3(0, -1, 0));
    const first = ray.intersectObject(scene)[0];
    assert.ok(first?.object instanceof Mesh && !Array.isArray(first.object.material));
    assert.equal(first.object.material.name, 'CargoCarpet');
    assert.ok(Math.abs(first.point.y - 0.535) < 0.01);
  }
});

test('both hood strips behind the pop-up lamps expose smooth paint above the wheel arches', async () => {
  const loader = new GLTFLoader().register(() => ({ name: 'GeometryTest', loadTexture: async () => new Texture() }));
  const { scene } = await loader.parseAsync(Uint8Array.from(glb).buffer, '');
  const body = scene.getObjectByName('Body');
  assert.ok(body);
  body.traverse((part) => {
    if (part instanceof Mesh && !Array.isArray(part.material)) part.material.side = DoubleSide;
  });
  scene.updateMatrixWorld(true);
  const hoodPatch = { lateral: [0.45, 0.53, 0.57, 0.69], forward: [1.25, 1.27, 1.3, 1.46, 1.49], minimumUp: 0.95 };
  const down = new Vector3(0, -1, 0);
  for (const side of [-1, 1]) {
    for (const x of hoodPatch.lateral) {
      for (const z of hoodPatch.forward) {
        const location = `hood at ${side * x}, ${z}`;
        const ray = new Raycaster(new Vector3(side * x, 1.5, z), down);
        const first: Intersection | undefined = ray.intersectObject(body)[0];
        assert.ok(first?.object instanceof Mesh && !Array.isArray(first.object.material), location);
        assert.equal(first.object.material.name, 'Paint', location);
        assert.ok(first.face && first.face.normal.y >= hoodPatch.minimumUp, location);
      }
    }
  }
});

test('the spoiler swaps finish inside the hinge and the two rear inserts have distinct optics', async () => {
  const amber = materials.find(({ name }) => name === 'RearIndicator');
  const reverse = materials.find(({ name }) => name === 'ReverseLight');
  assert.ok(amber?.pbrMetallicRoughness?.baseColorTexture && reverse?.pbrMetallicRoughness?.baseColorTexture);
  assert.ok(amber.normalTexture && reverse.normalTexture && reverse.emissiveTexture);
  assert.notDeepEqual(amber.normalTexture, reverse.normalTexture);

  const loader = new GLTFLoader().register(() => ({ name: 'GeometryTest', loadTexture: async () => new Texture() }));
  const { scene } = await loader.parseAsync(Uint8Array.from(glb).buffer, '');
  const hatch = scene.getObjectByName(HATCH_MOTION.name);
  const blade = hatch?.getObjectsByProperty('type', 'Mesh').find((node) => node instanceof Mesh && node.material.name === CARBON_SPOILER_MATERIAL);
  assert.ok(hatch && blade instanceof Mesh && !Array.isArray(blade.material));
  assert.ok(blade.geometry.getAttribute('uv'));
  const carbon = blade.material;
  const painted = scene.getObjectsByProperty('type', 'Mesh').find((node) => node instanceof Mesh && node.material.name === 'Paint');
  assert.ok(painted instanceof Mesh && !Array.isArray(painted.material));

  const setFinish = carbonSpoilerFinish(hatch, painted.material);
  assert.equal(blade.material, painted.material);
  setFinish(true);
  assert.equal(blade.material, carbon);
  setFinish(false);
  assert.equal(blade.material, painted.material);
});

test('shouldTriggerBackfire fires on high-speed throttle upshifts and high-RPM throttle lifts only', () => {
  assert.equal(shouldTriggerBackfire(2, 1, 0.9, 0.9, 0.8, CAR_LOOK.backfireMinSpeed + 6), true);
  assert.equal(shouldTriggerBackfire(2, 1, 0.2, 0.2, 0.8, CAR_LOOK.backfireMinSpeed + 6), false);
  assert.equal(shouldTriggerBackfire(2, 1, 0.9, 0.9, 0.8, CAR_LOOK.backfireMinSpeed - 2), false);
  assert.equal(shouldTriggerBackfire(3, 3, 0.05, 0.9, CAR_LOOK.backfireLiftRpm + 0.1, CAR_LOOK.backfireMinSpeed + 8), true);
  assert.equal(shouldTriggerBackfire(3, 3, 0.05, 0.9, CAR_LOOK.backfireLiftRpm - 0.2, CAR_LOOK.backfireMinSpeed + 8), false);
  assert.equal(shouldTriggerBackfire(3, 3, 0.8, 0.8, 0.9, CAR_LOOK.backfireMinSpeed + 8), false);
});

test('the coupe ships a complete surface set for every finish', () => {
  for (const material of materials) {
    assert.ok(material.pbrMetallicRoughness?.baseColorTexture, material.name);
    assert.ok(material.normalTexture, material.name);
    assert.ok(material.pbrMetallicRoughness.metallicRoughnessTexture, material.name);
  }
});
