import * as THREE from 'three';
import { lerp, mod, smoothstep } from '../../../sim/math.ts';
import { courseHeight, WIDTH } from '../../../sim/mirage/course.ts';
import { frameAlong } from '../../../sim/track.ts';
import { pixelsAcross } from '../../render/pixel-footprint.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';
import { festivalClock } from './festival-clock.ts';
import { finish } from './finish.ts';
import type { LandmarkMaker } from './landmarks.ts';
import { SHADE_TREES } from './roadside-plants.ts';
import { STREET_TREES, treeStations } from './street-trees.ts';
import { wallTop } from './wall.ts';

export const LEAF_DRIFT = {
  seed: 1693, perGust: 5, period: [5.1, 7.2], release: 1.9, fall: [3.6, 4.7], appear: [0, 0.12], settle: [0.82, 1],
  length: [0.145, 0.194], width: 0.56, roughness: 0.86, palette: [0xc39b47, 0xaf8539, 0x969346, 0xd3ab56, 0x9d6531],
  shadeHeight: 5.8, crown: 2.9, wall: 2.1, olive: 4.1, emergence: [0.58, 0.8],
  verge: [0.72, 1.42], across: [0, 0.64], run: [4.2, 8.1], spread: 1.65, floor: 0.32,
  sway: 0.29, surge: 0.52, bob: 0.22, tumble: [3.4, 5.6], roll: 0.88, yaw: 1.45, tilt: 0.48,
  wake: { speed: [12, 42], metres: 13, lift: 0.75, turn: 1.6 },
  distance: [32, 58], pixels: [1, 1.85], near: [2.5, 5.5], stationReach: 84,
} as const;

function blade(): THREE.BufferGeometry {
  const shape = new THREE.BufferGeometry(), w = LEAF_DRIFT.width / 2;
  shape.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0.065, 0, -0.5, 0.04, 0, -0.28, 0, w * 0.82, 0.04, -0.04, w, 0.3, 0.01, w * 0.56,
    0.5, 0.13, 0, 0.22, 0.02, -w * 0.69, -0.06, 0, -w, -0.32, -0.035, -w * 0.7,
  ], 3));
  shape.setAttribute('color', new THREE.Float32BufferAttribute([
    1, 1, 0.88, 0.45, 0.38, 0.29, 0.68, 0.52, 0.43, 0.92, 0.76, 0.72, 1, 0.91, 0.74,
    1, 0.97, 0.78, 0.95, 0.81, 0.77, 0.69, 0.59, 0.48, 0.54, 0.42, 0.35,
  ], 3));
  shape.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7, 0, 7, 8, 0, 8, 1]);
  shape.computeVertexNormals();
  return shape;
}

function planGusts() {
  const config = LEAF_DRIFT, random = seededRandom(config.seed);
  const gust = (station: number, lateral: number, height: number) => ({
    station, lateral, height, period: between(random, ...config.period), offset: random(),
    leaves: Array.from({ length: config.perGust }, () => ({
      delay: random() * config.release, fall: between(random, ...config.fall), phase: random() * Math.PI * 2,
      run: between(random, ...config.run), spread: between(random, -config.spread, config.spread),
      verge: WIDTH.road + between(random, ...config.verge), tumble: between(random, ...config.tumble),
      length: between(random, ...config.length), colour: new THREE.Color(config.palette[Math.floor(random() * config.palette.length)]),
    })),
  });
  const gusts = SHADE_TREES.spots.map(([station, side, scale]) => gust(station, side, config.shadeHeight * scale));
  const { promenade, pavement } = STREET_TREES;
  for (let s: number = promenade.from; s < promenade.to; s += promenade.every) gusts.push(gust(s, promenade.lateral, wallTop(s) + config.wall));
  for (const s of treeStations()) gusts.push(gust(s, pavement.lateral, config.olive));
  return gusts;
}

