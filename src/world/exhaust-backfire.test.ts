import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { createBoostFeel } from '../boost-feel.ts';
import { SHUTTER } from '../render/camera-shutter.ts';
import { createExhaustBackfire, EXHAUST_OUTLET_NAMES, FIRE, FLAME, flicker, JET, PIPE, POP } from './exhaust-backfire.ts';

const FRAME = 1 / 60;
const SPRING_DIVE = 2.5 * Math.PI / 180;
const VOLLEYS = Object.values(POP.volley);
const PIPE_AT = { height: 0.4, behind: -2.02 }, DIFFUSER = { height: 0.18, behind: -2.1 }, CHASE = [{ height: 1.52, behind: -4.66 }, { height: 1.64, behind: -4.69 }, { height: 1.82, behind: -4.72 }];

function rig() {
  const car = new THREE.Group(), chassis = new THREE.Group();
  car.add(chassis);
  const outlets = [-0.091, 0.091].map((side) => {
    const outlet = new THREE.Object3D();
    outlet.position.set(side, PIPE_AT.height, PIPE_AT.behind);
    chassis.add(outlet);
    return outlet;
  });
  const backfire = createExhaustBackfire(outlets), flame = backfire.flames[0];
  assert.ok(flame && flame.material instanceof THREE.ShaderMaterial);
  const { uniforms } = flame.material;
  const shapes: THREE.Vector4[] = uniforms['uShape']?.value, wanes: THREE.Vector4[] = uniforms['uWane']?.value, tips: THREE.Vector3[] = uniforms['uTips']?.value;
  const drafts: THREE.Vector2[] = uniforms['uDraft']?.value, jets = shapes.filter((_, index) => index % 2 === 0), pops = shapes.filter((_, index) => index % 2 === 1);
  const spill = car.getObjectByName('BackfireSpill');
  assert.ok(spill instanceof THREE.PointLight);
  return { car, chassis, outlets, backfire, flame, material: flame.material, drafts, jets, pops, wanes, tips, spill };
}

test('one fire serves both outlets and stays on them while the car and its body move', () => {
  const { car, chassis, outlets, backfire, flame, tips } = rig();
  assert.equal(backfire.flames.length, 1);
  assert.equal(flame.visible, false);
  backfire.update('lift', FRAME);
  assert.equal(flame.visible, true);
  car.position.set(62, 0.6, -21);
  car.rotation.y = 1.8;
  chassis.position.y = -0.04;
  chassis.rotation.set(0.12, 0, -0.07);
  car.updateMatrixWorld(true);
  flame.geometry.computeBoundingBox();
  const room = flame.geometry.boundingBox;
  assert.ok(room);
  for (const [index, outlet] of outlets.entries()) {
    const tip = tips[index];
    assert.ok(tip);
    assert.ok(flame.localToWorld(tip.clone()).distanceTo(outlet.getWorldPosition(new THREE.Vector3())) < 1e-6);
    for (const aside of [-FLAME.aside, FLAME.aside]) {
      const end = outlet.localToWorld(new THREE.Vector3(aside, FLAME.climb + FLAME.wag.lick + FLAME.curl * JET.longest, -1).multiplyScalar(JET.longest));
      assert.ok(room.containsPoint(flame.worldToLocal(end)));
    }
    assert.ok(!room.containsPoint(tip.clone().setZ(0.01)));
  }
});

