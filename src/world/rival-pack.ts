export const RIVAL_PACK = {
  file: 'models/rival.bin',
  metresPerUnit: 1 / 10000,
  wheels: ['front', 'rear'],
} as const;

export interface RivalPiece {
  readonly name: string;
  readonly part: 'body' | 'front' | 'rear';
  readonly material: string;
}

export interface RivalNote {
  readonly pieces: readonly RivalPiece[];
  readonly hubs: Readonly<Record<'front' | 'rear', readonly [number, number, number]>>;
}
