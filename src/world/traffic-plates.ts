import * as THREE from 'three';

type Corner = readonly [x: number, y: number, round?: number];
interface Stroke {
  readonly line: readonly Corner[];
  readonly closed?: boolean;
}
export const PLATES = {
  numbers: [
    'MC 482 LT', 'RL 517 KV', 'BN 936 SA', 'TD 204 HP', 'FA 761 ZR', 'KS 358 MB', 'GV 690 DN', 'PL 125 XE',
    'ZA 843 FC', 'HR 079 TG', 'NE 416 VD', 'DB 582 KL', 'SV 327 AM', 'CT 960 RP', 'LG 734 BX', 'XM 251 NS',
  ],
  sheet: { columns: 2, rows: 8, wide: 512, tall: 128 },
  size: [520, 112],
  letter: { wide: 46, tall: 76, stroke: 10.5, apart: 10.2, group: 35, round: 15, steps: 5 },
  rim: { in: 4.2, wide: 2.6, corner: 9 },
  bolt: { radius: 5.2, ring: 1.1, out: 79.2, ink: 0.55 },
  soft: 0.75,
  turn: 0.9,
  anisotropy: 8,
} as const;

const R = PLATES.letter.round;
const open = (...line: Corner[]): Stroke => ({ line });
const ring = (...line: Corner[]): Stroke => ({ line, closed: true });

const LETTERS: Readonly<Record<string, readonly Stroke[]>> = {
  0: [ring([0, 0, R], [0, 1, R], [1, 1, R], [1, 0, R])],
  1: [open([0.1, 0.78], [0.62, 1], [0.62, 0])],
  2: [open([0, 0.76], [0, 1, R], [1, 1, R], [1, 0.56, 8], [0, 0], [1, 0])],
  3: [open([0, 0.8], [0, 1, R], [1, 1, R], [1, 0.53, 12], [0.36, 0.53]), open([0.36, 0.53], [1, 0.53, 12], [1, 0, R], [0, 0, R], [0, 0.2])],
  4: [open([0.6, 1], [0, 0.26], [1, 0.26]), open([0.76, 0.56], [0.76, 0])],
  5: [open([0.96, 1], [0.05, 1], [0.05, 0.57], [1, 0.57, R], [1, 0, R], [0, 0, R], [0, 0.18])],
  6: [ring([0, 0, R], [0, 0.58, R], [1, 0.58, R], [1, 0, R]), open([0, 0.3], [0, 1, R], [1, 1, R], [1, 0.82])],
  7: [open([0, 1], [1, 1], [0.34, 0])],
  8: [ring([0.05, 0.54, 12], [0.05, 1, R], [0.95, 1, R], [0.95, 0.54, 12]), ring([0, 0, R], [0, 0.54, R], [1, 0.54, R], [1, 0, R])],
  9: [ring([0, 0.42, R], [0, 1, R], [1, 1, R], [1, 0.42, R]), open([1, 0.7], [1, 0, R], [0, 0, R], [0, 0.18])],
  A: [open([0, 0], [0.5, 1], [1, 0]), open([0.17, 0.27], [0.83, 0.27])],
  B: [ring([0, 0.53], [0, 1], [0.93, 1, 13], [0.93, 0.53, 13]), ring([0, 0], [0, 0.53], [1, 0.53, 14], [1, 0, 14])],
  C: [open([1, 0.74], [1, 1, R], [0, 1, R], [0, 0, R], [1, 0, R], [1, 0.26])],
  D: [ring([0, 0], [0, 1], [1, 1, R], [1, 0, R])],
  E: [open([1, 1], [0, 1], [0, 0], [1, 0]), open([0, 0.52], [0.82, 0.52])],
  F: [open([1, 1], [0, 1], [0, 0]), open([0, 0.5], [0.82, 0.5])],
  G: [open([1, 0.76], [1, 1, R], [0, 1, R], [0, 0, R], [1, 0, R], [1, 0.46], [0.56, 0.46])],
  H: [open([0, 0], [0, 1]), open([1, 0], [1, 1]), open([0, 0.52], [1, 0.52])],
  K: [open([0, 0], [0, 1]), open([1, 1], [0.04, 0.4]), open([0.34, 0.6], [1, 0])],
  L: [open([0, 1], [0, 0], [1, 0])],
  M: [open([0, 0], [0, 1], [0.5, 0.38], [1, 1], [1, 0])],
  N: [open([0, 0], [0, 1], [1, 0], [1, 1])],
  P: [open([0, 0], [0, 1], [1, 1, 14], [1, 0.43, 14], [0, 0.43])],
  R: [open([0, 0], [0, 1], [1, 1, 14], [1, 0.45, 14], [0, 0.45]), open([0.46, 0.45], [1, 0])],
  S: [open([1, 0.79], [1, 1, R], [0, 1, R], [0, 0.54, R], [1, 0.5, R], [1, 0, R], [0, 0, R], [0, 0.21])],
  T: [open([0, 1], [1, 1]), open([0.5, 1], [0.5, 0])],
  V: [open([0, 1], [0.5, 0], [1, 1])],
  X: [open([0, 0], [1, 1]), open([0, 1], [1, 0])],
  Z: [open([0, 1], [1, 1], [0, 0], [1, 0])],
};

