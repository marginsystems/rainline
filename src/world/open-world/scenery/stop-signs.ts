import { buildStopSigns } from '../stop-signs.ts';
import type { Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => buildStopSigns(world);
