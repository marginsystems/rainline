import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Grip, GRIP, isFree, wheelTurn } from './grip.ts';

const STEP = 1 / 60;

function drive(grip: Grip, seconds: number, steer: (time: number) => number, check: (grip: Grip) => void = () => undefined): void {
  for (let time = 0; time < seconds; time += STEP) {
    const before = [grip.right.place.x, grip.left.place.x, grip.right.lift.x, grip.left.lift.x, grip.turn] as const;
    grip.step(steer(time), STEP);
    const after = [grip.right.place.x, grip.left.place.x, grip.right.lift.x, grip.left.lift.x, grip.turn] as const;
    after.forEach((value, i) => assert.ok(Math.abs(value - (before[i] ?? 0)) < 0.3, `${time.toFixed(2)}: ${i} moved from ${before[i]} to ${value}`));
    check(grip);
  }
}

test('the wheel turns far at walking pace and little at speed', () => {
  assert.equal(wheelTurn(1, 10), GRIP.turn.slow);
  assert.ok(Math.abs(wheelTurn(-1, 200) + GRIP.turn.fast) < 1e-9);
  assert.ok(wheelTurn(1, 200) < GRIP.reach[1]);
  assert.ok(wheelTurn(1, 200) < -GRIP.reach[0]);
});

test('both hands stay on the wheel and turn with it at speed', () => {
  const grip = new Grip();
  drive(grip, 3, (time) => wheelTurn(Math.sin(time * 4), 180), ({ right, left, turn }) => {
    assert.ok(!right.reaching && !left.reaching);
    assert.ok(Math.abs(right.place.x - turn) < 1e-9 && Math.abs(left.place.x - turn) < 1e-9);
  });
});

test('at full lock one hand shifts its grip while the other holds on', () => {
  const grip = new Grip();
  let shifts = 0, open = 0;
  drive(grip, 2, () => GRIP.turn.slow, ({ right, left }) => {
    assert.ok(!(isFree(right) && isFree(left)), 'both hands are off the wheel');
    if (isFree(right) || isFree(left)) shifts++;
    open = Math.max(open, right.lift.x, left.lift.x);
  });
  assert.ok(shifts > 6 && shifts < 90, `${shifts} frames with a hand off the wheel`);
  assert.ok(open > 0.6);
  assert.ok(!isFree(grip.right) && !isFree(grip.left));
});

test('no hand goes past the point where the wrist would break, however fast the wheel spins', () => {
  const grip = new Grip(), [least, most] = GRIP.most;
  drive(grip, 6, (time) => GRIP.turn.slow * Math.sign(Math.sin(time * 5)), ({ right, left }) => {
    for (const hand of [right, left]) {
      const up = hand.side * hand.place.x;
      assert.ok(up >= least - 0.1 && up <= most + 0.1, `${up}`);
    }
  });
});

test('on the straight both hands come back to their places', () => {
  const grip = new Grip();
  drive(grip, 1.5, () => GRIP.turn.slow);
  drive(grip, 3, () => 0);
  for (const hand of [grip.right, grip.left]) assert.ok(Math.abs(hand.place.x) <= GRIP.straight.off + 0.01 && !isFree(hand), `${hand.place.x}`);
});
