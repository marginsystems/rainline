import { buildSidewalkFurniture } from '../sidewalk-furniture.ts';
import type { Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => buildSidewalkFurniture(world);
