import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { coastGradedOutput, setGradeDaylight } from './coast-grade.ts';
import { gradeWorldOutput, setWorldLook, type GradeLook } from './world-grade.ts';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { CopyShader } from 'three/examples/jsm/shaders/CopyShader.js';
import type { CraftParts } from '../../sim/mirage/craft.ts';
import type { VoyageKit } from '../../sim/mirage/voyage.ts';
import { CameraShutter, type Mover } from './camera-shutter.ts';
import { createEdgeAntialias, hdrSampleCounts, supportedSamples } from './antialias.ts';
import { CoastalAir, type CoastalSun } from './coastal-air.ts';
import { lendCloseViews } from './close-shadow.ts';
import { skipUnlitDirectLights } from './direct-lights.ts';
import { EdgeWeightsPass, SMOOTH_READ, smoothOutput } from './edge-smoothing.ts';
import { ExhaustHeat } from './exhaust-heat.ts';
import { createRest, type Rest } from './gpu-rest.ts';
import { clearsNearby, InsideView } from './inside-view.ts';
import { barrelStrength, dropsLeft, edgeBlur, createLensShader, BLOOM_CEILING, bloomCeilingOf, GRADE, guardedHighPass, HDR_CEILING, holdSurfaceLight, LENS_ABERRATION, LENS_ASPECT, LENS_BLUR, LENS_DROPS, LENS_DROP_SECONDS, LENS_HEAT_COUNT, LENS_HEAT_STRENGTH, LENS_NEAR_FOCUS, LENS_SATURATION, LENS_TIME, LENS_VIGNETTE } from './lens-pass.ts';
import { budgetedPixelRatio, screenPixelRatio, startLevel, tierAt, type QualityTier } from './quality.ts';
import { openPictureDesk, picturesSettled } from './pictures.ts';
import { PixelMotionPass } from './pixel-motion.ts';
import { createLinks } from './links.ts';
import { inspectFramebuffer, PlanarReflection, REFLECTED_LAYER, REFLECTION_MSAA_SAMPLES, MIRROR_LAYER, UNREFLECTED_LAYER, WATER_LAYER } from './reflection.ts';
import { keepShadowDepthOnly } from './shadow-depth.ts';
import { stableShadowReceivers } from './stable-shadows.ts';
import { unweaveOutput } from './streak-weave.ts';
import { msaaSamples } from './quality/msaa-samples.ts';
import { morphologicalAA } from './quality/morphological-aa.ts';
import { ambientOcclusion } from './quality/ambient-occlusion.ts';
import { bloom as tierBloom } from './quality/bloom.ts';
import { reflectionScale } from './quality/reflection-scale.ts';
import { rearViewWidth } from './quality/rear-view-width.ts';
import { waterScale } from './quality/water-scale.ts';
import { RearView } from './rear-view.ts';
import { coastalAirSteps } from './quality/coastal-air-steps.ts';
import { exhaustHeat } from './quality/exhaust-heat.ts';
import { shutter as tierShutter } from './quality/shutter.ts';
import { crashedLately, openGraphics, recoverGraphics } from './graphics-recovery.ts';
import { holdsLess, ownDevice } from './small-pictures.ts';
import { createShadowTwins, createSheets, LampsOf, partsIn, passMaterials, wearingAll } from './twin-materials.ts';
import { createWarmUp, type Priority, type Report, type Turn } from './warm-up.ts';
import { drawAlone, type Drawn } from './draw-alone.ts';

export function createProbePrimer() {
  let view: (() => void) | null = null, primed = false;
  return {
    set(next: (() => void) | null): void {
      view = next;
      primed = false;
    },
    run(uploadOnly: boolean, awake: boolean): void {
      if (uploadOnly || !view || (!awake && primed)) return;
      if (!awake) primed = true;
      view();
    },
  };
}

