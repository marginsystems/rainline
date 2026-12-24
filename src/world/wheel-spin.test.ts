import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { BARE, coatFragment } from './car-coat.ts';
import { openPack } from './mirage/pack.ts';
import { WELL } from './rival-finish.ts';
import { FLEET } from './rival-fleet.ts';
import { RIVAL_PACK, type RivalNote } from './rival-pack.ts';
import { createWheelSpin, drilled, partWheel, rotor, rubber, SPIN, spinSpokes, SPOKES, spokesOf, spunDisc, spunShape, spunSpokes, type PartedWheel, type Spokes } from './wheel-spin.ts';

const CHECK = { sixtyMph: 26.82, walking: 2, radii: [0.34, 0.37], step: 1 / 60, seconds: 3, most: 0.2, buried: 0.004 } as const;

const across = ({ rings }: Spokes, radius: number): number => {
  const next = rings.findIndex(([at]) => at >= radius), to = rings[next] ?? rings[rings.length - 1], from = rings[next - 1] ?? to;
  assert.ok(to && from);
  return from[1] + (to[1] - from[1]) * (radius - from[0]) / Math.max(to[0] - from[0], 1e-6);
};

test('at sixty miles an hour not one spoke is left, also with the handbrake pulled, and at walking pace all are sharp', () => {
  for (const radius of CHECK.radii) {
    assert.ok(CHECK.sixtyMph / radius * SPIN.handbrake >= SPIN.melt[1], `${radius}`);
    assert.ok(CHECK.walking / radius <= SPIN.haze[0], `${radius}`);
  }
  assert.ok(SPIN.haze[0] < SPIN.melt[0] && SPIN.haze[1] < SPIN.melt[1]);
});

test('the haze comes before the spokes go, and neither jumps when the wheel spins up or locks', () => {
  const spin = createWheelSpin(), steps = Math.round(CHECK.seconds / CHECK.step), last = new THREE.Vector3(), blur = (): number[] => spin.uSpun.value.toArray().slice(0, 2);
  let most = 0;
  const run = (rate: number): void => {
    for (let i = 0; i < steps; i++) {
      last.copy(spin.uSpun.value);
      spin.turn(rate, CHECK.step);
      const { x: haze, y: melt } = spin.uSpun.value;
      most = Math.max(most, Math.abs(haze - last.x), Math.abs(melt - last.y));
      assert.ok(haze >= melt);
    }
  };
  run(-120);
  assert.deepEqual(blur(), [1, 1]);
  run(0);
  assert.deepEqual(blur(), [0, 0]);
  assert.ok(most < CHECK.most, `${most}`);
});

test('the hint of spokes in the blur creeps with the wheel, a small part of a spoke in every frame, and rests with it', () => {
  const spin = createWheelSpin();
  for (const { arms } of Object.values<Spokes>(SPOKES)) assert.ok(SPIN.creep * CHECK.step * arms < Math.PI / 4, `${arms}`);
  spin.turn(100, CHECK.step);
  assert.ok(Math.abs(spin.uSpun.value.z - SPIN.creep * CHECK.step) < 1e-9);
  spin.turn(-100, CHECK.step);
  spin.turn(0, CHECK.step);
  assert.ok(Math.abs(spin.uSpun.value.z) < 1e-9);
});

test('every wheel on the grid has its spokes measured from the hub outwards', () => {
  for (const wheel of FLEET.flatMap(({ id }) => RIVAL_PACK.wheels.map((place) => `${id}-${place}`))) assert.ok(spokesOf(wheel), wheel);
  assert.equal(spokesOf('strada-front'), null);
  for (const [wheel, { open: [from, to], arms, lip, rings }] of Object.entries<Spokes>(SPOKES)) {
    assert.ok(Number.isInteger(arms) && arms > 2 && lip > to - 0.02 && lip < to + 0.01, wheel);
    assert.ok(rings.every(([radius, , cover], i) => radius > (rings[i - 1]?.[0] ?? 0) && cover > 0 && cover <= 1), wheel);
    assert.ok((rings[0]?.[0] ?? 1) <= from && (rings[rings.length - 1]?.[0] ?? 0) >= to, wheel);
  }
});

