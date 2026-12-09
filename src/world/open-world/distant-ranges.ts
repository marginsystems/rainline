import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../sim/math.ts';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { shoreAt } from '../../../sim/world/world.ts';
import { ELEVATION, ELEVATION_DATA } from './malibu-elevation-data.ts';

export const DISTANT_RANGES = {
  across: [-2850, 2880],
  along: [-2040, 643],
  skirt: 260,
  cityClearance: 22,
  foothillFeather: 255,
  coastalFeather: 95,
  heightScale: 0.63,
  belowGrade: -12,
  chaparral: [0.098, 0.101, 0.070],
  dryGrass: [0.27, 0.227, 0.148],
  exposedRock: [0.224, 0.202, 0.173],
  grassSlope: [0.76, 0.96],
  rockSlope: [0.38, 0.75],
  heightDryness: [110, 265],
  gullyShade: [0.76, 1.15],
  gullyGain: 0.052,
  hazeFloor: 0.11,
  hazeDepth: [360, 1400],
  lowHaze: 0.17,
  lowHazeMetres: 180,
} as const;

const elevations = atob(ELEVATION_DATA);

export function elevationAt(column: number, row: number): number {
  return elevations.charCodeAt(row * ELEVATION.columns + column) * ELEVATION.metresPerLevel;
}

export function backdropHeight(x: number, z: number, sourceMetres: number): number {
  const { minX, maxX, minZ } = MALIBU.bounds;
  const look = DISTANT_RANGES;
  const outside = Math.max(minX - x, x - maxX, minZ - z);
  const inland = 1 - smoothstep(shoreAt(MALIBU, x) - look.coastalFeather, shoreAt(MALIBU, x), z);
  const edge = Math.min(x - look.across[0], look.across[1] - x, z - look.along[0], look.along[1] - z);
  const boundary = smoothstep(look.cityClearance, look.cityClearance + look.foothillFeather, outside) * smoothstep(0, look.skirt, edge);
  return lerp(look.belowGrade, sourceMetres * look.heightScale, boundary * inland);
}

export function distantRangeGeometry(): THREE.BufferGeometry {
  const { columns, rows } = ELEVATION;
  const look = DISTANT_RANGES;
  const positions = new Float32Array(columns * rows * 3);
  const indices: number[] = [];
  for (let row = 0; row < rows; row++) {
    const z = lerp(...look.along, row / (rows - 1));
    for (let column = 0; column < columns; column++) {
      const x = lerp(...look.across, column / (columns - 1));
      const index = row * columns + column;
      positions.set([x, backdropHeight(x, z, elevationAt(column, row)), z], index * 3);
      if (column + 1 < columns && row + 1 < rows) {
        indices.push(index, index + columns, index + 1, index + 1, index + columns, index + columns + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute('normal');
  const colours = new Float32Array(positions.length);
  const chaparral = new THREE.Color(...look.chaparral), dry = new THREE.Color(...look.dryGrass), rock = new THREE.Color(...look.exposedRock);
  const colour = new THREE.Color();
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const vertex = row * columns + column;
      const height = elevationAt(column, row);
      const flat = normals.getY(vertex);
      const ridge = row > 0 && row < rows - 1 && column > 0 && column < columns - 1
        ? height - (elevationAt(column - 1, row) + elevationAt(column + 1, row) + elevationAt(column, row - 1) + elevationAt(column, row + 1)) / 4 : 0;
      const dryness = smoothstep(...look.heightDryness, height);
      const grass = smoothstep(...look.grassSlope, flat) * lerp(0.35, 0.88, dryness);
      const bare = 1 - smoothstep(...look.rockSlope, flat);
      colour.copy(chaparral).lerp(dry, grass).lerp(rock, bare).multiplyScalar(clamp(1 + ridge * look.gullyGain, ...look.gullyShade));
      colours.set([colour.r, colour.g, colour.b], vertex * 3);
    }
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return geometry;
}

export const RANGE_HAZE = `#ifdef USE_FOG
#ifdef FOG_EXP2
float rangeFog = fogDensity * vFogDepth;
float rangeHaze = 1.0 - exp(-rangeFog * rangeFog);
#else
float rangeHaze = smoothstep(fogNear, fogFar, vFogDepth);
#endif
float rangeDistanceHaze = smoothstep(${DISTANT_RANGES.hazeDepth.map((value) => value.toFixed(1)).join(', ')}, vFogDepth);
rangeHaze = mix(${DISTANT_RANGES.hazeFloor}, 1.0, rangeHaze) + rangeDistanceHaze * (1.0 - rangeHaze) * 0.13;
rangeHaze += (1.0 - rangeHaze) * ${DISTANT_RANGES.lowHaze} * (1.0 - smoothstep(0.0, ${DISTANT_RANGES.lowHazeMetres.toFixed(1)}, vRangeHeight));
gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, rangeHaze);
#endif`;

export function buildDistantRanges(): THREE.Mesh {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.customProgramCacheKey = () => 'malibu-surveyed-range';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vRangeHeight;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRangeHeight = position.y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vRangeHeight;')
      .replace('#include <fog_fragment>', RANGE_HAZE);
  };
  const mesh = new THREE.Mesh(distantRangeGeometry(), material);
  mesh.name = 'Malibu surveyed mountain backdrop';
  return mesh;
}