export function bloomThresholdFor(exposure: number): number {
  return (RENDER.bloomThreshold * RENDER.exposure) / Math.max(exposure, RENDER.minExposure);
}

export const RENDER = {
  primeSize: 32,
  exposure: 1.15,
  near: 0.3,
  far: 1600,
  bloomStrength: 0.36,
  bloomRadius: 0.56,
  bloomThreshold: 1.08,
  minExposure: 0.05,
  aoIntensity: 0.9,
  aoScale: 0.5,
  aoSamples: 8,
  aoDenoiseSamples: 8,
  aoBehindSmoke: [-0.5, 0],
  aoUnderSea: 0.3,
  noSea: -100000,
  vignetteBase: 0.32,
  vignetteSpeedBoost: 0.10,
  nitroVignette: 0.03,
  nitroShutter: 1.25,
  voyage: { shutter: 0.52, edge: 0.32 },
  rushAberration: 0.0004,
  nitroAberration: 0.0006,
} as const;

export const STAGE_AWAKE = 'stageAwake';

export function canHideEmpty(object: THREE.Object3D): boolean {
  let root: THREE.Object3D = object;
  while (root.parent) root = root.parent;
  return root.userData[STAGE_AWAKE] !== false;
}

export function depthReadNeeded(tier: QualityTier): boolean {
  return tierShutter(tier) || coastalAirSteps(tier) > 0 || (ambientOcclusion(tier) && exhaustHeat(tier) > 0);
}

export function useScalarAo(ao: Pick<GTAOPass, 'gtaoRenderTarget' | 'pdRenderTarget' | 'pdMaterial'>): void {
  ao.gtaoRenderTarget.texture.format = THREE.RedFormat;
  ao.pdRenderTarget.texture.format = THREE.RedFormat;
  ao.pdMaterial.defines['SAMPLE_LUMINANCE'] = 'a.r';
  ao.pdMaterial.needsUpdate = true;
}

export function renderWithFrozenMatrices(scene: THREE.Scene, draw: () => void): void {
  scene.updateMatrixWorld();
  scene.matrixWorldAutoUpdate = false;
  try {
    draw();
  } finally {
    scene.matrixWorldAutoUpdate = true;
  }
}

export class SceneAoPass extends GTAOPass {
  override readonly needsSwap = false;
  override readonly output = GTAOPass.OUTPUT.Off;
  readonly hidden: THREE.Object3D[] = [];
  private readonly toggled: THREE.Object3D[] = [];

  override render(...args: Parameters<GTAOPass['render']>): void {
    this.toggled.length = 0;
    for (let i = 0; i < this.hidden.length; i++) {
      const object = this.hidden[i];
      if (!object || !object.visible) continue;
      object.visible = false;
      this.toggled.push(object);
    }
    super.render(...args);
    for (let i = 0; i < this.toggled.length; i++) {
      const object = this.toggled[i];
      if (object) object.visible = true;
    }
    this.toggled.length = 0;
  }

  override setSize(width: number, height: number): void {
    super.setSize(Math.max(2, Math.round(width * RENDER.aoScale)), Math.max(2, Math.round(height * RENDER.aoScale)));
  }
}

export class MultisampledScenePass extends Pass {
  readonly target: THREE.WebGLRenderTarget;
  readonly depth: THREE.DepthTexture;
  readonly fallbackDepth: THREE.DataTexture;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.Camera;
  private readonly label: 'scene' | 'warm-up';
  private depthRead: boolean;

