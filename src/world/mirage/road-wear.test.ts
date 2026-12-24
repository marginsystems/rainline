import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JUMP, MIRAGE_COAST, STATION, WIDTH } from '../../../sim/mirage/course.ts';
import { buildTrack, sampleAt } from '../../../sim/track.ts';
import { SHUTTER } from '../../render/camera-shutter.ts';
import { SOFT_GRAIN } from '../road-material.ts';
import { FIRE_ON_ROAD, PAINT_WEAR_BODY, PAINT_WEAR_PARS, planRoadLine, plateWearPars, ROAD_LINE, ROAD_WEAR, ROAD_WEAR_BODY, ROAD_WEAR_PARS, ROAD_WEAR_VERTEX, ROAD_WET_BODY } from './road-wear.ts';

const track = buildTrack(MIRAGE_COAST), line = planRoadLine(track), stations = Array.from({ length: Math.floor(track.length / 10) }, (_, i) => i * 10);
const bendAt = (station: number): number => Math.abs(sampleAt(track, Math.round(station / track.spacing)).curvature);
const REACH = 1.7, GLSL = { ROAD_WEAR_PARS, ROAD_WEAR_BODY, ROAD_WET_BODY, PAINT_WEAR_PARS, PAINT_WEAR_BODY, FIRE_ON_ROAD, plates: plateWearPars(track.length) };

test('the rubber line stays between the edge lines and never jumps sideways', () => {
  for (const station of stations) {
    const { lateral, load } = line(station), next = line(station + 2);
    assert.ok(Math.abs(lateral) + ROAD_WEAR.rubber.wide < WIDTH.road, `${station}: ${lateral}`);
    assert.ok(load >= ROAD_LINE.easy && load <= 1, `${station}: ${load}`);
    assert.ok(Math.abs(next.lateral - lateral) < 0.5 && Math.abs(next.load - load) < 0.45, `${station}`);
  }
});

test('the road carries more rubber through a bend and where cars land than along a straight', () => {
  const bends = stations.filter((station) => bendAt(station) > ROAD_LINE.corner[1]), straights = stations.filter((station) => [-12, 0, 12, 24, 36, 48].every((away) => bendAt((station + away + track.length) % track.length) < ROAD_LINE.corner[0]));
  const mean = (places: readonly number[]): number => places.reduce((sum, station) => sum + line(station).load, 0) / places.length;
  assert.ok(bends.length > 3 && straights.length > 3, `${bends.length} bends, ${straights.length} straights`);
  assert.ok(mean(bends) > 0.6 && mean(bends) > mean(straights) + 0.3, `${mean(bends)} ${mean(straights)}`);
  assert.ok(line(STATION.rampTo + JUMP.metres + ROAD_LINE.landing.full).load > 0.9);
});

test('what runs along the road is longer than the way a car goes while one picture is taken', () => {
  const { sway, wheel, oil, marks, patch, joint, strip } = ROAD_WEAR;
  for (const metres of [sway.run, wheel.run, oil.run, ...marks.runs, patch.every, joint.run, joint.runs, strip.run]) assert.ok(metres > REACH * 3, String(metres));
});

test('the soft patches of the road are as wide as they are long and do not come back within sight', () => {
  const { across: [ax, ay], along: [bx, by] } = ROAD_WEAR.broad, stretch = Math.hypot(ax, ay) / Math.hypot(bx, by), whole = ax * by - bx * ay;
  assert.ok(stretch > 0.6 && stretch < 1.6, `${stretch}`);
  for (let i = -4; i <= 4; i++) {
    for (let k = -4; k <= 4; k++) {
      const aside = (i * by - k * bx) / whole, ahead = (k * ax - i * ay) / whole;
      if (i || k) assert.ok(Math.abs(aside) > 2 || Math.abs(ahead) > 60, `${i} ${k}: ${aside} ${ahead}`);
    }
  }
});

