import type * as THREE from 'three';

export const SHARPEN = { seconds: 0.9, open: -1000 } as const;

export type Blur = (texture: THREE.Texture, level: number) => void;

export interface Sharpener {
  begin(texture: THREE.Texture, size: number): void;
  step(dt: number): void;
}

const heldBy = (known: unknown): WebGLTexture | null => typeof known === 'object' && known !== null && '__webglTexture' in known && known.__webglTexture instanceof WebGLTexture ? known.__webglTexture : null;

export function mipBlur(renderer: Pick<THREE.WebGLRenderer, 'getContext' | 'properties' | 'state'>): Blur {
  return (texture, level) => {
    const gl = renderer.getContext(), held = heldBy(renderer.properties.get(texture));
    if (!held || !(gl instanceof WebGL2RenderingContext)) return;
    renderer.state.bindTexture(gl.TEXTURE_2D, held);
    gl.texParameterf(gl.TEXTURE_2D, gl.TEXTURE_MIN_LOD, level);
  };
}

export function createSharpener(blur: Blur): Sharpener {
  const coming = new Map<THREE.Texture, { readonly levels: number; age: number }>();
  return {
    begin(texture, size) {
      const levels = Math.log2(Math.max(size, 1));
      coming.set(texture, { levels, age: 0 });
      blur(texture, levels);
    },
    step(dt) {
      for (const [texture, picture] of coming) {
        picture.age += dt;
        const left = 1 - picture.age / SHARPEN.seconds;
        blur(texture, left > 0 ? picture.levels * left : SHARPEN.open);
        if (left <= 0) coming.delete(texture);
      }
    },
  };
}