test('the disc of every rival lies in front of its spokes, so no spoke hides it while they fade', async () => {
  await MeshoptDecoder.ready;
  for (const { id, file } of FLEET) {
    const raw = readFileSync(`public/${file}`), pack = openPack<RivalNote>(Uint8Array.from(raw[0] === 0x1f ? gunzipSync(raw) : raw).buffer, MeshoptDecoder);
    for (const { name, part, material } of pack.note.pieces) {
      const spokes = material === 'Rim' ? spokesOf(`${id}-${part}`) : null;
      if (!spokes) continue;
      const place = pack.part(`${name}-place`);
      for (let i = 0; i < place.length; i += 4) {
        const [x = 0, y = 0, z = 0] = [place[i], place[i + 1], place[i + 2]].map((value) => (value ?? 0) * RIVAL_PACK.metresPerUnit), radius = Math.hypot(y, z);
        if (radius > spokes.open[0] && radius < spokes.open[1]) assert.ok(x > across(spokes, radius) - SPIN.proud - CHECK.buried, `${id} ${part} ${radius}: ${x}`);
      }
    }
  }
});

test('the disc is as dense as the spokes were and shows its front to the outside', () => {
  const spokes: Spokes = SPOKES.strada, shape = spunShape(spokes), place = shape.getAttribute('position'), cover = shape.getAttribute('_ao'), index = shape.getIndex(), [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  assert.ok(index);
  assert.equal(shape.getAttribute('aRest'), place);
  spokes.rings.forEach(([radius, at, covered], i) => {
    const point = i * (SPIN.rounds + 1);
    assert.ok(Math.abs(Math.hypot(place.getY(point), place.getZ(point)) - radius) < 1e-6 && Math.abs(place.getX(point) - at + SPIN.proud) < 1e-6);
    assert.ok(Math.abs(cover.getX(point) - covered) < 0.003);
  });
  for (let i = 0; i < index.count; i += 3) {
    for (const [k, corner] of [a, b, c].entries()) corner.fromBufferAttribute(place, index.getX(i + k));
    assert.ok(b.sub(a).cross(c.sub(a)).x < 0, `${i}`);
  }
});

test('a wheel is parted into what stays and what melts, and nothing is lost or sent twice', () => {
  const whole = new THREE.CircleGeometry(0.3, 24, 0, Math.PI * 2).rotateY(Math.PI / 2), ring = new THREE.RingGeometry(0.1, 0.2, 24, 2).rotateY(Math.PI / 2), { open } = SPOKES.strada;
  const disc = partWheel(whole, open), spokes = partWheel(ring, open), counts = ({ kept, spokes: melting }: PartedWheel): [number, number] => [kept.getIndex()?.count ?? 0, melting.getIndex()?.count ?? 0];
  assert.deepEqual(counts(disc), [whole.getIndex()?.count, 0]);
  assert.deepEqual(counts(spokes), [0, ring.getIndex()?.count]);
  for (const part of [spokes.kept, spokes.spokes]) assert.equal(part.getAttribute('position'), ring.getAttribute('position'));
});

test('a wheel gets finishes of its own, its barrel is left alone, and the disc stands still beside the turning spokes', () => {
  const rim = new THREE.MeshPhysicalMaterial({ name: 'Rim' }), bolts = new THREE.MeshPhysicalMaterial({ name: 'Titanium' }), shape = spunShape(SPOKES.strada), parts = new Map<THREE.BufferGeometry, PartedWheel>();
  const wheelAt = (x: number): { wheel: THREE.Group; barrel: THREE.Mesh; spokes: THREE.Mesh } => {
    const wheel = new THREE.Group(), hub = new THREE.Group(), barrel = new THREE.Mesh(shape, rim), spokes = new THREE.Mesh(shape, rim), bolt = new THREE.Mesh(shape, bolts);
    [hub.name, barrel.name, spokes.name, bolt.name] = ['WheelRR_Spin', 'Rim001', 'Forging', 'Forging004'];
    spokes.scale.set(0.76, 0.92, 0.92);
    wheel.position.x = x;
    wheel.add(hub.add(barrel, spokes, bolt));
    return { wheel, barrel, spokes };
  };
  const left = wheelAt(-0.9), right = wheelAt(0.9), [first, second] = [left, right].map(({ wheel }) => spinSpokes(wheel, SPOKES.strada, shape, parts));
  assert.ok(first && second);
  assert.equal(parts.size, 1);
  assert.equal(left.barrel.material, rim);
  assert.ok(left.spokes.material !== rim && left.spokes.material !== right.spokes.material);
  assert.ok([...first.finishes.keys()].every(({ transparent, forceSinglePass }) => transparent && forceSinglePass) && first.finishes.size === 3);
  assert.deepEqual([first.disc.parent, first.disc.rotation.y, second.disc.rotation.y], [left.wheel, 0, Math.PI]);
  assert.deepEqual(first.disc.scale.toArray(), left.spokes.scale.toArray());
  assert.ok(left.spokes.renderOrder < first.disc.renderOrder && first.disc.renderOrder < 0 && !first.disc.castShadow);
  assert.equal(spinSpokes(new THREE.Group(), SPOKES.strada, shape, parts), null);
  const shown = (): boolean[] => first.spin.melting.map(({ visible }) => visible);
  assert.equal(first.spin.melting.length, 2);
  first.spin.turn(SPIN.melt[1], SPIN.melt[1] / SPIN.quickest / 2);
  assert.deepEqual(shown(), [true, true]);
  first.spin.turn(SPIN.melt[1], 1);
  assert.deepEqual([...shown(), left.spokes.visible, first.disc.visible], [false, false, true, true]);
  first.spin.turn(0, 1);
  assert.deepEqual(shown(), [true, true]);
});

test('by day the wheel is not a black hole: the blur lets the brake disc and the barrel through, and the disc catches the light', () => {
  const { byDay, gloom } = SPIN, brake = rotor(BARE);
  assert.ok(byDay.gloom < gloom / 2 && byDay.light > 1 && byDay.rotor.metal < 1 && byDay.rotor.light > 1);
  assert.ok(spunDisc(BARE, createWheelSpin(), SPOKES.strada).surface.includes(`mix(${byDay.gloom}, ${gloom}, uCarNight) * uSpun.y`));
  assert.ok(brake.surface.startsWith(BARE.surface) && brake.surface.includes('uCarNight') && brake.key !== BARE.key);
});

test('the holes of the brake disc turn into rings as the wheel speeds up, lie between bell and edge, and every wheel blurs its own disc', () => {
  const { first, gap, rows, count, hole, bell, nut } = SPIN.brake, last = first + gap * (rows - 1), spin = createWheelSpin(), disc = drilled(rotor(BARE), spin);
  assert.ok(nut.radius < SPOKES.strada.rings[0][0] && nut.colour[0] > bell.colour[0] * 4, 'the nut in the middle is seen through the bore of the wheel');
  assert.ok(first - hole > bell.radius + bell.groove && last + hole < 0.208 && hole * 2 < gap * 0.6 && hole * 2 < first * Math.PI * 2 / count * 0.5);
  assert.ok(disc.uniforms['uSpun'] === spin.uSpun && disc.surface.startsWith(rotor(BARE).surface) && coatFragment(THREE.ShaderLib.physical.fragmentShader, disc).includes(disc.surface));
  const steel = new THREE.MeshPhysicalMaterial({ name: 'BrakeRotor' }), rim = new THREE.MeshPhysicalMaterial({ name: 'Rim' }), shape = spunShape(SPOKES.strada), parts = new Map<THREE.BufferGeometry, PartedWheel>();
  const discs = ['WheelFL', 'WheelRL'].map((name) => {
    const wheel = new THREE.Group(), hub = new THREE.Group(), brake = new THREE.Mesh(shape, steel), spokes = new THREE.Mesh(shape, rim);
    [hub.name, brake.name, spokes.name] = [`${name}_Spin`, 'BrakeRotor', 'Forging'];
    wheel.add(hub.add(brake, spokes));
    const turning = spinSpokes(wheel, SPOKES.strada, shape, parts);
    assert.equal(turning?.finishes.get(brake.material)?.(BARE).uniforms['uSpun'], turning?.spin.uSpun);
    assert.ok(!brake.material.transparent && brake.material.name === 'BrakeRotor');
    return brake.material;
  });
  assert.equal(new Set([steel, ...discs]).size, 3);
});

test('spokes and disc fit the car shader, share the speed of their wheel and keep the finish below them', () => {
  const { fragmentShader } = THREE.ShaderLib.physical, spin = createWheelSpin();
  for (const base of [BARE, WELL]) {
    const spokes = spunSpokes(base, spin, SPOKES.strada), disc = spunDisc(base, spin, SPOKES.strada), tyre = rubber(base);
    assert.equal(new Set([base.key, spokes.key, disc.key, tyre.key]).size, 4);
    assert.ok(coatFragment(fragmentShader, tyre).includes(tyre.surface) && tyre.surface.startsWith(base.surface));
    assert.ok(SPIN.byDay.shade > SPIN.rubber && SPIN.byDay.tread > 1 && tyre.surface.includes(`coatShade *= mix(${SPIN.byDay.shade}, ${SPIN.rubber}, uCarNight);`));
    assert.ok(disc.finish && coatFragment(fragmentShader, disc).includes(disc.finish));
    for (const dressing of [spokes, disc]) {
      assert.equal(dressing.uniforms['uSpun'], spin.uSpun);
      assert.ok(dressing.surface.includes(base.surface) && coatFragment(fragmentShader, dressing).includes(dressing.surface));
    }
  }
});
