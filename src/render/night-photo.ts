import * as THREE from 'three';
import { smoothstep } from '../../sim/math.ts';

export const LIME = {
  greenShare: [0.62, 0.86],
  blueShare: [0.35, 0.8],
  amber: [1, 0.62, 0.26],
} as const;

const RGBA = 4;
const LUMA = [0.2126, 0.7152, 0.0722] as const;
const luma = (red: number, green: number, blue: number): number => red * LUMA[0] + green * LUMA[1] + blue * LUMA[2];

export function warmLime(red: number, green: number, blue: number): readonly [number, number, number] {
  const peak = Math.max(red, green);
  if (peak <= 0) return [red, green, blue];
  const share = smoothstep(...LIME.greenShare, green / Math.max(red, green * LIME.greenShare[0])) * (1 - smoothstep(...LIME.blueShare, blue / peak));
  const [r, g, b] = LIME.amber, level = luma(red, green, blue) / luma(r, g, b);
  return [red + (level * r - red) * share, green + (level * g - green) * share, blue + (level * b - blue) * share];
}

export function warmNightPhoto(photo: THREE.DataTexture): void {
  const data = photo.image.data;
  if (!(data instanceof Uint16Array)) return;
  const { fromHalfFloat, toHalfFloat } = THREE.DataUtils;
  for (let i = 0; i < data.length; i += RGBA) {
    const [red, green, blue] = [fromHalfFloat(data[i] ?? 0), fromHalfFloat(data[i + 1] ?? 0), fromHalfFloat(data[i + 2] ?? 0)];
    const warmed = warmLime(red, green, blue);
    if (warmed[1] === green && warmed[2] === blue) continue;
    data[i] = toHalfFloat(warmed[0]);
    data[i + 1] = toHalfFloat(warmed[1]);
    data[i + 2] = toHalfFloat(warmed[2]);
  }
}
