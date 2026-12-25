import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mod, smoothstep } from '../../../sim/math.ts';
import { roadLift, STATION } from '../../../sim/mirage/course.ts';
import { nightPhase } from '../../../sim/mirage/world.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { WATER_LAYER } from '../../render/reflection.ts';
import { seededRandom } from '../random.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { glslNumber as glsl } from './glsl.ts';

export const MONORAIL = {
  cars: 5,
  long: 13.2,
  gap: 0.5,
  lateral: -19.5,
  rest: 10.5,
  body: { half: 1.42, tall: 3.05, skirt: 1.15, shoulder: 0.5, taper: 0.16 },
  shell: [0.62, 0.64, 0.65],
  stripe: [0.46, 0.035, 0.03],
  band: [-0.55, 0.12],
  soot: { colour: [0.13, 0.116, 0.098], skirt: [-1.1, 0.1], most: 0.5, sill: [0.5, -0.45], runs: 0.4, eave: [2.5, 2.8], roof: 0.5, rough: 0.8, streaks: [2.3, 7.1], fine: [0.05, 0.16] },
  joint: { doors: [4, -2.4], half: 0.74, wide: 0.016, every: 3.3, dark: 0.82, from: -0.95 },
  window: { gain: 0.6, warm: [1, 0.82, 0.57], pixels: [1024, 128], bays: 8 },
  start: 742,
  lead: 190,
  share: 0.5,
  last: STATION.rampFrom - 62,
} as const;

export interface MonorailView {
  readonly group: THREE.Group;
  update(station: number): void;
}

export const trainAt = (station: number): number => MONORAIL.start + MONORAIL.lead + (station - MONORAIL.start) * MONORAIL.share;

function carShape(): THREE.BufferGeometry {
  const { half, tall, skirt, shoulder, taper } = MONORAIL.body, inner = half - taper, outline = new THREE.Shape();
  outline.moveTo(-half * 0.86, -skirt);
  outline.lineTo(half * 0.86, -skirt);
  outline.lineTo(half, 0.1);
  outline.lineTo(inner, tall - shoulder);
  outline.quadraticCurveTo(inner - 0.05, tall, inner - shoulder * 1.3, tall);
  outline.lineTo(-inner + shoulder * 1.3, tall);
  outline.quadraticCurveTo(-inner + 0.05, tall, -inner, tall - shoulder);
  outline.lineTo(-half, 0.1);
  outline.closePath();
  const body = new THREE.ExtrudeGeometry(outline, { depth: MONORAIL.long, bevelEnabled: false, curveSegments: 5 });
  body.translate(0, 0, -MONORAIL.long / 2);
  const bellows = new THREE.BoxGeometry(half * 1.5, tall * 0.8, MONORAIL.gap + 0.1).toNonIndexed();
  bellows.translate(0, tall * 0.42, MONORAIL.long / 2 + MONORAIL.gap / 2);
  const merged = mergeGeometries([body, bellows]);
  body.dispose();
  bellows.dispose();
  return merged;
}

