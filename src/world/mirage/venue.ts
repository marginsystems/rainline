import * as THREE from 'three';
import { FLAT_TERRAIN } from '../../../sim/body.ts';
import { deckHeight, roadLift } from '../../../sim/mirage/course.ts';
import { WAVES, worldAt } from '../../../sim/mirage/world.ts';
import { lerp, mod } from '../../../sim/math.ts';
import { drivenTrack } from '../../../sim/mirage/swell.ts';
import { buildTrack, sampleAt } from '../../../sim/track.ts';
import { yieldWhileLoading } from '../../render/gpu-rest.ts';
import type { Stage } from '../../render/stage.ts';
import { RIVAL_VOICES } from '../rival-voices.ts';
import type { Venue, VenueInfo } from '../venue.ts';
import { afterglowAt } from './afterglow.ts';
import { mirageAssets } from './assets.ts';
import { loadLight } from './baked.ts';
import { buildBridge } from './bridge.ts';
import { assembleCoast } from './coast.ts';
import { DISTANT, settles } from './distant.ts';
import { createMirageUniforms } from './finish.ts';
import { foldTransform } from './fold-pose.ts';
import { loadFoldLight } from './fold-light.ts';
import { buildGlimmer } from './glimmer.ts';
import { buildGround } from './ground.ts';
import { linkGrid, type GridCar } from './grid-programs.ts';
import { buildHarbour } from './harbour.ts';
import { buildLandmarks } from './landmarks.ts';
import { createCarLamps } from './lamps.ts';
import { buildMonorail } from './monorail.ts';
import { buildNight } from './night.ts';
import { loadProbes } from './probes.ts';
import { createMirageSky } from './sky.ts';
import { buildTunnel } from './tunnel.ts';
import { villageDress } from './village-dress.ts';
import { buildWater } from './water.ts';
import { voyageAlong } from '../../../sim/mirage/voyage-path.ts';
import { VOYAGE_REALMS } from '../voyage/realms.ts';
import { createVoyageWorld } from '../voyage/voyage-world.ts';

export const MIRAGE = {
  rainColour: [0.62, 0.65, 0.7],
  rainAmount: 0.5,
  rainDensity: 1,
  storm: 0,
  dryWetness: 0,
  wetWetness: 1,
  detail: [0.3, 1],
  fullDetail: 112,
  cityFrom: WAVES.swap.trigger - 2,
  leap: 12,
} as const;

