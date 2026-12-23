import type * as THREE from 'three';
import { STATION } from '../../../sim/mirage/course.ts';
import { seededRandom, type Random } from '../random.ts';
import { FRONT } from './front-stone.ts';
import { Masonry, type Cell, type Pair, type Patch } from './masonry.ts';
import { mouthMatrix, type Mouth } from './mouth.ts';
import { paintedTexture } from './signs.ts';
import type { Triple } from './solid.ts';

export const PLATES = {
  sheet: { wide: 1024, tall: 512, seed: 77 },
  tint: [1, 1, 1],
  name: { text: 'GALLERIA MIRAGGIO', cell: [0, 0, 1024, 144], half: 3.62, low: 11.94, tall: 1.02, out: 0.07, bevel: 0.018 },
  height: { text: '4,5 m', cell: [0, 160, 256, 416], radius: 0.47, at: [15.8, 4.1], out: 0.1, rim: 0.03, sectors: 24 },
  lamps: { text: ['ACCENDERE', 'I FARI'], cell: [272, 160, 528, 280], half: 0.46, low: 3.08, tall: 0.43, out: 0.08, bevel: 0.006 },
  boards: { cell: [560, 160, 646, 500], at: 13.42, half: 0.16, low: 1.2, tall: 1.26, out: 0.05, bevel: 0.006, stripes: 5 },
  paint: { marble: '#c9c4b8', vein: '#7d7c78', grime: '#6d6351', letter: '#2a2420', rust: '#7a3d1c', white: '#dedad0', red: '#a3221b', black: '#191816' },
} as const;

type Paint = CanvasRenderingContext2D;

const patchAt = ([left, top, right, bottom]: Cell, flipped = false): Patch => {
  const { wide, tall } = PLATES.sheet, u: Pair = [left / wide, right / wide];
  return { u: flipped ? [u[1], u[0]] : u, v: [1 - bottom / tall, 1 - top / tall] };
};

function grime(paint: Paint, random: Random, [left, top, right, bottom]: Cell, streaks: number): void {
  const wide = right - left, tall = bottom - top;
  paint.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < streaks; i++) {
    paint.globalAlpha = 0.03 + random() * 0.1;
    paint.fillStyle = random() < 0.7 ? PLATES.paint.grime : PLATES.paint.white;
    paint.fillRect(left + random() * wide, top + random() * tall * 0.6, 1 + random() * 5, tall * (0.2 + random() * 0.8));
  }
  paint.globalAlpha = 1;
  paint.globalCompositeOperation = 'source-over';
}

function marble(paint: Paint, random: Random): void {
  const { cell: [left, top, right, bottom], text } = PLATES.name, { paint: ink } = PLATES, wide = right - left, tall = bottom - top;
  paint.fillStyle = ink.marble;
  paint.fillRect(left, top, wide, tall);
  paint.strokeStyle = ink.vein;
  for (let i = 0; i < 46; i++) {
    let x = left + random() * wide, y = top + random() * tall;
    paint.globalAlpha = 0.06 + random() * 0.14;
    paint.lineWidth = 0.6 + random() * 3.4;
    paint.beginPath();
    paint.moveTo(x, y);
    for (let k = 0; k < 7; k++) {
      x += 10 + random() * 26;
      y += (random() - 0.42) * 22;
      paint.lineTo(x, y);
    }
    paint.stroke();
  }
  paint.globalAlpha = 0.5;
  paint.lineWidth = 3;
  paint.strokeStyle = ink.letter;
  paint.strokeRect(left + 11, top + 11, wide - 22, tall - 22);
  paint.globalAlpha = 1;
  paint.textAlign = 'center';
  paint.textBaseline = 'alphabetic';
  const engraved = (line: string, y: number, size: number, most: number): void => {
    paint.font = `700 ${size}px "Times New Roman", Georgia, serif`;
    paint.fillStyle = ink.white;
    paint.fillText(line, left + wide / 2 + 1.5, y + 1.5, most);
    paint.fillStyle = ink.letter;
    paint.fillText(line, left + wide / 2, y, most);
  };
  engraved([...text].join('\u200a'), top + 86, 84, wide - 92);
  engraved(`LUNGHEZZA  METRI  ${STATION.tunnelTo - STATION.tunnelFrom}`, top + 121, 25, wide / 2);
  for (const x of [left + 25, right - 25]) for (const y of [top + 25, bottom - 25]) {
    paint.fillStyle = ink.rust;
    paint.globalAlpha = 0.34;
    paint.fillRect(x - 3, y, 6, bottom - y);
    paint.globalAlpha = 1;
    paint.beginPath();
    paint.arc(x, y, 6, 0, Math.PI * 2);
    paint.fill();
  }
  grime(paint, random, PLATES.name.cell, 150);
}

