import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { nightShare, TURN } from '../../../sim/mirage/world.ts';
import { buildTrack } from '../../../sim/track.ts';
import { createMirageUniforms } from './finish.ts';
import { GLIMMER } from './glimmer.ts';
import type { LandmarkView } from './landmarks.ts';
import { buildRiseDust, createDustClock, dustShapes, dustSpans, RISE_DUST } from './rise-dust.ts';
import { planRise, TAKES } from './rise-plan.ts';
import { RUMBLE } from './rumble.ts';

const track = buildTrack(MIRAGE_COAST), plan = planRise(track), FRAME = 1 / 60;
const view = (night: number, dt = FRAME): LandmarkView => ({ dt, lap: 1, station: 0, speed: 54, night, dusk: 0, shelter: 0, yaw: 0, eye: new THREE.Vector3(), car: new THREE.Vector3() });

test('the dust keeps up with the towers at any speed and settles in its own time', () => {
  for (const pace of [18, 54, 90]) {
    const clock = createDustClock();
    let now: number | null = null, station: number = TURN.nightFrom - 20;
    for (; station < TURN.nightTo; station += pace * FRAME) now = clock(nightShare(station), FRAME);
    assert.ok(now !== null && Math.abs(now - TAKES) < 0.12, `${pace}: ${now}`);
    clock(1, FRAME);
    const before = clock(1, FRAME) ?? 0;
    assert.ok(Math.abs((clock(1, 0.5) ?? 0) - before - 0.5) < 1e-9);
  }
  const waiting = createDustClock();
  waiting(0, FRAME);
  const first = waiting(0.1, FRAME) ?? 0, later = waiting(0.1, 1) ?? 0;
  assert.ok(Math.abs(later - first - RISE_DUST.idle) < 1e-9);
  assert.equal(waiting(0, FRAME), null);
  assert.equal(waiting(1, FRAME), null);
});

test('a jump along the lap starts the dust again where the car lands', () => {
  const clock = createDustClock();
  assert.ok(Math.abs((clock(0.5, FRAME) ?? 0) - TAKES / 2) < 1e-9);
  for (let night = 0.5; night < 1; night += FRAME / TAKES) clock(night, FRAME);
  assert.ok((clock(1, 1) ?? 0) > TAKES);
  assert.ok(Math.abs((clock(0.4, FRAME) ?? 0) - TAKES * 0.4) < 1e-9);
  assert.equal(clock(1, FRAME), null);
  assert.equal(clock(0, FRAME), null);
});

test('nothing is drawn before the rise, after the dust has settled or after a restart', () => {
  const { group, overlays, update } = buildRiseDust({ track, shared: createMirageUniforms() }), shown = (): number => group.children.filter(({ visible }) => visible).length;
  assert.equal(group.children.length, 4);
  assert.deepEqual(overlays, [group]);
  update(view(0));
  assert.equal(shown(), 0);
  for (let night = 0; night < 1; night += FRAME / TAKES) update(view(night));
  assert.equal(shown(), 4);
  update(view(1, 8));
  assert.equal(shown(), 0);
  update(view(0));
  update(view(RUMBLE.begins * 2));
  update(view(0));
  assert.equal(shown(), 0);
});

test('puffs, curtains, clods and slabs are one draw each, whatever their number', () => {
  const shapes = dustShapes(plan);
  for (const [name, count] of [['puffs', plan.puffs.length], ['curtains', plan.curtains.length], ['clods', plan.clods.length], ['slabs', plan.slabs.length]] as const) {
    const geometry = shapes[name], instanced = Object.values(geometry.attributes).filter((attribute) => attribute instanceof THREE.InstancedBufferAttribute);
    assert.equal(geometry.instanceCount, count);
    assert.ok(instanced.length > 2 && instanced.every((attribute) => attribute.count === count && [...attribute.array].every(Number.isFinite)), name);
  }
  const look = shapes.puffs.getAttribute('aLook'), cells = new Set(plan.puffs.map((_, i) => Math.floor(look.getX(i))));
  assert.equal(cells.size, RISE_DUST.cells.count);
  assert.ok(Math.max(...cells) < RISE_DUST.cells.count);
});

test('the lamps on the hills are drawn before the whole cloud, so none of them shines through it', () => {
  const { group } = buildRiseDust({ track, shared: createMirageUniforms() });
  assert.ok(GLIMMER.order < RISE_DUST.order.curtains && RISE_DUST.order.curtains < RISE_DUST.order.puffs);
  assert.ok(group.children.every(({ renderOrder }) => renderOrder > GLIMMER.order));
});

test('clods and slabs are lumps with flat faces and no holes', () => {
  for (const shape of [dustShapes(plan).clods, dustShapes(plan).slabs]) {
    const spots = shape.getAttribute('position'), faces = shape.getAttribute('normal'), corners = new Set<string>();
    for (let i = 0; i < spots.count; i++) {
      assert.ok(spots.getX(i) * faces.getX(i) + spots.getY(i) * faces.getY(i) + spots.getZ(i) * faces.getZ(i) > 0);
      corners.add([spots.getX(i), spots.getY(i), spots.getZ(i)].map((part) => part.toFixed(3)).join(' '));
    }
    assert.equal(corners.size - spots.count / 3 / 2, 2);
  }
});

test('every part is drawn as long as one piece of it moves', () => {
  const spans = dustSpans(plan);
  for (const [from, until] of Object.values(spans)) assert.ok(from > 0 && until > from && until < TAKES + 8, `${from} ${until}`);
  assert.ok(spans.puffs[0] < Math.min(spans.curtains[0], spans.clods[0]));
});
