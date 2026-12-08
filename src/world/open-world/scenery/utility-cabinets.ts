import { buildUtilityCabinets } from '../utility-cabinets.ts';
import type { Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => buildUtilityCabinets(world);