  constructor(scene: THREE.Scene, camera: THREE.Camera, samples: number, label: 'scene' | 'warm-up' = 'scene') {
    super();
    this.label = label;
    this.scene = scene;
    this.camera = camera;
    this.needsSwap = false;
    const readsDepth = label === 'scene';
    this.depthRead = readsDepth;
    this.depth = new THREE.DepthTexture(2, 2);
    this.fallbackDepth = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    this.fallbackDepth.minFilter = THREE.NearestFilter;
    this.fallbackDepth.magFilter = THREE.NearestFilter;
    this.fallbackDepth.needsUpdate = true;
    this.target = new THREE.WebGLRenderTarget(2, 2, {
      depthTexture: readsDepth ? this.depth : null,
      resolveDepthBuffer: readsDepth,
      resolveStencilBuffer: false,
      storeMultisampledDepthBuffer: readsDepth,
      storeMultisampledStencilBuffer: false,
      type: THREE.HalfFloatType,
      samples,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });
  }

  setSamples(samples: number): void {
    if (this.target.samples === samples) return;
    this.target.samples = samples;
    this.target.dispose();
  }

  setDepthRead(needed: boolean): THREE.Texture {
    if (needed !== this.depthRead) {
      this.depthRead = needed;
      if (needed) {
        this.target.depthTexture = this.depth;
        this.target.resolveDepthBuffer = true;
        this.target.storeMultisampledDepthBuffer = true;
        this.target.storeMultisampledStencilBuffer = false;
        this.target.dispose();
      } else {
        this.target.depthTexture = null;
        this.target.resolveDepthBuffer = false;
        this.target.storeMultisampledDepthBuffer = false;
        this.target.storeMultisampledStencilBuffer = false;
        this.depth.dispose();
        this.target.dispose();
      }
    }
    return needed ? this.depth : this.fallbackDepth;
  }

  override setSize(width: number, height: number): void {
    this.target.setSize(width, height);
  }

  override render(renderer: THREE.WebGLRenderer): void {
    const autoClear = renderer.autoClear, update = renderer.shadowMap.needsUpdate;
    renderer.setRenderTarget(this.target);
    inspectFramebuffer(renderer, this.target, this.label);
    renderer.shadowMap.needsUpdate = this.label === 'scene';
    renderer.autoClear = true;
    try {
      renderer.render(this.scene, this.camera);
    } finally {
      if (this.label === 'warm-up') renderer.shadowMap.needsUpdate = update;
      renderer.autoClear = autoClear;
    }
  }

  override dispose(): void {
    this.depth.dispose();
    this.fallbackDepth.dispose();
    this.target.dispose();
  }
}

export class ShadedCopyPass extends Pass {
  private readonly shade: THREE.IUniform<number> = { value: 0 };
  private readonly surface: THREE.IUniform<number> = { value: RENDER.noSea };
  private readonly high: THREE.IUniform<THREE.Vector4> = { value: new THREE.Vector4() };
  private readonly whole: THREE.IUniform<THREE.Vector4> = { value: new THREE.Vector4() };
  private readonly fromClip = new THREE.Matrix4();
  private readonly ao: Pick<GTAOPass, 'enabled' | 'blendIntensity' | 'pdRenderTarget' | 'depthTexture'>;
  private readonly camera: THREE.Camera;
  private readonly sea: Pick<PlanarReflection, 'enabled' | 'height'>;
  private readonly material: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;

