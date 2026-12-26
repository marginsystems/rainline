import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { BAKE_WORLD } from '../../../tools/mirage-plan.ts';
import { deckClock, DECK_LOOK } from './deck-skin.ts';
import { SLIP_SKIN, slipSkin } from './slip-skin.ts';

test('the sea ramp has clean shader text, a thin film of water at its foot and follows the wave', () => {
  const clock = deckClock(), material = slipSkin(BAKE_WORLD.shared, clock, 1996, 9.3), { vertexShader, fragmentShader } = THREE.ShaderLib.standard, source = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader, fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [source, null]);
  assert.ok(!/NaN|undefined|Infinity/.test(source.vertexShader + source.fragmentShader));
  assert.equal(source.uniforms.uStation, clock.uStation);
  assert.ok(source.fragmentShader.includes('float filmTop ='));
  assert.ok(source.fragmentShader.indexOf('float filmHigh') < source.fragmentShader.indexOf('reflectedLight.indirectSpecular *= deckShine;'));
});

test('the film never climbs further than a wave would and never leaves the sea', () => {
  const { mean, swash } = SLIP_SKIN.film, reach = swash[0] + swash[1] + swash[2] / 2;
  assert.ok(mean - reach > -0.12 && mean + reach < 0.45);
});

test('the water runs off the deck in long thin streaks that never cover it like paint', () => {
  const { vein, thread, patch, share, most, lasts, need, soft, dries } = SLIP_SKIN.runs;
  for (const [across, along] of [vein.scale, thread.scale]) assert.ok(across / along > 30, `${across} ${along}`);
  assert.ok(patch[0] / patch[1] > 10 && share[0] < 0.7 && most < 0.7);
  assert.ok(need[0] + soft > 1 && dries > 0.1 && lasts < 80);
});

test('the wash at the foot is a thin web of foam on dark water, not a bright strip', () => {
  const { colour, foam, lace, shares, shine } = SLIP_SKIN.film;
  assert.ok(Math.max(...colour) < 0.07 && Math.max(...foam) < 0.7);
  assert.ok(lace.wide[1] <= 0.1 && shares.every((share) => share < 0.7));
  assert.ok(shine.least < 0.2 && shine.least + shine.crest < 1 && SLIP_SKIN.ledge.shine < 0.5);
});

test('no seam runs through the centre dashes', () => {
  const { seam, centre } = SLIP_SKIN;
  assert.ok(seam.across - seam.wide > centre + 1);
  assert.ok(centre < DECK_LOOK.lines.inside);
});

test('the weed is thick at the water, thins out upwards and leaves nothing to cut off at its upper end', () => {
  const { need, share, soft, top, ends, high, track, run } = SLIP_SKIN.weed;
  assert.ok(Math.abs(share.reduce((sum, part) => sum + part, 0) - 1) < 1e-9);
  assert.ok(need[0] + soft[1] < 0.2 && need[1] > 0.55);
  assert.ok(need[1] + need[2] + need[3] - soft[4] > 1);
  assert.ok(ends < top && high[1] < top);
  assert.ok(track.lateral + track.half[1] < run.clear[1] && track.lateral - track.half[1] > SLIP_SKIN.centre);
});

test('small screens get the weed without its sway and its thin streaks', () => {
  const [full, light] = [false, true].map((less) => {
    const material = slipSkin(BAKE_WORLD.shared, deckClock(), 1996, 9.3, less), source = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    Reflect.apply(material.onBeforeCompile, material, [source, null]);
    return source.fragmentShader;
  });
  assert.ok(full?.includes('weedRun = smoothstep(') && light?.includes('weedRun = 0.0'));
  assert.ok((light?.split('deckNoise(').length ?? 0) < (full?.split('deckNoise(').length ?? 0));
});
