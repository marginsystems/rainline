import * as THREE from 'three';
import { BARE, bounceLine, SPILL, SPINNING, TUCK, type Dressing } from './car-coat.ts';
import { CARBON, LENS, PLASTIC } from './car-rear.ts';
import { lacquered } from './race-paint.ts';
import type { WearKind } from './rival-damage.ts';
import { lettered, LIGHT_BAR, PANE, STAYS_RED, WELL } from './rival-finish.ts';
import { TYRE } from './tyre-squash.ts';
import { createWheelSpin, discShade, drilled, FORGED, rotor, rubber, SPIN, spunHaze, spunSpokes } from './wheel-spin.ts';

export interface Suit {
  readonly looks: readonly Dressing[];
  cut(dressing: Dressing): Dressing;
}

export interface SuitMake {
  readonly wears?: readonly WearKind[];
  readonly spins?: boolean;
  readonly tucks?: boolean;
}

const SHARED = /^\s*(uniform|varying) .*;\s*$/;

const once = (texts: readonly string[]): string => [...new Set(texts)].join('\n');

function declared(looks: readonly Dressing[]): string {
  const lines = looks.map(({ declare }) => declare.split('\n'));
  return [once(lines.flat().filter((line) => SHARED.test(line)).map((line) => line.trim())), ...lines.map((own) => own.filter((line) => !SHARED.test(line)).join('\n'))].join('\n');
}

const guarded = (looks: readonly Dressing[], text: 'surface' | 'finish'): string => looks.map((look, i) => (look[text] ? `if (uSuitLook[${i}] > 0.0) {\n${look[text]}\n}` : '')).join('\n');

const noted = (looks: readonly Dressing[], text: 'declare' | 'body'): string => once(looks.map(({ vertex }) => vertex?.[text] ?? ''));

export function suit(key: string, looks: readonly Dressing[] = [], { wears = [], spins = false, tucks = true }: SuitMake = {}): Suit {
  const names = looks.map(({ parts = [] }) => parts.join()), finish = guarded(looks, 'finish').trim(), room = Math.max(names.length, 1);
  const text: Omit<Dressing, 'uniforms'> = {
    key: `suit-${key}`,
    declare: `uniform vec4 uSuit;\nuniform float uSuitLook[${room}];\n${declared(looks)}`,
    surface: `${guarded(looks, 'surface')}\ndiffuseColor.rgb *= uSuit.w;\n${bounceLine('uSuit.x', spins)}\nif (uSuit.y > 0.0) ${SPILL}`,
    settled: looks.map(({ settled }) => settled ?? '').join(''),
    ...(finish ? { finish } : {}),
    spill: false,
    ...(tucks ? { tucked: 'either' } : {}),
    ...(wears.length > 0 ? { wears } : {}),
    vertex: { declare: noted(looks, 'declare'), body: noted(looks, 'body') },
  };
  const uniforms: Dressing['uniforms'] = Object.assign({}, ...looks.map((look) => look.uniforms));
  return {
    looks,
    cut(dressing) {
      const { parts, bounce = 0, dark = 1, spill, tucked } = dressing;
      if (!parts || tucked === 'either' || (tucked && !tucks) || (bounce > 0 && parts.includes(SPINNING) !== spins)) return dressing;
      if (!parts.every((part) => part === SPINNING || names.includes(part))) return dressing;
      return {
        ...text,
        uniforms: { ...uniforms, ...dressing.uniforms, uSuit: { value: new THREE.Vector4(bounce, Number(spill), tucked ? TUCK[tucked] : 0, dark) }, uSuitLook: { value: Array.from({ length: room }, (_, i) => Number(parts.includes(names[i] ?? ''))) } },
      };
    },
  };
}

const BLANK = { ink: { colour: 0, metalness: 0, roughness: 0, tone: 0 }, marks: [] } as const;
const NO_SPOKES = { ...SPIN.whole, arms: 0 } as const;

export interface CarSuits {
  readonly paint: Dressing;
  suit(material: THREE.MeshStandardMaterial): Suit | null;
}

export function carSuits(paint: Dressing, race: Dressing, worn: Dressing): CarSuits {
  const still = createWheelSpin(), brake = rotor(BARE);
  const clear = suit('clear', [PANE], { wears: ['glass', 'lamp'] }), lacquer = lacquered(race, suit('lacquer', [CARBON, LENS, PLASTIC, worn, LIGHT_BAR, STAYS_RED], { wears: ['plain', 'lamp'] })), cover = suit('cover', [lettered(BARE, paint, BLANK)], { wears: ['plain'] });
  const raw = suit('raw', [WELL, brake, drilled(BARE, still)], { wears: ['plain'] }), bare = suit('bare', [WELL, brake], { wears: ['plain'] }), tyre = suit('tyre', [WELL, rubber(BARE)], { spins: true, tucks: false });
  const wheel = suit('wheel', [discShade(BARE), WELL, spunSpokes(BARE, still, NO_SPOKES), spunHaze(BARE, still, NO_SPOKES)], { tucks: false });
  return {
    paint: lacquer.paint,
    suit(material) {
      if (material.vertexColors || !(material instanceof THREE.MeshPhysicalMaterial)) return null;
      if (material.name === TYRE.material) return tyre;
      if (material.name === FORGED.spokes) return material.map ? null : wheel;
      if (material.transparent) return clear;
      if (material.clearcoat > 0) return material.map ? lacquer.parts : cover;
      return material.map ? raw : bare;
    },
  };
}
