import type * as THREE from 'three';

export const INSIDE_VIEW = { nearMetres: [1.3, 2.3] } as const;

const RESULT = 'gl_FragColor = FRAGMENT_OUTPUT;';

export class InsideView {
  readonly occlusion: THREE.IUniform<number> = { value: 0 };
  rain = 0;
  shade = 0;
  blurs = false;

  get share(): number {
    return this.occlusion.value;
  }

  set share(share: number) {
    this.occlusion.value = share;
  }

  get focus(): number {
    return this.blurs ? this.share : 0;
  }

  exposed(exposure: number): number {
    return exposure * (1 - this.shade);
  }

  drops(rain: number): number {
    this.rain = rain;
    return rain * (1 - this.share);
  }
}

export function clearNearby(source: string): string {
  if (!source.includes(RESULT) || !source.includes('vec3 viewPos')) throw new Error('the ambient occlusion shader no longer ends the known way');
  const [from, to] = INSIDE_VIEW.nearMetres;
  return `uniform float uInsideView;\n${source.replace(RESULT, `ao = mix(ao, 1.0, uInsideView * (1.0 - smoothstep(${from.toFixed(2)}, ${to.toFixed(2)}, -viewPos.z)));\n${RESULT}`)}`;
}

export function clearsNearby(material: THREE.ShaderMaterial, inside: InsideView): void {
  material.uniforms['uInsideView'] = inside.occlusion;
  material.fragmentShader = clearNearby(material.fragmentShader);
  material.needsUpdate = true;
}
