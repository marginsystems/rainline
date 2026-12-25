import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { POINT_SCALE } from '../../render/point-size.ts';
import { busyFloors, FACADE, facadeMaterial } from './facade.ts';
import { FACADE_LIGHT } from './facade-light.ts';
import { heldGlow } from './facade-rhythm.ts';
import { lampLevel, STYLES } from './facade-styles.ts';
import { createMirageUniforms } from './finish.ts';
import { shopShut } from './frontage.ts';
import { riseLift, sinkLift } from './turning.ts';

test('a lit window blurs into its wall at the same distance in a smaller mirror as in a full one', () => {
  const material = facadeMaterial(createMirageUniforms(), 'facade', { world: 'night' }), shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  assert.equal(shader.uniforms.uPointScale, POINT_SCALE);
  assert.match(shader.fragmentShader, /fwidth\(vFacade\) \* 0\.75 \* uPointScale/);
});

test('office panes share a crossing and its clock with the mirror, leaving shop displays and stairs alone', () => {
  const shared = createMirageUniforms(), material = facadeMaterial(shared, 'facade', { world: 'night' });
  const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  assert.equal(shader.uniforms.uTime, shared.uTime);
  assert.match(shader.fragmentShader, /roomCell\.x = floor\(cell\.x \/ joined\)/);
  assert.match(shader.fragmentShader, /if \(!shop && !lobby && landing < 0\.5 && nightfall > 0\.0 && footprint < [^}]+roomShadow\(from\.xy, way, roomSize\.x, footprint, who, uTime\)/);
  assert.match(shader.fragmentShader, /mix\(room \* tint, cloth, blind\)/);
});

test('parted curtains shift less than the opening and settle before the hem moves less than a pixel', () => {
  const { breeze, drape } = FACADE;
  assert.ok(breeze.sweep < drape.open[0] / 2);
  assert.ok(breeze.melts[0] < breeze.melts[1] && breeze.melts[1] <= breeze.sweep);
  assert.ok(breeze.pace[0] > 0 && breeze.pace[1] < Math.PI);
});

test('a tower stands on a ground floor at the street while its storeys still rise out of the ground', () => {
  const { below, plinth, glass, storeys } = FACADE.foot, { storey } = STYLES.curtain;
  assert.ok(glass[1] < below && glass[0] > 0, 'the shop window ends under the cornice');
  assert.ok(below + plinth > 6 && below + plinth < FACADE.foot.footing, 'the plinth ends before the windows of the footing begin');
  assert.ok(storey * storeys > below, 'a shaft on a podium hides its own ground floor in the podium');
  assert.ok(FACADE.foot.unknown > below + plinth, 'a setback high up has no ground floor');
});

test('the ground floor is gone from a tower before the land under it has sunk away', () => {
  const { rooted } = FACADE.foot, steps = 200;
  for (let away = 100; away <= 900; away += 100) {
    assert.equal(smoothstep(...rooted, -riseLift(1, away)), 0, `at rest ${away}`);
    for (let i = 0; i <= steps; i++) {
      const turned = i / steps, shown = smoothstep(...rooted, -riseLift(turned, away));
      assert.ok(shown * -sinkLift(turned, away) < 9, `${away} ${turned}`);
    }
  }
});

test('street light on a tower fades upwards from the street over about twenty metres', () => {
  const { level, fade } = FACADE_LIGHT.street, left = (metres: number): number => Math.exp(-Math.max(metres - level, 0) / fade);
  assert.equal(left(level), 1);
  assert.ok(left(level + 20) < 0.4 && left(level + 20) > 0.3 && left(level + 60) < 0.06);
});

test('buildings and blocks of floors differ in how many windows are lit, and a melted tower keeps the middle of them', () => {
  const { house, stack, most } = FACADE.mood, steps = 200;
  let sum = 0;
  for (let i = 0; i < steps; i++) for (let k = 0; k < steps; k++) sum += Math.min(most, (house[0] + (house[1] - house[0]) * (i + 0.5) / steps) * (stack[0] + (stack[1] - stack[0]) * (k + 0.5) / steps));
  assert.ok(Math.abs(sum / steps / steps - 1) < 0.03, String(sum / steps / steps));
  assert.ok(house[1] > house[0] * 2 && stack[1] > stack[0] * 2);
});