function traced({ line, closed = false }: Stroke): readonly (readonly [number, number])[] {
  const { wide, tall, stroke, steps } = PLATES.letter, at = ([x, y]: Corner): readonly [number, number] => [stroke / 2 + x * (wide - stroke), stroke / 2 + y * (tall - stroke)], dots: (readonly [number, number])[] = [];
  line.forEach((corner, i) => {
    const [x, y] = at(corner), before = closed || i > 0 ? line.at(i - 1) : undefined, after = closed || i < line.length - 1 ? line[(i + 1) % line.length] : undefined, round = corner[2] ?? 0;
    if (!before || !after || round === 0) {
      dots.push([x, y]);
      return;
    }
    const [ax, ay] = at(before), [bx, by] = at(after), a = Math.hypot(ax - x, ay - y), b = Math.hypot(bx - x, by - y), reach = Math.min(round, a / 2, b / 2);
    for (let k = 0; k <= steps; k++) {
      const t = k / steps, u = 1 - t, from = u * u * reach / a, to = t * t * reach / b;
      dots.push([x + (ax - x) * from + (bx - x) * to, y + (ay - y) * from + (by - y) * to]);
    }
  });
  if (closed && dots[0]) dots.push(dots[0]);
  return dots;
}

export function letterAt(letter: string): (x: number, y: number) => number {
  const { wide, tall, stroke } = PLATES.letter, half = stroke / 2, bars: number[] = [], joints: number[] = [];
  for (const { line, closed = false } of LETTERS[letter] ?? []) {
    const dots = traced({ line, closed }), ways = dots.slice(1).map(([x, y], i) => {
      const [fromX, fromY] = dots[i] ?? [x, y], length = Math.max(1e-6, Math.hypot(x - fromX, y - fromY));
      return { fromX, fromY, x: (x - fromX) / length, y: (y - fromY) / length, length };
    });
    const bend = (i: number): number => {
      const a = ways[i - 1], b = ways[i];
      return a && b ? a.x * b.x + a.y * b.y : 0;
    };
    const past = (i: number): number => {
      if (i === 0 || i === ways.length) return closed ? 0 : half;
      return bend(i) < PLATES.turn ? 0 : PLATES.soft + half * Math.sqrt(Math.max(0, 1 - bend(i)) / (1 + bend(i)));
    };
    ways.forEach(({ fromX, fromY, x, y, length }, i) => {
      bars.push(fromX - x * past(i), fromY - y * past(i), x, y, length + past(i) + past(i + 1));
      if (i === 0 ? closed : bend(i) < PLATES.turn) joints.push(fromX, fromY);
    });
  }
  return (x, y) => {
    let most = -half;
    for (let i = 0; i < bars.length; i += 5) {
      const dx = x - (bars[i] ?? 0), dy = y - (bars[i + 1] ?? 0), alongX = bars[i + 2] ?? 0, alongY = bars[i + 3] ?? 0, on = dx * alongX + dy * alongY;
      most = Math.max(most, Math.min(half - Math.abs(dy * alongX - dx * alongY), on, (bars[i + 4] ?? 0) - on));
    }
    for (let i = 0; i < joints.length; i += 2) most = Math.max(most, half - Math.hypot(x - (joints[i] ?? 0), y - (joints[i + 1] ?? 0)));
    return Math.min(most, x, wide - x, y, tall - y);
  };
}

