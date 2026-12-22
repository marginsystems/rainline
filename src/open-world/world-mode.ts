import * as THREE from 'three';
import { IDLE_INPUT, type CarInput, type CarState } from '../../sim/car.ts';
import { lerp, wrapAngle } from '../../sim/math.ts';
import { collideCar, createAir, placeCar, stepFreeCar, type Air } from '../../sim/world/drive.ts';
import { wheelRoadOffset, type RideSample, type WheelFootprint } from '../../sim/suspension.ts';
import type { CarTune } from '../../sim/tuning.ts';
import { buildGraph, findRoute, spotNear, type Route } from '../../sim/world/gps.ts';
import { bustShare, clearHeat, copWitnesses, createPolice, evadeShare, POLICE, pullOverShare, reportCrime, stepPolice, type PoliceEvent } from '../../sim/world/police.ts';
import { roadSample } from '../../sim/world/roads.ts';
import { STOREFRONT } from '../../sim/world/storefront.ts';
import { garageAt, groundHeight, nearestGarage, nearestRoadTo, pushOutOfBlocks, type Garage, type World } from '../../sim/world/world.ts';
import { MIX } from '../audio/audio.ts';
import { POLICE_RADIOS, type ShotSound } from '../audio/sounds.ts';
import type { OfferExhaust } from '../fx/near-exhaust.ts';
import { createNameTags, type NameTagView } from '../hud/name-tags.ts';
import { createWorldHud, type GarageChoice, type MapDot } from '../hud/world-hud.ts';
import { connectRealtime, findSession, type RealtimeLink } from '../net/realtime.ts';
import { CAR_PAINTS, paintById } from '../world/car-model.ts';
import type { TownActivity } from '../world/open-world/town-activity.ts';
import { decodeFleetFlags, loadFleetView, type FleetCar, type FleetView } from '../world/open-world/fleet-view.ts';
import { createGarageLedger, type GarageStorage } from './garage-progress.ts';
import { createGarageExitState, stepGarageExit } from './garage-exit.ts';
import { PURSUIT_AUDIO, pursuitIntensity } from './pursuit-audio.ts';

export const WORLD_MODE = {
  storageKey: 'rainline.garage',
  garageEnterSpeed: 9,
  wheelCount: 4,
  garageCooldownSeconds: 4.5,
  garagePromptMetres: 22,
  garagePromptMaxSpeed: 10,
  drownSeconds: 1.6,
  routeEverySeconds: 0.75,
  roadLabelEverySeconds: 0.1,
  bigAirSeconds: 1.1,
  bigAirPoints: 500,
  copCapacity: 16,
  friendCapacity: 32,
  copModel: 'models/traffic/police.glb',
  friendModel: 'models/strada.glb',
  respawnReach: 1,
  cameraRadius: 0.7,
  netWorld: 'malibu',
  stateAngles: [3],
  stateDiscrete: [6, 7],
  hitTrafficFrom: 4,
  pedestrianBumpSound: 0.25,
  pedestrianBumpShake: 0.075,
  glassImpactSound: 0.4,
  glassImpactShake: 0.12,
  witnessRange: 90,
} as const;

export interface WorldModeHooks {
  toast(text: string, tone: 'good' | 'best' | 'bad'): void;
  play(sound: ShotSound, volume: number): void;
  shake(amount: number): void;
  points(points: number): void;
  fine(amount: number): number;
  storage: GarageStorage;
  repair(): void;
  setCarbonSpoiler(fitted: boolean): void;
}

export interface WorldMode {
  readonly air: Air;
  readonly inGarage: boolean;
  readonly hatchOpen: boolean;
  readonly pursuit: number;
  readonly overlays: readonly THREE.Object3D[];
  spawn(car: CarState): void;
  bankDrift(points: number): number;
  rideAt(root: THREE.Object3D, wheels: readonly WheelFootprint[]): RideSample;
  step(car: CarState, input: CarInput, dt: number, tune: CarTune, wetness: number): boolean;
  respawn(car: CarState): void;
  trafficHit(car: CarState, impact: number): void;
  confine(position: THREE.Vector3): number;
  pose(root: THREE.Object3D, alpha: number): void;
  frame(car: CarState, x: number, z: number, yaw: number, dt: number, seconds: number, camera: THREE.Camera, input: CarInput, exhaust?: OfferExhaust): void;
  setPaint(id: string): void;
  setActive(active: boolean): void;
  dispose(): void;
}

