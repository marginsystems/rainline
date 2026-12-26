import * as THREE from 'three';
import { clamp } from '../../../sim/math.ts';
import { paintHudIcon } from '../../hud/icons.ts';
import { paintedTexture } from '../textures.ts';

export const DIAL_FACE = {
  sweep: [-2.3, 2.3],
  font: '"Barlow Condensed", "Arial Narrow", sans-serif',
  anisotropy: 8,
  ink: '#1c1611',
  soft: '#5a4a37',
  hot: '#a3220f',
  ivory: ['#f1e7cd', '#ebdfc0', '#d3c298'],
  well: ['#0a0908', '#15120f'],
  ring: '#7d7466',
  hub: '#14110e',
} as const;

export const GLYPHS = {
  cell: [128, 208], digits: 10, signs: ['plane', 'boat'], labelTall: 80, labelWide: 640, labels: ['MPH', 'KM/H'],
  digit: { tall: 1.12, foot: 0.89, wide: 0.92 }, sign: { box: 24, wide: 0.92, grows: 1.5 }, label: { tall: 0.86, foot: 0.8 },
} as const;

export interface DialFace {
  readonly pixels: number;
  readonly most: number;
  readonly names: readonly string[];
  readonly minor: number;
  readonly label: string;
  readonly labelAt: number;
  readonly scale: number;
  readonly nameAt: number;
  readonly red?: number;
  readonly well?: number;
}

export const DIAL_FACES = {
  main: { pixels: 1024, most: 9, names: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'], minor: 5, label: 'r/min x1000', labelAt: 0.745, scale: 1, nameAt: 0.665, red: 7.6, well: 0.515 },
  boost: { pixels: 512, most: 1, names: ['E', '½', 'F'], minor: 4, label: 'N2O', labelAt: 0.42, scale: 1.9, nameAt: 0.56 },
  heat: { pixels: 512, most: 1, names: ['C', '', 'H'], minor: 4, label: 'OIL', labelAt: 0.42, scale: 1.9, nameAt: 0.56, red: 0.86 },
} as const satisfies Readonly<Record<string, DialFace>>;

export function needleAngle(value: number, most: number): number {
  const [from, to] = DIAL_FACE.sweep;
  return from + (to - from) * clamp(value / most, 0, 1);
}

export interface Tick {
  readonly value: number;
  readonly angle: number;
  readonly main: boolean;
  readonly hot: boolean;
  readonly name: string;
}

export function dialTicks({ most, names, minor, red }: DialFace): readonly Tick[] {
  const steps = (names.length - 1) * minor;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const value = i / steps * most, main = i % minor === 0;
    return { value, angle: needleAngle(value, most), main, hot: red !== undefined && value >= red - 1e-9, name: main ? names[i / minor] ?? '' : '' };
  });
}

const TICK = { outer: 0.945, major: [0.79, 0.0165], minor: [0.865, 0.0072], band: [0.925, 0.03], nameTall: 0.172, labelTall: 0.075, rim: 0.985, rimWide: 0.03 } as const;

