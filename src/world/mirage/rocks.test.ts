import assert from 'node:assert/strict';
import { test } from 'node:test';
import { facedToRoad, ROCKS, ROCK_FRAGMENT, ROCK_LIT, ROCK_SKIN, ROCK_VERTEX, SEAT, SEAT_GLSL, seatOf, standingOf } from './rocks.ts';

test('the cliff itself, the hillside and the sea side keep their place', () => {
  assert.equal(standingOf('long', 13.4, -0.75, 1.02), 'wall');
  for (const lateral of [-14, 3, 25]) assert.equal(standingOf('round', lateral, 0.7, 1.28), 'free');
  for (const standing of ['wall', 'free', 'loose'] as const) assert.deepEqual(seatOf(standing, 14, 0.7), { back: 0, down: 0 });
});

test('a rock whose foot hangs over the road verge goes down into the ground', () => {
  for (const foot of [-0.4, 0.2, 0.72, 1.4]) {
    const { back, down } = seatOf('leaning', 14.4, foot);
    assert.ok(Math.abs(foot - down - SEAT.foot) < 1e-9, `${foot} ${down}`);
    assert.ok(back >= 0 && back <= SEAT.most);
  }
  assert.equal(seatOf('leaning', 14.4, -1).down, 0);
});

test('a rock in front of the cliff goes back into it, more the higher it hangs', () => {
  const high = seatOf('leaning', 15.2, 5).back, low = seatOf('leaning', 15.2, 3).back;
  assert.ok(high > low && high > 1, `${high} ${low}`);
  assert.equal(seatOf('leaning', 19.2, 4).back, 0);
  for (const [lateral, foot] of [[13.2, -0.5], [15.8, 4.9], [16.5, 5.5]] as const) {
    const { back, down } = seatOf('leaning', lateral, foot);
    assert.ok(back === SEAT.most || lateral + back >= SEAT.face + SEAT.lean * (foot - down - SEAT.from) + SEAT.into - 1e-9);
  }
});

test('the stack of round boulders leans back with the cliff instead of hanging over it', () => {
  assert.ok(ROCKS.stacked.round > 0.35 && ROCKS.stacked.long === 0);
  assert.ok(SEAT_GLSL.body.includes('uStoneLean * position.y') && ROCK_VERTEX.body.startsWith(SEAT_GLSL.body));
});

test('the thin shelf on top of a cliff scan sinks into it, and no other stone is touched', () => {
  const { crest, crestSunk: { share, sway } } = ROCKS, tall = { long: 7.2, round: 5, layer: 3.6, ledge: 2.5 };
  assert.ok(crest.long + sway < tall.long && share > 0.6 && share < 1);
  for (const set of ['round', 'layer', 'ledge'] as const) assert.ok(crest[set] - sway > tall[set], set);
  assert.ok(SEAT_GLSL.body.includes('max(position.y - uStoneCrest - '));
});

test('loose stones never show their hollow back', () => {
  assert.equal(standingOf('round', 13.2, -0.5, 0.3), 'loose');
  for (const wall of [-2.9, 0.4, 3]) for (let off = -3; off <= 3; off += 0.4) {
    const turned = Math.atan2(Math.sin(wall + off + facedToRoad(wall + off, wall) - wall), Math.cos(wall + off + facedToRoad(wall + off, wall) - wall));
    assert.ok(Math.abs(turned) <= SEAT.turned + 1e-9, `${turned}`);
  }
  assert.ok(Math.abs(facedToRoad(1.3, 1)) < 1e-9);
});

test('cracks stay darker than faces but never turn black, and the shade is cool above and warm below', () => {
  const { bounce, crack, fill, grain } = ROCK_SKIN, darkest = Math.min(...crack.tint) * grain.dark * crack.least;
  assert.ok(darkest < 0.55 * grain.light && darkest > 0.3, String(darkest));
  assert.ok(crack.tint[0] > crack.tint[2] && bounce.colour[0] > bounce.colour[2]);
  assert.ok(fill.sky[2] > fill.sky[0] && fill.ground[0] > fill.ground[2] && fill.sky[1] > fill.ground[1]);
});

test('a rock face reads as one mass: it varies more over many metres than from stone to stone', () => {
  const { mass, tone, beds } = ROCK_SKIN;
  assert.ok(mass.light / mass.dark > 1.3 * tone.most / tone.least);
  assert.ok(beds.wide > beds.own + beds.share);
});

test('its shader writes every number as a decimal and names nothing twice', () => {
  for (const glsl of [ROCK_FRAGMENT, ROCK_LIT, ROCK_VERTEX.body]) {
    assert.deepEqual(glsl.replace(/\[\d\]/g, '').match(/(?<![\w.])\d+(?![\w.])/g), null);
    assert.ok(!/undefined|NaN/.test(glsl));
    const names = [...glsl.matchAll(/(?:^|[;{}\n]|, )\s*(?:float |vec[234] |mat[23] )?(stone\w+) = /g)].map(([, name]) => name).filter((name) => name !== 'stoneDust');
    assert.equal(new Set(names).size, names.length, names.join(' '));
  }
});
