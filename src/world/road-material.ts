import * as THREE from 'three';
import { finiteRgb } from '../render/lens-pass.ts';
import type { PlanarReflection } from '../render/reflection.ts';
import { surfaceMaps } from './surfaces.ts';

export const ROAD = {
  tileMetres: 6,
  tint: 0x84888d,
  environmentIntensity: 0.58,
} as const;

const ROAD_NOISE = `float roadHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float roadNoise(vec2 p){
  vec2 cell = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(roadHash(cell), roadHash(cell + vec2(1.0, 0.0)), f.x), mix(roadHash(cell + vec2(0.0, 1.0)), roadHash(cell + vec2(1.0, 1.0)), f.x), f.y);
}`;

const ROAD_PARS = `uniform sampler2D tReflection;
uniform float uWetness;
uniform float uMirror;
uniform float uMirrorGain;
uniform float uLaneWidth;
uniform float uRoadEdge;
varying vec4 vReflectionCoord;
varying vec3 vRoadWorld;
${ROAD_NOISE}`;

const ASPHALT = `vec2 roadMetres = vMapUv * ${ROAD.tileMetres.toFixed(1)};
float lanePosition = mod(abs(roadMetres.x), uLaneWidth) - uLaneWidth * 0.5;
float wheelPath = 1.0 - smoothstep(0.09, 0.57, abs(abs(lanePosition) - 0.81));
float shoulder = smoothstep(uRoadEdge - 0.65, uRoadEdge + 0.65, abs(roadMetres.x));
float drainage = roadNoise(roadMetres * vec2(0.83, 0.11));
float aggregate = roadNoise(vRoadWorld.xz * 1.3 + 17.0);
float pooling = drainage * 0.75 + aggregate * 0.25 + shoulder * 0.17 - wheelPath * 0.1;
float puddle = smoothstep(0.53, 0.83, pooling) * smoothstep(0.2, 0.94, uWetness);
float damp = uWetness * mix(0.67, 1.0, drainage);
#include <map_fragment>
diffuseColor.rgb *= mix(1.06, 0.65, damp) * (1.0 - wheelPath * 0.09 - puddle * 0.17) * mix(0.91, 1.1, aggregate);`;

const MALIBU_ASPHALT = `
float roadJoint = 1.0 - smoothstep(0.025, 0.085, abs(abs(roadMetres.x) - uRoadEdge + 0.43));
float patchedBinder = smoothstep(0.52, 0.79, roadNoise(vRoadWorld.xz * vec2(0.41, 0.97)));
float exposedStone = smoothstep(0.46, 0.76, roadNoise(vRoadWorld.xz * 5.8 + 31.0));
float fineGrit = roadNoise(vRoadWorld.xz * 18.0 + 7.0);
float vergeWear = smoothstep(0.45, 0.92, roadNoise(vRoadWorld.xz * 0.85 + 3.0)) * shoulder;
float waterCut = uWetness * (1.0 - shoulder * 0.55);
diffuseColor.rgb *= (1.0 - roadJoint * (0.14 + waterCut * 0.14)) * mix(0.88, 1.12, exposedStone) * mix(0.95, 1.06, fineGrit);
diffuseColor.rgb *= mix(1.0, 0.78 + waterCut * 0.1, patchedBinder);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.25, 0.21), vergeWear * 0.28 * (1.0 - uWetness * 0.4));
`;

const ROAD_REFLECTION = `if (uMirror > 0.0 && vReflectionCoord.w > 0.0) {
  vec3 roadView = normalize(cameraPosition - vRoadWorld);
  float roadFresnel = 0.025 + 0.975 * pow(max(1.0 - roadView.y, 0.0), 5.0);
  vec2 roadRipple = (texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0) * mix(0.033, 0.003, puddle);
  vec2 roadUv = vReflectionCoord.xy / max(vReflectionCoord.w, 0.0001) + roadRipple;
  vec2 roadBorder = smoothstep(vec2(0.0), vec2(0.016), min(roadUv, 1.0 - roadUv));
  vec3 roadSample = textureLod(tReflection, roadUv, mix(3.1, 0.12, puddle)).rgb;
  vec3 roadMirror = ${finiteRgb('roadSample')};
  outgoingLight += roadMirror * roadFresnel * mix(0.36, 1.12, puddle) * damp * uMirror * uMirrorGain * roadBorder.x * roadBorder.y;
}`;

export interface RoadSurface {
  readonly material: THREE.MeshStandardMaterial;
  readonly wetness: THREE.IUniform<number>;
}

export function createRoadSurface(reflection: PlanarReflection, laneWidth: number, edge: number, mirrorGain: number = 1, wornMalibu: boolean = false): RoadSurface {
  const wetness: THREE.IUniform<number> = { value: 1 };
  const material = new THREE.MeshStandardMaterial({
    ...surfaceMaps('asphalt'),
    color: ROAD.tint,
    roughness: 1,
    metalness: 0,
    envMapIntensity: ROAD.environmentIntensity,
  });
  material.customProgramCacheKey = () => wornMalibu ? 'malibu-worn-asphalt' : 'pbr-wet-road';
  material.onBeforeCompile = (shader) => {
    shader.uniforms['tReflection'] = { value: reflection.target.texture };
    shader.uniforms['uReflectionMatrix'] = { value: reflection.textureMatrix };
    shader.uniforms['uWetness'] = wetness;
    shader.uniforms['uMirror'] = reflection.strength;
    shader.uniforms['uMirrorGain'] = { value: mirrorGain };
    shader.uniforms['uLaneWidth'] = { value: laneWidth };
    shader.uniforms['uRoadEdge'] = { value: edge };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 uReflectionMatrix;\nvarying vec4 vReflectionCoord;\nvarying vec3 vRoadWorld;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvec4 roadWorld = modelMatrix * vec4(transformed, 1.0);\nvRoadWorld = roadWorld.xyz;\nvReflectionCoord = uReflectionMatrix * roadWorld;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${ROAD_PARS}`)
      .replace('#include <map_fragment>', ASPHALT + (wornMalibu ? MALIBU_ASPHALT : ''))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = max(mix(roughnessFactor * mix(1.0, 0.62, damp), 0.19, puddle), 0.19);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, puddle * 0.9));')
      .replace('#include <opaque_fragment>', `${ROAD_REFLECTION}\n#include <opaque_fragment>`);
  };
  return { material, wetness };
}

export function roadPaint(colour: number, roughness: number): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: colour, roughness, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPaintWorld;\nvarying float vPaintAcross;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vec4 paintPosition = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  paintPosition = instanceMatrix * paintPosition;
#endif
vPaintWorld = (modelMatrix * paintPosition).xz;
vPaintAcross = uv.x;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vPaintWorld;\nvarying float vPaintAcross;\n${ROAD_NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float flecks = roadNoise(vPaintWorld * 37.0);
float paintWeather = roadNoise(vPaintWorld * 3.6);
float edgeDistance = min(vPaintAcross, 1.0 - vPaintAcross);
float chipped = smoothstep(0.56, 0.82, flecks * 0.66 + paintWeather * 0.34 - edgeDistance * 0.32);
float nearPaint = 1.0 - smoothstep(0.015, 0.065, length(fwidth(vPaintWorld)));
diffuseColor.rgb = mix(diffuseColor.rgb * (0.8 + 0.2 * paintWeather), vec3(0.078, 0.079, 0.081), chipped * nearPaint * 0.85);`);
  };
  return material;
}