export const buildLeafDrift: LandmarkMaker = ({ track, shared, stage }) => {
  const group = new THREE.Group(), clock = festivalClock(), config = LEAF_DRIFT, gusts = planGusts();
  const capacity = gusts.length * config.perGust, shape = blade();
  const fade = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage);
  shape.setAttribute('aLeafFade', fade);
  const material = finish(new THREE.MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, transparent: true, depthWrite: false, roughness: config.roughness,
  }), shared, 'Falling leaves', {
    probes: true, leafy: true,
    vertex: { declare: 'attribute float aLeafFade; varying float vLeafFade;', body: 'vLeafFade = aLeafFade;' },
    declare: 'varying float vLeafFade;', fragment: 'diffuseColor.a *= vLeafFade;',
  });
  material.forceSinglePass = true;
  const leaves = new THREE.InstancedMesh(shape, material, capacity), pose = new THREE.Object3D();
  const frame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
  const colours = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
  leaves.instanceColor = colours;
  leaves.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  leaves.receiveShadow = true;
  leaves.layers.set(UNREFLECTED_LAYER);
  leaves.boundingSphere = new THREE.Sphere(new THREE.Vector3(), config.distance[1]);
  shape.addEventListener('dispose', () => leaves.dispose());
  group.add(leaves);
  group.visible = false;
  return {
    group, overlays: [leaves],
    update(view) {
      const { eye, station, night, speed } = view, { wake } = config;
      const strength = clock.advance(view, 1 - view.shelter), seconds = clock.seconds;
      const scale = pixelsAcross(1, 1, stage.camera.fov, shared.uTall.value);
      const rush = smoothstep(...wake.speed, speed), city = smoothstep(...config.emergence, night);
      let count = 0;
      for (const gust of gusts) {
        const gap = Math.abs(station - gust.station), away = Math.min(gap, track.length - gap);
        if (away > config.stationReach) continue;
        const visible = strength * (gust.lateral > 0 ? city : 1 - night);
        if (visible <= 0) continue;
        const wind = rush * (1 - smoothstep(0, wake.metres, away));
        const cycle = seconds + gust.offset * gust.period;
        for (const leaf of gust.leaves) {
          const age = mod(cycle - leaf.delay, gust.period), t = age / leaf.fall;
          if (t >= 1) continue;
          const flutter = age * leaf.tumble + leaf.phase, wave = Math.sin(flutter);
          const at = gust.station + leaf.spread + config.surge * wave - leaf.run * t;
          const edge = lerp(Math.abs(gust.lateral) - config.crown, leaf.verge, smoothstep(...config.across, t));
          const side = Math.sign(gust.lateral) * (edge + config.sway * Math.cos(flutter));
          const y = lerp(gust.height, config.floor, t) + config.bob * wave + wake.lift * wind;
          frameAlong(track, at, frame);
          pose.position.set(frame.x + frame.nx * side, courseHeight(at, side, 0) + y, frame.z + frame.nz * side);
          const distance = eye.distanceTo(pose.position);
          if (distance <= config.near[0] || distance >= config.distance[1]) continue;
          const width = scale * leaf.length * config.width / distance;
          const alpha = visible * smoothstep(...config.appear, t) * (1 - smoothstep(...config.settle, t))
            * smoothstep(...config.pixels, width) * smoothstep(...config.near, distance) * (1 - smoothstep(...config.distance, distance));
          if (alpha <= 0) continue;
          pose.scale.setScalar(leaf.length);
          pose.rotation.set(config.roll * wave, leaf.phase + age * config.yaw, flutter * config.tilt + wind * wake.turn, 'YXZ');
          pose.updateMatrix();
          leaves.setMatrixAt(count, pose.matrix);
          leaves.setColorAt(count, leaf.colour);
          fade.setX(count, alpha);
          count++;
        }
      }
      group.visible = count > 0;
      leaves.count = count;
      if (!group.visible) return;
      leaves.boundingSphere?.center.copy(eye);
      leaves.instanceMatrix.needsUpdate = true;
      colours.needsUpdate = true;
      fade.needsUpdate = true;
    },
  };
};
