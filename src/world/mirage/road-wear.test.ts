import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { JUMP, MIRAGE_COAST, STATION, WIDTH } from '../../../sim/mirage/course.ts';
import { planRaceLine } from '../../../sim/mirage/race-line.ts';
import { ROAD_TRAFFIC } from '../../../sim/mirage/road-traffic.ts';
import { buildTrack, sampleAt } from '../../../sim/track.ts';
import { SHUTTER } from '../../render/camera-shutter.ts';
import { ROAD, SOFT_GRAIN } from '../road-material.ts';
import { GROUND } from './ground.ts';
import { OPENINGS } from './openings.ts';
import { FIRE_ON_ROAD, GOAL_SQUARE, PAINT_WEAR, PAINT_WEAR_BODY, PAINT_WEAR_PARS, planRoadLine, plateWearPars, ROAD_HUE, ROAD_LINE, ROAD_WEAR, ROAD_WEAR_BODY, ROAD_WEAR_PARS, ROAD_WEAR_VERTEX, ROAD_WET_BODY } from './road-wear.ts';

const track = buildTrack(MIRAGE_COAST), line = planRoadLine(track), stations = Array.from({ length: Math.floor(track.length / 10) }, (_, i) => i * 10);
const bendAt = (station: number): number => Math.abs(sampleAt(track, Math.round(station / track.spacing)).curvature);
const REACH = 1.7, GLSL = { ROAD_WEAR_PARS, ROAD_WEAR_BODY, ROAD_WET_BODY, PAINT_WEAR_PARS, PAINT_WEAR_BODY, FIRE_ON_ROAD, ROAD_HUE, plates: plateWearPars(track.length) };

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
  const { sway, wheel, oil, marks, patch, joint, strip, sun } = ROAD_WEAR;
  for (const metres of [sway.run, wheel.run, oil.run, ...marks.runs, patch.every, joint.run, joint.runs, strip.run, sun.seam.every, sun.seam.run, sun.rut.run, sun.track.run, sun.oil.run, ...sun.tyre.runs, sun.mend.half[0] * 2]) assert.ok(metres > REACH * 3, String(metres));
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
  assert.ok(slow > 0 && fast < 0 && 1 + fast > 0.2 && 1 + fast < 0.4, 'the grain is strongest on a slow road, all but gone on a fast one and never turns inside out');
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
  assert.ok(ROAD_WEAR_BODY.includes('uGrain') && !GLSL.plates.includes('uGrain ='), 'a loose plate runs into streaks with the road');
});

test('a far fire costs the road nothing while it is out and never blinds it while it burns', () => {
  assert.ok(FIRE_ON_ROAD.startsWith('if (uBlaze.r > 0.0) {') && FIRE_ON_ROAD.endsWith('}'));
  assert.ok(ROAD_WEAR.fire.soft > 0 && ROAD_WEAR.fire.least + ROAD_WEAR.fire.size > 0.03);
});

test('the streak of the fire breaks up where the water film ends instead of being one bright patch', () => {
  const { size, least, gain, soft } = ROAD_WEAR.fire, low = 0.12, seen = 0.09, lit = 3.4;
  const held = (roughness: number): number => {
    const a2 = (Math.max(roughness * roughness, least) + size) ** 2, smith = (up: number): number => Math.sqrt(a2 + (1 - a2) * up * up);
    const shine = lit * gain * low * 0.5 / (low * smith(seen) + seen * smith(low)) / (Math.PI * a2);
    return shine / (1 + shine * soft);
  };
  assert.ok(held(0.25) > held(0.55) * 2.5 && held(0.55) > held(0.75) * 2, `${held(0.25)} ${held(0.55)} ${held(0.75)}`);
  assert.ok(held(0.12) < 1);
});

test('by day tracks, oil line and paver strips give the asphalt soft bands, and none is a stripe', () => {
  const { strip, rut, oil } = ROAD_WEAR.sun, lightest = 1 + strip / 2, darkest = (1 - strip / 2) * (1 - Math.max(rut.dark, oil.dark));
  assert.ok(lightest / darkest > 1.12 && lightest / darkest < 1.4, `${lightest / darkest}`);
  assert.ok(rut.core * 2 + rut.soft > 0.4 && rut.soft > 0.25 && oil.wide > 0.4);
});

