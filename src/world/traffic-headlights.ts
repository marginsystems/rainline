import * as THREE from 'three';

const HEADLIGHT = {
  minPixels: 3.5,
  minDivisor: 0.0001,
} as const;

export function trafficHeadlightMaterial(map: THREE.Texture, colour: THREE.Color): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({
    map, color: colour, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const viewport = new THREE.Vector4();
  material.onBeforeRender = renderer => { renderer.getCurrentViewport(viewport); };
  material.onBeforeCompile = shader => {
    shader.uniforms['lampViewport'] = { value: viewport };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform vec4 lampViewport;
        varying float lampCoverage;
        vec2 projectedAxis(vec4 axis, vec4 centre) {
          float w = max(centre.w, ${HEADLIGHT.minDivisor});
          vec4 delta = projectionMatrix * axis;
          return (delta.xy - centre.xy / w * delta.w) / w;
        }`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        mat4 lampView = modelViewMatrix * instanceMatrix;
        vec4 centre = projectionMatrix * lampView[3];
        vec2 across = projectedAxis(lampView[0], centre);
        vec2 up = projectedAxis(lampView[1], centre);
        vec2 pixels = vec2(length(across * lampViewport.zw), length(up * lampViewport.zw)) * 0.5;
        vec2 expand = max(vec2(1.0), vec2(${HEADLIGHT.minPixels}) / max(pixels, vec2(${HEADLIGHT.minDivisor})));
        gl_Position.xy += gl_Position.w * (position.x * across * (expand.x - 1.0) + position.y * up * (expand.y - 1.0));
        lampCoverage = 1.0 / (expand.x * expand.y);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float lampCoverage;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= lampCoverage;');
  };
  return material;
}
