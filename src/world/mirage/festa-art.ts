import type * as THREE from 'three';
import { between, seededRandom, type Random } from '../random.ts';
import { paintedTexture } from './signs.ts';

export type Pen = CanvasRenderingContext2D;
export type Cell = readonly [left: number, top: number, wide: number, tall: number];

export const LAUNCH_PAINT = { brick: '#a5402b', cream: '#e8d9b8', teal: '#2c6a68', ochre: '#d0913c', green: '#2f5540', soot: '#33291f', wood: '#8b7b67', bare: '#6d5e4d' } as const;

const { brick, cream, teal, ochre, green, soot, wood, bare } = LAUNCH_PAINT, FACE = 'Georgia, "Times New Roman", serif';

export const CLOTH_SHEET = {
  size: [2048, 1024],
  start: [0, 0, 2048, 150],
  town: [1040, 170, 1000, 124],
  banners: [[0, 160, 250, 856], [258, 160, 250, 856], [516, 160, 250, 856], [774, 160, 250, 856]],
  flags: [[1040, 310, 330, 220], [1380, 310, 330, 220], [1720, 310, 320, 220]],
  swatches: [[1040, 560, 120, 120], [1170, 560, 120, 120], [1300, 560, 120, 120], [1430, 560, 120, 120]],
  arrivo: [1040, 696, 1000, 157],
  chequers: [4, 5],
  stains: 900,
  between: '#a08058',
} as const;

export const BOARD_SHEET = {
  size: [2048, 1440],
  board: [0, 0, 2048, 732],
  timber: [0, 744, 2048, 144],
  posters: [[0, 900, 384, 536], [392, 900, 384, 536], [784, 900, 384, 536], [1176, 900, 384, 536]],
  planks: 20,
  studs: [0.05, 0.275, 0.5, 0.725, 0.95],
} as const;

export interface PaintedRocket {
  readonly x: number;
  readonly y: number;
  readonly tall: number;
  readonly turn: number;
  readonly body: string;
  readonly window: string;
  readonly flame: string;
}

export function paintRocket(pen: Pen, { x, y, tall, turn, body, window, flame }: PaintedRocket): void {
  const nose = -tall * 0.5, tail = tall * 0.2, half = tall * 0.105;
  pen.save();
  pen.translate(x, y);
  pen.rotate(turn);
  pen.fillStyle = flame;
  for (const [lean, long] of [[-0.052, 0.22], [0, 0.3], [0.052, 0.22]] as const) {
    pen.beginPath();
    pen.moveTo(tall * (lean - 0.02), tail + tall * 0.02);
    pen.lineTo(tall * (lean + 0.02), tail + tall * 0.02);
    pen.lineTo(tall * lean, tail + tall * long);
    pen.fill();
  }
  pen.fillStyle = body;
  pen.beginPath();
  pen.moveTo(0, nose);
  pen.bezierCurveTo(half * 1.5, nose * 0.55, half * 1.35, tail * 0.3, half * 0.7, tail);
  pen.lineTo(-half * 0.7, tail);
  pen.bezierCurveTo(-half * 1.35, tail * 0.3, -half * 1.5, nose * 0.55, 0, nose);
  pen.fill();
  for (const side of [-1, 1]) {
    pen.beginPath();
    pen.moveTo(side * half * 1.02, -tall * 0.02);
    pen.quadraticCurveTo(side * half * 2.5, tail * 0.5, side * half * 2.3, tail + tall * 0.12);
    pen.lineTo(side * half * 0.72, tail * 0.86);
    pen.fill();
  }
  pen.fillStyle = window;
  pen.beginPath();
  pen.arc(0, -tall * 0.17, half * 0.42, 0, Math.PI * 2);
  pen.fill();
  pen.fillRect(-half * 0.86, tail * 0.42, half * 1.72, tall * 0.018);
  pen.restore();
}

interface Lettering {
  readonly x: number;
  readonly y: number;
  readonly room: number;
  readonly size: number;
  readonly ink: string;
  readonly turn?: number;
}

function letters(pen: Pen, text: string, { x, y, room, size, ink, turn = 0 }: Lettering): void {
  pen.save();
  pen.translate(x, y);
  pen.rotate(turn);
  pen.fillStyle = ink;
  pen.font = `italic 900 ${size}px ${FACE}`;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.scale(Math.min(1.2, room / Math.max(1, pen.measureText(text).width)), 1);
  pen.fillText(text, 0, size * 0.04);
  pen.restore();
}

