import { buildStreetCastings } from '../street-castings.ts';
import type { Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world, hideFromAo }) => {
  const { group, dispose } = buildStreetCastings(world, hideFromAo);
  return { group, overlays: group.children, dispose };
};
