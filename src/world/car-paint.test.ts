import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { coatFragment } from './car-coat.ts';
import { LIVERIES } from './car-livery.ts';
import { CAR_LOOK, CAR_PAINTS } from './car-model.ts';
import { createPaintShop, FLAKE, lacquerParts, METAL_BY_DAY } from './car-paint.ts';

test('one paint shader serves every finish, so changing paint compiles nothing', () => {
  const shop = createPaintShop(null), source = coatFragment(THREE.ShaderLib.physical.fragmentShader, shop.dressing);
  const layers = shop.dressing.uniforms.uWrapLayers, marks = shop.dressing.uniforms.uMarks;
  assert.match(source, /wrapAt\(vRest/);
  assert.match(source, /normalMatrix \* flakeTilt\(vRest/);
  assert.equal(source.match(/uniform mat3 normalMatrix;/g)?.length, 1);
  for (const paint of CAR_PAINTS) {
    shop.spray(paint);
    const livery = paint.livery ? LIVERIES[paint.livery] : null;
    assert.equal(layers?.value, livery?.layers.length ?? 0, paint.id);
    assert.equal(marks?.value, livery?.marks.length ?? 0, paint.id);
  }
});

test('a car can wear a wrap of its own that is in no list, and taking it off leaves the plain colour', () => {
  const shop = createPaintShop(null), { uWrapLayers, uMarks, uInk, uInkSheen } = shop.dressing.uniforms, wrap = { ...LIVERIES.faultline, layers: [] }, colour = new THREE.Color(wrap.inks[0].colour);
  shop.spray({ colour: 0x00ff00, metalness: 0, roughness: 1, wrap });
  assert.deepEqual([uWrapLayers?.value, uMarks?.value], [0, wrap.marks.length]);
  assert.deepEqual(uInk?.value[0].toArray().slice(0, 3), colour.toArray());
  assert.deepEqual(uInkSheen?.value[0].toArray(), [wrap.inks[0].metalness, wrap.inks[0].roughness]);
  shop.spray({ colour: 0x00ff00, metalness: 0, roughness: 1 });
  assert.deepEqual([uMarks?.value, uInk?.value[0].toArray()], [0, [0, 1, 0, 0]]);
});

test('in daylight an ink shows the metal it holds: most of it in the teal, less in the orange, a pearl in the white, and nothing changes at night', () => {
  const { gain, pearl, most } = METAL_BY_DAY, byDay = (metal: number): number => Math.min(pearl + gain * metal, most);
  const [orange, teal, white] = (Object.values(LIVERIES)[0]?.inks ?? []).map(({ metalness }) => ({ night: metalness, day: byDay(metalness) }));
  assert.ok(orange && teal && white);
  assert.ok(teal.day > 0.6 && teal.day < 0.95, `${teal.day}`);
  assert.ok(orange.day > orange.night && orange.day < 0.8 && orange.day < teal.day, `${orange.day}`);
  assert.ok(white.day > white.night && white.day < 0.5, `${white.day}`);
  assert.ok(createPaintShop(null).dressing.surface.includes(`coatWorld = 1.0 - uCarNight;\nmetalnessFactor = mix(min(${pearl} + ${gain} * wrapSheen.x, ${most}), wrapSheen.x, uCarNight);`));
});

test('the flakes sparkle round the highlight of the sun and lie almost still elsewhere', () => {
  const { quiet, lively, tight, tilt } = FLAKE, { surface } = createPaintShop(null).dressing;
  assert.ok(quiet < lively / 3 && lively * tilt < 1.2 && tight > 8);
  assert.ok(surface.includes('coatFlake = 1.0;') && surface.includes('* wrapSheen.x * flakeNear);') && surface.indexOf('#if NUM_DIR_LIGHTS > 0') < surface.indexOf('directionalLights[0].direction'));
});

test('the bumper wears the paint of the body, the spoiler lip on the same black stays black, and a car without paint is left alone', () => {
  const paint = new THREE.MeshStandardMaterial({ name: 'Paint' }), black = new THREE.MeshStandardMaterial({ name: 'Bumper' }), car = new THREE.Group(), part = (name: string, material: THREE.Material): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material);
    mesh.name = name;
    car.add(mesh);
    return mesh;
  };
  const frame = part('TailFrame', black), lip = part('TailLip', black);
  assert.equal(lacquerParts(car, CAR_LOOK.lacquer.parts), 0);
  assert.equal(frame.material, black);
  part('HoodSkin', paint);
  assert.equal(lacquerParts(car, CAR_LOOK.lacquer.parts), 1);
  assert.deepEqual([frame.material, lip.material], [paint, black]);
});