test('a lift-off burst is over in about a tenth of a second and lights the bumper only while it burns', () => {
  const { outlets, backfire, flame, pops, spill } = rig(), { lift } = POP.volley, reaches: number[] = [], levels: number[] = [], lights: number[] = [];
  for (const { seconds, length } of VOLLEYS) assert.ok(seconds >= 0.06 && seconds <= 0.12 && length >= 0.4 && length <= 1);
  backfire.update('lift', FRAME);
  const lit = spill.parent, lead = outlets.findIndex((outlet) => outlet === lit);
  assert.ok(lead >= 0 && spill.intensity > 0);
  assert.deepEqual([...backfire.started], [lead]);
  let lagged = 0;
  for (let spent = 0; spent < lift.seconds + lift.lag + FRAME; spent += FRAME) {
    if ((pops[lead]?.y ?? 0) > 0) {
      reaches.push(pops[lead]?.x ?? 0);
      levels.push(pops[lead]?.y ?? 0);
    }
    lights.push(spill.intensity);
    backfire.update(null, FRAME);
    if (backfire.started.includes(1 - lead)) lagged++;
  }
  assert.equal(lagged, 1);
  assert.ok(Math.max(...reaches) > 0.6 && Math.max(...reaches) < 0.8 && (reaches[0] ?? 1) < 0.3);
  assert.ok(levels.every((level, index) => index === 0 || level < (levels[index - 1] ?? 0)));
  assert.equal(lights.indexOf(Math.max(...lights)), 0);
  assert.equal(spill.intensity, 0);
  assert.equal(backfire.puffs, 2);
  for (let spent = 0; spent < 4 / PIPE.cool; spent += FRAME) backfire.update(null, FRAME);
  assert.equal(flame.visible, false);
  backfire.update('again', FRAME);
  assert.notEqual(spill.parent, lit);
  backfire.reset();
  assert.equal(spill.intensity, 0);
  assert.equal(flame.visible, false);
});

test('nitrous lights both pipes at once, throws its light for a moment and keeps two uneven jets alive', () => {
  const { backfire, flame, jets, pops } = rig(), feel = createBoostFeel(), seen: number[][] = [[], []], glows: number[] = [];
  for (let tick = 0; tick < 240; tick++) {
    feel.step(true, 1, FRAME);
    backfire.update(tick % 7 === 0 ? 'lift' : null, FRAME, feel);
    assert.equal(flame.visible, true);
    glows.push(backfire.glow);
    assert.ok(pops.every((pop) => pop.y === 0));
    if (tick === 2) for (const jet of jets) assert.ok(jet.y > 1.3 && jet.w > 1.15);
    if (tick > 45) for (const [index, jet] of jets.entries()) seen[index]?.push(jet.x);
  }
  const steady = glows.slice(45);
  assert.ok(Math.max(...glows.slice(0, 5)) > Math.max(...steady) * 3);
  assert.ok(Math.min(...steady) > 0.5 && Math.max(...steady) < 1.4);
  for (const reaches of seen) {
    assert.ok(Math.min(...reaches) >= 0.3 && Math.max(...reaches) <= 0.55, `${Math.min(...reaches)} to ${Math.max(...reaches)}`);
    assert.ok(Math.max(...reaches) - Math.min(...reaches) > 0.1);
  }
  assert.ok(seen[0]?.some((reach, tick) => Math.abs(reach - (seen[1]?.[tick] ?? reach)) > 0.08));
});

test('the flame kicks out long for a tenth of a second when the boost lights, then burns short', () => {
  const { backfire, jets } = rig(), feel = createBoostFeel(), reaches: number[] = [];
  for (let tick = 0; tick < 60; tick++) {
    feel.step(true, 1, FRAME);
    backfire.update(null, FRAME, feel);
    reaches.push(jets[0]?.x ?? 0);
  }
  const longest = reaches.indexOf(Math.max(...reaches));
  assert.ok(longest >= 1 && longest <= 5 && Math.max(...reaches) > 0.6, `${Math.max(...reaches)} at ${longest}`);
  assert.ok(Math.max(...reaches.slice(18)) < 0.56);
});

test('seen from the chase camera a steady flame ends above the lower edge of the diffuser, so it never hangs from the pipe like a drip', () => {
  const below = (eye: { height: number; behind: number }, height: number, behind: number): number => (eye.height - height) / (behind - eye.behind);
  const { climb, curl, wag, wide, taper } = FLAME, long = JET.length[1], end = PIPE_AT.height + (climb - wag.lick) * long + curl * long ** 2 - wide * (1 - taper) * 0.6;
  for (const eye of CHASE) assert.ok(below(eye, end, PIPE_AT.behind - long) < below(eye, DIFFUSER.height, DIFFUSER.behind), `${eye.height}`);
});

test('the pipes glow after a long boost and are dark again about two seconds later', () => {
  const { backfire } = rig(), feel = createBoostFeel();
  for (let tick = 0; tick < 180; tick++) {
    feel.step(true, 1, FRAME);
    backfire.update(null, FRAME, feel);
  }
  assert.ok(backfire.heat > 0.8);
  let last = backfire.heat;
  for (let spent = 0; spent < 2; spent += FRAME) {
    feel.step(false, 0, FRAME);
    backfire.update(null, FRAME, feel);
    assert.ok(Math.abs(backfire.heat - last) < 0.12);
    last = backfire.heat;
  }
  assert.ok(backfire.heat < 0.15);
});