test('the wheel tracks are only a little darker and shinier than the road between them', () => {
  const { shine, wheel, traffic, strip } = ROAD_WEAR;
  shine.worn.forEach((worn, i) => assert.ok(worn - (shine.rough[i] ?? 0) > 0.1 && worn - (shine.rough[i] ?? 0) < 0.25, `${i}`));
  assert.ok(wheel.dark + traffic.dark < 0.25 && strip.tone + strip.drift < 0.25);
  const [slow, fast] = ROAD_WEAR.grain.tone;
  assert.ok(slow > 0 && fast < 0 && 1 + fast > 0.5, 'the grain is strongest on a slow road and never turns inside out');
});

test('water lies in the wheel tracks and the hollows, the crowns between them stay damp, and the ground breaks both up', () => {
  const { wide, pool, small, broad, track, rubber, crown, from } = ROAD_WEAR.film, middle = (from[0] + from[1]) / 2, ground = (wide + pool + small) / 2;
  assert.ok(track - crown > middle + 0.1 && -crown < middle - 0.1, 'a track is wet and a crown damp on level ground');
  assert.ok(ground + broad > track && ground - broad > crown + middle, 'hollows fill the crowns and rises leave the tracks');
  assert.ok(rubber < track / 4 && from[1] - from[0] >= 0.2, 'a patch ends softly');
  const { film: { share, dark }, shine: { wet, damp } } = ROAD_WEAR;
  assert.ok(1 - share * dark > 0.6 && (1 - wet) / (1 - wet * damp) > 0.35, 'a pool is no dark stain on the damp stone');
  for (const name of ['resurfacing', 'drainage', 'aggregate']) assert.ok(ROAD_WET_BODY.includes(name) && !ROAD_WEAR_BODY.includes(name), `${name} is unknown to the loose plates`);
});

test('thin lines are drawn no thinner than a pixel and give up their strength instead', () => {
  assert.match(ROAD_WEAR_PARS, /min\(1\.0, wide \/ soft\)/);
  assert.match(ROAD_WEAR_BODY, /wearSoft = max\(fwidth\(wearAt\), vec2\(0\.004\)\)/);
  const calls = ROAD_WEAR_BODY.split('wearLine(').slice(1);
  assert.ok(calls.length > 2);
  for (const call of calls) assert.match(call.slice(0, call.indexOf(';')), /, wearSoft\.[xy]\)/);
  assert.match(PAINT_WEAR_BODY, /paintSoft = max\(fwidth\(vPaintAcross\), 0\.03\)/);
});

test('a drain far away darkens no more road than one nearby', () => {
  assert.match(ROAD_WEAR_BODY, /drainOver = clamp\(min\(drainAt \+ wearSoft \* 0\.5, .*\) - max\(drainAt - wearSoft \* 0\.5, .*\), vec2\(0\.0\), wearSoft\) \/ wearSoft;/);
  assert.match(ROAD_WEAR_BODY, /drainOn = drainOver\.x \* drainOver\.y \* wearDay;/);
});

test('polish and water never make the road smoother than its floor allows by day', () => {
  const { rough, wheel, traffic, oil, rubber } = ROAD_WEAR;
  assert.ok(rough.least >= 0.4 && rough.least < rough.base);
  assert.ok(rough.base - wheel.smooth - traffic.smooth - oil.smooth - rubber.smooth > 0.4);
  assert.ok(ROAD_WEAR_BODY.includes(`roughnessFactor = clamp(roughnessFactor * rough, ${rough.least}, 1.0);`));
  assert.ok(ROAD_WET_BODY.startsWith('if (uWetness > 0.0)'));
});

test('the road, its plates and its paint share one noise and leave nothing unresolved', () => {
  for (const [name, text] of Object.entries(GLSL)) {
    assert.ok(!text.includes('${') && !text.includes('NaN') && !text.includes('undefined'), name);
    assert.equal(text.split('{').length, text.split('}').length, name);
  }
  for (const text of [ROAD_WEAR_PARS, PAINT_WEAR_PARS, GLSL.plates]) assert.equal(text.split('float wearRun(').length, 2);
  assert.ok(ROAD_WEAR_VERTEX.declare.includes('varying vec2 vRaceLine;') && ROAD_WEAR_PARS.includes('varying vec2 vRaceLine;'));
  assert.ok(!GLSL.plates.includes('varying') && GLSL.plates.includes(`wearFrom = ${track.length}`));
  assert.ok(ROAD_WEAR_BODY.includes('uGrain') && GLSL.plates.includes('uGrain = 0.0'), 'a loose plate keeps its sharp grain');
});

