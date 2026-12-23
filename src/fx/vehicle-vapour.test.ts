import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createCar } from '../../sim/car.ts';
import { buildTrack, MIDNIGHT_LOOP } from '../../sim/track.ts';
import { FIRE } from '../world/exhaust-backfire.ts';
import type { ParticleSpawn } from './particles.ts';
import { createPlayerExhaust, exhaustOutput, tyreSmokeDemand, VAPOUR } from './vehicle-vapour.ts';

const coasting = { onRoad: true, drifting: false, speed: 20, slip: 0, wheelSpin: 0 };
const drifting = { ...coasting, drifting: true, slip: 0.55 };

test('drift, locked rear tyres and a standing burnout produce smoke while ordinary grip does not', () => {
  assert.equal(tyreSmokeDemand(coasting, false, 0), 0);
  assert.equal(tyreSmokeDemand(drifting, false, 0), 1);
  assert.equal(tyreSmokeDemand({ ...drifting, slip: -drifting.slip }, false, 0), 1);
  assert.equal(tyreSmokeDemand({ ...coasting, speed: 0, wheelSpin: 1 }, false, 0), 1);
  assert.equal(tyreSmokeDemand({ ...coasting, speed: 0 }, true, 0), 0);
  assert.equal(tyreSmokeDemand(coasting, true, 0), VAPOUR.lockShare);
});

test('wet asphalt reduces the rubber plume and an off-road slide produces no rubber smoke', () => {
  const dry = tyreSmokeDemand(drifting, false, 0);
  const wet = tyreSmokeDemand(drifting, false, 1);
  assert.ok(Math.abs(wet - dry * VAPOUR.wetSmokeShare) <= Number.EPSILON);
  assert.equal(tyreSmokeDemand({ ...drifting, onRoad: false, wheelSpin: 1 }, true, 0), 0);
});

test('tailpipe vapour is faint at idle, responds to load and pulses, fades at speed and turns to thin hot haze in a boost', () => {
  const idle = exhaustOutput(0, 0, false, 1, 0);
  const load = exhaustOutput(1, 0, false, 1, 0);
  const betweenPulses = exhaustOutput(1, 0, false, VAPOUR.exhaustPulseBaseline, 0);
  const moving = exhaustOutput(1, 55, false, 1, 0);
  const wet = exhaustOutput(0, 0, false, 1, 1);
  assert.ok(idle.rate > 0 && idle.alpha > 0 && idle.alpha < 0.1);
  assert.ok(load.rate > idle.rate && betweenPulses.rate < load.rate);
  assert.ok(moving.rate < load.rate && moving.alpha < idle.alpha);
  assert.ok(wet.alpha > idle.alpha);
  const nitro = exhaustOutput(1, 40, true, 1, 0);
  assert.ok(nitro.rate > load.rate && nitro.alpha > 0 && nitro.alpha < idle.alpha);
  assert.ok(exhaustOutput(1, 40, true, 1, 1).alpha > nitro.alpha);
});

test('the hot haze of a boost starts where the fire ends, not in front of it', () => {
  const puffs: ParticleSpawn[] = [], car = createCar(buildTrack(MIDNIGHT_LOOP)), pipe = new THREE.Vector3(0, 0.4, -2);
  const exhaust = createPlayerExhaust((puff) => puffs.push(puff)), visual = { exhausts: [pipe], localToWorld: (x: number, y: number, z: number, out: THREE.Vector3) => out.set(x, y, z) };
  car.boosting = true;
  car.speed = 50;
  for (let tick = 0; tick < 60; tick++) exhaust.emit(car, visual, 1, 0, 1 / 60);
  assert.ok(Math.abs(puffs.length - VAPOUR.nitro.rate) <= 1);
  for (const puff of puffs) assert.ok(puff.z < pipe.z - VAPOUR.nitro.behind[0] && puff.z > pipe.z - FIRE.box.length && puff.alpha < 0.1);
});

test('each lift-off burst leaves one thin puff that drifts on behind the car and never comes twice', () => {
  const puffs: ParticleSpawn[] = [], car = createCar(buildTrack(MIDNIGHT_LOOP)), pipe = new THREE.Vector3(0, 0.4, -2);
  const exhaust = createPlayerExhaust((puff) => puffs.push(puff)), visual = { backfires: 0, exhausts: [pipe], localToWorld: (x: number, y: number, z: number, out: THREE.Vector3) => out.set(x, y, z) };
  car.vz = car.speed = 40;
  const smoke = (): ParticleSpawn[] => puffs.filter(({ colour }) => colour === VAPOUR.pop.colour);
  exhaust.emit(car, visual, 0, 0, 0);
  assert.equal(smoke().length, 0);
  visual.backfires = 1;
  for (let tick = 0; tick < 5; tick++) exhaust.emit(car, visual, 0, 0, 0);
  assert.equal(smoke().length, VAPOUR.pop.puffs);
  for (const puff of smoke()) assert.ok(puff.alpha <= VAPOUR.pop.alpha && puff.z < pipe.z && puff.vz > 0 && puff.vz < car.vz);
  visual.backfires = 0;
  exhaust.emit(car, visual, 0, 0, 0);
  assert.equal(smoke().length, VAPOUR.pop.puffs);
});
