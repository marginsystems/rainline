import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { CHASE_VIEW, NATIVE_HEIGHT_PIXELS, pixelsAcross } from '../render/pixel-footprint.ts';
import { STAGE_AWAKE } from '../render/stage.ts';
import { LANDING } from './landing.ts';
import { burst, PARTICLE, Particles, type ParticleSpawn } from './particles.ts';

test('mist can fade out in front of the camera, sparks stay as they are', () => {
  const uniforms = (nearFade?: readonly [number, number]) => (new Particles({ capacity: 1, map: new THREE.Texture(), additive: false, gravity: 0, drag: 0, ...(nearFade ? { nearFade } : {}) }).object.material as THREE.ShaderMaterial).uniforms;
  assert.deepEqual((uniforms(PARTICLE.nearFade)['uNear']?.value as THREE.Vector2).toArray(), [...PARTICLE.nearFade]);
  assert.deepEqual((uniforms()['uNear']?.value as THREE.Vector2).toArray(), [0, 0]);
});

test('vapour is lighter at its top than at its foot whichever way it is turned, sparks shine alike all over', () => {
  const shader = (additive: boolean): string => (new Particles({ capacity: 1, map: new THREE.Texture(), additive, gravity: 0, drag: 0 }).object.material as THREE.ShaderMaterial).vertexShader, light = `aColour.rgb * (1.0 + ${PARTICLE.topLight.toFixed(2)} * (position.x * s + position.y * c))`;
  assert.ok(shader(false).includes(light) && !shader(true).includes(light));
  assert.ok(PARTICLE.topLight > 0.4 && 1 - PARTICLE.topLight * Math.SQRT1_2 > 0.3);
});

test('gravity particles bounce off the floor and expire cleanly without uploading when idle', () => {
  const pool = new Particles({ capacity: 16, map: new THREE.Texture(), additive: true, gravity: 9, drag: 0.4 });
  const geometry = pool.object.geometry;
  assert.ok(geometry instanceof THREE.InstancedBufferGeometry);
  const centres = geometry.getAttribute('aCentre') as THREE.InstancedBufferAttribute;
  const startVersion = centres.version;
  pool.update(1 / 60);
  assert.equal(centres.version, startVersion);

  pool.spawn({ x: 0, y: 0.25, z: 0, vx: 4, vy: -5, vz: 0, life: 1, startSize: 0.2, endSize: 0.05, colour: [1, 1, 1], alpha: 1 });
  pool.update(0.05);
  assert.equal(geometry.instanceCount, 1);
  assert.ok(Math.abs((centres.array[1] ?? 0) - PARTICLE.floorY) < 1e-5);
  pool.update(0.05);
  assert.ok((centres.array[1] ?? 0) > PARTICLE.floorY + 0.02, `expected bounce above floor, got ${centres.array[1]}`);

  pool.update(1.1);
  assert.equal(geometry.instanceCount, 0);
  const afterExpire = centres.version;
  pool.update(1 / 60);
  assert.equal(centres.version, afterExpire);
});

test('a vapour atlas tile follows its particle through pool compaction', () => {
  const pool = new Particles({ capacity: 2, map: new THREE.Texture(), atlasColumns: 2, additive: false, gravity: 0, drag: 0 });
  const p = { x: 0, y: 0.25, z: 0, vx: 0, vy: 0, vz: 0, life: 1, startSize: 0.2, endSize: 0.35, colour: [1, 1, 1] as const, alpha: 1 };
  pool.spawn({ ...p, life: 0.1, tile: 1 });
  pool.spawn({ ...p, tile: 2 });
  pool.update(0.15);
  const geometry = pool.object.geometry;
  assert.ok(geometry instanceof THREE.InstancedBufferGeometry);
  assert.equal(geometry.instanceCount, 1);
  assert.equal(geometry.getAttribute('aShape').getZ(0), 2);
});

test('streaked sparks carry their own speed, and round puffs upload none', () => {
  const spark = { x: 0, y: 4, z: 0, vx: 9, vy: 2, vz: -3, life: 1, startSize: 0.03, endSize: 0.01, colour: [1, 1, 1], alpha: 1 } as const;
  const [streaks, puffs] = [0.02, 0].map((streakSeconds) => {
    const pool = new Particles({ capacity: 4, map: new THREE.Texture(), additive: true, gravity: 0, drag: 0, streakSeconds }), drift = pool.object.geometry.getAttribute('aDrift') as THREE.InstancedBufferAttribute, before = drift.version;
    pool.spawn(spark);
    pool.update(1 / 60);
    return { drift: [...drift.array.slice(0, 3)], uploads: drift.version - before };
  });
  assert.deepEqual(streaks?.drift, [9, 2, -3]);
  assert.ok((streaks?.uploads ?? 0) > 0);
  assert.equal(puffs?.uploads, 0);
});