test('a third of the office floors is dark, the busy ones make up for it, and a few floors are lit from end to end', () => {
  const { office: { busy, runs }, whole } = FACADE, steps = 1000, floors = Array.from({ length: steps }, (_, i) => busy[0] + (busy[1] - busy[0]) * smoothstep(...runs, (i + 0.5) / steps));
  assert.ok(floors.filter((share) => share < 0.1).length > steps / 3);
  assert.ok(Math.abs(floors.reduce((sum, share) => sum + share, 0) / steps - busyFloors) < 1e-3 && Math.abs(busyFloors - 1) < 0.05, String(busyFloors));
  assert.ok(whole.share > 0.05 && whole.share < 0.25 && lampLevel(whole, 1) > lampLevel(whole, 0) * 8);
});

test('walls that carry no windows are told apart from every other kind of wall', () => {
  const { plainTag, nearTag, flood } = FACADE;
  assert.ok(plainTag < 0 && [0, nearTag, flood.tag].every((tag) => tag > plainTag / 2));
});

test('a television is dim beside a lamp, and light behind closed cloth is weaker than an open room', () => {
  const { screen, kitchen, drape, stair } = FACADE;
  assert.ok(screen.level < kitchen.level / 2);
  assert.ok(screen.sways[0] - screen.sways[1] > 0.4 && Math.max(...screen.pace) < Math.PI, 'it breathes slowly and never flashes');
  assert.ok(drape.dim + drape.halo + drape.fold < 0.6 && drape.dim < drape.halo / 2);
  assert.ok(stair.home < kitchen.level && stair.office < kitchen.level);
});

test('the people in a shop are as tall as people, stand behind the goods and never reach into the next place', () => {
  const { people, stock } = FACADE;
  assert.ok(people.tall[0] > 1.5 && people.tall[1] < 1.9 && people.deep > stock.deep * 2);
  assert.ok(people.stray / 2 + people.half + people.soft < people.every / 2 && people.half > people.round && people.neck > people.head * 2);
  assert.ok(people.share < 0.5 && people.dark < 0.2);
});

test('a plaster front keeps its brightness when it takes a colour of the coast', () => {
  for (const [red, green, blue] of FACADE.plaster) {
    const light = red * 0.2126 + green * 0.7152 + blue * 0.0722;
    assert.ok(light > 0.86 && light < 1.12 && red >= green && green >= blue, `${red} ${green} ${blue}`);
  }
});

test('a shop that is shut for the baked light is shut in the picture too', () => {
  const { shut } = FACADE.trade;
  for (let seed = 1; seed < 400; seed += 0.37) assert.equal((seed * 13.7) % 1 < shut, shopShut(seed), String(seed));
});

test('a shop window or a lit room beside the road never ends in flat white, and a dim shop still shows its goods', () => {
  const { held, near, warm, trade, home, drape, shopGain, spots } = FACADE, strength = lampLevel(home, 1) * home.gain * near.gain, lampshade = heldGlow(drape.dim + drape.halo, strength, held.near), edge = heldGlow(drape.dim, strength, held.near);
  assert.ok(1 / held.shop < 0.3 && lampshade < 0.5 && lampshade > edge * 3, `${lampshade} ${edge}`);
  const shown = (room: number): number => { const glow = room * (spots.far + room * spots.bright.reduce((sum, share) => sum + share, 0)) * shopGain; return glow / (1 + held.shop * glow); };
  assert.ok(shown(1.6) > shown(0.3) * 2.2, 'a bright shop keeps the difference between its wall and its shelves');
  for (const [red, green, blue] of warm) assert.ok(green * near.tint[1] < red * 0.66 && blue * near.tint[2] < red * 0.3, 'the strongest room is amber, not cream');
  assert.ok(near.gain > 2 && near.more > 1.3 && STYLES.homes.share * near.more < 0.75, 'the street is awake, and some windows stay dark');
  assert.ok(trade.dim[1] < trade.full[0] / 2 && trade.show[0] > trade.dim[0] && trade.show[1] > trade.show[0]);
});
