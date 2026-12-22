import * as THREE from 'three';
import { seededRandom } from '../random.ts';
import { paintedTexture } from './signs.ts';

export interface Mural {
  readonly text: string;
  readonly metres: number;
  readonly ground: string;
  readonly ink: string;
  readonly accent: string;
  readonly emblem: 'sun' | 'waves' | 'lemon' | 'cup' | 'stripes';
}

export const MURALS: readonly Mural[] = [
  { text: 'LIDO AZZURRO', metres: 21, ground: '#d8cbb0', ink: '#24606a', accent: '#b8543c', emblem: 'waves' },
  { text: 'CAFFÈ ORIZZONTE', metres: 27, ground: '#1f4a39', ink: '#e6d6a8', accent: '#c25a3c', emblem: 'cup' },
  { text: 'OLIO SERENA', metres: 20, ground: '#d9c79c', ink: '#5a6b2c', accent: '#a8482f', emblem: 'lemon' },
  { text: 'GRAN PREMIO DEL GOLFO', metres: 31, ground: '#a84a34', ink: '#f0e2c2', accent: '#e0a948', emblem: 'stripes' },
  { text: 'BAR TRAMONTO', metres: 21, ground: '#d6bd94', ink: '#8c3b2b', accent: '#d98a3c', emblem: 'sun' },
];

const SHEET = { width: 2048, row: 256, wear: 520, seed: 12 } as const;

function emblem(context: CanvasRenderingContext2D, mural: Mural, x: number, y: number, size: number): void {
  context.fillStyle = context.strokeStyle = mural.accent;
  context.lineWidth = size * 0.1;
  context.lineCap = 'round';
  if (mural.emblem === 'sun') {
    context.beginPath();
    context.arc(x, y, size * 0.32, 0, Math.PI * 2);
    context.fill();
    for (let i = 0; i < 12; i++) {
      const angle = i / 12 * Math.PI * 2;
      context.beginPath();
      context.moveTo(x + Math.cos(angle) * size * 0.42, y + Math.sin(angle) * size * 0.42);
      context.lineTo(x + Math.cos(angle) * size * 0.56, y + Math.sin(angle) * size * 0.56);
      context.stroke();
    }
  } else if (mural.emblem === 'waves') {
    for (let row = -1; row <= 1; row++) {
      context.beginPath();
      for (let i = 0; i <= 24; i++) context.lineTo(x - size * 0.55 + i / 24 * size * 1.1, y + row * size * 0.28 + Math.sin(i / 24 * Math.PI * 4) * size * 0.09);
      context.stroke();
    }
  } else if (mural.emblem === 'cup') {
    context.fillRect(x - size * 0.4, y - size * 0.12, size * 0.62, size * 0.42);
    context.beginPath();
    context.arc(x + size * 0.26, y + size * 0.08, size * 0.15, 0, Math.PI * 2);
    context.stroke();
    context.beginPath();
    for (let i = 0; i <= 12; i++) context.lineTo(x - size * 0.1 + Math.sin(i / 12 * Math.PI * 2) * size * 0.07, y - size * 0.2 - i / 12 * size * 0.32);
    context.stroke();
  } else if (mural.emblem === 'lemon') {
    context.beginPath();
    context.ellipse(x, y, size * 0.46, size * 0.32, -0.5, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = mural.ink;
    context.beginPath();
    context.ellipse(x + size * 0.36, y - size * 0.36, size * 0.24, size * 0.1, -0.6, 0, Math.PI * 2);
    context.fill();
  } else {
    for (let i = 0; i < 4; i++) context.fillRect(x - size * 0.5 + i * size * 0.27, y - size * 0.45, size * 0.14, size * 0.9);
  }
}

export function muralTexture(): THREE.CanvasTexture {
  const random = seededRandom(SHEET.seed), height = SHEET.row * MURALS.length;
  return paintedTexture(SHEET.width, height, (context) => {
    MURALS.forEach((mural, row) => {
      const top = row * SHEET.row;
      context.fillStyle = mural.ground;
      context.fillRect(0, top, SHEET.width, SHEET.row);
      context.strokeStyle = mural.ink;
      context.lineWidth = 7;
      context.strokeRect(26, top + 20, SHEET.width - 52, SHEET.row - 40);
      const squeeze = SHEET.width / (mural.metres * SHEET.row / 3.66);
      context.save();
      context.translate(0, top + SHEET.row / 2);
      context.scale(squeeze, 1);
      const wide = SHEET.width / squeeze;
      emblem(context, mural, 150, 0, 130);
      emblem(context, mural, wide - 150, 0, 130);
      context.fillStyle = mural.ink;
      context.font = 'italic 900 150px Georgia, "Times New Roman", serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      const room = wide - 500, span = context.measureText(mural.text).width;
      context.scale(Math.min(1.25, room / span), 1);
      context.fillText(mural.text, wide / 2 / Math.min(1.25, room / span), 8);
      context.restore();
    });
    for (let i = 0; i < SHEET.wear * MURALS.length; i++) {
      const x = random() * SHEET.width, y = random() * height, size = 3 + random() ** 3 * 46;
      context.globalAlpha = 0.05 + random() * 0.2;
      context.fillStyle = random() < 0.6 ? '#cdb592' : '#6c5a44';
      context.beginPath();
      context.ellipse(x, y, size * 1.6, size * (0.3 + random() * 0.6), random() * 3, 0, Math.PI * 2);
      context.fill();
    }
    for (let i = 0; i < 240; i++) {
      const x = random() * SHEET.width, y = random() * height;
      context.globalAlpha = 0.08 + random() * 0.12;
      context.fillStyle = '#5d4b38';
      context.fillRect(x, y, 2 + random() * 5, 30 + random() * 120);
    }
    context.globalAlpha = 1;
  });
}

export const chevronTexture = (): THREE.CanvasTexture => paintedTexture(256, 128, (context) => {
  context.fillStyle = '#10110f';
  context.fillRect(0, 0, 256, 128);
  context.fillStyle = '#efe9da';
  for (const x of [14, 138]) {
    context.beginPath();
    context.moveTo(x, 12);
    context.lineTo(x + 52, 12);
    context.lineTo(x + 100, 64);
    context.lineTo(x + 52, 116);
    context.lineTo(x, 116);
    context.lineTo(x + 48, 64);
    context.closePath();
    context.fill();
  }
});