export function startsOf(number: string): readonly { readonly letter: string; readonly x: number }[] {
  const { wide, apart, group } = PLATES.letter, letters: { letter: string; x: number }[] = [];
  let pen = 0;
  for (const letter of number) {
    if (letter === ' ') pen += group - apart;
    else {
      letters.push({ letter, x: pen });
      pen += wide + apart;
    }
  }
  const shift = (PLATES.size[0] - pen + apart) / 2;
  return letters.map(({ letter, x }) => ({ letter, x: x + shift }));
}

const cover = (inside: number): number => Math.round(Math.min(1, Math.max(0, inside / PLATES.soft + 0.5)) * 255);

function drawn(wide: number, tall: number, ink: (x: number, y: number) => number): Uint8Array<ArrayBuffer> {
  const { sheet, size } = PLATES, pixels = new Uint8Array(wide * tall), stepX = size[0] / sheet.wide, stepY = size[1] / sheet.tall;
  for (let row = 0; row < tall; row++) for (let column = 0; column < wide; column++) pixels[row * wide + column] = ink((column + 0.5) * stepX, (tall - row - 0.5) * stepY);
  return pixels;
}

function blank([x, y]: readonly [number, number]): number {
  const { size: [wide, tall], rim, bolt, letter, soft } = PLATES, fromX = Math.min(x, wide - x), fromY = Math.min(y, tall - y), cornerX = rim.corner - fromX, cornerY = rim.corner - fromY;
  const inside = cornerX > 0 && cornerY > 0 ? rim.corner - Math.hypot(cornerX, cornerY) : Math.min(fromX, fromY), apart = Math.abs(Math.abs(x - wide / 2) - bolt.out - letter.group / 2);
  const round = apart < bolt.radius + soft * 2 ? cover(bolt.ring / 2 - Math.abs(Math.hypot(apart, y - tall / 2) - bolt.radius)) * bolt.ink : 0;
  return Math.max(cover(rim.wide / 2 - Math.abs(inside - rim.in - rim.wide / 2)), round);
}

export function plateSheet(): { readonly data: Uint8Array<ArrayBuffer>; readonly wide: number; readonly tall: number } {
  const { sheet, size, letter: { wide, tall }, numbers } = PLATES, across = sheet.columns * sheet.wide, down = sheet.rows * sheet.tall, data = new Uint8Array(across * down);
  const plain = drawn(sheet.wide, sheet.tall, (x, y) => blank([x, y])), tileWide = Math.ceil(wide * sheet.wide / size[0]), tileTall = Math.ceil(tall * sheet.tall / size[1]), above = Math.round((sheet.tall - tileTall) / 2), tiles = new Map<string, Uint8Array>();
  const tileOf = (letter: string): Uint8Array => {
    const inside = letterAt(letter), tile = tiles.get(letter) ?? drawn(tileWide, tileTall, (x, y) => cover(inside(x, y)));
    tiles.set(letter, tile);
    return tile;
  };
  numbers.forEach((number, cell) => {
    const left = cell % sheet.columns * sheet.wide, top = Math.floor(cell / sheet.columns) * sheet.tall;
    for (let row = 0; row < sheet.tall; row++) data.set(plain.subarray(row * sheet.wide, (row + 1) * sheet.wide), (top + row) * across + left);
    for (const { letter, x } of startsOf(number)) {
      const tile = tileOf(letter), start = left + Math.round(x * sheet.wide / size[0]);
      for (let row = 0; row < tileTall; row++) data.set(tile.subarray(row * tileWide, (row + 1) * tileWide), (top + above + row) * across + start);
    }
  });
  return { data, wide: across, tall: down };
}

export function plateTexture(): THREE.DataTexture {
  const { data, wide, tall } = plateSheet(), texture = new THREE.DataTexture(data, wide, tall, THREE.RedFormat, THREE.UnsignedByteType);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = PLATES.anisotropy;
  texture.needsUpdate = true;
  return texture;
}

let shared: THREE.DataTexture | null = null;

export function sharedPlates(): THREE.DataTexture {
  shared ??= plateTexture();
  return shared;
}
