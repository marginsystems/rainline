import * as THREE from 'three';
import { jumpSpeed } from '../../jump-speed.ts';
import type { Units } from '../../units.ts';
import { LIGHT_BOARD, lightBoard } from './signs.ts';

export const JUMP_BOARD = {
  bright: 3.4,
  split: 59,
  sky: { font: '700 20px Arial, Helvetica, sans-serif', left: 20, wide: 37, lines: [13, 36], arrow: { tip: [2, 8], long: 17, head: 12, thick: 4.4 }, tone: { on: '#a08f78', core: '#a99f8e' } },
  bridge: { font: '700 15px Arial, Helvetica, sans-serif', left: 65, wide: 77, lines: [8.5, 24.5, 40.5], arrow: { at: 135, top: 2, long: 12, head: 5, thick: 3.2 } },
  rule: [2, 46],
} as const;

export const boardWords = (units: Units): { readonly sky: readonly string[]; readonly bridge: readonly string[] } => ({ sky: ['SKY', 'SEA'], bridge: ['BRIDGE', 'JUMP AT', `${jumpSpeed(units)} ${units === 'mph' ? 'MPH' : 'KM/H'}`] });

function drawBoard(context: CanvasRenderingContext2D, units: Units): void {
  const { sky, bridge, split, rule } = JUMP_BOARD, words = boardWords(units), { tip: [x, y], long, head, thick } = sky.arrow;
  context.textAlign = 'left';
  context.font = sky.font;
  words.sky.forEach((word, i) => context.fillText(word, sky.left, sky.lines[i] ?? 0, sky.wide));
  context.font = bridge.font;
  words.bridge.forEach((word, i) => context.fillText(word, bridge.left, bridge.lines[i] ?? 0, bridge.wide));
  context.fillRect(split, rule[0], 1, rule[1] - rule[0]);
  context.beginPath();
  context.moveTo(x, y);
  context.lineTo(x + head, y);
  context.lineTo(x, y + head);
  context.closePath();
  context.fill();
  context.lineWidth = thick;
  context.beginPath();
  context.moveTo(x + 3, y + 3);
  context.lineTo(x + long * 0.62, y + long * 0.62);
  context.lineTo(x + long * 0.62, y + long * 0.62 + long);
  context.stroke();
  const { at, top, long: tall, head: wide, thick: stem } = bridge.arrow;
  context.fillRect(at - stem / 2, top + wide, stem, tall - wide);
  context.beginPath();
  context.moveTo(at, top);
  context.lineTo(at + wide, top + wide + 1);
  context.lineTo(at - wide, top + wide + 1);
  context.closePath();
  context.fill();
}

const boardOf = (units: Units): THREE.CanvasTexture => lightBoard((context) => drawBoard(context, units), (column) => (column < JUMP_BOARD.split ? JUMP_BOARD.sky.tone : LIGHT_BOARD));

export function jumpBoardMaterial(units: { readonly current: Units; onChange(handler: (units: Units) => void): void }): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({ map: boardOf(units.current), color: new THREE.Color().setScalar(JUMP_BOARD.bright) });
  units.onChange((next) => {
    material.map?.dispose();
    material.map = boardOf(next);
  });
  return material;
}
