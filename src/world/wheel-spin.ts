import * as THREE from 'three';
import { clamp, smoothstep } from '../../sim/math.ts';
import { withPart, type Dressing } from './car-coat.ts';

export const SPIN = {
  byDay: { shade: 0.95, tread: 2, wall: { rough: 0.5, facing: [0.3, 0.8] }, gloom: 0.28, light: 1.6, rotor: { metal: 0.6, light: 1.7 } },
  haze: [9, 36],
  melt: [24, 58],
  quickest: 160,
  handbrake: 0.85,
  creep: 4,
  rounds: 48,
  edge: 0.008,
  whole: { open: [0, 1], lip: 2 },
  slant: 0.3,
  proud: 0.008,
  dense: 1.4,
  shade: 0.7,
  matte: 0.2,
  gloom: 0.6,
  arms: { ink: [0.42, 1.5], light: [0.65, 1.5] },
  calm: 2,
  sheen: { least: 0.85, most: 2.4, sharp: 3, toward: [0.94, 0.34] },
  lip: { colour: [0.78, 0.83, 0.92], rough: 0.2, faces: [0.2, 0.6], solid: [0.86, 1], dim: 0.26, over: [-0.75, 0.55] },
  rubber: 0.6,
  gone: 0.004,
  order: { spokes: -3, disc: -2 },
  brake: { first: 0.145, gap: 0.016, rows: 4, count: 40, twist: 0.35, hole: 0.0038, dark: 0.85, seen: [0.5, 1.5], bell: { radius: 0.128, colour: [0.045, 0.047, 0.05], metal: 0.5, groove: 0.004, shade: 0.5 }, nut: { radius: 0.019, colour: [0.34, 0.345, 0.36], metal: 0.8 } },
} as const;

type Ring = readonly [radius: number, across: number, cover: number];

export interface Spokes {
  readonly open: readonly [number, number];
  readonly arms: number;
  readonly lip: number;
  readonly rings: readonly Ring[];
}

export const SPOKES = {
  strada: { open: [0.036, 0.279], arms: 10, lip: 0.26, rings: [[0.028, -0.134, 1], [0.075, -0.149, 1], [0.0825, -0.151, 0.82], [0.0875, -0.153, 0.71], [0.1075, -0.159, 0.57], [0.1175, -0.164, 0.42], [0.1275, -0.168, 0.41], [0.1475, -0.169, 0.48], [0.1775, -0.17, 0.33], [0.2125, -0.172, 0.27], [0.2325, -0.173, 0.23], [0.25, -0.173, 0.23], [0.2575, -0.173, 0.84], [0.26, -0.174, 1], [0.2655, -0.1785, 1], [0.2725, -0.18, 1], [0.28, -0.1785, 1], [0.287, -0.173, 1]] },
  'ponente-front': { open: [0.06, 0.235], arms: 10, lip: 0.238, rings: [[0.059, -0.075, 1], [0.0625, -0.075, 0.75], [0.0675, -0.076, 0.69], [0.0825, -0.08, 0.54], [0.1125, -0.087, 0.37], [0.1375, -0.094, 0.31], [0.1625, -0.099, 0.42], [0.2275, -0.109, 0.25], [0.236, -0.109, 0.33]] },
  'ponente-rear': { open: [0.06, 0.245], arms: 10, lip: 0.248, rings: [[0.059, -0.103, 1], [0.0625, -0.103, 0.75], [0.0675, -0.104, 0.69], [0.0875, -0.109, 0.5], [0.1125, -0.115, 0.37], [0.1375, -0.121, 0.31], [0.1675, -0.126, 0.39], [0.246, -0.137, 0.25]] },
  'libeccio-front': { open: [0.07, 0.245], arms: 10, lip: 0.25, rings: [[0.069, -0.09, 1], [0.0725, -0.09, 0.65], [0.0925, -0.091, 0.44], [0.1125, -0.092, 0.33], [0.1825, -0.095, 0.36], [0.2025, -0.098, 0.28], [0.246, -0.1, 0.31]] },
  'libeccio-rear': { open: [0.07, 0.26], arms: 10, lip: 0.264, rings: [[0.069, -0.07, 1], [0.0725, -0.07, 0.64], [0.0975, -0.071, 0.42], [0.1175, -0.073, 0.31], [0.261, -0.088, 0.31]] },
  'ostro-front': { open: [0.075, 0.265], arms: 5, lip: 0.27, rings: [[0.074, -0.081, 1], [0.0775, -0.081, 0.44], [0.1025, -0.09, 0.29], [0.1525, -0.104, 0.17], [0.2075, -0.117, 0.14], [0.266, -0.123, 0.14]] },
  'ostro-rear': { open: [0.075, 0.275], arms: 5, lip: 0.28, rings: [[0.074, -0.091, 1], [0.0775, -0.091, 0.44], [0.0925, -0.1, 0.35], [0.1375, -0.123, 0.19], [0.1875, -0.143, 0.14], [0.2475, -0.159, 0.14], [0.276, -0.162, 0.14]] },
} as const satisfies Readonly<Record<string, Spokes>>;