test('by day two worn tracks run side by side in every lane, as far apart as the wheels of a car, and never touch the lines', () => {
  const { rut, worn } = ROAD_WEAR.sun, outside = rut.away + rut.sway / 2 + rut.core + rut.soft;
  assert.ok(rut.away * 2 > 1.5 && rut.away * 2 < 2 && rut.away - rut.sway / 2 - rut.core - rut.soft > 0.1, 'the middle of the lane stays between them');
  assert.ok(outside < GROUND.laneLateral - GROUND.lineWidth && ROAD_WEAR.lane / 2 - outside > 0.3, `${outside}`);
  assert.ok(worn < 0.5 && ROAD_WEAR_BODY.includes(`mix(${worn}, 1.0, uTurn)`), 'the wide tracks of the night step back, two of them would blur each other');
});

test('one paver strip is a little darker than its neighbour and the step follows the seam between them', () => {
  assert.ok(ROAD_WEAR.sun.strip > 0.05 && ROAD_WEAR.sun.strip < 0.12);
  assert.match(ROAD_WEAR_BODY, /seamSoft = max\([\d.]+, wearSoft\.x\), .* smoothstep\(-seamSoft, seamSoft, jointAway\)\);/);
});

test('asphalt shines towards the sun at a flat angle and is darker and rougher with the sun behind', () => {
  const { glow, rut, sheen } = ROAD_WEAR.sun;
  assert.ok(glow.tone.every((share) => share > 0 && share <= 0.1), 'the road as a whole stays as bright as it was');
  for (const k of [0, 1] as const) assert.ok(1 - glow.shade[k] > 0.5 && (1 + glow.shine[k]) * (1 + (1 - sheen.away) * sheen.gain[k]) < 2.6);
  assert.ok(0.72 ** glow.glare < 0.2 && glow.glare > glow.curve * 2, 'with the sun at the side the tracks stay dark, their shine would cancel them out');
  assert.ok(rut.smooth > 0 && glow.rough > 0 && glow.rough < 0.1);
  assert.match(ROAD_WEAR_BODY, /sunFacing = pow\(max\(sunTowards, 0\.0\), [\d.]+\) \* sheenFlat, sunGlare = pow\(max\(sunTowards, 0\.0\), [\d.]+\) \* sheenFlat \* sheenFlat, sunBehind = max\(-sunAhead, 0\.0\) \* sheenFlat;/);
  assert.match(ROAD_WEAR_BODY, /\(polish - [\d.]+\) \* sunGlare \* vec2/);
});

test('what changes along the road fades into its average before a pixel covers more than one change', () => {
  const [from, gone] = ROAD_WEAR.slow, calls = ROAD_WEAR_BODY.split('wearRun(').length - 1;
  assert.ok(from < 0.5 && gone <= 1);
  assert.equal(calls, 1, 'only the ragged edge of a cross seam is read without it');
  assert.ok(ROAD_WEAR_BODY.split('wearSlow(vec2(wearAt.y, wearSoft.y) / ').length > 15);
});

test('a red lamp on the wet road stays red, also where it lies on the blue of the sky', () => {
  const { warm, cool } = ROAD_WEAR.hue, ease = (from: number, to: number, value: number): number => { const t = Math.min(1, Math.max(0, (value - from) / (to - from))); return t * t * (3 - 2 * t); };
  const held = ([r, g, b]: readonly [number, number, number]): number => b + (Math.min(b, g * cool) - b) * ease(g * warm[0], g * warm[1] + 0.002, r);
  assert.ok(held([0.08, 0.03, 0.045]) < 0.03 && held([0.08, 0.03, 0.045]) * 1.13 < 0.03);
  assert.equal(held([0.02, 0.03, 0.07]), 0.07);
  for (const lamp of [[0.054, 0.04, 0.032], [0.06, 0.04, 0.018]] as const) assert.equal(held(lamp), lamp[2], 'warm lamp light keeps its colour');
  assert.ok(ROAD_HUE.startsWith('if (uWetness > 0.0)'));
});

