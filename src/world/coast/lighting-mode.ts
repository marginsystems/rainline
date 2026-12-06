export type CoastLightingMode = 'live' | 'sky' | 'fixed';

export function coastLightingMode(params: URLSearchParams): CoastLightingMode | null {
  switch (params.get('bake')) {
    case '0': return 'live';
    case '1': return 'sky';
    case 'fixed': return 'fixed';
    default: return null;
  }
}
