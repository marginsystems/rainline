import { buildTownPoles } from '../town-utility-poles.ts';
import type { Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => {
  const poles = buildTownPoles(world);
  return {
    group: poles.group,
    overlays: [poles.wires.mesh],
    update(view) {
      poles.wires.setViewport(view.viewportWidth, view.viewportHeight);
    },
  };
};
