import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TOWN_LIGHT, TOWN_PARS, TOWN_SKIN, TOWN_VERTEX, townFragment } from './town-skin.ts';

const shaders = { near: townFragment(true), far: townFragment(false), light: TOWN_LIGHT, declare: TOWN_PARS };

test('every number in the town shader is written as a decimal', () => {
  for (const [name, text] of Object.entries(shaders)) for (const [found] of text.matchAll(/(?:smoothstep|clamp|mix|step|max|min|vec[234])\((?:[^()]|\([^()]*\))*\)/g)) assert.doesNotMatch(found, /(?<![\w.[])\d+(?![\w.\]])/, `${name}: ${found}`);
});

test('the shader is whole: brackets close and no value is missing', () => {
  for (const [name, text] of Object.entries(shaders)) {
    for (const [open, close] of [['(', ')'], ['{', '}'], ['[', ']']] as const) assert.equal(text.split(open).length, text.split(close).length, `${name} leaves ${open} open`);
    assert.doesNotMatch(text, /undefined|NaN|TOWN_BARRED/, name);
  }
});

test('a wall without a window leaves no smoothstep between two equal ends', () => {
  for (const text of [shaders.near, shaders.far]) assert.doesNotMatch(text, /smoothstep\(townHalf \*/);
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
  for (const [name, text] of [['near', `${shaders.near}\n${shaders.light}`], ['far', `${shaders.far}\n${shaders.light}`]] as const) {
    const names = declared(text).filter((each) => each.startsWith('town'));
    assert.ok(names.length > 40, `${name}: only ${names.length} names found`);
    assert.deepEqual(names.filter((each, at) => names.indexOf(each) !== at), [], name);
  }
});

test('its names stay its own', () => {
  for (const [, name = ''] of `${shaders.near}\n${shaders.far}\n${shaders.light}`.matchAll(/^\s*(?:float|bool|vec[234]) (\w+)/gm)) assert.match(name, /^town/);
  for (const [, name = ''] of TOWN_VERTEX.declare.matchAll(/varying vec\d (\w+)/g)) assert.ok(TOWN_PARS.includes(name), `${name} never reaches the pixels`);
});

test('near and far houses age alike, so nothing changes when one takes over from the other', () => {
  for (const name of ['townSeen', 'townLayer', 'townPiece', 'townRuns', 'townHang', 'townBelted', 'townFlap', 'townBox', 'townGrow']) {
    const line = (text: string): string | undefined => text.split('\n').find((each) => each.includes(` ${name} = `));
    assert.ok(line(shaders.near), name);
    assert.equal(line(shaders.near), line(shaders.far));
  }
  const { near, far } = TOWN_SKIN.gain;
  assert.ok(Math.max(near, far) < Math.min(near, far) * 1.1, 'neither of the two is clearly brighter');
});

test('stains are wide enough to be seen across the bay and fade before they are finer than a pixel', () => {
  const { age: { runs, layer, mend, seen, eave }, plaster } = TOWN_SKIN;
  assert.ok(1 / runs.size[0] > seen[0] * 3 && 1 / layer.size[0] > seen[1] * 2 && mend.least[0] * 2 > seen[0] * 2);
  assert.ok(seen[0] < seen[1] && eave.band[1] < eave.wide[1] && plaster.dampHigh[0] > 1);
});

test('a window is a dark hole in a lighter wall', () => {
  const { glass, stone, shutters } = TOWN_SKIN, luma = ([r, g, b]: readonly [number, number, number]): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  assert.ok(luma(glass.dark) * 20 < luma(stone.colour) && glass.behind < 0.2 && glass.drawn < 0.1);
  assert.ok(shutters.colours.every((colour) => luma(colour) < luma(stone.colour) / 2));
});

test('open shutters hang beside the window they can close, and only at windows above the street', () => {
  const { flaps } = TOWN_SKIN;
  assert.ok(flaps.share > 0.5 && flaps.lost > 0 && flaps.lowest > 0.3 && flaps.rim < 1);
  assert.ok(shaders.near.includes('float townFlapWide = min(townHalf, ') && shaders.near.includes('* (1.0 - townShut) * townWall * step('));
});

test('plants on the walls are dark leaves, never bright green', () => {
  const { boxes, ivy } = TOWN_SKIN;
  for (const [red, green, blue] of [...boxes.leaf, ...ivy.leaf]) assert.ok(green < 0.14 && green > red && red > blue && green < red * 2);
  assert.ok(ivy.share < 0.25 && boxes.share < 0.25);
  assert.ok(ivy.beside >= 1 && ivy.beside + ivy.wide[1] < 5, 'ivy grows beside the door, on the wall');
});

test('walls in the shade get warm light back from the sunny ones, and the night stays as it is', () => {
  const { bounce, sunny, low } = TOWN_SKIN.light;
  assert.ok(bounce[0] > bounce[1] && bounce[1] > bounce[2] && bounce[2] > 1 && bounce[0] < 2.5);
  assert.ok(sunny[0] > 0 && sunny[0] < sunny[1] && sunny[1] < 1 && low < 1);
  assert.ok(TOWN_LIGHT.startsWith('float townOpen = 1.0 - uTurn, townSunny = smoothstep(') && TOWN_LIGHT.includes(', townOpen);'));
});
