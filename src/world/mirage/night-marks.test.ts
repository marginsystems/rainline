import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { planCity } from './city.ts';
import { createMirageUniforms } from './finish.ts';
import { coarseLocator } from './ground-plan.ts';
import type { LandNote } from './land.ts';
import { GLYPHS, MARK_KIND } from './mark-shapes.ts';
import { hotelFrame, MARK_GLSL, markMaterial, NIGHT_MARKS, planMarks } from './night-marks.ts';
import { openPack } from './pack.ts';
import { standBeside } from './retaining.ts';
import { Solid, type Triple } from './solid.ts';
import { riseLift } from './turning.ts';

await MeshoptDecoder.ready;

const MOST = 12_000, ROAD = { tall: 40, cross: 19 } as const, WHOLE = /(?:[(,]|[-+*/<>?:])\s*-?\d+(?![\d.eE])\b/g, INDEX = /int\([^;]*;/g;
const track = buildTrack(MIRAGE_COAST), locate = coarseLocator(track), { solid, letters } = planMarks(track), city = planCity(track), { campanile, dome, keep, hotel, crosses } = NIGHT_MARKS;
const cornerOf = ({ positions }: Solid, i: number): Triple => [positions[i * 3] ?? 0, positions[i * 3 + 1] ?? 0, positions[i * 3 + 2] ?? 0], corners = Array.from({ length: solid.count }, (_, i) => cornerOf(solid, i));

test('the landmarks are cheap and every corner has a real place', () => {
  assert.ok(solid.count > 3000 && solid.count < MOST, String(solid.count));
  assert.ok([solid.positions, solid.normals, solid.uvs, solid.tags, solid.colours].every((list) => list.every(Number.isFinite)));
  assert.deepEqual([solid.normals.length, solid.uvs.length, solid.tags.length, solid.colours.length], [solid.count * 3, solid.count * 2, solid.count * 4, solid.count * 3]);
});

test('the towers stand clear of the road and of every other building, with their feet in the ground', () => {
  const bytes = readFileSync('public/mirage/coast/land.bin'), land = openPack<LandNote>(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), MeshoptDecoder), { half: reach, cells, low, high } = land.note, packed = land.part('vertices');
  for (const { station, lateral, half, foot } of [campanile, dome, keep]) {
    const [x, z] = standBeside(track, station, lateral).stand.at(0, 0), own = corners.filter(([px, , pz]) => Math.hypot(px - x, pz - z) < half * 2), wide = Math.max(...own.map(([px, , pz]) => Math.hypot(px - x, pz - z)));
    assert.ok(own.length > 100 && own.every(([px, , pz]) => Math.abs(locate(px, pz).lateral) > ROAD.tall), String(station));
    for (let i = 0; i < city.walls.count; i++) {
      const [px, , pz] = cornerOf(city.walls, i);
      assert.ok(Math.hypot(px - x, pz - z) > wide, `${station} touches a house`);
    }
    let under = 0;
    for (let at = 0; at < packed.length; at += 4) {
      const lx = (packed[at] ?? 0) * reach * 2 / cells - reach, lz = (packed[at + 2] ?? 0) * reach * 2 / cells - reach;
      if (Math.hypot(lx - x, lz - z) > half * Math.SQRT2) continue;
      under++;
      assert.ok(low + (packed[at + 1] ?? 0) / 65535 * (high - low) > foot, `${station} floats over the land`);
    }
    assert.ok(under > 0, String(station));
  }
});

test('a landmark is still under the land at the moment it is first drawn, and its lamps are out', () => {
  const top = Math.max(...corners.map(([, y]) => y));
  for (let away = 0; away <= 900; away += 100) assert.ok(top + riseLift(NIGHT_MARKS.shownFrom, away) < 0, String(away));
  assert.ok(NIGHT_MARKS.shownFrom < NIGHT_MARKS.lights[0]);
});

test('the hotel letters hang on a real house wall and stay inside their painted field', () => {
  const { stand, half } = hotelFrame(new Solid()), { sheet, words, tall, halo } = hotel;
  for (const [across, y] of [[-half, sheet.low], [half, sheet.low], [half, sheet.high], [-half, sheet.high]] as const) {
    const [x, z] = stand.at(across, 0);
    let held = false;
    for (let i = 0; i < city.walls.count && !held; i += 3) {
      const a = new THREE.Vector3(...cornerOf(city.walls, i)), b = new THREE.Vector3(...cornerOf(city.walls, i + 1)), c = new THREE.Vector3(...cornerOf(city.walls, i + 2)), triangle = new THREE.Triangle(a, b, c);
      held = triangle.closestPointToPoint(new THREE.Vector3(x, y, z), new THREE.Vector3()).distanceTo(new THREE.Vector3(x, y, z)) < sheet.out / 2;
    }
    assert.ok(held, `${across.toFixed(1)}, ${y} hangs in the air`);
  }
  assert.equal(letters.length, words.reduce((sum, { word }) => sum + word.length, 0));
  letters.forEach(([x, y], i) => {
    const wide = (GLYPHS[words.map(({ word }) => word).join('')[i] ?? '']?.wide ?? 0) * tall / 2;
    assert.ok(wide > 0 && Math.abs(x) + wide < half && y - tall / 2 > sheet.low && y + tall / 2 < sheet.high, `letter ${i}`);
  });
  assert.ok(halo.gain < 0.5, 'the wall behind the letters stays darker than the letters');
});

test('each green cross hangs over an open pharmacy, over the pavement and not over the road', () => {
  for (const station of crosses.at) {
    const [x, z] = standBeside(track, station, crosses.lateral).stand.at(0, 0), away = ({ stand, across, front }: (typeof city.street.shops)[number]): number => {
      const [sx, sz] = stand.at(across, front);
      return Math.hypot(sx - x, sz - z);
    }, [nearest] = [...city.street.shops].sort((a, b) => away(a) - away(b));
    assert.ok(nearest && nearest.shop.name === 'Farmacia' && nearest.open && away(nearest) < nearest.width / 2 + 0.5, String(station));
  }
  const lit = corners.filter((_, i) => solid.tags[i * 4 + 2] === MARK_KIND.cross);
  assert.equal(lit.length, crosses.at.length * 2 * 3 * 6);
  assert.ok(lit.every(([x, , z]) => locate(x, z).lateral > ROAD.cross));
});

test('the lamps of the landmarks have the colours of real lamps', () => {
  const { flood, inside, glass, dial, letter, cross } = NIGHT_MARKS;
  for (const [red, green, blue] of [flood.cream, flood.amber, inside, glass.tint, dial.face, letter.glow]) assert.ok(red >= green && green >= blue && green > red * 0.5, `${red} ${green} ${blue}`);
  assert.ok(cross[1] > cross[0] * 4 && cross[1] > cross[2] * 4, 'a pharmacy cross is green and not cyan');
});

test('in the evening the landmarks are plain stone, and their lamps wait until night has half fallen', () => {
  const { lights: [first, full], daylight, paints } = NIGHT_MARKS;
  assert.ok(first >= 0.5 && full - first > 0.3 && full <= 1, `${first} ${full}`);
  assert.ok(Math.max(...paints.white, ...paints.lime) * daylight < 0.4, 'white stone without baked shade is brighter than any house');
});

test('the hotel letters can be read by day and by night and never burn out', () => {
  const { hotel: { ground, halo }, letter, paints } = NIGHT_MARKS, luma = ([red, green, blue]: readonly [number, number, number]): number => 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  assert.ok(luma(paints.letter) > luma(ground) * 6, 'light letters on a dark ground');
  assert.ok(Math.max(...letter.glow) < 0.4 && luma(letter.glow) > 0.2, String(letter.glow));
  assert.ok(luma(ground) * 2 * halo.gain < 0.1, 'the wall behind the letters stays dark');
});

test('no whole number slips into the shader of the landmarks', () => {
  const material = markMaterial(createMirageUniforms(), letters), shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  const from = shader.fragmentShader.indexOf('float markOn'), body = shader.fragmentShader.slice(from, shader.fragmentShader.indexOf('#include <lights_physical_fragment>', from));
  assert.ok(from > 0 && body.length > 3000 && shader.fragmentShader.includes(MARK_GLSL));
  assert.deepEqual([body, MARK_GLSL].flatMap((text) => text.replace(INDEX, '').match(WHOLE) ?? []), []);
});
