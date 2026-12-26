import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCraft, craftParts } from '../../sim/mirage/craft.ts';
import { MIRAGE_COAST } from '../../sim/mirage/course.ts';
import { SKY } from '../../sim/mirage/sky-way.ts';
import { drivenTrack } from '../../sim/mirage/swell.ts';
import { SKY_WAVES } from '../../sim/mirage/world.ts';
import { flySky } from '../../test/sky-run.ts';
import { drawPose } from '../world/mirage/draw-plan.ts';
import { HEAVE, settledAt } from '../world/mirage/heave.ts';
import { rampSections, slipSections } from '../world/mirage/way-deck.ts';
import { CRAFT_LOOPS, CRAFT_SOUND, createCraftEvents, createCraftMix, createWaveFront, locksAt, mixCraft, partsMoving, sectionsLocked, waveDone, type CraftLoop } from './craft-mix.ts';
import { surroundMix, type CourseSound } from './surroundings.ts';

const GROUND = { flying: false, seconds: 0, share: 0, landed: 0 } as const;
const on = (station: number, craft: CourseSound['craft'] = null): CourseSound => ({ station, lateral: 0, air: GROUND, cabin: false, pace: 1, craft });

test('over a whole flight no loop jumps, the car hands over to the jet and the jet to the boat', async () => {
  const mix = createCraftMix(), before = new Map<CraftLoop, number>(), most = new Map<CraftLoop, number>(), heard: Record<string, string[]> = { plane: [], boat: [] };
  let own = 1, tyres = Number.NaN, steps = 0;
  await flySky({ fps: 60 }, ({ car, route, rig }) => {
    const course = { ...on(route.station, route.craft), lateral: car.lateral, pace: rig.pace };
    mixCraft(course, car.speed, mix);
    const { dry, wet, gust } = surroundMix(course, car.speed, 0, true), roll = dry + wet;
    for (const name of CRAFT_LOOPS) {
      const { volume, rate } = mix.voices[name], last = before.get(name) ?? volume;
      assert.ok(Number.isFinite(volume) && volume >= 0 && volume <= 1.2 && rate > 0.4 && rate < 1.8, `${name} ${volume} ${rate}`);
      assert.ok(Math.abs(volume - last) < 0.09, `${name} at ${route.along}: ${last} to ${volume}`);
      before.set(name, volume);
      most.set(name, Math.max(most.get(name) ?? 0, volume));
    }
    assert.ok(Math.abs(mix.own - own) < 0.2, `${route.along}: ${own} to ${mix.own}`);
    if (steps++ > 0 && route.way === 'sky') assert.ok(Math.abs(roll - tyres) < 0.12, `tyres at ${route.along}: ${tyres} to ${roll}`);
    assert.ok(Number.isFinite(gust));
    own = mix.own;
    tyres = roll;
    if (route.way === 'sky' && Math.abs(route.along - SKY.crosses) < 2) heard['plane'] = CRAFT_LOOPS.filter((name) => mix.voices[name].volume > 0.12);
    if (route.along > SKY.splashes + 90 && route.along < SKY.wheels - 60) {
      heard['boat'] = CRAFT_LOOPS.filter((name) => mix.voices[name].volume > 0.12);
      assert.ok(mix.own < 0.02 && roll < 0.02, `the car is heard at sea: ${mix.own} ${roll}`);
    }
  });
  assert.deepEqual(heard['plane'], ['craft-jet-loop', 'craft-air-loop']);
  assert.ok(heard['boat']?.includes('craft-boat-loop') && heard['boat'].includes('craft-water-loop') && !heard['boat'].includes('craft-jet-loop'));
  assert.ok(own > 0.98 && (most.get('craft-servo-loop') ?? 0) > 0.3 && (most.get('craft-rise-loop') ?? 0) > 0.3);
});

