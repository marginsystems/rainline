import { buildVolleyballCourts } from '../volleyball-courts.ts';
import type { Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => buildVolleyballCourts(world);
