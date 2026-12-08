import { buildCanyonRocks } from '../canyon-rocks.ts';
import type { Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => buildCanyonRocks(world);
