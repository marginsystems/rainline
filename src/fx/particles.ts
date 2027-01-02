import * as THREE from 'three';
import { lerp } from '../../sim/math.ts';
import { canHideEmpty } from '../render/stage.ts';
import { besideBody, besideCar, bodyBox, type SmokedHull } from './car-box.ts';

export interface ParticleSpawn {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly vx: number;
  readonly vy: number;
  readonly vz: number;
  readonly life: number;
  readonly startSize: number;
  readonly endSize: number;
  readonly colour: readonly [number, number, number];
  readonly alpha: number;
  readonly tile?: number;
  readonly floor?: number;
  readonly car?: number;
}

export interface ParticleOptions {
  readonly capacity: number;
  readonly map: THREE.Texture;
  readonly atlasColumns?: number;
  readonly additive: boolean;
  readonly gravity: number;
  readonly drag: number;
  readonly streakSeconds?: number;
  readonly nearFade?: readonly [gone: number, full: number];
  readonly clearOfCar?: { readonly tile: number; readonly left: number; readonly cars?: number };
}

const STRIDE = 17;
const AT_REST: { readonly vx: number; readonly vz: number } = { vx: 0, vz: 0 };

export const PARTICLE = {
  floorY: 0.05,
  bounceRestitution: 0.35,
  bounceMinSpeed: 0.6,
  bounceFriction: 0.72,
  fadeInRate: 12,
  spinRate: 0.8,
  burstLift: 0.7,
  burstLifeMin: 0.25,
  burstLifeRange: 0.45,
  burstStartSize: 0.016,
  burstEndSize: 0.005,
  burstCarry: [0.3, 0.92],
  nearFade: [0.8, 3.4],
  streakPixels: 1.5,
  topLight: 0.85,
  tiles: 16,
} as const;

export class Particles {
  readonly object: THREE.Mesh;
  ground = 0;
  private readonly state: Float32Array;
  private readonly centres: THREE.InstancedBufferAttribute;
  private readonly colours: THREE.InstancedBufferAttribute;
  private readonly shapes: THREE.InstancedBufferAttribute;
  private readonly drifts: THREE.InstancedBufferAttribute;
  private readonly geometry: THREE.InstancedBufferGeometry;
  private readonly options: ParticleOptions;
  private readonly cars: THREE.Matrix4[];
  private alive = 0;

