import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { roadLift, STATION } from '../../../sim/mirage/course.ts';
import { tilePhase, WAVES } from '../../../sim/mirage/world.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { seededRandom } from '../random.ts';
import { surfaceMaps, surfaceUrl, tiledTexture } from '../surfaces.ts';
import { finish, FRONT_AWAY, type MirageUniforms } from './finish.ts';
import { extrude, tileAt, type ProfilePoint, type Spot } from './place.ts';
import { exitSign } from './signs.ts';
import { createTileField, type Tile } from './tiles.ts';

export const TUNNEL = {
  shownUntil: 900,
  shownBeforeEnd: 200,
  wall: 12.9,
  skirt: 0.62,
  bandTop: 2.9,
  rise: 5.3,
  vaultPanels: 12,
  panelMetres: 3.2,
  panelGap: 0.045,
  thickness: 0.07,
  backing: 0.34,
  jitterMetres: 11,
  lining: 0xd8dedd,
  liningLead: 16,
  liningGlow: [0.34, 0.37, 0.37],
  liningTeal: [0.1, 0.5, 0.47],
  liningAged: [0.62, 0.56, 0.5],
  liningRib: { metres: 3.2, half: 0.09, shade: 0.5, soft: 0.02 },
  concreteTint: 0x857b6e,
  whiteColour: 0xe9efee,
  tealColour: 0x0f6f6a,
  edgeColour: [0.5, 0.47, 0.42],
  backGlow: [0.5, 0.36, 0.24],
  kerbRelief: 0.35,
  sodiumColour: [3.8, 2.3, 1.05],
  stripColour: [1.7, 1.86, 1.9],
  globeColour: [3, 1.85, 0.92],
  lampAngle: 0.98,
  stripAngles: [1.16, 1.36],
  markerColour: [1.7, 1.05, 0.45],
  exitGlow: 0.95,
  ringColour: [2.7, 1.75, 0.92],
  ringRadius: 0.17,
} as const;

export function vaultPoint(angle: number, inset = 0): ProfilePoint {
  return { lateral: Math.cos(angle) * (TUNNEL.wall - inset), y: TUNNEL.bandTop + Math.sin(angle) * (TUNNEL.rise - inset) };
}

export function vaultLean(lateral: number, y: number): number {
  return Math.atan2(lateral / TUNNEL.wall ** 2, -(y - TUNNEL.bandTop) / TUNNEL.rise ** 2);
}

export function tunnelProfile(outset: number): ProfilePoint[] {
  const points: ProfilePoint[] = [{ lateral: TUNNEL.wall + outset, y: -0.4 }];
  for (let i = 0; i <= TUNNEL.vaultPanels; i++) points.push(vaultPoint(Math.PI * i / TUNNEL.vaultPanels, -outset));
  points.push({ lateral: -TUNNEL.wall - outset, y: -0.4 });
  return points;
}

interface PanelRow {
  readonly a: ProfilePoint;
  readonly b: ProfilePoint;
  readonly low: boolean;
}

function panelRows(): PanelRow[] {
  const rows: PanelRow[] = [];
  for (const side of [1, -1]) rows.push({ a: { lateral: side * TUNNEL.wall, y: TUNNEL.skirt }, b: { lateral: side * TUNNEL.wall, y: TUNNEL.bandTop }, low: true });
  for (let i = 0; i < TUNNEL.vaultPanels; i++) rows.push({ a: vaultPoint(Math.PI * i / TUNNEL.vaultPanels), b: vaultPoint(Math.PI * (i + 1) / TUNNEL.vaultPanels), low: false });
  return rows;
}

export function planPanels(track: Track): { readonly vault: Spot[]; readonly band: Spot[] } {
  const random = seededRandom(41), vault: Spot[] = [], band: Spot[] = [];
  const steps = Math.round((STATION.tunnelTo - STATION.tunnelFrom) / TUNNEL.panelMetres), length = (STATION.tunnelTo - STATION.tunnelFrom) / steps;
  const frame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }, next = { ...frame };
  for (let step = 0; step < steps; step++) {
    const station = STATION.tunnelFrom + (step + 0.5) * length;
    frameAlong(track, station - length / 2, frame);
    frameAlong(track, station + length / 2, next);
    panelRows().forEach(({ a, b, low }, row) => {
      const lateral = (a.lateral + b.lateral) / 2, y = (a.y + b.y) / 2, width = Math.hypot(b.lateral - a.lateral, b.y - a.y);
      const outer = Math.abs(a.lateral) > Math.abs(b.lateral) ? a.lateral : b.lateral;
      const chord = Math.hypot(next.x + next.nx * outer - frame.x - frame.nx * outer, next.z + next.nz * outer - frame.z - frame.nz * outer);
      (low ? band : vault).push({
        station, lateral, y, lean: vaultLean(lateral, low ? TUNNEL.bandTop : y), side: Math.sign(lateral) || 1,
        size: [width - TUNNEL.panelGap, TUNNEL.thickness, chord - TUNNEL.panelGap],
        delay: random() * TUNNEL.jitterMetres, seed: random(), place: [row * 2.2, step * length, width, chord],
      });
    });
  }
  return { vault, band };
}

