import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMirageUniforms } from './finish.ts';
import { bladeCover, buildRotorBlur, deepCover, discGeometry, evenCover, ROTOR_BLUR, ROTORS } from './helicopter-rotor.ts';

const TURN = Math.PI * 2, LOOKS = Object.values(ROTORS), ANGLES = 7200;

test('however far the blades turn while the shutter is open, the disc covers as much sky as they do', () => {
  for (const look of LOOKS) for (const share of [0.15, 0.5, 0.9]) for (const sweep of [0.02, look.pace * ROTOR_BLUR.shutter[0] / 2]) {
    const [root, tip] = look.radius, metres = root + (tip - root) * share, even = evenCover(look, metres), most = Math.min(sweep, Math.PI / look.blades * (1 - even));
    let sum = 0;
    for (let i = 0; i < ANGLES; i++) sum += bladeCover(look, metres, i / ANGLES * TURN, most);
    assert.ok(Math.abs(sum / ANGLES - even) < 0.002, `${look.blades} blades at ${metres.toFixed(2)} m`);
  }
});

test('a blade that stands still hides what is behind it and nothing beside it', () => {
  const { main } = ROTORS;
  assert.equal(bladeCover(main, 3, 0, 0.001), 1);
  assert.equal(bladeCover(main, 3, TURN / main.blades / 2, 0.001), 0);
  assert.ok(Math.abs(bladeCover(main, 3, 0.02, 0.01) - bladeCover(main, 3, 0.02 + TURN / main.blades, 0.01)) < 1e-9);
});

test('seen from the side the blades hide more than from below, and never more than everything', () => {
  let before = 0;
  for (const slant of [1, 0.7, 0.4, 0.2, 0.1, 0.02, 0]) {
    const cover = deepCover(ROTORS.main, 0.06, slant);
    assert.ok(cover >= before && cover < 1);
    before = cover;
  }
  assert.ok(Math.abs(deepCover(ROTORS.main, 0.06, 1) - 0.06) < 1e-9);
  assert.ok(before > 0.2);
});

test('the disc rises to the tips and its angle runs on without a jump', () => {
  const place = discGeometry(ROTORS.main).getAttribute('position');
  for (let i = 0; i < place.count; i++) assert.ok(Math.abs(place.getY(i) - Math.hypot(place.getX(i), place.getZ(i)) * ROTORS.main.cone) < 1e-6);
  const blur = buildRotorBlur(ROTORS.main, createMirageUniforms());
  let before = blur.angle;
  for (let i = 0; i < 400; i++) {
    blur.update(1 / 60, i / 400, 30 + i);
    const turned = (blur.angle - before + TURN) % TURN;
    assert.ok(blur.angle >= 0 && blur.angle < TURN && Math.abs(turned - ROTORS.main.pace / 60) < 1e-9);
    before = blur.angle;
  }
});
