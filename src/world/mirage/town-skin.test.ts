import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TOWN_LIGHT, TOWN_PARS, TOWN_VERTEX, townFragment } from './town-skin.ts';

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
