import * as THREE from 'three';
import type { Track } from '../../../sim/track.ts';
import { BRIDGE, bridgePlace } from './bridge-plan.ts';
import { CABLE_LIGHTS } from './cable-lights.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';

export const CABLE_SHINE = {
  held: 1,
  run: 0.000001,
  lamp: { gain: 0.14, soft: 0.06, air: [0.012, 0.17] },
  fire: { gain: 0.3, tight: 8, broad: 0.1, rise: 0.22, tall: 3.4, curve: 2 },
} as const;

export interface CableLine {
  readonly way: THREE.Vector3;
  readonly start: number;
}

export function cableLine(track: Track): CableLine {
  const place = bridgePlace(track), way = new THREE.Vector3().setFromMatrixColumn(place, 2);
  return { way, start: way.dot(new THREE.Vector3().setFromMatrixPosition(place)) + BRIDGE.anchors[0] };
}

export function cableShine(track: Track, fireReach: number): string {
  const { run, lamp, fire } = CABLE_SHINE, { pearl, pearlEvery, pearlLift, from } = CABLE_LIGHTS, { way, start } = cableLine(track), along = v(way.toArray());
  return `float cableShare = step(vMember.y, 0.5) * step(vPlate.z, 0.0) * step(${run.toFixed(6)}, vPlate.y), cableNight = cableShare * uTurn * uBaked;
if (cableNight > 0.0) {
  vec3 cableRise = inverseTransformDirection(nonPerturbedNormal, viewMatrix), cableLook = normalize(vMirage - cameraPosition);
  float cableAlong = (fract((dot(vMirage, ${along}) - ${n(start)}) / ${n(pearlEvery)} + 0.5) - 0.5) * ${n(pearlEvery)};
  vec3 cableLamp = vec3(0.0, ${n(pearlLift)}, 0.0) - ${along} * cableAlong - cableRise * ${n(BRIDGE.cable.radius)};
  float cableAway = dot(cableLamp, cableLamp) + ${n(lamp.soft)}, cableUp = cableRise.y * 0.5 + 0.5;
  totalEmissiveRadiance += diffuseColor.rgb * ${v(pearl.colour)} * (smoothstep(${n(from)}, 1.0, uTurn) * uBaked * (mix(${n(lamp.air[0])}, ${n(lamp.air[1])}, cableUp * cableUp) + ${n(lamp.gain)} * max(dot(cableRise, cableLamp), 0.0) / (cableAway * sqrt(cableAway))));
  if (uBlaze.r > 0.0) {
    vec3 cableBack = reflect(cableLook, cableRise), cableFire = uBlazeAt - vMirage;
    float cableToward = max(dot(normalize(cableBack.xz + vec2(0.0001)), normalize(cableFire.xz + vec2(0.0001))), 0.0);
    float cableEdge = pow(max(1.0 + dot(cableLook, cableRise), 0.0), ${n(fire.curve)}) * exp(-abs(cableBack.y - ${n(fire.rise)}) * ${n(fire.tall)});
    totalEmissiveRadiance += uBlaze * (cableNight * ${n(fire.gain)} * cableEdge * (pow(max(cableToward, 0.0), ${n(fire.tight)}) + ${n(fire.broad)} * cableToward) / (1.0 + dot(cableFire, cableFire) / ${n(fireReach ** 2)}));
  }
}`;
}

export function cableTurnedOut(geometry: THREE.BufferGeometry): THREE.BufferAttribute | null {
  const index = geometry.getIndex()?.clone() ?? null, plate = geometry.getAttribute('aPlate'), member = geometry.getAttribute('aMember');
  if (!index) return null;
  for (let i = 0; i < index.count; i += 3) {
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)] as const;
    if (!corners.every((at) => member.getY(at) < 0.5 && plate.getZ(at) <= 0) || !corners.some((at) => plate.getY(at) > CABLE_SHINE.run)) continue;
    index.setX(i + 1, corners[2]);
    index.setX(i + 2, corners[1]);
  }
  return index;
}

const DRAWN = '#include <opaque_fragment>';

export function keepsCableShape<T extends THREE.MeshStandardMaterial>(material: T): T {
  const compile = material.onBeforeCompile.bind(material), key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(DRAWN, `${DRAWN}\ngl_FragColor.a = 1.0 - ${n(CABLE_SHINE.held)} * cableShare;`);
  };
  material.customProgramCacheKey = () => `${key()}|cable`;
  return material;
}
