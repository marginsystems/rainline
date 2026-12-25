import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { deckHeight, MIRAGE_COAST, SPAN, STATION } from '../../../sim/mirage/course.ts';
import { buildTrack, sampleAt } from '../../../sim/track.ts';
import { HOLDS_SHAPE } from '../../render/pixel-motion.ts';
import { BRIDGE_LOOK, buildBridge, ropeWire } from './bridge.ts';
import { BRIDGE, BRIDGE_SKINS, bridgePlace, bridgeRail, cableHeight, planBridge, planHangers } from './bridge-plan.ts';
import { createMirageUniforms } from './finish.ts';
import { LAND } from './ground-plan.ts';
import { LAUNCH_SITE } from './launch-site.ts';
import { PROBES } from './probes.ts';
import { SKIN } from './steel-skin.ts';
import { Steelwork } from './steelwork.ts';

const track = buildTrack(MIRAGE_COAST), HEADROOM = 7.5;

test('the bridge stands on the road it carries', () => {
  const place = bridgePlace(track);
  for (const station of [STATION.rampFrom, 1500, STATION.shoreFrom]) {
    const at = sampleAt(track, station), spot = new THREE.Vector3(3, 0, at.s).applyMatrix4(place);
    assert.ok(Math.hypot(spot.x - at.x - at.nx * 3, spot.z - at.z - at.nz * 3) < 0.05, `${station}`);
  }
});

test('no steel or concrete reaches into the space the car drives and jumps through', () => {
  const plan = planBridge(track), corner = new THREE.Vector3();
  for (const work of [plan.steel, plan.under, plan.concrete, plan.foundations, plan.footings]) {
    const position = work.geometry(new THREE.Matrix4()).getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      corner.fromBufferAttribute(position, i);
      if (corner.z < STATION.rampFrom - 4 || corner.z > STATION.shoreFrom || Math.abs(corner.x) > bridgeRail(track, corner.z) - 0.02) continue;
      const rise = corner.y - deckHeight(corner.z);
      assert.ok(rise < (corner.z < STATION.spanFrom ? 0.95 : 0.12) || rise > HEADROOM, `${corner.x.toFixed(1)} ${rise.toFixed(2)} ${corner.z.toFixed(1)}`);
    }
  }
});

test('the cable blocks stand in the sea on wide feet', () => {
  const plan = planBridge(track), { anchor, anchors } = BRIDGE, boxOf = (work: Steelwork): THREE.Box3 => new THREE.Box3().setFromBufferAttribute(work.geometry(new THREE.Matrix4()).getAttribute('position') as THREE.BufferAttribute);
  const feet = boxOf(plan.footings), sides = anchor.size[0] / 2 + anchor.lateral;
  assert.ok(feet.min.y < LAND.seaLevel - 2 && cableHeight(anchors[0]) - anchor.tall < LAND.seaLevel - 2, 'both reach well below the water');
  assert.ok(feet.max.y > LAND.seaLevel + 1 && feet.max.y < LAND.seaLevel + 2, 'the feet show above the waves');
  assert.ok(feet.max.x > sides + 2 && feet.min.x < -sides - 2 && feet.min.z < anchors[0] - anchor.size[1] * 0.64 && feet.max.z > anchors[1] + anchor.size[1] * 0.64);
});

test('the main cables run over both towers and stay above the railing between them', () => {
  const [near, far] = BRIDGE.towers;
  for (const tower of BRIDGE.towers) {
    assert.ok(Math.abs(cableHeight(tower) - SPAN.height - BRIDGE.tower.top - BRIDGE.cable.saddle) < 1e-9);
    assert.ok(Math.abs(cableHeight(tower - 0.01) - cableHeight(tower + 0.01)) < 0.05);
  }
  for (let station: number = near; station <= far; station += 1) assert.ok(cableHeight(station) - deckHeight(station) > 1.5, `${station}`);
});

test('every rope hangs straight down from the cable to the floor beams, one on each side', () => {
  const hangers = planHangers();
  assert.ok(hangers.length > 60 && hangers.length % 2 === 0);
  for (const { station, low, high } of hangers) assert.ok(high === cableHeight(station) && low < deckHeight(station) && high > low);
});

test('a steel member is a closed box that faces outward', () => {
  const work = new Steelwork(), middle = new THREE.Vector3(1, 2, 3), corner = new THREE.Vector3(), normal = new THREE.Vector3();
  work.member([1, 0, 3], [1, 4, 3], { wide: 0.8, deep: [1, 0.5] });
  const geometry = work.geometry(new THREE.Matrix4()), position = geometry.getAttribute('position'), normals = geometry.getAttribute('normal'), index = geometry.getIndex();
  assert.ok(index && index.count === 36);
  for (let i = 0; i < position.count; i++) assert.ok(corner.fromBufferAttribute(position, i).sub(middle).dot(normal.fromBufferAttribute(normals, i)) > 0);
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(position, index.getX(i + k)));
    assert.ok(a && b && c);
    assert.ok(b.sub(a).cross(c.sub(a)).dot(normal.fromBufferAttribute(normals, index.getX(i))) > 0);
  }
});

