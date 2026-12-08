import { overlayPiece, type Scenery } from '../scenery-piece.ts';
import { buildTyreTracks } from '../tyre-tracks.ts';

export const scenery: Scenery = ({ world }) => overlayPiece(buildTyreTracks(world));
