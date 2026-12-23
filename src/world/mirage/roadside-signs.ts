import type * as THREE from 'three';
import { seededRandom } from '../random.ts';
import { SIGN_KINDS, type SignKind } from './roadside-plan.ts';
import { paintedTexture } from './signs.ts';

export const SIGN_SHEET = { cell: 256, columns: 4, rows: 2, wear: 46, seed: 404, white: '#e6e2d8', red: '#a8231c', black: '#161614', blue: '#1d4b86', brown: '#6d4425' } as const;

type Paint = CanvasRenderingContext2D;

export function signCell(kind: SignKind): readonly [number, number, number, number] {
  const at = SIGN_KINDS.indexOf(kind), column = at % SIGN_SHEET.columns, row = Math.floor(at / SIGN_SHEET.columns), inset = 0.004;
  return [column / SIGN_SHEET.columns + inset, 1 - (row + 1) / SIGN_SHEET.rows + inset, 1 / SIGN_SHEET.columns - inset * 2, 1 / SIGN_SHEET.rows - inset * 2];
}

function disc(paint: Paint, text: string): void {
  paint.fillStyle = SIGN_SHEET.red;
  paint.beginPath();
  paint.arc(128, 128, 118, 0, Math.PI * 2);
  paint.fill();
  paint.fillStyle = SIGN_SHEET.white;
  paint.beginPath();
  paint.arc(128, 128, 88, 0, Math.PI * 2);
  paint.fill();
  paint.fillStyle = SIGN_SHEET.black;
  paint.font = '700 112px Arial, Helvetica, sans-serif';
  paint.textAlign = 'center';
  paint.textBaseline = 'middle';
  paint.fillText(text, 128, 134);
}

function triangle(paint: Paint, draw: () => void): void {
  const outline = (reach: number): void => {
    paint.beginPath();
    for (let i = 0; i < 3; i++) paint.lineTo(128 + Math.cos(-Math.PI / 2 + i * Math.PI * 2 / 3) * reach, 158 + Math.sin(-Math.PI / 2 + i * Math.PI * 2 / 3) * reach);
    paint.closePath();
  };
  paint.lineJoin = 'round';
  paint.fillStyle = paint.strokeStyle = SIGN_SHEET.red;
  paint.lineWidth = 16;
  outline(124);
  paint.fill();
  paint.stroke();
  paint.fillStyle = SIGN_SHEET.white;
  outline(88);
  paint.fill();
  paint.fillStyle = paint.strokeStyle = SIGN_SHEET.black;
  draw();
}

function plate(paint: Paint, ground: string, ink: string, low: number, high: number): void {
  paint.fillStyle = ground;
  paint.beginPath();
  paint.roundRect(6, low, 244, high - low, 10);
  paint.fill();
  paint.strokeStyle = ink;
  paint.lineWidth = 6;
  paint.beginPath();
  paint.roundRect(15, low + 9, 226, high - low - 18, 7);
  paint.stroke();
  paint.fillStyle = ink;
}

function words(paint: Paint, lines: readonly string[], middle: number, size: number): void {
  paint.font = `700 ${size}px Arial, Helvetica, sans-serif`;
  paint.textAlign = 'center';
  paint.textBaseline = 'middle';
  lines.forEach((line, i) => paint.fillText(line, 128, middle + (i - (lines.length - 1) / 2) * size * 1.12, 212));
}

const DRAW: Readonly<Record<SignKind, (paint: Paint) => void>> = {
  fast: (paint) => disc(paint, '70'),
  slow: (paint) => disc(paint, '50'),
  bend: (paint) => triangle(paint, () => {
    paint.lineWidth = 17;
    paint.lineCap = 'butt';
    paint.beginPath();
    paint.moveTo(112, 196);
    paint.lineTo(112, 160);
    paint.quadraticCurveTo(112, 132, 138, 126);
    paint.stroke();
    paint.beginPath();
    paint.moveTo(134, 104);
    paint.lineTo(166, 122);
    paint.lineTo(140, 146);
    paint.closePath();
    paint.fill();
  }),
  rocks: (paint) => triangle(paint, () => {
    paint.beginPath();
    paint.moveTo(82, 196);
    paint.lineTo(82, 150);
    paint.lineTo(104, 122);
    paint.lineTo(118, 140);
    paint.lineTo(116, 166);
    paint.lineTo(132, 196);
    paint.closePath();
    paint.fill();
    for (const [x, y, size] of [[136, 132, 9], [150, 156, 11], [142, 182, 8], [168, 186, 11]] as const) {
      paint.beginPath();
      paint.ellipse(x, y, size, size * 0.8, 0.5, 0, Math.PI * 2);
      paint.fill();
    }
  }),
  town: (paint) => {
    plate(paint, SIGN_SHEET.white, SIGN_SHEET.black, 58, 198);
    words(paint, ['PORTO', 'MIRAGGIO'], 130, 46);
  },
  tunnel: (paint) => {
    plate(paint, SIGN_SHEET.blue, SIGN_SHEET.white, 6, 250);
    paint.beginPath();
    paint.moveTo(62, 156);
    paint.lineTo(62, 106);
    paint.arc(128, 106, 66, Math.PI, 0);
    paint.lineTo(194, 156);
    paint.closePath();
    paint.fill();
    paint.fillStyle = SIGN_SHEET.blue;
    paint.beginPath();
    paint.moveTo(84, 156);
    paint.lineTo(84, 112);
    paint.arc(128, 112, 44, Math.PI, 0);
    paint.lineTo(172, 156);
    paint.closePath();
    paint.fill();
    paint.fillStyle = SIGN_SHEET.white;
    words(paint, ['GALLERIA', '256 m'], 200, 32);
  },
  narrow: (paint) => triangle(paint, () => {
    paint.lineWidth = 13;
    for (const side of [-1, 1]) {
      paint.beginPath();
      paint.moveTo(128 + side * 34, 200);
      paint.lineTo(128 + side * 34, 172);
      paint.lineTo(128 + side * 15, 150);
      paint.lineTo(128 + side * 15, 118);
      paint.stroke();
    }
  }),
  view: (paint) => {
    plate(paint, SIGN_SHEET.brown, SIGN_SHEET.white, 62, 194);
    words(paint, ['BELVEDERE', '300 m'], 130, 38);
  },
};

export function signSheet(): THREE.CanvasTexture {
  const random = seededRandom(SIGN_SHEET.seed), { cell, columns, rows } = SIGN_SHEET;
  return paintedTexture(cell * columns, cell * rows, (paint) => {
    SIGN_KINDS.forEach((kind, at) => {
      paint.save();
      paint.translate(at % columns * cell, Math.floor(at / columns) * cell);
      DRAW[kind](paint);
      paint.globalCompositeOperation = 'source-atop';
      for (let i = 0; i < SIGN_SHEET.wear; i++) {
        paint.globalAlpha = 0.04 + random() * 0.13;
        paint.fillStyle = random() < 0.6 ? '#7d6a50' : '#d9d2c2';
        paint.fillRect(random() * cell, random() * cell, 1 + random() * 5, 12 + random() * 90);
      }
      paint.restore();
    });
  });
}