function disc(pen: Pen, x: number, y: number, size: number, ink: string): void {
  pen.fillStyle = ink;
  pen.beginPath();
  pen.arc(x, y, size, 0, Math.PI * 2);
  pen.fill();
}

function rays(pen: Pen, x: number, y: number, reach: number, count: number, ink: string): void {
  pen.fillStyle = ink;
  for (let i = 0; i < count; i++) {
    const from = i / count * Math.PI * 2, to = (i + 0.5) / count * Math.PI * 2;
    pen.beginPath();
    pen.moveTo(x, y);
    pen.lineTo(x + Math.cos(from) * reach, y + Math.sin(from) * reach);
    pen.lineTo(x + Math.cos(to) * reach, y + Math.sin(to) * reach);
    pen.fill();
  }
}

function waves(pen: Pen, [left, top, wide, tall]: Cell, ink: string, rows: number): void {
  pen.strokeStyle = ink;
  pen.lineWidth = tall / rows * 0.34;
  for (let row = 0; row < rows; row++) {
    pen.beginPath();
    for (let i = 0; i <= 40; i++) pen.lineTo(left + i / 40 * wide, top + (row + 0.5) / rows * tall + Math.sin(i / 40 * Math.PI * 5 + row * 1.6) * tall / rows * 0.2);
    pen.stroke();
  }
}

function inside(pen: Pen, [left, top, wide, tall]: Cell, ground: string, paint?: () => void): void {
  pen.save();
  pen.beginPath();
  pen.rect(left, top, wide, tall);
  pen.clip();
  pen.fillStyle = ground;
  pen.fillRect(left, top, wide, tall);
  paint?.();
  pen.restore();
}

function blot(pen: Pen, x: number, y: number, wide: number, tall: number, turn = 0): void {
  pen.beginPath();
  pen.ellipse(x, y, wide, tall, turn, 0, Math.PI * 2);
  pen.fill();
}

const LOOKS = [{ ground: brick, ink: cream, mark: ochre, word: 'AURORA', foot: 'LANCIO' }, { ground: cream, ink: brick, mark: teal, word: 'AURORA', foot: '' }, { ground: teal, ink: cream, mark: ochre, word: 'STASERA', foot: 'SI PARTE' }, { ground: ochre, ink: soot, mark: brick, word: 'AURORA', foot: 'LANCIO' }] as const;

function banner(pen: Pen, cell: Cell, index: number): void {
  const [left, top, wide, tall] = cell, middle = left + wide / 2, { ground, ink, mark, word, foot } = LOOKS[index % LOOKS.length] ?? LOOKS[0];
  inside(pen, cell, ground, () => {
    pen.strokeStyle = ink;
    pen.lineWidth = 7;
    pen.strokeRect(left + 17, top + 17, wide - 34, tall - 34);
    if (foot === '') {
      rays(pen, middle, top + 178, 96, 14, ochre);
      waves(pen, [left + 24, top + tall - 112, wide - 48, 84], mark, 3);
    }
    disc(pen, middle, top + (foot === '' ? 178 : 158), foot === '' ? 58 : 92, foot === '' ? ochre : mark);
    paintRocket(pen, { x: middle, y: top + 186, tall: 256, turn: 0.28, body: ink, window: ground, flame: foot === '' ? brick : cream });
    letters(pen, word, { x: middle, y: top + tall * 0.61, room: tall * 0.48, size: 158, ink, turn: -Math.PI / 2 });
    if (foot !== '') letters(pen, foot, { x: middle, y: top + tall - 62, room: wide - 78, size: 54, ink });
  });
}

function flag(pen: Pen, cell: Cell, index: number): void {
  const [left, top, wide, tall] = cell, striped = index === 0;
  inside(pen, cell, striped ? cream : index === 1 ? brick : green, () => {
    if (striped) {
      pen.fillStyle = brick;
      pen.fillRect(left, top, wide * 0.3, tall);
      pen.fillStyle = teal;
      pen.fillRect(left + wide * 0.7, top, wide * 0.3, tall);
    }
    paintRocket(pen, { x: left + wide / 2, y: top + tall * 0.47, tall: tall * 0.84, turn: striped ? 0 : 0.5, body: striped ? brick : cream, window: striped ? cream : ochre, flame: ochre });
  });
}

