import * as THREE from 'three';
import type { Dressing } from './car-coat.ts';
import { paintedTexture } from './textures.ts';

export const PLATE = {
  centre: [0, 0.409],
  size: [0.36, 0.092],
  pixels: [1024, 262],
  text: 'RL 061',
  ground: '#e9e8e0',
  ink: '#11161d',
  band: '#c8420f',
  bandShare: 0.085,
  letterShare: 0.7,
  lampX: 0.115,
  lampReach: 0.085,
  lampGlow: 0.85,
  lampBase: 0.16,
} as const;

export const WEAVE = {
  tow: 0.0085,
  dark: 0.011,
  light: 0.05,
  tilt: 0.16,
  fadeFrom: 0.28,
  fadeTo: 0.62,
} as const;

export const TAIL_LAMP = {
  core: 2.1,
  coreBrake: 2.2,
  lens: 0.2,
  lensBrake: 1.1,
  day: 1.35,
  rib: 0.0125,
  ribFloor: 0.42,
  plate: 1.5,
} as const;

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const vec2 = (value: readonly number[]): string => `vec2(${value.map(glsl).join(', ')})`;

export const CARBON: Dressing = {
  key: 'carbon',
  declare: '',
  uniforms: {},
  spill: true,
  surface: `
vec3 weaveWay = abs(normalize(vRestNormal));
vec2 weavePlace = (weaveWay.y > max(weaveWay.x, weaveWay.z) ? vRest.xz : weaveWay.x > weaveWay.z ? vRest.zy : vRest.xy) / ${glsl(WEAVE.tow)};
vec2 weaveStep = fwidth(weavePlace);
float weaveShow = 1.0 - smoothstep(${glsl(WEAVE.fadeFrom)}, ${glsl(WEAVE.fadeTo)}, max(weaveStep.x, weaveStep.y));
vec2 weaveCell = floor(weavePlace), weaveIn = fract(weavePlace) - 0.5;
float weaveOver = step(mod(weaveCell.x - weaveCell.y, 4.0), 1.5);
float weaveRound = 1.0 - 1.6 * (weaveOver > 0.5 ? weaveIn.x * weaveIn.x : weaveIn.y * weaveIn.y);
diffuseColor.rgb = vec3(mix(${glsl((WEAVE.dark + WEAVE.light) / 2)}, mix(${glsl(WEAVE.dark)}, ${glsl(WEAVE.light)}, weaveOver) * weaveRound, weaveShow));
normal = normalize(normal + mat3(viewMatrix) * (weaveOver > 0.5 ? vec3(weaveIn.x, 0.0, 0.0) : vec3(0.0, weaveIn.y, 0.0)) * ${glsl(WEAVE.tilt)} * weaveShow);`,
};

export const LENS: Dressing = {
  key: 'lens',
  declare: '',
  uniforms: {},
  spill: false,
  surface: `
float ribPlace = (abs(vRest.x) + vRest.y * 0.6) / ${glsl(TAIL_LAMP.rib)};
float ribShow = 1.0 - smoothstep(0.3, 0.7, fwidth(ribPlace));
float rib = abs(fract(ribPlace) - 0.5) * 2.0;
totalEmissiveRadiance *= mix(${glsl((1 + TAIL_LAMP.ribFloor) / 2)}, mix(${glsl(TAIL_LAMP.ribFloor)}, 1.0, smoothstep(0.15, 0.5, rib)), ribShow);`,
};

export const CLEAR: Dressing = { key: 'clear', declare: '', surface: '', uniforms: {}, spill: false };

export function plateTexture(): THREE.CanvasTexture {
  const [width, height] = PLATE.pixels;
  const texture = paintedTexture(width, height, (context) => {
    context.fillStyle = PLATE.ground;
    context.fillRect(0, 0, width, height);
    context.fillStyle = PLATE.band;
    context.fillRect(0, 0, width * PLATE.bandShare, height);
    context.fillStyle = PLATE.ink;
    context.textAlign = 'center';
    context.textBaseline = 'alphabetic';
    context.font = `800 ${height}px "Barlow Condensed", "Arial Narrow", sans-serif`;
    const size = context.measureText(PLATE.text), tall = size.actualBoundingBoxAscent;
    const scale = tall > 0 ? height * PLATE.letterShare / tall : 1;
    context.translate(width * (1 + PLATE.bandShare) / 2, height * (1 + PLATE.letterShare) / 2);
    context.scale(scale * 1.12, scale);
    context.fillText(PLATE.text, 0, 0);
  });
  texture.anisotropy = 16;
  return texture;
}

export function plateDressing(texture: THREE.Texture): Dressing {
  return {
    key: 'plate',
    declare: 'uniform sampler2D tPlate;',
    uniforms: { tPlate: { value: texture } },
    spill: false,
    surface: `
vec2 platePlace = (vec2(-vRest.x, vRest.y) - ${vec2(PLATE.centre)}) / ${vec2(PLATE.size)} + 0.5;
diffuseColor.rgb = texture2D(tPlate, platePlace).rgb;
float plateDrop = 1.0 - clamp(platePlace.y, 0.0, 1.0), plateNear = (abs(vRest.x) - ${glsl(PLATE.lampX)}) / ${glsl(PLATE.lampReach)};
totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.93, 0.8) * uCarNight * (${glsl(PLATE.lampBase)} + ${glsl(PLATE.lampGlow)} * exp(-plateNear * plateNear - plateDrop * plateDrop * 2.5));`,
  };
}