test('every face of a steel member knows how long the member is and which plate work it wears', () => {
  const work = new Steelwork();
  work.member([0, 0, 0], [0, 6, 0], { wide: 0.4, deep: 0.6, metres: 2, skins: [SKIN.plate, SKIN.cover, SKIN.laced] });
  const geometry = work.geometry(new THREE.Matrix4()), normals = geometry.getAttribute('normal'), members = geometry.getAttribute('aMember'), worn = new Map([['-1 0 0', SKIN.plate], ['1 0 0', SKIN.plate], ['0 0 1', SKIN.cover], ['0 0 -1', SKIN.laced]]);
  for (let i = 0; i < members.count; i++) {
    const way = [normals.getX(i), normals.getY(i), normals.getZ(i)].map((value) => Math.round(value) + 0).join(' ');
    assert.equal(members.getY(i), worn.get(way) ?? SKIN.plain, way);
    assert.equal(members.getX(i), worn.has(way) ? 6 : 0);
  }
});

test('the steel that passes close under a jumping car is solid and the lacing sits behind it', () => {
  const near: readonly number[] = [...BRIDGE_SKINS.beam, ...BRIDGE_SKINS.fall, BRIDGE_SKINS.chord[0], BRIDGE_SKINS.chord[1], BRIDGE_SKINS.post[0]];
  assert.ok(!near.includes(SKIN.laced), 'open lattice turns into a see-through ribbon at speed');
  assert.ok([...BRIDGE_SKINS.tie, ...BRIDGE_SKINS.post].includes(SKIN.laced));
});

test('the ropes keep their shape in the blur, hide nothing behind them and are drawn over the launch', () => {
  const wire = ropeWire(createMirageUniforms());
  for (const [name, value] of Object.entries(HOLDS_SHAPE)) assert.equal(Reflect.get(wire, name), value, name);
  assert.equal(wire.depthWrite, false);
  assert.ok(BRIDGE_LOOK.hanger.sides > 4 && BRIDGE_LOOK.hanger.order < 0);
  assert.ok(Object.values(LAUNCH_SITE.order).every((order) => order < BRIDGE_LOOK.hanger.order));
});

const shaderOf = (material: THREE.Material): { readonly uniforms: Readonly<Record<string, THREE.IUniform>>; readonly fragmentShader: string } => {
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  return shader;
};
const fragmentOf = (material: THREE.Material): string => shaderOf(material).fragmentShader;

function storedLight(material: THREE.Material): boolean {
  const { uniforms, fragmentShader: text } = shaderOf(material), at = text.lastIndexOf('probeLight('), kind: unknown = uniforms.uKind?.value;
  return at > 0 && (kind === undefined || new RegExp(`uKind == ${String(kind)}\\b`).test(text.slice(text.lastIndexOf('if (uKind', at), text.lastIndexOf(') {', at))));
}

test('ropes and lamps above the deck take the light of the open sky, not the light stored under the deck', () => {
  const stored = LAND.seaLevel + PROBES.lift, above: string[] = [], below: string[] = [];
  for (const { station, low } of planHangers()) assert.ok(low > stored + 3 && deckHeight(station) > stored + 3, `${station}`);
  buildBridge(track, createMirageUniforms()).group.traverse((object) => {
    if (object instanceof THREE.Mesh && object.material instanceof THREE.MeshStandardMaterial) (storedLight(object.material) ? below : above).push(object.material.name);
  });
  assert.ok(above.includes('bridge-hanger') && above.includes('bridge-rope'));
  assert.deepEqual(below, [BRIDGE_LOOK.footing.name]);
});

test('by day the ropes are grey steel that thins out with distance, at night they keep their dark colour', () => {
  const text = fragmentOf(ropeWire(createMirageUniforms())), { galvanised, hanger, haze } = BRIDGE_LOOK, dark = new THREE.Color(hanger.colour).toArray();
  assert.ok(text.includes(', diffuseColor.rgb / max(vSlim, 0.02), uTurn);') && text.includes('* (1.0 - uTurn) * smoothstep('));
  galvanised.forEach((part, i) => assert.ok(part > (dark[i] ?? 1) * 1.7 && part < 0.4));
  assert.ok(Math.max(...galvanised) - Math.min(...galvanised) < 0.02, 'steel has no colour of its own');
  assert.ok(haze.share < 0.5 && haze.metres[0] < haze.metres[1]);
});

test('the light plan still sees the square ropes it was baked with, the game draws round ones', () => {
  const bridge = buildBridge(track, createMirageUniforms()), fields = bridge.group.children.filter((mesh) => mesh instanceof THREE.InstancedMesh), at = new THREE.Matrix4();
  const flat = (mesh: THREE.InstancedMesh): number => Array.from({ length: mesh.count }, (_, i) => { mesh.getMatrixAt(i, at); return Math.abs(at.determinant()) < 1e-7; }).filter(Boolean).length;
  const place = fields.findIndex(({ name }) => name === 'bridge-hangers'), hangers = fields[place], square = fields[place - 1];
  assert.ok(hangers && square && hangers.count > 60);
  assert.equal(flat(square), hangers.count);
  bridge.asBaked();
  assert.equal(flat(square), 0);
  assert.equal(hangers.visible, false);
});
