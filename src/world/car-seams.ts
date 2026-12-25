import * as THREE from 'three';
import { withPart, type Dressing } from './car-coat.ts';

export const CAR_SEAMS = {
  half: 0.0028,
  pixels: 0.6,
  soft: [0.5, 1.5],
  dark: 0.74,
  lip: 0.018,
  lipShade: 0.42,
  tilt: 0.3,
  fade: [0.016, 0.05],
} as const;

export type Place = readonly [number, number, number];
export type SeamLine = readonly Place[];

export interface SeamHalves {
  readonly rear: readonly SeamLine[];
  readonly front: readonly SeamLine[];
}

export const STRADA_GAPS: SeamHalves = {
  rear: [
    [[0, 1.179, -0.4717], [0.265, 1.1712, -0.4776], [0.474, 1.1625, -0.5739], [0.566, 1.1365, -0.6205]],
    [[0.566, 1.1365, -0.6205], [0.6347, 1.1356, -0.5684], [0.6606, 1.1137, -0.5453]],
    [[0.544, 1.1042, -0.8522], [0.566, 1.1365, -0.6205]],
    [[0.8035, 0.8507, -0.3238], [0.8898, 0.8005, -0.4249], [0.9292, 0.7705, -0.4713], [0.937, 0.762, -0.4786], [0.9422, 0.7145, -0.4721], [0.943, 0.6846, -0.4637], [0.9361, 0.5848, -0.4222], [0.9235, 0.4857, -0.3699], [0.914, 0.3793, -0.307]],
  ],
  front: [
    [[1.0148, 0.198, 0.8847], [1.02, 0.222, 0.8885], [1.0237, 0.2849, 0.8973], [1.0269, 0.3902, 0.9052], [1.0243, 0.4697, 0.9083], [1.0142, 0.5653, 0.9092], [0.9825, 0.6717, 0.9019], [0.9576, 0.7226, 0.8945], [0.9438, 0.7408, 0.8892], [0.913, 0.762, 0.8812]],
    [[0.8391, 0.8415, 1.3093], [0.8409, 0.844, 1.3163], [0.8133, 0.8269, 1.419], [0.7771, 0.8007, 1.532], [0.7, 0.7382, 1.7321], [0.6225, 0.6709, 1.9012], [0.5267, 0.5835, 2.0813], [0.4968, 0.5546, 2.1306]],
    [[0.4968, 0.5546, 2.1306], [0.4552, 0.545, 2.1523], [0.385, 0.5363, 2.1759], [0.2851, 0.5263, 2.2027], [0.1448, 0.5152, 2.2294], [0.1239, 0.5175, 2.2274], [0.0747, 0.5342, 2.204], [0, 0.537, 2.2014]],
    [[1.0356, 0.6999, 1.51], [0.969, 0.6913, 1.65], [0.9092, 0.6797, 1.7499], [0.8789, 0.6719, 1.7852]],
  ],
};

const EDGES: SeamHalves = {
  rear: [
    [[0.914, 0.3793, -0.307], [0.9003, 0.2787, -0.226], [0.8981, 0.2642, -0.2053], [0.8985, 0.2583, -0.175], [0.904, 0.2512, -0.0637], [0.9179, 0.2416, 0.1]],
    [[0.9361, 0.7113, -0.3992], [0.9188, 0.6755, -0.1896], [0.9173, 0.6596, -0.1752], [0.9174, 0.6499, -0.1818], [0.9366, 0.6836, -0.3906], [0.9374, 0.6998, -0.4044], [0.9361, 0.7113, -0.3992]],
  ],
  front: [
    [[0.9179, 0.2416, 0.1], [0.9392, 0.2308, 0.2871], [0.9931, 0.2083, 0.6751], [1.0148, 0.198, 0.8847]],
  ],
};

export const STRADA_SEAMS = {
  middle: 0.1,
  reach: 0.0074,
  resolved: [0.003, 0.009],
  flange: { dark: 0.84, near: [0.012, 0.024], facing: [0.2, 0.42], beside: [0.84, 0.88], wall: { ahead: 1.2, from: 0.86, height: [0.7, 0.76] } },
  flap: { at: [-0.7912, 0.9356, -0.7474], way: [-0.4585, 0.8726, 0.1684], radius: 0.0752, half: 0.0016, tall: 0.03 },
  rear: [...STRADA_GAPS.rear, ...EDGES.rear],
  front: [...STRADA_GAPS.front, ...EDGES.front],
} as const;

