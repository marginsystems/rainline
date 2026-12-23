import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { LIVERY_IDS } from './car-livery.ts';
import { CAR_PAINTS, paintById } from './car-model.ts';
import { EXHAUST_OUTLET_NAMES } from './exhaust-backfire.ts';
import { venueInfo } from './venue.ts';

const glb = readFileSync(new URL('../../public/models/strada.glb', import.meta.url));
const { nodes, scenes, materials }: {
  nodes: { name: string; children?: number[]; translation?: number[] }[];
  scenes: { nodes: number[] }[];
  meshes: { primitives: { material: number }[] }[];
  materials: { name: string; emissiveTexture?: object; normalTexture?: object; pbrMetallicRoughness?: { baseColorTexture?: object; metallicRoughnessTexture?: object } }[];
} = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));

test('the shipped widebody provides both exhaust outlet markers', () => {
  const rootNames = scenes[0]?.nodes.map((index) => nodes[index]?.name);
  for (const name of EXHAUST_OUTLET_NAMES) assert.ok(rootNames?.includes(name), name);
});

test('the Strada has independent wheel pivots, a wider rear track and larger rears', () => {
  const pivots = ['WheelFL', 'WheelFR', 'WheelRL', 'WheelRR'].map(name => {
    const pivot = nodes.find(node => node.name === name);
    assert.ok(pivot?.children?.some(i => nodes[i]?.name === name + '_Spin'));
    assert.ok(pivot?.translation);
    return pivot.translation;
  });
  const [front, rear] = [pivots[1], pivots[3]];
  assert.ok(front && rear);
  assert.ok(Number(rear[0]) > Number(front[0]));
  assert.ok(Number(rear[1]) > Number(front[1]));
  assert.ok(Math.abs(Number(front[2]) - Number(rear[2]) - 2.65) < 0.001);
  assert.ok(materials.some(m => m.name === 'Glass'));
  assert.equal(nodes.some(node => node.name === 'HatchPivot'), false);
});

test('the widebody ships a complete surface set for every finish', () => {
  for (const material of materials) {
    assert.ok(material.pbrMetallicRoughness?.baseColorTexture, material.name);
    assert.ok(material.normalTexture, material.name);
    assert.ok(material.pbrMetallicRoughness.metallicRoughnessTexture, material.name);
  }
});

test('the widebody retains the credited donor, intact hood, four rim sets and a glazed V10', () => {
  const doc = JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)));
  assert.match(doc.asset.copyright,/SDC PERFORMANCE/);
  assert.match(doc.asset.copyright,/creativecommons.org\/licenses\/by\/4.0/);
  assert.ok(nodes.some(n => n.name === 'Powertrain'));
  assert.ok(nodes.some(n => n.name === 'HoodSkin'));
  assert.ok(materials.some(m => m.name === 'EngineGlass'));
  for (const wheel of nodes.filter(n => n.name.endsWith('_Spin'))) {
    assert.ok(wheel.children?.some(i => nodes[i]?.name.startsWith('Forging')));
  }
  for (const outlet of nodes.filter(n => n.name.startsWith('Exhaust'))) {
    assert.ok(outlet.translation && Math.abs(Number(outlet.translation[0]))<0.12 && Number(outlet.translation[2]) < -2);
  }
});

test('the Strada tapers between the axles and keeps the glass deck above the V10', () => {
  const end = 20 + glb.readUInt32LE(12);
  const doc = JSON.parse(glb.toString('utf8', 20, end));
  let waist = 0, haunch = 0, glassBottom = Infinity, glassRear = 0;
  for (const mesh of doc.meshes) for (const primitive of mesh.primitives) {
    const finish = materials[primitive.material]?.name;
    if (finish !== 'Paint' && finish !== 'EngineGlass') continue;
    const points = doc.accessors[primitive.attributes.POSITION];
    if (finish === 'EngineGlass') {
      glassBottom = Math.min(glassBottom, points.min[1]);
      glassRear = Math.min(glassRear, points.min[2]);
      continue;
    }
    const view = doc.bufferViews[points.bufferView];
    const start = end + 8 + (view.byteOffset ?? 0) + (points.byteOffset ?? 0);
    for (let i = 0; i < points.count; i++) {
      const offset = start + i * (view.byteStride ?? 12);
      const width = Math.abs(glb.readFloatLE(offset));
      const height = glb.readFloatLE(offset + 4);
      const z = glb.readFloatLE(offset + 8);
      if (height < 0.26 || height > 0.75) continue;
      if (Math.abs(z) < 0.09) waist = Math.max(waist, width);
      if (Math.abs(z + 1.325) < 0.09) haunch = Math.max(haunch, width);
    }
  }
  assert.ok(waist > 0.89 && haunch - waist > 0.13);
  assert.ok(Math.abs(glassBottom - 0.9223) < 0.001);
  assert.ok(Math.abs(glassRear + 1.7431) < 0.001);
});

const doc: {
  nodes: { name: string; mesh?: number; translation?: number[] }[];
  meshes: { primitives: { material: number; attributes: Record<string, number> }[] }[];
  materials: { name: string }[];
  accessors: { min: number[]; max: number[] }[];
} = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));

