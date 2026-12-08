import { buildFacadeStreaks } from '../facade-streaks.ts';
import { overlayPiece, type Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => overlayPiece(buildFacadeStreaks(world));