export const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
export const list = (values: readonly number[]): string => values.map(glsl).join(', ');

const { half, pixels, soft, dark, lip, lipShade, tilt, fade } = CAR_SEAMS;

const { flange, flap, middle, resolved } = STRADA_SEAMS;

export const seamPoints = (lines: readonly SeamLine[]): THREE.Vector4[] => lines.flatMap((line) => line.map((place, i) => new THREE.Vector4(...place, i === 0 ? 1 : 0)));

const REAR = seamPoints(STRADA_SEAMS.rear), ALL = [...REAR, ...seamPoints(STRADA_SEAMS.front)];

export const SEAM_ROOM = ALL.length;

export const SEAM_DECLARE = `
uniform vec4 uSeams[${SEAM_ROOM}];
vec4 seamNear(vec3 p, int from, int to, out vec3 run){
  vec4 near = vec4(0.0, 0.0, 0.0, 1.0);
  run = vec3(0.0, 0.0, 1.0);
  for (int i = from + 1; i < to; i++) {
    if (uSeams[i].w > 0.5) continue;
    vec3 along = uSeams[i].xyz - uSeams[i - 1].xyz, gap = p - uSeams[i - 1].xyz;
    gap -= along * clamp(dot(gap, along) / max(dot(along, along), 0.000001), 0.0, 1.0);
    float away = dot(gap, gap);
    if (away < near.w) { near = vec4(gap, away); run = along; }
  }
  near.w = sqrt(near.w);
  return near;
}`;

export const SEAM_ASK = `
vec3 seamWay = normalize(vRestNormal), seamPlace = vRest, seamRun;
int seamFrom = 0, seamTo = 0;`;

export const SEAM_FIND = 'vec4 seamAt = seamNear(seamPlace, seamFrom, seamTo, seamRun);';

export const seamed = (paint: Dressing): Pick<Dressing, 'declare' | 'surface'> => ({ declare: `${paint.declare}\n${SEAM_DECLARE}`, surface: `${paint.surface}\n${SEAM_ASK}` });

export const lineDark = (share: string, width: string, away: string): string => `${glsl(dark)} * ${share} * (1.0 - smoothstep(${width} * ${glsl(soft[0])}, ${width} * ${glsl(soft[1])}, ${away}))`;
export const lineShow = (pixel: string): string => `(1.0 - smoothstep(${list(fade)}, ${pixel}))`;

export const seamCut = (share: string, lean: string): string => `
float seamHalf = max(${glsl(half)}, seamPixel * ${glsl(pixels)}), seamDark = seamShow * ${lineDark(share, 'seamHalf', 'seamAt.w')};
vec3 seamLean = normalMatrix * (seamAt.xyz * vec3(vRest.x < 0.0 ? -1.0 : 1.0, 1.0, 1.0)) * (${lean} * smoothstep(0.0, seamHalf, seamAt.w) * (1.0 - smoothstep(seamHalf, max(${glsl(lip)}, seamHalf + 0.001), seamAt.w)) * ${glsl(tilt)} / max(seamAt.w, 0.00001));
normal = normalize(normal - seamLean);
#ifdef USE_CLEARCOAT
  clearcoatNormal = normalize(clearcoatNormal - seamLean);
#endif`;

export const SEAM_SHADE = `
diffuseColor.rgb *= 1.0 - seamDark;
coatShade *= (1.0 - seamDark) * (1.0 - ${glsl(lipShade)} * seamShow * exp(-seamAt.w / ${glsl(lip)}));`;

