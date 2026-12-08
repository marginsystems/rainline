import { buildSandDrift } from '../sand-drift.ts';
import { overlayPiece, type Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => overlayPiece(buildSandDrift(world));