const TABLES: Readonly<Record<string, Spokes>> = SPOKES;

export const spokesOf = (wheel: string): Spokes | null => TABLES[wheel] ?? null;

export interface WheelSpin {
  readonly uSpun: THREE.IUniform<THREE.Vector3>;
  readonly melting: THREE.Object3D[];
  turn(rate: number, dt: number): void;
}

export function createWheelSpin(): WheelSpin {
  const uSpun = { value: new THREE.Vector3() }, melting: THREE.Object3D[] = [];
  let pace = 0;
  return {
    uSpun,
    melting,
    turn(rate, dt) {
      pace += clamp(Math.abs(rate) - pace, -SPIN.quickest * dt, SPIN.quickest * dt);
      uSpun.value.set(smoothstep(...SPIN.haze, pace), smoothstep(...SPIN.melt, pace), (uSpun.value.z + Math.sign(rate) * SPIN.creep * dt) % (Math.PI * 2));
      for (const part of melting) part.visible = uSpun.value.y < 1;
    },
  };
}

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value)), list = (values: readonly number[]): string => values.map(glsl).join(', ');

const BRAKE = SPIN.brake;

const RISE = { declare: 'varying float vSpunRise;', body: 'vSpunRise = (mat3(modelMatrix) * position).y;' };

const LIP = `vec3(${list(SPIN.lip.colour)}) * mix(1.0, ${glsl(SPIN.lip.dim)}, smoothstep(${list(SPIN.lip.over)}, vSpunRise / max(length(vRest.yz), 0.001)))`;

const lifted = (base: Dressing): Dressing => ({ ...base, declare: `${base.declare}\n${RISE.declare}`, vertex: { declare: `${base.vertex?.declare ?? ''}\n${RISE.declare}`, body: `${base.vertex?.body ?? ''}\n${RISE.body}` } });

const POLISH = `metalnessFactor = mix(metalnessFactor, 1.0, spunLip);
roughnessFactor = mix(roughnessFactor, ${glsl(SPIN.lip.rough)}, spunLip);`;

export const spunSpokes = (base: Dressing, { uSpun }: WheelSpin, { open: [from, to], lip }: Pick<Spokes, 'open' | 'lip'>): Dressing => ({
  ...lifted(base),
  ...withPart(base, 'spokes'),
  key: `${base.key}-spokes`,
  declare: `${lifted(base).declare}\nuniform vec3 uSpun;\nuniform vec3 uSpunOpen;`,
  uniforms: { ...base.uniforms, uSpun, uSpunOpen: { value: new THREE.Vector3(from, to, lip) } },
  surface: `${base.surface}
float spunAt = length(vRest.yz), spunLip = smoothstep(uSpunOpen.z - ${glsl(SPIN.edge)}, uSpunOpen.z, spunAt) * smoothstep(${list(SPIN.lip.faces)}, abs(normalize(vRestNormal).x));
diffuseColor.a *= 1.0 - uSpun.y * smoothstep(uSpunOpen.x - ${glsl(SPIN.edge)}, uSpunOpen.x, spunAt) * (1.0 - smoothstep(uSpunOpen.y, uSpunOpen.y + ${glsl(SPIN.edge)}, spunAt));
if (diffuseColor.a < ${glsl(SPIN.gone)}) discard;
diffuseColor.rgb = mix(diffuseColor.rgb, ${LIP}, spunLip);
coatShade = mix(coatShade, sqrt(max(coatShade, 0.0)), spunLip);
${POLISH}`,
});