  constructor(picture: THREE.Texture, ao: Pick<GTAOPass, 'enabled' | 'blendIntensity' | 'pdRenderTarget' | 'depthTexture'>, camera: THREE.Camera, sea: Pick<PlanarReflection, 'enabled' | 'height'>) {
    super();
    this.needsSwap = false;
    this.ao = ao;
    this.camera = camera;
    this.sea = sea;
    this.material = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: picture }, tShade: { value: ao.pdRenderTarget.texture }, tDeep: { value: ao.depthTexture }, uShade: this.shade, uSea: this.surface, uHigh: this.high, uWhole: this.whole },
      vertexShader: CopyShader.vertexShader,
      fragmentShader: `uniform sampler2D tDiffuse, tShade, tDeep; uniform float uShade, uSea; uniform vec4 uHigh, uWhole; varying vec2 vUv;
void main(){
  gl_FragColor = texture2D(tDiffuse, vUv);
  if(uShade > 0.0){
    vec4 clip = vec4(vec3(vUv, texture2D(tDeep, vUv).x) * 2.0 - 1.0, 1.0);
    float high = dot(uHigh, clip) / max(dot(uWhole, clip), 0.000001);
    gl_FragColor.rgb *= mix(vec3(1.0), texture2D(tShade, vUv).rrr, uShade * smoothstep(${RENDER.aoBehindSmoke.map((alpha) => alpha.toFixed(2)).join(', ')}, gl_FragColor.a) * smoothstep(uSea - ${RENDER.aoUnderSea.toFixed(2)}, uSea, high));
  }
}`,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  override render(renderer: THREE.WebGLRenderer, _writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    this.shade.value = this.ao.enabled ? this.ao.blendIntensity : 0;
    this.surface.value = this.sea.enabled ? this.sea.height : RENDER.noSea;
    const { elements } = this.fromClip.multiplyMatrices(this.camera.matrixWorld, this.camera.projectionMatrixInverse);
    this.high.value.set(elements[1], elements[5], elements[9], elements[13]);
    this.whole.value.set(elements[3], elements[7], elements[11], elements[15]);
    renderer.setRenderTarget(readBuffer);
    this.quad.render(renderer);
  }

  override dispose(): void {
    this.material.dispose();
    this.quad.dispose();
  }
}

export interface Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly reflection: PlanarReflection;
  readonly waterReflection: PlanarReflection;
  readonly rearView: RearView;
  readonly inside: InsideView;
  readonly firstPicture: Promise<unknown>;
  hideFromAo(object: THREE.Object3D): void;
  clearAoHidden(): void;
  resetShutter(): void;
  setLens(rush: number, boosting: boolean, forwardSpeed: number, vehicle: THREE.Matrix4, seconds: number, treads?: THREE.Vector4, streaks?: number, parts?: CraftParts, kit?: VoyageKit): void;
  setMovers(movers: readonly Mover[]): void;
  accompany(mover: Mover): void;
  setLensDrops(amount: number, speed: number): void;
  setExhaustHeat(model: THREE.Matrix4, pipes: readonly THREE.Vector3[], viewHeight: number, speed: number, throttle: number, wetness: number, dt: number, jetting?: number): void;
  setCoastalSun(sun: CoastalSun | undefined): void;
  setExposure(exposure: number, bloomFollowsExposure: boolean): void;
  setBloomCeiling(ceiling: number | null): void;
  setLook(look: GradeLook | null): void;
  setDaylight(day: number): void;
  applyTier(tier: QualityTier): void;
  readonly rest: Rest;
  readonly linkOpening?: (grid: THREE.Scene) => void;
  compile(object: THREE.Object3D): Promise<void>;
  prepare(root: THREE.Object3D): Promise<void>;
  settleIn(root: THREE.Object3D, priority?: Priority): Promise<void>;
  arrange(turn: Turn): void;
  forget(root: THREE.Object3D): void;
  preparePasses(report?: Report): Promise<void>;
  alsoPrime(view: (() => void) | null): void;
  open(): void;
  wake(): void;
  followUp(): void;
  readonly calm: Promise<void>;
  pictureMs(): Promise<number>;
  readonly awake: boolean;
  readonly settling: boolean;
  drawnSize(): { width: number; height: number };
  render(deltaSeconds: number): void;
}

export interface StageOptions {
  readonly checksShaders?: boolean;
  readonly report?: Report;
  readonly stuck?: () => void;
}

