import assert from 'node:assert/strict';
import { test } from 'node:test';
import { glslNumber } from './glsl.ts';
import { DAY } from './sky.ts';
import { TOWN_BAYS } from './town-bays.ts';
import { TOWN_PAINT } from './town-paint.ts';
import { TOWN_FRAGMENT, TOWN_LIGHT, TOWN_OCCLUDED, TOWN_PARS, TOWN_SKIN, TOWN_VERTEX, townLevel } from './town-skin.ts';

const shaders = { houses: TOWN_FRAGMENT, light: TOWN_LIGHT, occluded: TOWN_OCCLUDED, declare: TOWN_PARS };

test('windows, frames, sills and tiles fade into their mean with the distance, slowly and only by day', () => {
  const { faint } = TOWN_SKIN;
  assert.ok(faint.from > 40 && faint.to - faint.from > 150 && faint.share < 0.6 && faint.wider > 1.5 && faint.wider < 5);
  assert.match(shaders.houses, /float townFaint = .*\* \(1\.0 - uTurn\), townCrisp = 1\.0 - /);
  for (const [, name = ''] of shaders.houses.matchAll(/^float (townBelted|townLedged|townFlap|townCasing) = .*townCrisp/gm)) assert.ok(name);
  assert.equal([...shaders.houses.matchAll(/^float (?:townBelted|townLedged|townFlap|townCasing) = .*townCrisp/gm)].length, 4);
  assert.match(shaders.houses, /if \(townFaint > 0\.0\) .*texture2DGradEXT\(map, /);
});

test('the edge of a roof throws a short shade on a wall in the sun, longer the more the sun grazes it, and only by day and where no shadow map reaches', () => {
  const { brim } = TOWN_SKIN.light, long = (facing: number): number => brim.out * DAY.sun[1] / Math.max(facing, brim.least);
  assert.ok(long(0.9) > 0.15 && long(0) < 1.4 && long(0.3) > long(0.9) * 2 && brim.dark < 1 && brim.full < 1);
  assert.match(TOWN_LIGHT, /townBrim .*\* \(1\.0 - probeCast\) \* townOpen \* \(1\.0 - uDusk\);/);
});

test('every number in the town shader is written as a decimal', () => {
  for (const [name, text] of Object.entries(shaders)) for (const [found] of text.matchAll(/(?:smoothstep|clamp|mix|step|max|min|vec[234])\((?:[^()]|\([^()]*\))*\)/g)) assert.doesNotMatch(found, /(?<![\w.[])\d+(?![\w.\]])/, `${name}: ${found}`);
});

test('the shader is whole: brackets close and no value is missing', () => {
  for (const [name, text] of Object.entries(shaders)) {
    for (const [open, close] of [['(', ')'], ['{', '}'], ['[', ']']] as const) assert.equal(text.split(open).length, text.split(close).length, `${name} leaves ${open} open`);
    assert.doesNotMatch(text, /undefined|NaN/, name);
  }
});

test('a wall without a window leaves no smoothstep between two equal ends', () => {
  assert.doesNotMatch(shaders.houses, /smoothstep\(townHalf \*/);
});

const declared = (text: string): string[] => {
  let braces = 0, rounds = 0, open = false;
  const names: string[] = [];
  for (const [token] of text.replace(/#else[\s\S]*?#endif/g, '').matchAll(/[{}();,]|\b(?:float|bool|int|vec[234]) (?=\w)|\w+/g)) {
    if (token === '{') braces++;
    else if (token === '}') braces--;
    else if (token === '(') rounds++;
    else if (token === ')') rounds--;
    else if (braces > 0 || rounds > 0) continue;
    else if (token === ';') open = false;
    else if (token === ',' || token.endsWith(' ')) open = true;
    else if (open) { names.push(token); open = false; }
  }
  return names;
};

test('no name is declared twice in the whole shader', () => {
  const names = declared(`${shaders.houses}\n${shaders.light}\n${shaders.occluded}`).filter((each) => each.startsWith('town'));
  assert.ok(names.length > 40, `only ${names.length} names found`);
  assert.deepEqual(names.filter((each, at) => names.indexOf(each) !== at), []);
});

test('its names stay its own', () => {
  for (const [, name = ''] of `${shaders.houses}\n${shaders.light}\n${shaders.occluded}`.matchAll(/^\s*(?:float|bool|vec[234]) (\w+)/gm)) assert.match(name, /^town/);
  for (const [, name = ''] of TOWN_VERTEX.declare.matchAll(/varying vec\d (\w+)/g)) assert.ok(TOWN_PARS.includes(name), `${name} never reaches the pixels`);
});

test('near and far houses are one text, so they age alike, and only four short places tell them apart', () => {
  const { near, far } = TOWN_SKIN.gain;
  assert.ok(Math.max(near, far) < Math.min(near, far) * 1.1, 'neither of the two is clearly brighter');
  assert.deepEqual(townLevel(true), [1, near, TOWN_SKIN.night.room.bars]);
  assert.deepEqual(townLevel(false), [0, far, 0]);
  assert.equal(`${shaders.houses}\n${shaders.occluded}`.split('if (uTownLevel.x ').length, 5);
});

test('a near house reads its surface picture once, a far one its mask, and neither reads the picture of the other', () => {
  const [, near = '', far = ''] = /^if \(uTownLevel\.x > 0\.5\) \{\n([\s\S]*?)\n\} else (townTone = .*;)$/m.exec(shaders.houses) ?? [];
  assert.ok(near.includes('townSurface = texture2D(tTownSurface, vMapUv);') && !near.includes('tTownMask'));
  assert.ok(far.includes('texture2D(tTownMask, vMapUv)') && !far.includes('tTownSurface'));
  assert.equal(Object.values(shaders).join('\n').split('texture2D(tTownSurface').length, 2);
  assert.ok(shaders.occluded.includes('reflectedLight.indirectDiffuse *= townSurface.r;'));
});

test('stains are wide enough to be seen across the bay and fade before they are finer than a pixel', () => {
  const { age: { runs, layer, mend, seen, eave }, plaster } = TOWN_SKIN;
  assert.ok(1 / runs.size[0] > seen[0] * 3 && 1 / layer.size[0] > seen[1] * 2 && mend.least[0] * 2 > seen[0] * 2);
  assert.ok(seen[0] < seen[1] && eave.band[1] < eave.wide[1] && plaster.dampHigh[0] > 1);
});

const luma = ([r, g, b]: readonly [number, number, number]): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

test('a window is darker than its wall but no black hole: every pane mirrors the sky, and the brightest is still glass', () => {
  const { glass, stone, shutters, rows } = TOWN_SKIN;
  assert.ok(luma(glass.dark) * 10 < luma(stone.colour) && glass.behind < 0.6 && glass.drawn < 0.3);
  assert.ok(glass.least > 0.1 && glass.least < glass.most && glass.most <= glass.sheer && glass.sheer < 0.8 && rows.mirror > 0.04 && rows.mirror < glass.least);
  assert.ok(shutters.colours.every((colour) => luma(colour) < luma(stone.colour) / 2));
  assert.match(shaders.houses, /totalEmissiveRadiance \+= townMirror \* townShine \* townPane \* .* \* \(1\.0 - townCasing\);/);
});

test('a church window is dark leaded glass: its pattern melts into its mean before a pixel is as wide as a piece of it', () => {
  const { stained, glass } = TOWN_SKIN, mean = [0, 1, 2].map((part) => stained.tints.reduce((sum, tint) => sum + (tint[part] ?? 0), 0) / stained.tints.length);
  assert.ok(stained.melt[1] < stained.cell && stained.melt[0] < stained.melt[1] && stained.shine < 0.5);
  for (const [part, tone] of mean.entries()) assert.ok(Math.abs(tone - (stained.mean[part] ?? 0)) < 0.002, `${part}: ${tone.toFixed(3)}`);
  assert.ok(stained.tints.every((tint) => luma(tint) < 0.12) && luma(stained.mean) > luma(glass.dark));
});

test('the sides of a window opening lie in shade, the wall around it does not', () => {
  const { reveal } = TOWN_SKIN;
  assert.ok(reveal.side < 0.7 && reveal.side > 0.3 && reveal.aside > TOWN_BAYS.half * 2 / 255 && reveal.sunk[1] < 0.7);
  assert.match(shaders.houses, /float townInset = .*townTone\.r \* uTownLevel\.x;/);
});

test('far houses keep a sunny and a shaded side: they get less light from the street and lose it on the side away from the sun', () => {
  const { street, apart, afar } = TOWN_SKIN.light;
  assert.ok(street.kept < 0.6 && apart < 0.9 && afar > 1 && afar < 1.5 && street.far[1] - street.far[0] > 200);
});

test('a church window keeps its glass across the bay', () => {
  assert.match(shaders.houses, /float townAway = .*max\(min\(townHole \+ townFlap, 1\.0\), townTone\.b\)/);
});

test('every window has a frame, most of them light, and the frame lies where the model has it', () => {
  const { casing } = TOWN_SKIN, atlas = 4096, strips = { green: 160, white: 208, tall: 24 };
  assert.ok(Math.abs(casing.strip[0] - (1 - (strips.white + strips.tall) / atlas)) < 1e-4 && Math.abs(casing.strip[1] - (1 - strips.green / atlas)) < 1e-4);
  assert.equal(casing.paints.length, casing.sorts.length + 1);
  assert.ok(casing.sorts[0] > 0.5 && casing.paints.slice(0, 2).every((paint) => luma(paint) > 0.4) && casing.paints.slice(2).every((paint) => luma(paint) < 0.2));
});

const cover = (off: number, reach: number, wide: number): number => Math.max(Math.min(off + wide / 2, reach) - Math.max(off - wide / 2, -reach), 0) / wide;
const framed = (off: number, up: number, wide: number): number => {
  const { casing } = TOWN_SKIN, half = 0.42, tall = 0.73, glazed = cover(off, half - casing.wide, wide) * cover(up, tall - casing.wide, wide) * (1 - cover(off, casing.post, wide)) * (1 - cover(up + tall - tall * 2 * casing.cross[0], casing.rail, wide));
  return cover(off, half, wide) * cover(up, tall, wide) - glazed;
};

test('a frame is never thinner than a pixel: far away it lightens the whole window by its share', () => {
  const share = (wide: number): number => {
    let sum = 0;
    for (let off = -3; off < 3; off += 0.02) for (let up = -3; up < 3; up += 0.02) sum += framed(off, up, wide) * 0.02 * 0.02;
    return sum / (0.84 * 1.46);
  };
  const near = share(0.012);
  assert.ok(near > 0.25 && near < 0.45, near.toFixed(3));
  for (const wide of [0.15, 0.4, 0.8]) assert.ok(Math.abs(share(wide) - near) < 0.06, `${wide} m a pixel gives ${share(wide).toFixed(3)} instead of ${near.toFixed(3)}`);
  assert.ok(framed(0, 0, 0.8) < 0.6, 'and it never fills the pane');
});

test('a sill is light and throws a soft shade on the wall below it', () => {
  const { ledge, reveal } = TOWN_SKIN;
  assert.ok(luma(ledge.colour) > 0.6 && ledge.under > ledge.tall && ledge.dark < 0.6 && ledge.lowest > 0.3);
  assert.ok(reveal.deep < 0.4 && reveal.dark < 0.6);
  assert.ok(shaders.houses.indexOf('float townLedged') < shaders.houses.indexOf('vec3 townPlaster'));
});

test('air lies between the rows of houses: thicker in the street than at the roofs, never a wall of fog, and only by day', () => {
  const { mist } = TOWN_SKIN, thick = (metres: number, up: number): number => (1 - Math.exp(-Math.max(metres - mist.from, 0) / mist.metres)) * (up > mist.climbs[1] ? mist.high : 1) * mist.share;
  assert.equal(thick(40, 0), 0);
  assert.ok(thick(230, 0) > thick(200, 20) + 0.03 && thick(2000, 0) < 0.35);
  assert.match(shaders.houses, /float townMist = .*\* \(1\.0 - uTurn\) \* /);
});

test('open shutters hang beside the window they can close, and only at windows above the street', () => {
  const { flaps } = TOWN_SKIN;
  assert.ok(flaps.share > 0.5 && flaps.lost > 0 && flaps.lowest > 0.3 && flaps.rim < 1);
  assert.ok(shaders.houses.includes('float townFlapWide = min(townHalf, ') && shaders.houses.includes('* (1.0 - townShut) * townWall * step('));
});

test('plants on the walls are dark leaves, never bright green', () => {
  const { boxes, ivy } = TOWN_SKIN;
  for (const [red, green, blue] of [...boxes.leaf, ...ivy.leaf]) assert.ok(green < 0.14 && green > red && red > blue && green < red * 2);
  assert.ok(ivy.share < 0.25 && boxes.share < 0.25);
  assert.ok(ivy.beside >= 1 && ivy.beside + ivy.wide[1] < 5, 'ivy grows beside the door, on the wall');
});

test('the street and the ground give light back to every wall in the shade, warm, most at its foot, and only by day', () => {
  const { street: { foot, high, roofs } } = TOWN_SKIN.light;
  assert.ok(foot.every((part, i) => part > (high[i] ?? 1)) && foot[0] > foot[1] && foot[1] > foot[2] && high[0] > high[2] && foot[0] < 0.6 && roofs < 1);
  assert.match(TOWN_LIGHT, /irradiance \+= .*\* townOpen \* \(1\.0 - max\(townSunny, /);
});

test('walls in the shade get warm light back from the sunny ones, and the night stays as it is', () => {
  const { bounce, sunny, low } = TOWN_SKIN.light;
  assert.ok(bounce[0] > bounce[1] && bounce[1] > bounce[2] && bounce[2] > 1 && bounce[0] < 2.5);
  assert.ok(sunny[0] > 0 && sunny[0] < sunny[1] && sunny[1] < 1 && low < 1);
  assert.ok(/^float townOpen = 1\.0 - uTurn, .*townSunny = smoothstep\(/.test(TOWN_LIGHT) && TOWN_LIGHT.includes(', townOpen);'));
});

test('some houses keep their shutters closed by day, and none of them hides a lit window at night', () => {
  const { closed } = TOWN_SKIN;
  assert.ok(closed.least > 0 && closed.most > closed.least * 4 && closed.most < 1);
  assert.match(shaders.houses, /float townClosed = .*\* \(1\.0 - uTurn\);/);
});

test('far walls lose their small contrast slowly, and only by day', () => {
  const { from, to, share, reliefFrom, reliefTo } = TOWN_SKIN.far;
  assert.ok(to - from > 200 && share < 0.6 && reliefTo - reliefFrom > 100);
  assert.match(shaders.houses, /float townAway = .*\* \(1\.0 - uTurn\);/);
});

test('flakes and streaks stay close to the road, and big plaster faces stay quiet across the bay', () => {
  const { from, to, kept } = TOWN_SKIN.beside;
  assert.ok(from > 15 && to - from > 80 && to < 150 && kept > 0 && kept < 0.35);
});

test('stains are quiet on most houses and strong on a few', () => {
  const { worn, plaster, age, recess } = TOWN_SKIN;
  assert.ok(worn[0] < 0.6 && worn[1] > worn[0] * 2.5);
  assert.ok(plaster.stained * worn[0] < 0.12 && age.runs.share * worn[1] < 0.6 && recess >= 0.45);
});

test('a wall in the shade is hardly warm near the street and cool under the sky', () => {
  const { bounce, sky, climbs } = TOWN_SKIN.light;
  assert.ok(bounce[0] / bounce[2] > 1 && bounce[0] / bounce[2] < 1.2 && sky[0] / sky[2] < 0.95 && sky[0] / sky[2] < bounce[0] / bounce[2] - 0.15 && climbs[1] - climbs[0] > 8);
});

test('a far window row is as dark as its share of the wall: it fades into the average before it is smaller than a pixel', () => {
  assert.ok(TOWN_PARS.includes('return max(min(off + wide * 0.5, reach) - max(off - wide * 0.5, -reach), 0.0) / wide;'));
  assert.equal(cover(0, 0.45, 0.1), 1);
  for (const wide of [0.2, 0.9, 1.8, 2.6]) {
    let sum = 0;
    for (let at = -4; at < 4; at += 0.01) sum += cover(at, 0.45, wide) * 0.01;
    assert.ok(Math.abs(sum - 0.9) < 0.02, `${wide} m a pixel gives ${sum.toFixed(3)}`);
    assert.ok(cover(0, 0.45, wide) <= Math.min(1, 0.9 / wide) + 1e-9);
  }
  assert.ok(shaders.houses.includes('townCover(townOff, townHalf, townStride.x) * townCover(') && shaders.houses.includes('vec2 townStride = max(fwidth(vec2(townU, townY)), vec2(0.012));'));
});

test('walled up windows lose their glass, their shutters and their flower box, and only bare ones are walled up', () => {
  const text = shaders.houses;
  assert.match(text, /float townSolid = townFound \* \(1\.0 - townShut\) \* \(1\.0 - townLeaved\)/);
  for (const part of ['townTone = mix(townTone, vec4(1.0, townTone.g, 0.0, townTone.a), townBlind);', 'float townOpened = townFound * (1.0 - townSolid) * (1.0 - townShut)', 'float townBox = townFound * (1.0 - townSolid)', 'townHole = townFound * (1.0 - townSolid)']) assert.ok(text.includes(part), part);
  assert.ok(text.indexOf('townBlind);') < text.indexOf('float townLuma'));
});

test('two walls of one house never stand in the same shade, and the house keeps its brightness', () => {
  const { dim, bright, band } = TOWN_SKIN.light.sides, { luma } = TOWN_SKIN, grey = (tone: readonly number[]): number => tone.reduce((sum, part, i) => sum + part * (luma[i] ?? 0), 0);
  assert.ok(grey(bright) / grey(dim) > 1.2 && Math.abs(Math.sqrt(grey(bright) * grey(dim)) - 1) < 0.06 && bright[0] > bright[2] && band[1] < 0.2);
  const [east, , north] = DAY.sun, flat = Math.hypot(east, north), sunward = [east / flat, north / flat].map((part) => glslNumber(+part.toFixed(4))).join(', ');
  assert.ok(TOWN_LIGHT.includes(`dot(probeRise.xz, vec2(${sunward}))`) && TOWN_LIGHT.includes('townOpen * townWall * (1.0 - townSunny) * (1.0 - uDusk));'));
});

test('the light in the shade is neutral high on a wall and a little warm at its foot, never as warm as the sun, at the same brightness and never in the sun', () => {
  const { foot, high, share } = TOWN_SKIN.light.filled, { luma } = TOWN_SKIN, grey = (tone: readonly number[]): number => tone.reduce((sum, part, i) => sum + part * (luma[i] ?? 0), 0), blue = [0.62, 0.66, 0.77];
  assert.ok(Math.abs(grey(foot) - 1) < 0.005 && Math.abs(grey(high) - 1) < 0.005 && foot[0] / foot[2] > high[0] / high[2] + 0.1);
  for (const { name, colour } of TOWN_PAINT.washes) {
    const painted = colour[0] / colour[2], [low = 0, top = 0] = [foot, high].map((fill) => {
      const [red = 0, , last = 1] = colour.map((part, i) => part * ((blue[i] ?? 0) / grey(blue) * (1 - share) + (fill[i] ?? 0) * share));
      return red / last / painted;
    });
    assert.ok(top > 0.95 && top < 1.06 && low > top + 0.1 && low < 1.2, `${name} keeps ${low.toFixed(2)} of its warmth at the foot and ${top.toFixed(2)} high up`);
  }
  assert.ok(TOWN_LIGHT.includes(`townOpen * townWall * ${glslNumber(share)} * (1.0 - max(townSunny, 0.5 * uDusk))`));
});

test('light between painted walls takes on some of their paint, so a rose house stays rose in the shade, at the same brightness and only by day', () => {
  const { painted } = TOWN_SKIN.light.filled, { luma } = TOWN_SKIN, grey = (tone: readonly number[]): number => tone.reduce((sum, part, i) => sum + part * (luma[i] ?? 0), 0);
  assert.ok(painted > 0.2 && painted < 0.6);
  for (const { name, colour } of TOWN_PAINT.washes) assert.ok(Math.abs(grey(colour.map((part) => 1 - painted + painted * part / grey(colour))) - 1) < 1e-9, name);
  assert.ok(TOWN_LIGHT.includes(`${glslNumber(painted)} * townOpen * townWall * (1.0 - townSunny) * (1.0 - uDusk));`) && TOWN_LIGHT.indexOf('vPaint.rgb / max(') > TOWN_LIGHT.indexOf('float townGiven = '));
});

test('only dark walls are lifted: a wall in the shade never becomes as bright as the sunny one beside it', () => {
  const { given: { enough, least, open }, bounce, sky, shade } = TOWN_SKIN.light, { luma } = TOWN_SKIN, grey = (tone: readonly number[]): number => tone.reduce((sum, part, i) => sum + part * (luma[i] ?? 0), 0);
  for (const from of [bounce, sky]) {
    let last = 0;
    for (let light = least; light < 1.2; light += 0.02) {
      const share = enough / light, lift = Math.min(Math.max(share - 1, 0), 1), seen = light * grey(shade) * (grey(open) * Math.sqrt(Math.min(share, 1)) * (1 - lift) + grey(from) * lift);
      assert.ok(seen > last - 0.004, `${light.toFixed(2)} gives ${seen.toFixed(3)} after ${last.toFixed(3)}`);
      last = Math.max(last, seen);
    }
    assert.ok(last < 0.95, last.toFixed(2));
  }
  assert.ok(open[2] > open[1] && open[1] > open[0]);
  assert.ok(TOWN_LIGHT.includes('float townGiven = ') && TOWN_LIGHT.includes('townLift);'));
});