function wearCloth(pen: Pen, random: Random): void {
  const [width, height] = CLOTH_SHEET.size;
  for (let i = 0; i < CLOTH_SHEET.stains; i++) {
    const size = 4 + random() ** 3 * 70;
    pen.globalAlpha = 0.025 + random() * 0.06;
    pen.fillStyle = random() < 0.62 ? '#efe2c6' : '#4a3a2a';
    blot(pen, random() * width, random() * height, size * between(random, 0.5, 1.4), size * between(random, 0.4, 1.8), random() * 3);
  }
  pen.globalAlpha = 0.05;
  pen.fillStyle = '#2b2118';
  for (let y = 0; y < height; y += 3) pen.fillRect(0, y, width, 1);
  for (let x = 0; x < width; x += 3) pen.fillRect(x, 0, 1, height);
  pen.globalAlpha = 1;
}

function paintArrivo(pen: Pen, cell: Cell): void {
  const [left, top, wide, tall] = cell, [rows, columns] = CLOTH_SHEET.chequers, square = tall / rows, block = columns * square;
  inside(pen, cell, '#eee4cd', () => {
    pen.fillStyle = soot;
    for (const from of [left, left + wide - block]) for (let i = 0; i < rows * columns; i++) {
      const column = i % columns, row = Math.floor(i / columns);
      if ((column + row) % 2 === 0) pen.fillRect(from + column * square, top + row * square, square, square);
    }
    letters(pen, 'ARRIVO', { x: left + wide / 2, y: top + tall * 0.51, room: wide - block * 2 - 44, size: 148, ink: brick });
  });
}

export function paintCloth(pen: Pen): void {
  const { start, town, banners, flags, swatches, arrivo } = CLOTH_SHEET, middle = start[1] + start[3] / 2, wide = start[2];
  pen.fillStyle = CLOTH_SHEET.between;
  pen.fillRect(0, 0, ...CLOTH_SHEET.size);
  inside(pen, start, cream, () => {
    pen.fillStyle = brick;
    pen.fillRect(start[0], start[1], wide, 15);
    pen.fillRect(start[0], start[1] + start[3] - 15, wide, 15);
    for (const x of [176, wide - 176]) paintRocket(pen, { x: x - 14, y: middle, tall: 168, turn: 1.2, body: brick, window: cream, flame: ochre });
    letters(pen, 'AURORA', { x: wide * 0.31, y: middle, room: 560, size: 118, ink: brick });
    letters(pen, 'STASERA IL LANCIO', { x: wide * 0.67, y: middle, room: 760, size: 84, ink: teal });
  });
  inside(pen, town, brick, () => letters(pen, 'VIVA AURORA', { x: town[0] + town[2] / 2, y: town[1] + town[3] / 2, room: town[2] - 120, size: 92, ink: cream }));
  banners.forEach((cell, i) => banner(pen, cell, i));
  flags.forEach((cell, i) => flag(pen, cell, i));
  swatches.forEach((cell, i) => inside(pen, cell, [brick, cream, teal, ochre][i] ?? cream));
  paintArrivo(pen, arrivo);
  wearCloth(pen, seededRandom(617));
}

function grain(pen: Pen, [left, top, wide, tall]: Cell, random: Random, lines: number, inks: readonly string[], strength: readonly [number, number], thick: readonly [number, number]): void {
  for (let i = 0; i < lines; i++) {
    const long = wide * between(random, 0.012, 0.16) * (0.4 + random());
    pen.globalAlpha = between(random, strength[0], strength[1]);
    pen.fillStyle = inks[Math.floor(random() * inks.length)] ?? wood;
    blot(pen, left + random() * wide, top + random() * tall, long, between(random, thick[0], thick[1]), (random() - 0.5) * 0.012);
  }
  pen.globalAlpha = 1;
}