export function buildMirageVenue(info: VenueInfo, stage: Stage, initiallyActive = true): Venue {
  const steps = assembleVenue(info, stage, initiallyActive);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

export async function openingVenue(info: VenueInfo, stage: Stage, car: GridCar | null): Promise<Venue> {
  const steps = assembleVenue(info, stage, false, car);
  let step = steps.next();
  while (!step.done) {
    await yieldWhileLoading(0);
    step = steps.next();
  }
  return step.value;
}

function* assembleVenue(info: VenueInfo, stage: Stage, initiallyActive: boolean, openingCar: GridCar | null = null): Generator<void, Venue> {
  const track = buildTrack(info.layout);
  const shared = createMirageUniforms();
  const sky = createMirageSky(stage.scene, stage.renderer, shared, initiallyActive, mirageAssets().sky);
  yield;
  const ground = buildGround(track, stage.reflection, shared);
  const lamps = createCarLamps(track, shared);
  if (openingCar && stage.linkOpening) void linkGrid(openingCar, sky.gridLight, lamps.group, ground.group, stage.linkOpening);
  const tunnel = buildTunnel(track, shared);
  yield;
  const coast = yield* assembleCoast(track, shared, { ...mirageAssets(), dress: villageDress(track, mirageAssets().dress) });
  yield;
  const harbour = buildHarbour(track, shared);
  const city = buildNight(track, shared, stage.reflection);
  yield;
  const bridge = buildBridge(track, shared), monorail = buildMonorail(track, shared);
  const water = buildWater(track, stage.waterReflection, shared, mirageAssets().land.shore);
  const ahead = new THREE.Vector3(), size = new THREE.Vector2(), pixels = (): number => stage.renderer.getDrawingBufferSize(size).y, glimmer = buildGlimmer(track, mirageAssets().land.geometry, pixels);
  yield;
  const landmarks = buildLandmarks({ track, shared, stage, rush: ground.road.rush }), car = new THREE.Vector3();
  const group = new THREE.Group(), home = new THREE.Group(), voyage = createVoyageWorld(stage, VOYAGE_REALMS), distant = new THREE.Group(), settleBridge = settles(bridge.group, home, distant, DISTANT.bridge);
  home.add(ground.group, tunnel.group, coast.group, city.group, monorail.group, bridge.group, harbour.group, landmarks.group, water.mesh, glimmer.points, distant);
  group.add(home, lamps.group, voyage.group);
  const light = loadLight(home, shared), probes = loadProbes(shared);
  let foldLight: ReturnType<typeof loadFoldLight> | null = null, disposed = false;
  void stage.firstPicture.then(() => {
    if (!disposed) foldLight = loadFoldLight(shared);
  });
  const last = new THREE.Vector3(NaN, 0, NaN), bend = new THREE.Matrix4(), heading = new THREE.Vector3();
  let night = 0;

  return {
    info, track: drivenTrack(info.layout), sky, group,
    road: ground.road, beamReceiver: shared,
    overlays: [water.mesh, glimmer.points, ...ground.overlays, ...ground.glowing, ...tunnel.glowing, ...coast.unshaded, harbour.group, ...city.glowing, monorail.group, ...bridge.glowing, distant, ...landmarks.overlays],
    voices: [...landmarks.voices, ...RIVAL_VOICES.all],
    get jolt() { return voyage.away ? 0 : landmarks.jolt; },
    get rumble() { return voyage.away ? voyage.shake : Math.max(voyage.shake, landmarks.rumble); },
    voyage,
    rainColour: MIRAGE.rainColour,
    get rainAmount() { return MIRAGE.rainAmount * night; },
    rainDensity: MIRAGE.rainDensity,
    storm: MIRAGE.storm,
    terrain: FLAT_TERRAIN,
    update(view) {
      const sample = sampleAt(track, view.trackIndex);
      const station = view.route?.station ?? mod(sample.s + (view.x - sample.x) * sample.tx + (view.z - sample.z) * sample.tz, track.length);
      const moment = worldAt(station);
      night = moment.night;
      shared.uTime.value = performance.now() / 1000;
      shared.uTall.value = view.viewportHeight;
      const { route, craft } = view, trip = route?.way === 'voyage' && route.craft && craft ? { v: voyageAlong(route.along), dt: view.dt ?? 0, speed: view.speed ?? 0, craft, parts: route.craft.parts, kit: route.craft.kit } : null;
      const realm = voyage.update(trip);
      home.visible = !voyage.away;
      sky.setRealm(realm);
      if (voyage.away) {
        lamps.rest();
        stage.reflection.enabled = false;
        return 0;
      }
      light.update(shared.uTime.value);
      probes.update(shared.uTime.value);
      foldLight?.update(shared.uTime.value, station, night);
      const afterglow = afterglowAt(route);
      sky.setMoment(moment, view.route?.height, afterglow);
      water.update(moment.night, moment.dusk, sky.glintWay, afterglow);
      stage.reflection.enabled = night > 0;
      stage.reflection.height = deckHeight(station);
      car.set(view.x, view.route?.height ?? roadLift(station), view.z);
      const folded = view.route && foldTransform(track, station, view.route.lateral, bend);
      if (folded) {
        car.applyMatrix4(bend);
        heading.set(Math.sin(view.yaw), 0, Math.cos(view.yaw)).transformDirection(bend);
      }
      const yaw = folded ? Math.atan2(heading.x, heading.z) : view.yaw;
      ground.update(station, lerp(MIRAGE.dryWetness, MIRAGE.wetWetness, night), folded ? { ...view, x: car.x, z: car.z, yaw } : view);
      tunnel.update(station);
      stage.camera.getWorldDirection(ahead);
      sky.setView(ahead.x, ahead.z);
      const { position } = stage.camera, follows = Math.hypot(view.x - last.x, view.z - last.z) < MIRAGE.leap, eye = { x: position.x + (follows ? view.x - last.x : 0), y: position.y, z: position.z + (follows ? view.z - last.z : 0) };
      last.set(view.x, 0, view.z);
      coast.update(station, night < 1, { x: view.x, z: view.z, eye, yaw: Math.atan2(ahead.x, ahead.z), detail: lerp(...MIRAGE.detail, Math.min(1, view.treeDetailMetres / MIRAGE.fullDetail)) });
      const lit = station > MIRAGE.cityFrom && station < WAVES.swap.until;
      city.update(station, lit, view.route?.guided);
      monorail.update(station);
      settleBridge(station);
      bridge.update(moment.night, shared.uTime.value, pixels());
      lamps.update(station, view.route?.way === 'sky' ? { x: view.x, y: view.route.height, z: view.z, along: view.route.along } : null);
      glimmer.update(night);
      harbour.update(station);
      landmarks.update({ dt: view.dt ?? 0, lap: view.lap ?? 0, station, speed: view.speed ?? 0, night: moment.night, dusk: moment.dusk, shelter: moment.shelter, eye: stage.camera.position, car, yaw, route: view.route });
      return moment.shelter;
    },
    dispose() {
      disposed = true;
      voyage.dispose();
      sky.dispose();
      foldLight?.dispose();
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
