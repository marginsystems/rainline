import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { SMAABlendShader } from 'three/examples/jsm/shaders/SMAAShader.js';

function held<Part extends object>(owner: object | undefined, name: string, kind: new (...args: never[]) => Part): Part {
  const part: unknown = owner && Reflect.get(owner, name);
  if (!(part instanceof kind)) throw new Error(`edge smoothing: SMAAPass no longer holds ${name}`);
  return part;
}

export class EdgeWeightsPass extends SMAAPass {
  override readonly needsSwap = false;
  readonly weights = held(this, '_weightsRT', THREE.WebGLRenderTarget);
  readonly edges = held(this, '_edgesRT', THREE.WebGLRenderTarget);
  readonly texel = held(held(this, '_materialBlend', THREE.ShaderMaterial).uniforms.resolution, 'value', THREE.Vector2);
  private readonly find = held(this, '_materialEdges', THREE.ShaderMaterial);
  private readonly weigh = held(this, '_materialWeights', THREE.ShaderMaterial);
  private readonly quad = new FullScreenQuad();

  constructor() {
    super();
    this.edges.texture.type = THREE.UnsignedByteType;
    this.edges.texture.format = THREE.RGFormat;
  }

  override render(renderer: THREE.WebGLRenderer, _writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    const seen = this.find.uniforms.tDiffuse;
    if (seen) seen.value = readBuffer.texture;
    for (const [material, target] of [[this.find, this.edges], [this.weigh, this.weights]] as const) {
      this.quad.material = material;
      renderer.setRenderTarget(target);
      this.quad.render(renderer);
    }
  }

  override dispose(): void {
    super.dispose();
    this.quad.dispose();
  }
}

const PLAIN_READ = 'gl_FragColor = texture2D( tDiffuse, vUv );';
export const SMOOTH_READ = `gl_FragColor = uSmooth > 0.5 ? SMAANeighborhoodBlendingPS( vUv, vOffset, tDiffuse, tWeights ) : texture2D( tDiffuse, vUv );`;

function between(source: string, from: string, until: string): string {
  const start = source.indexOf(from), end = source.indexOf(until, start);
  if (start < 0 || end < 0) throw new Error(`edge smoothing: the SMAA blend shader no longer contains ${from}`);
  return source.slice(start, end);
}

export function smoothOutput(material: THREE.ShaderMaterial): (pass: EdgeWeightsPass | null) => void {
  const { vertexShader, fragmentShader } = material, corner = between(SMAABlendShader.vertexShader, 'void SMAANeighborhoodBlendingVS', 'void main()'), blend = between(SMAABlendShader.fragmentShader, 'vec4 SMAANeighborhoodBlendingPS', 'void main()');
  if (!fragmentShader.includes(PLAIN_READ) || !vertexShader.includes('vUv = uv;')) throw new Error('edge smoothing: OutputPass no longer reads tDiffuse at vUv');
  const smooth: THREE.IUniform<number> = { value: 0 }, weights: THREE.IUniform<THREE.Texture | null> = { value: null }, texel: THREE.IUniform<THREE.Vector2> = { value: new THREE.Vector2(1, 1) }, declared = 'uniform vec2 resolution;\nvarying vec4 vOffset[ 2 ];\n';
  Object.assign(material.uniforms, { uSmooth: smooth, tWeights: weights, resolution: texel });
  material.vertexShader = vertexShader.replace('void main()', `${declared}${corner}void main()`).replace('vUv = uv;', 'vUv = uv;\nSMAANeighborhoodBlendingVS( vUv );');
  material.fragmentShader = fragmentShader.replace('void main()', `${declared}uniform float uSmooth;\nuniform sampler2D tWeights;\n${blend}void main()`).replace(PLAIN_READ, SMOOTH_READ);
  return (pass) => {
    smooth.value = pass ? 1 : 0;
    weights.value = pass?.weights.texture ?? null;
    if (pass) texel.value = pass.texel;
  };
}
