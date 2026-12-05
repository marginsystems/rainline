import * as THREE from 'three';
import type { Track } from '../sim/track.ts';
import type { Controls } from './input.ts';
import type { Debris } from './fx/debris.ts';
import type { Particles } from './fx/particles.ts';
import { createRain } from './fx/rain.ts';
import { SkidMarks } from './fx/skid-marks.ts';
import type { Hud } from './hud/hud.ts';
import { createTouchControls } from './hud/touch-controls.ts';
import { createWorldMode, type WorldMode, type WorldModeHooks } from './open-world/world-mode.ts';
import { createArcadeScores, readArcade, type ArcadeScores } from './portal/arcade.ts';
import { UNREFLECTED_LAYER } from './render/reflection.ts';
import type { Sky } from './render/sky.ts';
import type { Stage } from './render/stage.ts';
import { VehicleProbe } from './render/vehicle-probe.ts';
import { CAR_PAINTS, loadCar, type CarVisual } from './world/car-model.ts';
import { buildCityVenue } from './world/city-venue.ts';
import { buildCoastVenue } from './world/coast/venue.ts';
import { buildOpenWorldVenue, type OpenWorldVenue } from './world/open-world/venue.ts';
import { loadRider, type Rider } from './world/rider.ts';
import { loadTrafficView, type TrafficView } from './world/traffic-view.ts';
import { createVenueSwitcher } from './venue-switcher.ts';
export { createVenueSwitcher, type VenueSwitcher } from './venue-switcher.ts';
import { venueAddress, venueInfo, VENUE_STORAGE_KEY, type Venue, type VenueId, type VenueInfo } from './world/venue.ts';

export interface ActiveVenue {
  readonly info: VenueInfo;
  readonly openWorld: OpenWorldVenue | null;
  readonly venue: Venue;
  readonly track: Track;
  readonly sky: Sky;
  readonly rider: Rider | null;
  readonly carVisual: CarVisual;
  readonly rearWheels: readonly CarVisual['wheels'][number][];
  readonly rain: ReturnType<typeof createRain>;
  readonly skids: SkidMarks;
  readonly roam: WorldMode | null;
  readonly vehicleProbe: VehicleProbe | null;
  readonly arcade: ArcadeScores;
  readonly touchElement: HTMLElement;
  trafficView: TrafficView | null;
  dispose(): void;
}

export interface VenueSessionOptions {
  readonly stage: Stage;
  readonly hud: Hud;
  readonly hudRoot: HTMLElement;
  readonly controls: Controls;
  readonly smoke: Particles;
  readonly sparks: Particles;
  readonly debris: Debris;
  readonly captureActive: boolean;
  readonly getPaint: () => string;
  readonly writeStorage: (key: string, value: string) => boolean;
  readonly worldHooks: WorldModeHooks;
  readonly onMounted: (active: ActiveVenue) => void;
}

export interface VenueSession {
  readonly current: ActiveVenue | null;
  switchTo(id: VenueId): Promise<ActiveVenue | null>;
}

interface PreparedVehicle {
  readonly rider: Rider | null;
  readonly carVisual: CarVisual;
}

function disposeScenery(root: THREE.Object3D): void {
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.Points)) return;
    if (child instanceof THREE.InstancedMesh) child.dispose();
    child.geometry.dispose();
    for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
      for (const texture of Object.values(material).filter((value): value is THREE.Texture => value instanceof THREE.Texture)) texture.dispose();
      if (material instanceof THREE.ShaderMaterial) {
        for (const uniform of Object.values(material.uniforms)) {
          if (uniform.value instanceof THREE.Texture) uniform.value.dispose();
        }
      }
      material.dispose();
    }
  });
}