function paintBoard(pen: Pen, random: Random): void {
  const { board, planks, studs } = BOARD_SHEET, [left, top, wide, tall] = board, row = tall / planks;
  inside(pen, board, cream, () => {
    rays(pen, 430, 640, 2300, 26, '#dcbb78');
    disc(pen, 430, 420, 262, ochre);
    disc(pen, 430, 420, 224, '#dba650');
    for (let i = 0; i < 26; i++) disc(pen, between(random, -40, 780), tall - 20 + between(random, -46, 60), between(random, 50, 118), i % 3 === 0 ? '#efe4ca' : '#e4d3ad');
    paintRocket(pen, { x: 444, y: 322, tall: 640, turn: 0.42, body: brick, window: cream, flame: '#f8eed6' });
    letters(pen, 'LANCIO', { x: 1348, y: 276, room: 1180, size: 372, ink: soot });
    letters(pen, 'LANCIO', { x: 1337, y: 265, room: 1180, size: 372, ink: brick });
    pen.fillStyle = teal;
    pen.fillRect(770, 508, 1200, 134);
    letters(pen, 'AURORA  ·  STASERA', { x: 1370, y: 575, room: 1080, size: 102, ink: cream });
    pen.strokeStyle = teal;
    pen.lineWidth = 15;
    pen.strokeRect(left + 21, top + 21, wide - 42, tall - 42);
    for (let i = 0; i < planks; i++) {
      const strip: Cell = [left, top + i * row, wide, row];
      pen.globalAlpha = random() * 0.13;
      pen.fillStyle = random() < 0.5 ? '#fff4dc' : '#2a2017';
      pen.fillRect(...strip);
      grain(pen, strip, random, 34, [wood, bare, '#a08f78'], [0.1, 0.42], [0.6, 1.9]);
      for (const edge of [0, row]) grain(pen, [left, top + i * row + edge - 3, wide, 6], random, 7, [wood, bare], [0.34, 0.8], [1, 3.6]);
      pen.globalAlpha = 0.42;
      pen.fillStyle = '#1d1510';
      pen.fillRect(left, top + i * row, wide, 2);
      for (const stud of studs) for (const share of [0.28, 0.72]) {
        const x = left + stud * wide + between(random, -5, 5), y = top + (i + share) * row;
        pen.globalAlpha = between(random, 0.06, 0.2);
        pen.fillStyle = '#6e3a1c';
        pen.fillRect(x - 2.5, y, 5, between(random, 14, 90));
        pen.globalAlpha = 0.85;
        disc(pen, x, y, 2.8, '#38261a');
      }
    }
    for (let i = 0; i < 150; i++) {
      pen.globalAlpha = between(random, 0.03, 0.09);
      pen.fillStyle = random() < 0.4 ? '#f7ead0' : '#2f241a';
      pen.fillRect(left + random() * wide, top + random() * tall * 0.7, between(random, 2, 26), between(random, 60, 420));
    }
    pen.globalAlpha = 1;
  });
}

const POSTERS = [
  { sky: ['#1f4f57', teal, '#5c8a7c'], sun: ochre, sea: '#1b3f45', body: cream, flame: ochre, band: brick, head: 'AURORA', foot: 'STASERA IL LANCIO' },
  { sky: [cream, '#e9d6ac', '#e2c68c'], sun: '#cf8f35', sea: teal, body: brick, flame: soot, band: teal, head: 'LANCIO', foot: 'SI PARTE STASERA' },
  { sky: [brick, '#b4543a', '#c97a49'], sun: cream, sea: '#7c2f22', body: soot, flame: cream, band: soot, head: 'VIVA AURORA', foot: 'STASERA SUL GOLFO' },
] as const;