export const discShade = (base: Dressing): Dressing => ({ ...base, ...(base.parts ? { parts: ['disc-shade', ...base.parts] } : {}), key: `${base.key}-disc-shade`, surface: `coatShade = ${glsl(SPIN.shade)};\n${base.surface}` });

export const spunHaze = (base: Dressing, { uSpun }: WheelSpin, { arms, lip }: Pick<Spokes, 'arms' | 'lip'>): Dressing => ({
  ...lifted(base),
  ...withPart(base, 'haze'),
  key: `${base.key}-spun`,
  declare: `${lifted(base).declare}\nuniform vec3 uSpun;\nuniform vec2 uSpunMake;\nfloat spunInk = 1.0;`,
  uniforms: { ...base.uniforms, uSpun, uSpunMake: { value: new THREE.Vector2(arms, lip) } },
  surface: `${base.surface}
vec2 spunWay = normalize(vRest.yz);
float spunLip = smoothstep(${list(SPIN.lip.solid)}, vShade) * smoothstep(uSpunMake.y - ${glsl(SPIN.edge)}, uSpunMake.y, length(vRest.yz));
float spunArm = 0.5 + 0.5 * cos(uSpunMake.x * (atan(spunWay.y, spunWay.x) - uSpun.z));
spunInk = 1.0 - pow(max(1.0 - vShade, 0.0), ${glsl(SPIN.dense)} / max(abs(normalize(vRestView).x), ${glsl(SPIN.slant)}));
spunInk = clamp(spunInk * mix(mix(${list(SPIN.arms.ink)}, spunArm), 1.0, vShade), 0.0, 1.0) * uSpun.x;
diffuseColor.a *= mix(mix(${glsl(SPIN.byDay.gloom)}, ${glsl(SPIN.gloom)}, uCarNight) * uSpun.y, 1.0, spunInk);
if (diffuseColor.a < ${glsl(SPIN.gone)}) discard;
float spunLight = mix(${glsl(SPIN.byDay.light)}, 1.0, uCarNight) * mix(${glsl(SPIN.sheen.least)}, ${glsl(SPIN.sheen.most)}, pow(max(abs(dot(spunWay, vec2(${list(SPIN.sheen.toward)}))), 0.0), ${glsl(SPIN.sheen.sharp)})) * mix(mix(${list(SPIN.arms.light)}, spunArm), 1.0, vShade);
diffuseColor.rgb = mix(min(diffuseColor.rgb * spunLight / (1.0 + ${glsl(SPIN.calm)} * luminance(diffuseColor.rgb)), vec3(1.0)), ${LIP}, spunLip);
coatShade /= mix(1.0, ${glsl(SPIN.shade)}, spunLip);
roughnessFactor = min(roughnessFactor + ${glsl(SPIN.matte)}, 1.0);
${POLISH}`,
  finish: `${base.finish ?? ''}
gl_FragColor.rgb *= spunInk / max(diffuseColor.a, ${glsl(SPIN.gone)});`,
});

export const spunDisc = (base: Dressing, spin: WheelSpin, spokes: Pick<Spokes, 'arms' | 'lip'>): Dressing => spunHaze(discShade(base), spin, spokes);

export const rubber = (base: Dressing): Dressing => ({
  ...base,
  ...withPart(base, 'rubber'),
  key: `${base.key}-rubber`,
  surface: `${base.surface}
coatShade *= mix(${glsl(SPIN.byDay.shade)}, ${glsl(SPIN.rubber)}, uCarNight);
diffuseColor.rgb *= mix(${glsl(SPIN.byDay.tread)}, 1.0, uCarNight);
roughnessFactor = mix(roughnessFactor, min(roughnessFactor, ${glsl(SPIN.byDay.wall.rough)}), (1.0 - uCarNight) * smoothstep(${list(SPIN.byDay.wall.facing)}, abs(normalize(vRestNormal).x)));`,
});

export const rotor = (base: Dressing): Dressing => ({
  ...base,
  ...withPart(base, 'rotor'),
  key: `${base.key}-rotor`,
  surface: `${base.surface}
metalnessFactor *= mix(${glsl(SPIN.byDay.rotor.metal)}, 1.0, uCarNight);
diffuseColor.rgb *= mix(${glsl(SPIN.byDay.rotor.light)}, 1.0, uCarNight);`,
});