export function createVenueSession(options: VenueSessionOptions): VenueSession {
  const { stage, hud, hudRoot, controls, smoke, sparks, debris, captureActive, getPaint, writeStorage, worldHooks, onMounted } = options;
  const carCache = new Map<'coast' | 'night', Promise<CarVisual>>();
  let riderCache: Promise<Rider> | null = null;
  const trafficCache = new Map<'coast' | 'night', Promise<TrafficView | null>>();

  const loadVehicle = async (id: VenueId): Promise<PreparedVehicle> => {
    if (id === 'beaver') {
      if (!riderCache) {
        riderCache = loadRider();
        void riderCache.catch(() => {
          riderCache = null;
        });
      }
      const rider = await riderCache;
      return { rider, carVisual: rider };
    }
    const envKey: 'coast' | 'night' = id === 'city' ? 'night' : 'coast';
    let cached = carCache.get(envKey);
    if (!cached) {
      cached = loadCar(getPaint(), envKey === 'coast');
      carCache.set(envKey, cached);
      void cached.catch(() => carCache.delete(envKey));
    }
    const carVisual = await cached;
    return { rider: null, carVisual };
  };

  const loadTraffic = (id: VenueId): Promise<TrafficView | null> => {
    const envKey: 'coast' | 'night' = id === 'city' ? 'night' : 'coast';
    let cached = trafficCache.get(envKey);
    if (!cached) {
      cached = loadTrafficView(envKey === 'coast').catch((error: unknown) => {
        console.error(error);
        hud.toast('Could not load the traffic. Reload to try again.', 'bad');
        return null;
      });
      trafficCache.set(envKey, cached);
    }
    return cached;
  };

  const switcher = createVenueSwitcher<ActiveVenue, PreparedVehicle>(
    loadVehicle,
    (id, { rider, carVisual }) => {
      const info = venueInfo(id);
      const paint = getPaint();
      carVisual.damage.repair();
      carVisual.setPaint?.(paint);
      carVisual.root.position.set(0, 0, 0);
      carVisual.root.rotation.set(0, 0, 0);

      const openWorld = info.id === 'world' ? buildOpenWorldVenue(info, stage) : null;
      const venue = openWorld?.venue ?? (info.id === 'city' ? buildCityVenue(info, stage) : buildCoastVenue(info, stage));
      const track = venue.track;
      const sky = venue.sky;
      const rain = createRain(venue.rainColour, venue.rainDensity);
      const skids = new SkidMarks(carVisual.wheels.length);
      rain.object.layers.set(UNREFLECTED_LAYER);
      skids.object.layers.set(UNREFLECTED_LAYER);

      const roam = openWorld ? createWorldMode(openWorld.world, stage.scene, hudRoot, (object) => stage.hideFromAo(object), paint, worldHooks, openWorld.activity) : null;
      const touchElement = createTouchControls(controls, info.id === 'beaver');
      hudRoot.append(touchElement);
      const arcade = createArcadeScores(captureActive ? null : readArcade(window), info.id);

      stage.scene.add(venue.group, carVisual.root, rain.object, skids.object);
      const vehicleProbe = carVisual.setReflectionProbe ? new VehicleProbe(stage.renderer, stage.scene, venue.group, sky.dome) : null;
      for (const overlay of [...venue.overlays, ...carVisual.overlays, skids.object, smoke.object, sparks.object]) stage.hideFromAo(overlay);

      hud.setVenue({
        current: info.id,
        tagline: info.tagline,
        kicks: info.id === 'beaver',
        paints: info.id === 'beaver' ? [] : CAR_PAINTS,
        currentPaint: paint,
      });
      writeStorage(VENUE_STORAGE_KEY, info.id);
      try {
        window.history.replaceState(null, '', venueAddress(window.location.pathname, info.id, window.location.search));
      } catch {
        void 0;
      }

      let alive = true;
      const active: ActiveVenue = {
        info,
        openWorld,
        venue,
        track,
        sky,
        rider,
        carVisual,
        rearWheels: carVisual.wheels.filter((wheel) => wheel.rear),
        rain,
        skids,
        roam,
        vehicleProbe,
        arcade,
        touchElement,
        trafficView: null,
        dispose() {
          alive = false;
          roam?.dispose();
          openWorld?.activity.dispose();
          vehicleProbe?.dispose();
          sky.dispose();
          const removals: THREE.Object3D[] = [venue.group, carVisual.root, rain.object, skids.object];
          if (active.trafficView) removals.push(active.trafficView.group);
          stage.scene.remove(...removals);
          venue.dispose?.();
          disposeScenery(venue.group);
          rain.dispose();
          skids.dispose();
          touchElement.remove();
          stage.clearAoHidden();
          smoke.clear();
          sparks.clear();
          debris.clear();
        },
      };

      if (info.traffic !== 'none' && openWorld === null) {
        void loadTraffic(info.id).then((view) => {
          if (!view || !alive) return;
          stage.scene.add(view.group);
          for (const object of [...view.glass, ...view.overlays]) stage.hideFromAo(object);
          active.trafficView = view;
        });
      }

      return active;
    },
    onMounted,
  );

  return {
    get current() { return switcher.current; },
    switchTo(id) { return switcher.switchTo(id); },
  };
}