test('each lock, the splash and the towers are heard once per flight', async () => {
  const events = createCraftEvents(), names: string[] = [], [, deepest] = CRAFT_SOUND.clank.rate;
  let passes = 0;
  await flySky({ fps: 60 }, ({ car, route, rig }) => events.step({ ...on(route.station, route.craft), lateral: car.lateral, pace: rig.pace }, (name, _volume, rate) => names.push(name === 'craft-latch' && rate <= deepest ? 'clank' : name), () => passes++));
  const count = (name: string): number => names.filter((one) => one === name).length;
  assert.equal(count('craft-latch'), 8);
  assert.ok(count('clank') > 30, `${count('clank')} clanks`);
  assert.equal(count('craft-hull'), 2);
  assert.equal(count('craft-lock'), 2);
  assert.equal(count('craft-splash'), 1);
  assert.equal(count('tyre-chirp'), 1);
  assert.ok(count('craft-slam') >= 1);
  assert.equal(passes, 2);
});

test('a reset plays nothing', () => {
  const events = createCraftEvents(), craft = createCraft(), names: string[] = [];
  const step = (station: number): void => events.step(on(station, craft), (name) => names.push(name), () => names.push('pass'));
  craftParts(SKY.crosses, craft.parts);
  step(SKY.crosses - 8);
  craftParts(SKY.leaps - 20, craft.parts);
  step(SKY.leaps - 20);
  craftParts(SKY.leaps + 100, craft.parts);
  step(SKY.leaps + 100);
  events.forget();
  step(SKY.wheels);
  assert.deepEqual(names, []);
});

test('the road that rises is heard on both ways, fades by itself and leaves silence', () => {
  const mix = createCraftMix(), volume = (station: number): number => mixCraft(on(station), 55, mix).voices['craft-rise-loop'].volume;
  assert.equal(volume(SKY_WAVES.fork.trigger - 5), 0);
  assert.ok(volume(SKY_WAVES.fork.trigger + 60) > 0.3);
  assert.equal(volume(waveDone('fork') + CRAFT_SOUND.rise.fades[1] + 1), 0);
  assert.ok(volume((SKY_WAVES.slip.trigger + waveDone('slip')) / 2) > 0.2);
  mixCraft(undefined, 0, mix);
  assert.ok(mix.own === 1 && CRAFT_LOOPS.every((name) => mix.voices[name].volume === 0));
});

interface Heard {
  readonly station: number;
  readonly rise: number;
  readonly locks: number;
}

function hear(name: 'fork' | 'slip', aheadAt: (station: number) => number): Heard[] {
  const mix = createCraftMix(), frontOf = createWaveFront(), events = createCraftEvents(), heard: Heard[] = [];
  let locks = 0;
  for (let station = SKY_WAVES[name].trigger - 120; station < waveDone(name) + 100; station += 0.9) {
    const course = { ...on(station), ahead: aheadAt(station) }, led = frontOf(course);
    events.step(course, (sound) => { if (sound === 'craft-lock') locks++; }, () => undefined, led);
    heard.push({ station, rise: mixCraft(course, 55, mix, led).voices['craft-rise-loop'].volume, locks });
  }
  return heard;
}

const begins = (heard: readonly Heard[]): number => heard.find(({ rise }) => rise > 0)?.station ?? Number.NaN;
const locked = (heard: readonly Heard[]): number => heard.find(({ locks }) => locks > 0)?.station ?? Number.NaN;
const loudest = (heard: readonly Heard[]): number => Math.max(...heard.map(({ rise }) => rise));

test('the road is heard rising in front of the car that leads, softer from farther behind', () => {
  for (const name of ['fork', 'slip'] as const) {
    const alone = hear(name, () => 0), behind = hear(name, () => 60);
    for (const [heard, lead] of [[alone, 0], [behind, 60]] as const) {
      assert.ok(Math.abs(begins(heard) + lead - SKY_WAVES[name].trigger) < 1, `${name} begins at ${begins(heard)} with ${lead} ahead`);
      assert.ok(Math.abs(locked(heard) + lead - locksAt(name)) < 1, `${name} locks at ${locked(heard)} with ${lead} ahead`);
      assert.equal(heard.at(-1)?.locks, 1);
      assert.equal(heard.at(-1)?.rise, 0);
    }
    assert.ok(loudest(behind) < loudest(alone) && loudest(behind) > 0.2, `${name} ${loudest(behind)} ${loudest(alone)}`);
  }
});

