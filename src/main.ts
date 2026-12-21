import { soundLocked } from './audio/silent.ts';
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
import { burst, Particles } from './fx/particles.ts';
import { createStorm, stepStorm, STORM } from './fx/storm.ts';
import { createNearExhaust } from './fx/near-exhaust.ts';
import { createPlayerExhaust, tyreSmokeDemand, VAPOUR, VAPOUR_TILE } from './fx/vehicle-vapour.ts';
import { finishBoot, openMenu, sceneRevealer } from './hud/boot-flow.ts';
import { createHud, type GameMode } from './hud/hud.ts';
import { nextQualityChoice, qualityLabel, type QualityChoice } from './hud/quality-control.ts';
import { trafficCountFor, trafficDensityLabel, type TrafficDensity } from './hud/traffic-control.ts';
import { createControls } from './input.ts';
import { createQualityGovernor, observeFrame, QUALITY_TIERS, setManualLevel, tierAt } from './render/quality.ts';
import { UNREFLECTED_LAYER } from './render/reflection.ts';
import { createStage } from './render/stage.ts';
import { NO_PORTAL, type PortalSdk } from './portal/portal.ts';
import { startVenueOf } from './portal/builds.ts';
import { startPortal } from './portal/start-portal.ts';
import './styles/hud.css';
import './styles/dashboard.css';
import { installSpringVariables } from './ui-spring.ts';
import { createVenueSession, type ActiveVenue } from './venue-session.ts';
import { createGhostRace } from './ghost-race.ts';
import { element, readStorage, writeStorage } from './page.ts';
import { bodyContact, SCRAPE, WallScrape } from './fx/wall-scrape.ts';
import { CAR_LOOK, CAR_PAINTS, PAINT_STORAGE_KEY, paintById } from './world/car-model.ts';
import { radialGlowTexture, smokeTexture } from './world/textures.ts';
import { between } from './world/random.ts';
import { chooseVenue, VENUE_STORAGE_KEY, venueInfo, VENUES } from './world/venue.ts';
import { treeDetailMetres } from './render/quality/tree-detail-metres.ts';
import { applyQualityTier } from './apply-quality.ts';
import { venueDetail } from './world/venue-detail.ts';
import { trafficExhaustMetres } from './render/quality/traffic-exhaust-metres.ts';
const STEP = 1 / 120;
const MAX_STEPS_PER_FRAME = 8;
const COUNTDOWN_SECONDS = 3;
const COUNTDOWN_LEAD_SECONDS = 0.35;
const METRES_PER_SECOND_TO_KMH = 3.6;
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
  impactSoundFrom: 1.5,
  heavyImpact: 12,
  mediumImpact: 5,
  debrisFromImpact: 7,
  debrisPerImpactSpeed: 0.8,
  debrisSpeedShare: 0.5,
  impactContactHeight: 0.5,
} as const;

