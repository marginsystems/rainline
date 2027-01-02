import * as THREE from 'three';
import { lerp, smoothstep } from '../../sim/math.ts';
import { createCleanCube } from './clean-cube.ts';
import { cubeEnvironment } from './sky-environment.ts';

export const DETAIL = 'detail';

export const PROBE = {
  layer: 6,
  size: 256,
  near: 0.16,
  far: 1500,
  height: 0.86,
  refreshTravel: 14,
  fadeSeconds: 0.22,
  still: 0.4,
  aloft: { height: [40, 140], gain: 1.7 },
  passing: { beside: 16, sky: 420, rise: [0.04, 0.5], farthest: 48 },
} as const;

export interface ProbeTwin {
  readonly uProbeTwin: THREE.IUniform<THREE.Texture | null>;
  readonly uProbeShare: THREE.IUniform<number>;
  readonly uProbeGain: THREE.IUniform<number>;
  readonly uProbeMoved: THREE.IUniform<readonly [THREE.Vector3, THREE.Vector3]>;
}

const nowhere = (): ProbeTwin['uProbeMoved'] => ({ value: [new THREE.Vector3(), new THREE.Vector3()] });
const twin = (): ProbeTwin => ({ uProbeTwin: { value: null }, uProbeShare: { value: 0 }, uProbeGain: { value: 1 }, uProbeMoved: nowhere() });

export const PROBE_TWIN: ProbeTwin = twin(), NO_TWIN: ProbeTwin = twin();

const ENVMAP_CHUNK = '#include <envmap_physical_pars_fragment>', ENVMAP_READ = 'textureLod( envMap, ';

const { passing } = PROBE, decimal = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));

export const PROBE_FADE = `uniform samplerCube uProbeTwin;
uniform float uProbeShare;
uniform float uProbeGain;
uniform vec3 uProbeMoved[2];
#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
  vec3 probeFrom(vec3 way, vec3 moved){
    return way + envMapRotation * moved * length(cross(way, envMapRotation * moved / max(length(moved), 0.001))) / mix(${decimal(passing.beside)}, ${decimal(passing.sky)}, smoothstep(${passing.rise.map(decimal).join(', ')}, way.y));
  }
  vec4 probeLook(vec3 way, float level){
    vec4 here = textureLod(envMap, probeFrom(way, uProbeMoved[0]), level);
    if (uProbeShare > 0.0) here = mix(here, textureLod(uProbeTwin, probeFrom(way, uProbeMoved[1]), level), uProbeShare);
    return here * uProbeGain;
  }
#endif`;

export function fadeProbe(chunk: string): string {
  if (!chunk.includes(ENVMAP_READ)) throw new Error('the reflection shader no longer reads its cube the known way');
  return `${PROBE_FADE}\n${chunk.replaceAll(ENVMAP_READ, 'probeLook( ')}`;
}

export function fadeReflections(material: THREE.MeshStandardMaterial, between: ProbeTwin = PROBE_TWIN): void {
  const compile = material.onBeforeCompile.bind(material), key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer);
    if (!shader.fragmentShader.includes(ENVMAP_CHUNK)) throw new Error('the shader of a reflecting finish has no reflection part');
    Object.assign(shader.uniforms, between);
    shader.fragmentShader = shader.fragmentShader.replace(ENVMAP_CHUNK, fadeProbe(THREE.ShaderChunk.envmap_physical_pars_fragment));
  };
  material.customProgramCacheKey = () => `${key()}|probe-fade`;
}

export function openViews(cube: THREE.CubeCamera): void {
  for (const view of cube.children) {
    if (!(view instanceof THREE.PerspectiveCamera) || view.fov > 0) continue;
    view.fov = -view.fov;
    view.rotateZ(Math.PI);
    view.updateProjectionMatrix();
  }
}

type Prefilter = (cube: THREE.CubeTexture, into: THREE.WebGLCubeRenderTarget | null) => THREE.WebGLCubeRenderTarget;