  constructor(options: ParticleOptions) {
    this.options = options;
    this.state = new Float32Array(options.capacity * STRIDE);
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geometry = new THREE.InstancedBufferGeometry();
    this.geometry.setIndex(quad.getIndex());
    this.geometry.setAttribute('position', quad.getAttribute('position'));
    this.geometry.setAttribute('uv', quad.getAttribute('uv'));
    this.centres = new THREE.InstancedBufferAttribute(new Float32Array(options.capacity * 3), 3);
    this.colours = new THREE.InstancedBufferAttribute(new Float32Array(options.capacity * 4), 4);
    this.shapes = new THREE.InstancedBufferAttribute(new Float32Array(options.capacity * 3), 3);
    this.drifts = new THREE.InstancedBufferAttribute(new Float32Array(options.capacity * 3), 3);
    for (const attribute of [this.centres, this.colours, this.shapes, this.drifts]) attribute.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('aCentre', this.centres);
    this.geometry.setAttribute('aColour', this.colours);
    this.geometry.setAttribute('aShape', this.shapes);
    this.geometry.setAttribute('aDrift', this.drifts);
    this.geometry.instanceCount = 0;
    const clear = options.clearOfCar;
    this.cars = Array.from({ length: clear?.cars ?? 1 }, () => new THREE.Matrix4());
    const tall = { value: 1080 }, viewport = new THREE.Vector4();
    const material = new THREE.ShaderMaterial({
      uniforms: { uCars: { value: this.cars }, uMap: { value: options.map }, uAtlas: { value: options.atlasColumns ?? 1 }, uStreak: { value: options.streakSeconds ?? 0 }, uTall: tall, uNear: { value: new THREE.Vector2(...(options.nearFade ?? [0, 0])) } },
      transparent: true,
      depthWrite: false,
      blending: options.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `attribute vec3 aCentre; attribute vec4 aColour; attribute vec3 aShape; attribute vec3 aDrift; uniform float uAtlas; uniform float uStreak; uniform float uTall; uniform vec2 uNear;
varying vec2 vUv; varying vec4 vColour;${clear ? ` uniform mat4 uCars[${this.cars.length}]; varying vec4 vPlace; varying vec3 vAlong;` : ''}
void main(){
  vec4 view = modelViewMatrix * vec4(aCentre, 1.0);
  float c = cos(aShape.y), s = sin(aShape.y);
  vec2 tail = (modelViewMatrix * vec4(aDrift, 0.0)).xy * uStreak;
  float trail = length(tail);
  vec2 along = trail > 0.0001 ? tail / trail : vec2(0.0, 1.0);
  float least = uStreak > 0.0 ? ${(PARTICLE.streakPixels * 2).toFixed(2)} * max(-view.z, 0.1) / max(projectionMatrix[1][1] * uTall, 1.0) : 0.0;
  float wide = max(aShape.x, least);
  float held = least > 0.0 ? aShape.x / max(wide, 0.0001) : 1.0;
  view.xy += uStreak > 0.0 ? along * position.y * (wide + trail) + vec2(along.y, -along.x) * position.x * wide : vec2(position.x * c - position.y * s, position.x * s + position.y * c) * aShape.x;
  gl_Position = projectionMatrix * view;
  float columns = max(1.0, uAtlas), tile = mod(aShape.z, ${PARTICLE.tiles.toFixed(1)});
  vUv = (uv + vec2(mod(tile, columns), floor(tile / columns))) / columns;
  vColour = vec4(aColour.rgb${options.additive ? '' : ` * (1.0 + ${PARTICLE.topLight.toFixed(2)} * (position.x * s + position.y * c))`}, held * (uNear.y > 0.0 ? aColour.a * smoothstep(uNear.x, uNear.y, -view.z) : aColour.a));
  ${clear ? `vec3 seen = view.xyz * mat3(viewMatrix);
  mat4 own = uCars[int(aShape.z / ${PARTICLE.tiles.toFixed(1)})];
  vPlace = vec4((own * vec4(cameraPosition + seen, 1.0)).xyz, 1.0 - step(0.5, abs(tile - ${clear.tile.toFixed(1)})));
  vAlong = mat3(own) * seen;` : ''}
}`,
      fragmentShader: `uniform sampler2D uMap; varying vec2 vUv; varying vec4 vColour;${clear ? `
varying vec4 vPlace; varying vec3 vAlong;
${(clear.cars === undefined ? besideCar : besideBody)(clear.left)}` : ''}
void main(){
  vec4 texel = texture2D(uMap, vUv);
  gl_FragColor = vec4(vColour.rgb * texel.rgb, vColour.a * texel.a);
  ${clear ? 'if (vPlace.w > 0.5) gl_FragColor.a *= besideCar(vPlace.xyz, vAlong);' : ''}
}`,
    });
    this.object = new THREE.Mesh(this.geometry, material);
    this.object.frustumCulled = false;
    if (options.streakSeconds) this.object.onBeforeRender = (renderer) => { tall.value = Math.max(1, renderer.getCurrentViewport(viewport).w); };
  }

  clear(): void {
    this.alive = 0;
    this.geometry.instanceCount = 0;
    if (this.object.children.length === 0 && this.object.visible && canHideEmpty(this.object)) this.object.visible = false;
  }

  follow(car: number, root: THREE.Matrix4, hull: SmokedHull): void {
    this.cars[car]?.multiplyMatrices(root, bodyBox(hull)).invert();
  }

  spawn(p: ParticleSpawn): void {
    if (this.alive >= this.options.capacity) return;
    const s = this.state;
    const base = this.alive * STRIDE;
    s[base] = p.x;
    s[base + 1] = p.y;
    s[base + 2] = p.z;
    s[base + 3] = p.vx;
    s[base + 4] = p.vy;
    s[base + 5] = p.vz;
    s[base + 6] = 0;
    s[base + 7] = p.life;
    s[base + 8] = p.startSize;
    s[base + 9] = p.endSize;
    s[base + 10] = p.colour[0];
    s[base + 11] = p.colour[1];
    s[base + 12] = p.colour[2];
    s[base + 13] = p.alpha;
    s[base + 14] = Math.random() * Math.PI * 2;
    s[base + 15] = (p.tile ?? 0) + (p.car ?? 0) * PARTICLE.tiles;
    s[base + 16] = p.floor ?? Number.NaN;
    this.alive++;
  }

