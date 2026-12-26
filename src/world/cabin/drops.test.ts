import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Beads, dropFlow, dropReach, DROPS, DROPS_GLSL, dropRoom, dropShape, dropTravel, soaked, WATER_GLSL, windAt, windGlides } from './drops.ts';

const { speck, drop, run, pace, wind, street, cover, cap, rim } = DROPS;
const LAYERS: readonly Beads[] = [speck, drop], FRAME = 1 / 60, FINE = 0.002, COARSE = 0.003;
const phase = (travel: number, every: number): number => travel / every - Math.floor(travel / every);
const perArea = ({ cell: [across, along], share }: Beads): number => share / (across * along);
const below = ({ size: [least, most] }: Beads, size: number): number => Math.cbrt(Math.min(1, Math.max(0, (size - least) / (most - least))));
const portion = (size: number): number => LAYERS.reduce((sum, layer) => sum + perArea(layer) * below(layer, size), 0) / LAYERS.reduce((sum, layer) => sum + perArea(layer), 0);

test('most of the water is fine specks and only a few drops are large', () => {
  assert.ok(portion(FINE) > 0.8, `${portion(FINE)} are finer than four millimetres across`);
  assert.ok(1 - portion(COARSE) < 0.08, `${1 - portion(COARSE)} are coarse`);
  assert.ok(run.size[0] > speck.size[1] && run.size[1] > drop.size[1] && run.size[1] / speck.size[0] > 5);
});

test('a drop stays inside its own cell at any wind, so none is cut off straight', () => {
  for (const layer of LAYERS) {
    const [across, along] = dropRoom(layer), [least, most] = layer.size;
    assert.ok(across < 0.5 && along < 0.5, `${across} and ${along} of a cell`);
    assert.ok(least < most && layer.share > 0 && layer.share <= 1);
    for (const blows of [0, 0.5, 1]) {
      const { long, wide } = dropShape(layer, blows);
      assert.ok(most * dropReach() * wide <= across * layer.cell[0] && most * dropReach() * long * (1 + wind.lag * blows) <= along * layer.cell[1] + 1e-9);
    }
  }
  const sway = run.sway.wide * 1.5, [, largest] = run.size;
  assert.ok(sway + largest * dropReach() * Math.hypot(1, wind.widest) < run.cell / 2);
  assert.ok((1 - run.head) * run.length > largest * (1 + run.longer) * dropReach() && run.head * run.length > run.tail.windy);
});

test('drops are round when the car is slow and drawn out along the air when it is fast', () => {
  assert.equal(windAt(wind.calm), 0);
  assert.equal(windAt(-wind.full), 1);
  const ratio = (layer: Pick<Beads, 'longer'>, speed: number): number => { const { long, wide } = dropShape(layer, windAt(speed)); return long / wide; };
  for (const layer of [speck, drop, run]) {
    assert.equal(ratio(layer, 0), 1);
    let last = 1;
    for (let speed = 0; speed <= 200; speed += 5) {
      assert.ok(ratio(layer, speed) >= last);
      last = ratio(layer, speed);
    }
  }
  assert.ok(ratio(drop, 137) > 2.8 && ratio(speck, 137) > 1.7);
});

test('light rain wets the glass quickly and a downpour never more than fully', () => {
  assert.deepEqual([soaked(0), soaked(1)], [0, 1]);
  assert.ok(soaked(0.4) > 0.6);
  for (let rain = 0.05; rain <= 1; rain += 0.05) assert.ok(soaked(rain) > soaked(rain - 0.05) && soaked(rain) >= rain);
});

test('the shape of the drops glides when the speed jumps', () => {
  let blows = windAt(140);
  for (let i = 0; i < 90; i++) {
    const next = windGlides(blows, 20, FRAME);
    assert.ok(next <= blows && blows - next < 0.05, `${blows} to ${next} in one frame`);
    blows = next;
  }
  assert.ok(blows < 0.02);
  assert.equal(windGlides(blows, 20, 0), blows);
});

test('the moving drops go on where they were when their clock starts again', () => {
  for (let i = 0; i < pace.steps; i++) for (const times of [1, speck.pace, drop.pace]) {
    const rounds = pace.wrap * times * (pace.least + pace.step * i) / pace.turns;
    assert.ok(Math.abs(rounds - Math.round(rounds)) < 1e-9, `pace ${i} makes ${rounds} rounds`);
  }
  assert.ok(dropFlow(0, 137, 1) > 0 && dropFlow(0, 0, 1) < 0);
  assert.equal(dropFlow(5, 137, 0), 5);
  assert.ok(Math.abs(dropFlow(pace.wrap - 0.1, 200, 1) - (pace.down + 200 * pace.up - 0.1)) < 1e-9);
});

