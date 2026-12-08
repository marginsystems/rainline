import { buildFoundationStrips } from '../foundation-strips.ts';
import { overlayPiece, type Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => overlayPiece(buildFoundationStrips(world));
