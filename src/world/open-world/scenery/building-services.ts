import { buildBuildingServices } from '../building-services.ts';
import type { Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => {
  const services = buildBuildingServices(world);
  return {
    group: services.group,
    overlays: services.overlays,
    update(view) {
      services.update(view.x, view.z);
    },
  };
};