test('the lamps in the drops go on in step when their road starts again', () => {
  for (const { way: [x, y], every } of street.lamps) {
    assert.ok(Math.abs(Math.hypot(x, y) - 1) < 1e-3);
    assert.equal(street.wrap % every, 0);
  }
  let travel = 0, wraps = 0;
  const speed = 210, step = speed / street.kmhPerMetre * FRAME;
  for (let i = 0; i < street.wrap / step * 2.5; i++) {
    const next = dropTravel(travel, speed, FRAME);
    if (next < travel) wraps++;
    for (const { every } of street.lamps) {
      const moved = phase(next, every) - phase(travel, every);
      assert.ok(Math.abs((moved < 0 ? moved + 1 : moved) - step / every) < 1e-6, `lamp jumps at ${travel}`);
    }
    travel = next;
  }
  assert.equal(wraps, 2);
  assert.equal(dropTravel(12, 0, FRAME), 12);
});

test('a drop is clear in the middle, dark towards the light and bright only on the far side', () => {
  assert.ok(cover.middle < 0.2 && cover.rim < cover.cap && cover.cap < 0.9);
  const eased = (from: number, to: number, x: number): number => { const part = Math.min(1, Math.max(0, (x - from) / (to - from))); return part * part * (3 - 2 * part); };
  assert.ok(eased(cap.from, cap.to, 0) < 0.25 && eased(cap.from, cap.to, 1 + cap.edge) === 1 && eased(cap.from, cap.to, cap.edge - 1) === 0);
  assert.ok(eased(rim.start, rim.full, 0) === 0 && eased(rim.start, rim.full, 1) === 1 && rim.inner < 0.5 && rim.gain <= 1);
});

test('the light edge of a drop is warm from the streets at night and takes the sky by day', () => {
  const [red, green, blue] = DROPS.shine.street;
  assert.ok(red > green && green > blue && red < street.wall[0]);
  assert.match(DROPS_GLSL, /shine \+ vec3\([^)]+\) \* \(uGlassRain\.w \* lit\)/);
});

test('the trail behind a run starts whole and breaks into beads that only get smaller', () => {
  const { alone, whole, gone, gap, slim, solid } = run.tail, kept = (own: number, past: number): number => Math.min(1, Math.max(0, (own - whole - (gone - whole) * past) * run.tail.swell));
  assert.ok(alone[0] > 0 && alone[0] < alone[1] && alone[1] < 0.5 && gap > 1 && solid[0] < solid[1]);
  assert.ok(slim[1] <= slim[0] && slim[0] < 1 && kept(0.9, alone[0]) === 1);
  for (const own of [0, 0.3, 0.7, 0.99]) for (let past = 0.02; past <= 1; past += 0.02) assert.ok(kept(own, past) <= kept(own, past - 0.02));
  assert.ok(kept(0.99, 1) < 0.2);
});

test('nothing that runs for single drops asks its neighbours, and no number is missing', () => {
  for (const text of [WATER_GLSL, DROPS_GLSL]) assert.doesNotMatch(text, /NaN|undefined|Infinity|fwidth\(/);
  assert.ok(DROPS_GLSL.includes('vec4 dropLight(') && WATER_GLSL.includes('Water wetAt('));
});

test('the wind never decides which drops there are, so none appears because the car speeds up', () => {
  const picks = WATER_GLSL.split('\n').filter((line) => /glassDice\(|glassHash\(|floor\(/.test(line));
  assert.ok(picks.length > 8 && WATER_GLSL.includes('uGlassWind * '));
  for (const line of picks) assert.ok(!line.includes('uGlassWind'), line);
});

test('in the sun the glass keeps few beads, hardly a large drop, and none is drawn out long', () => {
  const { sunned } = DROPS;
  assert.ok(sunned.specks > sunned.drops && sunned.specks < 0.6 && sunned.drops < 0.25 && sunned.runs < 0.5 && sunned.stretch < 1 && sunned.seconds > 1 && sunned.seconds < 8);
  assert.ok(WATER_GLSL.includes('uniform float uGlassDry;') && WATER_GLSL.includes('place.y * place.y, uGlassDry)'));
});
