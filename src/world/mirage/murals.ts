import * as THREE from 'three';
import { between, seededRandom } from '../random.ts';
import { paintRocket } from './festa-art.ts';
import { paintedTexture } from './signs.ts';

export interface Mural {
  readonly text: string;
  readonly metres: number;
  readonly ground: string;
  readonly ink: string;
  readonly accent: string;
  readonly emblem: 'sun' | 'waves' | 'lemon' | 'stripes' | 'rocket';
}

export const MURALS: readonly Mural[] = [
  { text: 'LIDO AZZURRO', metres: 21, ground: '#827b6d', ink: '#24474e', accent: '#83412f', emblem: 'waves' },
  { text: 'STASERA SI PARTE', metres: 27, ground: '#2b443a', ink: '#aea388', accent: '#8f4a35', emblem: 'rocket' },
  { text: 'OLIO SERENA', metres: 20, ground: '#857c69', ink: '#454f2f', accent: '#823f2d', emblem: 'lemon' },
  { text: 'GRAN PREMIO DEL GOLFO', metres: 31, ground: '#7d4131', ink: '#b5a78d', accent: '#9c7a45', emblem: 'stripes' },
  { text: 'VIVA AURORA', metres: 21, ground: '#847762', ink: '#6b3529', accent: '#97663a', emblem: 'sun' },
];

const SHEET = {
  width: 2048, row: 256, wear: 520, seed: 12,
  runs: { count: 330, wide: [2, 9], long: [40, 210], colour: '62,54,44', faint: [0.06, 0.2] },
  foot: { tall: 0.34, colour: '88,72,54', strong: 0.5 },
  bleach: { tall: 0.3, colour: '176,168,152', strong: 0.16 },
  joints: { every: 341, wide: 2, colour: 'rgba(52,42,32,0.34)' },
} as const;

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
  } else if (mural.emblem === 'rocket') {
    paintRocket(context, { x, y, tall: size * 1.24, turn: 0.42, body: mural.accent, window: mural.ground, flame: mural.ink });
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
      context.fillStyle = random() < 0.6 ? '#a59c88' : '#5f5344';
      context.beginPath();
      context.ellipse(x, y, size * 1.6, size * (0.3 + random() * 0.6), random() * 3, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
    const { runs, foot, bleach, joints } = SHEET;
    MURALS.forEach((_, row) => {
      const top = row * SHEET.row, low = top + SHEET.row, soiled = context.createLinearGradient(0, low - SHEET.row * foot.tall, 0, low), pale = context.createLinearGradient(0, top, 0, top + SHEET.row * bleach.tall);
      soiled.addColorStop(0, `rgba(${foot.colour},0)`);
      soiled.addColorStop(1, `rgba(${foot.colour},${foot.strong})`);
      pale.addColorStop(0, `rgba(${bleach.colour},${bleach.strong})`);
      pale.addColorStop(1, `rgba(${bleach.colour},0)`);
      for (const [shade, from] of [[soiled, low - SHEET.row * foot.tall], [pale, top]] as const) {
        context.fillStyle = shade;
        context.fillRect(0, from, SHEET.width, SHEET.row * (shade === soiled ? foot.tall : bleach.tall));
      }
      for (let i = 0; i < runs.count; i++) {
        const x = random() * SHEET.width, wide = between(random, ...runs.wide), long = Math.min(SHEET.row, between(random, ...runs.long)), run = context.createLinearGradient(0, top, 0, top + long);
        run.addColorStop(0, `rgba(${runs.colour},${between(random, ...runs.faint).toFixed(3)})`);
        run.addColorStop(1, `rgba(${runs.colour},0)`);
        context.fillStyle = run;
        context.fillRect(x, top, wide, long);
      }
      context.fillStyle = joints.colour;
      for (let x = joints.every; x < SHEET.width; x += joints.every) context.fillRect(x, top, joints.wide, SHEET.row);
    });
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
