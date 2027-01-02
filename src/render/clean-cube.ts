import * as THREE from 'three';
import { finiteRgb } from './lens-pass.ts';

export const CLEAN_CUBE = { brightest: 240 } as const;

const VERTEX = `varying vec3 vWay;
void main() {
  vWay = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const CLEAN_FRAGMENT = `uniform samplerCube tFrom;
varying vec3 vWay;
void main() {
  vec3 seen = textureLod(tFrom, vWay, 0.0).rgb;
  gl_FragColor = vec4(${finiteRgb('seen', CLEAN_CUBE.brightest)}, 1.0);
}`;

export interface CleanCube {
  wash(renderer: THREE.WebGLRenderer, from: THREE.CubeTexture): THREE.CubeTexture;
  release(): void;
  dispose(): void;
}

export function createCleanCube(size: number): CleanCube {
  const target = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter, colorSpace: THREE.LinearSRGBColorSpace, depthBuffer: false });
  const tFrom: THREE.IUniform<THREE.CubeTexture | null> = { value: null }, material = new THREE.ShaderMaterial({ uniforms: { tFrom }, vertexShader: VERTEX, fragmentShader: CLEAN_FRAGMENT, side: THREE.BackSide, blending: THREE.NoBlending, depthTest: false, depthWrite: false });
  const box = new THREE.Mesh(new THREE.BoxGeometry(5, 5, 5), material), camera = new THREE.CubeCamera(1, 10, target);
  return {
    wash(renderer, from) {
      tFrom.value = from;
      camera.update(renderer, box);
      return target.texture;
    },
    release() {
      tFrom.value = null;
      target.dispose();
    },
    dispose() {
      tFrom.value = null;
      target.dispose();
      box.geometry.dispose();
      material.dispose();
    },
  };
}
