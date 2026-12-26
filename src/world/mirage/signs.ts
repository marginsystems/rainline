import * as THREE from 'three';
import { seededRandom } from '../random.ts';
import { SHOPS } from './shop-list.ts';

export function paintedTexture(width: number, height: number, paint: (context: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (context) paint(context);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export const exitSign = (): THREE.CanvasTexture => paintedTexture(256, 96, (context) => {
  context.fillStyle = '#0c8f4a';
  context.fillRect(0, 0, 256, 96);
  context.fillStyle = '#eafff2';
  context.fillRect(14, 14, 58, 68);
  context.fillStyle = '#0c8f4a';
  context.beginPath();
  context.arc(46, 28, 7, 0, Math.PI * 2);
  context.fill();
  context.lineWidth = 8;
  context.lineCap = 'round';
  context.strokeStyle = '#0c8f4a';
  context.beginPath();
  context.moveTo(43, 40);
  context.lineTo(38, 58);
  context.lineTo(52, 66);
  context.lineTo(50, 78);
  context.moveTo(38, 58);
  context.lineTo(26, 74);
  context.moveTo(30, 48);
  context.lineTo(43, 41);
  context.lineTo(56, 50);
  context.stroke();
  context.fillStyle = '#eafff2';
  context.font = '700 50px Arial, sans-serif';
  context.textBaseline = 'middle';
  context.fillText('ESCI', 88, 50);
  context.beginPath();
  context.moveTo(222, 28);
  context.lineTo(244, 48);
  context.lineTo(222, 68);
  context.closePath();
  context.fill();
});

export interface RoadSign {
  readonly ground: string;
  readonly lines: readonly (readonly [string, string])[];
}

export const ROAD_SIGNS: readonly RoadSign[] = [
  { ground: '#12407c', lines: [['CENTRO', '↑'], ['STAZIONE MARE', '↗']] },
  { ground: '#0c5a3c', lines: [['LIDO AZZURRO', '↑'], ['PORTO', '↗']] },
  { ground: '#12407c', lines: [['PONTE MOBILE', '↑'], ['LUNGOMARE', '↖']] },
];

export const LIGHT_BOARD = { columns: 144, rows: 48, cell: 8, dot: 3.2, ground: '#0b0c0c', off: '#0e0c08', on: '#a96a20', core: '#a98955', lit: 118 } as const;

export interface LampTone {
  readonly on: string;
  readonly core: string;
}

export function lightDots(draw: (context: CanvasRenderingContext2D) => void): boolean[] {
  const { columns, rows, lit } = LIGHT_BOARD, canvas = document.createElement('canvas');
  canvas.width = columns;
  canvas.height = rows;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return [];
  context.textBaseline = 'middle';
  context.fillStyle = context.strokeStyle = '#fff';
  draw(context);
  const { data } = context.getImageData(0, 0, columns, rows);
  return Array.from({ length: columns * rows }, (_, i) => (data[i * 4 + 3] ?? 0) > lit);
}

export const lightBoard = (draw: (context: CanvasRenderingContext2D) => void, toneOf: (column: number) => LampTone = () => LIGHT_BOARD): THREE.CanvasTexture => paintedTexture(LIGHT_BOARD.columns * LIGHT_BOARD.cell, LIGHT_BOARD.rows * LIGHT_BOARD.cell, (context) => {
  const { columns, rows, cell, dot, ground, off } = LIGHT_BOARD, dots = lightDots(draw);
  context.fillStyle = ground;
  context.fillRect(0, 0, columns * cell, rows * cell);
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
    const lit = dots[row * columns + column] ?? false, x = (column + 0.5) * cell, y = (row + 0.5) * cell, { on, core } = toneOf(column);
    context.fillStyle = lit ? on : off;
    context.beginPath();
    context.arc(x, y, dot, 0, Math.PI * 2);
    context.fill();
    if (!lit) continue;
    context.fillStyle = core;
    context.beginPath();
    context.arc(x, y, dot * 0.5, 0, Math.PI * 2);
    context.fill();
  }
});

export const roadSign = (sign: RoadSign): THREE.CanvasTexture => paintedTexture(1024, 342, (context) => {
  context.fillStyle = sign.ground;
  context.fillRect(0, 0, 1024, 342);
  context.strokeStyle = '#f2f0e8';
  context.lineWidth = 9;
  context.beginPath();
  context.roundRect(14, 14, 996, 314, 26);
  context.stroke();
  context.fillStyle = '#f2f0e8';
  context.textBaseline = 'middle';
  sign.lines.forEach(([text, arrow], row) => {
    const y = 106 + row * 134;
    context.font = '600 104px "Helvetica Neue", Arial, sans-serif';
    context.fillText(text, 62, y, 740);
    context.font = '700 118px "Helvetica Neue", Arial, sans-serif';
    context.fillText(arrow, 872, y);
  });
});

export const SHOP_SHEET = { columns: 2, rows: 10, width: 1024, height: 160, tallest: 104, inset: 90, line: 5, wear: 420 } as const;

export const shopSigns = (): THREE.CanvasTexture => paintedTexture(SHOP_SHEET.columns * SHOP_SHEET.width, SHOP_SHEET.rows * SHOP_SHEET.height, (context) => {
  const { columns, width, height, tallest, inset, line, wear } = SHOP_SHEET, random = seededRandom(711);
  SHOPS.forEach(({ name, ground, ink, face, kind }, i) => {
    const x = (i % columns) * width, y = Math.floor(i / columns) * height;
    context.save();
    context.beginPath();
    context.rect(x, y, width, height);
    context.clip();
    context.fillStyle = ground;
    context.fillRect(x, y, width, height);
    if (kind === 'board') {
      context.strokeStyle = ink;
      context.globalAlpha = 0.7;
      context.lineWidth = line;
      context.strokeRect(x + 16, y + 14, width - 32, height - 28);
      context.globalAlpha = 1;
    }
    context.fillStyle = ink;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    const style = face.startsWith('italic') ? 'italic 700' : '700', family = face.replace('italic ', '');
    context.font = `${style} ${tallest}px ${family}`;
    context.fillText(name, x + width / 2, y + height / 2 + 6, width - inset * 2);
    for (let k = 0; k < wear; k++) {
      const long = random() * 46, down = random() * height;
      context.fillStyle = `rgba(${kind === 'box' ? '60,50,36' : '10,8,6'},${(random() * 0.09).toFixed(3)})`;
      context.fillRect(x + random() * width, y + down * down / height, 1 + random() * 3, long);
    }
    context.restore();
  });
});

export const POSTERS = { columns: 4, width: 512, height: 768 } as const;

interface Poster { readonly sky: string; readonly land: string; readonly title: string; readonly foot: string; readonly ink: string }

const POSTER_LIST: readonly Poster[] = [
  { sky: '#c9b48a', land: '#36505a', title: 'LIDO AZZURRO', foot: 'stagione estiva', ink: '#1f2f36' },
  { sky: '#7f2f22', land: '#2a1512', title: 'CORSA DEL GOLFO', foot: 'domenica 14 giugno', ink: '#f0dfbd' },
  { sky: '#dfd8c6', land: '#8f8670', title: 'Vermut Marea', foot: 'dal 1921', ink: '#5b1c16' },
  { sky: '#2c3a34', land: '#b99a5c', title: 'TEATRO AURORA', foot: 'ogni sabato sera', ink: '#ead9ae' },
];

export const posterSheet = (): THREE.CanvasTexture => paintedTexture(POSTERS.columns * POSTERS.width, POSTERS.height, (context) => {
  const { width, height } = POSTERS;
  POSTER_LIST.forEach(({ sky, land, title, foot, ink }, i) => {
    const x = i * width;
    context.fillStyle = sky;
    context.fillRect(x, 0, width, height);
    context.fillStyle = land;
    context.beginPath();
    context.moveTo(x, height * 0.72);
    for (let k = 0; k <= 8; k++) context.lineTo(x + width * k / 8, height * (0.62 + 0.09 * Math.sin(k * 1.7 + i * 2)));
    context.lineTo(x + width, height * 0.84);
    context.lineTo(x, height * 0.84);
    context.fill();
    context.beginPath();
    context.arc(x + width * (0.3 + 0.13 * i), height * 0.4, width * 0.13, 0, Math.PI * 2);
    context.globalAlpha = 0.55;
    context.fill();
    context.globalAlpha = 1;
    context.fillStyle = ink;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.font = "700 78px 'Times New Roman', Georgia, serif";
    context.fillText(title, x + width / 2, height * 0.14, width - 60);
    context.font = "500 42px 'Helvetica Neue', Arial, sans-serif";
    context.fillText(foot, x + width / 2, height * 0.92, width - 80);
  });
});
