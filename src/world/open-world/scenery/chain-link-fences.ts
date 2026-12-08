import { buildChainLinkFences } from '../chain-link-fences.ts';
import type { Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => {
  const fences = buildChainLinkFences(world);
  return {
    group: fences.group,
    overlays: fences.wires.map((lines) => lines.mesh),
    update(view) {
      for (const lines of fences.wires) lines.setViewport(view.viewportWidth, view.viewportHeight);
      fences.update(view.x, view.z);
    },
  };
};