export function createStage(canvas: HTMLCanvasElement, { checksShaders = true, report = () => undefined, stuck }: StageOptions = {}): Stage {
  THREE.ShaderChunk.lights_fragment_begin = skipUnlitDirectLights(THREE.ShaderChunk.lights_fragment_begin);
  THREE.ShaderChunk.shadowmap_pars_fragment = stableShadowReceivers(THREE.ShaderChunk.shadowmap_pars_fragment);
  THREE.ShaderChunk.opaque_fragment = holdSurfaceLight(THREE.ShaderChunk.opaque_fragment);
  lendCloseViews();
  const renderer = openGraphics(() => new THREE.WebGLRenderer({ canvas, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }));
  recoverGraphics(canvas, stuck);
  renderer.debug.checkShaderErrors = checksShaders;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = RENDER.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  keepShadowDepthOnly(renderer);
  const gl = renderer.getContext(), rest = createRest(gl as WebGL2RenderingContext);
  const sharpener = openPictureDesk(renderer, () => document.body.dataset['scene'] === 'shown', rest);

  const scene = new THREE.Scene();
  scene.userData[STAGE_AWAKE] = false;
  const camera = new THREE.PerspectiveCamera(60, 1, RENDER.near, RENDER.far);
  camera.layers.enable(REFLECTED_LAYER);
  camera.layers.enable(UNREFLECTED_LAYER);
  camera.layers.enable(MIRROR_LAYER);
  scene.add(camera);

  let tier = tierAt(startLevel());
  const sampleCounts = 'getInternalformatParameter' in gl ? hdrSampleCounts(gl) : [];
  const reflection = new PlanarReflection(supportedSamples(REFLECTION_MSAA_SAMPLES, sampleCounts));
  const waterReflection = new PlanarReflection(supportedSamples(REFLECTION_MSAA_SAMPLES, sampleCounts), [REFLECTED_LAYER, WATER_LAYER], true);
  waterReflection.enabled = false;
  const rearView = new RearView();
  const inside = new InsideView();
  const timing: ((ms: number) => void)[] = [], pictureMs = (): Promise<number> => new Promise((resolve) => { timing.push(resolve); }), firstPicture = pictureMs();
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false }));
  const scenePass = new MultisampledScenePass(scene, camera, supportedSamples(msaaSamples(tier), sampleCounts));
  const primer = new MultisampledScenePass(scene, camera, scenePass.target.samples, 'warm-up');
  primer.setSize(RENDER.primeSize, RENDER.primeSize);
  composer.addPass(scenePass);
  const ao = new SceneAoPass(scene, camera, 2, 2);
  ao.blendIntensity = RENDER.aoIntensity;
  ao.updateGtaoMaterial({ radius: 1.8, distanceExponent: 1.4, thickness: 1.6, scale: 1.25, samples: RENDER.aoSamples, screenSpaceRadius: false });
  ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, radiusExponent: 1.5, rings: 2, samples: RENDER.aoDenoiseSamples });
  if (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float')) useScalarAo(ao);
  clearsNearby(ao.gtaoMaterial, inside);
  composer.addPass(ao);
  composer.addPass(new ShadedCopyPass(scenePass.target.texture, ao, camera, waterReflection));
  const bloom = new UnrealBloomPass(new THREE.Vector2(2, 2), RENDER.bloomStrength, RENDER.bloomRadius, RENDER.bloomThreshold);
  bloom.materialHighPassFilter.fragmentShader = guardedHighPass(bloom.materialHighPassFilter.fragmentShader);
  bloom.materialHighPassFilter.uniforms[BLOOM_CEILING] = { value: HDR_CEILING };
  bloom.materialHighPassFilter.needsUpdate = true;
  composer.addPass(bloom);
  const air = new CoastalAir();
  let coastalSun: CoastalSun | undefined;
  const heat = new ExhaustHeat();
  const shutter = new CameraShutter(), companions: Mover[] = [];
  const motion = new PixelMotionPass(shutter, scenePass.depth, camera.near, camera.far, scenePass.target.texture);
  composer.addPass(motion);
  const lens = new ShaderPass(new THREE.ShaderMaterial(createLensShader(heat, motion, air)));
  lens.material.depthTest = false;
  lens.material.depthWrite = false;
  composer.addPass(lens);
  const output = coastGradedOutput();
  output.material.depthTest = false;
  output.material.depthWrite = false;
  gradeWorldOutput(output.material);
  const smoothing = smoothOutput(output.material), unweave = unweaveOutput(output.material, SMOOTH_READ, shutter.screenSize);
  composer.addPass(output);
  let morphology: EdgeWeightsPass | undefined;
  const edgeAntialias = createEdgeAntialias();
  composer.addPass(edgeAntialias);

  let pixelRatio = 1;
  let viewWidth = 1;
  let viewHeight = 1;
  let gradeSeconds = 0;
  let dropSeconds = 0;
  let awake = false;
  let lightsStale = false;
  const alsoPrimed = createProbePrimer();
  const noLights = new THREE.Object3D(), blank = new THREE.Scene(), lamps = new LampsOf(scene), shadowTwins = createShadowTwins(), sheets = createSheets(), links = createLinks(() => renderer.info.programs);
  const compile = async (object: THREE.Object3D, progress?: Report): Promise<void> => {
    const previous = renderer.getRenderTarget(), parts = partsIn(object);
    try {
      renderer.setRenderTarget(awake ? scenePass.target : primer.target);
      renderer.compile(object, camera, scene);
      renderer.compile(shadowTwins(parts), camera, lamps);
      if (ao.enabled) renderer.compile(wearingAll(parts, ao.normalMaterial), camera, scene);
    } finally {
      renderer.setRenderTarget(previous);
      lightsStale = true;
    }
    gl.flush();
    await links.linked(progress);
  };
  const freshLights = (): void => {
    if (!lightsStale) return;
    lightsStale = false;
    renderer.compile(noLights, camera, scene);
  };
  const drawViews = (): void => {
    renderer.shadowMap.needsUpdate = false;
    if (reflectionScale(tier) > 0) reflection.update(renderer, scene, camera);
    waterReflection.update(renderer, scene, camera);
    rearView.update(renderer, scene);
  };
  const prime = (parts: readonly Drawn[], uploadOnly: boolean): void => {
    const previous = renderer.getRenderTarget();
    links.read();
    freshLights();
    try {
      drawAlone(scene, parts, () => {
        primer.render(renderer);
        alsoPrimed.run(uploadOnly, awake);
      }, uploadOnly);
    } finally {
      renderer.setRenderTarget(previous);
    }
  };
  const parallel = !holdsLess(ownDevice()) && !crashedLately() && renderer.extensions.has('KHR_parallel_shader_compile');
  const linkOpening = (grid: THREE.Scene): void => {
    const previous = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(primer.target);
      renderer.compile(grid, camera);
    } catch (error) {
      console.warn('The car and road will compile with the scene.', error);
    } finally {
      renderer.setRenderTarget(previous);
    }
  };
  const warmUp = createWarmUp({ parallel, compile, prime, rest, settled: picturesSettled, report });
  const compilePasses = (target: THREE.WebGLRenderTarget): Pass[] => {
    const passes = composer.passes.filter(({ enabled }) => enabled), last = passes.at(-1), previous = renderer.getRenderTarget();
    try {
      for (const pass of passes) {
        renderer.setRenderTarget(pass === last ? null : target);
        renderer.compile(sheets(passMaterials(pass)), camera, blank);
      }
    } finally {
      renderer.setRenderTarget(previous);
    }
    return passes;
  };
  const preparePasses = async (done: Report = () => undefined): Promise<void> => {
    const passes = compilePasses(scenePass.target), last = passes.at(-1);
    gl.flush();
    await links.linked();
    await rest();
    links.read();
    freshLights();
    drawViews();
    if (parallel && !awake) {
      composer.render(0);
      await rest();
      done(1);
      return;
    }
    for (const [index, pass] of passes.entries()) {
      try {
        for (const each of passes) each.enabled = each === pass;
        composer.renderToScreen = pass === last;
        composer.render(0);
      } finally {
        for (const each of passes) each.enabled = true;
        composer.renderToScreen = true;
      }
      await rest();
      done((index + 1) / passes.length);
    }
  };

  const setLensUniform = (name: string, value: number): void => {
    const uniform = lens.uniforms[name];
    if (uniform) uniform.value = value;
  };

  function resize(): void {
    const width = Math.max(1, window.innerWidth), height = Math.max(1, window.innerHeight);
    viewWidth = width;
    viewHeight = height;
    pixelRatio = budgetedPixelRatio(tier, screenPixelRatio(window.devicePixelRatio), width, height);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(width, height);
    if (!ambientOcclusion(tier)) ao.setSize(1, 1);
    if (!morphologicalAA(tier)) morphology?.setSize(1, 1);
    if (!tierShutter(tier)) motion.setSize(1, 1);
    renderer.getDrawingBufferSize(shutter.screenSize);
    const { x, y } = shutter.screenSize;
    reflection.setSize(x, y, Math.max(reflectionScale(tier), 0.05));
    waterReflection.setSize(x, y, waterScale(tier));
    rearView.setWidth(rearViewWidth(tier));
    setLensUniform(LENS_ASPECT, width / height);
    shutter.reset();
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function applyTier(next: QualityTier): void {
    tier = next;
    const samples = supportedSamples(msaaSamples(next), sampleCounts);
    scenePass.setSamples(samples);
    primer.setSamples(samples);
    const depthTexture = scenePass.setDepthRead(depthReadNeeded(next));
    if (motion.uniforms['uHeatDepth']) motion.uniforms['uHeatDepth'].value = depthTexture;
    if (lens.uniforms['uHeatDepth']) lens.uniforms['uHeatDepth'].value = depthTexture;
    ao.enabled = ambientOcclusion(next);
    bloom.enabled = tierBloom(next);
    motion.enabled = inside.blurs = tierShutter(next);
    unweave(motion.enabled);
    if (morphologicalAA(next) && !morphology) {
      morphology = new EdgeWeightsPass();
      composer.insertPass(morphology, composer.passes.indexOf(output));
    }
    if (morphology) morphology.enabled = morphologicalAA(next);
    smoothing(morphologicalAA(next) && morphology ? morphology : null);
    edgeAntialias.enabled = !morphologicalAA(next) && (samples === 0 || ao.enabled);
    reflection.strength.value = reflectionScale(next) > 0 ? 1 : 0;
    resize();
  }

  applyTier(tier);
  try { compilePasses(primer.target); } catch (error) { console.warn('The active passes will compile with the scene.', error); }
  window.addEventListener('resize', resize);

  return {
    renderer,
    scene,
    camera,
    reflection,
    waterReflection,
    rearView,
    inside,
    firstPicture,
    hideFromAo(object) { ao.hidden.push(object); },
    clearAoHidden() { ao.hidden.length = 0; },
    resetShutter() { shutter.reset(); },
    setLens(hurry, boosting, speed, vehicle, seconds, treads, streaks = 1, parts?, kit?) {
      setLensUniform('uBarrel', barrelStrength(camera.fov));
      shutter.shine(coastalSun?.direction, coastalSun?.strength ?? 0);
      const shutterScale = shutter.update(camera, vehicle, seconds, speed, tierShutter(tier), treads, parts, kit), rush = hurry * streaks, forwardSpeed = speed * streaks, surge = heat.boost(boosting, seconds) * streaks;
      const trip = kit ? Math.max(kit.head, kit.screws, kit.rockets, kit.heat) : 0;
      setLensUniform('uShutter', shutterScale * (1 + (RENDER.nitroShutter - 1) * surge) * (1 - trip * (1 - RENDER.voyage.shutter)));
      setLensUniform('uSwing', shutter.swinging);
      setLensUniform(LENS_NEAR_FOCUS, inside.focus);
      setLensUniform(LENS_BLUR, edgeBlur(rush, forwardSpeed, surge) * (1 - trip * (1 - RENDER.voyage.edge)));
      setLensUniform(LENS_ABERRATION, rush * RENDER.rushAberration + RENDER.nitroAberration * surge);
      setLensUniform(LENS_VIGNETTE, RENDER.vignetteBase + rush * RENDER.vignetteSpeedBoost + RENDER.nitroVignette * surge);
    },
    setMovers(movers) {
      setLensUniform('uMovers', shutter.follow(camera, movers, companions));
      companions.length = 0;
    },
    accompany(mover) { if (!companions.includes(mover)) companions.push(mover); },
    setLensDrops(amount, speed) { setLensUniform(LENS_DROPS, inside.drops(amount) * dropsLeft(speed)); },
    setExhaustHeat(model, pipes, viewHeight, speed, throttle, wetness, dt, jetting) {
      heat.update(camera, model, pipes, viewHeight, ambientOcclusion(tier) ? exhaustHeat(tier) : 0, speed, throttle, wetness, dt, jetting);
      setLensUniform(LENS_HEAT_COUNT, heat.count);
      setLensUniform(LENS_HEAT_STRENGTH, heat.strength);
    },
    setCoastalSun(sun) { coastalSun = sun; },
    setExposure(exposure, bloomFollowsExposure) {
      renderer.toneMappingExposure = exposure;
      bloom.threshold = bloomFollowsExposure ? bloomThresholdFor(exposure) : RENDER.bloomThreshold;
    },
    setBloomCeiling(ceiling) {
      const limit = bloom.materialHighPassFilter.uniforms[BLOOM_CEILING];
      if (limit) limit.value = bloomCeilingOf(ceiling);
    },
    setLook(look) {
      setWorldLook(output.material, look);
      setLensUniform(LENS_SATURATION, look ? 1 : GRADE.saturation);
    },
    setDaylight(day) { setGradeDaylight(output, day); },
    applyTier,
    rest,
    ...(parallel ? { linkOpening } : {}),
    async compile(object) { await Promise.all([compile(object), picturesSettled()]); },
    prepare: warmUp.prepare,
    settleIn: warmUp.settleIn,
    arrange: warmUp.arrange,
    forget: warmUp.forget,
    preparePasses,
    alsoPrime(view) { alsoPrimed.set(view); },
    open: warmUp.open,
    get awake() { return awake; },
    get settling() { return warmUp.busy; },
    wake() {
      awake = true;
      scene.userData[STAGE_AWAKE] = true;
    },
    followUp: warmUp.wake,
    calm: warmUp.calm,
    pictureMs,
    drawnSize() {
      return { width: Math.round(viewWidth * pixelRatio), height: Math.round(viewHeight * pixelRatio) };
    },
    render(deltaSeconds) {
      if (!awake) return;
      warmUp.catchUp();
      sharpener.step(deltaSeconds);
      gradeSeconds = (gradeSeconds + deltaSeconds) % GRADE.grainSeedWrapSeconds;
      setLensUniform(LENS_TIME, gradeSeconds);
      dropSeconds += deltaSeconds;
      setLensUniform(LENS_DROP_SECONDS, dropSeconds);
      freshLights();
      const exposure = renderer.toneMappingExposure;
      renderWithFrozenMatrices(scene, () => {
        try {
          drawViews();
          waterReflection.enabled = false;
          reflection.enabled = true;
          air.update(camera, coastalSun, coastalAirSteps(tier));
          renderer.toneMappingExposure = inside.exposed(exposure);
          composer.render(deltaSeconds);
        } finally {
          renderer.toneMappingExposure = exposure;
        }
      });
      const asked = timing.splice(0), from = performance.now();
      if (asked.length > 0) void rest().then(() => { for (const tell of asked) tell(performance.now() - from); });
    },
  };
}
