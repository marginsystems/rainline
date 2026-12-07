import * as THREE from 'three';

import type { CoastLightingMode } from './lighting-mode.ts';

const BAKE = {
  atlas: 'lighting/coast-portal.png',
  lamps: 'lighting/coast-lamps.png',
  lampRange: 4,
  sun: 'lighting/coast-sun.png',
  coordinates: 'lighting/coast-portal.bin',
  manifest: 'lighting/coast-portal.json',
  recordBytes: 16,
  firstUvByte: 4,
  uvBytes: 4,
  maxU16: 65535,
  startX: 900,
  endX: 1200,
  fadeMetres: 12,
} as const;

interface Chart {
  readonly rest: number[];
  readonly patch: THREE.BufferGeometry;
}

function unpackChart(source: THREE.BufferGeometry, data: DataView, start: number, count: number): Chart {
  const index = source.index;
  const vertexCount = index?.count ?? source.getAttribute('position').count;
  const selected = new Set<number>();
  const vertices: number[] = [];
  const uv: number[] = [];
  for (let i = 0; i < count; i++) {
    const offset = start + i * BAKE.recordBytes;
    const triangle = data.getUint32(offset, true);
    if (triangle * 3 + 2 >= vertexCount || selected.has(triangle)) throw new Error('Stale coast lightmap topology');
    selected.add(triangle);
    for (let corner = 0; corner < 3; corner++) {
      const slot = triangle * 3 + corner;
      const address = offset + BAKE.firstUvByte + corner * BAKE.uvBytes;
      vertices.push(index?.getX(slot) ?? slot);
      uv.push(data.getUint16(address, true) / BAKE.maxU16, data.getUint16(address + 2, true) / BAKE.maxU16);
    }
  }
  const patch = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) {
    const values = new Float32Array(vertices.length * attribute.itemSize);
    vertices.forEach((vertex, i) => {
      for (let c = 0; c < attribute.itemSize; c++) values[i * attribute.itemSize + c] = attribute.getComponent(vertex, c);
    });
    patch.setAttribute(name, new THREE.BufferAttribute(values, attribute.itemSize));
  }
  patch.setAttribute('uv1', new THREE.Float32BufferAttribute(uv, 2));
  const rest: number[] = [];
  for (let i = 0; i < vertexCount; i++) if (!selected.has(Math.floor(i / 3))) rest.push(index?.getX(i) ?? i);
  return { rest, patch };
}

function receiverMaterial(base: THREE.MeshStandardMaterial, atlas: THREE.Texture, lamps: THREE.Texture, mask: THREE.Texture | null, sky: THREE.IUniform<number>): THREE.MeshStandardMaterial {
  const material = base.clone();
  material.lightMap = atlas;
  material.lightMapIntensity = Math.PI;
  const key = base.customProgramCacheKey();
  material.customProgramCacheKey = () => key + (mask ? '-fixed-bake' : '-sky-bake');
  material.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer);
    shader.uniforms['coastSkyStrength'] = sky;
    shader.uniforms['coastLampMap'] = { value: lamps };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vCoastX;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCoastX = position.x;');
    const directional = THREE.ShaderChunk.lights_fragment_begin;
    let begin = directional.replace('+= getHemisphereLightIrradiance', '+= (1.0 - bakeWeight) * getHemisphereLightIrradiance');
    if (mask) {
      shader.uniforms['coastSunMask'] = { value: mask };
      begin = begin.replace(/directLight\.color \*= (.*getShadow\( directionalShadowMap.*);/, 'directLight.color *= min(bakedSun, $1);\n#else\n directLight.color *= bakedSun;');
    }
    const maps = THREE.ShaderChunk.lights_fragment_maps
      .replace('irradiance += lightMapIrradiance;', `vec3 lamp = texture2D(coastLampMap, vLightMapUv).rgb;
        irradiance += bakeWeight * (coastSkyStrength * lightMapIrradiance + lightMapIntensity * ${BAKE.lampRange.toFixed(1)} * lamp * lamp);`)
      .replace('iblIrradiance += getIBLIrradiance', 'iblIrradiance += (1.0 - bakeWeight) * getIBLIrradiance');
    const variables = `float bakeWeight = smoothstep(0.0, ${BAKE.fadeMetres.toFixed(1)}, min(vCoastX - ${BAKE.startX.toFixed(1)}, ${BAKE.endX.toFixed(1)} - vCoastX));`;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vCoastX;\nuniform float coastSkyStrength;\nuniform sampler2D coastLampMap;\n' + (mask ? 'uniform sampler2D coastSunMask;' : ''))
      .replace('#include <lights_fragment_begin>', variables + '\n' + (mask ? 'float bakedSun = mix(1.0, texture2D(coastSunMask, vLightMapUv).r, bakeWeight);\n' : '') + begin)
      .replace('#include <lights_fragment_maps>', maps);
  };
  return material;
}

async function checked(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url} (${response.status})`);
  return response;
}

export async function applyCoastBake(group: THREE.Group, mode: Exclude<CoastLightingMode, 'live'>, sky: THREE.IUniform<number>): Promise<void> {
  const loader = new THREE.TextureLoader();
  const [atlas, lamps, mask, raw, manifest] = await Promise.all([
    loader.loadAsync(BAKE.atlas), loader.loadAsync(BAKE.lamps), mode === 'fixed' ? loader.loadAsync(BAKE.sun) : null,
    checked(BAKE.coordinates).then((r) => r.arrayBuffer()),
    checked(BAKE.manifest).then((r): Promise<Record<string, [number, number]>> => r.json()),
  ]);
  atlas.channel = 1;
  atlas.colorSpace = THREE.LinearSRGBColorSpace;
  const data = new DataView(raw);
  const prepared = Object.entries(manifest).map(([name, [offset, count]]) => {
    const mesh = group.getObjectByName(name);
    if (!(mesh instanceof THREE.Mesh) || !(mesh.material instanceof THREE.MeshStandardMaterial) || !mesh.parent) throw new Error(`Missing coast receiver ${name}`);
    const chart = unpackChart(mesh.geometry, data, offset, count);
    const baked = mesh.clone(false);
    baked.geometry = chart.patch;
    baked.material = receiverMaterial(mesh.material, atlas, lamps, mask, sky);
    return { mesh, parent: mesh.parent, baked, rest: chart.rest };
  });
  for (const { mesh, parent, baked, rest } of prepared) {
    mesh.geometry.setIndex(rest);
    parent.add(baked);
  }
}
