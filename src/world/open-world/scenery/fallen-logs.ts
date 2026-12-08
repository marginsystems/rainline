import { buildFallenLogs } from '../fallen-logs.ts';
import type { Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => buildFallenLogs(world);
