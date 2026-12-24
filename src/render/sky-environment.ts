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

const SKY_SIZE = 256;

export function skyEnvironment(renderer: THREE.WebGLRenderer, sky: THREE.Scene, sigma: number, near: number, far: number): THREE.Texture {
  return sharedGenerator(renderer).fromScene(sky, sigma, near, far, { size: SKY_SIZE }).texture;
}

export function cubeEnvironment(renderer: THREE.WebGLRenderer, cube: THREE.CubeTexture, into: THREE.WebGLCubeRenderTarget | null): THREE.WebGLCubeRenderTarget {
  return sharedGenerator(renderer).fromCubemap(cube, into);
}

const MIX_VERTEX = `varying vec3 vWay;
void main() {
  vWay = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const MIX_FRAGMENT = `uniform samplerCube tFrom;
uniform samplerCube tTo;
uniform float uShare;
uniform float uLevel;
varying vec3 vWay;
void main() {
  gl_FragColor = vec4(mix(textureLod(tFrom, vWay, uLevel).rgb, textureLod(tTo, vWay, uLevel).rgb, uShare), 1.0);
}`;

export interface SkyMix {
  readonly texture: THREE.Texture;
  show(from: THREE.Texture, to: THREE.Texture, share: number): void;
  dispose(): void;
}

export function skyMix(renderer: THREE.WebGLRenderer, like: THREE.Texture): SkyMix {
  const target = new THREE.WebGLCubeRenderTarget(SKY_SIZE, { minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: false, type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace, depthBuffer: false });
  target.texture.name = 'Mixed sky';
  target.texture.isPMREMTexture = true;
  target.texture.mipmaps = like.mipmaps;
  const levels = like.mipmaps.length, tFrom: THREE.IUniform<THREE.Texture | null> = { value: null }, tTo: THREE.IUniform<THREE.Texture | null> = { value: null }, uShare = { value: 0 }, uLevel = { value: 0 };
  const material = new THREE.ShaderMaterial({ uniforms: { tFrom, tTo, uShare, uLevel }, vertexShader: MIX_VERTEX, fragmentShader: MIX_FRAGMENT, side: THREE.BackSide, blending: THREE.NoBlending, depthTest: false, depthWrite: false });
  const box = new THREE.Mesh(new THREE.BoxGeometry(5, 5, 5), material), camera = new THREE.CubeCamera(1, 10, target);
  return {
    texture: target.texture,
    show(from, to, share) {
      if (tFrom.value === from && tTo.value === to && uShare.value === share) return;
      tFrom.value = from;
      tTo.value = to;
      uShare.value = share;
      for (let level = 0; level < levels; level++) {
        const size = SKY_SIZE >> level;
        uLevel.value = camera.activeMipmapLevel = level;
        target.viewport.set(0, 0, size, size);
        camera.update(renderer, box);
      }
      target.viewport.set(0, 0, SKY_SIZE, SKY_SIZE);
    },
    dispose() {
      target.dispose();
      box.geometry.dispose();
      material.dispose();
    },
  };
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
