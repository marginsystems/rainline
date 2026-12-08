import { buildDriftwood } from '../driftwood.ts';
import type { Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => buildDriftwood(world);
