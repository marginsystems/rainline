import * as THREE from 'three';
import { buildTrack, locate } from '../../../sim/track.ts';
import { createOvercastSky, OVERCAST } from '../../render/overcast-sky.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import type { Stage } from '../../render/stage.ts';
import type { Venue, VenueInfo } from '../venue.ts';
import { coastLightingMode } from './lighting-mode.ts';
import { BRIDGE, buildBridge } from './bridge.ts';
import { coastTerrain } from './ground.ts';
import { buildCoastLand, LAND } from './land.ts';
import { buildStreetLamps, type LampSpot } from './lamps.ts';
import { shelterAt, shoreHeight, spansOf, stations } from './plan.ts';
import { buildGuardrails, buildHighwayRoad } from './road.ts';
import { buildCoastRocks, buildShoulderMarkers } from './roadside.ts';
import { thinLines } from './thin-line.ts';
import { buildTunnels } from './tunnel.ts';

export const COAST_LOOK = {
  rainColour: [0.78, 0.81, 0.85],
  coastLampEveryMetres: 92,
  coastLampBeyondWall: 1.2,
  bridgeLampEveryMetres: 70,
  bridgeLampAt: 11.3,
} as const;

export function buildCoastVenue(info: VenueInfo, stage: Stage, initiallyActive = true): Venue {
  const track = buildTrack(info.layout);
  const spans = spansOf(track);
  const coast = spans.find((span) => span.section === 'coast');
  const bridge = spans.find((span) => span.section === 'bridge');
  if (!coast || !bridge) throw new Error('the coast highway needs a coast and a bridge');
  const params = new URLSearchParams(window.location.search);
  const mode = coastLightingMode(params);
  const sweep = mode === 'sky' && params.get('sun') === 'sweep';
  const sky = createOvercastSky(stage.scene, stage.renderer, initiallyActive, sweep);
  const highway = buildHighwayRoad(track, stage.reflection);
  const land = buildCoastLand(track, coast, mode !== null && params.get('trees') === 'fir');
  const rocks = buildCoastRocks(track, coast);
  const tunnels = buildTunnels(track, spans.filter((span) => span.section === 'tunnel'), mode !== null);
  const span = buildBridge(track, bridge);

  const lampSpots: LampSpot[] = [];
  for (const index of stations(track, coast, COAST_LOOK.coastLampEveryMetres, 43)) {
    lampSpots.push({ index, lateral: -(track.wallOffset + COAST_LOOK.coastLampBeyondWall), base: shoreHeight(COAST_LOOK.coastLampBeyondWall) });
  }
  stations(track, bridge, COAST_LOOK.bridgeLampEveryMetres, 30).forEach((index, i) => {
    lampSpots.push({ index, lateral: (i % 2 === 0 ? -1 : 1) * COAST_LOOK.bridgeLampAt, base: BRIDGE.kerbHeight });
  });
  const lamps = buildStreetLamps(track, lampSpots);

  const wires = thinLines(land.wires, LAND.wireColour);
  const steel = thinLines(span.lines, BRIDGE.lineColour);
  for (const lines of [wires, steel]) lines.mesh.layers.set(UNREFLECTED_LAYER);

  const group = new THREE.Group();
  group.add(highway.group, buildGuardrails(track, [coast]), land.group, rocks.group, buildShoulderMarkers(track, coast), tunnels.group, span.group, lamps.group, wires.mesh, steel.mesh);

  const bakeSky = { value: 1 };
  if (mode) {
    void import('./tunnel-cut.ts').then(({ loadTunnelCut }) => loadTunnelCut()).then(async (cut) => {
      group.add(cut);
      tunnels.originalMouth.visible = false;
      for (const part of cut.children) if (part.layers.isEnabled(UNREFLECTED_LAYER)) stage.hideFromAo(part);
      if (mode !== 'live') {
        const { applyCoastBake } = await import('./baked-lighting.ts');
        await applyCoastBake(group, mode, bakeSky);
      }
    }).catch((error: unknown) => console.error('Could not load coast lighting trial.', error));
  }

  return {
    info,
    track,
    sky,
    road: highway.road,
    group,
    overlays: [...highway.overlays, ...land.forest.foliage, ...land.overlays, ...lamps.overlays, wires.mesh, steel.mesh],
    rainColour: COAST_LOOK.rainColour,
    rainAmount: 1,
    rainDensity: 1,
    terrain: coastTerrain(track),
    update(view) {
      const { progress } = locate(track, view.x, view.z, view.trackIndex);
      const shelter = shelterAt(track, spans, progress / track.spacing);
      sky.setShelter(shelter);
      bakeSky.value = 1 - (1 - OVERCAST.shelteredLight) * shelter;
      tunnels.follow(view.x, view.z, view.yaw, shelter);
      land.forest.update(view.x, view.z, view.treeDetailMetres);
      rocks.update(view.x, view.z, view.treeDetailMetres);
      wires.setViewport(view.viewportWidth, view.viewportHeight);
      steel.setViewport(view.viewportWidth, view.viewportHeight);
      return shelter;
    },
  };
}