const binary: { accessors: { bufferView: number; byteOffset?: number; count: number }[]; bufferViews: { byteOffset?: number }[] } = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));

const REAR = { clearance: 0.115, tipDiameter: [0.095, 0.11], boreDepth: 0.15, tail: -2.2, splitter: { behind: -1.88, under: 0.23, least: 0.175, half: 0.74, step: 0.03 } } as const;

function rearPart(name: string) {
  const primitive = doc.meshes[doc.nodes.find((node) => node.name === name)?.mesh ?? -1]?.primitives[0];
  assert.ok(primitive, name);
  const bounds = doc.accessors[primitive.attributes['POSITION'] ?? -1];
  assert.ok(bounds, name);
  const [minX = 0, minY = 0, minZ = 0] = bounds.min, [maxX = 0, maxY = 0, maxZ = 0] = bounds.max;
  return { primitive, minX, minY, minZ, maxX, maxY, maxZ };
}

function rearVertices(name: string): [number, number, number][] {
  const { primitive } = rearPart(name), accessor = binary.accessors[primitive.attributes['POSITION'] ?? -1], view = binary.bufferViews[accessor?.bufferView ?? -1];
  assert.ok(accessor && view, name);
  const start = 28 + glb.readUInt32LE(12) + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  return Array.from({ length: accessor.count }, (_, i) => [glb.readFloatLE(start + i * 12), glb.readFloatLE(start + i * 12 + 4), glb.readFloatLE(start + i * 12 + 8)]);
}

test('the rear end carries its lamps, tips, housing and diffuser as separate shaded parts', () => {
  const finishes: Readonly<Record<string, string>> = {
    TailPipes: 'TipMetal', TipHousing: 'TipHousing', TipVoids: 'Soot', TailFrame: 'Bumper', Diffuser: 'Undertray', TailBlades: 'Slat', TailVoids: 'PanelGap',
    TailShell: 'Shell', TailLip: 'Bumper', TailCores: 'TailCore', BrakeLights: 'BrakeLens', LampPods: 'LampHousing',
  };
  for (const [name, finish] of Object.entries(finishes)) {
    const { primitive } = rearPart(name);
    assert.equal(doc.materials[primitive.material]?.name, finish, name);
    assert.ok('_AO' in primitive.attributes, name);
  }
});

test('the car has no number plate, plate lamp or lettering for one', () => {
  for (const { name } of [...doc.nodes, ...doc.materials]) assert.doesNotMatch(name, /plate|^RL\b/i);
});

test('two round tips sit side by side inside the centred housing, with a deep bore', () => {
  const pipes = rearPart('TailPipes'), housing = rearPart('TipHousing'), voids = rearPart('TipVoids');
  const outlet = doc.nodes.find(({ name }) => name === 'ExhaustR')?.translation;
  assert.ok(outlet);
  const [x = 0, y = 0, z = 0] = outlet;
  const mirror = doc.nodes.find(({ name }) => name === 'ExhaustL')?.translation;
  assert.deepEqual(mirror, [-x, y, z]);
  const [least, most] = REAR.tipDiameter;
  const across = (pipes.maxX - x) * 2;
  assert.ok(across > least && across < most, `${across}`);
  assert.ok(housing.minX < pipes.minX && housing.maxX > pipes.maxX && housing.minY < pipes.minY && housing.maxY > pipes.maxY);
  assert.ok(pipes.minZ > housing.minZ && Math.abs(pipes.minZ - z) < 0.002);
  assert.ok(voids.maxZ - z > REAR.boreDepth);
});

test('the diffuser kicks up to the bumper and clears the road', () => {
  const tray = rearPart('Diffuser'), frame = rearPart('TailFrame');
  for (const part of [tray, frame]) {
    assert.ok(part.minY > REAR.clearance);
    assert.ok(part.minZ > REAR.tail);
  }
  assert.ok(tray.maxY - tray.minY > 0.15);
});

test('nothing hangs loose under the bumper: the fins end on a splitter that reaches both bumper corners', () => {
  assert.equal(doc.nodes.some(({ name }) => name === 'TowHook'), false);
  const blade = rearVertices('Diffuser').filter(([, y, z]) => z < REAR.splitter.behind && y < REAR.splitter.under);
  assert.ok(Math.min(...blade.map(([, y]) => y)) > REAR.splitter.least);
  for (let x = -REAR.splitter.half; x <= REAR.splitter.half; x += REAR.splitter.step) assert.ok(blade.some((point) => Math.abs(point[0] - x) < REAR.splitter.step), `${x}`);
});

test('every paint has its own id and name, and Mirage Coast opens in a wrap', () => {
  assert.equal(new Set(CAR_PAINTS.map(({ id }) => id)).size, CAR_PAINTS.length);
  assert.equal(new Set(CAR_PAINTS.map(({ name }) => name)).size, CAR_PAINTS.length);
  assert.ok(paintById(venueInfo('mirage').paint ?? null).livery);
  assert.ok(LIVERY_IDS.every((id) => CAR_PAINTS.some(({ livery }) => livery === id)));
});