test('the fire swells and sputters in the last tenth of the bar, then tears apart in a moment', () => {
  const { backfire, jets, wanes } = rig(), feel = createBoostFeel(), late: number[] = [];
  for (let tick = 0; tick < 60; tick++) {
    feel.step(true, 1, FRAME);
    backfire.update(null, FRAME, feel);
  }
  for (let left = 0.1; left > 0; left -= 0.006) {
    feel.step(true, left, FRAME);
    backfire.update(null, FRAME, feel);
    late.push(jets[0]?.y ?? 0);
  }
  assert.ok(Math.max(...late) > 1.1);
  feel.step(false, 0, FRAME);
  backfire.update(null, FRAME, feel);
  assert.ok(jets.every((jet) => jet.y > 0 && jet.y < 1.4) && (wanes[0]?.z ?? 0) > 0);
  assert.equal(backfire.started.length, 1);
  for (let spent = 0; spent < 0.4; spent += FRAME) {
    feel.step(false, 0, FRAME);
    backfire.update(null, FRAME, feel);
  }
  assert.ok(jets.every((jet) => jet.y === 0));
  assert.equal(backfire.glow, 0);
});

test('no jet and no burst ever leaves the box it is drawn in', () => {
  const { side, drop, lift, length } = FIRE.box, { reach, climb, curl, wag, aside, wide } = FLAME, furthest = Math.max(JET.longest, ...VOLLEYS.map((volley) => volley.length + POP.drift));
  assert.ok(furthest <= length);
  assert.ok(reach <= drop && reach + (climb + wag.lick) * JET.longest + curl * JET.longest ** 2 <= lift + 0.01 && reach + aside * JET.longest <= side + 0.01);
  assert.ok((wide * POP.fat[1]) ** 2 * 1.4 < reach ** 2);
});

test('the two flames climb, spread apart, wander on their own and lean together in a slide, never by much', () => {
  const { backfire, drafts } = rig(), feel = createBoostFeel(), { climb, wag, aside, splay } = FLAME, [left, right] = drafts;
  assert.ok(left && right && drafts.length === 2);
  let before = drafts.map((draft) => draft.clone()), wandered = 0;
  for (let tick = 0; tick < 240; tick++) {
    feel.step(true, 1, FRAME);
    backfire.update(null, FRAME, feel, { speed: 50, aside: 0 });
    assert.ok(left.x < -splay / 3 && right.x > splay / 3);
    for (const [index, draft] of drafts.entries()) {
      assert.ok(draft.y >= climb - wag.lick && draft.y <= climb + wag.lick && Math.abs(draft.x) <= aside);
      if (tick > 0) assert.ok(draft.distanceTo(before[index] ?? draft) < 0.06);
    }
    wandered = Math.max(wandered, Math.abs(left.y - right.y));
    before = drafts.map((draft) => draft.clone());
  }
  assert.ok(wandered > wag.lick * 0.6);
  for (const wind of [-3, 3]) {
    backfire.update(null, FRAME, feel, { speed: 50, aside: wind });
    assert.ok(drafts.every((draft) => draft.x === Math.sign(wind) * aside));
  }
});

test('the pattern in the fire runs back faster than the road does', () => {
  const { backfire, material } = rig(), flow: THREE.Vector2 = material.uniforms['uFlow']?.value, feel = createBoostFeel();
  for (const speed of [20, 45, 70]) {
    feel.step(true, 1, FRAME);
    const from = flow.x;
    backfire.update(null, FRAME, feel, { speed, aside: 0 });
    assert.ok((flow.x - from) / FRAME > speed);
  }
});

test('the fire never jumps back in time while it burns', () => {
  const { backfire, material } = rig(), flow: THREE.Vector2 = material.uniforms['uFlow']?.value, feel = createBoostFeel(), seconds = FIRE.clockWrap * 1.5;
  let clock = -1, fine = -1, coarse = -1;
  for (let tick = 0; tick < seconds / FRAME; tick++) {
    feel.step(true, 1, FRAME);
    backfire.update(null, FRAME, feel, { speed: 60, aside: 0 });
    const now: number = material.uniforms['uClock']?.value;
    assert.ok(now > clock && flow.x > fine && flow.y > coarse);
    clock = now;
    fine = flow.x;
    coarse = flow.y;
  }
});

