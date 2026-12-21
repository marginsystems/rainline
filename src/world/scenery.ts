import { Fixtures, type Post } from '../../sim/coastline/fixtures.ts';
import * as THREE from 'three';
import { sampleAt, type Track, type TrackSample } from '../../sim/track.ts';
import { lightConeGeometry, lightConeMaterial } from './light-cone.ts';
import { surfaceUrl, tiledTexture } from './surfaces.ts';
import { bannerTexture, radialGlowTexture } from './textures.ts';

export const SCENERY = {
  lampSpacingMetres: 48,
  lampHeight: 9,
  lampArm: 3.4,
  lampColour: [2.0, 1.5, 0.9],
  startColour: [1.05, 1.05, 1.05],
  lampPoolMetres: 24,
  lampPoolStrength: 0.12,
  lampLightIntensity: 55,
  lampLightReach: 30,
  archSpacingMetres: 210,
  archHeight: 7.5,
  archColours: [[1.5, 1.45, 1.35], [1.8, 1.2, 0.6], [1.3, 1.4, 1.6], [1.8, 1.2, 0.6]],
  lampConeRadius: 5.4,
  lampConeStrength: 0.075,
  overlayHeight: 0.008,
  groundSize: 2600,
  groundTileMetres: 5,
  groundTint: 0x3f4a3a,
} as const;

export interface Scenery {
  readonly fixtures: Fixtures;
  readonly group: THREE.Group;
  readonly overlays: THREE.Object3D[];
  update(x: number, z: number): void;
}

interface BoxSpec {
  readonly sample: TrackSample;
  readonly lateral: number;
  readonly y: number;
  readonly scale: readonly [number, number, number];
  readonly colour?: readonly [number, number, number];
}

const yawOf = (sample: TrackSample): number => Math.atan2(sample.tx, sample.tz);

