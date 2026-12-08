import { buildLifeguardTowers } from '../lifeguard-towers.ts';
import type { Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => buildLifeguardTowers(world);
