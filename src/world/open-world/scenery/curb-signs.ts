import { buildCurbSigns } from '../curb-signs.ts';
import type { Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => buildCurbSigns(world);
