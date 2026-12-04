import * as THREE from 'three';
import { BOOST_FULL, CAR, createCar, IDLE_INPUT, moveAlongTrack, repairCar, resetToTrack, stepCar, type CarInput } from '../sim/car.ts';
import { DRAFT, measureDraft } from '../sim/drafting.ts';
import { createDriftScore, stepDriftScore } from '../sim/drift-score.ts';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../sim/math.ts';
import { createRace, formatLapTime, stepRace } from '../sim/race.ts';
import { createPassByTracker } from '../sim/passby.ts';
import { frameAlong, locate, sampleAt, type TrackFrame } from '../sim/track.ts';
import { bumpRider, checkNearMisses, createTraffic, kickTraffic, resolveCarTraffic, stepTraffic, TRAFFIC, type Launch, type Ram, type Traffic } from '../sim/traffic.ts';
import { carTuneFor } from '../sim/tuning.ts';
import { createAudio, MIX } from './audio/audio.ts';
import { createRadio, currentStation, currentTrack, nextStation, nextTrack, RADIO_STORAGE_KEY, stationDisplay } from './audio/radio.ts';
import { createSfxVariator, SFX_PACE } from './audio/sfx-variation.ts';
import { BACKFIRES, BOOST_ENDS, BOOST_STARTS, GEAR_SHIFTS, MEME_AIRHORNS, MEME_BOINGS, MEME_CRASHES, MEME_FANFARES, MEME_HORNS, MEME_KICKS, MEME_OUCHES, MEME_VOCALS, MEME_WHISTLES, MEME_WHOOSHES, PASSBYS, RADIO_STATICS, TURBO_BLOWOFFS, type ShotSound } from './audio/sounds.ts';
import { CAPTURE, captureInput, captureModeOf, captureStartMetres, cruiseInput } from './capture-mode.ts';
import { ChaseCamera, chaseViewLabel } from './camera/chase-camera.ts';
import { Debris } from './fx/debris.ts';
import { Particles } from './fx/particles.ts';
import { createRain } from './fx/rain.ts';
import { SkidMarks } from './fx/skid-marks.ts';
import { createStorm, stepStorm, STORM } from './fx/storm.ts';
import { exhaustOutput, tyreSmokeDemand, VAPOUR, VAPOUR_TILE } from './fx/vehicle-vapour.ts';
import { createHud, type GameMode } from './hud/hud.ts';
import { nextQualityChoice, qualityLabel, type QualityChoice } from './hud/quality-control.ts';
import { trafficCountFor, trafficDensityLabel, type TrafficDensity } from './hud/traffic-control.ts';
import { createControls } from './input.ts';
import { createTouchControls } from './hud/touch-controls.ts';
import { createQualityGovernor, observeFrame, QUALITY_TIERS, setManualLevel, tierAt } from './render/quality.ts';
import { UNREFLECTED_LAYER } from './render/reflection.ts';
import { createStage } from './render/stage.ts';
import { VehicleProbe } from './render/vehicle-probe.ts';
import { createArcadeScores, readArcade } from './portal/arcade.ts';
import { NO_PORTAL, type PortalSdk } from './portal/portal.ts';
import { startPortal } from './portal/start-portal.ts';
import './styles/hud.css';
import './styles/dashboard.css';
import { installSpringVariables, springSeconds, UI_SPRINGS } from './ui-spring.ts';
import { CarDamage } from './world/car-damage.ts';
import { CAR_LOOK, CAR_PAINTS, loadCar, PAINT_STORAGE_KEY, paintById, type CarVisual } from './world/car-model.ts';
import { buildCityVenue } from './world/city-venue.ts';
import { buildCoastVenue } from './world/coast/venue.ts';
import { buildOpenWorldVenue } from './world/open-world/venue.ts';
import { createWorldMode, type WorldMode } from './open-world/world-mode.ts';
import { radialGlowTexture, smokeTexture } from './world/textures.ts';
import { between } from './world/random.ts';
import { loadRider, type Rider } from './world/rider.ts';
import { loadTrafficView, type TrafficView } from './world/traffic-view.ts';
import { chooseVenue, VENUE_STORAGE_KEY, venueAddress, venueInfo, VENUES } from './world/venue.ts';

const STEP = 1 / 120;
const MAX_STEPS_PER_FRAME = 8;
const COUNTDOWN_SECONDS = 3;
const COUNTDOWN_LEAD_SECONDS = 0.35;
const METRES_PER_SECOND_TO_KMH = 3.6;
const DRY_WETNESS = 0.12;
const CAMERA_WALL_MARGIN = 1;
const PERF_READOUT_SECONDS = 0.5;
const WRONG_WAY_DELAY_SECONDS = 1.2;
const TRAFFIC_SPRAY_RANGE = 85;
const TRAFFIC_SPRAY_PER_SECOND = 28;
const MEME = {
  cheers: ['YEET', 'BONK', 'SEE YA', 'GET DAMMED', 'TIMBER', 'BEAVER KICK'],
  names: { car: 'car', van: 'van', truck: 'truck', bus: 'BUS' },
  bumpCooldownSeconds: 0.7,
  vocalChance: 0.45,
  airhornFromCombo: 3,
  fanfareFromCombo: 5,
  whiffPitch: 1.5,
} as const;
const FX = {
  flamesPerSecond: 65,
  flameStartSize: 0.28,
  flameEndSize: 0.06,
  flameLife: [0.07, 0.08],
  flameBlue: [0.35, 1.15, 2.8],
  flameAmber: [2.6, 1.0, 0.25],
  wreckSmokePerSecond: 22,
  wreckSmokeFromDamage: 0.45,
  wreckColour: [0.06, 0.06, 0.07],
  wreckAlpha: 0.4,
  rushBlur: 0.075,
  boostBlur: 0.035,
  aberration: 0.0015,
  rushAberration: 0.0025,
  boostAberration: 0.0015,
  impactSoundFrom: 1.5,
  heavyImpact: 12,
  mediumImpact: 5,
  debrisFromImpact: 7,
  debrisPerImpactSpeed: 0.8,
  debrisSpeedShare: 0.5,
  impactContactHeight: 0.5,
} as const;

