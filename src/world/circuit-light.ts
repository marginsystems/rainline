import * as THREE from 'three';
import { LightProbeGridWebGL } from 'three/addons/lighting/LightProbeGridWebGL.js';

export const VOLUME = {
  cells: [146, 3, 108], extent: [1168, 6, 864], centre: [-12, 3, 66],
  width: 8, height: 12, sides: 4, columns: 32,
} as const;

async function read(file: string, length: number): Promise<ArrayBuffer> {
  const response = await fetch('circuit/' + file);
  const bytes = await response.arrayBuffer();
  if (!response.ok || bytes.byteLength !== length) throw new Error('Invalid circuit bake ' + file);
  return bytes;
}

export function rgbPixels(bytes: ArrayBuffer): Uint8Array {
  if (new DataView(bytes).getUint32(0) !== 0x52474200) throw new Error('Invalid RGB header');
  return new Uint8Array(bytes, 4);
}

export function circuitVolume() {
  const [w,h,d] = VOLUME.cells;
  const grid = new LightProbeGridWebGL(...VOLUME.extent, w,h,d);
  grid.position.set(...VOLUME.centre);
  grid.updateBoundingBox();
  const depth = (d + 2) * 7;
  const data = new Uint16Array(w*h*depth*4);
  const texture = new THREE.Data3DTexture(data, w,h,depth);
  texture.type = THREE.HalfFloatType;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  grid.texture = texture;
  let disposed = false;
  void read('night.sh.bin', data.byteLength).then(buffer => {
    if (disposed) return;
    data.set(new Uint16Array(buffer));
    texture.needsUpdate = true;
  }).catch(console.error);
  return { grid, dispose() { disposed = true; grid.texture?.dispose(); } };
}

export function facadeLight(count: number): THREE.DataTexture {
  const { width, height, columns, sides } = VOLUME;
  const stride = width * columns;
  const rows = Math.ceil(count * sides / columns) * height;
  const pixels = new Uint8Array(stride * rows * 4).fill(14);
  const texture = new THREE.DataTexture(pixels, stride, rows);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  void read('facades.bin', 4+count*sides*width*height*3).then(buffer => {
    const source = rgbPixels(buffer);
    let i = 0;
    for (let tile = 0; tile < count*sides; tile++) {
      for (let y = 0; y < height; y++) {
        let dest = ((Math.floor(tile/columns)*height+y)*stride + tile%columns*width)*4;
        for (let x = 0; x < width; x++) {
          pixels.set(source.subarray(i,i+3),dest);
          i += 3;
          dest += 4;
        }
      }
    }
    texture.needsUpdate = true;
  }).catch(console.error);
  return texture;
}

export function roadLight(geometry: THREE.BufferGeometry, material: THREE.MeshStandardMaterial, rows: number): void {
  const width = 48;
  const pixels = new Uint8Array(width * rows * 4);
  const texture = new THREE.DataTexture(pixels, width, rows);
  texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.channel = 1;
  texture.needsUpdate = true;
  const coords: number[] = [];
  for (let row = 0; row <= rows; row++) {
    const v = (row + 0.5) / rows;
    coords.push(0.5 / width, v, 1 - 0.5 / width, v);
  }
  geometry.setAttribute('uv1',new THREE.Float32BufferAttribute(coords,2));
  material.lightMap = texture;
  material.lightMapIntensity = 1.8;
  void read('road.bin', 4 + rows * width * 3).then(buffer => {
    const source = rgbPixels(buffer);
    for (let i = 0; i < rows * width; i++) pixels.set(source.subarray(i*3,i*3+3),i*4);
    texture.needsUpdate = true;
  }).catch(console.error);
}