test('the lock falls when the last piece of each deck comes to rest', () => {
  const main = drivenTrack(MIRAGE_COAST), pose = { up: 0, open: 0 }, lock = locksAt('fork');
  assert.ok(drawPose(lock - 1, pose).open > 0 && drawPose(lock, pose).open === 0, `the leaf is not at rest at ${lock}`);
  const slip = settledAt(HEAVE.waves.slip, slipSections(main).at(-1)?.main ?? Number.NaN);
  assert.ok(Math.abs(slip - locksAt('slip')) < 5, `slip rests at ${slip} and is heard at ${locksAt('slip')}`);
});

test('every section of both decks locks with a clank of its own, in step with the picture', () => {
  const track = drivenTrack(MIRAGE_COAST), { clank, waves } = CRAFT_SOUND, { trigger } = waves.fork;
  for (const [name, sections] of [['fork', rampSections(track).filter(({ to }) => to <= SKY.climbs)], ['slip', slipSections(track)]] as const) {
    const settles = sections.map(({ main }) => settledAt(waves[name], main)), locked = settles.map((led) => sectionsLocked(name, led + 3));
    assert.ok(Math.abs(sections.length - sectionsLocked(name, SKY.merges)) <= 1, `${name}: ${sections.length} sections, ${sectionsLocked(name, SKY.merges)} clanks`);
    locked.forEach((count, i) => assert.ok(Math.abs(count - i - 1) <= 1, `${name} section ${i} settles as clank ${count}`));
  }
  const events = createCraftEvents(), heard: { readonly at: number; readonly volume: number; readonly rate: number; readonly pan: number }[] = [];
  for (let station = trigger - 20; station < waveDone('fork') + 40; station += 0.5) events.step(on(station), (sound, volume, rate, pan) => { if (sound === 'craft-latch') heard.push({ at: station, volume, rate, pan }); }, () => undefined);
  assert.equal(heard.length, sectionsLocked('fork', SKY.merges));
  heard.forEach(({ at, volume, rate, pan }, i) => {
    const last = heard[i - 1];
    assert.ok(volume > 0.1 && volume < 0.4 && rate >= clank.rate[0] && rate <= clank.rate[1], `clank ${i}: ${volume} ${rate}`);
    if (last) assert.ok(at - last.at > 5 && at - last.at < 10 && Math.abs(rate - last.rate) > 0.02 && pan === -last.pan, `clank ${i} sounds like the one before`);
  });
  const still = createCraftEvents(), names: string[] = [];
  for (const station of [trigger + 90, trigger + 90, trigger + 90.2, SKY.leaps + 200]) still.step(on(station), (sound) => names.push(sound), () => undefined);
  assert.ok(names.length <= 1, 'standing still or a reset clanks');
});

test('a leader that spins, falls back or is put far ahead restarts nothing and cuts nothing off', () => {
  for (const name of ['fork', 'slip'] as const) {
    const { trigger } = SKY_WAVES[name], middle = (trigger + waveDone(name)) / 2;
    const flutters = hear(name, (station) => (station < middle - 90 ? 60 : station < middle ? 8 : station < middle + 20 ? 40 : 0));
    assert.equal(flutters.at(-1)?.locks, 1);
    for (const [i, { station, rise }] of flutters.entries()) assert.ok(Math.abs(rise - (flutters[i - 1]?.rise ?? rise)) < 0.12, `${name} jumps to ${rise} at ${station}`);
    const overtaken = hear(name, (station) => (station < trigger - 40 ? 0 : 200));
    assert.ok((overtaken.at(-1)?.locks ?? 9) <= 1);
  }
});

test('the servos are heard only while a part moves', () => {
  const craft = createCraft();
  craftParts(SKY.crosses, craft.parts);
  assert.equal(partsMoving(craft.parts), 0);
  craftParts(SKY.leaps + 30, craft.parts);
  assert.ok(partsMoving(craft.parts) > 0.5);
});
