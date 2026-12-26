import { soundLocked } from './audio/silent.ts';
import * as THREE from 'three';
import { CAR, createCar, IDLE_INPUT, repairCar, resetToTrack, type CarInput } from '../sim/car.ts';
import { createJumpMeter, fillsBoost } from '../sim/mirage/jump-meter.ts';
import { createDriftScore, stepDriftScore } from '../sim/drift-score.ts';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../sim/math.ts';
import { createRace, stepRace } from '../sim/race.ts';
import { wheelSurface } from '../sim/track-surface.ts';
import { sampleAt } from '../sim/track.ts';
import { createCourseDrive, type CourseDrive } from '../sim/mirage/course-drive.ts';
import { drivenTrack } from '../sim/mirage/swell.ts';

import { createAudio, MIX } from './audio/audio.ts';
import { createRadio, currentStation, currentTrack, nextStation, nextTrack, RADIO_STORAGE_KEY, stationDisplay } from './audio/radio.ts';
import { createSfxVariator, SFX_PACE } from './audio/sfx-variation.ts';
import { BACKFIRES, BOOST_ENDS, BOOST_STARTS, GEAR_SHIFTS, PASSBYS, RADIO_STATICS, TURBO_BLOWOFFS, type ShotSound } from './audio/sounds.ts';
import { CAPTURE, roadCast, captureCounts, createDriftLap, captureInput, captureModeOf, captureEndMetres, captureStartKmh, captureStartMetres, cruiseInput, startAlong, startWhereAsked } from './capture-mode.ts';
import { ChaseCamera, chaseViewLabel } from './camera/chase-camera.ts';
import { createComingAlive } from './coming-alive.ts';
import { createCoolDown } from './cool-down.ts';
import { captureHunts, capturePace, createLapDriver } from './lap-driver.ts';
import { createWreckSmoke, wheelPuff } from './fx/car-puffs.ts';
import { Debris } from './fx/debris.ts';
import { createLanding } from './fx/landing.ts';
import { createPlunge } from './fx/plunge.ts';
import { debrisFloor } from './fx/debris-floor.ts';
import { burst, PARTICLE, Particles } from './fx/particles.ts';
import { createStorm, stepStorm, STORM } from './fx/storm.ts';
import { createNearExhaust } from './fx/near-exhaust.ts';
import { createTyreSmoke, rearSmoke, TYRE_SMOKE } from './fx/tyre-smoke.ts';
import { createPlayerExhaust, slideShare, tyreSmokeDemand, VAPOUR, VAPOUR_TILE } from './fx/vehicle-vapour.ts';
import { finishBoot, menuFirst, openMenu, openScene, sceneRevealer } from './hud/boot-flow.ts';
import { createHud, type GameMode } from './hud/hud.ts';
import { createLoading } from './hud/loading.ts';
import { explainStop, showStopped } from './hud/stopped.ts';
import { clockText } from './hud/race-readout.ts';
import { nextQualityChoice, qualityLabel, type QualityChoice } from './hud/quality-control.ts';
import { createFrameLoop } from './frame-loop.ts';
import { createControls } from './input.ts';
import { closeEarly, openEarly } from './render/early-files.ts';
import { createQualityGovernor, fitLevel, observeFrame, QUALITY_TIERS, setManualLevel, tierAt } from './render/quality.ts';
import { UNREFLECTED_LAYER } from './render/reflection.ts';
import { createStage } from './render/stage.ts';
import { NO_PORTAL, type PortalSdk } from './portal/portal.ts';
import { startVenueOf } from './portal/builds.ts';
import { startPortal } from './portal/start-portal.ts';
import './styles/hud.css';
import { installSpringVariables, springSeconds, UI_SPRINGS } from './ui-spring.ts';
import { createStartCountdown } from './start-countdown.ts';
import { tooSlowText } from './jump-speed.ts';
import { lengthText, UNITS } from './units.ts';
import { createRidePose } from './ride-pose.ts';
import { confineToRoad, floorUnder, routeOf, wayAsked } from './road-route.ts';
import { createRaceFinish } from './race-finish.ts';
import { createRunPause, PAUSED_SOUND } from './run-pause.ts';
import { startFiles } from './start-files.ts';
import { createVenueChange } from './venue-change.ts';
import { createVenueSession, type ActiveVenue } from './venue-session.ts';
import { afterMs, element, nextFrame, readStorage, writeStorage } from './page.ts';
import { bodyContact, SCRAPE, WallScrape } from './fx/wall-scrape.ts';
import { createWaterSpray, SPRAY } from './fx/water-spray.ts';
import { createRoadRace, firstRun, ROAD_RACE } from './world/road-race.ts';
import { CAR_LOOK, CAR_PAINTS, PAINT_STORAGE_KEY, paintById } from './world/car-model.ts';
import { radialGlowTexture, smokeTexture } from './world/textures.ts';
import { chooseVenue, VENUE_STORAGE_KEY, venueInfo, VENUES, type VenueId, type VenueInfo } from './world/venue.ts';
import { treeDetailMetres } from './render/quality/tree-detail-metres.ts';
import { applyQualityTier } from './apply-quality.ts';
import { venueDetail } from './world/venue-detail.ts';
import { trafficExhaustMetres } from './render/quality/traffic-exhaust-metres.ts';
const STEP = 1 / 120;
const MAX_STEPS_PER_FRAME = 12;
const SCENE_FADE_MS = springSeconds(UI_SPRINGS.smooth) * 1000;
const METRES_PER_SECOND_TO_KMH = 3.6;
const PERF_READOUT_SECONDS = 0.5;
const WRONG_WAY_DELAY_SECONDS = 1.2;
const SETTLING_MS = 20_000;
const ROAD = { dryVenues: ['city', 'mirage'] as readonly string[], circuitWetness: 0 } as const;
const FX = {
  sparkStreakSeconds: 0.02,
  impactSoundFrom: 1.5,
  heavyImpact: 12,
  mediumImpact: 5,
  debrisFromImpact: 7,
  debrisPerImpactSpeed: 0.8,
  debrisSpeedShare: 0.5,
  impactContactHeight: 0.5,
  skidMaxHeight: 0.8,
} as const;