test('a spark never gets thinner than a pixel, a far one glows less instead', () => {
  const pool = new Particles({ capacity: 1, map: new THREE.Texture(), additive: true, gravity: 0, drag: 0, streakSeconds: 0.01 }), { vertexShader, uniforms } = pool.object.material as THREE.ShaderMaterial;
  const glsl = (name: string): string => (vertexShader.split(`float ${name} = `)[1]?.split(';')[0] ?? '').replaceAll('projectionMatrix[1][1]', 'zoom').replaceAll('-view.z', 'away').replaceAll('aShape.x', 'size');
  const spark = new Function('size', 'away', 'zoom', 'uTall', 'uStreak', `const { max } = Math, least = ${glsl('least')}, wide = ${glsl('wide')}, held = ${glsl('held')}; return [wide, held];`) as (size: number, away: number, zoom: number, tall: number, streak: number) => [number, number];
  const { nearMetres, farMetres, widestFovDegrees } = CHASE_VIEW, zoom = 1 / Math.tan(widestFovDegrees * Math.PI / 360);
  for (const tall of [360, 1080, NATIVE_HEIGHT_PIXELS]) for (const away of [nearMetres, farMetres, 60]) for (const size of [...LANDING.size, PARTICLE.burstStartSize, PARTICLE.burstEndSize]) {
    const [wide, held] = spark(size, away, zoom, tall, 0.01);
    assert.ok(pixelsAcross(wide, away, widestFovDegrees, tall) > 1, `${size} m at ${away} m on ${tall} lines`);
    assert.ok(wide >= size && Math.abs(wide * held - size) < 1e-9);
  }
  assert.deepEqual(spark(0.2, farMetres, zoom, 1080, 0), [0.2, 1]);
  Reflect.apply(pool.object.onBeforeRender, pool.object, [{ getCurrentViewport: (into: THREE.Vector4) => into.set(0, 0, 1280, 720) }]);
  assert.equal(uniforms['uTall']?.value, 720);
});

test('sparks bounce off the road where it is, not off sea level', () => {
  const pool = new Particles({ capacity: 2, map: new THREE.Texture(), additive: true, gravity: 9, drag: 0 }), centres = pool.object.geometry.getAttribute('aCentre');
  pool.ground = 12;
  pool.spawn({ x: 0, y: 12.2, z: 0, vx: 0, vy: -8, vz: 0, life: 1, startSize: 0.03, endSize: 0.01, colour: [1, 1, 1], alpha: 1 });
  pool.update(0.05);
  assert.ok(Math.abs(centres.getY(0) - 12 - PARTICLE.floorY) < 1e-5);
  pool.update(0.05);
  assert.ok(centres.getY(0) > 12 + PARTICLE.floorY);
});

test('sparks on the bridge and sparks on the road below it each bounce off their own floor', () => {
  const pool = new Particles({ capacity: 4, map: new THREE.Texture(), additive: true, gravity: 9, drag: 0 }), centres = pool.object.geometry.getAttribute('aCentre');
  const spark = { x: 0, z: 0, vx: 0, vy: -8, vz: 0, life: 1, startSize: 0.03, endSize: 0.01, colour: [1, 1, 1], alpha: 1 } as const;
  pool.ground = 5;
  pool.spawn({ ...spark, y: 5.1, life: 0.06 });
  pool.spawn({ ...spark, y: 20.1, floor: 20 });
  pool.spawn({ ...spark, y: 3.1, floor: 3 });
  pool.spawn({ ...spark, y: 5.1 });
  pool.update(0.05);
  [5, 20, 3, 5].forEach((height, i) => assert.ok(Math.abs(centres.getY(i) - height - PARTICLE.floorY) < 1e-5, `${i}: ${centres.getY(i)}`));
  pool.ground = 8;
  pool.update(0.05);
  [20, 3].forEach((height, i) => assert.ok(centres.getY(i) > height + PARTICLE.floorY && centres.getY(i) < height + 0.5, `${i}: ${centres.getY(i)}`));
  assert.ok(Math.abs(centres.getY(2) - 8 - PARTICLE.floorY) < 1e-5);
});

