import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clamp, damp } from '../../sim/math.ts';
import { CABIN, cabinShows } from '../camera/cabin-view.ts';
import { mirrorCoordinates } from '../render/rear-view.ts';
import { MIRROR_LAYER } from '../render/reflection.ts';
import { paintById } from './car-model.ts';
import { stepSpring, UI_SPRINGS, type SpringState } from '../ui-spring.ts';
import { speedDial, speedIn, UNITS, type Units } from '../units.ts';
import { paintedTexture } from './textures.ts';

export const COCKPIT = {
  url: 'models/cockpit.glb',
  wheelTurn: 1.25,
  wheelRate: 16,
  needleRate: 14,
  sweep: [-2.3, 2.3],
  rpm: { idle: 0.9, most: 8.5, dial: 9 },
  dialPixels: 512,
  faceLean: 0.2443,
  dialGlow: 0.3,
  dialDay: 0.16,
  repaintBelow: 0.03,
  paintRoughness: 0.3,
  mirrorTint: 0.86,
  leather: ['LeatherRed', 'LeatherDark', 'Glove', 'Liner'],
  grain: { scale: 420, depth: 0.16 },
} as const;

export interface CockpitState {
  readonly steer: number;
  readonly rpm: number;
  readonly speedKmh: number;
  readonly boost: number;
}

export interface Cockpit {
  readonly root: THREE.Group;
  update(state: CockpitState, dt: number): void;
  setNight(night: number): void;
  setPaint(id: string): void;
  frame(eye: THREE.Vector3, car: THREE.Object3D, boarding: boolean): void;
}

export const speedNeedle = (units: Units, kmh: number): number => needleAngle(speedIn(units, kmh), speedDial(units).most);

export function needleAngle(value: number, most: number): number {
  const [from, to] = COCKPIT.sweep;
  return from + (to - from) * clamp(value / most, 0, 1);
}

interface DialFace {
  readonly most: number;
  readonly major: number;
  readonly minor: number;
  readonly label: string;
  readonly red?: number;
  readonly scale?: number;
}

const SPEED_DIAL = 'DialSpeed';
const FACES: Readonly<Record<string, DialFace>> = {
  DialRpm: { most: COCKPIT.rpm.dial, major: 1, minor: 4, label: 'x1000 r/min', red: 7.6 },
  DialFuel: { most: 1, major: 0.5, minor: 4, label: 'N2O', scale: 1.5 },
};

export const dialFace = (name: string): DialFace | undefined => name === SPEED_DIAL ? speedDial(UNITS.current) : FACES[name];

function dialTexture(face: DialFace): THREE.CanvasTexture {
  const size = COCKPIT.dialPixels, texture = paintedTexture(size, size, (context) => {
    const middle = size / 2, at = (angle: number, reach: number): readonly [number, number] => [middle + Math.sin(angle) * reach * middle, middle - Math.cos(angle) * reach * middle];
    const glow = context.createRadialGradient(middle, middle, size * 0.1, middle, middle, middle);
    glow.addColorStop(0, '#efe4c6');
    glow.addColorStop(0.8, '#e6d8b4');
    glow.addColorStop(1, '#b9a87f');
    context.fillStyle = glow;
    context.fillRect(0, 0, size, size);
    const line = (angle: number, from: number, to: number, width: number, colour: string): void => {
      context.strokeStyle = colour;
      context.lineWidth = width;
      context.beginPath();
      context.moveTo(...at(angle, from));
      context.lineTo(...at(angle, to));
      context.stroke();
    };
    const steps = Math.round(face.most / face.major) * face.minor, scale = face.scale ?? 1;
    for (let i = 0; i <= steps; i++) {
      const value = i / steps * face.most, main = i % face.minor === 0, hot = face.red !== undefined && value >= face.red;
      line(needleAngle(value, face.most), main ? 0.76 : 0.83, 0.92, (main ? 9 : 4) * scale, hot ? '#b3240f' : '#201a14');
      if (!main) continue;
      const [x, y] = at(needleAngle(value, face.most), 0.6);
      context.fillStyle = hot ? '#b3240f' : '#201a14';
      context.font = `italic 700 ${Math.round(size * 0.092 * scale)}px "Barlow Condensed", "Arial Narrow", sans-serif`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(face.scale ? (value === 0 ? 'E' : value === face.most ? 'F' : '') : String(value), x, y);
    }
    context.fillStyle = '#4b3d2c';
    context.font = `600 ${Math.round(size * 0.056 * scale)}px "Barlow Condensed", "Arial Narrow", sans-serif`;
    context.fillText(face.label, middle, middle + size * 0.22);
  });
  texture.flipY = false;
  texture.anisotropy = 8;
  return texture;
}

function addGrain(material: THREE.MeshStandardMaterial): void {
  const { scale, depth } = COCKPIT.grain;
  material.customProgramCacheKey = () => 'cockpit-leather';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHide;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHide = position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vHide;
float hideHash(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float hideCell(vec3 p){
  vec3 cell = floor(p), inside = fract(p);
  float near = 1.0;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) for (int k = -1; k <= 1; k++) {
    vec3 step3 = vec3(float(i), float(j), float(k)), way = step3 + hideHash(cell + step3) - inside;
    near = min(near, dot(way, way));
  }
  return near;
}`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
vec3 hidePlace = vHide * ${scale.toFixed(1)};
float hideFade = 1.0 - smoothstep(0.35, 1.1, length(fwidth(hidePlace)));
if (hideFade > 0.0) {
  float hide = hideCell(hidePlace);
  vec3 hideX = dFdx(vHide), hideY = dFdy(vHide);
  vec2 hideSlope = vec2(dFdx(hide), dFdy(hide)) * ${depth.toFixed(3)} * hideFade;
  normal = normalize(normal - hideSlope.x * normalize(dFdx(vViewPosition) + 0.000001) * -1.0 - hideSlope.y * normalize(dFdy(vViewPosition) + 0.000001) * -1.0);
  diffuseColor.rgb *= mix(1.0, 0.86 + 0.28 * smoothstep(0.02, 0.3, hide), hideFade);
}`);
  };
}

