import * as THREE from 'three';
import { buildHillShrubs } from '../hill-shrubs.ts';
import { overlayPiece, type Scenery } from '../scenery-piece.ts';

function disposeMaterial(material: THREE.Material): void {
  if (material instanceof THREE.MeshStandardMaterial) {
    material.map?.dispose();
    material.normalMap?.dispose();
  } else if (material instanceof THREE.MeshBasicMaterial || material instanceof THREE.MeshDepthMaterial) {
    material.map?.dispose();
  }
  material.dispose();
}

export const scenery: Scenery = ({ world }) => {
  const group = buildHillShrubs(world);
  return {
    ...overlayPiece(group),
    dispose() {
      group.traverse((object) => {
        if (!(object instanceof THREE.InstancedMesh)) return;
        object.geometry.dispose();
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) disposeMaterial(material);
        if (object.customDepthMaterial) disposeMaterial(object.customDepthMaterial);
      });
    },
  };
};
