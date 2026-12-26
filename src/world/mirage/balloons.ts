import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { smoothstep } from '../../../sim/math.ts';
import { finish } from './finish.ts';
import { festivalClock } from './festival-clock.ts';
import type { LandmarkMaker } from './landmarks.ts';

export const BALLOONS = {
  fleet: [
    { centre: [-70, 34, -240], scale: 0.86, colour: 0xd1391c, trim: 0xffae31, phase: 0.3 },
    { centre: [-128, 84, -168], scale: 1.1, colour: 0x086781, trim: 0xe26625, phase: 2.4 },
    { centre: [-262, 60, -205], scale: 0.94, colour: 0xf38b14, trim: 0x922c1f, phase: 4.7 },
    { centre: [62, 75, 106], scale: 1.08, colour: 0xba3727, trim: 0x125770, phase: 1.6 },
    { centre: [-32, 59, 113], scale: 1, colour: 0x156c6e, trim: 0xffb732, phase: 3.8 },
  ],
  gores: 20, folds: 8, rings: 44, fluting: 0.024,
  profile: [[1.4, -10.6], [1.55, -9.5], [5.8, -4.6], [9.4, -0.2], [10.75, 4.4], [9.8, 8.9], [7.2, 12.1], [3.9, 13.75], [1.3, 14.15], [0, 14.12]],
  rig: { width: 2.1, depth: 1.6, height: 1.22, base: -15, rim: 0.15, cable: 0.059, weave: 0x885531, leather: 0x392723 },
  drift: [4.8, 2.4, 3.7], rates: [0.095, 0.21, 0.074], sway: 0.022, turn: 0.052,
  fade: [0.05, 0.86], roughness: 0.83,
} as const;

function envelope(): THREE.BufferGeometry {
  const { profile, folds, gores, rings, fluting } = BALLOONS;
  const curve = new THREE.CatmullRomCurve3(profile.map(([r, y]) => new THREE.Vector3(r, y, 0)));
  const sides = gores * folds, stride = sides + 1;
  const points: number[] = [], cloth: number[] = [], faces: number[] = [];
  for (let row = 0; row <= rings; row++) {
    const { x: radius, y } = curve.getPointAt(row / rings);
    for (let col = 0; col <= sides; col++) {
      const angle = col * Math.PI * 2 / sides, pleat = Math.sin(Math.PI * (col % folds) / folds);
      const r = radius * (1 + fluting * pleat);
      points.push(Math.sin(angle) * r, y, Math.cos(angle) * r);
      cloth.push(col / folds, y);
      if (row < rings && col < sides) {
        const i = row * stride + col;
        faces.push(i, i + 1, i + stride);
        if (row + 1 < rings) faces.push(i + 1, i + stride + 1, i + stride);
      }
    }
  }
  const shape = new THREE.BufferGeometry();
  shape.setIndex(faces);
  shape.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(cloth, 2));
  shape.computeVertexNormals();
  const normals = shape.getAttribute('normal');
  for (let row = 0; row <= rings; row++) {
    const a = row * stride, b = a + sides;
    const joined = new THREE.Vector3().fromBufferAttribute(normals, a).add(new THREE.Vector3().fromBufferAttribute(normals, b)).normalize();
    for (const i of [a, b]) normals.setXYZ(i, joined.x, joined.y, joined.z);
  }
  for (let col = 0; col <= sides; col++) normals.setXYZ(rings * stride + col, 0, 1, 0);
  return shape;
}

export function balloonShape(): THREE.BufferGeometry {
  const { rig, profile } = BALLOONS, { width, depth, height, base, rim, cable } = rig;
  const parts: THREE.BufferGeometry[] = [];
  function add(shape: THREE.BufferGeometry, tint: number, silk = false): void {
    const count = shape.getAttribute('position').count, colours = new Float32Array(count * 3), colour = new THREE.Color(tint);
    for (let i = 0; i < count; i++) colour.toArray(colours, i * 3);
    shape.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    if (!silk) shape.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2).fill(-20), 2));
    parts.push(shape);
  }
  add(envelope(), 0xffffff, true);
  add(new THREE.BoxGeometry(width, height, depth).translate(0, base + height / 2, 0), rig.weave);
  for (const y of [base + rim / 2, base + height]) {
    add(new THREE.BoxGeometry(width + rim, rim, depth + rim).translate(0, y, 0), rig.leather);
  }
  const [throat, mouth] = profile[0];
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const from = new THREE.Vector3(x * width / 2, base + height, z * depth / 2);
    const to = new THREE.Vector3(x * throat * Math.SQRT1_2, mouth, z * throat * Math.SQRT1_2);
    const along = to.clone().sub(from), middle = to.lerp(from, 0.5);
    const cord = new THREE.CylinderGeometry(cable, cable, along.length(), 5);
    cord.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize()));
    add(cord.translate(middle.x, middle.y, middle.z), rig.leather);
  }
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return geometry;
}

