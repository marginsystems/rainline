import * as THREE from 'three';
import type { Crossing } from '../../../sim/world/town.ts';
import type { World } from '../../../sim/world/world.ts';
import type { VenueView } from '../venue.ts';

export interface SceneryContext {
  readonly world: World;
  readonly crossings: readonly Crossing[];
  hideFromAo(object: THREE.Object3D): void;
}

export interface SceneryPiece {
  readonly group: THREE.Object3D;
  readonly overlays?: readonly THREE.Object3D[];
  update?(view: VenueView): void;
  dispose?(): void;
}

export type Scenery = (context: SceneryContext) => SceneryPiece;

export interface SceneryModule {
  readonly scenery: Scenery;
}

export function overlayPiece(object: THREE.Object3D): SceneryPiece {
  return { group: object, overlays: [object] };
}

export function buildScenery(sceneries: readonly Scenery[], context: SceneryContext): SceneryPiece {
  const pieces = sceneries.map((scenery) => scenery(context));
  return {
    group: new THREE.Group().add(...pieces.map((piece) => piece.group)),
    overlays: pieces.flatMap((piece) => piece.overlays ?? []),
    update(view) {
      for (const piece of pieces) piece.update?.(view);
    },
    dispose() {
      for (const piece of pieces) piece.dispose?.();
    },
  };
}
