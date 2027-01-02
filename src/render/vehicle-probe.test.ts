import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { NO_TWIN, PROBE, PROBE_FADE, PROBE_TWIN, VehicleProbe, fadeProbe, fadeReflections, openViews } from './vehicle-probe.ts';

const SIDES = 6, STEP = 1 / 60;
const AHEAD = [[0.4, 0.3, -4], [-3, 1, -5], [2, -6, -7]] as const, EXACT = 1e-6;

function probed() {
  const renderer: THREE.WebGLRenderer = Object.create(THREE.WebGLRenderer.prototype);
  const shadowMap = { enabled: true, needsUpdate: true }, observed: [boolean, boolean][] = [], heights = new Set<number>(), place = new THREE.Vector3();
  Object.assign(renderer, {
    shadowMap,
    getRenderTarget: () => null, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    setRenderTarget: () => {}, clear: () => {},
    render: (_: THREE.Scene, camera: THREE.Camera) => {
      observed.push([shadowMap.enabled, shadowMap.needsUpdate]);
      heights.add(Number(camera.getWorldPosition(place).y.toFixed(3)));
    },
  });
  const developed: THREE.Texture[] = [], prefilter = (_: THREE.CubeTexture, into: THREE.WebGLCubeRenderTarget | null): THREE.WebGLCubeRenderTarget => {
    const look = into ?? new THREE.WebGLCubeRenderTarget(4);
    developed.push(look.texture);
    return look;
  };
  return { probe: new VehicleProbe(renderer, new THREE.Scene(), new THREE.Group(), new THREE.Mesh(), prefilter), shadowMap, observed, heights, developed, mirror: { value: 1 } };
}

test('a capture keeps the shadow maps on, so it draws with the programs of the main view', () => {
  const { probe, shadowMap, observed, mirror } = probed();
  probe.setInterval(1);
  probe.update(0, 0, 0, 0, mirror);
  assert.ok(observed.every(([enabled, update]) => enabled && !update));
  assert.equal(mirror.value, 1);
  assert.deepEqual(shadowMap, { enabled: true, needsUpdate: true });
});

test('each side of the reflection is drawn with an upright lens and shows the same picture, so a wire that keeps a width in pixels stays a wire', () => {
  const [plain, open] = [0, 1].map(() => {
    const cube = new THREE.CubeCamera(PROBE.near, PROBE.far, new THREE.WebGLCubeRenderTarget(4));
    cube.coordinateSystem = THREE.WebGLCoordinateSystem;
    cube.updateCoordinateSystem();
    return cube;
  });
  assert.ok(plain && open);
  openViews(open);
  for (const cube of [plain, open]) cube.updateMatrixWorld(true);
  assert.equal(open.children.length, SIDES);
  open.children.forEach((view, side) => {
    const before = plain.children[side];
    assert.ok(view instanceof THREE.PerspectiveCamera && before instanceof THREE.PerspectiveCamera);
    assert.ok(before.projectionMatrix.elements[5] < 0 && view.projectionMatrix.elements[0] > 0 && view.projectionMatrix.elements[5] > 0);
    for (const spot of AHEAD) {
      const place = new THREE.Vector3(...spot).applyMatrix4(before.matrixWorld);
      assert.ok(place.clone().project(before).distanceTo(place.project(view)) < EXACT, `${side}`);
    }
  });
});

test('the car has its reflection from the first frame, then one side is redrawn per frame', () => {
  const { probe, observed, mirror } = probed();
  probe.setInterval(1);
  const first = probe.update(0, 0, 0, 0, mirror);
  assert.ok(first);
  assert.equal(observed.length, SIDES);
  assert.equal(probe.update(0, 0, 0, 0.5, mirror), first);
  assert.equal(observed.length, SIDES);
  assert.equal(probe.update(0, 0, 0, 1.2, mirror), first);
  assert.equal(observed.length, SIDES + 1);
});

