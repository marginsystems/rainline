import { buildUtilityPoles } from '../utility-poles.ts';
import type { Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => {
  const poles = buildUtilityPoles(world);
  return {
    group: poles.group,
    overlays: [poles.lines.mesh],
    update: (view) => poles.lines.setViewport(view.viewportWidth, view.viewportHeight),
  };
};
