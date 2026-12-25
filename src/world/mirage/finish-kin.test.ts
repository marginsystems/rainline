import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blanks, gathered, nameOf, oneOf, pieces } from './finish-kin.ts';

test('a shader head is taken apart into single things, and a list of names becomes one line for each', () => {
  assert.deepEqual(pieces('uniform float uA, uB;\nvarying vec2 vAt; uniform sampler2D tOne;'), ['uniform float uA;', 'uniform float uB;', 'varying vec2 vAt;', 'uniform sampler2D tOne;']);
  assert.deepEqual(pieces('float low(float a){\n  if (a > 1.0) { return 1.0; }\n  return a;\n}\nconst vec2 PAIR[2] = vec2[2](vec2(1.0, 2.0), vec2(3.0, 4.0));'), ['float low(float a){\n  if (a > 1.0) { return 1.0; }\n  return a;\n}', 'const vec2 PAIR[2] = vec2[2](vec2(1.0, 2.0), vec2(3.0, 4.0));']);
  assert.deepEqual(pieces('struct Seen { float far; vec3 way; };\nfloat after;'), ['struct Seen { float far; vec3 way; };', 'float after;']);
});

test('lines between #if and #endif stay together', () => {
  assert.deepEqual(pieces('uniform float uA;\n#ifdef USE_MAP\n  uniform float uB;\n  float twice(float a){ return a * 2.0; }\n#endif\nuniform float uC;'), ['uniform float uA;', '#ifdef USE_MAP\n  uniform float uB;\n  float twice(float a){ return a * 2.0; }\n#endif', 'uniform float uC;']);
});

test('a thing is known by its name, and a function by its name and what it takes', () => {
  assert.equal(nameOf('uniform float uA;'), 'uA');
  assert.equal(nameOf('const vec2 PAIR[2] = vec2[2](vec2(1.0), vec2(2.0));'), 'PAIR');
  assert.equal(nameOf('struct Seen { float far; };'), 'Seen');
  assert.equal(nameOf('float low(vec2 a, inout float b){ return a.x; }'), 'low(vec2,inout float)');
  assert.notEqual(nameOf('float low(vec2 a){ return a.x; }'), nameOf('float low(vec3 a){ return a.x; }'));
});

test('heads are put together without saying anything twice, and one name never means two things', () => {
  assert.equal(gathered(['uniform float uA;\nfloat low(float a){ return a; }', 'float low(float a){ return a; }\nuniform float uB;']), 'uniform float uA;\nfloat low(float a){ return a; }\nuniform float uB;');
  assert.throws(() => gathered(['float low(float a){ return a; }', 'float low(float a){ return a * 2.0; }']), /low\(float\)/);
  assert.throws(() => gathered(['uniform float uA;', 'uniform vec2 uA;']), /uA/);
});

test('what all finishes do is written once, and what only some do runs only for them', () => {
  assert.equal(oneOf(['a = 1.0;', 'a = 1.0;']), 'a = 1.0;');
  assert.equal(oneOf(['a = 1.0;', '', 'a = 2.0;', 'a = 1.0;']), 'if (uKind == 0 || uKind == 3) {\na = 1.0;\n} else if (uKind == 2) {\na = 2.0;\n}');
  assert.equal(oneOf([['a = 1.0;', 'b = 1.0;'], ['a = 1.0;', 'b = 2.0;']]), 'a = 1.0;\nif (uKind == 0) {\nb = 1.0;\n} else if (uKind == 1) {\nb = 2.0;\n}');
  assert.equal(oneOf(['', '']), '');
});

test('what a finish does not send on is zero, and never left over', () => {
  assert.equal(blanks('uniform float uA;\nvarying float vFar;\nattribute vec2 aAt;\nvarying highp vec3 vWay;'), 'vFar = 0.0;\nvWay = vec3(0.0);');
});
