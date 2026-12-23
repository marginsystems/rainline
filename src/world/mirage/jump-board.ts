import * as THREE from 'three';
import { jumpSpeed } from '../../jump-speed.ts';
import type { Units } from '../../units.ts';
import { lightBoard } from './signs.ts';

export const JUMP_BOARD = { bright: 3.4 } as const;

export const jumpWords = (units: Units): readonly string[] => ['BRIDGE OPEN', `JUMP AT ${jumpSpeed(units)} ${units === 'mph' ? 'MPH' : 'KM/H'}`];

export function jumpBoardMaterial(units: { readonly current: Units; onChange(handler: (units: Units) => void): void }): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({ map: lightBoard(jumpWords(units.current)), color: new THREE.Color().setScalar(JUMP_BOARD.bright) });
  units.onChange((next) => {
    material.map?.dispose();
    material.map = lightBoard(jumpWords(next));
  });
  return material;
}