export function paintDial(context: CanvasRenderingContext2D, face: DialFace): void {
  const size = face.pixels, middle = size / 2, { scale, well } = face, { font } = DIAL_FACE;
  const at = (angle: number, reach: number): readonly [number, number] => [middle + Math.sin(angle) * reach * middle, middle - Math.cos(angle) * reach * middle];
  const disc = (reach: number, inner: string, outer: string, from = 0): void => {
    const fill = context.createRadialGradient(middle, middle, from * middle, middle, middle, reach * middle);
    fill.addColorStop(0, inner);
    fill.addColorStop(1, outer);
    context.fillStyle = fill;
    context.beginPath();
    context.arc(middle, middle, reach * middle, 0, Math.PI * 2);
    context.fill();
  };
  const arc = (from: number, to: number, reach: number, wide: number, colour: string): void => {
    context.strokeStyle = colour;
    context.lineWidth = wide * middle;
    context.beginPath();
    context.arc(middle, middle, reach * middle, from - Math.PI / 2, to - Math.PI / 2);
    context.stroke();
  };
  const [light, mid, dark] = DIAL_FACE.ivory;
  context.fillStyle = dark;
  context.fillRect(0, 0, size, size);
  disc(1, light, mid);
  arc(0, Math.PI * 2, TICK.rim, TICK.rimWide, dark);
  if (face.red !== undefined) arc(needleAngle(face.red, face.most), needleAngle(face.most, face.most), TICK.band[0], TICK.band[1] * scale, DIAL_FACE.hot);
  context.lineCap = 'butt';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  for (const { angle, main, hot, name } of dialTicks(face)) {
    const [from, wide] = main ? TICK.major : TICK.minor;
    context.strokeStyle = hot ? DIAL_FACE.hot : DIAL_FACE.ink;
    context.lineWidth = wide * middle * scale;
    context.beginPath();
    context.moveTo(...at(angle, from));
    context.lineTo(...at(angle, TICK.outer));
    context.stroke();
    if (!name) continue;
    context.fillStyle = hot ? DIAL_FACE.hot : DIAL_FACE.ink;
    context.font = `italic 700 ${Math.round(TICK.nameTall * middle * scale)}px ${font}`;
    context.fillText(name, ...at(angle, face.nameAt));
  }
  context.fillStyle = DIAL_FACE.soft;
  context.font = `600 ${Math.round(TICK.labelTall * middle * scale)}px ${font}`;
  context.fillText(face.label, middle, middle + face.labelAt * middle);
  if (!well) return;
  disc(well, DIAL_FACE.well[1], DIAL_FACE.well[0]);
  arc(0, Math.PI * 2, well, TICK.minor[1] * 2, DIAL_FACE.ring);
}

export const glyphSheet = (): { readonly width: number; readonly height: number; readonly digitShare: number; readonly cellShare: number; readonly labelShare: number } => {
  const [wide, tall] = GLYPHS.cell, cells = GLYPHS.digits + GLYPHS.signs.length, height = tall + GLYPHS.labelTall;
  return { width: wide * cells, height, digitShare: tall / height, cellShare: 1 / cells, labelShare: GLYPHS.labelWide / (wide * cells) };
};

export function glyphTexture(): THREE.CanvasTexture {
  const { width, height } = glyphSheet(), [wide, tall] = GLYPHS.cell, { sign, labelWide } = GLYPHS, room = wide * sign.wide;
  const texture = paintedTexture(width, height, (context) => {
    context.fillStyle = '#000';
    context.fillRect(0, 0, width, height);
    context.fillStyle = context.strokeStyle = '#fff';
    context.textAlign = 'center';
    context.textBaseline = 'alphabetic';
    context.font = `600 ${Math.round(tall * GLYPHS.digit.tall)}px ${DIAL_FACE.font}`;
    for (let digit = 0; digit < GLYPHS.digits; digit++) context.fillText(String(digit), wide * (digit + 0.5), tall * GLYPHS.digit.foot, wide * GLYPHS.digit.wide);
    context.font = `600 ${Math.round(GLYPHS.labelTall * GLYPHS.label.tall)}px ${DIAL_FACE.font}`;
    GLYPHS.signs.forEach((name, i) => {
      context.save();
      context.translate(wide * (GLYPHS.digits + i + 0.5) - room / 2, (tall - room) / 2);
      context.scale(room / sign.box, room / sign.box);
      paintHudIcon(name, context);
      context.restore();
    });
    GLYPHS.labels.forEach((label, i) => context.fillText(label, labelWide * (i + 0.5), tall + GLYPHS.labelTall * GLYPHS.label.foot));
  });
  texture.colorSpace = THREE.NoColorSpace;
  texture.flipY = false;
  texture.anisotropy = DIAL_FACE.anisotropy;
  return texture;
}
