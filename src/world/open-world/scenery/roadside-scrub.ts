import { buildRoadsideScrub } from '../roadside-scrub.ts';
import type { Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => buildRoadsideScrub(world);
