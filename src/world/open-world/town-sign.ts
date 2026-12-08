import * as THREE from 'three';

const SIGN = { width: 512, height: 128, title: 55, subhead: 20, baseline: 65, subheadAt: 105, maxText: 480 } as const;

export function businessSign(name: string, detail: string, enamel: string, ink: string, width: number, height: number) {
  const spec = SIGN;
  const canvas = document.createElement('canvas');
  canvas.width = spec.width;
  canvas.height = spec.height;
  const paint = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  if (paint) {
    paint.fillStyle = enamel;
    paint.fillRect(0, 0, spec.width, spec.height);
    paint.textAlign = 'center';
    paint.fillStyle = ink;
    paint.font = `bold ${spec.title}px Georgia, serif`;
    paint.fillText(name, spec.width / 2, spec.baseline, spec.maxText);
    paint.font = `bold ${spec.subhead}px sans-serif`;
    paint.fillText(detail, spec.width / 2, spec.subheadAt, spec.maxText);
  }
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.82 }));
  mesh.receiveShadow = true;
  return mesh;
}