test('the streaks bridge the gaps between two looks of the shutter, and by day they are broad, faint bands and never like combed hair', () => {
  const { size: [wide, long], least, gain, most, wet } = ROAD_WEAR.sun.streak, across = wide / SOFT_GRAIN.texels, along = long / SOFT_GRAIN.texels;
  assert.ok(along > 60 * SHUTTER.exposureSeconds / SHUTTER.velocitySamples, `${along}`);
  assert.ok(across < 0.01 && along / across < 15, `${across} ${along}`);
  assert.ok(least >= 0.25 && least <= 0.45 && most <= 0.08 && gain < 0.7, `${least} ${most} ${gain}`);
  assert.ok(ROAD_WEAR_BODY.includes(`, ${(least / across).toFixed(2)}))).g`) && ROAD_WET_BODY.includes(`, ${(wet.least / across).toFixed(2)}))).g`), 'neither a dry nor a wet road draws a line thinner than its own');
});

test('soft marbling runs along the daylight road, wider than a tyre and longer than the way a car goes while one picture is taken', () => {
  const { size: [wide, long], least, gain, most } = ROAD_WEAR.sun.marble, stretch = long / wide;
  assert.ok(least >= 0.25 && least <= 0.4 && least * stretch > REACH * 2 && stretch < 30, `${least * stretch}`);
  assert.ok(gain <= 0.8 && most <= 0.16 && ROAD_WEAR_BODY.includes(`textureLod(map, wearAt / vec2(${wide}.0, ${long}.0)`));
});

test('a fast dry road loses its stones, a car standing still sees every one of them', () => {
  const { grain, sun } = ROAD_WEAR;
  assert.ok(1 + sun.grain < 0.6 && 1 + sun.grain > 0.2 && sun.flat < 1);
  assert.ok(ROAD_WEAR_BODY.includes(`mix(mix(${grain.tone[0]}, mix(${sun.grain}, ${grain.tone[1]}, uTurn), uGrain / ${SOFT_GRAIN.most})`), 'the speed alone takes the stones away');
  assert.ok(ROAD_WEAR_BODY.includes(`(uGrain / ${SOFT_GRAIN.most}) * ${sun.flat} * wearDry`));
  assert.ok(grain.tone[0] + sun.stones.gain < 1 && 1 + sun.grain + sun.stones.gain * (1 - sun.stones.rush) < 0.7 && sun.stones.seen[1] < 0.2, 'right around a slow car the stones are coarse, on a fast one they stay quiet');
});

test('at speed the stones break up what a wet road mirrors in soft streaks a hand wide, never like combed hair', () => {
  const { size, wet, most } = ROAD_WEAR.sun.streak, look = `textureLod(map, wearAt / vec2(${size[0]}, ${size[1]}.0)`;
  assert.ok(ROAD_WET_BODY.includes(look) && ROAD_WEAR_BODY.includes(look));
  assert.ok(wet.least >= 0.08 && wet.least <= 0.15 && wet.gain <= 1 && wet.most > most && wet.most <= 0.25 && /roadBroken = clamp\(.*\) \* \(uGrain \/ .*\) \* uWetness;/.test(ROAD_WET_BODY));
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
    assert.ok(far[k] > near[k] * 1.7 && gain[k] > 0);
    assert.ok(1 + (0 - away) * gain[k] > 0.25, 'the roughest asphalt still catches some light');
  }
  assert.ok(polish.fresh < 1 && polish.rubber < 1);
});

test('by day a few long seams wander along the road, thin and faded, never a painted black stripe', () => {
  const { seam, crack, marks } = ROAD_WEAR.sun;
  assert.ok(seam.sway > ROAD_WEAR.joint.sway * 3 && seam.run > REACH * 3 && seam.every > REACH * 10);
  assert.ok(seam.wide[0] >= 0.03 && seam.wide[1] > seam.wide[0] && seam.wide[1] <= 0.08 && seam.broken[0] > 0.3 && seam.broken[1] > 0.55, 'a joint of the paver opens and closes along the road');
  for (const share of [seam.solid, crack.pale]) assert.ok(share > 0.7 && share <= 1, `${share}`);
  assert.ok(seam.pale > 0.4 && seam.pale < 0.65 && ROAD_WEAR.sun.mend.sealed < 0.5);
  assert.ok(crack.thin < 0.8 && marks < 0.8);
});

