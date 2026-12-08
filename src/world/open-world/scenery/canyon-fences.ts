import * as THREE from 'three';
import { UNREFLECTED_LAYER } from '../../../render/reflection.ts';
import { thinLines } from '../../coast/thin-line.ts';
import { buildCanyonFences, CANYON_FENCES } from '../canyon-fences.ts';
import type { Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => {
  const fences = buildCanyonFences(world);
  const wires = thinLines(fences.wires, CANYON_FENCES.wireColour);
  wires.mesh.layers.set(UNREFLECTED_LAYER);
  return {
    group: new THREE.Group().add(fences.group, wires.mesh),
    overlays: [wires.mesh],
    update(view) {
      wires.setViewport(view.viewportWidth, view.viewportHeight);
    },
  };
};
