export const RIVAL_PACK = {
  metresPerUnit: 1 / 10000,
  wheels: ['front', 'rear'],
} as const;

type Triple = readonly [number, number, number];

export interface RivalPiece {
  readonly name: string;
  readonly part: 'body' | 'front' | 'rear';
  readonly material: string;
}

export interface RivalFinish {
  readonly colour: number;
  readonly metalness: number;
  readonly roughness: number;
  readonly clearcoat?: number;
}

export interface RivalShape {
  readonly pipe: Triple;
  readonly pilot: Triple;
  readonly half: Triple;
  readonly middle: number;
}

export interface RivalNote {
  readonly pieces: readonly RivalPiece[];
  readonly hubs: Readonly<Record<'front' | 'rear', Triple>>;
  readonly shape?: RivalShape;
  readonly finishes?: Readonly<Record<string, RivalFinish>>;
}