  update(dt: number, car?: THREE.Matrix4): void {
    if (car) this.cars[0]?.copy(car).invert();
    const hadAlive = this.alive > 0;
    const s = this.state, centres = this.centres.array, colours = this.colours.array, shapes = this.shapes.array, drifts = this.drifts.array;
    const drag = Math.exp(-this.options.drag * dt);
    const at = (index: number): number => s[index] ?? 0;
    let write = 0;
    for (let read = 0; read < this.alive; read++) {
      const r = read * STRIDE;
      const age = at(r + 6) + dt, life = at(r + 7);
      if (age >= life) continue;
      let vx = at(r + 3) * drag, vy = (at(r + 4) - this.options.gravity * dt) * drag, vz = at(r + 5) * drag;
      const x = at(r) + vx * dt, rawY = at(r + 1) + vy * dt, z = at(r + 2) + vz * dt;
      const own = at(r + 16), floor = (Number.isNaN(own) ? this.ground : own) + PARTICLE.floorY;
      let y = rawY;
      if (rawY <= floor) {
        y = floor;
        if (this.options.gravity > 0 && vy < -PARTICLE.bounceMinSpeed) {
          vy = -vy * PARTICLE.bounceRestitution;
          vx *= PARTICLE.bounceFriction;
          vz *= PARTICLE.bounceFriction;
        } else if (vy < 0) {
          vy = 0;
        }
      }
      const startSize = at(r + 8), endSize = at(r + 9), red = at(r + 10), green = at(r + 11), blue = at(r + 12), alpha = at(r + 13), spin = at(r + 14);
      const tile = at(r + 15);
      const w = write * STRIDE;
      s[w] = x;
      s[w + 1] = y;
      s[w + 2] = z;
      s[w + 3] = vx;
      s[w + 4] = vy;
      s[w + 5] = vz;
      s[w + 6] = age;
      s[w + 7] = life;
      s[w + 8] = startSize;
      s[w + 9] = endSize;
      s[w + 10] = red;
      s[w + 11] = green;
      s[w + 12] = blue;
      s[w + 13] = alpha;
      s[w + 14] = spin;
      s[w + 15] = tile;
      s[w + 16] = own;
      const t = age / life;
      const c = write * 3;
      centres[c] = x;
      centres[c + 1] = y;
      centres[c + 2] = z;
      drifts[c] = vx;
      drifts[c + 1] = vy;
      drifts[c + 2] = vz;
      const k = write * 4;
      colours[k] = red;
      colours[k + 1] = green;
      colours[k + 2] = blue;
      colours[k + 3] = alpha * (1 - t) * Math.min(1, t * PARTICLE.fadeInRate);
      const sh = write * 3;
      shapes[sh] = startSize + (endSize - startSize) * t;
      shapes[sh + 1] = spin + t * PARTICLE.spinRate;
      shapes[sh + 2] = tile;
      write++;
    }
    this.alive = write;
    this.geometry.instanceCount = write;
    if (this.object.children.length === 0) {
      if (write > 0) this.object.visible = true;
      else if (this.object.visible && canHideEmpty(this.object)) this.object.visible = false;
    }
    if (!hadAlive && write === 0) return;
    this.centres.needsUpdate = true;
    this.colours.needsUpdate = true;
    this.shapes.needsUpdate = true;
    this.drifts.needsUpdate = (this.options.streakSeconds ?? 0) > 0;
  }
}

export function burst(pool: Pick<Particles, 'spawn'>, x: number, y: number, z: number, count: number, speed: number, colour: readonly [number, number, number], source = AT_REST): void {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2, lift = Math.random(), carry = lerp(...PARTICLE.burstCarry, Math.random());
    pool.spawn({ x, y, z, vx: source.vx * carry + Math.cos(angle) * speed * Math.random(), vy: lift * speed * PARTICLE.burstLift, vz: source.vz * carry + Math.sin(angle) * speed * Math.random(), life: PARTICLE.burstLifeMin + Math.random() * PARTICLE.burstLifeRange, startSize: PARTICLE.burstStartSize, endSize: PARTICLE.burstEndSize, colour, alpha: 1 });
  }
}