function boxes(specs: readonly BoxSpec[], material: THREE.Material): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, specs.length);
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), rotation = new THREE.Quaternion(), scale = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0), colour = new THREE.Color();
  specs.forEach((spec, i) => {
    position.set(spec.sample.x + spec.sample.nx * spec.lateral, spec.y, spec.sample.z + spec.sample.nz * spec.lateral);
    rotation.setFromAxisAngle(up, yawOf(spec.sample));
    scale.set(...spec.scale);
    mesh.setMatrixAt(i, matrix.compose(position, rotation, scale));
    if (spec.colour) mesh.setColorAt(i, colour.setRGB(...spec.colour));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

export function circuitLighting(track: Track) {
  const wall = track.wallOffset;
  const structure: BoxSpec[] = [], tubes: BoxSpec[] = [];
  const lampHeads: THREE.Vector3[] = [];
  const pools: BoxSpec[] = [];
  const lampLateral = track.halfWidth + track.kerbWidth + 1.4;
  const lampCount = Math.floor(track.length / SCENERY.lampSpacingMetres);
  for (let i = 0; i < lampCount; i++) {
    const sample = sampleAt(track, Math.round(((i + 0.5) * track.length) / lampCount / track.spacing));
    const side = i % 2 === 0 ? 1 : -1;
    const headLateral = side * (lampLateral - SCENERY.lampArm);
    structure.push({ sample, lateral: side * lampLateral, y: SCENERY.lampHeight / 2, scale: [0.2, SCENERY.lampHeight, 0.2] });
    structure.push({ sample, lateral: side * (lampLateral - SCENERY.lampArm / 2), y: SCENERY.lampHeight, scale: [SCENERY.lampArm + 0.2, 0.14, 0.2] });
    tubes.push({ sample, lateral: headLateral + side * 0.5, y: SCENERY.lampHeight - 0.12, scale: [1.3, 0.1, 0.34], colour: SCENERY.lampColour });
    pools.push({ sample, lateral: headLateral, y: SCENERY.overlayHeight, scale: [SCENERY.lampPoolMetres, 1, SCENERY.lampPoolMetres] });
    lampHeads.push(new THREE.Vector3(sample.x + sample.nx * headLateral, SCENERY.lampHeight - 0.6, sample.z + sample.nz * headLateral));
  }

  const archCount = Math.floor(track.length / SCENERY.archSpacingMetres);
  for (let i = 0; i < archCount; i++) {
    const sample = sampleAt(track, Math.round((i * track.length) / archCount / track.spacing));
    const colour = i === 0 ? SCENERY.startColour : (SCENERY.archColours[i % SCENERY.archColours.length] ?? SCENERY.archColours[0]);
    const h = SCENERY.archHeight;
    structure.push({ sample, lateral: 0, y: h, scale: [wall * 2 + 1.6, 0.55, 0.7] });
    for (const side of [-1, 1]) {
      structure.push({ sample, lateral: side * (wall + 0.55), y: h / 2, scale: [0.55, h, 0.7] });
      tubes.push({ sample, lateral: side * (wall + 0.2), y: h / 2 - 0.2, scale: [0.12, h - 1, 0.12], colour });
    }
    tubes.push({ sample, lateral: 0, y: h - 0.38, scale: [wall * 2, 0.12, 0.12], colour });
  }

  return { structure, tubes, pools, lampHeads };
}

export function buildScenery(track: Track): Scenery {
  const group = new THREE.Group();
  const overlays: THREE.Object3D[] = [];
  const metal = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.45, metalness: 0.8 });
  const light = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const wall = track.wallOffset;

  const groundRepeat = SCENERY.groundSize / SCENERY.groundTileMetres;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(SCENERY.groundSize, SCENERY.groundSize), new THREE.MeshStandardMaterial({ map: tiledTexture(surfaceUrl('grass', 'diff'), true, groundRepeat, groundRepeat), normalMap: tiledTexture(surfaceUrl('grass', 'nor_gl'), false, groundRepeat, groundRepeat), color: SCENERY.groundTint, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.04, 80);
  ground.receiveShadow = true;
  group.add(ground);

  const { structure, tubes, pools, lampHeads } = circuitLighting(track);
  const frames = boxes(structure, metal);
  frames.castShadow = true;
  const bulbs = boxes(tubes, light);
  group.add(frames, bulbs);

  const start = sampleAt(track, 0);
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(wall * 2, 1.7), new THREE.MeshBasicMaterial({ map: bannerTexture('RAINLINE'), color: new THREE.Color().setRGB(1.1, 1.1, 1.1), side: THREE.DoubleSide }));
  banner.position.set(start.x - start.tx * 0.4, SCENERY.archHeight + 1.2, start.z - start.tz * 0.4);
  banner.rotation.y = yawOf(start) + Math.PI;
  group.add(banner);

  const poolGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const poolMesh = new THREE.InstancedMesh(poolGeometry, new THREE.MeshBasicMaterial({
    map: radialGlowTexture(), color: new THREE.Color().setRGB(SCENERY.lampColour[0] * SCENERY.lampPoolStrength, SCENERY.lampColour[1] * SCENERY.lampPoolStrength, SCENERY.lampColour[2] * SCENERY.lampPoolStrength),
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  }), pools.length);
  const matrix = new THREE.Matrix4();
  pools.forEach((pool, i) => {
    matrix.makeScale(pool.scale[0], 1, pool.scale[2]).setPosition(pool.sample.x + pool.sample.nx * pool.lateral, pool.y, pool.sample.z + pool.sample.nz * pool.lateral);
    poolMesh.setMatrixAt(i, matrix);
  });
  poolMesh.instanceMatrix.needsUpdate = true;
  group.add(poolMesh);
  overlays.push(poolMesh);

  const coneHeight = SCENERY.lampHeight - 0.5;
  const cones = new THREE.InstancedMesh(lightConeGeometry(SCENERY.lampConeRadius, coneHeight), lightConeMaterial(SCENERY.lampColour, SCENERY.lampConeStrength), lampHeads.length);
  lampHeads.forEach((head, i) => cones.setMatrixAt(i, matrix.makeTranslation(head.x, head.y + 0.4, head.z)));
  cones.instanceMatrix.needsUpdate = true;
  group.add(cones);
  overlays.push(cones);


  const lamps = structure.slice(0, lampHeads.length * 2).filter((_, i) => i % 2 === 0);
  const signs = lamps.map(({ sample, lateral }) => ({ sample, lateral: -lateral, y: 0.85, scale: [0.09, 1.7, 0.09] } as const));
  const stakes = boxes(signs, metal);
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffca28';
    ctx.fillRect(0, 0, 1024, 512);
    ctx.strokeStyle = '#17171c';
    ctx.lineWidth = 22;
    ctx.strokeRect(22, 22, 980, 468);
    ctx.lineWidth = 110;
    for (const x of [115, 420, 725]) {
      ctx.beginPath();
      ctx.moveTo(x, 80);
      ctx.lineTo(x + 155, 256);
      ctx.lineTo(x, 432);
      ctx.stroke();
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 16;
  const boards = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.5, 0.75),
    new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 0.42 }), signs.length);
  signs.forEach(({ sample, lateral }, i) => {
    matrix.makeRotationY(yawOf(sample) + Math.PI);
    if (sampleAt(track, Math.round((sample.s + 25) / track.spacing)).curvature > 0) matrix.multiply(new THREE.Matrix4().makeRotationZ(Math.PI));
    boards.setMatrixAt(i, matrix.setPosition(sample.x + sample.nx * lateral - sample.tx * 0.06, 1.4, sample.z + sample.nz * lateral - sample.tz * 0.06));
  });
  boards.castShadow = stakes.castShadow = true;
  group.add(stakes, boards);

  function part(mesh: THREE.InstancedMesh, index: number, glow = false) {
    const home = new THREE.Matrix4();
    mesh.getMatrixAt(index, home);
    return { mesh, index, glow, home };
  }
  const items = [...lamps, ...signs].map(({ sample, lateral }, index) => {
    const lamp = index < lamps.length;
    const i = lamp ? index : index - lamps.length;
    const post: Post = { kind: lamp ? 'lamp' : 'sign', x: sample.x + sample.nx * lateral, z: sample.z + sample.nz * lateral };
    const parts = lamp ? [part(frames, 2 * i), part(frames, 2 * i + 1), part(bulbs, i, true), part(poolMesh, i, true), part(cones, i, true)]
      : [part(stakes, i), part(boards, i)];
    return { post, parts, moved: false, yaw: yawOf(sample) };
  });
  const fixtures = new Fixtures(items.map(item => item.post));
  const swivel = new THREE.Matrix4();
  const hidden = new THREE.Matrix4().makeTranslation(0, -100, 0);
  const axis = new THREE.Vector3(), pivot = new THREE.Matrix4(), result = new THREE.Matrix4();
  const lights = Array.from({ length: 3 }, () => {
    const lamp = new THREE.PointLight(0xffdfbd, 0, SCENERY.lampLightReach);
    const bounce = new THREE.PointLight(0xffc38d, 0, 10);
    group.add(lamp, bounce);
    return { lamp, bounce };
  });
  const candidates = lampHeads.map((head, index) => ({ head, index, distance: 0 }));
  function update(x: number, z: number): void {
    for (const item of items) {
      const { post, parts } = item;
      const motion = fixtures.fallen.get(post);
      if (!motion && !item.moved) continue;
      item.moved = !!motion;
      if (motion) {
        const across = Math.atan2(motion.dx, motion.dz) - item.yaw;
        const turn = across - Math.round(across / Math.PI) * Math.PI;
        const roll = turn * Math.min(1, motion.angle / (Math.PI / 3));
        const lift = (post.kind === 'lamp' ? 0.18 : 0.09) * Math.sin(motion.angle);
        matrix.makeRotationAxis(axis.set(motion.dz, 0, -motion.dx), motion.angle)
          .multiply(swivel.makeRotationY(roll)).setPosition(motion.x, lift, motion.z).multiply(pivot.makeTranslation(-post.x, 0, -post.z));
      }
      for (const { mesh, index, home, glow } of parts) {
        mesh.setMatrixAt(index, !motion ? home : glow ? hidden : result.multiplyMatrices(matrix, home));
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
    for (const c of candidates) {
      c.distance = items[c.index]?.moved ? Infinity : Math.hypot(c.head.x - x, c.head.z - z);
    }
    candidates.sort((a, b) => a.distance - b.distance);
    lights.forEach(({ lamp, bounce }, i) => {
      const c = candidates[i];
      if (!c) return;
      lamp.position.copy(c.head);
      bounce.position.copy(c.head).y = 0.65;
      lamp.intensity = SCENERY.lampLightIntensity * (1 - THREE.MathUtils.smoothstep(c.distance, 38, 68));
      bounce.intensity = lamp.intensity * 0.025;
    });
  }
  return { group, overlays, fixtures, update };
}