export const drilled = (base: Dressing, { uSpun }: WheelSpin): Dressing => ({
  ...base,
  ...withPart(base, 'drilled'),
  key: `${base.key}-drilled`,
  declare: `${base.declare}\nuniform vec3 uSpun;`,
  uniforms: { ...base.uniforms, uSpun },
  surface: `${base.surface}
float discAt = length(vRest.yz), discPixel = max(fwidth(discAt), 0.00001), discRow = clamp(floor((discAt - ${glsl(BRAKE.first)}) / ${glsl(BRAKE.gap)} + 0.5), 0.0, ${glsl(BRAKE.rows - 1)});
float discRing = ${glsl(BRAKE.first)} + discRow * ${glsl(BRAKE.gap)}, discOut = discAt - discRing, discPitch = discRing * ${glsl(Math.PI * 2 / BRAKE.count)};
float discAlong = (fract(atan(vRest.y, vRest.z + 0.00001) * ${glsl(BRAKE.count / (Math.PI * 2))} + discRow * ${glsl(BRAKE.twist)}) - 0.5) * discPitch;
float discHole = 1.0 - smoothstep(max(${glsl(BRAKE.hole)} - discPixel, 0.0), ${glsl(BRAKE.hole)} + discPixel, length(vec2(discAlong, discOut)));
discHole = mix(discHole, 2.0 * sqrt(max(${glsl(BRAKE.hole)} * ${glsl(BRAKE.hole)} - discOut * discOut, 0.0)) / discPitch, uSpun.y) * (1.0 - smoothstep(${list(BRAKE.seen)}, discPixel / ${glsl(BRAKE.hole)}));
float discBell = 1.0 - smoothstep(${glsl(BRAKE.bell.radius)} - discPixel, ${glsl(BRAKE.bell.radius)} + discPixel, discAt), discGroove = (discAt - ${glsl(BRAKE.bell.radius)}) / max(${glsl(BRAKE.bell.groove)}, discPixel), discNut = 1.0 - smoothstep(${glsl(BRAKE.nut.radius)} - discPixel, ${glsl(BRAKE.nut.radius)} + discPixel, discAt);
diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - ${glsl(BRAKE.dark)} * discHole), mix(vec3(${list(BRAKE.bell.colour)}), vec3(${list(BRAKE.nut.colour)}), discNut), discBell);
metalnessFactor = mix(metalnessFactor * (1.0 - discHole), mix(${glsl(BRAKE.bell.metal)}, ${glsl(BRAKE.nut.metal)}, discNut), discBell);
coatShade *= 1.0 - ${glsl(BRAKE.bell.shade)} * exp(-discGroove * discGroove);`,
});

export function spunShape({ rings }: Spokes): THREE.BufferGeometry {
  const { rounds, proud } = SPIN, position: number[] = [], normal: number[] = [], cover: number[] = [], index: number[] = [];
  rings.forEach((ring, i) => {
    const [radius, across, covered] = ring, [lowRadius, lowAcross] = rings[i - 1] ?? ring, [highRadius, highAcross] = rings[i + 1] ?? ring, slope = (highAcross - lowAcross) / Math.max(highRadius - lowRadius, 1e-6), long = Math.hypot(1, slope);
    for (let k = 0; k <= rounds; k++) {
      const turn = k / rounds * Math.PI * 2, y = Math.cos(turn), z = Math.sin(turn);
      position.push(across - proud, radius * y, radius * z);
      normal.push(-1 / long, slope * y / long, slope * z / long);
      cover.push(Math.round(covered * 255));
      if (i === 0 || k === rounds) continue;
      const here = i * (rounds + 1) + k, inside = here - rounds - 1;
      index.push(inside, here + 1, here, inside, inside + 1, here + 1);
    }
  });
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  shape.setAttribute('aRest', shape.getAttribute('position'));
  shape.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(position.length / 3 * 2), 2));
  shape.setAttribute('_ao', new THREE.BufferAttribute(Uint8Array.from(cover), 1, true));
  shape.setIndex(index);
  shape.computeBoundingSphere();
  return shape;
}

export interface PartedWheel {
  readonly kept: THREE.BufferGeometry;
  readonly spokes: THREE.BufferGeometry;
}

