import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { DROPS, windAt } from './drops.ts';
import { blankUniforms } from './light.ts';
import { paneThrough } from './openings.ts';
import { GLASS, glassFragment, glassSky, printFragment, Windscreen } from './windscreen.ts';
import { WIPERS } from './wipers.ts';

const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const front = paneThrough('front', [at(-0.57, -0.24, -1.16), at(1.25, -0.24, -1.16), at(1.04, 0.18, -0.44), at(-0.36, 0.18, -0.44)]), panes = [front, front, front];
const wet = { rain: 1, night: 1, dusk: 0, shelter: 0, speedKmh: 200 };

test('the sky in the glass goes from day to night and into the tunnel without a jump', () => {
  let last = glassSky({ night: 0, dusk: 0, shelter: 0 })[2];
  for (let night = 0; night <= 1; night += 0.01) {
    const blue = glassSky({ night, dusk: 0, shelter: 0 })[2];
    assert.ok(Math.abs(blue - last) < 0.02 && blue > 0);
    last = blue;
  }
  assert.ok(last < 0.05);
  assert.ok(glassSky({ night: 0, dusk: 0, shelter: 1 })[2] < glassSky({ night: 0, dusk: 0, shelter: 0 })[2] * 0.2);
  assert.ok(glassSky({ night: 0, dusk: 1, shelter: 0 })[0] > glassSky({ night: 0, dusk: 1, shelter: 0 })[2]);
});

test('the glass keeps its place for the shader and is nothing for the shading of corners', () => {
  const geometry = new THREE.PlaneGeometry(1, 1), before = Array.from(geometry.getAttribute('position').array), mesh = new THREE.Mesh(geometry), glass = new Windscreen(panes, blankUniforms());
  glass.fit(mesh, false);
  assert.deepEqual(Array.from(geometry.getAttribute('aPlace').array), before);
  assert.ok(Array.from(geometry.getAttribute('position').array).every((value) => value === 0));
  assert.ok(mesh.material instanceof THREE.ShaderMaterial && mesh.material.transparent && !mesh.material.depthWrite);
});

test('the printed dots are as fine as on a real windscreen and fade out within about two centimetres', () => {
  const { solid, dots, pitch, size } = GLASS.band, wide = pitch * size * 2;
  assert.ok(wide > 0.001 && wide < 0.003, `${wide} m wide`);
  assert.ok(solid <= 0.01 && dots - solid > 0.015 && dots - solid < 0.025, `${dots - solid} m of dots`);
});

test('dots smaller than about seven pixels melt into an even shade instead of a dotted edge', () => {
  const { blend: [whole, melted], pitch } = GLASS.band, away = 0.9, cells = (high: number): number => 2 * away * Math.tan(Math.PI / 6) / high / pitch;
  assert.ok(whole > 0 && whole < melted && melted < 0.16);
  for (const high of [1080, 1620, 2160]) assert.ok(cells(high) > melted, `${cells(high)} dots in a pixel`);
  assert.ok(cells(2160) < cells(1080) && 1 / whole > 7);
  for (const side of [false, true]) assert.ok(glassFragment(panes, side).includes(`smoothstep(${whole}, ${melted}, print)`));
});

test('the black edge, the wipers and the drops count as part of the car, the dots and the clear glass do not', () => {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1)), print = new Windscreen(panes, blankUniforms()).fit(mesh, false), { material } = print;
  assert.ok(mesh.children.includes(print) && print.geometry === mesh.geometry);
  assert.ok(material.depthWrite && material.depthTest && !material.colorWrite && material.transparent);
  assert.ok(mesh.material instanceof THREE.ShaderMaterial);
  for (const name of ['uGlassRain', 'uGlassWind', 'uGlassDry', 'uWiper']) assert.equal(material.uniforms[name], mesh.material.uniforms[name]);
  const dots = `vec2 grid = at / ${GLASS.band.pitch};`;
  for (const side of [false, true]) {
    const text = printFragment(side);
    assert.doesNotMatch(text, /NaN|undefined|pointLights/);
    assert.ok(!text.includes(dots) && glassFragment(panes, side).includes(dots));
    assert.ok(text.includes(`if (solid < ${GLASS.solid}) discard;`) && text.includes('max(max(black, blade), push)') && text.includes('waterAt(at, wiped, since)'));
  }
});