function windowTexture(): THREE.CanvasTexture {
  const { pixels: [wide, high], bays } = MONORAIL.window, canvas = document.createElement('canvas'), random = seededRandom(417);
  canvas.width = wide;
  canvas.height = high;
  const paint = canvas.getContext('2d', { willReadFrequently: true });
  if (paint) {
    paint.fillStyle = '#000';
    paint.fillRect(0, 0, wide, high);
    const bay = wide / bays;
    for (let i = 0; i < bays; i++) {
      const door = i % 4 === 1, x = i * bay + bay * 0.06, w = bay * 0.88, top = door ? high * 0.06 : high * 0.12, h = door ? high * 0.9 : high * 0.56;
      const glow = paint.createLinearGradient(0, top, 0, top + h);
      glow.addColorStop(0, '#fff4dd');
      glow.addColorStop(0.35, '#e8cfa4');
      glow.addColorStop(1, '#6d5638');
      paint.fillStyle = glow;
      paint.fillRect(x, top, w, h);
      paint.fillStyle = 'rgba(20,16,13,0.92)';
      if (door) paint.fillRect(x + w / 2 - 2, top, 4, h);
      const riders = Math.floor(random() * 4);
      for (let k = 0; k < riders; k++) {
        const at = x + w * (0.12 + random() * 0.76), head = high * (0.055 + random() * 0.012), level = top + high * (0.17 + random() * 0.12);
        paint.beginPath();
        paint.arc(at, level, head, 0, Math.PI * 2);
        paint.fill();
        paint.beginPath();
        paint.ellipse(at, level + head * 4.1, head * 2.1, head * 3.2, 0, 0, Math.PI * 2);
        paint.rect(at - head * 2.1, level + head * 4.1, head * 4.2, Math.max(0, top + h - level - head * 4.1));
        paint.fill();
      }
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

export function windowBand(): THREE.BufferGeometry {
  const { half, tall, taper, shoulder } = MONORAIL.body, low = 0.5, high = tall - shoulder - 0.1, lean = (y: number): number => half - taper * (y - 0.1) / (tall - shoulder - 0.1) + 0.012;
  const sides = [-1, 1].map((side) => {
    const plane = new THREE.PlaneGeometry(1, 1), at = plane.getAttribute('position'), uv = plane.getAttribute('uv');
    for (let i = 0; i < at.count; i++) {
      const upper = at.getY(i) > 0, y = upper ? high : low, along = at.getX(i) * side;
      at.setXYZ(i, side * lean(y), y, -along * MONORAIL.long * 0.97);
      uv.setXY(i, uv.getX(i), upper ? 1 : 0);
    }
    plane.computeVertexNormals();
    return plane;
  });
  const merged = mergeGeometries(sides);
  for (const side of sides) side.dispose();
  return merged;
}

const { stripe, band, soot, joint } = MONORAIL;

export const SHELL_NOISE = `varying vec3 vShell;
float shellNoise(float at){ float cell = floor(at), part = fract(at); part *= part * (3.0 - 2.0 * part); return mix(fract(sin(cell * 12.9898) * 43758.5453), fract(sin((cell + 1.0) * 12.9898) * 43758.5453), part); }`;

export const SHELL = `float shellTall = max(fwidth(vShell.y), 0.0001), shellLong = max(fwidth(vShell.z), 0.0001), shellAlong = vShell.z * (vShell.x < 0.0 ? -1.0 : 1.0);
float shellRuns = mix(shellNoise(vShell.z * ${glsl(soot.streaks[0])}) * 0.55 + shellNoise(shellAlong * ${glsl(soot.streaks[1])} + 31.0) * 0.45, 0.5, smoothstep(${glsl(soot.fine[0])}, ${glsl(soot.fine[1])}, shellLong));
float shellDoor = abs(min(abs(shellAlong - ${glsl(joint.doors[0])}), abs(shellAlong - ${glsl(joint.doors[1])})) - ${glsl(joint.half)}), shellPanel = abs(fract(vShell.z / ${glsl(joint.every)}) - 0.5) * ${glsl(joint.every)};
float shellJoint = (1.0 - smoothstep(${glsl(joint.wide)} * 0.5, ${glsl(joint.wide)} * 0.5 + shellLong, min(shellDoor, shellPanel))) * min(${glsl(joint.wide)} / shellLong, 1.0) * smoothstep(${glsl(joint.from)} - shellTall, ${glsl(joint.from)} + shellTall, vShell.y);
float shellBand = smoothstep(${glsl(band[0])} - shellTall, ${glsl(band[0])} + shellTall, vShell.y) * (1.0 - smoothstep(${glsl(band[1])} - shellTall, ${glsl(band[1])} + shellTall, vShell.y));
float shellRoof = smoothstep(${glsl(soot.eave[0])}, ${glsl(soot.eave[1])}, vShell.y), shellSill = (1.0 - shellRoof) * smoothstep(${glsl(soot.sill[1])}, ${glsl(soot.sill[0])}, vShell.y);
float shellSoot = clamp(max(max((1.0 - smoothstep(${glsl(soot.skirt[0])}, ${glsl(soot.skirt[1])}, vShell.y)) * (0.3 + 0.7 * shellRuns), shellSill * smoothstep(0.4, 0.85, shellRuns) * ${glsl(soot.runs)}), shellRoof * ${glsl(soot.roof)} * (0.6 + 0.8 * shellRuns)), 0.0, ${glsl(soot.most)});
diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(${stripe.join(', ')}), shellBand), vec3(${soot.colour.join(', ')}), shellSoot) * (1.0 - ${glsl(joint.dark)} * shellJoint);
diffuseColor.rgb *= mix(0.35, 1.0, smoothstep(-1.1, -0.5, vShell.y));
roughnessFactor = mix(roughnessFactor, ${glsl(soot.rough)}, max(shellSoot, shellRoof));
metalnessFactor *= 1.0 - shellSoot;`;

export function buildMonorail(track: Track, shared: MirageUniforms): MonorailView {
  const { cars, long, gap, lateral, rest, shell, window: pane } = MONORAIL, group = new THREE.Group();
  const paint = finish(new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...shell), roughness: 0.3, metalness: 0.35 }), shared, 'monorail-shell', {
    family: 'metal',
    vertex: { declare: 'varying vec3 vShell;', body: 'vShell = position;' }, declare: SHELL_NOISE,
    fragment: SHELL,
  });
  const glass = new THREE.MeshBasicMaterial({ map: windowTexture(), color: new THREE.Color().setRGB(...pane.warm).multiplyScalar(pane.gain), side: THREE.DoubleSide });
  const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(3.4, 0.12, 0.06) }), white = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(4, 3.7, 3.2) });
  const bodies = new THREE.InstancedMesh(carShape(), paint, cars), windows = new THREE.InstancedMesh(windowBand(), glass, cars);
  const tails = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.2, 0.08), lamp, 2), heads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.22, 0.08), white, 2);
  for (const mesh of [bodies, windows, tails, heads]) {
    mesh.frustumCulled = false;
    mesh.layers.enable(WATER_LAYER);
    group.add(mesh);
  }
  group.visible = false;
  const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), place = new THREE.Vector3(), size = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), frame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
  const set = (mesh: THREE.InstancedMesh, i: number, station: number, across: number, rise: number): void => {
    frameAlong(track, mod(station, track.length), frame);
    turn.setFromAxisAngle(up, Math.atan2(frame.tx, frame.tz));
    place.set(frame.x + frame.nx * (lateral + across), rest + rise + roadLift(mod(station, track.length)), frame.z + frame.nz * (lateral + across));
    mesh.setMatrixAt(i, matrix.compose(place, turn, size));
  };
  return {
    group,
    update(station) {
      const nose = trainAt(station), tail = nose - cars * (long + gap);
      group.visible = station > MONORAIL.start - 40 && nose < MONORAIL.last && nightPhase(station, nose) > 0;
      if (!group.visible) return;
      const drop = (1 - smoothstep(0, 1, nightPhase(station, nose))) * -9;
      for (let i = 0; i < cars; i++) {
        const middle = nose - long / 2 - i * (long + gap);
        set(bodies, i, middle, 0, drop);
        set(windows, i, middle, 0, drop);
      }
      for (const [i, side] of [-0.85, 0.85].entries()) {
        set(tails, i, tail + gap - 0.04, side, 0.55 + drop);
        set(heads, i, nose + 0.04, side, 0.55 + drop);
      }
      for (const mesh of [bodies, windows, tails, heads]) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
