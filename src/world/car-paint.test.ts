import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { COAT, coatFragment } from './car-coat.ts';
import { LIVERIES } from './car-livery.ts';
import { CAR_LOOK, CAR_PAINTS } from './car-model.ts';
import { createPaintShop, FLAKE, lacquerParts, METAL_BY_DAY } from './car-paint.ts';
import { glsl } from './car-seams.ts';
import { FLEET } from './rival-fleet.ts';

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

test('in daylight the coloured inks are candy over metal and the white one stays a solid, and nothing changes at night', () => {
  const { solid, gain, pearl, most, rough, pigment, edge, plain } = METAL_BY_DAY, byDay = (metal: number): number => Math.min(pearl + gain * Math.max(metal - solid, 0), most);
  const [orange, teal, white] = (Object.values(LIVERIES)[0]?.inks ?? []).map(({ metalness }) => ({ night: metalness, day: byDay(metalness) }));
  assert.ok(orange && teal && white);
  for (const { day } of [orange, teal]) assert.ok(day > 0.85 && day < 0.95, `${day}`);
  assert.ok(white.day > white.night && white.day < 0.3, `metal in the white ink turns the lettering dark: ${white.day}`);
  assert.ok(edge < pigment && pigment <= 1 && edge > 0.4 && rough > 0.22 && rough < 0.32, 'candy is deepest where the body turns away; a smoother metal shows every dent like chrome, a rougher one shows no world');
  const { surface } = createPaintShop(null).dressing;
  assert.ok(surface.includes(`vec2 wrapMetal = min(${pearl} + vec2(${glsl(plain.gain)}, ${glsl(gain)}) * max(wrapSheen.x - ${solid}, 0.0), vec2(${plain.most}, ${most}));\nmetalnessFactor = mix(mix(wrapMetal.x, wrapMetal.y, coatCandy), wrapSheen.x, uCarNight);`));
  assert.ok(surface.includes(`metalnessFactor * coatWorld);\nroughnessFactor = mix(max(wrapSheen.y, roughness), mix(${plain.rough}, ${rough}, coatCandy), coatWorld);`));
});

test('silver, white, cream and black are no candy: a silver car shines broadly and stays light instead of mirroring the dark road like chrome', () => {
  const { solid, pearl, plain, most, rough, candy } = METAL_BY_DAY, hue = (colour: number): number => {
    const { r, g, b } = new THREE.Color(colour);
    return 1 - Math.min(r, g, b) / Math.max(r, g, b);
  };
  const share = (colour: number): number => THREE.MathUtils.smoothstep(hue(colour), candy[0], candy[1]);
  const plainMetal = (metal: number): number => Math.min(pearl + plain.gain * Math.max(metal - solid, 0), plain.most);
  const silver = FLEET.flatMap(({ paint }) => paint?.wrap?.inks[0] ?? [])[0];
  assert.ok(silver && share(silver.colour) === 0 && plainMetal(silver.metalness) > pearl && plainMetal(silver.metalness) < 0.6);
  for (const { id, colour } of CAR_PAINTS) assert.equal(share(colour), ['white', 'silver', 'cream', 'black', 'afterdark'].includes(id) ? 0 : 1, id);
  for (const { paint } of FLEET) if (paint && !paint.wrap) assert.equal(share(paint.colour), 1);
  assert.ok(plain.most < most - 0.2 && plain.rough > rough + 0.05);
  const source = coatFragment(THREE.ShaderLib.physical.fragmentShader, createPaintShop(null).dressing);
  assert.ok(source.includes('float coatCandy = 0.0;') && source.includes(`radiance = mix(radiance, bodyBroad, mix(coatClear, coatCandy * ${COAT.mirrored.crisp}, coatWorld));`) && COAT.mirrored.crisp > 0.3 && COAT.mirrored.crisp < 0.7);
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
