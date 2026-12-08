import * as THREE from 'three';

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