function heightSign(paint: Paint, random: Random): void {
  const { cell, text } = PLATES.height, { paint: ink } = PLATES, x = (cell[0] + cell[2]) / 2, y = (cell[1] + cell[3]) / 2, reach = (cell[2] - cell[0]) / 2;
  const round = (colour: string, share: number): void => {
    paint.fillStyle = colour;
    paint.beginPath();
    paint.arc(x, y, reach * share, 0, Math.PI * 2);
    paint.fill();
  };
  round(ink.white, 1);
  round(ink.red, 0.96);
  round(ink.white, 0.72);
  paint.fillStyle = ink.black;
  paint.textAlign = 'center';
  paint.textBaseline = 'middle';
  paint.font = '700 68px Arial, Helvetica, sans-serif';
  paint.fillText(text, x, y + 3, reach * 1.3);
  for (const way of [-1, 1]) {
    paint.beginPath();
    paint.moveTo(x - 23, y + way * 80);
    paint.lineTo(x + 23, y + way * 80);
    paint.lineTo(x, y + way * 44);
    paint.fill();
  }
  grime(paint, random, cell, 40);
}

function lampSign(paint: Paint, random: Random): void {
  const { cell: [left, top, right, bottom], text } = PLATES.lamps, { paint: ink } = PLATES;
  paint.fillStyle = ink.white;
  paint.fillRect(left, top, right - left, bottom - top);
  paint.strokeStyle = paint.fillStyle = ink.black;
  paint.lineWidth = 5;
  paint.strokeRect(left + 8, top + 8, right - left - 16, bottom - top - 16);
  paint.textAlign = 'center';
  paint.textBaseline = 'middle';
  paint.font = '700 38px Arial, Helvetica, sans-serif';
  text.forEach((line, i) => paint.fillText(line, (left + right) / 2, top + 42 + i * 40, right - left - 36));
  grime(paint, random, PLATES.lamps.cell, 30);
}

function stripedBoard(paint: Paint, random: Random): void {
  const { cell: [left, top, right, bottom], stripes } = PLATES.boards, { paint: ink } = PLATES, wide = right - left, pitch = (bottom - top) / stripes;
  paint.save();
  paint.beginPath();
  paint.rect(left, top, wide, bottom - top);
  paint.clip();
  paint.fillStyle = ink.white;
  paint.fillRect(left, top, wide, bottom - top);
  paint.fillStyle = ink.black;
  for (let i = -1; i <= stripes; i++) {
    const y = top + i * pitch;
    paint.beginPath();
    paint.moveTo(left, y);
    paint.lineTo(right, y + wide);
    paint.lineTo(right, y + wide + pitch / 2);
    paint.lineTo(left, y + pitch / 2);
    paint.fill();
  }
  grime(paint, random, PLATES.boards.cell, 40);
  paint.restore();
}

export function plateSheet(): THREE.CanvasTexture {
  const { wide, tall, seed } = PLATES.sheet, random = seededRandom(seed);
  return paintedTexture(wide, tall, (paint) => {
    marble(paint, random);
    heightSign(paint, random);
    lampSign(paint, random);
    stripedBoard(paint, random);
  });
}

export function frontPlates(mouth: Mouth): THREE.BufferGeometry {
  const plates = new Masonry(), { name, height, lamps, boards } = PLATES, tint: Triple = PLATES.tint, attic = FRONT.face + FRONT.attic.out, pillar = FRONT.face + FRONT.pilaster.out, jamb = FRONT.face + FRONT.ring.out, all = [0, 1, 2, 3];
  const hang = (middle: number, wall: number, { half, low, tall, out, bevel }: { readonly half: number; readonly low: number; readonly tall: number; readonly out: number; readonly bevel: number }, patch: Patch): void =>
    plates.block([[middle - half, low], [middle + half, low], [middle + half, low + tall], [middle - half, low + tall]], { front: wall + out, deep: out, bevel, sides: all }, patch, tint);
  plates.under = FRONT.attic.from + FRONT.attic.tall;
  hang(0, attic, name, patchAt(name.cell));
  plates.under = FRONT.cornice.at;
  for (const side of [1, -1]) {
    hang(side * boards.at, jamb, boards, patchAt(boards.cell, side < 0));
    hang(side * height.at[0], pillar, lamps, patchAt(lamps.cell));
    disc(plates, side * height.at[0], pillar);
  }
  return plates.geometry().applyMatrix4(mouthMatrix(mouth));
}

function disc(plates: Masonry, middle: number, wall: number): void {
  const { height: { cell, radius, at, out, rim, sectors } } = PLATES, patch = patchAt(cell), tint: Triple = PLATES.tint, front = wall + out;
  const edge = (i: number): Pair => [Math.cos(i / sectors * Math.PI * 2), Math.sin(i / sectors * Math.PI * 2)], place = ([x, y]: Pair, ahead: number): Triple => [middle + x * radius, at[1] + y * radius, ahead], spot = ([x, y]: Pair): Pair => [0.5 + x / 2, 0.5 + y / 2];
  for (let i = 0; i < sectors; i += 2) {
    const a = edge(i), b = edge(i + 1), c = edge(i + 2);
    plates.quad([place([0, 0], front), place(a, front), place(b, front), place(c, front)], patch, tint, [spot([0, 0]), spot(a), spot(b), spot(c)]);
    for (const [from, to] of [[a, b], [b, c]] as const) plates.quad([place(from, front), place(from, front - rim), place(to, front - rim), place(to, front)], patch, tint, [spot(from), spot(from), spot(to), spot(to)]);
  }
}
