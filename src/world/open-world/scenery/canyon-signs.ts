import { buildCanyonSigns } from '../canyon-signs.ts';
import type { Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => ({ group: buildCanyonSigns(world) });