test('a far fire costs the road nothing while it is out and never blinds it while it burns', () => {
  assert.ok(FIRE_ON_ROAD.startsWith('if (uBlaze.r > 0.0) {') && FIRE_ON_ROAD.endsWith('}'));
  assert.ok(ROAD_WEAR.fire.soft > 0 && ROAD_WEAR.fire.least + ROAD_WEAR.fire.size > 0.03);
});

test('by day tracks, oil line and paver strips give the asphalt soft bands, and none is a stripe', () => {
  const { strip, track: { dark, wide }, oil } = ROAD_WEAR.sun, lightest = 1 + strip / 2, darkest = (1 - strip / 2) * (1 - Math.max(dark, oil.dark));
  assert.ok(lightest / darkest > 1.2 && lightest / darkest < 1.4, `${lightest / darkest}`);
  assert.ok(wide > 0.4 && oil.wide > 0.4);
});

test('the short streaks of a fast dry road bridge the gaps between two looks of the shutter and stay thin', () => {
  const { size: [wide, long], most } = ROAD_WEAR.sun.streak, across = wide / SOFT_GRAIN.texels, along = long / SOFT_GRAIN.texels;
  assert.ok(along > 60 * SHUTTER.exposureSeconds / SHUTTER.velocitySamples, `${along}`);
  assert.ok(across < 0.01 && along / across < 15, `${across} ${along}`);
  assert.ok(most <= 0.3);
});

test('at speed the stones break up what a wet road mirrors, in the same thin streaks as by day', () => {
  const { size, wet, most } = ROAD_WEAR.sun.streak, look = `textureLod(map, wearAt / vec2(${size[0]}, ${size[1]}.0)`;
  assert.ok(ROAD_WET_BODY.includes(look) && ROAD_WEAR_BODY.includes(look));
  assert.ok(wet[1] > most && wet[1] <= 0.6 && /roadBroken = clamp\(.*\) \* \(uGrain \/ .*\) \* uWetness;/.test(ROAD_WET_BODY));
});

test('in the evening the sky lies on the polished tracks and on the stones, not over the whole road', () => {
  const { dusk, sun, shine, grain } = ROAD_WEAR;
  for (const k of [0, 1] as const) assert.ok(dusk.far[k] > dusk.near[k] && 1 + (0 - sun.sheen.away) * dusk.gain[k] > 0.5);
  assert.ok(dusk.near[1] < shine.rough[1] * 0.65, 'close to the car the sky is no veil');
  assert.ok(1 + grain.range[0] * dusk.grit > 0.4 && 1 + grain.range[1] * dusk.grit < 2);
});

test('the low sun shines along the polished tracks, faint from above and strong towards the horizon', () => {
  const { near, far, polish, gain, away } = ROAD_WEAR.sun.sheen;
  for (const k of [0, 1] as const) {
    assert.ok(far[k] > near[k] * 2 && gain[k] > 0);
    assert.ok(1 + (0 - away) * gain[k] > 0.5, 'the roughest asphalt still catches some light');
  }
  assert.ok(polish.fresh < 1 && polish.rubber < 1);
});

test('a seam by day wanders, breaks off and is thinner and paler than at night', () => {
  const { seam, crack, marks } = ROAD_WEAR.sun;
  assert.ok(seam.sway > ROAD_WEAR.joint.sway * 3 && seam.run > REACH * 3 && seam.every > REACH * 3);
  for (const share of [seam.keep, seam.thin, seam.pale, crack.thin, crack.pale, marks]) assert.ok(share > 0 && share < 0.8, `${share}`);
});

test('what daylight does to the road costs the night nothing', () => {
  const from = ROAD_WEAR_BODY.indexOf('if (wearDry > 0.0)');
  assert.ok(from > 0);
  for (const name of ['sunTone', 'sheenFlat', 'polish']) assert.ok(!ROAD_WEAR_BODY.slice(0, from).includes(name) && ROAD_WEAR_BODY.slice(from).includes(name), name);
});