test('spray in front of the car thins out over its body, the exhaust of the same pool stays', () => {
  const pool = new Particles({ capacity: 2, map: new THREE.Texture(), additive: false, gravity: 0, drag: 0, clearOfCar: { tile: 2, left: 0.18 } });
  const plain = new Particles({ capacity: 2, map: new THREE.Texture(), additive: false, gravity: 0, drag: 0 }), material = (from: Particles) => from.object.material as THREE.ShaderMaterial;
  assert.ok(material(pool).vertexShader.includes('1.0 - step(0.5, abs(tile - 2.0))'));
  assert.ok(material(pool).fragmentShader.includes('if (vPlace.w > 0.5) gl_FragColor.a *= besideCar(vPlace.xyz, vAlong);'));
  assert.ok(!material(plain).fragmentShader.includes('besideCar') && !material(plain).vertexShader.includes('vPlace'));
  const car = new THREE.Matrix4().makeRotationY(0.7).setPosition(4, 1, -9), held = material(pool).uniforms['uCars']?.value as readonly THREE.Matrix4[];
  pool.update(1 / 60, car);
  assert.ok(held.length === 1 && held[0] && new THREE.Vector3(4, 1, -9).applyMatrix4(held[0]).length() < 1e-9);
});

test('spray of each rival is held against its own body and keeps its picture tile', () => {
  const pool = new Particles({ capacity: 4, map: new THREE.Texture(), atlasColumns: 2, additive: false, gravity: 0, drag: 0, clearOfCar: { tile: 2, left: 0.04, cars: 3 } }), material = pool.object.material as THREE.ShaderMaterial, shapes = pool.object.geometry.getAttribute('aShape');
  const puff = { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, life: 1, startSize: 0.2, endSize: 0.4, colour: [1, 1, 1], alpha: 1, tile: 2 } as const, hull = { halfWidth: 1.1, front: 2.4, rear: -2, tall: 1.2 }, root = new THREE.Matrix4().makeRotationY(0.7).setPosition(40, 3, -20);
  for (const car of [0, 1, 2]) pool.spawn({ ...puff, car });
  pool.spawn({ ...puff, tile: 3 });
  pool.update(1 / 60);
  const packed = [0, 1, 2, 3].map((i) => shapes.getZ(i));
  assert.deepEqual(packed.map((shape) => shape % PARTICLE.tiles), [2, 2, 2, 3]);
  assert.deepEqual(packed.map((shape) => Math.floor(shape / PARTICLE.tiles)), [0, 1, 2, 0]);
  pool.follow(1, root, hull);
  pool.follow(3, root, hull);
  const cars = material.uniforms['uCars']?.value as readonly THREE.Matrix4[], corner = new THREE.Vector3(hull.halfWidth, hull.tall, hull.front).applyMatrix4(root);
  assert.ok(cars.length === 3 && cars[1] && corner.applyMatrix4(cars[1]).distanceTo(new THREE.Vector3(1, 1, 1)) < 1e-6);
  assert.ok(material.vertexShader.includes('uniform mat4 uCars[3];'));
});

test('sparks of a moving car run on with it, sparks of a standing one spread where they are', () => {
  const thrown: ParticleSpawn[] = [], pool = { spawn: (spark: ParticleSpawn) => { thrown.push(spark); } };
  burst(pool, 0, 0, 0, 40, 4, [1, 1, 1], { vx: 0, vz: 50 });
  assert.ok(thrown.every(({ vz }) => vz > 50 * PARTICLE.burstCarry[0] - 4 && vz < 50 * PARTICLE.burstCarry[1] + 4));
  assert.ok(Math.max(...thrown.map(({ vz }) => vz)) - Math.min(...thrown.map(({ vz }) => vz)) > 12);
  thrown.length = 0;
  burst(pool, 0, 0, 0, 40, 4, [1, 1, 1]);
  assert.ok(thrown.every(({ vx, vz }) => Math.hypot(vx, vz) <= 4 * Math.SQRT2));
});

test('leaf particle pools stay visible before wake, hide when empty after wake, and never hide a parent with children', () => {
  const scene = new THREE.Scene();
  scene.userData[STAGE_AWAKE] = false;
  const sparks = new Particles({ capacity: 4, map: new THREE.Texture(), additive: true, gravity: 9, drag: 0.4 });
  const smoke = new Particles({ capacity: 4, map: new THREE.Texture(), additive: false, gravity: -1, drag: 1 });
  const child = new THREE.Mesh();
  smoke.object.add(child);
  scene.add(sparks.object, smoke.object);

  sparks.update(1 / 60);
  smoke.update(1 / 60);
  assert.equal(sparks.object.visible, true);
  assert.equal(smoke.object.visible, true);

  scene.userData[STAGE_AWAKE] = true;
  sparks.update(1 / 60);
  smoke.update(1 / 60);
  assert.equal(sparks.object.visible, false);
  assert.equal(smoke.object.visible, true);

  sparks.spawn({ x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, life: 0.5, startSize: 0.1, endSize: 0.1, colour: [1, 1, 1], alpha: 1 });
  sparks.update(1 / 60);
  assert.equal(sparks.object.visible, true);

  sparks.clear();
  smoke.clear();
  assert.equal(sparks.object.visible, false);
  assert.equal(smoke.object.visible, true);
});
