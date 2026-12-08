import { buildBusStops } from '../bus-stops.ts';
import type { Scenery } from '../scenery-piece.ts';

export const scenery: Scenery = ({ world }) => buildBusStops(world);
