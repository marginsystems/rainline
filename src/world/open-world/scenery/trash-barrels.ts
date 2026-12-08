import { buildTrashBarrels } from '../trash-barrels.ts';
import type { Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => buildTrashBarrels(world);
