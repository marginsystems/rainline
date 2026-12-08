import { buildRedCurbs } from '../red-curbs.ts';
import type { Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world, crossings }) => buildRedCurbs(world, crossings);
