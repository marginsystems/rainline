import * as THREE from 'three';
import { clamp, lerp } from '../../../sim/math.ts';
import { LEAD } from '../../../sim/mirage/world.ts';
import type { FarVoice } from '../../audio/far-voices.ts';
import { WATER_LAYER } from '../../render/reflection.ts';
import { buildDeckLamps, type DeckLamp } from './deck-lamps.ts';
import type { DeckClock } from './deck-skin.ts';
import { createDrawWatch, DRAWBRIDGE, drawPose, type DrawMoment, type DrawPose } from './draw-plan.ts';
import { buildSplash, planSplash, SPLASH } from './drawbridge-spray.ts';
import type { MirageUniforms } from './finish.ts';
import { goneShare, HEAVE, leadStation } from './heave.ts';
import type { Landmark } from './landmarks.ts';
import type { Triple } from './solid.ts';
import { glowing, solidly } from './wave-rise.ts';

export interface Drawbridge {
  readonly shared: MirageUniforms;
  readonly clock: DeckClock;
  readonly pivot: Triple;
  readonly across: Triple;
  readonly centre: Triple;
  readonly rests: readonly Triple[];
  readonly deck: THREE.Mesh | null;
  readonly steel: THREE.Mesh | null;
  readonly lenses: THREE.Mesh | null;
  readonly piers: THREE.Mesh | null;
  readonly lamps: readonly DeckLamp[];
  readonly beacons: readonly DeckLamp[];
}

export function facingRoad(mesh: THREE.Mesh): void {
  mesh.receiveShadow = true;
  mesh.layers.enable(WATER_LAYER);
}

interface Voice extends FarVoice {
  takes: number;
  rate: number;
}

export function buildDrawbridge({ shared, clock, pivot, across, centre, rests, deck, steel, lenses, piers, lamps, beacons }: Drawbridge): Landmark {
  const { wave, spray: lasts, jolt, voices } = DRAWBRIDGE, group = new THREE.Group(), standing = new THREE.Group(), leaf = new THREE.Group(), pose: DrawPose = { up: 0, open: 0 }, axis = new THREE.Vector3(...across).normalize(), place = new THREE.Vector3(...pivot), spot = new THREE.Vector3();
  const lit = [buildDeckLamps(lamps, clock), buildDeckLamps(beacons, clock)] as const, splash = buildSplash(planSplash(rests, pivot), shared), watch = createDrawWatch(), middle = new THREE.Vector3(...centre);
  const voice = (sound: DrawMoment | 'water'): Voice => ({ rate: 1, ...voices[sound], place: middle, near: voices.near, reach: voices.reach, takes: 0 }), heard = { falls: voice('falls'), lands: voice('lands') }, water = voice('water');
  for (const [mesh, dress] of [[deck, facingRoad], [steel, solidly], [lenses, glowing]] as const) if (mesh) {
    dress(mesh);
    leaf.add(mesh);
  }
  if (piers) {
    solidly(piers);
    standing.add(piers);
  }
  for (const { points } of lit) points.renderOrder = SPLASH.draws.lamps;
  leaf.add(lit[0].points);
  leaf.matrixAutoUpdate = false;
  standing.add(leaf, lit[1].points);
  standing.name = 'drawbridge';
  group.add(standing, splash.group);
  let landed: number | null = null, shaken = 0;
  return {
    group, overlays: [lit[0].points, lit[1].points, splash.group], voices: [heard.falls, heard.lands, water],
    get jolt() { return shaken; },
    update({ dt, station, speed, route, night, eye }) {
      const ahead = route?.split ?? 0, lead = Math.min(station + ahead, wave.until - LEAD.short), moment = watch(station < wave.until ? lead : 0);
      shaken = 0;
      clock.uStation.value = leadStation(wave, station, ahead);
      standing.visible = station < wave.until && lead > wave.trigger;
      if (landed !== null) landed = landed + dt < lasts && lead > DRAWBRIDGE.falls[0] ? landed + dt : null;
      if (moment) {
        heard[moment].takes += 1;
        heard[moment].rate = moment === 'falls' ? clamp(speed / voices.pace, ...voices.rate) : 1;
      }
      if (moment === 'lands') {
        landed = 0;
        water.takes += 1;
        shaken = lerp(jolt.near, jolt.far, clamp(ahead / LEAD.reach, 0, 1));
      }
      splash.update(landed, eye, dt);
      if (!standing.visible) return;
      drawPose(lead, pose);
      standing.position.y = pose.up - HEAVE.goes.drop * goneShare(wave, station);
      leaf.matrix.makeRotationAxis(axis, -pose.open);
      spot.copy(place).applyMatrix4(leaf.matrix);
      leaf.matrix.setPosition(place.x - spot.x, place.y - spot.y, place.z - spot.z);
      leaf.matrixWorldNeedsUpdate = true;
      for (const { update } of lit) update(night, shared.uTime.value, shared.uTall.value);
    },
  };
}
