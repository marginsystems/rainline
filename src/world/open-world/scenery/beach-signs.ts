import { buildBeachSigns } from '../beach-signs.ts';
import type { Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => buildBeachSigns(world);
