import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createMirageUniforms } from './finish.ts';
import { planGround, planVapour, PUFFS } from './launch-puffs.ts';
import { LAUNCH_SITE } from './launch-site.ts';
import { buildSmoke, createSmokeLight, puffGeometry, SMOKE, steamSun } from './launch-smoke.ts';
import { DAY, NIGHT } from './sky.ts';

const light = createSmokeLight(new THREE.Texture(), new THREE.Texture(), new THREE.Vector3(0, 40, 0), -7);

test('every puff becomes one instance and picks a picture from the sheet', () => {
  const puffs = planGround(), geometry = puffGeometry(puffs), look = geometry.getAttribute('aLook');
  assert.equal(geometry.instanceCount, puffs.length);
  for (const name of ['aFrom', 'aWay', 'aMove', 'aSize', 'aLook']) assert.equal(geometry.getAttribute(name).count, puffs.length);
  const cells = new Set(puffs.map((_, i) => look.getX(i)));
  assert.equal(cells.size, PUFFS.cells);
  assert.ok([...cells].every((cell) => Number.isInteger(cell) && cell >= 0 && cell < PUFFS.cells));
});

test('steam is drawn only while some of it is in the air, vapour as long as the tanks are full', () => {
  const shared = createMirageUniforms(), steam = buildSmoke('steam', planGround(), light, shared, 0), vapour = buildSmoke('vapour', planVapour(), light, shared, 0, true);
  steam.show(steam.from - 1, 1);
  assert.equal(steam.mesh.visible, false);
  steam.show(steam.from + 1, 1);
  assert.equal(steam.mesh.visible, true);
  steam.show(steam.until + 1, 1);
  assert.equal(steam.mesh.visible, false);
  vapour.show(4000, 0.5);
  assert.equal(vapour.mesh.visible, true);
  vapour.show(4000, 0);
  assert.equal(vapour.mesh.visible, false);
});

test('all the smoke shares one light, so one change moves it all', () => {
  const shared = createMirageUniforms(), a = buildSmoke('a', planGround(), light, shared, 0), b = buildSmoke('b', planVapour(), light, shared, 0, true);
  assert.equal(a.mesh.material.uniforms.uFire, b.mesh.material.uniforms.uFire);
  assert.notEqual(a.mesh.material.uniforms.uClock, b.mesh.material.uniforms.uClock);
  assert.equal(a.mesh.material.uniforms.uTurn, shared.uTurn);
});

test('steam starts crisp and softens with age, and the vapour of the tanks stays as soft as it was', () => {
  const { vertexShader, fragmentShader } = buildSmoke('steam', planGround(), light, createMirageUniforms(), 0).mesh.material, { blur, over, rim } = SMOKE.soft.steam;
  assert.ok(blur[0] < blur[1] && over[0] < over[1] && rim < SMOKE.soft.rim[0]);
  assert.ok(vertexShader.includes(`smoothstep(${over[0].toFixed(1)}, ${over[1].toFixed(1)}, age)`));
  assert.ok(fragmentShader.includes(`uSoft > 0.5 ? ${SMOKE.soft.blur} : mix(${blur.join(', ')}, vFireWay.w)`));
  assert.equal(fragmentShader.split('texture2D(').length - 1, 4);
});

test('the crisp picture of the smoke stays near the fire, further out and later the soft one takes over without a step', () => {
  const { fragmentShader } = buildSmoke('steam', planGround(), light, createMirageUniforms(), 0).mesh.material, { away, share } = SMOKE.soft.sheet;
  assert.ok(away[1] > away[0] * 2 && share[0] < 0.5 && share[1] > share[0] * 1.5 && share[1] < 1);
  assert.ok(fragmentShader.includes(`mix(${share.join(', ')}, max(vFireWay.w, smoothstep(${away.map((metres) => metres.toFixed(1)).join(', ')}, fireMetres)))`));
});

test('the fire lights the billows from below their crowns: white-hot at the flame, orange beside it, then grey, so nothing turns brown', () => {
  const { fold, high, hot, warm, pale, warms, pales } = SMOKE.fire, { fragmentShader } = buildSmoke('steam', planGround(), light, createMirageUniforms(), 0).mesh.material;
  assert.ok(fold[0] < 0.7 && fold[1] === 1 && high[0] < high[1]);
  assert.ok(fragmentShader.includes(`mix(${fold[0]}, 1.0, smoothstep(${high.map((metres) => metres.toFixed(1)).join(', ')}, vReal.y - uPad))`));
  for (const [red, green, blue] of [hot, warm, pale]) assert.ok(red > green && green > blue);
  assert.ok(warm[2] < hot[2] / 3 && warm[2] < pale[2] / 3 && warms[1] <= pales[0]);
});