test('the reflection is taken above the road, also where the road climbs', () => {
  const { probe, heights, mirror } = probed();
  probe.setInterval(1);
  probe.update(0, 14, 0, 0, mirror);
  assert.deepEqual([...heights], [14 + PROBE.height]);
});

test('a new interval never leaves the car without its reflection', () => {
  const { probe, observed, mirror } = probed();
  probe.setInterval(1);
  const first = probe.update(0, 0, 0, 0, mirror);
  probe.setInterval(2);
  assert.equal(probe.update(0, 0, 0, 0.1, mirror), first);
  assert.equal(observed.length, SIDES * 2);
  probe.setInterval(0);
  assert.equal(probe.update(0, 0, 0, 0.2, mirror), null);
});

test('a new reflection fades in over the old one and never jumps', () => {
  const { probe, developed, mirror } = probed();
  probe.setInterval(0.4);
  const shown = probe.update(0, 0, 0, 0, mirror);
  let last = PROBE_TWIN.uProbeShare.value, steepest = 0;
  const ends = new Set<number>();
  for (let frame = 1; frame < 240; frame++) {
    const before = developed.length;
    assert.equal(probe.update(frame * 0.9, 0, 0, frame * STEP, mirror), shown);
    const share = PROBE_TWIN.uProbeShare.value;
    if (developed.length > before) {
      assert.ok(last === 0 || last === 1, 'the picture that is redrawn is out of sight');
      assert.equal(share, last);
      assert.equal(developed.at(-1) === shown, last === 1);
      ends.add(last);
    }
    steepest = Math.max(steepest, Math.abs(share - last));
    last = share;
  }
  assert.deepEqual([...ends].sort(), [0, 1]);
  assert.ok(steepest < 1.6 * STEP / PROBE.fadeSeconds, `the reflection changes by ${steepest} in one frame`);
  assert.equal(PROBE_TWIN.uProbeTwin.value, developed[1]);
});

test('what stands beside the road passes by in the paint, and both pictures show it in the same place, while the sky and the road ahead stand still', () => {
  const { beside, sky, rise: [low, high] } = PROBE.passing;
  const seen = (way: THREE.Vector3, moved: THREE.Vector3): THREE.Vector3 => way.clone().addScaledVector(moved, new THREE.Vector3().crossVectors(way, moved.clone().normalize()).length() / THREE.MathUtils.lerp(beside, sky, THREE.MathUtils.smoothstep(way.y, low, high))).normalize();
  const later = new THREE.Vector3(6, 0, 0), earlier = new THREE.Vector3(6 + PROBE.refreshTravel, 0, 0);
  for (let turn = 0.1; turn < 3.1; turn += 0.1) {
    const way = new THREE.Vector3(Math.cos(turn), 0, Math.sin(turn)), wall = way.clone().multiplyScalar(beside / Math.sin(turn));
    for (const moved of [later, earlier]) assert.ok(seen(way, moved).distanceTo(wall.clone().add(moved).normalize()) < EXACT, `${turn}`);
  }
  for (const still of [new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0)]) assert.ok(seen(still, earlier).distanceTo(still) < EXACT);
  assert.ok(seen(new THREE.Vector3(0, 1, 0), earlier).angleTo(new THREE.Vector3(0, 1, 0)) < 0.07);
  assert.ok(PROBE_FADE.includes(`return way + envMapRotation * moved * length(cross(way, envMapRotation * moved / max(length(moved), 0.001))) / mix(${beside.toFixed(1)}, ${sky.toFixed(1)}, smoothstep(${low}, ${high}, way.y));`));
});

