import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const generators = new WeakMap<THREE.WebGLRenderer, THREE.PMREMGenerator>();

function sharedGenerator(renderer: THREE.WebGLRenderer): THREE.PMREMGenerator {
  let generator = generators.get(renderer);
  if (!generator) {
    generator = new THREE.PMREMGenerator(renderer);
    generators.set(renderer, generator);
  }
  return generator;
}

export function skyEnvironment(renderer: THREE.WebGLRenderer, sky: THREE.Scene, sigma: number, near: number, far: number): THREE.Texture {
  return sharedGenerator(renderer).fromScene(sky, sigma, near, far).texture;
}

export function photoEnvironment(renderer: THREE.WebGLRenderer, photo: THREE.Texture): THREE.Texture {
  return sharedGenerator(renderer).fromEquirectangular(photo).texture;
}

const BLEND_VERTEX = `varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const BLEND_FRAGMENT = `uniform sampler2D tFrom;
uniform sampler2D tTo;
uniform float uShare;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(mix(texture2D(tFrom, vUv).rgb, texture2D(tTo, vUv).rgb, uShare), 1.0);
}`;

export interface PhotoBlendEnvironment {
  readonly texture: THREE.Texture;
  setShare(share: number): void;
  dispose(): void;
}

export function snapShare(share: number, step: number): number {
  return Math.min(1, Math.max(0, Math.round(share / step) * step));
}

export function photoBlendEnvironment(renderer: THREE.WebGLRenderer, from: THREE.DataTexture, to: THREE.DataTexture, step: number): PhotoBlendEnvironment {
  const target = new THREE.WebGLRenderTarget(from.image.width, from.image.height, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const share = { value: 0 };
  const material = new THREE.ShaderMaterial({
    uniforms: { tFrom: { value: from }, tTo: { value: to }, uShare: share },
    vertexShader: BLEND_VERTEX,
    fragmentShader: BLEND_FRAGMENT,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new FullScreenQuad(material);
  const draw = (cubeTarget: THREE.WebGLCubeRenderTarget | null): THREE.WebGLCubeRenderTarget => {
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    quad.render(renderer);
    renderer.setRenderTarget(previous);
    return sharedGenerator(renderer).fromEquirectangular(target.texture, cubeTarget);
  };
  const cube = draw(null);
  return {
    texture: cube.texture,
    setShare(next) {
      const snapped = snapShare(next, step);
      if (snapped === share.value) return;
      share.value = snapped;
      draw(cube);
    },
    dispose() {
      cube.dispose();
      target.dispose();
      material.dispose();
      quad.dispose();
    },
  };
}
