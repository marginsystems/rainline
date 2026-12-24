import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { keepShadowDepthOnly } from './shadow-depth.ts';

function stand(type: THREE.ShadowMapType = THREE.PCFShadowMap) {
  const colours = new Map<THREE.RenderTarget, object>(), told: string[] = [], deleted: unknown[] = [], screen = new THREE.WebGLRenderTarget(8, 8), camera = new THREE.PerspectiveCamera(), full = new THREE.Scene().add(new THREE.Mesh());
  let bound: { target: THREE.WebGLRenderTarget | null; face: number; level: number } = { target: screen, face: 3, level: 2 };
  const { FRAMEBUFFER, COLOR_ATTACHMENT0, FRAMEBUFFER_ATTACHMENT_OBJECT_NAME } = { FRAMEBUFFER: 36160, COLOR_ATTACHMENT0: 36064, FRAMEBUFFER_ATTACHMENT_OBJECT_NAME: 36049 } as const;
  const gl: Partial<WebGL2RenderingContext> = {
    FRAMEBUFFER, COLOR_ATTACHMENT0, FRAMEBUFFER_ATTACHMENT_OBJECT_NAME,
    getFramebufferAttachmentParameter: (frame, place, what) => frame === FRAMEBUFFER && place === COLOR_ATTACHMENT0 && what === FRAMEBUFFER_ATTACHMENT_OBJECT_NAME && bound.target ? colours.get(bound.target) : null,
    deleteTexture: (texture) => { told.push('colour dropped'); deleted.push(texture); },
  };
  const shadowMap = {
    enabled: true, autoUpdate: false, needsUpdate: false, type,
    render(this: { needsUpdate: boolean }, lights: THREE.Light[], scene: THREE.Scene) {
      if (!this.needsUpdate) return;
      this.needsUpdate = false;
      told.push(scene.children.length > 0 ? 'drawn' : 'made');
      for (const light of lights) if (light instanceof THREE.DirectionalLight || light instanceof THREE.SpotLight) {
        light.shadow.map ??= new THREE.WebGLRenderTarget(4, 4);
        if (!colours.has(light.shadow.map)) colours.set(light.shadow.map, { of: light.shadow.map });
      }
    },
  };
  const renderer = Object.assign(Object.create(THREE.WebGLRenderer.prototype) as THREE.WebGLRenderer, {
    shadowMap,
    getContext: () => gl,
    getRenderTarget: () => bound.target,
    getActiveCubeFace: () => bound.face,
    getActiveMipmapLevel: () => bound.level,
    setRenderTarget: (target: THREE.WebGLRenderTarget | null, face = 0, level = 0) => { bound = { target, face, level }; },
  });
  keepShadowDepthOnly(renderer);
  return { told, deleted, colours, screen, bound: () => bound, draw: (lights: THREE.Light[], due = true) => { shadowMap.needsUpdate = due; renderer.shadowMap.render(lights, full, camera); } };
}

test('a new shadow map loses its colour picture before anything is drawn into it', () => {
  const { draw, told, deleted, colours } = stand(), sun = new THREE.DirectionalLight();
  draw([sun]);
  assert.deepEqual(told, ['made', 'colour dropped', 'drawn']);
  assert.ok(sun.shadow.map);
  assert.deepEqual(deleted, [colours.get(sun.shadow.map)]);
  draw([sun]);
  assert.deepEqual(told.slice(3), ['drawn']);
});

test('a map of another size loses its colour too', () => {
  const { draw, deleted, colours } = stand(), sun = new THREE.DirectionalLight();
  draw([sun]);
  sun.shadow.map = null;
  draw([sun]);
  assert.ok(sun.shadow.map);
  assert.deepEqual(deleted.slice(1), [colours.get(sun.shadow.map)]);
});

test('the picture that was being drawn is selected again', () => {
  const { draw, bound, screen } = stand();
  draw([new THREE.SpotLight()]);
  assert.deepEqual(bound(), { target: screen, face: 3, level: 2 });
});

test('nothing is made while no shadow is due', () => {
  const { draw, told } = stand(), sun = new THREE.DirectionalLight();
  draw([sun], false);
  assert.deepEqual([told, sun.shadow.map], [[], null]);
});

test('a lamp with six maps and soft shadows kept in colour stay as they are', () => {
  const { draw, told } = stand(), soft = stand(THREE.VSMShadowMap);
  draw([new THREE.PointLight(), new THREE.AmbientLight()]);
  soft.draw([new THREE.DirectionalLight()]);
  assert.deepEqual([told, soft.told], [['drawn'], ['drawn']]);
});