test('the paint knows how far the car has come since each picture, and without pictures nothing moves', () => {
  const { probe, mirror } = probed(), travelled = (): number[] => PROBE_TWIN.uProbeMoved.value.map(({ x }) => Number(x.toFixed(3)));
  probe.setInterval(0.4);
  probe.update(0, 0, 0, 0, mirror);
  assert.deepEqual(travelled(), [0, 0]);
  probe.update(4, 0, 0, STEP, mirror);
  assert.equal(travelled()[0], 4);
  let farthest = 0;
  for (let frame = 2; frame < 240; frame++) {
    probe.update(4 + frame * 0.9, 0, 0, frame * STEP, mirror);
    const shown = PROBE_TWIN.uProbeShare.value, [first = 0, second = 0] = travelled();
    farthest = Math.max(farthest, shown < 1 ? first : 0, shown > 0 ? second : 0);
  }
  assert.ok(farthest > PROBE.refreshTravel && farthest < PROBE.passing.farthest, `${farthest}`);
  probe.setInterval(0);
  probe.update(500, 0, 0, 5, mirror);
  assert.deepEqual(travelled(), [0, 0]);
  assert.deepEqual(NO_TWIN.uProbeMoved.value.map((moved) => moved.length()), [0, 0]);
});

test('without a probe the shader reads one picture only, and a still one, which knows no cliffs and no walls, is turned down', () => {
  const { probe, mirror } = probed();
  probe.setInterval(0.4);
  for (let frame = 0; frame < 45; frame++) probe.update(frame, 0, 0, frame * STEP, mirror);
  assert.equal(PROBE_TWIN.uProbeGain.value, 1);
  probe.setInterval(0);
  probe.update(0, 0, 0, 1, mirror);
  assert.equal(PROBE_TWIN.uProbeShare.value, 0);
  assert.equal(PROBE_TWIN.uProbeGain.value, PROBE.still);
  assert.ok(PROBE.still > 0.2 && PROBE.still < 1);
});

test('while the car is away from the coast it shows the one sky of the place it is in, at full strength', () => {
  const { probe, mirror, developed } = probed();
  probe.setInterval(0.1);
  for (const seconds of [0, 0.2, 0.3]) for (let side = 0; side < SIDES; side++) probe.update(20 * seconds, 0, 0, seconds, mirror);
  const taken = developed.length;
  assert.equal(probe.rest(), null);
  assert.ok(PROBE_TWIN.uProbeShare.value === 0 && PROBE_TWIN.uProbeGain.value === 1 && developed.length === taken);
  assert.ok(PROBE_TWIN.uProbeMoved.value.every((moved) => moved.length() === 0));
  assert.ok(probe.update(400, 0, 0, 30, mirror));
});

test('high above the coast the reflection brightens little by little, on the road it never does', () => {
  const { probe, mirror } = probed(), gains = [0, 27.5, 60, 90, 120, 300].map((height) => {
    probe.setInterval(0.1);
    probe.update(0, height, 0, 0, mirror);
    return PROBE_TWIN.uProbeGain.value;
  });
  assert.deepEqual([gains[0], gains[1], gains.at(-1)], [1, 1, PROBE.aloft.gain]);
  assert.ok(gains.every((gain, i) => gain >= (gains[i - 1] ?? 1)));
});

test('every read of the reflection in the shader goes through the fade', () => {
  const chunk = THREE.ShaderChunk.envmap_physical_pars_fragment, faded = fadeProbe(chunk), reads = chunk.split('textureLod( envMap').length - 1;
  assert.ok(reads >= 2);
  assert.equal(faded.split('probeLook( envMapRotation').length - 1, reads);
  assert.ok(!faded.includes('textureLod( envMap'));
  assert.throws(() => fadeProbe('vec4 plain;'));
});

test('a finish that never fades shares the text of those that do, and always shows the one picture it has', () => {
  const [fades, rests] = [PROBE_TWIN, NO_TWIN].map((between) => {
    const material = new THREE.MeshStandardMaterial(), shader: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string } = { uniforms: {}, vertexShader: '', fragmentShader: THREE.ShaderLib.physical.fragmentShader };
    fadeReflections(material, between);
    Reflect.apply(material.onBeforeCompile, material, [shader, null]);
    return { key: material.customProgramCacheKey(), shader };
  });
  assert.ok(fades && rests && fades.key === rests.key && fades.shader.fragmentShader === rests.shader.fragmentShader);
  assert.deepEqual([rests.shader.uniforms.uProbeShare?.value, rests.shader.uniforms.uProbeGain?.value], [0, 1]);
  assert.match(rests.shader.fragmentShader, /if \(uProbeShare > 0\.0\) here = mix\(here, textureLod\(uProbeTwin, probeFrom\(way, uProbeMoved\[1\]\), level\), uProbeShare\);/);
});

