import * as THREE from 'three';
import type { Track } from '../../../sim/track.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { GLIMMER } from './glimmer.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';
import { coarseLocator } from './ground-plan.ts';
import { planBulbs, STREET_BULBS } from './street-bulbs.ts';
import { STREET_TREES, treeStations } from './street-trees.ts';
import type { Triple } from './solid.ts';

export const PAPER = {
  name: 'paper-lanterns',
  spacing: 2.45, edge: [14.2, 18.9], tree: 3.25, frame: 1.8,
  segments: 24,
  profile: [[0, -0.97], [0.058, -0.96], [0.025, -0.8], [0.04, -0.76], [0.026, -0.71],
    [0.115, -0.7], [0.115, -0.65], [0.18, -0.622], [0.257, -0.544], [0.313, -0.432],
    [0.328, -0.305], [0.315, -0.194], [0.272, -0.105], [0.196, -0.029], [0.096, 0.025],
    [0.096, 0.064], [0, 0.064]],
  paper: [-0.65, 0.025], ribs: 15, petals: 8, gold: [1, 0.66, 0.26], brass: [0.17, 0.095, 0.044],
  colours: [0xf65b38, 0xffe5ad, 0xf69c35, 0xcf4330, 0xffda91],
  swing: { phase: [0.17, 0.11], speed: 2.7, gust: 1.24, roll: 0.17, tilt: 0.082, turn: 0.27 },
  gain: 1.48, roughness: 0.83,
} as const;

export function lanternSockets(track: Track, gantries: readonly number[]): Triple[] {
  const locate = coarseLocator(track), trees = treeStations(), { spacing, edge, frame, tree } = PAPER;
  const anchors: Triple[] = [];
  for (const point of planBulbs(track)) {
    const [x, , z] = point, { station, lateral } = locate(x, z);
    if (lateral < edge[0] || lateral > edge[1]) continue;
    if (gantries.some((at) => Math.abs(station - at) < frame)) continue;
    if (trees.some((at) => Math.hypot(station - at, lateral - STREET_TREES.pavement.lateral) < tree)) continue;
    const last = anchors.at(-1);
    if (!last || Math.hypot(last[0] - x, last[2] - z) > spacing) anchors.push(point);
  }
  return anchors;
}

const { paper: [bottom, top], ribs, petals, gold, brass, gain, swing } = PAPER;
const { until, takes } = GLIMMER.wakes;
const VARYING = 'varying vec2 vShadeFold;';
const SHADE = `float paperY = (vShadeFold.y - ${n(bottom)}) / ${n(top - bottom)};
vec2 paperInk = vec2(vShadeFold.x * ${n(petals)}, paperY * ${n(ribs)});
vec2 paperClarity = 1.0 - smoothstep(vec2(0.18), vec2(0.55), fwidth(paperInk));
float paperFold = 0.88 + 0.12 * cos(6.2831853 * paperInk.y) * paperClarity.y;
float paperBelt = abs(paperY - 0.5), paperEdge = max(fwidth(paperY), 0.002);
float paperPanel = smoothstep(0.0, paperEdge, min(paperY, 1.0 - paperY));
float paperDiamond = abs(fract(paperInk.x) - 0.5) + paperBelt * 2.8;
float paperPrint = (1.0 - smoothstep(0.3 - paperEdge, 0.3 + paperEdge, paperDiamond)) * paperClarity.x;
float paperTrim = (1.0 - smoothstep(0.016, 0.016 + paperEdge, abs(paperBelt - 0.33))) * paperClarity.y;
vec3 paperDye = mix(diffuseColor.rgb, ${v(gold)}, max(paperPrint, paperTrim)) * paperFold;
diffuseColor.rgb = mix(${v(brass)}, paperDye, paperPanel);
float paperBulb = smoothstep(${n(until - takes)}, ${n(until)}, uTurn);
totalEmissiveRadiance += paperDye * ${v(STREET_BULBS.tone)} * (${n(STREET_BULBS.level * gain)} * paperBulb * paperPanel * (1.0 - 2.6 * paperBelt * paperBelt));`;

export function buildPaperLanterns(track: Track, shared: MirageUniforms, gantries: readonly number[]) {
  const sockets = lanternSockets(track, gantries);
  const shape = new THREE.LatheGeometry(PAPER.profile.map(([r, y]) => new THREE.Vector2(r, y)), PAPER.segments);
  const material = finish(new THREE.MeshStandardMaterial({ roughness: PAPER.roughness }), shared, PAPER.name, {
    world: 'night', probes: true,
    vertex: { declare: VARYING, body: 'vShadeFold = vec2(uv.x, position.y);' },
    declare: VARYING, fragment: SHADE,
  });
  const mesh = new THREE.InstancedMesh(shape, material, sockets.length), turn = new THREE.Euler(), matrix = new THREE.Matrix4();
  mesh.name = PAPER.name;
  shape.addEventListener('dispose', () => mesh.dispose());
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  sockets.forEach((_, i) => mesh.setColorAt(i, new THREE.Color(PAPER.colours[i % PAPER.colours.length])));
  const update = (): void => {
    const seconds = shared.uTime.value;
    sockets.forEach(([x, y, z], i) => {
      const phase = x * swing.phase[0] + z * swing.phase[1], gust = Math.sin(phase - seconds * swing.gust);
      const beat = seconds * swing.speed + phase + swing.turn * Math.sin(i);
      turn.set(swing.tilt * Math.sin(beat), phase + swing.turn * gust, swing.roll * (0.65 * Math.cos(beat) + 0.35 * gust));
      mesh.setMatrixAt(i, matrix.makeRotationFromEuler(turn).setPosition(x, y, z));
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  update();
  return { mesh, update };
}
