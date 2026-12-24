import * as THREE from 'three';

type ShadowRenderer = Pick<THREE.WebGLRenderer, 'shadowMap' | 'getContext' | 'getRenderTarget' | 'getActiveCubeFace' | 'getActiveMipmapLevel' | 'setRenderTarget'>;

function dropColour(renderer: ShadowRenderer, map: THREE.WebGLRenderTarget): void {
  const gl = renderer.getContext(), target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), level = renderer.getActiveMipmapLevel();
  renderer.setRenderTarget(map);
  gl.deleteTexture(gl.getFramebufferAttachmentParameter(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.FRAMEBUFFER_ATTACHMENT_OBJECT_NAME));
  renderer.setRenderTarget(target, face, level);
}

export function keepShadowDepthOnly(renderer: ShadowRenderer): void {
  const { shadowMap } = renderer, draw = shadowMap.render, nothing = new THREE.Scene();
  shadowMap.render = (lights, scene, camera) => {
    const due = shadowMap.autoUpdate || shadowMap.needsUpdate, unmade = due && shadowMap.type !== THREE.VSMShadowMap ? lights.flatMap((light) => (light instanceof THREE.DirectionalLight || light instanceof THREE.SpotLight) && !light.shadow.map ? [light.shadow] : []) : [];
    if (unmade.length > 0) {
      draw.call(shadowMap, lights, nothing, camera);
      for (const { map } of unmade) if (map instanceof THREE.WebGLRenderTarget) dropColour(renderer, map);
      shadowMap.needsUpdate = true;
    }
    draw.call(shadowMap, lights, scene, camera);
  };
}