function poster(pen: Pen, cell: Cell, index: number, random: Random): void {
  const [left, top, wide, tall] = cell, middle = left + wide / 2, look = POSTERS[index], edge = 13;
  inside(pen, cell, '#e6dcc4', () => {
    if (look) {
      inside(pen, [left + edge, top + edge, wide - edge * 2, tall - edge * 2], look.sky[0], () => {
        pen.fillStyle = look.sky[1];
        pen.fillRect(left, top + tall * 0.34, wide, tall);
        pen.fillStyle = look.sky[2];
        pen.fillRect(left, top + tall * 0.54, wide, tall);
        disc(pen, middle, top + tall * 0.69, wide * 0.27, look.sun);
        pen.fillStyle = look.sea;
        pen.fillRect(left, top + tall * 0.7, wide, tall);
        waves(pen, [left, top + tall * 0.71, wide, tall * 0.12], look.sun, 3);
        paintRocket(pen, { x: middle, y: top + tall * 0.45, tall: tall * 0.52, turn: index === 0 ? 0.16 : -0.2, body: look.body, window: look.sun, flame: look.flame });
        letters(pen, look.head, { x: middle, y: top + 66, room: wide - 70, size: 78, ink: look.body });
        pen.fillStyle = look.band;
        pen.fillRect(left, top + tall - 98, wide, 98);
        letters(pen, look.foot, { x: middle, y: top + tall - 54, room: wide - 64, size: 42, ink: cream });
      });
    } else {
      inside(pen, [left + edge, top + edge, wide - edge * 2, tall - edge * 2], ochre, () => {
        pen.fillStyle = cream;
        for (let i = 0; i < 5; i++) {
          pen.beginPath();
          pen.moveTo(left + i * 96 - 60, top + tall);
          pen.lineTo(left + i * 96 - 16, top + tall);
          pen.lineTo(left + i * 96 + 184, top);
          pen.lineTo(left + i * 96 + 140, top);
          pen.fill();
        }
        disc(pen, middle, top + tall * 0.5, 118, brick);
        disc(pen, middle, top + tall * 0.5, 104, cream);
        letters(pen, '61', { x: middle, y: top + tall * 0.5, room: 150, size: 150, ink: soot });
        pen.fillStyle = soot;
        pen.fillRect(left, top + 34, wide, 84);
        pen.fillRect(left, top + tall - 112, wide, 74);
        letters(pen, 'GRAN PREMIO', { x: middle, y: top + 76, room: wide - 60, size: 56, ink: cream });
        letters(pen, 'DEL GOLFO', { x: middle, y: top + tall - 75, room: wide - 90, size: 48, ink: cream });
      });
    }
    for (const share of [0.25, 0.5, 0.75]) {
      pen.globalAlpha = 0.2;
      pen.fillStyle = '#fff6e2';
      pen.fillRect(left, top + tall * share, wide, 1.6);
      pen.fillStyle = '#2a2018';
      pen.fillRect(left, top + tall * share + 1.6, wide, 1.4);
    }
    pen.fillRect(middle, top, 1.5, tall);
    for (let i = 0; i < 90; i++) {
      pen.globalAlpha = between(random, 0.04, 0.16);
      pen.fillStyle = random() < 0.66 ? '#f0e6cf' : '#4d3d2c';
      blot(pen, left + random() * wide, top + random() * tall, 3 + random() ** 2 * 44, 2 + random() ** 2 * 26, random() * 3);
    }
    pen.globalAlpha = 1;
    pen.globalCompositeOperation = 'destination-out';
    for (const [x, y] of [[left, top], [left + wide, top], [left, top + tall], [left + wide, top + tall], [left + wide, top + tall * 0.6], [left, top + tall * 0.3]] as const) {
      const size = random() ** 1.6 * 74;
      pen.beginPath();
      for (let i = 0; i < 11; i++) pen.lineTo(x + Math.cos(i / 11 * Math.PI * 2) * size * between(random, 0.55, 1.1), y + Math.sin(i / 11 * Math.PI * 2) * size * between(random, 0.55, 1.1));
      pen.fill();
    }
  });
}

export function paintBoards(pen: Pen): void {
  const random = seededRandom(404), { size, timber, posters } = BOARD_SHEET;
  pen.fillStyle = wood;
  pen.fillRect(0, 0, size[0], timber[1] + timber[3] + 4);
  paintBoard(pen, random);
  inside(pen, timber, wood, () => {
    grain(pen, timber, random, 420, [bare, '#a39379', '#584a3b', '#75664f'], [0.12, 0.5], [0.6, 3.4]);
    for (let i = 0; i < 9; i++) {
      pen.globalAlpha = 0.6;
      pen.fillStyle = '#4c3d2e';
      blot(pen, random() * timber[2], timber[1] + random() * timber[3], 11, 7);
    }
  });
  posters.forEach((cell, i) => poster(pen, cell, i, random));
}

export const clothTexture = (): THREE.CanvasTexture => paintedTexture(...CLOTH_SHEET.size, paintCloth);
export const boardTexture = (): THREE.CanvasTexture => paintedTexture(...BOARD_SHEET.size, paintBoards);