test('steam beside the flame glows from all sides, further away the cloud has a lit side and a cool dark one', () => {
  const { deep, even, behind } = SMOKE.fire, [red, green, blue] = SMOKE.nightAir, { vertexShader } = buildSmoke('steam', planGround(), light, createMirageUniforms(), 0).mesh.material;
  assert.ok(even[0] > even[1] * 2 && behind[0] < 0.5 && deep[0] < deep[1]);
  assert.ok(blue > green && green > red && SMOKE.nightTop > 0.5);
  assert.ok(vertexShader.includes('uLamps / (1.0 + uFire * '));
});

test('only the steam at the flame is too bright for the picture, the rest of the cloud keeps its folds', () => {
  const { gain, reach, fades } = SMOKE.fire, shown = (metres: number): number => LAUNCH_SITE.fire.bright * gain * Math.exp(-metres / fades) / (1 + (metres / reach) ** 2) * NIGHT.exposure;
  assert.ok(shown(0) > 4 && shown(70) < 1.6 && shown(140) < 0.4, `${shown(0)} ${shown(70)} ${shown(140)}`);
  assert.ok(buildSmoke('steam', planGround(), light, createMirageUniforms(), 0).mesh.material.fragmentShader.includes(`uFire * ${gain} * exp(`));
  assert.ok(SMOKE.moon < 1 && SMOKE.nightAir[2] < 0.05);
});

test('a tint colours the light on the puffs but not the glow of the fire, and without one the smoke stays as it is', () => {
  const shared = createMirageUniforms(), plain = buildSmoke('steam', planGround(), light, shared, 0).mesh.material, dust = buildSmoke('dust', planGround(), light, shared, 0, false, [0.6, 0.45, 0.3]).mesh.material;
  assert.deepEqual([plain.uniforms.uTint?.value, dust.uniforms.uTint?.value], [new THREE.Vector3(1, 1, 1), new THREE.Vector3(0.6, 0.45, 0.3)]);
  assert.equal(plain.fragmentShader, dust.fragmentShader);
  assert.ok(plain.fragmentShader.includes('mix(day, dark, night) * uTint + tint * glow'));
});

test('the sky lights every puff from above however the puff is turned, so the cloud is shaded as one body', () => {
  const { vertexShader, fragmentShader } = buildSmoke('steam', planGround(), light, createMirageUniforms(), 0).mesh.material;
  assert.ok(vertexShader.includes('vOver = vec3(c * seen[1].x + s * seen[1].y, c * seen[1].y - s * seen[1].x, seen[1].z);'));
  assert.ok(fragmentShader.includes('over = sixWay(vOver, near.rgb, far), under = sixWay(-vOver, near.rgb, far)'));
  assert.ok(!fragmentShader.includes('shade.g *') && !fragmentShader.includes('near.g *'));
  assert.ok(Math.max(...SMOKE.hazier) < 0.6 && fragmentShader.includes(`* mix(${SMOKE.hazier.join(', ')}, night), haze =`), 'the haze in front never hides the folds');
  const { share, over } = SMOKE.nightRise;
  assert.ok(share[1] > share[0] * 2 && fragmentShader.includes(`mix(${share.join(', ')}, smoothstep(${over.map((metres) => metres.toFixed(1)).join(', ')}, vReal.y - uPad))`));
});

test('by day the steam has a bright side and a dark one and never burns out to a white patch', () => {
  const { dayAir, dayGround, dayTop, bulk, soft: { day }, hazier, hazeMost } = SMOKE, whole = bulk.share * day.bulk, away = 730 * hazier[0] * DAY.fogDensity, haze = Math.min(1 - Math.exp(-away * away), hazeMost), luma = [0.2126, 0.7152, 0.0722];
  const shown = (puff: number, side: number, over: number, under: number): number => luma.reduce((sum, weight, i) => {
    const steam = (steamSun[i] ?? 0) * (puff * (1 - whole) + side * whole) + (dayAir[i] ?? 0) * (0.5 * (1 - dayTop) + over * dayTop) + (dayGround[i] ?? 0) * under;
    return sum + weight * (steam * (1 - haze) + (DAY.fog[i] ?? 0) * haze);
  }, 0);
  const bright = shown(0.8, bulk.lit[1], 0.8, 0.2), dark = shown(0.15, bulk.lit[0], 0.35, 0.55);
  assert.ok(bright > 0.45 && bright < 0.65 && dark < bright / 2.4 && dark > 0.12, `${bright.toFixed(3)} and ${dark.toFixed(3)}`);
  assert.ok(steamSun[0] > steamSun[1] && steamSun[1] > steamSun[2], 'warm where the sun meets it');
  assert.ok(day.sheet < 0.3 && day.blur < 0.5 && buildSmoke('steam', planGround(), light, createMirageUniforms(), 0).mesh.material.fragmentShader.includes(`* mix(${day.sheet}, 1.0, night);`), 'the folds of each puff stay crisp by day');
});
