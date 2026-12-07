import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';
import type { TreeReplacement, TreeSpot } from '../trees.ts';

const FIR = {
  startX: 830,
  endX: 1120,
  upperSlope: 16,
  minDetailMetres: 92,
  height: [0.52, 0.88],
  breadth: [0.9, 1.32],
  lean: 0.035,
  anisotropy: 8,
  needleCoverageFrom: 0.02,
  needleCoverageTo: 0.52,
  seed: 915,
} as const;

function filterNeedles(material: THREE.MeshStandardMaterial): void {
  material.shadowSide = THREE.DoubleSide;
  material.alphaToCoverage = true;
  material.onBeforeRender = renderer => {
    const multisampled = (renderer.getRenderTarget()?.samples ?? 0) > 0;
    if (material.alphaToCoverage !== multisampled) {
      material.alphaToCoverage = multisampled;
      material.needsUpdate = true;
    }
  };
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', `
      #ifdef ALPHA_TO_COVERAGE
        diffuseColor.a = smoothstep(${FIR.needleCoverageFrom}, ${FIR.needleCoverageTo}, diffuseColor.a);
        if (diffuseColor.a <= 0.0) discard;
      #else
        #include <alphatest_fragment>
      #endif
    `);
  };
}

export function coastFirGrove(spots: readonly TreeSpot[]): TreeReplacement {
  const sites = new Set(spots.filter(s => s.x >= FIR.startX && s.x <= FIR.endX && s.y < FIR.upperSlope));
  const group = new THREE.Group(), foliage = new THREE.Group();
  group.name = 'Approach firs';
  group.add(foliage);
  group.visible = false;
  let ready = false;
  void new GLTFLoader().loadAsync('models/coast-fir.glb').then(({ scene }) => {
    const random = seededRandom(FIR.seed);
    const transform = new THREE.Object3D();
    const matrices = Array.from(sites, (site) => {
      const height = site.size * between(random, ...FIR.height);
      const breadth = height * between(random, ...FIR.breadth);
      transform.scale.set(breadth, height, breadth);
      transform.rotation.set(between(random, -FIR.lean, FIR.lean), random() * Math.PI * 2, between(random, -FIR.lean, FIR.lean));
      transform.position.set(site.x, site.y, site.z);
      transform.updateMatrix();
      return transform.matrix.clone();
    });
    scene.updateMatrixWorld(true);
    scene.traverse(part => {
      if (!(part instanceof THREE.Mesh) || !(part.material instanceof THREE.MeshStandardMaterial)) return;
      const geometry = part.geometry.applyMatrix4(part.matrixWorld);
      const material = part.material;
      const needles = material.name === 'Fir needles';
      if (material.map) material.map.anisotropy = FIR.anisotropy;
      if (needles) filterNeedles(material);
      const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
      matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = mesh.receiveShadow = true;
      if (needles) mesh.layers.set(UNREFLECTED_LAYER);
      (needles ? foliage : group).add(mesh);
    });
    ready = true;
  }).catch((error: unknown) => console.error('Could not load the approach firs.', error));
  return { group, foliage, sites, enabled: detail => ready && detail >= FIR.minDetailMetres };
}