export async function loadCockpit(rearView: THREE.Texture): Promise<Cockpit> {
  const { scene } = await new GLTFLoader().loadAsync(COCKPIT.url), root = new THREE.Group(), holder = new THREE.Group(), dials: THREE.MeshStandardMaterial[] = [], painted: THREE.MeshStandardMaterial[] = [];
  const seat = new THREE.Vector3(...CABIN.seat), eye = new THREE.Vector3(...CABIN.eye), spot = new THREE.Vector3();
  holder.position.copy(seat);
  holder.rotation.y = Math.PI;
  holder.add(scene);
  root.add(holder);
  root.visible = false;
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || !(object.material instanceof THREE.MeshStandardMaterial)) return;
    const { material } = object, face = dialFace(material.name);
    object.frustumCulled = false;
    if (material.name === 'MirrorGlass') {
      object.layers.set(MIRROR_LAYER);
      object.geometry.setAttribute('uv', mirrorCoordinates(object.geometry.getAttribute('position')));
      object.material = new THREE.MeshBasicMaterial({ map: rearView, color: new THREE.Color().setScalar(COCKPIT.mirrorTint), fog: false });
      return;
    }
    material.side = THREE.DoubleSide;
    if (face) {
      const texture = dialTexture(face);
      material.map = material.emissiveMap = texture;
      material.color.setScalar(1);
      material.emissive.setScalar(1);
      material.emissiveIntensity = COCKPIT.dialDay;
      material.vertexColors = false;
      dials.push(material);
    }
    if (material.name === 'Paint') painted.push(material);
    if (COCKPIT.leather.some((name) => name === material.name)) addGrain(material);
  });
  const shell = scene.getObjectByName('Shell'), wheel = scene.getObjectByName('Wheel'), rest = wheel?.quaternion.clone(), turn = new THREE.Quaternion(), forward = new THREE.Vector3(0, 0, 1);
  const out = new THREE.Vector3(0, Math.sin(COCKPIT.faceLean), Math.cos(COCKPIT.faceLean)), needles = ['NeedleRpm', 'NeedleSpeed', 'NeedleFuel'].map((name) => ({ object: scene.getObjectByName(name), angle: COCKPIT.sweep[0] as number }));
  const speedFace = dials.find((dial) => dial.name === SPEED_DIAL), faceShown: SpringState = { x: 1, v: 0 };
  let steer = 0, faceUnits = UNITS.current, night = 0;
  const lightDials = (): void => {
    for (const dial of dials) dial.emissiveIntensity = (COCKPIT.dialDay + (COCKPIT.dialGlow - COCKPIT.dialDay) * night) * (dial === speedFace ? clamp(faceShown.x, 0, 1) : 1);
  };
  const turnFace = (dt: number): void => {
    if (!speedFace) return;
    stepSpring(faceShown, faceUnits === UNITS.current ? 1 : 0, UI_SPRINGS.snappy, dt);
    if (faceUnits !== UNITS.current && faceShown.x < COCKPIT.repaintBelow) {
      faceUnits = UNITS.current;
      speedFace.map?.dispose();
      speedFace.map = speedFace.emissiveMap = dialTexture(speedDial(faceUnits));
    }
    speedFace.color.setScalar(clamp(faceShown.x, 0, 1));
    lightDials();
  };
  return {
    root,
    update(state, dt) {
      turnFace(dt);
      steer = damp(steer, state.steer * COCKPIT.wheelTurn, COCKPIT.wheelRate, dt);
      if (wheel && rest) wheel.quaternion.copy(rest).multiply(turn.setFromAxisAngle(forward, steer));
      const wanted = [needleAngle(COCKPIT.rpm.idle + state.rpm * (COCKPIT.rpm.most - COCKPIT.rpm.idle), COCKPIT.rpm.dial), speedNeedle(faceUnits, state.speedKmh), needleAngle(state.boost, 1)];
      needles.forEach((needle, i) => {
        needle.angle = damp(needle.angle, wanted[i] ?? needle.angle, COCKPIT.needleRate, dt);
        needle.object?.quaternion.setFromAxisAngle(out, -needle.angle);
      });
    },
    setNight(next) {
      night = next;
      lightDials();
    },
    setPaint(id) {
      const paint = paintById(id);
      for (const material of painted) {
        material.color.setHex(paint.colour);
        material.roughness = Math.max(paint.roughness, COCKPIT.paintRoughness);
        material.metalness = paint.metalness;
      }
    },
    frame(camera, car, boarding) {
      const shows = cabinShows(spot.copy(eye).applyMatrix4(car.matrixWorld).distanceTo(camera), boarding);
      root.visible = shows.cabin;
      if (shell) shell.visible = !shows.body;
      for (const child of car.children) if (child !== root) child.visible = shows.body;
    },
  };
}
