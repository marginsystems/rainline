import { buildGutterDebris } from '../gutter-debris.ts';
import { overlayPiece, type Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => overlayPiece(buildGutterDebris(world));
