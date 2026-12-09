import * as THREE from 'three';
import { FLAT_TERRAIN } from '../../sim/body.ts';
import { buildTrack } from '../../sim/track.ts';
import { createNightSky } from '../render/night-sky.ts';
import type { Stage } from '../render/stage.ts';
import { boxes } from './coast/ribbon.ts';
import { buildCircuitBuildings, planCircuitBuildings } from './circuit-buildings.ts';
import { circuitLots } from './circuit-lots.ts';
import { sceneryModels } from './scenery-models.ts';
import { surfaceMaps } from './surfaces.ts';
import { buildScenery } from './scenery.ts';
import { buildSkyline, planSkyline, streetBuildingOccupies } from './skyline.ts';
import { buildTrackMeshes } from './track-mesh.ts';
import { circuitTreeSpots, forestOf } from './trees.ts';
import type { Venue, VenueInfo } from './venue.ts';

export const CITY = {
  rainColour: [0.5, 0.58, 0.75],
  rainAmount: 0.55,
  rainDensity: 0.4,
} as const;

export function buildCityVenue(info: VenueInfo, stage: Stage, initiallyActive = true): Venue {
  const track = buildTrack(info.layout);
  const sky = createNightSky(stage.scene, stage.renderer, initiallyActive);
  const meshes = buildTrackMeshes(track, stage.reflection);
  const scenery = buildScenery(track);
  const skyline = planSkyline(track);
  const lots = circuitLots(skyline.streetBlocks);
  const buildings = planCircuitBuildings(lots.remaining);
  const fronts = buildCircuitBuildings(buildings);
  const slabs = boxes(lots.paving, new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete'), roughness: 0.86, color: 0x858588 }));
  const forest = forestOf(circuitTreeSpots(track).filter((spot) => !streetBuildingOccupies(skyline.streetBlocks, spot.x, spot.z)), 7);
  const group = new THREE.Group();
  group.add(meshes.group, scenery.group, forest.group, buildSkyline({ ...skyline, streetBlocks: buildings.upper }, undefined, 'circuit'), fronts.group, slabs, sceneryModels(lots.placements));
  return {
    info,
    track,
    sky,
    road: meshes.road,
    group,
    overlays: [...meshes.overlays, ...scenery.overlays, ...forest.foliage, ...fronts.overlays],
    rainColour: CITY.rainColour,
    rainAmount: CITY.rainAmount,
    rainDensity: CITY.rainDensity,
    terrain: FLAT_TERRAIN,
    update(view) {
      scenery.update(view.x, view.z);
      forest.update(view.x, view.z, view.treeDetailMetres);
      return 0;
    },
  };
}