export interface TunnelView {
  readonly group: THREE.Group;
  readonly glowing: THREE.Object3D[];
  update(station: number): void;
}

const glow = (colour: readonly [number, number, number]): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...colour), fog: false });

function archTube(track: Track, station: number, colour: readonly [number, number, number], radius: number, inset: number): THREE.Mesh {
  const at = frameAlong(track, station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
  const points = tunnelProfile(inset).map((point) => new THREE.Vector3(at.x + at.nx * point.lateral, Math.max(point.y, 0.1) + roadLift(station), at.z + at.nz * point.lateral));
  return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, false, 'centripetal'), 90, radius, 10), glow(colour));
}

export function buildTunnel(track: Track, shared: MirageUniforms): TunnelView {
  const group = new THREE.Group();
  const { tunnelFrom, tunnelTo } = STATION;
  const plan = planPanels(track);
  const concrete = (tint: number, key: string, plates: boolean): THREE.MeshStandardMaterial =>
    finish(new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', 1 / 3.2), color: tint, roughness: 1, side: THREE.DoubleSide }), shared, key, { indoor: true, lamps: true, plates, turnGlow: TUNNEL.backGlow });
  const painted = (colour: number, roughness: number, key: string): THREE.MeshStandardMaterial =>
    finish(new THREE.MeshStandardMaterial({ color: colour, roughness, metalness: 0.05, normalMap: tiledTexture(surfaceUrl('concrete', 'nor_gl'), false, 1 / 5, 1 / 5), normalScale: new THREE.Vector2(0.12, 0.12) }), shared, key, { indoor: true, lamps: true, plates: true });
  const edge = glow(TUNNEL.edgeColour);
  edge.customProgramCacheKey = () => 'mirage-edge';
  edge.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aStation;\nuniform float uFront;\nuniform float uFlipMetres;\nvarying float vTurning;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvTurning = sin(clamp((uFront - aStation.y) / uFlipMetres, 0.0, 1.0) * ${Math.PI});`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vTurning;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vTurning * vTurning;');
  };
  const raw = concrete(TUNNEL.concreteTint, 'panel-concrete', true);
  const vault = createTileField(plan.vault.map((spot) => tileAt(track, spot)), [raw, painted(TUNNEL.whiteColour, 0.34, 'panel-white'), edge], 'flip');
  const band = createTileField(plan.band.map((spot) => tileAt(track, spot)), [raw, painted(TUNNEL.tealColour, 0.22, 'panel-teal'), edge], 'flip');
  for (const field of [vault, band]) {
    field.mesh.receiveShadow = true;
    group.add(field.mesh);
  }

  const inner = extrude(track, tunnelFrom, tunnelTo, 4, tunnelProfile(TUNNEL.backing)), along = inner.getAttribute('uv');
  inner.setAttribute('aStation', new THREE.Float32BufferAttribute(Array.from({ length: along.count }, (_, i) => [along.getY(i), along.getY(i) - TUNNEL.liningLead]).flat(), 2));
  const lining = finish(new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', 1 / TUNNEL.liningRib.metres), color: TUNNEL.lining, roughness: 1, side: THREE.DoubleSide }), shared, 'tunnel-lining', {
    indoor: true, lamps: true, turnGlow: TUNNEL.liningGlow,
    fragment: `float liningRise = vMirage.y - roadLift(vStation.x);
float liningBand = 1.0 - smoothstep(${TUNNEL.bandTop.toFixed(2)} - fwidth(liningRise), ${TUNNEL.bandTop.toFixed(2)} + fwidth(liningRise), liningRise);
diffuseColor.rgb = mix(diffuseColor.rgb * mix(vec3(${TUNNEL.liningAged.join(', ')}), vec3(1.0), lampTurn()), vec3(${TUNNEL.liningTeal.join(', ')}), liningBand * lampTurn());
float liningRib = abs(fract(vStation.x / ${TUNNEL.liningRib.metres.toFixed(2)}) - 0.5) * ${TUNNEL.liningRib.metres.toFixed(2)};
diffuseColor.rgb *= 1.0 - ${TUNNEL.liningRib.shade} * (1.0 - smoothstep(${TUNNEL.liningRib.half.toFixed(2)}, ${TUNNEL.liningRib.half.toFixed(2)} + max(fwidth(vStation.x), ${TUNNEL.liningRib.soft}), liningRib));`,
  });
  const shell = new THREE.Mesh(inner, lining);
  shell.castShadow = true;
  const cover = new THREE.Mesh(extrude(track, tunnelFrom, tunnelTo, 4, tunnelProfile(1.1)), new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 1, envMapIntensity: 0, side: THREE.DoubleSide }));
  cover.castShadow = true;
  group.add(shell, cover);

  const kerbs = mergeGeometries([1, -1].map((side) => extrude(track, tunnelFrom, tunnelTo, 3, [
    { lateral: side * 12.36, y: -0.05 }, { lateral: side * 12.44, y: 0.5 }, { lateral: side * 12.62, y: TUNNEL.skirt }, { lateral: side * 13.1, y: TUNNEL.skirt + 0.02 },
  ])));
  const vertices = kerbs.getAttribute('uv');
  kerbs.setAttribute('aStation', new THREE.Float32BufferAttribute(Array.from({ length: vertices.count }, (_, i) => [vertices.getY(i), vertices.getY(i)]).flat(), 2));
  const kerbStone = concrete(0xa8a193, 'tunnel-kerb', false);
  kerbStone.normalScale.setScalar(TUNNEL.kerbRelief);
  const kerb = new THREE.Mesh(kerbs, kerbStone);
  group.add(kerb);

  const segment = (angle: number, inset: number, size: readonly [number, number, number], every: number): Tile[] => {
    const tiles: Tile[] = [];
    for (let station = tunnelFrom + every / 2; station < tunnelTo; station += every) {
      const point = vaultPoint(angle, inset);
      tiles.push(tileAt(track, { station, lateral: point.lateral, y: point.y, lean: vaultLean(point.lateral, point.y), size }));
    }
    return tiles;
  };
  const box = (): THREE.BufferGeometry => new THREE.BoxGeometry(1, 1, 1);
  const both = (angles: readonly number[], inset: number, size: readonly [number, number, number], every: number): Tile[] =>
    angles.flatMap((angle) => [...segment(angle, inset, size, every), ...segment(Math.PI - angle, inset, size, every)]);
  const sodium = createTileField(both([TUNNEL.lampAngle], 0.32, [0.42, 0.14, 1.15], 10), glow(TUNNEL.sodiumColour), 'grow', box());
  const strips = createTileField(both(TUNNEL.stripAngles, 0.24, [0.3, 0.08, 2.44], 2.4), glow(TUNNEL.stripColour), 'grow', box());
  const globes = createTileField(both([0.36], 0.4, [0.66, 0.66, 0.66], 10), glow(TUNNEL.globeColour), 'grow', new THREE.SphereGeometry(0.5, 20, 14));
  const markers: Tile[] = [];
  for (const side of [1, -1]) for (let station = tunnelFrom + 3; station < tunnelTo; station += 6) markers.push(tileAt(track, { station, lateral: side * 12.36, y: 0.36, size: [0.06, 0.09, 1.1] }));
  const reflectors = createTileField(markers, glow(TUNNEL.markerColour), 'grow', box());
  const exits: Tile[] = [];
  for (let station = tunnelFrom + 30; station < tunnelTo; station += 56) for (const side of [1, -1]) exits.push(tileAt(track, { station, lateral: side * 12.2, y: 3.5, size: [1.15, 0.42, 0.12] }));
  const signs = createTileField(exits, new THREE.MeshBasicMaterial({ map: exitSign(), color: new THREE.Color().setScalar(TUNNEL.exitGlow), fog: false }), 'grow', box());
  const rails = createTileField(both([0.03], 0.14, [0.05, 0.05, 3.16], 3.2), glow(TUNNEL.stripColour), 'grow', box());
  const lights = [sodium, strips, globes, reflectors, signs, rails];
  for (const field of lights) group.add(field.mesh);

  const fanTiles: Tile[] = [];
  for (let station = tunnelFrom + 48; station < tunnelTo - 20; station += 52) for (const lateral of [2.1, -2.1]) fanTiles.push(tileAt(track, { station, lateral, y: TUNNEL.bandTop + TUNNEL.rise - 1.2, size: [1.25, 1.25, 3.4] }));
  const barrel = new THREE.CylinderGeometry(0.5, 0.5, 1, 26, 1, true).rotateX(Math.PI / 2);
  const fans = createTileField(fanTiles, finish(new THREE.MeshStandardMaterial({ color: 0x70757a, roughness: 0.42, metalness: 0.8, side: THREE.DoubleSide }), shared, 'tunnel-fan', { indoor: true, lamps: true }), 'grow', barrel);
  group.add(fans.mesh);
  const mouth = archTube(track, tunnelFrom - 0.4, TUNNEL.ringColour, TUNNEL.ringRadius, 0.12);
  group.add(mouth);

  for (const field of [reflectors, signs, fans]) field.update(() => 1);
  const wave = WAVES.tunnel;
  return {
    group,
    glowing: [...lights.map((field) => field.mesh), mouth],
    update(station) {
      group.visible = station < TUNNEL.shownUntil || station > track.length - TUNNEL.shownBeforeEnd;
      if (!group.visible) return;
      const phase = (tile: Tile): number => tilePhase(wave, station, tile.station, tile.delay);
      shared.uFlipMetres.value = wave.flipMetres;
      shared.uFront.value = station < wave.trigger || station >= wave.until ? FRONT_AWAY : wave.from + (station - wave.trigger) * wave.rate;
      vault.update(phase);
      band.update(phase);
      sodium.update((tile) => 1 - tilePhase(wave, station, tile.station, 26));
      strips.update((tile) => tilePhase(wave, station, tile.station, 34));
      rails.update((tile) => tilePhase(wave, station, tile.station, 20));
      globes.update((tile) => tilePhase(wave, station, tile.station, 40));
    },
  };
}
