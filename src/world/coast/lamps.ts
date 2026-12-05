import * as THREE from 'three';
import { fixtureOutput, TOWN_LAMPS, type LampProfile } from '../../../sim/world/town-fixtures.ts';
import { sampleAt, type Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { lightConeGeometry, lightConeMaterial } from '../light-cone.ts';
import { radialGlowTexture } from '../textures.ts';
import { beside, boxes, type BoxPlacement } from './ribbon.ts';

export const STREET_LAMP = {
  height: TOWN_LAMPS.height,
  postMetres: TOWN_LAMPS.postWidth,
  armMetres: 3.6,
  headSize: [1.2, 0.12, 0.36],
  colour: [3.4, 2.1, 0.8],
  postColour: 0x3a3d40,
  poolMetres: 26,
  poolStrength: 0.085,
  poolHeight: 0.008,
  coneRadius: 5,
  coneStrength: 0.1,
} as const;

export interface LampSpot {
  readonly index: number;
  readonly lateral: number;
  readonly base: number;
}

export interface StreetLamps {
  readonly group: THREE.Group;
  readonly overlays: THREE.Object3D[];
  setOutput(amount: number, seconds?: number): void;
}

export function buildStreetLamps(track: Track, spots: readonly LampSpot[], profiles?: readonly LampProfile[]): StreetLamps {
  const group = new THREE.Group();
  const posts: BoxPlacement[] = [], heads: BoxPlacement[] = [], repairDoors: BoxPlacement[] = [];
  const rgb: readonly [number, number, number] = profiles ? [1, 1, 1] : STREET_LAMP.colour;
  const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
    map: radialGlowTexture(), color: new THREE.Color().setRGB(rgb[0] * STREET_LAMP.poolStrength, rgb[1] * STREET_LAMP.poolStrength, rgb[2] * STREET_LAMP.poolStrength),
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  }), spots.length);
  const cones = new THREE.InstancedMesh(lightConeGeometry(STREET_LAMP.coneRadius, STREET_LAMP.height), lightConeMaterial(rgb, STREET_LAMP.coneStrength, profiles !== undefined), spots.length);
  const matrix = new THREE.Matrix4();
  spots.forEach((spot, i) => {
    const sample = sampleAt(track, spot.index);
    const inward = -Math.sign(spot.lateral);
    const headAt = spot.lateral + inward * STREET_LAMP.armMetres;
    const tall = STREET_LAMP.height - spot.base;
    posts.push(beside(sample, spot.lateral, spot.base + tall / 2, [STREET_LAMP.postMetres, tall, STREET_LAMP.postMetres]));
    posts.push(beside(sample, spot.lateral + (inward * STREET_LAMP.armMetres) / 2, STREET_LAMP.height, [STREET_LAMP.armMetres + STREET_LAMP.postMetres, 0.12, STREET_LAMP.postMetres]));
    if (profiles) {
      const base = spot.base;
      repairDoors.push(beside(sample, spot.lateral, base + TOWN_LAMPS.baseHeight / 2, [TOWN_LAMPS.baseWidth, TOWN_LAMPS.baseHeight, TOWN_LAMPS.baseWidth]));
      repairDoors.push(beside(sample, spot.lateral + inward * 0.105, base + 0.65, [0.063, 0.31, 0.135]));
    }
    heads.push(beside(sample, headAt, STREET_LAMP.height - 0.12, STREET_LAMP.headSize));
    const x = sample.x + sample.nx * headAt, z = sample.z + sample.nz * headAt;
    pools.setMatrixAt(i, matrix.makeScale(STREET_LAMP.poolMetres, 1, STREET_LAMP.poolMetres).setPosition(x, STREET_LAMP.poolHeight, z));
    cones.setMatrixAt(i, matrix.makeTranslation(x, STREET_LAMP.height - 0.2, z));
  });
  for (const overlay of [pools, cones]) {
    overlay.instanceMatrix.needsUpdate = true;
    overlay.frustumCulled = false;
    overlay.layers.set(UNREFLECTED_LAYER);
  }
  const frames = boxes(posts, new THREE.MeshStandardMaterial({ color: STREET_LAMP.postColour, metalness: 0.6, roughness: 0.55 }));
  frames.castShadow = true;
  const headMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...rgb) });
  const lit = boxes(heads, headMaterial);
  if (repairDoors.length > 0) group.add(boxes(repairDoors, new THREE.MeshStandardMaterial({ color: 0x626461, metalness: 0.42, roughness: 0.71 })));
  group.add(frames, lit, pools, cones);
  const previous = Array.from({ length: spots.length }, () => -1);
  const tint = new THREE.Color();
  const colored = [lit, pools, cones];
  const updateProfiles = (seconds: number): void => {
    if (!profiles) return;
    let first = spots.length, last = -1;
    profiles.forEach((profile, index) => {
      const intensity = fixtureOutput(profile, seconds);
      if (previous[index] === intensity || index >= spots.length) return;
      previous[index] = intensity;
      first = Math.min(first, index); last = Math.max(last, index);
      tint.setRGB(...profile.colour).multiplyScalar(intensity);
      pools.setColorAt(index, tint);
      cones.setColorAt(index, tint);
      tint.addScalar(0.085);
      lit.setColorAt(index, tint);
    });
    if (last < first) return;
    for (const batch of colored) {
      const colors = batch.instanceColor;
      if (!colors) continue;
      colors.clearUpdateRanges();
      colors.addUpdateRange(first * 3, (last - first + 1) * 3);
      colors.needsUpdate = true;
    }
  };
  updateProfiles(0);
  let poolsDrawn = false, conesDrawn = false;
  pools.onAfterRender = () => { poolsDrawn = true; };
  cones.onAfterRender = () => { conesDrawn = true; };
  return {
    group, overlays: [pools, cones],
    setOutput(amount, seconds = 0) {
      const on = amount > 0.015;
      pools.visible = on || !poolsDrawn;
      cones.visible = on || !conesDrawn;
      if (profiles) {
        headMaterial.color.setScalar(Math.max(0.06, amount));
        if (on) updateProfiles(seconds);
      } else {
        const [r, g, b] = STREET_LAMP.colour;
        headMaterial.color.setRGB(r * amount + 0.042, g * amount + 0.042, b * amount + 0.042);
      }
      const shown = on ? amount : 0;
      pools.material.opacity = shown;
      const material = cones.material;
      if (material instanceof THREE.ShaderMaterial && material.uniforms.uStrength) material.uniforms.uStrength.value = STREET_LAMP.coneStrength * shown;
    },
  };
}
