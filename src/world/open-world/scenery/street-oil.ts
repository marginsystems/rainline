import { buildStreetOil } from '../street-oil.ts';
import { overlayPiece, type Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => overlayPiece(buildStreetOil(world));
