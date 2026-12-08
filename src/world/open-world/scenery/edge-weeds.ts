import { buildEdgeWeeds } from '../edge-weeds.ts';
import { overlayPiece, type Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => overlayPiece(buildEdgeWeeds(world));