const STATE_ANGLES: ReadonlySet<number> = new Set(WORLD_MODE.stateAngles);
const STATE_DISCRETE: ReadonlySet<number> = new Set(WORLD_MODE.stateDiscrete);

type Destination = { readonly kind: 'garage'; readonly garage: Garage } | { readonly kind: 'place'; readonly id: string; readonly label: string; readonly x: number; readonly z: number };

export function createWorldMode(world: World, scene: THREE.Scene, hudRoot: HTMLElement, hideFromAo: (object: THREE.Object3D) => void, prepare: (object: THREE.Object3D) => Promise<void>, paint: string, hooks: WorldModeHooks, activity: TownActivity): WorldMode {
  const air = createAir();
  const police = createPolice(world);
  const graph = buildGraph(world);
  const hud = createWorldHud(world);
  const ledger = createGarageLedger(hooks.storage);
  hudRoot.dataset['world'] = 'on';
  hudRoot.append(hud.element);
  const nameTags = createNameTags();
  hud.element.prepend(nameTags.element);
  const random = Math.random;
  const places: Destination[] = [
    ...world.garages.map((garage): Destination => ({ kind: 'garage', garage })),
    ...Array.from(world.storefronts.values(), ({ id, label, x, z, nx, nz }): Destination => ({
      kind: 'place', id, label, x: x + nx * STOREFRONT.approach, z: z + nz * STOREFRONT.approach,
    })),
    ...world.ramps.slice(0, 1).map((ramp): Destination => ({ kind: 'place', id: ramp.id, label: 'Beach ramp', x: ramp.x, z: ramp.z - 40 })),
    { kind: 'place', id: 'pier', label: 'Malibu Pier', x: 700, z: 760 },
    { kind: 'place', id: 'canyon', label: 'Latigo Canyon', x: -900, z: -10 },
  ];
  const placeId = (place: Destination): string => (place.kind === 'garage' ? place.garage.id : place.id);
  const placeLabel = (place: Destination): string => (place.kind === 'garage' ? place.garage.name : place.label);
  const placePoint = (place: Destination): { x: number; z: number } => (place.kind === 'garage' ? { x: place.garage.x, z: place.garage.z } : { x: place.x, z: place.z });
  let destination: Destination | null = null;
  let route: Route | null = null;
  let routeIn = 0;
  let roadLabelIn = 0;
  let roadLabel = 'Malibu';
  let garage: Garage | null = null;
  let hatchOpen = false;
  let garageCooldown = 0;
  let mustLeavePad = false;
  const garageExit = createGarageExitState();
  let pendingAir = 0;
  let landingSpeed = 0;
  const ride = { grounded: true, landingSpeed: 0, sport: false, offsets: new Float32Array(WORLD_MODE.wheelCount) };
  let currentPaint = paint;
  let cops: FleetView | null = null;
  let friends: FleetView | null = null;
  let link: RealtimeLink | null = null;
  let disposed = false;
  let active = true;
  let connectToken = 0;
  const overlays: THREE.Object3D[] = [];
  let online = '';
  let exitAsked = false;
  let previousY = 0;
  let renderAlpha = 1;
  let radioCooldown = 0;
  let livePursuit = 0;
  const dots: MapDot[] = [];
  const copCars: FleetCar[] = [];
  const friendCars: FleetCar[] = [];
  const tagViews: NameTagView[] = [];

  const playPoliceRadio = (): void => {
    if (radioCooldown > 0) return;
    const clip = POLICE_RADIOS[Math.floor(random() * POLICE_RADIOS.length)];
    if (!clip) return;
    radioCooldown = PURSUIT_AUDIO.radioCooldownSeconds;
    hooks.play(clip, PURSUIT_AUDIO.radioVolume);
  };

  void loadFleetView(WORLD_MODE.copModel, WORLD_MODE.copCapacity, { lightbar: true, prepare }).then((view) => {
    if (disposed) {
      view.dispose();
      return;
    }
    cops = view;
    view.group.visible = active;
    scene.add(view.group);
    for (const object of [...view.glass, ...view.overlays]) {
      overlays.push(object);
      if (active) hideFromAo(object);
    }
  }).catch((error: unknown) => console.error(error));
  void loadFleetView(WORLD_MODE.friendModel, WORLD_MODE.friendCapacity, { lightbar: false, prepare }).then((view) => {
    if (disposed) {
      view.dispose();
      return;
    }
    friends = view;
    view.group.visible = active;
    scene.add(view.group);
    for (const object of [...view.glass, ...view.overlays]) {
      overlays.push(object);
      if (active) hideFromAo(object);
    }
  }).catch((error: unknown) => console.error(error));

  const startRealtime = (): void => {
    const token = ++connectToken;
    void findSession(window).then((session) => {
      if (!session || disposed || !active || token !== connectToken) return;
      link = connectRealtime(window, WORLD_MODE.netWorld, { paint: currentPaint }, session);
      const describe = (): void => {
        if (!link) return;
        const others = link.remotes.size;
        online = link.status === 'online' ? `${others + 1} driver${others === 0 ? '' : 's'} online` : link.status === 'connecting' ? 'Connecting' : link.status === 'offline' ? 'Reconnecting' : link.status === 'elsewhere' ? 'Playing in another tab' : '';
      };
      link.onStatus(describe);
      link.onJoin((remote) => { describe(); hooks.toast(`${remote.name} joined`, 'good'); });
      link.onLeave((remote) => { describe(); hooks.toast(`${remote.name} left`, 'good'); });
      link.onEvent((remote, event) => {
        if (event['kind'] === 'wanted' && typeof event['level'] === 'number' && event['level'] >= 3) hooks.toast(`${remote.name} is wanted  ${'★'.repeat(Math.min(event['level'], POLICE.thresholds.length))}`, 'bad');
      });
      describe();
    }).catch((error: unknown) => console.error(error));
  };
  startRealtime();

  const lastGarage = (): Garage => {
    const id = hooks.storage.read(WORLD_MODE.storageKey);
    return world.garages.find((candidate) => candidate.id === id) ?? world.garages[Math.floor(random() * world.garages.length)] ?? nearestGarage(world, 0, 0);
  };

  const putAtGarage = (car: CarState, at: Garage): void => {
    placeCar(car, air, at.exitX, at.exitZ, at.exitYaw);
    car.trackIndex = 0;
    car.lateral = 1e6;
    car.damage = 0;
    garageCooldown = WORLD_MODE.garageCooldownSeconds;
  };

  const chooseDestination = (id: string): void => {
    destination = places.find((place) => placeId(place) === id) ?? null;
    routeIn = 0;
    if (destination) hooks.toast(`GPS  ${placeLabel(destination)}`, 'good');
  };

  const enterGarage = (car: CarState, at: Garage): void => {
    garage = at;
    hatchOpen = false;
    hooks.storage.write(WORLD_MODE.storageKey, at.id);
    car.vx = 0;
    car.vz = 0;
    car.damage = 0;
    car.impact = 0;
    hooks.repair();
    if (police.heat.level > 0) clearHeat(police, world, car);
    livePursuit = 0;
    garageExit.armed = false;
    const choices: GarageChoice[] = places.filter((place) => !(place.kind === 'garage' && place.garage === at)).map((place) => ({ id: placeId(place), label: placeLabel(place) }));
    const progress = ledger.garage();
    hooks.setCarbonSpoiler(progress.fitted.includes('carbon-spoiler'));
    hud.openGarage(at.name, choices, destination ? placeId(destination) : '', progress);
    landingSpeed = 0;
    hooks.play('ui-start', MIX.uiStart);
  };

  const exitGarage = (): void => {
    garage = null;
    garageExit.armed = false;
    livePursuit = 0;
    garageCooldown = WORLD_MODE.garageCooldownSeconds;
    mustLeavePad = true;
    hud.closeGarage();
    roadLabelIn = 0;
  };

  hud.onDestination(chooseDestination);
  hud.onHatch(() => {
    if (!garage) return;
    hatchOpen = !hatchOpen;
    hud.setHatchOpen(hatchOpen);
    hooks.play('ui-click', MIX.uiClick);
  });
  hud.onUpgrade((id) => {
    if (!garage) return;
    const progress = ledger.select(id);
    hud.updateGarage(progress);
    if (id === 'carbon-spoiler') hooks.setCarbonSpoiler(progress.fitted.includes(id));
    hooks.play('ui-click', MIX.uiClick);
  });

  const handle = (event: PoliceEvent): void => {
    switch (event.kind) {
      case 'wanted':
        hooks.play('wanted-up', PURSUIT_AUDIO.wantedVolume);
        playPoliceRadio();
        hooks.shake(0.25);
        hud.flash(event.level === 1 ? 'Pull over  ★' : `Wanted  ${'★'.repeat(event.level)}`, 'wanted');
        if (event.level === 1) {
          const reason = event.crime === 'wrong-lane' ? 'Wrong lane' : event.crime === 'speeding' ? 'Speeding' : 'Traffic stop';
          hooks.toast(`${reason}  ·  slow down to pull over, or run`, 'bad');
        }
        link?.event({ kind: 'wanted', level: event.level });
        break;
      case 'heat':
        break;
      case 'cop-hit':
        hooks.play(event.impact > 9 ? 'impact-heavy' : 'impact', 0.7);
        break;
      case 'cop-wrecked':
        hooks.play('impact-heavy', PURSUIT_AUDIO.copWreckedVolume);
        hooks.shake(PURSUIT_AUDIO.copWreckedShake);
        playPoliceRadio();
        hooks.points(1000);
        hooks.toast('COP WRECKED  +1,000', 'best');
        break;
      case 'ticket': {
        const paid = hooks.fine(event.fine);
        hooks.play('ui-start', MIX.uiStart);
        playPoliceRadio();
        const reason = event.crime === 'wrong-lane' ? 'Wrong lane' : event.crime === 'speeding' ? 'Speeding' : 'Traffic ticket';
        hud.flash(paid > 0 ? `TICKET  -${paid.toLocaleString('en-US')}` : 'WARNING', 'ticket');
        hooks.toast(paid > 0 ? `${reason}  ·  -${paid.toLocaleString('en-US')} pts (drift to earn more)` : `${reason}  ·  warning issued`, paid > 0 ? 'bad' : 'good');
        link?.event({ kind: 'wanted', level: 0 });
        break;
      }
      case 'escaped':
        hooks.play('chase-escaped', PURSUIT_AUDIO.escapedVolume);
        hud.flash('LOST THEM', 'clear');
        hooks.points(250 * Math.max(1, event.level));
        link?.event({ kind: 'wanted', level: 0 });
        break;
      case 'busted':
        hooks.play('drift-fail', 0.8);
        playPoliceRadio();
        hud.flash('Busted', 'busted');
        link?.event({ kind: 'wanted', level: 0 });
        break;
    }
  };

  const mode: WorldMode = {
    air,
    get inGarage() { return garage !== null; },
    get hatchOpen() { return garage !== null && hatchOpen; },
    get pursuit() { return livePursuit; },
    overlays,
    bankDrift(points) {
      const reward = ledger.bank(points);
      if (garage) hud.updateGarage(ledger.garage());
      return reward;
    },
    rideAt(root, wheels) {
      ride.grounded = !air.airborne && air.surface !== 'water';
      ride.landingSpeed = landingSpeed;
      ride.sport = ledger.sport();
      landingSpeed = 0;
      if (!ride.grounded) return ride;
      const { x, y, z } = root.position, pitch = root.rotation.x, yaw = root.rotation.y;
      const sine = Math.sin(yaw), cosine = Math.cos(yaw);
      for (const [i, wheel] of wheels.entries()) {
        const ground = groundHeight(world, x + wheel.x * cosine + wheel.z * sine, z - wheel.x * sine + wheel.z * cosine);
        ride.offsets[i] = wheelRoadOffset(wheel.z, y, pitch, ground);
      }
      return ride;
    },
    spawn(car) {
      const at = garage ?? lastGarage();
      garage = null;
      garageExit.armed = false;
      livePursuit = 0;
      hud.closeGarage();
      putAtGarage(car, at);
      previousY = 0;
      pendingAir = landingSpeed = 0;
      roadLabelIn = 0;
    },
    step(car, input, dt, tune, wetness) {
      garageCooldown = Math.max(0, garageCooldown - dt);
      radioCooldown = Math.max(0, radioCooldown - dt);
      previousY = air.y;
      if (garage) {
        livePursuit = 0;
        car.vx = 0;
        car.vz = 0;
        stepFreeCar(car, air, IDLE_INPUT, world, dt, ledger.tune(tune), wetness);
        return false;
      }
      const wasAirborne = air.airborne, fromX = car.x, fromZ = car.z;
      if (stepFreeCar(car, air, input, world, dt, ledger.tune(tune), wetness)) {
        hooks.play('impact-light', WORLD_MODE.glassImpactSound);
        hooks.shake(WORLD_MODE.glassImpactShake);
      }
      landingSpeed = Math.max(landingSpeed, air.landed);
      const contact = activity.bump(car, fromX, fromZ, air.y);
      if (contact.pedestrian) {
        hooks.play('impact', WORLD_MODE.pedestrianBumpSound);
        hooks.shake(WORLD_MODE.pedestrianBumpShake);
      }
      if (contact.impact >= WORLD_MODE.hitTrafficFrom) mode.trafficHit(car, contact.impact);
      if (wasAirborne) pendingAir = air.airSeconds;
      if (!air.airborne && pendingAir > 0) {
        if (pendingAir > WORLD_MODE.bigAirSeconds) {
          const points = Math.round(WORLD_MODE.bigAirPoints * pendingAir);
          hooks.points(points);
          hooks.toast(`BIG AIR  ${pendingAir.toFixed(1)} s  +${points.toLocaleString('en-US')}`, 'best');
          const seen = copWitnesses(police, car.x, car.z, WORLD_MODE.witnessRange);
          const jumped = reportCrime(police, 'jump', seen);
          if (jumped) handle(jumped);
        }
        pendingAir = 0;
      }
      for (const event of stepPolice(police, world, car, dt, random, air.y)) handle(event);
      collideCar(car, world, air.y);
      let nearestChaser = Number.POSITIVE_INFINITY;
      for (const cop of police.cops) {
        if (cop.mode !== 'chase') continue;
        const dist = Math.hypot(cop.x - car.x, cop.z - car.z);
        if (dist < nearestChaser) nearestChaser = dist;
      }
      livePursuit = pursuitIntensity(police.heat.level, POLICE.thresholds.length, nearestChaser, evadeShare(police) > PURSUIT_AUDIO.evadingThreshold);
      let respawned = false;
      if (air.waterSeconds > WORLD_MODE.drownSeconds) {
        hooks.play('splash', 0.9);
        hooks.toast('Splash', 'bad');
        mode.respawn(car);
        respawned = true;
      }
      const onPad = garageAt(world, car.x, car.z);
      if (!onPad) mustLeavePad = false;
      const pad = !mustLeavePad && garageCooldown <= 0 && !air.airborne && car.speed < WORLD_MODE.garageEnterSpeed ? onPad : null;
      if (pad) enterGarage(car, pad);
      return respawned;
    },
    respawn(car) {
      if (garage) return;
      const hit = nearestRoadTo(world, car.x, car.z);
      if (!hit) return;
      const sample = roadSample(hit.road, hit.index);
      const lane = -hit.road.halfWidth * 0.45;
      placeCar(car, air, sample.x + sample.nx * lane, sample.z + sample.nz * lane, Math.atan2(sample.tx, sample.tz));
      car.lateral = 1e6;
      pendingAir = landingSpeed = 0;
      previousY = air.y;
      roadLabelIn = 0;
    },
    trafficHit(car, impact) {
      if (impact < WORLD_MODE.hitTrafficFrom) return;
      const event = reportCrime(police, 'hit-traffic', copWitnesses(police, car.x, car.z, WORLD_MODE.witnessRange));
      if (event) handle(event);
    },
    confine(position) {
      const push = pushOutOfBlocks(world, position.x, position.z, WORLD_MODE.cameraRadius, position.y);
      if (!push) return 0;
      position.x += push.x;
      position.z += push.z;
      return push.depth;
    },
    pose(root, alpha) {
      renderAlpha = alpha;
      root.rotation.order = 'YXZ';
      root.position.y = previousY + (air.y - previousY) * alpha;
      root.rotation.x = air.pitch;
    },
    frame(car, x, z, yaw, dt, seconds, camera, input, exhaust) {
      if (garage && stepGarageExit(garageExit, input.throttle, input.brake, exitAsked, garageCooldown)) exitGarage();
      exitAsked = false;
      routeIn -= dt;
      if (routeIn <= 0) {
        routeIn = WORLD_MODE.routeEverySeconds;
        const target = destination ? placePoint(destination) : null;
        const start = spotNear(world, x, z), goal = target ? spotNear(world, target.x, target.z) : null;
        route = start && goal ? findRoute(graph, start, goal) : null;
        if (destination && target && Math.hypot(target.x - x, target.z - z) < 30) {
          hooks.toast(`Arrived  ${placeLabel(destination)}`, 'good');
          destination = null;
          route = null;
        }
      }
      dots.length = 0;
      copCars.length = 0;
      for (const cop of police.cops) {
        const cx = lerp(cop.prevX, cop.x, renderAlpha);
        const cz = lerp(cop.prevZ, cop.z, renderAlpha);
        const cyaw = cop.prevYaw + wrapAngle(cop.yaw - cop.prevYaw) * renderAlpha;
        if (cop.mode !== 'wrecked') dots.push({ x: cx, z: cz, kind: 'cop', flash: cop.mode === 'chase' });
        copCars.push({ x: cx, y: 0, z: cz, yaw: cyaw, pitch: 0, paint: null, strobe: cop.mode === 'chase', dim: cop.mode === 'wrecked', exhaust: { key: cop, speed: cop.speed } });
      }
      const now = performance.now();
      friendCars.length = 0;
      tagViews.length = 0;
      if (link) {
        link.send([car.x, car.z, air.y, car.yaw, car.speed, car.steer, (input.brake > 0.1 ? 1 : 0) + (car.boosting ? 2 : 0), police.heat.level, air.pitch], now);
        for (const remote of link.remotes.values()) {
          if (friendCars.length >= WORLD_MODE.friendCapacity) break;
          const state = link.stateOf(remote, now, STATE_ANGLES, STATE_DISCRETE);
          if (!state) continue;
          const [rx, rz, ry = 0, ryaw = 0, remoteSpeed = 0, , rawFlags = 0, wanted = 0, rpitch = 0] = state;
          if (rx === undefined || rz === undefined) continue;
          if (rx < world.map.bounds.minX || rx > world.map.bounds.maxX || rz < world.map.bounds.minZ || rz > world.map.bounds.maxZ) continue;
          const remotePaint = typeof remote.profile['paint'] === 'string' ? paintById(remote.profile['paint']).colour : CAR_PAINTS[0]?.colour ?? 0xffffff;
          const { braking, boosting } = decodeFleetFlags(rawFlags);
          friendCars.push({ x: rx, y: ry, z: rz, yaw: ryaw, pitch: rpitch, paint: remotePaint, strobe: false, dim: false, braking, boosting, exhaust: { key: remote.id, speed: remoteSpeed } });
          dots.push({ x: rx, z: rz, kind: 'friend', flash: wanted > 0 });
          tagViews.push({ id: remote.id, name: remote.name, x: rx, y: ry, z: rz, wanted: wanted > 0 });
        }
      }
      cops?.update(copCars, seconds, camera, exhaust);
      friends?.update(friendCars, seconds, camera, exhaust);
      nameTags.update(tagViews, camera, dt);
      roadLabelIn -= dt;
      if (roadLabelIn <= 0) {
        roadLabelIn = WORLD_MODE.roadLabelEverySeconds;
        const road = nearestRoadTo(world, x, z);
        roadLabel = road && road.distance < road.road.halfWidth + 3 ? road.road.name : air.surface === 'sand' ? 'Zuma Beach' : air.surface === 'water' ? 'Pacific Ocean' : 'Malibu';
      }
      const pad = garage || car.speed >= WORLD_MODE.garagePromptMaxSpeed ? null : world.garages.find((candidate) => Math.hypot(candidate.x - x, candidate.z - z) < WORLD_MODE.garagePromptMetres) ?? null;
      hud.update({
        x, z, yaw,
        wanted: police.heat.level,
        evade: evadeShare(police),
        bust: bustShare(police),
        pullOver: pullOverShare(police),
        route: route?.points ?? null,
        destination: destination ? placeLabel(destination) : '',
        metres: route ? route.metres : null,
        road: roadLabel,
        dots,
        online,
        garagePrompt: garage ? 'Throttle to drive out' : pad ? `${pad.name}  ·  pull onto the light` : null,
      }, dt);
    },
    setPaint(id) {
      currentPaint = id;
      link?.setProfile({ paint: id });
    },
    setActive(next) {
      if (active === next || disposed) return;
      active = next;
      if (cops) cops.group.visible = next;
      if (friends) friends.group.visible = next;
      hud.element.hidden = !next;
      if (next) {
        hudRoot.dataset['world'] = 'on';
        startRealtime();
      } else {
        connectToken++;
        link?.close();
        link = null;
        online = '';
        garage = null;
        hud.closeGarage();
        delete hudRoot.dataset['world'];
      }
    },
    dispose() {
      disposed = true;
      link?.close();
      link = null;
      if (cops) {
        scene.remove(cops.group);
        cops.dispose();
      }
      if (friends) {
        scene.remove(friends.group);
        friends.dispose();
      }
      cops = null;
      friends = null;
      hud.element.remove();
      delete hudRoot.dataset['world'];
    },
  };
  hud.onDriveOut(() => {
    exitAsked = true;
  });
  return mode;
}