test('the runs of rain go on where they were when their clock starts again', () => {
  const { wrap, turns, down, up } = DROPS.pace, mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1)), glass = new Windscreen(panes, blankUniforms()), second = down + wet.speedKmh * up;
  glass.fit(mesh, false);
  assert.ok(mesh.material instanceof THREE.ShaderMaterial && mesh.material.fragmentShader.includes(`mod(floor(along), ${turns}.0)`));
  const clock: unknown = mesh.material.uniforms['uGlassRain']?.value;
  assert.ok(clock instanceof THREE.Vector4);
  let last = 0, wraps = 0;
  for (let i = 0; i < wrap * 2.5 / second; i++) {
    glass.update(wet, 1);
    const moved = clock.y - last, wrapped = moved < 0;
    assert.ok(Math.abs(moved + (wrapped ? wrap : 0) - second) < 1e-6, `${i}: ${last} to ${clock.y}`);
    if (wrapped) wraps++;
    last = clock.y;
  }
  assert.equal(wraps, 2);
});

test('the drops have their shape from the first picture on and lose it slowly in a crash', () => {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1)), glass = new Windscreen(panes, blankUniforms());
  glass.fit(mesh, false);
  const blows = (): number => {
    const value: unknown = mesh.material instanceof THREE.ShaderMaterial ? mesh.material.uniforms['uGlassWind']?.value : null;
    assert.ok(typeof value === 'number');
    return value;
  };
  glass.update(wet, 1 / 60);
  assert.equal(blows(), windAt(wet.speedKmh));
  for (let i = 0, last = blows(); i < 120; i++, last = blows()) {
    glass.update({ ...wet, speedKmh: 0 }, 1 / 60);
    assert.ok(blows() <= last && last - blows() < 0.05);
  }
  assert.ok(blows() < 0.01);
});

test('the view of the driver has fewer drops than the edges of the glass', () => {
  const { calm } = GLASS, away = (x: number, y: number): number => Math.hypot((x - calm.at[0]) / calm.size[0], (y - calm.at[1]) / calm.size[1]);
  assert.ok(calm.least > 0 && calm.least < 0.5 && calm.from < calm.to);
  assert.ok(away(-0.34, 0.74) < calm.from && away(0.6, 1.05) > calm.to && away(-0.34, 1.09) > 1);
  assert.ok(glassFragment(panes, false).includes('wetAt(at, ') && glassFragment(panes, true).includes('wetAt(at.yx, 0.0, '));
});

test('only the windscreen has wipers, and no loop over the lamps declares a number twice', () => {
  const screen = glassFragment(panes, false), side = glassFragment(panes, true);
  assert.ok(screen.includes('Wiper leftArc = wiperAt(') && !side.includes('leftArc = wiperAt('));
  assert.ok(screen.includes('rightArc = wiperAt(') && screen.includes('pushing') && !side.includes('pushing'));
  for (const text of [screen, side]) {
    assert.doesNotMatch(text, /NaN|undefined/);
    const loop = text.split('#pragma unroll_loop_start')[1]?.split('#pragma unroll_loop_end')[0] ?? '';
    assert.ok(loop.length > 0 && !/\n\s*(float|vec[234]) /.test(loop));
  }
});

test('the wipers start in the rain, finish their stroke and stop when it ends', () => {
  const glass = new Windscreen(panes, blankUniforms());
  for (let i = 0; i < 30; i++) glass.update(wet, 1 / 60);
  assert.ok(glass.wipers.share > 0.1);
  let last = glass.wipers.share;
  for (let i = 0; i < WIPERS.seconds * 60 + 5; i++) {
    glass.update({ ...wet, rain: 0 }, 1 / 60);
    assert.ok(Math.abs(glass.wipers.share - last) < 0.12);
    last = glass.wipers.share;
  }
  assert.equal(glass.wipers.share, 0);
});

test('the glass dries when the sun comes out, over seconds and never within one picture, and is lit for the day', () => {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1)), glass = new Windscreen(panes, blankUniforms());
  glass.fit(mesh, false);
  const read = (name: string): unknown => mesh.material instanceof THREE.ShaderMaterial ? mesh.material.uniforms[name]?.value : null;
  const dried = (): number => {
    const value = read('uGlassDry');
    assert.ok(typeof value === 'number');
    return value;
  };
  glass.update({ ...wet, night: 1 }, 1 / 60);
  assert.equal(dried(), 0);
  for (let i = 0, last = 0; i < 60 * DROPS.sunned.seconds * 4; i++, last = dried()) {
    glass.update({ ...wet, night: 0 }, 1 / 60);
    assert.ok(dried() >= last && dried() - last < 0.02);
  }
  assert.ok(dried() > 0.9);
  const rain = read('uGlassRain');
  assert.ok(rain instanceof THREE.Vector4 && rain.w < 0.1);
});

test('salt on dry glass is fainter than a speck of light: smaller than a millimetre, and only bright towards the sun', () => {
  const { salt } = GLASS, towards = salt.still + salt.near + salt.core;
  assert.ok(salt.size[1] <= 0.001 && salt.size[1] * 2 < salt.cell && salt.share <= 0.15);
  assert.ok(towards < 0.2 && salt.still * 20 < towards && salt.sky < 0.02);
});