async function boot(): Promise<void> {
  installSpringVariables(document.documentElement.style);
  let portal: PortalSdk = NO_PORTAL;
  const portalStarted = startPortal();
  void portalStarted.then((started) => {
    portal = started;
  });
  const initialInfo = venueInfo(chooseVenue(window.location.search, readStorage(VENUE_STORAGE_KEY), startVenueOf(import.meta.env.MODE)));
  let selectedPaint = paintById(readStorage(PAINT_STORAGE_KEY) ?? initialInfo.paint ?? null).id;
  const capture = captureModeOf(window.location.search);
  const hudRoot = element('#hud', HTMLDivElement);
  const run = firstRun(initialInfo.id, capture !== null);
  const hud = createHud(hudRoot, { current: initialInfo.id, options: VENUES, tagline: initialInfo.tagline, kicks: initialInfo.id === 'beaver', paints: initialInfo.id === 'beaver' ? [] : CAR_PAINTS, currentPaint: selectedPaint, run });
  const loading = createLoading(hud.setShare);
  if (initialInfo.id === 'mirage') openEarly(startFiles(roadCast(window.location.search, run === 'race')), (share) => loading('files', share));
  await menuFirst(hud, nextFrame, afterMs);
  const stage = createStage(element('#game', HTMLCanvasElement), { checksShaders: capture !== null, report: (share) => loading('graphics', share), stuck: () => showStopped(hudRoot, 'graphics') });
  const controls = createControls(window);
  const audio = createAudio();
  const anyOf = <T>(list: readonly T[]): T | undefined => list[Math.floor(Math.random() * list.length)];
  const smoke = new Particles({ capacity: 900, map: smokeTexture(), atlasColumns: VAPOUR.tileColumns, additive: false, gravity: -0.9, drag: 1.2, nearFade: PARTICLE.nearFade, clearOfCar: { tile: VAPOUR_TILE.spray, left: SPRAY.overCar } });
  const playerExhaust = createPlayerExhaust((puff) => smoke.spawn(puff)), wreckSmoke = createWreckSmoke((puff) => smoke.spawn(puff), CAR_LOOK.hood);
  const nearbyExhaust = createNearExhaust((puff) => smoke.spawn(puff));
  const waterSpray = createWaterSpray((puff) => smoke.spawn(puff));
  const sparks = new Particles({ capacity: 500, map: radialGlowTexture(), additive: true, gravity: 9, drag: 0.6, streakSeconds: FX.sparkStreakSeconds });
  const debris = new Debris();
  const tyreSmoke = createTyreSmoke();
  smoke.object.add(tyreSmoke.object);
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
  let booted = false, opened = false, settlingMs = SETTLING_MS;
  const alive = createComingAlive(capture === null);
  const drives = new Map<VenueId, CourseDrive>();

  const revealScene = sceneRevealer(document.body, nextFrame);
  await openMenu(hud, portalStarted, afterMs);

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
      loading('world', 1);
      if (!booted) return;
      void stage.prepare(next.venue.group).catch((error: unknown) => console.error(error));
      settlingMs = SETTLING_MS;
      active = next;
      road.mount(next);
      drive = drives.get(next.info.id) ?? drive;
      settleCamera();
      setRain(next.openWorld ? null : 1);
      rainStrength = next.openWorld ? 0 : 1;
      wrongWaySeconds = 0;
      applyQuality();
      resetVenueState();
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

  const driveFor = async (info: VenueInfo): Promise<CourseDrive> => {
    const kept = drives.get(info.id) ?? await createCourseDrive(drivenTrack(info.layout), info.id === ROAD_RACE.venue);
    drives.set(info.id, kept);
    return kept;
  };
  const settleCamera = (): void => {
    camera.floats = active.track.relief !== undefined;
    camera.startView(stage.camera.aspect < 1 ? 'far' : active.info.view ?? 'far');
    camera.film(window.location.search, window.matchMedia('(pointer: coarse)').matches);
    hud.setCamera(camera.currentView);
  };
  settleCamera();
  camera.confine = (position) => {
    if (active.roam) return active.roam.confine(position);
    return confineToRoad(position, drive, car);
  };
  camera.floor = (x, z) => floorUnder(x, z, drive, car) + road.roofAt(x, z, car);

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
    hud.setRadio(stationDisplay(station), trackNow?.title ?? '', station.tracks.length > 1, announce);
    audio.setRadioTrack(trackNow, () => {
      nextTrack(radio);
      syncRadio(true);
    });
  }
  syncRadio();
  const tuneRadio = (): void => { nextStation(radio); writeStorage(RADIO_STORAGE_KEY, currentStation(radio).id); playVaried('radio-static', RADIO_STATICS, SFX_PACE.radioStaticCooldown, 0.45); syncRadio(true); };
  const skipRadio = (): void => { if (!nextTrack(radio)) return; playVaried('radio-static', RADIO_STATICS, SFX_PACE.radioStaticCooldown, 0.35); syncRadio(true); };
  hud.onRadioStation(tuneRadio);
  hud.onRadioNext(skipRadio);

  let drive = await driveFor(active.info);
  let car = createCar(active.track);
  let race = createRace();
  let previous = { x: car.x, z: car.z, yaw: car.yaw };
  const ridePose = createRidePose();
  const jumpMeter = createJumpMeter(), landing = createLanding(sparks), plunge = createPlunge({ smoke, random: Math.random, splash: (volume) => audio.play('splash', volume), veil: hud.setVeil, back: () => { backOnTrack(); active.carVisual.damage.repair(); debris.clear(); if (!finish.over) hud.toast(tooSlowText(UNITS.current), 'bad'); } });
  const groundHeight = (): number => active.roam?.air.y ?? (active.track.relief ? ridePose.height : 0);
  const lampDaylight = (): number => active.openWorld?.daylight() ?? active.sky.lampDay ?? 0;
  let accumulator = 0;
  const countdown = createStartCountdown(hud.countdown, () => audio.play('countdown-beep', MIX.countdownBeep), () => audio.play('countdown-go', MIX.countdownGo));
  let seconds = 0;
  let malibuWeatherTime = seconds;
  let malibuDriveStarted = false;
  let rainTarget: number | null = active.openWorld ? null : 1;
  let rainStrength = active.openWorld ? 0 : 1;
  const storm = createStorm();
  let lastThrottle = 0;
  let throttleHeld = 0;
  let boostHeld = 0;
  let wasBoosting = false;
  let wasOnRoad = true;
  const sfx = createSfxVariator();
  const playVaried = (group: string, pool: readonly ShotSound[], cooldown: number, baseVolume: number): boolean => {
    const shot = sfx.pick(group, pool, seconds, cooldown, baseVolume);
    if (!shot) return false;
    audio.play(shot.sound, shot.volume, shot.rate);
    return true;
  };
  const road = createRoadRace({
    stage, hud, capture: capture !== null, search: window.location.search, drive: () => drive,
    paint: () => selectedPaint,
    bank: (points) => { drift.total += points; hud.driftBanked(); },
    passed: (heavy, intensity) => void playVaried('passby', heavy ? ['passby-3'] : PASSBYS, SFX_PACE.passbyCooldown, 0.25 + 0.35 * intensity),
  });
  road.mount(active);
  const wallScrape = new WallScrape();
  let smokeDebt = 0;
  let nextSmokeWheel = 0;
  let wrongWaySeconds = 0;
  let perfDue = 0;
  let drawnAt = { x: car.x, z: car.z, yaw: car.yaw };

  function mend(): void {
    repairCar(car);
    drive.reset(car);
    plunge.step({ sunk: 0, rescued: false }, car);
    active.carVisual.damage.repair();
    active.carVisual.resetRide?.();
    debris.clear();
    nearbyExhaust.clear();
  }

  function resetVenueState(): void {
    car = createCar(active.track);
    drive.enter(car, 'bridge');
    active.venue.fixtures?.reset();
    active.roam?.spawn(car);
    startWhereAsked(car, active.track, window.location.search);
    finish.reset();
    race = createRace();
    drift = createDriftScore();
    previous = { x: car.x, z: car.z, yaw: car.yaw };
    accumulator = 0;
    playerExhaust.clear();
    wreckSmoke.clear();
    smokeDebt = 0;
    tyreSmoke.clear();
    waterSpray.clear();
    mend();
    road.reset(car, drive.ride);
    camera.setMode('orbit', car);
    for (let i = 0; i < active.carVisual.wheels.length; i++) active.skids.lift(i);
  }

  function enterLobby(): void {
    mode = 'lobby';
    resetVenueState();
    hud.setMode('lobby');
  }

  function startCountdown(): void {
    camera.setMode('chase', car);
    camera.open(window);
    stage.resetShutter();
    if (active.openWorld) { mode = 'racing'; hud.setMode('racing'); return; }
    mode = 'countdown';
    countdown.reset();
    hud.setMode('countdown');
  }

  const advance = (): void => {
    if (venueChange.busy || road.changing || !opened) return;
    if (mode === 'boot' || mode === 'lobby') { audio.unlock(); audio.play('ui-click', MIX.uiClick); startCountdown(); }
  };

  hud.onStart(advance);
  const leaving = {
    click: () => audio.play('ui-click', MIX.uiClick),
    fade: () => new Promise<void>((resolve) => window.setTimeout(resolve, SCENE_FADE_MS)),
    leave(restart: boolean) {
      const ended = !restart || finish.over;
      enterLobby();
      if (restart) startCountdown();
      if (ended) portal.raceEnded();
      camera.snapAfterRespawn(car);
      if (restart) camera.open(window);
    },
  };
  const pause = createRunPause(hud, controls, { mode: () => (finish.over ? 'finished' : mode), restoreCountdown: countdown.restore, ...leaving });
  const finish = createRaceFinish(hud, controls, road, {
    play: (sound, volume) => audio.play(sound, volume),
    crossed() {
      camera.setMode('finish', car);
      return createCoolDown(() => drive.circuit, () => road.others, () => hud.behindVeil(() => { if (finish.over) putBack(); }), () => active.track.length);
    },
    ...leaving,
  });
  hud.onCamera((view) => { hud.setCamera(camera.chooseView(view)); stage.resetShutter(); pause.settleCamera(); });
  const setRain = (next: number | null): void => { rainTarget = next; hud.setWeather(next === null ? null : next === 1); };
  setRain(rainTarget);
  hud.onWeather((wet) => setRain(wet ? 1 : 0));
  hud.onPaint((id) => {
    selectedPaint = id;
    active.carVisual.setPaint?.(id);
    active.cockpit?.setPaint(id);
    active.roam?.setPaint(id);
    writeStorage(PAINT_STORAGE_KEY, id);
    audio.play('ui-hover', MIX.uiHover);
  });
  hud.onHover(() => audio.play('ui-hover', MIX.uiHover));
  const venueChange = createVenueChange({
    current: () => active.info.id,
    async begin() {
      hud.setLoading(true);
      delete document.body.dataset['scene'];
      await new Promise((resolve) => window.setTimeout(resolve, SCENE_FADE_MS));
    },
    async load(id) {
      const info = venueInfo(id);
      await driveFor(info);
      const before = selectedPaint;
      if (readStorage(PAINT_STORAGE_KEY) === null) selectedPaint = paintById(info.paint ?? null).id;
      await session.switchTo(id).catch((error: unknown) => {
        selectedPaint = before;
        throw error;
      });
    },
    async warm() {
      await Promise.all([stage.prepare(active.venue.group), road.ready()]);
    },
    end(landed) {
      hud.setLoading(false);
      document.body.dataset['scene'] = 'shown';
      if (!landed) hud.toast('Could not load the track. Try again.', 'bad');
    },
  });
  hud.onTrack((id) => {
    const match = VENUES.find((venue) => venue.id === id);
    if (!match || (mode !== 'boot' && mode !== 'lobby')) return;
    audio.play('ui-hover', MIX.uiHover);
    void venueChange.to(match.id);
  });
  booted = true;
  resetVenueState();
  if (capture) {
    audio.film(window.location.search);
    mode = 'racing';
    hud.setMode('racing');
    const startMetres = capture === 'drift' ? 0 : captureStartMetres(window.location.search);
    const startKmh = captureStartKmh(window.location.search);
    if (startMetres > 0 || startKmh > 0 || (active.openWorld && capture === 'cruise')) { startAlong(car, active.track, startMetres, window.location.search); drive.enter(car, wayAsked(window.location.search)); launchAt(startKmh); drive.reset(car); previous = { x: car.x, z: car.z, yaw: car.yaw }; road.reset(car, drive.ride); }
    ridePose.reset(drive.ride);
    if (captureCounts(window.location.search)) { camera.update(stage.camera, car, car.x, car.z, car.yaw, 0, active.carVisual.root.position.y); startCountdown(); }
    else camera.setMode('chase', car);
  }
  const endMetres = capture === 'cruise' ? captureEndMetres(window.location.search) : null, captureFrom = car.distance;
  const driftLap = capture === 'drift' ? createDriftLap(active.track) : capture === 'lap' ? createLapDriver(() => drive.circuit, capturePace(window.location.search), () => controls.read(), () => road.others, captureHunts(window.location.search), wayAsked(window.location.search), drive.ways?.sky.track) : null;
  let scripted: CarInput = IDLE_INPUT;

  function launchAt(kmh: number): void {
    const speed = kmh / METRES_PER_SECOND_TO_KMH;
    car.vx = Math.sin(car.yaw) * speed;
    car.vz = Math.cos(car.yaw) * speed;
    car.speed = car.forwardSpeed = speed;
  }

  function backOnTrack(): void {
    active.carVisual.resetRide?.();
    ridePose.reset(drive.ride);
    camera.snapAfterRespawn(car);
    stage.resetShutter();
    wrongWaySeconds = 0;
    previous = { x: car.x, z: car.z, yaw: car.yaw };
  }

  function putBack(): void {
    if (active.roam) active.roam.respawn(car); else { resetToTrack(car, drive.circuit); drive.reset(car); }
    backOnTrack();
  }

  function crash(): void {
    const impact = car.impact;
    const loudness = MIX.impact * clamp(impact / 16, 0.3, 1);
    audio.play(impact > FX.heavyImpact ? 'impact-heavy' : impact > FX.mediumImpact ? 'impact' : 'impact-light', loudness, 0.9 + Math.random() * 0.2);
    camera.shake(clamp(impact / 16, 0.15, 1));
    const wallLanding = car.wallContact && car.impactNx === 0 && car.impactNz === 0;
    const nx = wallLanding ? car.wallNx : car.impactNx;
    const nz = wallLanding ? car.wallNz : car.impactNz;
    const { x, z } = bodyContact(car, nx, nz);
    point.set(x, groundHeight() + FX.impactContactHeight, z);
    burst(sparks, point.x, point.y, point.z, Math.round(clamp(impact * 2, 6, 40)), 4 + impact * 0.4, SCRAPE.colour, car);
    if (impact <= CAR.damageFreeImpact) return;
    if (impact < FX.debrisFromImpact) return;
    const roamGround = groundHeight();
    debris.spawn(point.x, point.y, point.z, -nx, -nz, impact * FX.debrisSpeedShare, Math.round(impact * FX.debrisPerImpactSpeed), active.carVisual.debrisColours, active.roam ? () => roamGround : debrisFloor(drive.circuit, car.trackIndex));
  }

  function simulate(input: CarInput): void {
    previous = { x: car.x, z: car.z, yaw: car.yaw };
    const gearBefore = car.gear;
    ridePose.settle(drive.ride);
    drive.step(car, input, active.track, STEP, ROAD.dryVenues.includes(active.venue.info.id) ? ROAD.circuitWetness : rainStrength, road.fixtures ?? active.venue.fixtures);
    road.step(car, STEP);
    plunge.step(drive.ride, car);
    const jumped = jumpMeter(drive.ride.flight !== null, drive.ride.rescued, car.distance);
    const flown = landing(car, groundHeight(), jumped, STEP), filled = fillsBoost(jumped);
    if (filled) car.boost = 1;
    if (flown !== null && !finish.over) hud.toast(`Jump  ${lengthText(UNITS.current, flown)}${filled ? '  ·  full boost' : ''}`, 'best');

    if (wallScrape.step(car, STEP, FX.impactSoundFrom)) {
      const contact = bodyContact(car, car.wallNx, car.wallNz);
      burst(sparks, contact.x, groundHeight() + FX.impactContactHeight, contact.z, SCRAPE.count, SCRAPE.scatter, SCRAPE.colour, car);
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

    const grounded = !active.roam ? drive.ride.grounded : (!active.roam.air.airborne && active.roam.air.surface !== 'water');
    const driftEvent = finish.over ? null : stepDriftScore(drift, { slip: car.slip, speed: car.speed, onRoad: car.onRoad, grounded, impact: car.impact }, STEP);
    if (driftEvent?.kind === 'start') playVaried('chirp', ['tyre-chirp'], SFX_PACE.chirpCooldown, 0.42);
    if (driftEvent?.kind === 'combo') audio.play('combo-up', 0.6, 0.9 + driftEvent.multiplier * 0.1);
    if (driftEvent?.kind === 'bank' && driftEvent.points > 0) {
      audio.play('score-bank', 0.7);
      hud.driftBanked();
      const cash = !capture ? active.roam?.bankDrift(driftEvent.points) : 0;
      hud.toast((driftEvent.best ? 'Best drift  +' : '+') + driftEvent.points.toLocaleString('en-US') + (cash ? '  ·  +$' + cash.toLocaleString('en-US') : ''), driftEvent.best ? 'best' : 'good');
      if (road.arcadeRun) active.arcade.drift(driftEvent.points, road.arcadeRun);
    }
    if (driftEvent?.kind === 'fail' && driftEvent.lost > 0) {
      audio.play('drift-fail', 0.7);
      hud.driftFailed();
      hud.toast('Drift lost', 'bad');
    }

    const raceEvent = active.roam ? null : stepRace(race, car.distance, active.track.length, STEP);
    if (raceEvent?.kind === 'lap' && !finish.over && road.arcadeRun) active.arcade.lap(raceEvent.seconds, 0, road.arcadeRun);
    finish.step({ car, race, drift, lapMetres: active.track.length }, STEP);
    if (raceEvent?.kind === 'lap' && !finish.over) {
      const repaired = car.damage > 0 || debris.count > 0;
      mend();
      audio.play(raceEvent.best ? 'best-lap' : 'lap-complete', 0.8);
      hud.toast(`${raceEvent.best ? 'Best lap' : 'Lap'}  ${clockText(raceEvent.seconds)}${road.lapNote}${repaired ? '  ·  repaired' : ''}`, raceEvent.best ? 'best' : 'good');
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
    const tyreDemand = active.track.relief && !drive.ride.grounded ? 0 : tyreSmokeDemand(car, input.handbrake, wetness);
    const dirtRate = car.onRoad ? 0 : clamp(car.speed / 20, 0, 1) * VAPOUR.dustRate;
    const push = rearSmoke(tyreDemand, car.speed), smokeRate = (tyreSmoke.ready ? push.rate : tyreDemand * VAPOUR.tyreRate) + dirtRate;
    smokeDebt += smokeRate * dt;
    active.carVisual.wheels.forEach((wheel, i) => {
      active.carVisual.localToWorld(wheel.x, 0.05, wheel.z, point);
      if (mode === 'racing' && ROAD.dryVenues.includes(active.info.id) && active.venue.rainAmount > 0 && wheel.rear && car.onRoad) active.venue.road.wake.contact(point.x, point.z, car.speed);
      const { relief } = drive.circuit, marking = car.onRoad && (!relief || (!relief.passing?.(car.progress) && drive.ride.grounded && ridePose.height < relief.base(car.progress) + FX.skidMaxHeight)) && car.speed > 3 && (sliding > 0.15 || (wheel.rear && (input.handbrake || spinning > 0)));
      if (marking && mode === 'racing') active.skids.mark(i, point.x, point.z, wheel.rear ? Math.max(sliding, 0.5) : sliding * 0.8, relief ? wheelSurface(drive.circuit, car.trackIndex, point.x, point.z) : 0);
      else active.skids.lift(i);
    });
    while (smokeDebt >= 1) {
      smokeDebt -= 1;
      const rubber = car.onRoad, thick = rubber && tyreSmoke.ready, [behind, above] = thick ? TYRE_SMOKE.contact : VAPOUR.tyreContact;
      if (!rearWheelPoint(nextSmokeWheel++, behind, above)) break;
      const trailing = Math.min(dt, smokeDebt / Math.max(1, smokeRate));
      if (thick) {
        tyreSmoke.puff({ x: point.x - car.vx * trailing, y: point.y, z: point.z - car.vz * trailing, vx: car.vx, vz: car.vz, ground: point.y - above, thick: push.thick * lerp(1, VAPOUR.wetOpacityShare, wetness), late: trailing, car: 0 });
        continue;
      }
      smoke.spawn(wheelPuff(point, car, trailing, rubber, wetness));
    }
    wreckSmoke.emit(car, active.carVisual, dt);
    playerExhaust.emit(car, active.carVisual, input.throttle, rain, dt);
    waterSpray.emit({ vx: car.vx, vz: car.vz, wet: car.onRoad && (!active.track.relief || drive.ride.grounded) ? rain : 0, slide: slideShare(car), daylight: lampDaylight() }, active.rearWheels, active.carVisual, dt);
  }

  function cycleQuality(): void {
    const next = nextQualityChoice(hud.quality, QUALITY_TIERS.length);
    hud.setQuality(next);
    hud.toast(`Graphics  ${qualityLabel(next, QUALITY_TIERS.map((tier) => tier.name))}`, 'good');
  }

  function settingKeys(): void {
    if (controls.consume('KeyM') && !soundLocked(window.location.search)) hud.toast(hud.toggleMute().muted ? 'Muted' : 'Sound on', 'good');
    if (controls.consume('KeyG')) cycleQuality();
  }

  function aim(cameraDt: number, dt: number): void {
    camera.cabin = active.cockpit ? active.carVisual.root : null;
    camera.ride = active.track.relief ? drive.ride : null;
    camera.course = active.track.relief ? drive.circuit : null;
    camera.route = active.track.relief ? routeOf(drive, car, drawnAt.x, drawnAt.z) : null;
    camera.groundBank = ridePose.bank;
    if (cameraDt > 0) camera.update(stage.camera, car, drawnAt.x, drawnAt.z, drawnAt.yaw, cameraDt, active.carVisual.root.position.y, active.track.relief ? ridePose.grade : 0);
    active.cockpit?.update({ steer: car.steer, rpm: car.rpm, speedKmh: car.speed * METRES_PER_SECOND_TO_KMH, boost: car.boost, route: camera.route ?? undefined }, dt);
    active.cockpit?.frame(stage.camera.position, active.carVisual.root, camera.boarding);
    stage.rearView.follow(active.cockpit?.root.visible ? active.carVisual.root : null);
    stage.camera.updateMatrixWorld();
  }

  function step(frameMs: number): void {
    const passed = Math.min(frameMs / 1000, 0.1) * camera.pace;
    const held = stage.awake && portal.paused();
    audio.hold(held);
    if (held) {
      controls.discard();
      return;
    }
    if (pause.held) {
      aim(pause.step(passed), passed);
      settingKeys();
      controls.discard();
      audio.frame(PAUSED_SOUND);
      stage.render(0);
      return;
    }
    const dt = passed * alive.pace(passed, opened, mode === 'countdown' || mode === 'racing');
    seconds += dt;
    malibuDriveStarted ||= Boolean(active.openWorld) && mode === 'racing';
    if (malibuDriveStarted) malibuWeatherTime += dt;
    active.openWorld?.activity.step(seconds, dt, car);

    const parked = capture === 'wreck' && seconds > CAPTURE.wreckParkSeconds;
    if (parked) camera.setMode('orbit', car);
    let input: CarInput;
    if (driftLap || finish.over) input = scripted;
    else if (parked) input = { ...IDLE_INPUT, brake: car.forwardSpeed > 0.5 ? 1 : 0 };
    else if (capture === 'cruise') {
      const tangent = sampleAt(drive.circuit, car.trackIndex);
      input = cruiseInput(car.lateral, wrapAngle(car.yaw - Math.atan2(tangent.tx, tangent.tz)));
    } else input = capture ? captureInput(seconds) : controls.read();
    finish.frame(dt);
    const racing = mode === 'racing' && !finish.over;
    if (controls.consume('Enter') && !hud.settingsOpen) advance();
    const escape = controls.consume('Escape'), menu = controls.consume('KeyP');
    if ((escape || menu) && !hud.closeSettings() && pause.pause()) {
      audio.frame(PAUSED_SOUND);
      return;
    }
    settingKeys();
    if (controls.consume('KeyH')) audio.play('horn', 0.7);
    if (controls.consume('KeyV') && racing) { const next = camera.cycleView(); hud.setCamera(next); stage.resetShutter(); hud.toast(`Camera  ${chaseViewLabel(next)}`, 'good'); }
    const tuneKey = controls.consume('KeyQ'), skipKey = controls.consume('KeyE');
    if (!active.rider && (racing || mode === 'countdown')) { if (tuneKey) tuneRadio(); if (skipKey) skipRadio(); }
    if (controls.consume('KeyT')) {
      setRain(active.openWorld ? (rainTarget === null ? 1 : rainTarget === 1 ? 0 : null) : (rainTarget === 1 ? 0 : 1));
      hud.toast(rainTarget === null ? 'Changing weather' : rainTarget === 1 ? 'Rain on' : 'Rain off', 'good');
    }
    if (controls.consume('KeyR') && racing) putBack();

    if (mode === 'countdown' && countdown.step(dt)) {
      mode = 'racing';
      hud.setMode('racing');
    }

    let driving = mode === 'racing' ? input : IDLE_INPUT;
    if (mode === 'racing') {
      accumulator += dt;
      let steps = 0;
      while (accumulator >= STEP && steps < MAX_STEPS_PER_FRAME) {
        if (endMetres !== null && car.distance - captureFrom >= endMetres) { accumulator = 0; break; }
        const self = finish.driver ?? driftLap;
        if (self) driving = scripted = self(car, STEP);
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
    if (active.track.relief) ridePose.pose(active.carVisual.root, drive.circuit, car.trackIndex, drive.ride, car.speed, alpha, dt);
    const beside = sampleAt(drive.circuit, car.trackIndex), route = routeOf(drive, car, x, z, road);
    const towardWall = Math.sin(yaw) * beside.nx + Math.cos(yaw) * beside.nz;
    const wallAhead = active.roam || Math.abs(towardWall) < 0.05 ? Number.POSITIVE_INFINITY : Math.max(0, (drive.circuit.wallOffset - Math.sign(towardWall) * car.lateral) / Math.abs(towardWall));
    active.carVisual.setHatchOpen?.(active.roam?.hatchOpen ?? false);
    active.carVisual.update(car, driving, wallAhead, dt, active.roam?.rideAt(active.carVisual.root, active.carVisual.wheels) ?? (active.track.relief ? ridePose.sample(drive.circuit, car.trackIndex, active.carVisual.root, active.carVisual.wheels, drive.ride) : drive.sampleRide(car.trackIndex, x, z, yaw)));
    active.carVisual.damage.update(dt);
    active.carVisual.root.updateMatrixWorld(true);
    rainStrength = damp(rainStrength, active.openWorld?.weather(malibuWeatherTime, rainTarget) ?? rainTarget ?? 1, 0.6, dt);
    const weather = stepStorm(storm, rainStrength * active.venue.storm, dt);
    const liveRain = clamp(rainStrength * weather.rainScale * active.venue.rainAmount, 0, 1.15);
    active.venue.road.updateRain(liveRain, dt);
    if (weather.thunder) audio.play(Math.random() < 0.5 ? 'thunder-1' : 'thunder-2', 0.38 + Math.random() * 0.3);

    active.sky.follow(x, z, groundHeight());
    const drawn = stage.drawnSize();
    const shelter = active.venue.update({
      x, z, yaw, dt, lap: race.lap, speed: car.speed, trackIndex: route.index, route, viewportWidth: drawn.width, viewportHeight: drawn.height,
      brakeLevel: active.carVisual.brakeLevel ?? 0,
      ...venueDetail(tierAt(governor.level)),
    });
    if (active.venue.jolt) camera.shake(active.venue.jolt);
    const exposedRain = clamp(liveRain, 0, 1) * (1 - shelter);
    const roadMoisture = clamp(liveRain, 0, 1);
    emit(dt, driving, exposedRain, roadMoisture);
    sparks.ground = groundHeight();
    sparks.update(dt);
    debris.update(dt);
    active.carVisual.setEnvironmentLight?.(stage.scene.environmentIntensity);
    const daylight = lampDaylight();
    active.carVisual.setDaylight?.(daylight);
    active.carVisual.setGlintCeiling?.(active.sky.glintCeiling ?? null);
    stage.setCoastalSun(active.sky.coastalSun);
    stage.setDaylight(active.sky.daylight ?? 0);
    stage.setLook(active.sky.look ?? null);
    stage.setExposure(active.sky.exposure + weather.flash * STORM.exposureBoost * (1 - shelter), active.sky.bloomFollowsExposure ?? false);
    stage.setBloomCeiling(active.sky.bloomCeiling ?? null);
    stage.setLensDrops(Math.max(exposedRain, camera.spray), car.speed * (1 - camera.spray));
    const looking = controls.look();
    if (racing) camera.turn(looking.pixelsX, looking.pixelsY);
    camera.lookBack(racing && (looking.back || (!active.rider && looking.backKey)));
    active.cockpit?.setNight(1 - daylight);
    drawnAt = { x, z, yaw };
    aim(dt, dt);
    stage.setExhaustHeat(active.carVisual.root.matrixWorld, active.carVisual.exhausts, drawn.height, car.speed, car.boosting ? 1 : driving.throttle, exposedRain, dt, route.craft?.parts.jet);
    active.sky.update(stage.camera, seconds);
    if (active.vehicleProbe && stage.awake) active.carVisual.setReflectionProbe?.(active.vehicleProbe.update(x, groundHeight(), z, seconds, stage.reflection.strength));
    active.rain.update(stage.camera, seconds, liveRain * (1 - shelter), 1 - daylight);
    const rush = smoothstep(38, CAR.boostTopSpeed, car.speed);
    const lensSpeed = mode === 'racing' && !parked && !active.roam?.inGarage ? car.forwardSpeed : 0;
    stage.setLens(rush, car.boosting, lensSpeed, active.carVisual.root.matrixWorld, dt, active.carVisual.treads, 1 - camera.aside, route.craft?.parts);

    const headingAlong = Math.sin(car.yaw) * beside.tx + Math.cos(car.yaw) * beside.tz;
    wrongWaySeconds = !active.roam && racing && car.forwardSpeed > 4 && headingAlong < -0.45 ? wrongWaySeconds + dt : 0;

    const effectsTier = tierAt(governor.level);
    nearbyExhaust.begin(stage.camera.position.x, stage.camera.position.z, trafficExhaustMetres(effectsTier));
    const exhaust = trafficExhaustMetres(effectsTier) > 0 ? nearbyExhaust.offer : undefined;
    active.roam?.frame(car, x, z, yaw, dt, seconds, stage.camera, driving, exhaust);
    road.frame(car, { racing: mode === 'racing', counting: mode === 'countdown', alpha, seconds, dt, daylight, wet: exposedRain, glint: active.sky.glintCeiling ?? null, exhaust, tyres: tyreSmoke });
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
    smoke.update(dt, active.carVisual.root.matrixWorld);
    tyreSmoke.update(dt, { car: active.carVisual.root.matrixWorld, vx: car.vx, vz: car.vz, daylight, wet: exposedRain, braking: driving.handbrake ? 1 : driving.brake });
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
      place: road.place,
      driftPoints: drift.current,
      driftMultiplier: drift.multiplier,
      driftActive: drift.active,
      total: drift.total,
      bestDrift: drift.best,
      wrongWay: wrongWaySeconds > WRONG_WAY_DELAY_SECONDS,
      courseShare: route.station / active.track.length, route, distance: car.distance, rivals: road.field,
      jumpStation: active.info.id === 'mirage' && headingAlong > 0 && car.forwardSpeed >= 0 && !drive.ride.flight ? car.progress : null,
      laps: finish.laps, ...finish.view,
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
      course: active.track.relief ? { station: route.station, lateral: car.lateral, craft: route.craft, ahead: route.split, air: camera.air, cabin: camera.boarding, pace: camera.pace } : undefined,
      voices: active.venue.voices, eye: stage.camera,
    });

    settlingMs = stage.settling ? settlingMs - frameMs : 0;
    if (settlingMs <= 0 && observeFrame(governor, frameMs)) applyQuality();
    perfDue -= dt;
    if (perfDue <= 0) {
      perfDue = PERF_READOUT_SECONDS;
      hud.perf(governor.fps, `${governor.auto ? 'Auto ' : ''}${tierAt(governor.level).name}`, drawn.width, drawn.height);
    }
    stage.render(dt);
    if (opened) revealScene();
  }

  const loop = createFrameLoop(step, () => showStopped(hudRoot, 'broken'));
  stage.alsoPrime(() => active.vehicleProbe?.prime(stage.reflection.strength));
  await openScene({
    place: loop.place,
    prepare: () => stage.prepare(stage.scene),
    arrived: road.ready,
    passes: () => stage.preparePasses((share) => loading('passes', share)),
    async draw() {
      stage.wake();
      controls.discard();
      loop.start();
      await stage.firstPicture;
      loading('picture', 0.5);
      if (!capture) await fitLevel(governor, stage.pictureMs, applyQuality);
    },
  });
  stage.followUp();
  closeEarly();
  opened = true;
  finishBoot(window, hud, audio, enterLobby, capture !== null);
}

boot().catch((error: unknown) => explainStop(element('#hud', HTMLElement), error));