export function balloonPose(index: number, seconds: number, pose: THREE.Object3D): void {
  const { fleet, drift, rates, sway, turn } = BALLOONS, place = fleet[index];
  if (!place) throw new RangeError('Unknown balloon');
  const { centre: [x, y, z], phase, scale } = place;
  pose.position.set(x + drift[0] * Math.sin(seconds * rates[0] + phase), y + drift[1] * Math.sin(seconds * rates[1] + phase), z + drift[2] * Math.cos(seconds * rates[2] + phase));
  pose.rotation.set(0, phase + seconds * turn, sway * Math.sin(seconds * rates[1] + phase));
  pose.scale.setScalar(scale);
  pose.updateMatrix();
}

const FABRIC = `varying vec2 vCloth;
varying vec3 vPanel;
varying vec3 vTrim;
varying float vFlight;`;

const PRINT = `
if (vCloth.y > -12.0) {
  float panel = vCloth.x, h = vCloth.y;
  float fold = abs(fract(panel) - 0.5);
  float across = max(fwidth(panel), 0.002), tall = max(fwidth(h), 0.002);
  float seam = 1.0 - smoothstep(0.0, max(across, 0.033), 0.5 - fold);
  float stripe = abs(fract(panel * 0.25 + 0.25) - 0.5);
  float pale = 1.0 - smoothstep(0.18 - across * 0.12, 0.18 + across * 0.12, stripe);
  vec3 linen = vec3(0.97, 0.84, 0.59);
  vec3 pigment = mix(vPanel, linen, pale);
  float belt = abs(h - 3.4);
  float diamond = abs(fract(panel * 0.5) - 0.5) * 2.0 + belt / 2.9;
  float edge = max(fwidth(diamond), 0.008);
  vec3 pattern = mix(vPanel, vTrim, 1.0 - smoothstep(0.83 - edge, 0.83 + edge, diamond));
  pattern = mix(pattern, linen, 1.0 - smoothstep(0.48 - edge, 0.48 + edge, diamond));
  pigment = mix(pigment, pattern, 1.0 - smoothstep(2.6 - tall, 2.6 + tall, belt));
  pigment = mix(pigment, vTrim, 1.0 - smoothstep(0.18 - tall, 0.18 + tall, abs(belt - 2.78)));
  pigment = mix(pigment, vPanel, smoothstep(12.7, 13.0, h) + 1.0 - smoothstep(-9.1, -8.8, h));
  diffuseColor.rgb *= pigment * (1.0 - 0.24 * seam);
  float burner = smoothstep(0.86, 0.99, sin(uBalloonTime * 0.81 + vFlight));
  float skirt = 1.0 - smoothstep(-10.6, -4.0, h);
  totalEmissiveRadiance += pigment * vec3(1.0, 0.38, 0.055) * (burner * skirt * 2.6);
}`;

export const buildBalloons: LandmarkMaker = ({ shared }) => {
  const group = new THREE.Group(), { fleet } = BALLOONS, shape = balloonShape();
  const paint = (key: 'colour' | 'trim') => new THREE.InstancedBufferAttribute(new Float32Array(fleet.flatMap((entry) => new THREE.Color(entry[key]).toArray())), 3);
  shape.setAttribute('aPanel', paint('colour'));
  shape.setAttribute('aTrim', paint('trim'));
  shape.setAttribute('aFlight', new THREE.InstancedBufferAttribute(new Float32Array(fleet.map(({ phase }) => phase)), 1));
  const clock = { value: 0 }, shown = { value: 1 };
  const material = finish(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: BALLOONS.roughness }), shared, 'Festival silk', {
    probes: true, open: 1, uniforms: { uBalloonTime: clock, uBalloonShown: shown },
    vertex: { declare: `${FABRIC}
attribute vec3 aPanel; attribute vec3 aTrim; attribute float aFlight;`, body: 'vCloth = uv; vPanel = aPanel; vTrim = aTrim; vFlight = aFlight;' },
    declare: `${FABRIC}
uniform float uBalloonTime; uniform float uBalloonShown;`,
    fragment: PRINT,
    cutout: 'if (uBalloonShown < 1.0 && shardHash(floor(gl_FragCoord.xy)) >= uBalloonShown) discard;',
  });
  const balloons = new THREE.InstancedMesh(shape, material, fleet.length), pose = new THREE.Object3D();
  balloons.name = 'Festa balloons';
  balloons.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  shape.addEventListener('dispose', () => balloons.dispose());
  group.add(balloons);
  const flight = festivalClock();
  return {
    group, overlays: [group],
    update(view) {
      shown.value = flight.advance(view, 1 - smoothstep(...BALLOONS.fade, view.night));
      clock.value = flight.seconds;
      group.visible = shown.value > 0;
      if (!group.visible) return;
      for (let i = 0; i < fleet.length; i++) {
        balloonPose(i, clock.value, pose);
        balloons.setMatrixAt(i, pose.matrix);
      }
      balloons.instanceMatrix.needsUpdate = true;
      balloons.computeBoundingSphere();
    },
  };
};