const STRADA_SURFACE = `
seamPlace.x = abs(vRest.x);
seamFrom = vRest.z < ${glsl(middle)} ? 0 : ${REAR.length};
seamTo = vRest.z < ${glsl(middle)} ? ${REAR.length} : ${ALL.length};
${SEAM_FIND}
vec3 seamHand = vec3(vRest.x < 0.0 ? -1.0 : 1.0, 1.0, 1.0), seamOut = seamWay * seamHand;
vec3 seamSide = cross(seamOut, seamRun) * vec3(seamHand.x, 1.0, 1.0);
seamSide /= max(length(seamSide), 0.000001);
float seamPixel = length(vec2(dot(seamSide, restAcross), dot(seamSide, restDown))), seamShow = ${lineShow('seamPixel')};
${seamCut(`sqrt(${glsl(half)} / seamHalf)`, `seamShow * (1.0 - smoothstep(${list(resolved)}, seamPixel))`)}
vec3 flapAway = vRest - vec3(${list(flap.at)}), flapWay = vec3(${list(flap.way)});
float flapUp = dot(flapAway, flapWay);
flapAway -= flapWay * flapUp;
float flapAcross = length(flapAway);
flapAway /= max(flapAcross, 0.000001);
float flapPixel = length(vec2(dot(flapAway, restAcross), dot(flapAway, restDown))), flapHalf = max(${glsl(flap.half)}, flapPixel * ${glsl(pixels)});
seamDark = max(seamDark, step(abs(flapUp), ${glsl(flap.tall)}) * ${lineShow('flapPixel')} * ${lineDark(`sqrt(${glsl(flap.half)} / flapHalf)`, 'flapHalf', `abs(flapAcross - ${glsl(flap.radius)})`)});
float seamWall = vRest.z < ${glsl(flange.wall.ahead)} && seamPlace.x > ${glsl(flange.wall.from)} ? 1.0 - smoothstep(${list(flange.wall.height)}, vRest.y) : 0.0;
float seamOver = max(seamOut.y * (1.0 - seamWall), seamOut.x * smoothstep(${list(flange.beside)}, seamPlace.x));
seamDark = max(seamDark, ${glsl(flange.dark)} * (1.0 - smoothstep(${list(flange.facing)}, seamOver)) * (1.0 - smoothstep(${list(flange.near)}, seamAt.w)));
${SEAM_SHADE}`;

export const stradaPaint = (paint: Dressing): Dressing => ({
  ...paint,
  ...withPart(paint, 'strada-paint'),
  key: 'strada-paint',
  declare: seamed(paint).declare,
  surface: `${seamed(paint).surface}\n${STRADA_SURFACE}`,
  uniforms: { ...paint.uniforms, uSeams: { value: ALL } },
});

interface Cut {
  readonly box: THREE.Box3;
  readonly parts: readonly THREE.Line3[];
}

const cutOf = (line: SeamLine, reach: number): Cut => {
  const points = line.map((place) => new THREE.Vector3(...place));
  return { box: new THREE.Box3().setFromPoints(points).expandByScalar(reach), parts: points.slice(1).map((end, i) => new THREE.Line3(points[i], end)) };
};

const here = new THREE.Vector3(), spot = new THREE.Vector3(), nearest = new THREE.Vector3();

function onSeam(place: THREE.Vector3, cuts: readonly Cut[], reach: number): THREE.Vector3 | null {
  let best = reach;
  for (const { box, parts } of cuts) {
    if (!box.containsPoint(place)) continue;
    for (const part of parts) {
      const away = part.closestPointToPoint(place, true, spot).distanceTo(place);
      if (away >= best) continue;
      best = away;
      nearest.copy(spot);
    }
  }
  return best < reach ? nearest : null;
}

export function closeGaps(car: THREE.Object3D, { rear, front }: SeamHalves = STRADA_GAPS, reach: number = STRADA_SEAMS.reach): number {
  const cuts = [...rear, ...front].map((line) => cutOf(line, reach));
  let moved = 0;
  car.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || node.material.name !== 'Paint') return;
    const place = node.geometry.getAttribute('position');
    for (let i = 0; i < place.count; i++) {
      const hand = place.getX(i) < 0 ? -1 : 1, seam = onSeam(here.set(place.getX(i) * hand, place.getY(i), place.getZ(i)), cuts, reach);
      if (!seam) continue;
      place.setXYZ(i, seam.x * hand, seam.y, seam.z);
      moved += 1;
    }
    place.needsUpdate = true;
  });
  return moved;
}
