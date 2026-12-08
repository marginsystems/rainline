import type { QualityTier } from '../render/quality.ts';
import { grassDensity } from '../render/quality/grass-density.ts';
import { hillCrownReach } from '../render/quality/hill-crown-reach.ts';
import { hillOakMetres } from '../render/quality/hill-oak-metres.ts';
import { townDetailMetres } from '../render/quality/town-detail-metres.ts';
import { treeDetailMetres } from '../render/quality/tree-detail-metres.ts';
import type { VenueView } from './venue.ts';

export type VenueDetail = Required<Pick<VenueView, 'treeDetailMetres' | 'hillOakMetres' | 'hillCrownReach' | 'townDetailMetres' | 'grassDensity'>>;

export function venueDetail(tier: QualityTier): VenueDetail {
  return {
    treeDetailMetres: treeDetailMetres(tier),
    hillOakMetres: hillOakMetres(tier),
    hillCrownReach: hillCrownReach(tier),
    townDetailMetres: townDetailMetres(tier),
    grassDensity: grassDensity(tier),
  };
}