test('the flicker never repeats a beat and stays between nothing and one', () => {
  const beats = Array.from({ length: 400 }, (_, tick) => flicker(tick * FRAME, 0));
  assert.ok(beats.every((beat) => beat >= 0 && beat <= 1));
  for (const rate of JET.beats) assert.ok(rate[0] >= 20 && rate[0] <= 40);
  for (let lag = 5; lag < 60; lag++) assert.ok(beats.slice(lag).some((beat, tick) => Math.abs(beat - (beats[tick] ?? 0)) > 0.3), `${lag}`);
});

test('fire writes depth inside the box the motion blur keeps sharp, and faint pixels stay with the road', () => {
  const glb = readFileSync(new URL('../../public/models/strada.glb', import.meta.url));
  const { nodes }: { nodes: { name: string; translation?: number[] }[] } = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
  const [, , long] = SHUTTER.carHalfExtents, [, middle, rear] = SHUTTER.fireCentre, [wide, tall, deep] = SHUTTER.fireHalfExtents;
  for (const name of EXHAUST_OUTLET_NAMES) {
    const [x = 0, y = 0, z = 0] = nodes.find((node) => node.name === name)?.translation ?? [];
    assert.ok(z < -2 && z > -long && z - FIRE.box.length > rear - deep, name);
    assert.ok(y - FIRE.box.drop > middle - tall && y + FIRE.box.lift < middle + tall && Math.abs(x) + FIRE.box.side < wide, name);
    assert.ok(Math.abs(x) + FLAME.wide * 1.6 < SHUTTER.fireBeside, name);
    const risen = Math.sin(SPRING_DIVE) * (FIRE.box.length - z);
    assert.ok(y + FIRE.box.lift + risen < middle + tall, `${name}: the flame leaves the sharp room when the body dives on its springs`);
  }
  assert.ok(SHUTTER.fireBeside < wide);
  const { material, flame } = rig();
  assert.ok(material.depthWrite && material.transparent && material.premultipliedAlpha);
  assert.ok(flame.renderOrder > 2);
  assert.ok(material.fragmentShader.includes(`if (seen < ${FIRE.faint}) discard;`));
  assert.ok(material.fragmentShader.includes(`smoothstep(${FIRE.faint}, ${FIRE.clear}, seen)`));
});

test('only the first hand of the fire is white with a cold tint, and the skin round it stays pale', () => {
  const { sheath, coreBlue, coreHot, coreWarm, blueTo } = FLAME, [red, green, blue] = sheath.colour;
  assert.ok(sheath.length <= 0.05 && sheath.width < 0.01);
  assert.ok(red > blue * 0.4 && green > blue * 0.6 && blue < coreBlue[2] / 10);
  assert.ok(coreBlue[0] > coreBlue[2] * 0.6 && coreBlue[1] > coreBlue[2] * 0.7 && coreBlue[2] > coreBlue[0]);
  assert.ok(blueTo[1] * JET.length[1] < 0.2);
  for (const [r, g, b] of [coreHot, coreWarm]) assert.ok(r > g && g > b * 2);
});

test('the tongue is widest right behind the pipe, narrows from there, stays see-through and ends torn', () => {
  const { wide, root, open, taper, gain, soak, cut, baseTo, blueTo } = FLAME, thick = wide * 2;
  assert.ok(wide > root * 1.5 && open < 0.1 && taper > 0.1 && root < FIRE.mouth);
  assert.ok(JET.length[1] < 0.5 && Math.max(...VOLLEYS.map(({ length }) => length)) < 0.7);
  assert.ok(thick * Math.max(...gain) < 0.6 && Math.exp(-soak * thick) > 0.75);
  assert.ok(cut[1] > 0.7 && cut[0] < 0.1 && baseTo[1] < 0.1 && blueTo[1] * JET.length[1] < 0.1);
});

test('a car without outlets keeps running with no fire', () => {
  const backfire = createExhaustBackfire([]), feel = createBoostFeel();
  feel.step(true, 1, FRAME);
  backfire.update('lift', FRAME, feel);
  backfire.update('lift', FRAME);
  backfire.reset();
  assert.deepEqual(backfire.flames, []);
});