async function boot(): Promise<void> {
  installSpringVariables(document.documentElement.style);
  let portal: PortalSdk = NO_PORTAL;
  const portalStarted = startPortal();
  void portalStarted.then((started) => {
    portal = started;
  });
  const initialInfo = venueInfo(chooseVenue(window.location.search, readStorage(VENUE_STORAGE_KEY), startVenueOf(import.meta.env.MODE)));
  let selectedPaint = paintById(readStorage(PAINT_STORAGE_KEY)).id;
  const capture = captureModeOf(window.location.search);
  const hudRoot = element('#hud', HTMLDivElement);
  const hud = createHud(hudRoot, { options: VENUES, current: initialInfo.id, tagline: initialInfo.tagline, kicks: initialInfo.id === 'beaver', paints: initialInfo.id === 'beaver' ? [] : CAR_PAINTS, currentPaint: selectedPaint, showBackdrop: capture === null });
  const stage = createStage(element('#game', HTMLCanvasElement));
  const controls = createControls(window);
  const audio = createAudio();
  const anyOf = <T>(list: readonly T[]): T | undefined => list[Math.floor(Math.random() * list.length)];
  const smoke = new Particles({ capacity: 900, map: smokeTexture(), atlasColumns: VAPOUR.tileColumns, additive: false, gravity: -0.9, drag: 1.2 });
  const playerExhaust = createPlayerExhaust((puff) => smoke.spawn(puff));
  const nearbyExhaust = createNearExhaust((puff) => smoke.spawn(puff));
  const sparks = new Particles({ capacity: 500, map: radialGlowTexture(), additive: true, gravity: 9, drag: 0.6 });
  const debris = new Debris();
  smoke.object.layers.set(UNREFLECTED_LAYER);
  sparks.object.layers.set(UNREFLECTED_LAYER);
  sparks.object.layers.enable(0);
  stage.scene.add(debris.object, smoke.object, sparks.object);

  const camera = new ChaseCamera();
  const governor = createQualityGovernor();
  const point = new THREE.Vector3();
  let mode: GameMode = 'boot';
  let drift = createDriftScore();
  let activeVenue: ActiveVenue | null = null;
  let booted = false;

  const revealScene = sceneRevealer(document.body, (show) => void requestAnimationFrame(show));
  await openMenu(hud, portalStarted, (ms) => new Promise((resolve) => window.setTimeout(resolve, ms)));

  const session = createVenueSession({
    stage, hud, hudRoot, controls, smoke, sparks, debris,
    captureActive: capture !== null,
    getPaint: () => selectedPaint,
    writeStorage,
    worldHooks: {
      toast: (text, tone) => hud.toast(text, tone),
      play: (sound, volume) => audio.play(sound, volume),
      shake: (amount) => camera.shake(amount),
      points: (points) => { drift.total += points; hud.driftBanked(); },
      fine: (amount) => { const paid = Math.min(drift.total, amount); drift.total = Math.max(0, drift.total - paid); if (paid > 0) hud.driftFailed(); return paid; },
      storage: { read: readStorage, write: writeStorage },
      repair: () => { activeVenue?.carVisual.damage.repair(); activeVenue?.carVisual.resetRide?.(); debris.clear(); },
    },
    onMounted: (next) => {
      activeVenue = next;
      void next.vehicleProbe?.compile().catch((error: unknown) => console.error(error));
      if (!booted) return;
      active = next;
      ghostRace.setVenue(next.info.id);
      rainTarget = next.openWorld ? null : 1;
      rainStrength = next.openWorld ? 0 : 1;
      wrongWaySeconds = 0;
      applyQuality();
      resetVenueState();
      if (mode === 'lobby') audio.music('lobby');
    },
  });

  let mounted: ActiveVenue | null;
  try {
    mounted = await session.switchTo(initialInfo.id);
  } catch (error) {
    console.error(error);
    hud.toast('Could not load the models. Reload to try again.', 'bad');
    return;
  }
  if (!mounted) return;
  let active: ActiveVenue = mounted;
  activeVenue = mounted;
  const ghostRace = createGhostRace({ scene: stage.scene, hudRoot, hideFromAo: (object) => stage.hideFromAo(object), prepare: (object) => stage.compile(object), root: capture ? null : window, storage: { read: readStorage, write: (key, value) => void writeStorage(key, value) }, toast: (text) => hud.toast(text, 'good'), venue: mounted.info.id });

  camera.confine = (position) => {
    if (active.roam) return active.roam.confine(position);
    const location = locate(active.track, position.x, position.z, car.trackIndex);
    const over = Math.abs(location.lateral) - (active.track.wallOffset - CAMERA_WALL_MARGIN);
    if (over <= 0) return 0;
    const sample = sampleAt(active.track, location.index), side = Math.sign(location.lateral);
    position.x -= sample.nx * side * over;
    position.z -= sample.nz * side * over;
    return over;
  };

  function applyQuality(): void {
    applyQualityTier(stage, active, tierAt(governor.level));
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

  let car = createCar(active.track);
  let race = createRace();
  let previous = { x: car.x, z: car.z, yaw: car.yaw };
  let accumulator = 0;
  let countdown = 0;
  let countdownShown = 0;
  let seconds = 0;
  let malibuWeatherTime = seconds;
  let malibuDriveStarted = false;
  let rainTarget: number | null = active.openWorld ? null : 1;
  let rainStrength = active.openWorld ? 0 : 1;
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
  const wallScrape = new WallScrape();
  let smokeDebt = 0;
  let sprayDebt = 0;
  let flameDebt = 0;
  let wreckDebt = 0;
  let nextSmokeWheel = 0;
  let nextSprayWheel = 0;
  let trafficSprayDebt = 0;
  let wrongWaySeconds = 0;
  let perfDue = 0;
  const sprayFrame: TrackFrame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
  const freshTraffic = (density: TrafficDensity = hud.traffic): Traffic | null => {
    if (active.info.traffic === 'none' || active.roam) return null;
    const count = trafficCountFor(active.info.id, density);
    if (active.info.traffic === 'kicks') return createTraffic(car.distance, Math.random, count);
    return createTraffic(car.distance, Math.random, count, { twoWay: true, lanes: active.info.id === 'city' ? TRAFFIC.cityLanes : TRAFFIC.lanes });
  };
  let traffic = freshTraffic();
  let lapKicksFrom = 0;
  hud.onTraffic((density) => { traffic = freshTraffic(density); lapKicksFrom = 0; if (active.info.traffic !== 'none' && !active.roam) hud.toast(`Traffic  ${trafficDensityLabel(density)}`, 'good'); });
  hud.onTune((id) => hud.toast(`Handling  ${carTuneFor(id).name}`, 'good'));
  let bumpRest = 0;
  let captureKickDue = 0;

  function mend(): void {
    repairCar(car);
    active.carVisual.damage.repair();
    active.carVisual.resetRide?.();
    debris.clear();
    nearbyExhaust.clear();
  }

  function resetVenueState(): void {
    car = createCar(active.track);
    active.roam?.spawn(car);
    race = createRace();
    drift = createDriftScore();
    traffic = freshTraffic();
    draftLevel = 0;
    lapKicksFrom = 0;
    previous = { x: car.x, z: car.z, yaw: car.yaw };
    accumulator = 0;
    playerExhaust.clear();
    smokeDebt = sprayDebt = flameDebt = wreckDebt = trafficSprayDebt = 0;
    mend();
    camera.setMode('orbit', car);
    for (let i = 0; i < active.carVisual.wheels.length; i++) active.skids.lift(i);
  }

  function enterLobby(): void {
    mode = 'lobby';
    resetVenueState();
    hud.setMode('lobby');
    audio.music('lobby');
  }

  function startCountdown(): void {
    camera.setMode('chase', car);
    stage.resetShutter();
    audio.music(active.rider ? 'meme' : 'radio');
    if (active.openWorld) { mode = 'racing'; hud.setMode('racing'); return; }
    mode = 'countdown';
    countdown = COUNTDOWN_SECONDS + COUNTDOWN_LEAD_SECONDS;
    countdownShown = COUNTDOWN_SECONDS + 1;
    hud.setMode('countdown');
  }

  const advance = (): void => {
    if (mode === 'boot') { audio.unlock(); audio.play('ui-click', MIX.uiClick); enterLobby(); }
    else if (mode === 'lobby') startCountdown();
  };

  hud.onStart(advance);
  hud.onTrack((id) => {
    const match = VENUES.find((candidate) => candidate.id === id);
    if (!match || match.id === active.info.id) return;
    audio.play('ui-hover', MIX.uiHover);
    void session.switchTo(match.id).catch((error: unknown) => {
      console.error(error);
      hud.toast('Could not switch track. Try again.', 'bad');
    });
  });
  hud.onPaint((id) => {
    selectedPaint = id;
    active.carVisual.setPaint?.(id);
    active.roam?.setPaint(id);
    writeStorage(PAINT_STORAGE_KEY, id);
    audio.play('ui-hover', MIX.uiHover);
  });
  hud.onHover(() => audio.play('ui-hover', MIX.uiHover));
  booted = true;
  resetVenueState();
  finishBoot(window, hud, audio, enterLobby, capture !== null);
  session.prewarm();
  if (capture) {
    mode = 'racing';
    hud.setMode('racing');
    const startMetres = captureStartMetres(window.location.search);
    if (startMetres > 0 || (active.openWorld && capture === 'cruise')) { moveAlongTrack(car, active.track, startMetres); traffic = freshTraffic(); previous = { x: car.x, z: car.z, yaw: car.yaw }; }
    camera.setMode('chase', car);
  }

  function crash(): void {
    const impact = car.impact;
    const loudness = MIX.impact * clamp(impact / 16, 0.3, 1);
    audio.play(impact > FX.heavyImpact ? 'impact-heavy' : impact > FX.mediumImpact ? 'impact' : 'impact-light', loudness, 0.9 + Math.random() * 0.2);
    camera.shake(clamp(impact / 16, 0.15, 1));
    const { x, z, sideways, forwards } = bodyContact(car, car.impactNx, car.impactNz);
    point.set(x, (active.roam?.air.y ?? 0) + FX.impactContactHeight, z);
    burst(sparks, point.x, point.y, point.z, Math.round(clamp(impact * 2, 6, 40)), 4 + impact * 0.4, [3.2, 1.6, 0.4]);
    if (impact <= CAR.damageFreeImpact) return;
    active.carVisual.damage.hit(sideways, forwards, impact);
    if (impact < FX.debrisFromImpact) return;
    debris.spawn(point.x, point.y, point.z, -car.impactNx, -car.impactNz, impact * FX.debrisSpeedShare, Math.round(impact * FX.debrisPerImpactSpeed), active.carVisual.debrisColours);
  }

  function cheer(launch: Launch): void {
    drift.total += launch.points;
    const vehicle = launch.vehicle;
    const sample = sampleAt(active.track, Math.round(vehicle.distance / active.track.spacing));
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
    if (!active.rider || !traffic) return;
    active.rider.kick(side);
    const launch = kickTraffic(traffic, car.distance, car.lateral, side);
    if (launch) cheer(launch);
    else {
      audio.play(anyOf(MEME_WHOOSHES) ?? 'meme-whoosh', 0.6, 0.9 + Math.random() * 0.3);
      audio.play('tyre-chirp', 0.12, MEME.whiffPitch);
    }
  }

  function ram(wrecksOnly: boolean): Ram | null {
    if (!traffic || active.roam) return null;
    const hit = resolveCarTraffic(traffic, car, active.track, Boolean(active.rider), wrecksOnly);
    if (hit?.scraping && car.speed > 6) burst(sparks, car.x + hit.nx * 0.9, FX.impactContactHeight, car.z + hit.nz * 0.9, 2, 5, [3.2, 1.6, 0.4]);
    return hit;
  }

  function simulateTraffic(): void {
    if (!traffic) return;
    const launches = stepTraffic(traffic, car.distance, STEP, Math.random, active.venue.terrain, (distance) => sampleAt(active.track, Math.round(distance / active.track.spacing)).curvature);
    for (const launch of launches) cheer(launch);
    const s = sampleAt(active.track, car.trackIndex);
    if (active.info.traffic !== 'kicks') {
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
    const rawDraft = traffic && !active.rider && !active.roam ? measureDraft(traffic.vehicles, car.distance, car.lateral, car.forwardSpeed) : 0;
    draftLevel = damp(draftLevel, rawDraft, rawDraft > draftLevel ? DRAFT.riseRate : DRAFT.decayRate, STEP);
    const tune = carTuneFor(hud.tune);
    if (active.roam) {
      if (active.roam.step(car, input, STEP, tune, rainStrength)) previous = { x: car.x, z: car.z, yaw: car.yaw };
    } else stepCar(car, input, active.track, STEP, { draft: draftLevel, tune });
    simulateTraffic();

    if (wallScrape.step(car, STEP, FX.impactSoundFrom)) {
      const contact = bodyContact(car, car.wallNx, car.wallNz);
      burst(sparks, contact.x, (active.roam?.air.y ?? 0) + FX.impactContactHeight, contact.z, SCRAPE.count, SCRAPE.scatter, SCRAPE.colour);
    }
    if (car.impact > FX.impactSoundFrom) crash();
    if (car.gear > gearBefore) {
      playVaried('gear', GEAR_SHIFTS, SFX_PACE.gearShiftCooldown, 0.36);
      playerExhaust.shift();
    }
    if (car.boosting && !wasBoosting) {
      playVaried('boost-start', BOOST_STARTS, SFX_PACE.boostStartCooldown, 0.65);
      boostHeld = 0;
    }
    if (car.boosting) boostHeld += STEP;
    if (!car.boosting && wasBoosting && boostHeld >= SFX_PACE.boostEndMinHold) playVaried('boost-end', BOOST_ENDS, SFX_PACE.boostEndCooldown, 0.42);
    wasBoosting = car.boosting;
    if (input.throttle > 0.7) throttleHeld += STEP;
    if (lastThrottle > 0.7 && input.throttle < 0.2 && throttleHeld >= SFX_PACE.blowoffMinHold && car.rpm > 0.65 && car.speed > 20) {
      playVaried('blowoff', TURBO_BLOWOFFS, SFX_PACE.blowoffCooldown, 0.38);
      if (Math.random() < SFX_PACE.backfireChance) playVaried('backfire', BACKFIRES, SFX_PACE.backfireCooldown, 0.42);
    }
    if (input.throttle <= 0.7) throttleHeld = 0;
    lastThrottle = input.throttle;
    if (car.onRoad && !wasOnRoad && car.speed > 10) audio.play('splash', 0.5);
    wasOnRoad = car.onRoad;

    const grounded = !active.roam || (!active.roam.air.airborne && active.roam.air.surface !== 'water');
    const driftEvent = stepDriftScore(drift, { slip: car.slip, speed: car.speed, onRoad: car.onRoad, grounded, impact: car.impact }, STEP);
    if (driftEvent?.kind === 'start') playVaried('chirp', ['tyre-chirp'], SFX_PACE.chirpCooldown, 0.42);
    if (driftEvent?.kind === 'combo') audio.play('combo-up', 0.6, 0.9 + driftEvent.multiplier * 0.1);
    if (driftEvent?.kind === 'bank' && driftEvent.points > 0) {
      audio.play('score-bank', 0.7);
      hud.driftBanked();
      const cash = !capture ? active.roam?.bankDrift(driftEvent.points) : 0;
      hud.toast((driftEvent.best ? 'Best drift  +' : '+') + driftEvent.points.toLocaleString('en-US') + (cash ? '  ·  +$' + cash.toLocaleString('en-US') : ''), driftEvent.best ? 'best' : 'good');
      if (driftEvent.best) active.arcade.drift(driftEvent.points);
    }
    if (driftEvent?.kind === 'fail' && driftEvent.lost > 0) {
      audio.play('drift-fail', 0.7);
      hud.driftFailed();
      hud.toast('Drift lost', 'bad');
    }

    const raceEvent = active.roam ? null : stepRace(race, car.distance, active.track.length, STEP);
    ghostRace.step(raceEvent, race.running ? race.lapSeconds : null, car.x, car.z, car.yaw, input.brake, car.boosting);
    if (raceEvent?.kind === 'lap') {
      const kicked = traffic ? traffic.kicked : 0;
      active.arcade.lap(raceEvent.seconds, kicked - lapKicksFrom);
      lapKicksFrom = kicked;
      const repaired = car.damage > 0 || debris.count > 0;
      mend();
      audio.play(raceEvent.best ? 'best-lap' : 'lap-complete', 0.8);
      hud.toast(`${raceEvent.best ? 'Best lap' : 'Lap'}  ${formatLapTime(raceEvent.seconds)}${repaired ? '  ·  repaired' : ''}`, raceEvent.best ? 'best' : 'good');
    }
  }

  function rearWheelPoint(index: number, back: number, height: number): boolean {
    if (active.rearWheels.length === 0) return false;
    const wheel = active.rearWheels[index % active.rearWheels.length];
    if (!wheel) return false;
    active.carVisual.localToWorld(wheel.x, height, wheel.z - back, point);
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
    active.carVisual.wheels.forEach((wheel, i) => {
      active.carVisual.localToWorld(wheel.x, 0.05, wheel.z, point);
      if (mode === 'racing' && active.info.id === 'city' && wheel.rear && car.onRoad) active.venue.road.wake.contact(point.x, point.z, car.speed);
      const marking = car.onRoad && car.speed > 3 && (sliding > 0.15 || (wheel.rear && (input.handbrake || spinning > 0)));
      if (marking && mode === 'racing') active.skids.mark(i, point.x, point.z, wheel.rear ? Math.max(sliding, 0.5) : sliding * 0.8);
      else active.skids.lift(i);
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
      active.carVisual.localToWorld(CAR_LOOK.hood[0] + (Math.random() - 0.5) * 0.8, CAR_LOOK.hood[1], CAR_LOOK.hood[2], point);
      smoke.spawn({
        x: point.x, y: point.y, z: point.z,
        vx: car.vx * 0.4 + (Math.random() - 0.5), vy: 1.4 + Math.random() * 1.4, vz: car.vz * 0.4 + (Math.random() - 0.5),
        life: 1 + Math.random() * 0.8, startSize: 0.7, endSize: 3.2, colour: FX.wreckColour, alpha: FX.wreckAlpha, tile: VAPOUR_TILE.dust,
      });
    }
    playerExhaust.emit(car, active.carVisual, input.throttle, rain, dt);
    if (traffic && rain > 0.25) {
      trafficSprayDebt += TRAFFIC_SPRAY_PER_SECOND * rain * dt;
      while (trafficSprayDebt >= 1) {
        trafficSprayDebt -= 1;
        const vehicle = traffic.vehicles[Math.floor(Math.random() * traffic.vehicles.length)];
        if (!vehicle || vehicle.flying || vehicle.pace < 10 || Math.abs(vehicle.distance - car.distance) > TRAFFIC_SPRAY_RANGE) continue;
        frameAlong(active.track, vehicle.distance - vehicle.body.half.z * vehicle.direction, sprayFrame);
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
      const exhaust = active.carVisual.exhausts[Math.floor(Math.random() * active.carVisual.exhausts.length)];
      if (!exhaust) break;
      active.carVisual.localToWorld(exhaust.x, exhaust.y, exhaust.z, point);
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
    malibuDriveStarted ||= Boolean(active.openWorld) && mode === 'racing';
    if (malibuDriveStarted) malibuWeatherTime += dt;
    active.openWorld?.activity.step(seconds, dt, car);

    const parked = capture === 'wreck' && seconds > CAPTURE.wreckParkSeconds;
    if (parked) camera.setMode('orbit', car);
    const input = parked ? { ...IDLE_INPUT, brake: car.forwardSpeed > 0.5 ? 1 : 0 } : capture === 'cruise' ? cruiseInput(car.lateral, wrapAngle(car.yaw - Math.atan2(sampleAt(active.track, car.trackIndex).tx, sampleAt(active.track, car.trackIndex).tz))) : capture ? captureInput(seconds) : controls.read();
    if (controls.consume('Enter')) advance();
    const escape = controls.consume('Escape'), menu = controls.consume('KeyP');
    if ((escape || menu) && (mode === 'racing' || mode === 'countdown')) {
      audio.play('ui-click', MIX.uiClick);
      enterLobby();
      portal.raceEnded();
    }
    if (controls.consume('KeyM') && !soundLocked(window.location.search)) hud.toast(hud.toggleMute().muted ? 'Muted' : 'Sound on', 'good');
    if (controls.consume('KeyH')) audio.play('horn', 0.7);
    const kickLeft = controls.consume('KeyZ'), kickRight = controls.consume('KeyC');
    if (mode === 'racing' && kickLeft) kick(1);
    if (mode === 'racing' && kickRight) kick(-1);
    captureKickDue -= dt;
    if (capture && active.rider && captureKickDue <= 0) {
      captureKickDue = CAPTURE.kickEverySeconds;
      kick(Math.random() < 0.5 ? 1 : -1);
    }
    if (controls.consume('KeyG')) cycleQuality();
    if (controls.consume('KeyV') && mode === 'racing') { const next = camera.cycleView(); stage.resetShutter(); hud.toast(`Camera  ${chaseViewLabel(next)}`, 'good'); }
    const tuneKey = controls.consume('KeyQ'), skipKey = controls.consume('KeyE');
    if (!active.rider && (mode === 'racing' || mode === 'countdown')) { if (tuneKey) tuneRadio(); if (skipKey) skipRadio(); }
    if (controls.consume('KeyT')) {
      rainTarget = active.openWorld ? (rainTarget === null ? 1 : rainTarget === 1 ? 0 : null) : (rainTarget === 1 ? 0 : 1);
      hud.toast(rainTarget === null ? 'Changing weather' : rainTarget === 1 ? 'Rain' : 'Clearing up', 'good');
    }
    if (controls.consume('KeyR') && mode === 'racing') {
      if (active.roam) active.roam.respawn(car);
      else resetToTrack(car, active.track);
      active.carVisual.resetRide?.();
      camera.snapAfterRespawn(car);
      stage.resetShutter();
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

    active.carVisual.place(x, z, yaw);
    active.roam?.pose(active.carVisual.root, alpha);
    const beside = sampleAt(active.track, car.trackIndex);
    const towardWall = Math.sin(yaw) * beside.nx + Math.cos(yaw) * beside.nz;
    const wallAhead = active.roam || Math.abs(towardWall) < 0.05 ? Number.POSITIVE_INFINITY : Math.max(0, (active.track.wallOffset - Math.sign(towardWall) * car.lateral) / Math.abs(towardWall));
    active.carVisual.setHatchOpen?.(active.roam?.hatchOpen ?? false);
    active.carVisual.update(car, driving, wallAhead, dt, active.roam?.rideAt(active.carVisual.root, active.carVisual.wheels));
    active.carVisual.damage.update(dt);
    active.carVisual.root.updateMatrixWorld(true);
    rainStrength = damp(rainStrength, active.openWorld?.weather(malibuWeatherTime, rainTarget) ?? rainTarget ?? 1, 0.6, dt);
    const weather = stepStorm(storm, rainStrength, dt);
    const liveRain = clamp(rainStrength * weather.rainScale * active.venue.rainAmount, 0, 1.15);
    active.venue.road.updateRain(liveRain, dt);
    if (weather.thunder) audio.play(Math.random() < 0.5 ? 'thunder-1' : 'thunder-2', 0.38 + Math.random() * 0.3);

    active.sky.follow(x, z);
    const drawn = stage.drawnSize();
    const shelter = active.venue.update({
      x, z, yaw, trackIndex: car.trackIndex, viewportWidth: drawn.width, viewportHeight: drawn.height,
      ...venueDetail(tierAt(governor.level)),
    });
    const exposedRain = clamp(liveRain, 0, 1) * (1 - shelter);
    const roadMoisture = clamp(liveRain, 0, 1);
    emit(dt, driving, exposedRain, roadMoisture);
    sparks.update(dt);
    debris.update(dt);
    active.carVisual.setEnvironmentLight?.(stage.scene.environmentIntensity);
    active.trafficView?.setEnvironmentLight?.(stage.scene.environmentIntensity);
    const daylight = active.openWorld?.daylight() ?? 0;
    active.carVisual.setDaylight?.(daylight);
    active.trafficView?.setDaylight?.(daylight);
    stage.setCoastalSun(active.sky.coastalSun);
    stage.setDaylight(active.sky.daylight ?? 0);
    stage.setExposure(active.sky.exposure + weather.flash * STORM.exposureBoost * (1 - shelter), active.sky.bloomFollowsExposure ?? false);
    stage.setLensDrops(exposedRain);
    const looking = controls.look();
    if (mode === 'racing') camera.turn(looking.pixelsX, looking.pixelsY);
    camera.lookBack(mode === 'racing' && (looking.back || (!active.rider && looking.backKey)));
    camera.update(stage.camera, car, x, z, yaw, dt, active.carVisual.root.position.y);
    stage.camera.updateMatrixWorld();
    stage.setExhaustHeat(active.carVisual.root.matrixWorld, active.carVisual.exhausts, drawn.height, car.speed, car.boosting ? 1 : driving.throttle, exposedRain, dt);
    active.sky.update(stage.camera, seconds);
    if (active.vehicleProbe) active.carVisual.setReflectionProbe?.(active.vehicleProbe.update(x, z, seconds, stage.reflection.strength));
    active.rain.update(stage.camera, seconds, liveRain * (1 - shelter));
    const rush = smoothstep(38, CAR.boostTopSpeed, car.speed);
    const lensSpeed = mode === 'racing' && !parked && !active.roam?.inGarage ? car.forwardSpeed : 0;
    stage.setLens(rush, car.boosting, lensSpeed, active.carVisual.root.matrixWorld, dt);

    const headingAlong = Math.sin(car.yaw) * beside.tx + Math.cos(car.yaw) * beside.tz;
    wrongWaySeconds = !active.roam && mode === 'racing' && car.forwardSpeed > 4 && headingAlong < -0.45 ? wrongWaySeconds + dt : 0;

    const effectsTier = tierAt(governor.level);
    nearbyExhaust.begin(stage.camera.position.x, stage.camera.position.z, trafficExhaustMetres(effectsTier));
    const exhaust = trafficExhaustMetres(effectsTier) > 0 ? nearbyExhaust.offer : undefined;
    if (traffic && active.trafficView) active.trafficView.update(traffic, active.track, alpha, seconds, exhaust);
    active.roam?.frame(car, x, z, yaw, dt, seconds, stage.camera, driving, exhaust);
    ghostRace.update(mode === 'countdown' || mode === 'racing' ? (race.running ? Math.max(0, race.lapSeconds - STEP + accumulator) : 0) : null, stage.camera, dt);
    const openWorld = active.openWorld;
    if (openWorld) {
      const detail = treeDetailMetres(effectsTier);
      openWorld.activity.draw(x, z, detail, seconds, stage.camera, exhaust, (offer) => openWorld.visitors(x, z, seconds, detail, offer));
      if (mode === 'racing') {
        const axes = stage.camera.matrixWorld.elements;
        const gull = openWorld.gullCall(seconds, x, z, axes[0] ?? 1, axes[2] ?? 0);
        if (gull) audio.play('coastal-gulls', gull.volume, gull.rate, gull.pan);
      }
    }
    nearbyExhaust.emit(dt, exposedRain);
    smoke.update(dt);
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
      bestDrift: traffic && active.info.traffic === 'kicks' ? traffic.kicked : drift.best,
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
      pursuit: active.roam?.pursuit ?? 0,
    });

    if (observeFrame(governor, frameMs)) applyQuality();
    perfDue -= dt;
    if (perfDue <= 0) {
      perfDue = PERF_READOUT_SECONDS;
      hud.perf(governor.fps, `${governor.auto ? 'Auto ' : ''}${tierAt(governor.level).name}`, drawn.width, drawn.height);
    }
    stage.render(dt);
    revealScene();
    requestAnimationFrame(frame);
  }

  await stage.compile(stage.scene).catch((error: unknown) => console.error(error));
  stage.primeNextFrame();
  requestAnimationFrame(frame);
}

void boot();
