import * as THREE from 'three';
import { FLAT_TERRAIN } from '../../../sim/body.ts';
import { ROOF, STATION } from '../../../sim/mirage/course.ts';
import { WAVES, worldAt } from '../../../sim/mirage/world.ts';
import { lerp, mod } from '../../../sim/math.ts';
import { buildTrack, sampleAt } from '../../../sim/track.ts';
import type { Stage } from '../../render/stage.ts';
import type { Venue, VenueInfo } from '../venue.ts';
import { mirageAssets } from './assets.ts';
import { loadLight } from './baked.ts';
import { buildCoast } from './coast.ts';
import { createMirageUniforms } from './finish.ts';
import { buildGlimmer } from './glimmer.ts';
import { buildGround } from './ground.ts';
import { buildHarbour } from './harbour.ts';
import { createCarLamps } from './lamps.ts';
import { buildNight } from './night.ts';
import { loadProbes } from './probes.ts';
import { buildBridge } from './ramp.ts';
import { createMirageSky } from './sky.ts';
import { buildTrain } from './train.ts';
import { buildTunnel } from './tunnel.ts';
import { buildWater } from './water.ts';

export const MIRAGE = {
  rainColour: [0.5, 0.58, 0.8],
  rainAmount: 0.5,
  rainDensity: 0.4,
  dryWetness: 0,
  wetWetness: 1,
  roofMirror: [STATION.rampTo - 30, STATION.roofTo + 10],
  detail: [0.3, 1],
  fullDetail: 112,
  cityFrom: WAVES.swap.trigger - 2,
} as const;

export function buildMirageVenue(info: VenueInfo, stage: Stage, initiallyActive = true): Venue {
  const track = buildTrack(info.layout);
  const shared = createMirageUniforms();
  const sky = createMirageSky(stage.scene, stage.renderer, shared, initiallyActive);
  const ground = buildGround(track, stage.reflection, shared);
  const tunnel = buildTunnel(track, shared);
  const coast = buildCoast(track, shared, mirageAssets());
  const harbour = buildHarbour(track, shared);
  const city = buildNight(track, shared), train = buildTrain(track, shared, stage.reflection), bridge = buildBridge(track, shared), lamps = createCarLamps(track);
  const water = buildWater(track, stage.waterReflection, shared.uTime);
  const ahead = new THREE.Vector3(), size = new THREE.Vector2(), glimmer = buildGlimmer(track, () => stage.renderer.getDrawingBufferSize(size).y);
  const group = new THREE.Group();
  group.add(ground.group, tunnel.group, coast.group, city.group, train.group, bridge.group, lamps.group, harbour.group, water.mesh, glimmer.points);
  const light = loadLight(group, shared), probes = loadProbes(shared);
  let night = 0;

  return {
    info, track, sky, group,
    road: ground.road,
    overlays: [water.mesh, glimmer.points, ...ground.overlays, ...ground.glowing, ...tunnel.glowing, ...coast.unshaded, harbour.group, ...city.glowing, ...train.glowing, ...bridge.glowing],
    rainColour: MIRAGE.rainColour,
    get rainAmount() { return MIRAGE.rainAmount * night; },
    rainDensity: MIRAGE.rainDensity,
    terrain: FLAT_TERRAIN,
    update(view) {
      const sample = sampleAt(track, view.trackIndex);
      const station = mod(sample.s + (view.x - sample.x) * sample.tx + (view.z - sample.z) * sample.tz, track.length);
      const moment = worldAt(station);
      night = moment.night;
      shared.uTime.value = performance.now() / 1000;
      shared.uTall.value = view.viewportHeight;
      light.update(shared.uTime.value);
      probes.update(shared.uTime.value);
      sky.setMoment(moment);
      water.update(moment.night, moment.dusk, sky.sunWay);
      stage.reflection.enabled = night > 0;
      stage.reflection.height = station > MIRAGE.roofMirror[0] && station < MIRAGE.roofMirror[1] ? ROOF.height : 0;
      ground.update(station, lerp(MIRAGE.dryWetness, MIRAGE.wetWetness, night));
      tunnel.update(station);
      stage.camera.getWorldDirection(ahead);
      coast.update(station, night < 1, { x: view.x, z: view.z, yaw: Math.atan2(ahead.x, ahead.z), detail: lerp(...MIRAGE.detail, Math.min(1, view.treeDetailMetres / MIRAGE.fullDetail)) });
      const lit = station > MIRAGE.cityFrom && station < WAVES.swap.until;
      city.update(station, lit);
      train.update(station, lit);
      bridge.update(station, lit);
      lamps.update(station);
      glimmer.update(night);
      harbour.update(station);
      return moment.shelter;
    },
    dispose() {
      sky.dispose();
      shared.tProbe.value.dispose();
      group.traverse((object) => {
        if (!(object instanceof THREE.Mesh || object instanceof THREE.Points)) return;
        object.geometry.dispose();
        for (const material of [object.material].flat()) {
          if ('map' in material && material.map instanceof THREE.CanvasTexture) material.map.dispose();
          material.dispose();
        }
      });
    },
  };
}