test('a repair is a clean cut strip inside its lane with a line of tar around it, and no two follow at the same distance', () => {
  const { mend, cut } = ROAD_WEAR.sun, lane = ROAD_WEAR.strip.wide;
  assert.ok(mend.half[1] * 2 < mend.every * 0.6 && mend.half[1] > mend.half[0] * 3 && mend.share < 0.6);
  for (const place of mend.place) assert.ok(Math.min(place, 1 - place) * lane > mend.wide[1], `${place}`);
  assert.ok(mend.tones[0] < 0.85 && mend.tones[1] < 1.2 && mend.seal > 0.05 && mend.seal < 0.16 && cut < 0.1);
  assert.match(ROAD_WEAR_BODY, /mendRun = wearAt\.y \/ [\d.]+ \+ wearHash\(stripWho/);
  assert.match(ROAD_WEAR_BODY, /mendSeal \* [\d.]+ \* wearDry/);
});

test('tyres leave long narrow marks before and through the bends, few along a straight, none at night', () => {
  const { tyre } = ROAD_WEAR.sun, chance = (load: number): number => Math.min(1, Math.max(0, load * tyre.share + tyre.base));
  assert.ok(chance(1) > 0.9 && chance(ROAD_LINE.easy) < 0.2 && chance(ROAD_LINE.easy) > 0.05);
  assert.ok(tyre.dark > 0.3 && tyre.dark < 0.5, 'a mark is worn rubber, not a stripe of tar');
  assert.ok(tyre.wide + tyre.soft * 2 > 0.25 && tyre.wide + tyre.soft * 2 < 0.4, 'as wide as a tyre');
  assert.ok(new Set(tyre.runs).size === tyre.runs.length && tyre.runs.every((run) => run > 50));
  assert.match(ROAD_WEAR_BODY, /tyreSoft = max\(wearSoft\.x, [\d.]+\), tyres = .* \* wearDay;/);
  for (const text of [ROAD_WEAR_PARS, GLSL.plates]) assert.equal(text.split('float wearTyre(').length, 2);
});

test('the daylight road is as bright as worn asphalt really is, and neither blue nor brown', () => {
  const laid = new THREE.Color(ROAD.tint).toArray().map((share, i) => share * ROAD_WEAR.grain.middle * (ROAD_WEAR.day[i] ?? 0) * (GROUND.dayGain.road[i] ?? 0));
  assert.ok(Math.min(...laid) > 0.09 && Math.max(...laid) < 0.14 && Math.max(...laid) / Math.min(...laid) < 1.12, `${laid}`);
});

test('all three lanes carry wheel tracks: traffic keeps to the outer two and the race line runs down the middle one', () => {
  const race = planRaceLine(track), middle = stations.filter((station) => Math.abs(race.offsetAt(station)) < GROUND.laneLateral);
  assert.ok(middle.length > stations.length / 2, `${middle.length} of ${stations.length}`);
  for (const lane of [-ROAD_TRAFFIC.lane, 0, ROAD_TRAFFIC.lane]) assert.equal(lane % ROAD_WEAR.lane === 0, true, `${lane}`);
});

test('the road has three lanes, traffic wears and drives the middle of the outer ones, and beyond the edge lines sand takes over', () => {
  const { lane, strip, verge, dust } = ROAD_WEAR, { laneLateral, lineLateral, lineWidth } = GROUND;
  assert.ok(Math.abs((laneLateral + lineLateral) / 2 - ROAD_TRAFFIC.lane) < 0.05 && lane === ROAD_TRAFFIC.lane, 'traffic keeps to the middle of its lane');
  assert.ok(Math.abs(laneLateral * 2 - (lineLateral - laneLateral)) < 0.5, 'the three lanes are about as wide as each other');
  for (const side of [-1, 1]) {
    const seam = (side * laneLateral - strip.shift) / strip.wide, away = Math.abs(seam - Math.round(seam)) * strip.wide;
    assert.ok(away > lineWidth / 2 && away < 0.3, `a paver joint runs beside the line at ${side * laneLateral}: ${away}`);
  }
  assert.ok(verge.from > lineLateral + lineWidth && verge.from + dust.reach[0] > lineLateral + 1 && verge.from + dust.reach[1] < GROUND.edge - 1.5, 'a strip of asphalt is left beside the line');
});

test('what daylight does to the road costs the night nothing', () => {
  const from = ROAD_WEAR_BODY.indexOf('if (wearDry > 0.0)');
  assert.ok(from > 0);
  for (const name of ['sunTone', 'sunRut', 'sunFacing', 'sheenFlat', 'polish', 'mended', 'tyres']) assert.ok(!ROAD_WEAR_BODY.slice(0, from).includes(name) && ROAD_WEAR_BODY.slice(from).includes(name), name);
});

test('the chequered line lies on the finish between the edge lines, clear of the dashes, and fades to an even grey far away', () => {
  const { goal } = ROAD_WEAR, half = goal.rows * GOAL_SQUARE / 2, from = STATION.shoreFrom, [painted, every] = GROUND.dash;
  assert.ok(Math.abs(goal.at - track.length) < 0.01, `${track.length}`);
  assert.ok(goal.half <= GROUND.lineLateral - (GROUND.lineWidth + GROUND.lineBolderByDay) / 2 + 1e-9 && goal.across % 2 === 0 && goal.rows % 2 === 0);
  for (const edge of [goal.at - half, goal.at, goal.at + half]) assert.ok((edge - from) % every > painted, `${edge}`);
  assert.ok(ROAD_WEAR_BODY.includes(`goalAt = vec2(wearAt.x, wearAt.y - ${goal.at})`) && ROAD_WEAR_BODY.includes('goalOver.x * goalOver.y * wearDry'));
  const grey = (cell: number, soft: number): number => 2 * (Math.abs((cell - soft / 2) / 2 - Math.floor((cell - soft / 2) / 2) - 0.5) - Math.abs((cell + soft / 2) / 2 - Math.floor((cell + soft / 2) / 2) - 0.5)) / soft;
  assert.ok(Math.abs(Math.abs(grey(0.5, 0.01)) - 1) < 1e-6 && Math.abs(grey(0.3, 40)) < 0.06);
});

test('no gutter stays wet where the barrier beside it is gone', () => {
  const { runsOff: [begins, gone, back, whole], edgeAt } = ROAD_WEAR.film, [from, until] = OPENINGS.barrier;
  assert.ok(begins < from && gone > from - 2 && gone < from + 4 && back > gone + 40 && back < until && whole > until && whole < until + 4);
  assert.ok(ROAD_WEAR.verge.from + edgeAt[0] < GROUND.edge);
  assert.ok(ROAD_WET_BODY.includes(`edgeOpen = step(0.0, wearAt.x) * smoothstep(${begins}.0, ${gone}.0, vStation.x)`) && ROAD_WET_BODY.includes('* (1.0 - edgeOpen) * '));
});

test('the wet road at night is dark cool stone: strong lamp light is held back, faint light is not', () => {
  const { tone, held, stones } = ROAD_WEAR.night, seen = (light: number): number => light / (1 + light * held);
  assert.ok(tone[0] < tone[1] && tone[1] < tone[2] && tone[0] > 0.5 && tone[2] < 1 && tone[2] / tone[0] < 1.5);
  assert.ok(seen(0.05) > 0.045 && seen(2) < 1 && seen(2) > seen(1) && seen(1) > seen(0.5), 'under a lamp the road is still the brighter place');
  assert.ok(stones > 0 && stones * 3 < 1, 'no stone turns black');
  assert.ok(ROAD_WET_BODY.includes('vBakeNight.rgb * vBakeNight.rgb') && ROAD_WET_BODY.includes('), uWetness);') && !ROAD_WEAR_BODY.includes('stones'));
});

test('a line on the wet road is worn paint on stones, not a clean white strip, and strong lamp light does not burn it out', () => {
  const { night: { tone, held }, stones: { wide, across, along, from, ragged, share, pits }, kept } = PAINT_WEAR;
  assert.equal(wide, GROUND.lineWidth);
  assert.ok(across / wide > 6 * along, 'its stones run with the road like those of the asphalt');
  assert.ok(ragged < from[1] && ragged > from[0], 'the edge breaks up without being eaten away');
  assert.ok(share < 0.7 && pits < 0.2 && kept <= 1 && tone / (1 + 2 * held) > 0.25, 'the line still leads the way');
  assert.ok(PAINT_WEAR_BODY.includes('if (uWetness * uStreaks > 0.0) {') && PAINT_WEAR_BODY.includes('max(paintFine.x, paintFine.y)'), 'a dry road and a phone keep their lines, and no stone is finer than a pixel');
});
