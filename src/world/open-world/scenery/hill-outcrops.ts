import { buildHillOutcrops } from '../hill-outcrops.ts';
import type { Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => ({ group: buildHillOutcrops(world) });
