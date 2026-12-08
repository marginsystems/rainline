import { buildDelineators } from '../delineators.ts';
import type { Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => ({ group: buildDelineators(world) });