test('a reflecting finish keeps its own shader changes and gains the fade', () => {
  const material = new THREE.MeshStandardMaterial(), { fragmentShader } = THREE.ShaderLib.physical;
  const shader: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string } = { uniforms: {}, vertexShader: '', fragmentShader };
  let earlier = 0;
  material.onBeforeCompile = () => { earlier++; };
  const plain = material.customProgramCacheKey();
  fadeReflections(material);
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  assert.equal(earlier, 1);
  assert.equal(shader.uniforms.uProbeShare, PROBE_TWIN.uProbeShare);
  assert.equal(shader.uniforms.uProbeTwin, PROBE_TWIN.uProbeTwin);
  assert.equal(shader.uniforms.uProbeGain, PROBE_TWIN.uProbeGain);
  assert.ok(shader.fragmentShader.includes('vec4 probeLook(vec3 way, float level)') && !shader.fragmentShader.includes('#include <envmap_physical_pars_fragment>'));
  assert.notEqual(material.customProgramCacheKey(), plain);
  assert.throws(() => Reflect.apply(material.onBeforeCompile, material, [{ uniforms: {}, vertexShader: '', fragmentShader: 'void main() {}' }, null]));
});

test('a side can be drawn ahead of time without a trace in the reflection or in the order of the sides', () => {
  const { probe, observed, developed, mirror } = probed();
  probe.prime(mirror);
  assert.equal(observed.length, 0);
  probe.setInterval(1);
  probe.prime(mirror);
  assert.deepEqual([observed.length, developed.length, mirror.value], [1, 0, 1]);
  probe.update(0, 0, 0, 0, mirror);
  assert.deepEqual([observed.length, developed.length], [1 + SIDES, 1]);
});

test('disabling the probe disposes its cube targets and clears uProbeTwin, and re-enabling recaptures cleanly', () => {
  const renderer: THREE.WebGLRenderer = Object.create(THREE.WebGLRenderer.prototype);
  Object.assign(renderer, {
    shadowMap: { enabled: true, needsUpdate: true },
    getRenderTarget: () => null, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    setRenderTarget: () => {}, clear: () => {}, render: () => {},
  });
  let disposedLooks = 0;
  const looks: THREE.WebGLCubeRenderTarget[] = [];
  const prefilter = (_: THREE.CubeTexture, into: THREE.WebGLCubeRenderTarget | null): THREE.WebGLCubeRenderTarget => {
    if (into) return into;
    const look = new THREE.WebGLCubeRenderTarget(4);
    look.addEventListener('dispose', () => { disposedLooks++; });
    looks.push(look);
    return look;
  };
  const probe = new VehicleProbe(renderer, new THREE.Scene(), new THREE.Group(), new THREE.Mesh(), prefilter), mirror = { value: 1 };
  probe.setInterval(0.4);
  for (let frame = 0; frame < 60; frame++) probe.update(frame * 0.9, 0, 0, frame * STEP, mirror);
  assert.equal(looks.length, 2);
  assert.ok(PROBE_TWIN.uProbeTwin.value !== null);

  probe.setInterval(0);
  assert.equal(disposedLooks, 2);
  assert.equal(PROBE_TWIN.uProbeTwin.value, null);
  assert.equal(PROBE_TWIN.uProbeShare.value, 0);
  assert.equal(probe.update(0, 0, 0, 2, mirror), null);

  probe.setInterval(0.8);
  const rebuilt = probe.update(10, 0, 0, 3, mirror);
  assert.ok(rebuilt !== null);
  assert.equal(looks.length, 3);
  assert.equal(rebuilt, looks[2]?.texture);
});
