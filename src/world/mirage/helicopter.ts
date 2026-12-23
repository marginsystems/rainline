import * as THREE from 'three';
import { clamp, damp, lerp, mod, smoothstep, wrapAngle } from '../../../sim/math.ts';
import type { FarVoice } from '../../audio/far-voices.ts';
import type { Mover } from '../../render/camera-shutter.ts';
import { mirageAssets } from './assets.ts';
import { buildSearchlight } from './helicopter-beam.ts';
import { createFlight, planFlight } from './helicopter-flight.ts';
import { buildHullLights, HULL_LIGHTS, lightBeats, SEARCH_LENS } from './helicopter-lights.ts';
import { dressHelicopter } from './helicopter-model.ts';
import { buildRotorBlur, ROTORS } from './helicopter-rotor.ts';
import type { Landmark, LandmarkMaker, LandmarkSite } from './landmarks.ts';

export const HELICOPTER = {
  jump: { metres: 3, speed: 130 },
  unseen: [430, 600],
  box: { half: [5.4, 2.2, 7.8], centreY: 0.4 },
  gimbal: { rate: 11, camera: [-0.35, 1.57], lamp: [-0.2, 1.57], stowed: [0, 0.7], woken: [0.12, 0.42] },
  flap: { lag: 0.07, most: 0.06 },
  glow: { city: [0.34, 0.215, 0.12], bridge: [0.12, 0.126, 0.135], over: [1270, 1410] },
  voice: { sound: 'far-helicopter-loop', loud: 0.62, rate: 1.2, near: 26, reach: 620, slap: 0.4, hurry: 0.05, bank: 0.55, sink: 0.05, push: 0.012, settle: 2.5 },
} as const;

type Sounding = { -readonly [Key in keyof FarVoice]: FarVoice[Key] };

export const jumps = (moved: number, dt: number): boolean => Math.abs(moved) > HELICOPTER.jump.metres + HELICOPTER.jump.speed * dt;

export function gimbalTo(x: number, y: number, z: number, [up, down]: readonly [number, number]): readonly [yaw: number, pitch: number] {
  return [Math.atan2(x, z), clamp(Math.atan2(-y, Math.hypot(x, z)), up, down)];
}

export function createHelicopter(model: THREE.Object3D, { track, shared, stage }: LandmarkSite): Landmark {
  const { gimbal, flap, glow, voice: sound } = HELICOPTER, group = new THREE.Group(), body = dressHelicopter(model, shared), { hull, rotor, fan, camera, lamp } = body, flight = createFlight(planFlight(track)), { state } = flight;
  const main = buildRotorBlur(ROTORS.main, shared), tail = buildRotorBlur(ROTORS.tail, shared), lights = buildHullLights(HULL_LIGHTS), lens = buildHullLights([SEARCH_LENS]), search = buildSearchlight(track);
  const mover: Mover = { key: hull, matrix: hull.matrixWorld, half: HELICOPTER.box.half, centreY: HELICOPTER.box.centreY }, voice: Sounding = { sound: sound.sound, place: hull.position, loud: 0, rate: sound.rate, near: sound.near, reach: sound.reach, takes: 0 };
  const aim = new THREE.Vector3(), glass = new THREE.Vector3(), drawn = new THREE.Vector2(), city = new THREE.Color().setRGB(...glow.city), bridge = new THREE.Color().setRGB(...glow.bridge);
  let last = Number.NaN, seconds = 0, load = 0;
  main.disc.position.copy(rotor.position);
  tail.disc.position.copy(fan.position);
  tail.disc.rotation.z = Math.PI / 2;
  for (const part of [hull, rotor, camera, lamp]) part.rotation.order = 'YXZ';
  lamp.add(lens.points);
  hull.add(main.disc, tail.disc, lights.points);
  group.add(hull, search.shaft, search.pool);

  const point = (part: THREE.Object3D, at: THREE.Vector3, limits: readonly [number, number]): readonly [number, number] => {
    hull.worldToLocal(aim.copy(at)).sub(part.position);
    return gimbalTo(aim.x, aim.y, aim.z, limits);
  };
  return {
    group,
    overlays: [main.disc, tail.disc, lights.points, lens.points, search.shaft, search.pool],
    voices: [voice],
    update({ dt, station, speed, night, shelter, eye, car }) {
      const { length } = track, first = Number.isNaN(last), moved = first ? 0 : mod(station - last + length / 2, length) - length / 2, cut = first || jumps(moved, dt);
      last = station;
      seconds += dt;
      flight.update(dt, station, cut || dt <= 0 ? speed : moved / dt, shelter);
      hull.position.set(state.x, state.y, state.z);
      hull.rotation.set(state.pitch, state.yaw, state.roll);
      load = damp(load, clamp(Math.abs(state.roll) * sound.bank + Math.max(-state.vy, 0) * sound.sink + Math.hypot(state.ax, state.az) * sound.push, 0, 1), sound.settle, dt);
      voice.loud = sound.loud * (1 + sound.slap * load);
      voice.rate = sound.rate * (1 + sound.hurry * load);
      search.follow(dt, station, night, seconds);
      group.visible = station < HELICOPTER.unseen[0] || station > HELICOPTER.unseen[1];
      if (!group.visible) return;
      stage.accompany(mover);

      const away = hull.position.distanceTo(eye), tall = stage.renderer.getDrawingBufferSize(drawn).y, share = cut ? 1 : 1 - Math.exp(-gimbal.rate * dt);
      main.update(dt, night, away);
      tail.update(dt, night, away);
      rotor.rotation.y = main.angle;
      main.disc.rotation.set(clamp(state.pitchRate * flap.lag, -flap.most, flap.most), 0, clamp(state.rollRate * flap.lag, -flap.most, flap.most));

      const [yaw, pitch] = point(camera, car, gimbal.camera), [lampYaw, lampPitch] = point(lamp, search.aim, gimbal.lamp), woken = smoothstep(...gimbal.woken, night);
      camera.rotation.set(lerp(camera.rotation.x, pitch, share), camera.rotation.y + wrapAngle(yaw - camera.rotation.y) * share, 0);
      lamp.rotation.set(lerp(gimbal.stowed[1], lampPitch, woken), lampYaw * woken, 0);
      hull.updateMatrixWorld(true);

      const beats = lightBeats(seconds, night, search.power);
      body.setNight(night);
      body.glowBelow.copy(city).lerp(bridge, smoothstep(...glow.over, station)).multiplyScalar(night);
      lights.update(beats, tall);
      lens.update(beats, tall);
      search.shine(glass.set(...SEARCH_LENS.at).applyMatrix4(lamp.matrixWorld), seconds);
    },
  };
}

export const buildHelicopter: LandmarkMaker = (site) => createHelicopter(mirageAssets().helicopter, site);