export function partWheel(shape: THREE.BufferGeometry, [from, to]: Spokes['open']): PartedWheel {
  const place = shape.getAttribute('position'), index = shape.getIndex(), count = index ? index.count : place.count, at = (i: number): number => (index ? index.getX(i) : i), kept: number[] = [], spokes: number[] = [];
  const open = Uint8Array.from({ length: place.count }, (_, i) => {
    const radius = Math.hypot(place.getY(i), place.getZ(i));
    return Number(radius > from && radius < to);
  });
  for (let i = 0; i < count; i += 3) {
    const a = at(i), b = at(i + 1), c = at(i + 2);
    (open[a] && open[b] && open[c] ? spokes : kept).push(a, b, c);
  }
  const share = (corners: number[]): THREE.BufferGeometry => {
    const part = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(shape.attributes)) part.setAttribute(name, attribute);
    part.setIndex(corners);
    part.computeBoundingSphere();
    return part;
  };
  return { kept: share(kept), spokes: share(spokes) };
}

export function meltable(mesh: THREE.Mesh, material: THREE.Material, { melting }: WheelSpin, parted?: PartedWheel): void {
  material.transparent = true;
  material.depthWrite = true;
  material.forceSinglePass = true;
  mesh.material = material;
  mesh.renderOrder = SPIN.order.spokes;
  if (!parted) {
    melting.push(mesh);
    return;
  }
  const spokes = mesh.clone();
  mesh.geometry = parted.kept;
  spokes.geometry = parted.spokes;
  spokes.name = 'Melting spokes';
  mesh.parent?.add(spokes);
  melting.push(spokes);
}

export function discMesh(shape: THREE.BufferGeometry, material: THREE.MeshStandardMaterial): THREE.Mesh {
  const disc = new THREE.Mesh(shape, material);
  material.transparent = true;
  material.depthWrite = false;
  material.forceSinglePass = true;
  material.normalMap = material.roughnessMap = material.metalnessMap = null;
  disc.name = 'Spun spokes';
  disc.renderOrder = SPIN.order.disc;
  disc.receiveShadow = true;
  return disc;
}

export interface SpunWheel {
  readonly spin: WheelSpin;
  readonly disc: THREE.Mesh;
  readonly finishes: ReadonlyMap<THREE.Material, (base: Dressing) => Dressing>;
}

export const FORGED = { spokes: 'Rim', named: 'Forging', turning: '_Spin', brake: 'BrakeRotor' } as const;

export function spinSpokes(wheel: THREE.Object3D, spokes: Spokes, shape: THREE.BufferGeometry, parts: Map<THREE.BufferGeometry, PartedWheel>): SpunWheel | null {
  const spin = createWheelSpin(), finishes = new Map<THREE.Material, (base: Dressing) => Dressing>(), own = new Map<THREE.Material, THREE.Material>();
  let disc: THREE.Mesh | null = null;
  for (const part of [...wheel.children.find(({ name }) => name.endsWith(FORGED.turning))?.children ?? []]) {
    if (!(part instanceof THREE.Mesh) || !(part.material instanceof THREE.MeshStandardMaterial) || !(part.name.startsWith(FORGED.named) || part.material.name === FORGED.brake)) continue;
    const from = part.material, material = own.get(from) ?? from.clone();
    own.set(from, material);
    if (from.name === FORGED.brake) {
      part.material = material;
      finishes.set(material, (base) => drilled(base, spin));
      continue;
    }
    if (from.name !== FORGED.spokes) {
      meltable(part, material, spin);
      finishes.set(material, (base) => spunSpokes(base, spin, SPIN.whole));
      continue;
    }
    const whole = part.geometry, parted = parts.get(whole) ?? partWheel(whole, spokes.open);
    parts.set(whole, parted);
    meltable(part, material, spin, parted);
    finishes.set(material, (base) => spunSpokes(base, spin, spokes));
    if (disc) continue;
    const haze = from.clone();
    disc = discMesh(shape, haze);
    disc.scale.copy(part.scale);
    disc.rotation.y = wheel.position.x > 0 ? Math.PI : 0;
    finishes.set(haze, (base) => spunDisc(base, spin, spokes));
  }
  if (!disc) return null;
  wheel.add(disc);
  return { spin, disc, finishes };
}