export class VehicleProbe {
  private readonly target = new THREE.WebGLCubeRenderTarget(PROBE.size, {
    type: THREE.HalfFloatType,
    generateMipmaps: false,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
  });
  private readonly clean = createCleanCube(PROBE.size);
  private readonly camera = new THREE.CubeCamera(PROBE.near, PROBE.far, this.target);
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly prefilter: Prefilter;
  private readonly looks: [THREE.WebGLCubeRenderTarget | null, THREE.WebGLCubeRenderTarget | null] = [null, null];
  private readonly taken: readonly [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];
  private goal: 0 | 1 = 0;
  private fadeFrom = Number.NEGATIVE_INFINITY;
  private readonly at = new THREE.Vector3();
  private face = 0;
  private nextCapture = Number.NEGATIVE_INFINITY;
  private interval = 0;
  private ready = false;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    venue: THREE.Group,
    dome: THREE.Mesh,
    prefilter: Prefilter = (cube, into) => cubeEnvironment(renderer, this.clean.wash(renderer, cube), into),
  ) {
    this.renderer = renderer;
    this.prefilter = prefilter;
    this.scene = scene;
    this.camera.layers.set(PROBE.layer);
    this.camera.coordinateSystem = renderer.coordinateSystem;
    this.camera.updateCoordinateSystem();
    openViews(this.camera);
    dome.layers.enable(PROBE.layer);
    const include = (object: THREE.Object3D): void => {
      if (object instanceof THREE.Light) object.layers.enable(PROBE.layer);
      if (!(object instanceof THREE.Mesh) || object.userData[DETAIL]) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      if (object.name === 'Skyline facades' || materials.every((material) => material instanceof THREE.MeshStandardMaterial)) {
        object.layers.enable(PROBE.layer);
      }
    };
    venue.traverse(include);
    scene.traverse((object) => { if (object instanceof THREE.Light) object.layers.enable(PROBE.layer); });
  }

  setInterval(seconds: number): void {
    if (seconds === this.interval) return;
    this.interval = seconds;
    this.invalidate();
    if (seconds <= 0) {
      for (let i = 0; i < this.looks.length; i++) {
        this.looks[i]?.dispose();
        this.looks[i] = null;
      }
      PROBE_TWIN.uProbeTwin.value = null;
      PROBE_TWIN.uProbeShare.value = 0;
      this.target.dispose();
      this.clean.release();
    }
  }

  invalidate(): void {
    this.face = 0;
    this.nextCapture = Number.NEGATIVE_INFINITY;
    this.ready = false;
  }

  update(x: number, ground: number, z: number, seconds: number, mirror: THREE.IUniform<number>): THREE.Texture | null {
    this.at.set(x, ground + PROBE.height, z);
    const fading = this.fade(seconds);
    if (this.interval <= 0) {
      for (const moved of PROBE_TWIN.uProbeMoved.value) moved.set(0, 0, 0);
      return null;
    }
    if (this.face === 0) {
      const travelled = Math.hypot(x - this.camera.position.x, z - this.camera.position.z);
      if (this.ready && (fading || (seconds < this.nextCapture && travelled < PROBE.refreshTravel))) return this.shown();
      this.camera.position.copy(this.at);
      this.camera.updateMatrixWorld(true);
    }
    do this.capture(seconds, mirror); while (!this.ready);
    return this.shown();
  }

  rest(): null {
    PROBE_TWIN.uProbeShare.value = 0;
    PROBE_TWIN.uProbeGain.value = 1;
    for (const moved of PROBE_TWIN.uProbeMoved.value) moved.set(0, 0, 0);
    return null;
  }

  prime(mirror: THREE.IUniform<number>): void {
    const camera = this.camera.children[this.face];
    if (this.interval > 0 && camera instanceof THREE.PerspectiveCamera) this.draw(camera, this.face, mirror);
  }

  private shown(): THREE.Texture | null {
    PROBE_TWIN.uProbeMoved.value.forEach((moved, look) => { moved.copy(this.at).sub(this.taken[look] ?? this.at).clampLength(0, passing.farthest); });
    PROBE_TWIN.uProbeTwin.value = this.looks[1]?.texture ?? null;
    return this.looks[0]?.texture ?? null;
  }

  private fade(seconds: number): boolean {
    const share = this.interval > 0 ? smoothstep(0, PROBE.fadeSeconds, seconds - this.fadeFrom) : 1, goal = this.interval > 0 ? this.goal : 0;
    PROBE_TWIN.uProbeShare.value = goal ? share : 1 - share;
    PROBE_TWIN.uProbeGain.value = (this.interval > 0 ? 1 : PROBE.still) * lerp(1, PROBE.aloft.gain, smoothstep(...PROBE.aloft.height, this.at.y));
    return share < 1;
  }

  private develop(seconds: number): void {
    this.goal = this.ready && this.goal === 0 ? 1 : 0;
    this.fadeFrom = this.ready ? seconds : Number.NEGATIVE_INFINITY;
    this.looks[this.goal] = this.prefilter(this.target.texture, this.looks[this.goal]);
    this.taken[this.goal].copy(this.camera.position);
    this.nextCapture = seconds + this.interval;
    this.ready = true;
    this.fade(seconds);
  }

  private capture(seconds: number, mirror: THREE.IUniform<number>): void {
    const { face } = this, camera = this.camera.children[face];
    this.face = (face + 1) % this.camera.children.length;
    if (camera instanceof THREE.PerspectiveCamera) this.draw(camera, face, mirror);
    if (this.face === 0) this.develop(seconds);
  }

  private draw(camera: THREE.PerspectiveCamera, face: number, mirror: THREE.IUniform<number>): void {
    const { renderer } = this;
    const previous = renderer.getRenderTarget();
    const previousFace = renderer.getActiveCubeFace();
    const previousMip = renderer.getActiveMipmapLevel();
    const shadowUpdate = renderer.shadowMap.needsUpdate;
    const mirrorStrength = mirror.value;
    try {
      renderer.shadowMap.needsUpdate = false;
      mirror.value = 0;
      renderer.setRenderTarget(this.target, face);
      renderer.clear();
      renderer.render(this.scene, camera);
    } finally {
      mirror.value = mirrorStrength;
      renderer.shadowMap.needsUpdate = shadowUpdate;
      renderer.setRenderTarget(previous, previousFace, previousMip);
    }
  }

  dispose(): void {
    for (let i = 0; i < this.looks.length; i++) {
      this.looks[i]?.dispose();
      this.looks[i] = null;
    }
    this.target.dispose();
    this.clean.dispose();
  }
}