const readStorage = (key: string): string | null => { try { return window.localStorage.getItem(key); } catch { return null; } };
const writeStorage = (key: string, value: string): boolean => { try { window.localStorage.setItem(key, value); return true; } catch { return false; } };

function element<T extends HTMLElement>(selector: string, type: new () => T): T {
  const found = document.querySelector(selector);
  if (!(found instanceof type)) throw new Error(`missing ${selector}`);
  return found;
}

async function boot(): Promise<void> {
  installSpringVariables(document.documentElement.style);
  let portal: PortalSdk = NO_PORTAL;
  const portalStarted = startPortal().then((started) => {
    portal = started;
  });
  const info = venueInfo(chooseVenue(window.location.search, readStorage(VENUE_STORAGE_KEY)));
  const initialPaint = paintById(readStorage(PAINT_STORAGE_KEY)).id;
  const arcade = createArcadeScores(captureModeOf(window.location.search) ? null : readArcade(window), info.id);
  const hud = createHud(element('#hud', HTMLDivElement), { options: VENUES, current: info.id, tagline: info.tagline, kicks: info.id === 'beaver', paints: info.id === 'beaver' ? [] : CAR_PAINTS, currentPaint: initialPaint });
  const stage = createStage(element('#game', HTMLCanvasElement));
  const controls = createControls(window);
  element('#hud', HTMLDivElement).append(createTouchControls(controls, info.id === 'beaver'));
  const audio = createAudio();
  const openWorld = info.id === 'world' ? buildOpenWorldVenue(info, stage) : null;
  const venue = openWorld?.venue ?? (info.id === 'city' ? buildCityVenue(info, stage) : buildCoastVenue(info, stage));
  const track = venue.track;
  const sky = venue.sky;
  let rider: Rider | null = null;
  let carVisual: CarVisual;
  let trafficView: TrafficView | null = null;
  try {
    rider = info.id === 'beaver' ? await loadRider() : null;
    carVisual = rider ?? await loadCar(initialPaint, info.id !== 'city');
  } catch (error) {
    console.error(error);
    hud.toast('Could not load the models. Reload to try again.', 'bad');
    return;
  }
  const trafficLoading = info.traffic === 'none' || openWorld !== null ? null : loadTrafficView(info.id !== 'city').catch((error: unknown) => {
    console.error(error);
    hud.toast('Could not load the traffic. Reload to try again.', 'bad');
    return null;
  });
  void trafficLoading?.then((view) => {
    if (!view) return;
    stage.scene.add(view.group);
    for (const object of [...view.glass, ...view.overlays]) stage.hideFromAo(object);
    trafficView = view;
  });
  const anyOf = <T>(list: readonly T[]): T | undefined => list[Math.floor(Math.random() * list.length)];
  const rain = createRain(venue.rainColour, venue.rainDensity);
  const smoke = new Particles({ capacity: 900, map: smokeTexture(), atlasColumns: VAPOUR.tileColumns, additive: false, gravity: -0.9, drag: 1.2 });
  const sparks = new Particles({ capacity: 500, map: radialGlowTexture(), additive: true, gravity: 9, drag: 0.6 });
  const skids = new SkidMarks(carVisual.wheels.length);
  const debris = new Debris();
  const roam: WorldMode | null = openWorld ? createWorldMode(openWorld.world, stage.scene, element('#hud', HTMLDivElement), (object) => stage.hideFromAo(object), initialPaint, {
    toast: (text, tone) => hud.toast(text, tone),
    play: (sound, volume) => audio.play(sound, volume),
    shake: (amount) => camera.shake(amount),
    points: (points) => { drift.total += points; hud.driftBanked(); },
    fine: (amount) => { const paid = Math.min(drift.total, amount); drift.total = Math.max(0, drift.total - paid); if (paid > 0) hud.driftFailed(); return paid; },
    storage: { read: readStorage, write: (key, value) => void writeStorage(key, value) },
    repair: () => {
      carVisual.damage.repair();
      debris.clear();
    },
  }, openWorld.activity) : null;
  for (const object of [rain.object, smoke.object, sparks.object, skids.object]) object.layers.set(UNREFLECTED_LAYER);
  sparks.object.layers.enable(0);
  stage.scene.add(venue.group, carVisual.root, debris.object, rain.object, skids.object, smoke.object, sparks.object);
  const vehicleProbe = carVisual.setReflectionProbe ? new VehicleProbe(stage.renderer, stage.scene, venue.group, sky.dome) : null;
  for (const overlay of [...venue.overlays, ...carVisual.overlays, skids.object, smoke.object, sparks.object]) stage.hideFromAo(overlay);

  const camera = new ChaseCamera();
  camera.confine = (position) => {
    if (roam) return roam.confine(position);
    const location = locate(track, position.x, position.z, car.trackIndex);
    const over = Math.abs(location.lateral) - (track.wallOffset - CAMERA_WALL_MARGIN);
    if (over <= 0) return 0;
    const sample = sampleAt(track, location.index), side = Math.sign(location.lateral);
    position.x -= sample.nx * side * over;
    position.z -= sample.nz * side * over;
    return over;
  };
  const governor = createQualityGovernor();
  const point = new THREE.Vector3();

  function applyQuality(): void {
    const tier = tierAt(governor.level);
    stage.applyTier(tier);
    sky.setShadowMapSize(tier.shadowMapSize);
    vehicleProbe?.setInterval(tier.vehicleReflectionInterval);
  }
  const chooseQuality = (choice: QualityChoice): void => { setManualLevel(governor, choice === 'auto' ? null : choice); applyQuality(); };
  chooseQuality(hud.quality);
  hud.onQuality(chooseQuality);

  audio.setVolume(hud.audio.volume, hud.audio.muted);
  hud.onAudio((setting) => audio.setVolume(setting.volume, setting.muted));
  const radio = createRadio(readStorage(RADIO_STORAGE_KEY));
  function syncRadio(announce = false): void {
    const station = currentStation(radio), trackNow = currentTrack(radio);
    hud.setRadio(stationDisplay(station), trackNow?.title ?? '', station.tracks.length > 1);
    audio.setRadioTrack(trackNow, station.tracks.length === 1, () => {
      nextTrack(radio);
      syncRadio(true);
    });
    if (announce) hud.toast(trackNow ? `${station.dial} FM  ${trackNow.title}` : station.name, 'good');
  }
  syncRadio();
  const tuneRadio = (): void => { nextStation(radio); writeStorage(RADIO_STORAGE_KEY, currentStation(radio).id); playVaried('radio-static', RADIO_STATICS, SFX_PACE.radioStaticCooldown, 0.45); syncRadio(true); };
  const skipRadio = (): void => { if (!nextTrack(radio)) return; playVaried('radio-static', RADIO_STATICS, SFX_PACE.radioStaticCooldown, 0.35); syncRadio(true); };
  hud.onRadioStation(tuneRadio);
  hud.onRadioNext(skipRadio);

  let mode: GameMode = 'boot';
  let car = createCar(track);
  let race = createRace();
  let drift = createDriftScore();
  let previous = { x: car.x, z: car.z, yaw: car.yaw };
  let accumulator = 0;
  let countdown = 0;
  let countdownShown = 0;
  let seconds = 0;
  let rainTarget: number | null = openWorld ? null : 1;
  let rainStrength = openWorld ? 0 : 1;
  const storm = createStorm();
  let draftLevel = 0;
  let lastThrottle = 0;
  let throttleHeld = 0;
  let boostHeld = 0;
  let wasBoosting = false;
  let wasOnRoad = true;
  const sfx = createSfxVariator();
  const passBys = createPassByTracker();
  const playVaried = (group: string, pool: readonly ShotSound[], cooldown: number, baseVolume: number): boolean => {
    const shot = sfx.pick(group, pool, seconds, cooldown, baseVolume);
    if (!shot) return false;
    audio.play(shot.sound, shot.volume, shot.rate);
    return true;
  };
  let smokeDebt = 0;
  let sprayDebt = 0;
  let flameDebt = 0;
  let wreckDebt = 0;
  let exhaustDebt = 0;
  let exhaustPhase = 0;
  let nextPipe = 0;
  let nextSmokeWheel = 0;
  let nextSprayWheel = 0;
  const rearWheels = carVisual.wheels.filter((wheel) => wheel.rear);
  let trafficSprayDebt = 0;
  let wrongWaySeconds = 0;
  let perfDue = 0;
  const sprayFrame: TrackFrame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
  const freshTraffic = (density: TrafficDensity = hud.traffic): Traffic | null => {
    if (info.traffic === 'none' || roam) return null;
    const count = trafficCountFor(info.id, density);
    if (info.traffic === 'kicks') return createTraffic(car.distance, Math.random, count);
    return createTraffic(car.distance, Math.random, count, { twoWay: true, lanes: info.id === 'city' ? TRAFFIC.cityLanes : TRAFFIC.lanes });
  };
  let traffic = freshTraffic();
  let lapKicksFrom = 0;
  hud.onTraffic((density) => { traffic = freshTraffic(density); lapKicksFrom = 0; if (info.traffic !== 'none' && !roam) hud.toast(`Traffic  ${trafficDensityLabel(density)}`, 'good'); });
  hud.onTune((id) => hud.toast(`Handling  ${carTuneFor(id).name}`, 'good'));
  let bumpRest = 0;
  let captureKickDue = 0;

  function mend(): void {
    repairCar(car);
    carVisual.damage.repair();
    debris.clear();
  }

  function enterLobby(): void {
    mode = 'lobby';
    car = createCar(track);
    roam?.spawn(car);
    race = createRace();
    drift = createDriftScore();
    traffic = freshTraffic();
    draftLevel = 0;
    lapKicksFrom = 0;
    previous = { x: car.x, z: car.z, yaw: car.yaw };
    accumulator = 0;
    exhaustDebt = 0;
    mend();
    hud.setMode('lobby');
    camera.setMode('orbit', car);
    audio.music('lobby');
    for (let i = 0; i < carVisual.wheels.length; i++) skids.lift(i);
  }

  function startCountdown(): void {
    mode = 'countdown';
    countdown = COUNTDOWN_SECONDS + COUNTDOWN_LEAD_SECONDS;
    countdownShown = COUNTDOWN_SECONDS + 1;
    hud.setMode('countdown');
    camera.setMode('chase', car);
    audio.play('engine-start', MIX.engineStart);
    audio.music(rider ? 'meme' : 'radio');
  }

  const advance = (): void => {
    if (mode === 'boot') { audio.unlock(); audio.play('ui-click', MIX.uiClick); enterLobby(); }
    else if (mode === 'lobby') startCountdown();
  };

  hud.onStart(advance);
  hud.onTrack((id) => {
    writeStorage(VENUE_STORAGE_KEY, id);
    const destination = venueAddress(window.location.pathname, id, window.location.search);
    mode = 'leaving';
    hud.setMode('leaving');
    window.setTimeout(() => window.location.assign(destination), springSeconds(UI_SPRINGS.smooth) * 1000);
  });
  hud.onPaint((id) => {
    carVisual.setPaint?.(id);
    roam?.setPaint(id);
    writeStorage(PAINT_STORAGE_KEY, id);
    audio.play('ui-hover', MIX.uiHover);
  });
  hud.onHover(() => audio.play('ui-hover', MIX.uiHover));
  hud.setReady();
  void portalStarted.then(() => portal.ready());
  const capture = captureModeOf(window.location.search);
  if (capture) {
    mode = 'racing';
    hud.setMode('racing');
    const startMetres = captureStartMetres(window.location.search);
    if (startMetres > 0) {
      moveAlongTrack(car, track, startMetres);
      traffic = freshTraffic();
      previous = { x: car.x, z: car.z, yaw: car.yaw };
    }
    camera.setMode('chase', car);
  }

  function burst(pool: Particles, x: number, y: number, z: number, count: number, speed: number, colour: readonly [number, number, number]): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2, lift = Math.random();
      pool.spawn({ x, y, z, vx: Math.cos(angle) * speed * Math.random(), vy: lift * speed * 0.7, vz: Math.sin(angle) * speed * Math.random(), life: 0.25 + Math.random() * 0.45, startSize: 0.22, endSize: 0.04, colour, alpha: 1 });
    }
  }

  function crash(): void {
    const impact = car.impact;
    const loudness = MIX.impact * clamp(impact / 16, 0.3, 1);
    audio.play(impact > FX.heavyImpact ? 'impact-heavy' : impact > FX.mediumImpact ? 'impact' : 'impact-light', loudness, 0.9 + Math.random() * 0.2);
    camera.shake(clamp(impact / 16, 0.15, 1));
    const leftX = Math.cos(car.yaw), leftZ = -Math.sin(car.yaw), aheadX = Math.sin(car.yaw), aheadZ = Math.cos(car.yaw);
    const sideways = car.impactNx * leftX + car.impactNz * leftZ, forwards = car.impactNx * aheadX + car.impactNz * aheadZ;
    const contact = CarDamage.contact(sideways, forwards);
    point.set(car.x + contact.x * leftX + contact.z * aheadX, FX.impactContactHeight, car.z + contact.x * leftZ + contact.z * aheadZ);
    burst(sparks, point.x, point.y, point.z, Math.round(clamp(impact * 2, 6, 40)), 4 + impact * 0.4, [3.2, 1.6, 0.4]);
    if (impact <= CAR.damageFreeImpact) return;
    carVisual.damage.hit(sideways, forwards, impact);
    if (impact < FX.debrisFromImpact) return;
    debris.spawn(point.x, point.y, point.z, -car.impactNx, -car.impactNz, impact * FX.debrisSpeedShare, Math.round(impact * FX.debrisPerImpactSpeed), carVisual.debrisColours);
  }

  function cheer(launch: Launch): void {
    drift.total += launch.points;
    const vehicle = launch.vehicle;
    const sample = sampleAt(track, Math.round(vehicle.distance / track.spacing));
    const hitX = sample.x + sample.nx * vehicle.lateral, hitZ = sample.z + sample.nz * vehicle.lateral;
    burst(sparks, hitX, FX.impactContactHeight, hitZ, 9, 4, [2.9, 1.47, 0.54]);
    const heavy = vehicle.kind === 'bus' || vehicle.kind === 'truck';
    audio.play(heavy ? 'impact-heavy' : 'impact', MIX.impact, 0.9 + Math.random() * 0.3);
    audio.play(anyOf(MEME_KICKS) ?? 'meme-kick-1', 0.9, 0.9 + Math.random() * 0.25);
    audio.play(heavy ? anyOf(MEME_HORNS) ?? 'horn' : 'horn', 0.45, 0.7 + Math.random() * 0.9);
    audio.play((launch.domino ? anyOf(MEME_CRASHES) : anyOf(MEME_WHISTLES)) ?? 'meme-crash', 0.6);
    if (launch.domino) audio.play(anyOf(MEME_BOINGS) ?? 'meme-boing-1', 0.6);
    if (Math.random() < MEME.vocalChance) audio.play(anyOf(MEME_VOCALS) ?? 'meme-vocal-1', 0.7);
    if (launch.combo === MEME.airhornFromCombo) audio.play(anyOf(MEME_AIRHORNS) ?? 'meme-airhorn', 0.7);
    if (launch.combo === MEME.fanfareFromCombo) audio.play(anyOf(MEME_FANFARES) ?? 'meme-fanfare', 0.8);
    camera.shake(heavy ? 0.5 : 0.3);
    hud.driftBanked();
    const word = launch.domino ? 'DOMINO' : MEME.cheers[Math.floor(Math.random() * MEME.cheers.length)] ?? 'YEET';
    hud.toast(`${word}  ${MEME.names[vehicle.kind]}  +${launch.points.toLocaleString('en-US')}${launch.combo > 1 ? `  ×${launch.combo}` : ''}`, launch.combo > 2 || heavy ? 'best' : 'good');
  }

  function kick(side: 1 | -1): void {
    if (!rider || !traffic) return;
    rider.kick(side);
    const launch = kickTraffic(traffic, car.distance, car.lateral, side);
    if (launch) cheer(launch);
    else {
      audio.play(anyOf(MEME_WHOOSHES) ?? 'meme-whoosh', 0.6, 0.9 + Math.random() * 0.3);
      audio.play('tyre-chirp', 0.12, MEME.whiffPitch);
    }
  }

  function ram(wrecksOnly: boolean): Ram | null {
    if (!traffic || roam) return null;
    const hit = resolveCarTraffic(traffic, car, track, Boolean(rider), wrecksOnly);
    if (hit?.scraping && car.speed > 6) burst(sparks, car.x + hit.nx * 0.9, FX.impactContactHeight, car.z + hit.nz * 0.9, 2, 5, [3.2, 1.6, 0.4]);
    return hit;
  }

  function simulateTraffic(): void {
    if (!traffic) return;
    const launches = stepTraffic(traffic, car.distance, STEP, Math.random, venue.terrain, (distance) => sampleAt(track, Math.round(distance / track.spacing)).curvature);
    for (const launch of launches) cheer(launch);
    const s = sampleAt(track, car.trackIndex);
    if (info.traffic !== 'kicks') {
      const hit = ram(false);
      const struck = hit !== null && hit.impact > 0;
      if (!struck) {
        for (const miss of checkNearMisses(traffic, car.distance, car.lateral, car.speed)) {
          drift.total += miss.points;
          car.boost = Math.min(BOOST_FULL, car.boost + miss.boostGain);
          audio.play('meme-whoosh', 0.28, miss.oncoming ? 1.25 : 0.98);
          if (miss.streak > 1) audio.play('combo-up', 0.45, 0.9 + Math.min(miss.streak, 6) * 0.08);
          hud.driftBanked();
          hud.toast(`${miss.oncoming ? 'ONCOMING' : 'NEAR MISS'}  +${miss.points.toLocaleString('en-US')}${miss.streak > 1 ? `  ×${miss.streak}` : ''}`, miss.oncoming || miss.streak > 2 ? 'best' : 'good');
        }
      }
      const pass = passBys.step(traffic.vehicles, car.distance, car.lateral, car.vx * s.tx + car.vz * s.tz);
      if (pass && !struck) playVaried('passby', pass.heavy ? ['passby-3'] : PASSBYS, SFX_PACE.passbyCooldown, 0.25 + 0.35 * pass.intensity);
      return;
    }
    const pass = passBys.step(traffic.vehicles, car.distance, car.lateral, car.vx * s.tx + car.vz * s.tz);
    if (pass) playVaried('passby', pass.heavy ? ['passby-3'] : PASSBYS, SFX_PACE.passbyCooldown, 0.25 + 0.35 * pass.intensity);
    ram(true);
    bumpRest = Math.max(0, bumpRest - STEP);
    if (!bumpRider(traffic, car) || bumpRest > 0) return;
    bumpRest = MEME.bumpCooldownSeconds;
    camera.shake(0.45);
    audio.play('impact', MIX.impact, 1.1);
    audio.play(anyOf(MEME_OUCHES) ?? 'meme-ouch', 0.8);
    audio.play('meme-record-scratch', 0.5);
    hud.driftFailed();
    hud.toast('OUCH  mind the traffic', 'bad');
  }

  function simulate(input: CarInput): void {
    previous = { x: car.x, z: car.z, yaw: car.yaw };
    const gearBefore = car.gear;
    const rawDraft = traffic && !rider && !roam ? measureDraft(traffic.vehicles, car.distance, car.lateral, car.forwardSpeed) : 0;
    draftLevel = damp(draftLevel, rawDraft, rawDraft > draftLevel ? DRAFT.riseRate : DRAFT.decayRate, STEP);
    if (roam) {
      if (roam.step(car, input, STEP, carTuneFor(hud.tune))) previous = { x: car.x, z: car.z, yaw: car.yaw };
    } else stepCar(car, input, track, STEP, { draft: draftLevel, tune: carTuneFor(hud.tune) });
    simulateTraffic();

    if (car.impact > FX.impactSoundFrom) crash();
    if (car.gear > gearBefore) {
      playVaried('gear', GEAR_SHIFTS, SFX_PACE.gearShiftCooldown, 0.36);
      exhaustDebt += VAPOUR.exhaustShiftPuffs;
    }
    if (car.boosting && !wasBoosting) {
      if (playVaried('boost-start', BOOST_STARTS, SFX_PACE.boostStartCooldown, 0.65)) camera.shake(0.22);
      boostHeld = 0;
    }
    if (car.boosting) boostHeld += STEP;
    if (!car.boosting && wasBoosting && boostHeld >= SFX_PACE.boostEndMinHold) playVaried('boost-end', BOOST_ENDS, SFX_PACE.boostEndCooldown, 0.42);
    wasBoosting = car.boosting;
    if (input.throttle > 0.7) throttleHeld += STEP;
    if (lastThrottle > 0.7 && input.throttle < 0.2 && throttleHeld >= SFX_PACE.blowoffMinHold && car.rpm > 0.65 && car.speed > 20) {
      playVaried('blowoff', TURBO_BLOWOFFS, SFX_PACE.blowoffCooldown, 0.38);
      if (Math.random() < SFX_PACE.backfireChance && playVaried('backfire', BACKFIRES, SFX_PACE.backfireCooldown, 0.42)) {
        for (const exhaust of carVisual.exhausts) {
          carVisual.localToWorld(exhaust.x, exhaust.y, exhaust.z, point);
          burst(sparks, point.x, point.y, point.z, 5, 2.5, [3.5, 1.4, 0.3]);
        }
      }
    }
    if (input.throttle <= 0.7) throttleHeld = 0;
    lastThrottle = input.throttle;
    if (car.onRoad && !wasOnRoad && car.speed > 10) audio.play('splash', 0.5);
    wasOnRoad = car.onRoad;

    const driftEvent = stepDriftScore(drift, car, STEP);
    if (driftEvent?.kind === 'start') playVaried('chirp', ['tyre-chirp'], SFX_PACE.chirpCooldown, 0.42);
    if (driftEvent?.kind === 'combo') audio.play('combo-up', 0.6, 0.9 + driftEvent.multiplier * 0.1);
    if (driftEvent?.kind === 'bank' && driftEvent.points > 0) {
      audio.play('score-bank', 0.7);
      hud.driftBanked();
      hud.toast(`${driftEvent.best ? 'Best drift  ' : ''}+${driftEvent.points.toLocaleString('en-US')}`, driftEvent.best ? 'best' : 'good');
      if (driftEvent.best) arcade.drift(driftEvent.points);
    }
    if (driftEvent?.kind === 'fail' && driftEvent.lost > 0) {
      audio.play('drift-fail', 0.7);
      hud.driftFailed();
      hud.toast('Drift lost', 'bad');
    }

    const raceEvent = roam ? null : stepRace(race, car.distance, track.length, STEP);
    if (raceEvent?.kind === 'lap') {
      const kicked = traffic ? traffic.kicked : 0;
      arcade.lap(raceEvent.seconds, kicked - lapKicksFrom);
      lapKicksFrom = kicked;
      const repaired = car.damage > 0 || debris.count > 0;
      mend();
      audio.play(raceEvent.best ? 'best-lap' : 'lap-complete', 0.8);
      hud.toast(`${raceEvent.best ? 'Best lap' : 'Lap'}  ${formatLapTime(raceEvent.seconds)}${repaired ? '  ·  repaired' : ''}`, raceEvent.best ? 'best' : 'good');
    }
  }

  function rearWheelPoint(index: number, back: number, height: number): boolean {
    if (rearWheels.length === 0) return false;
    const wheel = rearWheels[index % rearWheels.length];
    if (!wheel) return false;
    carVisual.localToWorld(wheel.x, height, wheel.z - back, point);
    return true;
  }

  function emit(dt: number, input: CarInput, rain: number, wetness: number): void {
    const sliding = car.drifting && car.speed > 4 ? clamp((Math.abs(car.slip) - 0.1) * 2.2, 0, 1) : 0;
    const spinning = car.wheelSpin > 0.4 ? 0.6 : 0;
    const tyreDemand = tyreSmokeDemand(car, input.handbrake, wetness);
    const dirtRate = car.onRoad ? 0 : clamp(car.speed / 20, 0, 1) * VAPOUR.dustRate;
    const smokeRate = tyreDemand * VAPOUR.tyreRate + dirtRate;
    smokeDebt += smokeRate * dt;
    sprayDebt += (car.onRoad ? smoothstep(...VAPOUR.spraySpeed, car.speed) * VAPOUR.sprayRate * rain : 0) * dt;
    carVisual.wheels.forEach((wheel, i) => {
      carVisual.localToWorld(wheel.x, 0.05, wheel.z, point);
      const marking = car.onRoad && car.speed > 3 && (sliding > 0.15 || (wheel.rear && (input.handbrake || spinning > 0)));
      if (marking && mode === 'racing') skids.mark(i, point.x, point.z, wheel.rear ? Math.max(sliding, 0.5) : sliding * 0.8);
      else skids.lift(i);
    });
    while (smokeDebt >= 1) {
      smokeDebt -= 1;
      if (!rearWheelPoint(nextSmokeWheel++, ...VAPOUR.tyreContact)) break;
      const rubber = car.onRoad;
      const trailing = Math.min(dt, smokeDebt / Math.max(1, smokeRate));
      smoke.spawn({
        x: point.x - car.vx * trailing, y: point.y, z: point.z - car.vz * trailing,
        vx: car.vx * VAPOUR.tyreCarry + between(Math.random, -VAPOUR.tyreJitter, VAPOUR.tyreJitter),
        vy: between(Math.random, ...VAPOUR.tyreRise),
        vz: car.vz * VAPOUR.tyreCarry + between(Math.random, -VAPOUR.tyreJitter, VAPOUR.tyreJitter),
        life: between(Math.random, ...VAPOUR.tyreLife) * (rubber ? 1 : VAPOUR.dustLifeShare),
        startSize: between(Math.random, ...VAPOUR.tyreStartSize),
        endSize: between(Math.random, ...VAPOUR.tyreEndSize) * (rubber ? 1 : VAPOUR.dustSizeShare),
        colour: rubber ? VAPOUR.smokeColour : VAPOUR.dustColour,
        alpha: rubber ? VAPOUR.smokeAlpha * lerp(1, VAPOUR.wetOpacityShare, wetness) : VAPOUR.dustAlpha,
        tile: rubber ? VAPOUR_TILE.rubber : VAPOUR_TILE.dust,
      });
    }
    while (sprayDebt >= 1) {
      sprayDebt -= 1;
      if (!rearWheelPoint(nextSprayWheel++, ...VAPOUR.sprayContact)) break;
      smoke.spawn({
        x: point.x, y: point.y, z: point.z,
        vx: car.vx * VAPOUR.sprayCarry + between(Math.random, -VAPOUR.sprayJitter, VAPOUR.sprayJitter),
        vy: between(Math.random, ...VAPOUR.sprayRise),
        vz: car.vz * VAPOUR.sprayCarry + between(Math.random, -VAPOUR.sprayJitter, VAPOUR.sprayJitter),
        life: between(Math.random, ...VAPOUR.sprayLife), startSize: VAPOUR.sprayStartSize, endSize: VAPOUR.sprayEndSize,
        colour: VAPOUR.sprayColour, alpha: VAPOUR.sprayAlpha, tile: VAPOUR_TILE.spray,
      });
    }
    wreckDebt += (car.damage > FX.wreckSmokeFromDamage ? car.damage * FX.wreckSmokePerSecond : 0) * dt;
    while (wreckDebt >= 1) {
      wreckDebt -= 1;
      carVisual.localToWorld(CAR_LOOK.hood[0] + (Math.random() - 0.5) * 0.8, CAR_LOOK.hood[1], CAR_LOOK.hood[2], point);
      smoke.spawn({
        x: point.x, y: point.y, z: point.z,
        vx: car.vx * 0.4 + (Math.random() - 0.5), vy: 1.4 + Math.random() * 1.4, vz: car.vz * 0.4 + (Math.random() - 0.5),
        life: 1 + Math.random() * 0.8, startSize: 0.7, endSize: 3.2, colour: FX.wreckColour, alpha: FX.wreckAlpha, tile: VAPOUR_TILE.dust,
      });
    }
    exhaustPhase = (exhaustPhase + (VAPOUR.exhaustPulseBaseHz + car.rpm * VAPOUR.exhaustPulseRpmHz) * dt) % 1;
    const pulse = lerp(VAPOUR.exhaustPulseBaseline, 1, Math.sin(exhaustPhase * Math.PI * 2) * 0.5 + 0.5);
    const exhaust = exhaustOutput(input.throttle, car.speed, car.boosting, pulse, rain);
    exhaustDebt = car.boosting ? 0 : exhaustDebt + exhaust.rate * dt;
    while (exhaustDebt >= 1) {
      exhaustDebt -= 1;
      const pipe = carVisual.exhausts[nextPipe];
      if (!pipe) break;
      nextPipe = (nextPipe + 1) % carVisual.exhausts.length;
      carVisual.localToWorld(pipe.x, pipe.y, pipe.z - VAPOUR.pipeOffset, point);
      const back = between(Math.random, ...VAPOUR.exhaustJet) + input.throttle * VAPOUR.exhaustThrottleJet;
      smoke.spawn({
        x: point.x, y: point.y, z: point.z,
        vx: car.vx * VAPOUR.exhaustCarry - Math.sin(car.yaw) * back + between(Math.random, -VAPOUR.exhaustJitter, VAPOUR.exhaustJitter),
        vy: between(Math.random, ...VAPOUR.exhaustLift),
        vz: car.vz * VAPOUR.exhaustCarry - Math.cos(car.yaw) * back + between(Math.random, -VAPOUR.exhaustJitter, VAPOUR.exhaustJitter),
        life: between(Math.random, ...VAPOUR.exhaustLife),
        startSize: between(Math.random, ...VAPOUR.exhaustStartSize), endSize: between(Math.random, ...VAPOUR.exhaustEndSize),
        colour: VAPOUR.exhaustColour, alpha: exhaust.alpha, tile: VAPOUR_TILE.exhaust,
      });
    }
    if (traffic && rain > 0.25) {
      trafficSprayDebt += TRAFFIC_SPRAY_PER_SECOND * rain * dt;
      while (trafficSprayDebt >= 1) {
        trafficSprayDebt -= 1;
        const vehicle = traffic.vehicles[Math.floor(Math.random() * traffic.vehicles.length)];
        if (!vehicle || vehicle.flying || vehicle.pace < 10 || Math.abs(vehicle.distance - car.distance) > TRAFFIC_SPRAY_RANGE) continue;
        frameAlong(track, vehicle.distance - vehicle.body.half.z * vehicle.direction, sprayFrame);
        const side = (Math.random() < 0.5 ? -1 : 1) * vehicle.body.half.x * 0.72;
        const driftSpeed = vehicle.pace * vehicle.direction * 0.35;
        smoke.spawn({
          x: sprayFrame.x + sprayFrame.nx * (vehicle.lateral + side), y: 0.22, z: sprayFrame.z + sprayFrame.nz * (vehicle.lateral + side),
          vx: sprayFrame.tx * driftSpeed + (Math.random() - 0.5) * 1.4, vy: 0.7 + Math.random() * 1.1, vz: sprayFrame.tz * driftSpeed + (Math.random() - 0.5) * 1.4,
          life: 0.45 + Math.random() * 0.35, startSize: 0.85, endSize: 2.5, colour: VAPOUR.sprayColour, alpha: VAPOUR.sprayAlpha * 0.9, tile: VAPOUR_TILE.spray,
        });
      }
    }
    flameDebt += (car.boosting ? FX.flamesPerSecond : 0) * dt;
    while (flameDebt >= 1) {
      flameDebt -= 1;
      const exhaust = carVisual.exhausts[Math.floor(Math.random() * carVisual.exhausts.length)];
      if (!exhaust) break;
      carVisual.localToWorld(exhaust.x, exhaust.y, exhaust.z, point);
      const back = 6 + Math.random() * 5;
      sparks.spawn({
        x: point.x, y: point.y, z: point.z,
        vx: car.vx - Math.sin(car.yaw) * back, vy: (Math.random() - 0.3) * 0.8, vz: car.vz - Math.cos(car.yaw) * back,
        life: FX.flameLife[0] + Math.random() * FX.flameLife[1], startSize: FX.flameStartSize, endSize: FX.flameEndSize, colour: Math.random() < 0.5 ? FX.flameBlue : FX.flameAmber, alpha: 1,
      });
    }
  }

  function cycleQuality(): void {
    const next = nextQualityChoice(hud.quality, QUALITY_TIERS.length);
    hud.setQuality(next);
    hud.toast(`Graphics  ${qualityLabel(next, QUALITY_TIERS.map((tier) => tier.name))}`, 'good');
  }

  let lastFrame = performance.now();

  function frame(now: number): void {
    const frameMs = now - lastFrame;
    lastFrame = now;
    const dt = Math.min(frameMs / 1000, 0.1);
    const held = portal.paused();
    audio.hold(held);
    if (held) {
      controls.discard();
      requestAnimationFrame(frame);
      return;
    }
    seconds += dt;
    openWorld?.activity.step(seconds, dt, car);

    const parked = capture === 'wreck' && seconds > CAPTURE.wreckParkSeconds;
    if (parked) camera.setMode('orbit', car);
    const input = parked ? { ...IDLE_INPUT, brake: car.forwardSpeed > 0.5 ? 1 : 0 } : capture === 'cruise' ? cruiseInput(car.lateral, wrapAngle(car.yaw - Math.atan2(sampleAt(track, car.trackIndex).tx, sampleAt(track, car.trackIndex).tz))) : capture ? captureInput(seconds) : controls.read();
    if (controls.consume('Enter')) advance();
    const escape = controls.consume('Escape'), menu = controls.consume('KeyP');
    if ((escape || menu) && (mode === 'racing' || mode === 'countdown')) {
      audio.play('ui-click', MIX.uiClick);
      enterLobby();
      portal.raceEnded();
    }
    if (controls.consume('KeyM')) hud.toast(hud.toggleMute().muted ? 'Muted' : 'Sound on', 'good');
    if (controls.consume('KeyH')) audio.play('horn', 0.7);
    const kickLeft = controls.consume('KeyZ'), kickRight = controls.consume('KeyC');
    if (mode === 'racing' && kickLeft) kick(1);
    if (mode === 'racing' && kickRight) kick(-1);
    captureKickDue -= dt;
    if (capture && rider && captureKickDue <= 0) {
      captureKickDue = CAPTURE.kickEverySeconds;
      kick(Math.random() < 0.5 ? 1 : -1);
    }
    if (controls.consume('KeyG')) cycleQuality();
    if (controls.consume('KeyV') && mode === 'racing') { const next = camera.cycleView(); hud.toast(`Camera  ${chaseViewLabel(next)}`, 'good'); }
    const tuneKey = controls.consume('KeyQ'), skipKey = controls.consume('KeyE');
    if (!rider && (mode === 'racing' || mode === 'countdown')) { if (tuneKey) tuneRadio(); if (skipKey) skipRadio(); }
    if (controls.consume('KeyT')) {
      rainTarget = openWorld ? (rainTarget === null ? 1 : rainTarget === 1 ? 0 : null) : (rainTarget === 1 ? 0 : 1);
      hud.toast(rainTarget === null ? 'Changing weather' : rainTarget === 1 ? 'Rain' : 'Clearing up', 'good');
    }
    if (controls.consume('KeyR') && mode === 'racing') {
      if (roam) roam.respawn(car);
      else resetToTrack(car, track);
      wrongWaySeconds = 0;
      previous = { x: car.x, z: car.z, yaw: car.yaw };
    }

    if (mode === 'countdown') {
      countdown -= dt;
      const shown = Math.ceil(countdown);
      if (shown < countdownShown) {
        countdownShown = shown;
        if (shown > 0) {
          hud.countdown(String(shown));
          audio.play('countdown-beep', MIX.countdownBeep);
        } else {
          hud.countdown('GO');
          audio.play('countdown-go', MIX.countdownGo);
          mode = 'racing';
          hud.setMode('racing');
        }
      }
    }

    const driving = mode === 'racing' ? input : IDLE_INPUT;
    if (mode === 'racing') {
      accumulator += dt;
      let steps = 0;
      while (accumulator >= STEP && steps < MAX_STEPS_PER_FRAME) {
        simulate(driving);
        accumulator -= STEP;
        steps++;
      }
      if (steps === MAX_STEPS_PER_FRAME) accumulator = 0;
    }
    const alpha = mode === 'racing' ? accumulator / STEP : 1;
    const x = lerp(previous.x, car.x, alpha), z = lerp(previous.z, car.z, alpha);
    const yaw = previous.yaw + wrapAngle(car.yaw - previous.yaw) * alpha;

    carVisual.place(x, z, yaw);
    roam?.pose(carVisual.root, alpha);
    const beside = sampleAt(track, car.trackIndex);
    const towardWall = Math.sin(yaw) * beside.nx + Math.cos(yaw) * beside.nz;
    const wallAhead = roam || Math.abs(towardWall) < 0.05 ? Number.POSITIVE_INFINITY : Math.max(0, (track.wallOffset - Math.sign(towardWall) * car.lateral) / Math.abs(towardWall));
    carVisual.update(car, driving, wallAhead, dt);
    carVisual.damage.update(dt);
    if (traffic && trafficView) trafficView.update(traffic, track, alpha, seconds);
    carVisual.root.updateMatrixWorld(true);
    rainStrength = damp(rainStrength, openWorld?.weather(seconds, rainTarget) ?? rainTarget ?? 1, 0.6, dt);
    const weather = stepStorm(storm, rainStrength, dt);
    const liveRain = clamp(rainStrength * weather.rainScale * venue.rainAmount, 0, 1.15);
    venue.road.wetness.value = lerp(DRY_WETNESS, 1, clamp(liveRain, 0, 1));
    if (weather.thunder) audio.play(Math.random() < 0.5 ? 'thunder-1' : 'thunder-2', 0.38 + Math.random() * 0.3);

    sky.follow(x, z);
    const drawn = stage.drawnSize();
    const shelter = venue.update({
      x, z, yaw, trackIndex: car.trackIndex, viewportWidth: drawn.width, viewportHeight: drawn.height,
      treeDetailMetres: tierAt(governor.level).treeDetailMetres, townDetailMetres: tierAt(governor.level).townDetailMetres,
    });
    const exposedRain = clamp(liveRain, 0, 1) * (1 - shelter);
    const roadMoisture = clamp(liveRain, 0, 1);
    emit(dt, driving, exposedRain, roadMoisture);
    smoke.update(dt);
    sparks.update(dt);
    debris.update(dt);
    carVisual.setEnvironmentLight?.(stage.scene.environmentIntensity);
    trafficView?.setEnvironmentLight?.(stage.scene.environmentIntensity);
    stage.setExposure(sky.exposure + weather.flash * STORM.exposureBoost * (1 - shelter));
    stage.setLensDrops(exposedRain);
    const looking = controls.look();
    if (mode === 'racing') camera.turn(looking.pixelsX, looking.pixelsY);
    camera.lookBack(mode === 'racing' && (looking.back || (!rider && looking.backKey)));
    if (mode === 'racing' && car.boosting) camera.shake(dt * 0.9);
    camera.update(stage.camera, car, x, z, yaw, dt, carVisual.root.position.y);
    stage.camera.updateMatrixWorld();
    stage.setExhaustHeat(carVisual.root.matrixWorld, carVisual.exhausts, drawn.height, car.speed, car.boosting ? 1 : driving.throttle, exposedRain, dt);
    sky.update(stage.camera, seconds);
    if (vehicleProbe) carVisual.setReflectionProbe?.(vehicleProbe.update(x, z, seconds, stage.reflection.strength));
    rain.update(stage.camera, seconds, liveRain * (1 - shelter));
    const rush = smoothstep(38, CAR.boostTopSpeed, car.speed);
    stage.setLens(rush * FX.rushBlur + (car.boosting ? FX.boostBlur : 0), FX.aberration + rush * FX.rushAberration + (car.boosting ? FX.boostAberration : 0));

    const headingAlong = Math.sin(car.yaw) * beside.tx + Math.cos(car.yaw) * beside.tz;
    wrongWaySeconds = !roam && mode === 'racing' && car.forwardSpeed > 4 && headingAlong < -0.45 ? wrongWaySeconds + dt : 0;

    roam?.frame(car, x, z, yaw, dt, seconds, stage.camera, driving);
    openWorld?.activity.draw(x, z, tierAt(governor.level).treeDetailMetres, seconds, stage.camera);
    hud.update({
      speedKmh: car.speed * METRES_PER_SECOND_TO_KMH,
      gear: car.gear,
      reversing: car.forwardSpeed < -0.5,
      rpm: car.rpm,
      boost: car.boost,
      boosting: car.boosting,
      boostCooldown: car.boostCooldown,
      damage: car.damage,
      lap: race.lap,
      lapSeconds: race.lapSeconds,
      lastLap: race.lastLap,
      bestLap: race.bestLap,
      driftPoints: drift.current,
      driftMultiplier: drift.multiplier,
      driftActive: drift.active,
      total: drift.total,
      bestDrift: traffic && info.traffic === 'kicks' ? traffic.kicked : drift.best,
      wrongWay: wrongWaySeconds > WRONG_WAY_DELAY_SECONDS,
      drafting: draftLevel > 0.25,
    }, dt);

    audio.frame({
      racing: mode === 'racing',
      rpm: car.rpm,
      throttle: driving.throttle,
      speed: car.speed,
      slip: car.slip,
      drifting: car.drifting,
      handbrake: driving.handbrake,
      onRoad: car.onRoad,
      wallContact: car.wallContact && car.speed > 3,
      boosting: car.boosting,
      rain: liveRain * (1 - shelter),
      shelter,
      pursuit: roam?.pursuit ?? 0,
    });

    if (observeFrame(governor, frameMs)) applyQuality();
    perfDue -= dt;
    if (perfDue <= 0) {
      perfDue = PERF_READOUT_SECONDS;
      hud.perf(governor.fps, `${governor.auto ? 'Auto ' : ''}${tierAt(governor.level).name}`, drawn.width, drawn.height);
    }
    stage.render(dt);
    requestAnimationFrame(frame);
  }

  await stage.renderer.compileAsync(stage.scene, stage.camera).catch((error: unknown) => console.error(error));
  requestAnimationFrame(frame);
}

void boot();
