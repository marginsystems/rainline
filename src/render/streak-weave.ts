import type * as THREE from 'three';

export const WEAVE = { from: 2.5, to: 8, whole: [0.76, 0.99] } as const;

const share = ([from, to]: readonly [number, number], value: string): string => `smoothstep(${from.toFixed(2)}, ${to.toFixed(2)}, ${value})`;

export const STREAK_MARK = 'float streaked = 0.0;';
export const streakShare = (pixels: string): string => share([WEAVE.from, WEAVE.to], pixels);
export const markStreak = (pixels: string): string => `streaked = ${streakShare(pixels)};`;
export const UNWEAVE = `if (uWeave > 0.5) {
  vec4 woven = texture2D( tDiffuse, vUv + 0.5 / uWeaveSize );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, woven.rgb, ${share(WEAVE.whole, 'woven.a')} );
}
gl_FragColor.a = 1.0;`;

export function unweaveOutput(material: THREE.ShaderMaterial, read: string, screen: THREE.Vector2): (blurs: boolean) => void {
  if (!material.fragmentShader.includes(read)) throw new Error('streak weave: the output no longer reads the picture as expected');
  const weave: THREE.IUniform<number> = { value: 0 };
  Object.assign(material.uniforms, { uWeave: weave, uWeaveSize: { value: screen } });
  material.fragmentShader = material.fragmentShader.replace('void main()', 'uniform float uWeave;\nuniform vec2 uWeaveSize;\nvoid main()').replace(read, `${read}\n${UNWEAVE}`);
  return (blurs) => { weave.value = blurs ? 1 : 0; };
}
