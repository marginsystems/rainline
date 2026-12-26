import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { lerp } from '../../../sim/math.ts';
import { CABIN } from '../../camera/cabin-view.ts';
import { createCraftFx } from '../../fx/craft-fx.ts';
import { readModel } from '../../render/models.ts';
import { RENDER } from '../../render/stage.ts';
import { drawnOutside, keepDry, withinHull } from './dry.ts';
import { createLining, LINING } from './hull.ts';

const VIEW = { fov: 100, drop: 14, across: 14, down: 8, aspect: 16 / 9, step: 0.02 }, SEAS = [[0.39, 0, 0], [0.39, 0.12, 0], [0.5, 0.05, 0.05], [0.3, -0.05, -0.12]] as const, DASH = { x: -0.35, z: 0.62, y: [0.66, 0.86], rays: 60 } as const;

const TILT = { fov: 68, aspect: 16 / 9, leans: [-0.36, -0.2, 0.2, 0.36], across: 13, down: 9 };

const plain = (): THREE.ShaderMaterial => new THREE.ShaderMaterial({ vertexShader: 'void main(){ gl_Position = vec4(0.0); }', fragmentShader: 'void main() {\n  gl_FragColor = vec4(1.0);\n}' });

test('the dry volume holds the seats, the doors, the roof lining and the floor, and nothing beside, above or in front of the car', () => {
  for (const [x, y, z] of [[...CABIN.eye], [0.3, 0.1, 0.5], [-0.8, 0.39, 0.8], [0, 0.5, 1.6], [0, -0.4, 0], [0.96, 0.5, 0.3], [0, 1.32, 0], [-0.91, 0.95, 0.7]] as const) assert.ok(withinHull(x, y, z), `${x} ${y} ${z}`);
  for (const [x, y, z] of [[1.05, 0.4, 0], [-1.05, 0.4, 0], [0, 1.4, 0], [0, 0.4, 2.4], [0, 0.4, -2.4], [0, 1, 1.3], [0.96, 1.05, 0]] as const) assert.ok(!withinHull(x, y, z), `${x} ${y} ${z}`);
});

async function fittedCabin(): Promise<{ readonly walls: THREE.Mesh[]; readonly panes: THREE.Mesh[]; readonly lining: THREE.Mesh }> {
  const { scene } = await readModel(new Uint8Array(readFileSync('public/models/cockpit.glb')).buffer, ''), holder = new THREE.Group(), walls: THREE.Mesh[] = [], panes: THREE.Mesh[] = [];
  holder.position.set(...CABIN.seat);
  holder.rotation.y = Math.PI;
  holder.add(scene);
  holder.updateMatrixWorld(true);
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || !(object.material instanceof THREE.Material)) return;
    object.material.side = THREE.DoubleSide;
    (/Windscreen|SideWindow/.test(object.material.name) ? panes : walls).push(object);
  });
  return { walls, panes, lining: createLining() };
}

test('from the seat no water shows in front of the cabin, none is missing behind a window, and gaps between the panels are dark', async () => {
  const { walls, panes, lining } = await fittedCabin();
  const camera = new THREE.PerspectiveCamera(VIEW.fov, VIEW.aspect, 0.05, 100), cast = new THREE.Raycaster(), spot = new THREE.Vector2(), at = new THREE.Vector3(), sea = new THREE.Plane(), level = new THREE.Vector3();
  cast.layers.enableAll();
  camera.position.set(...CABIN.eye);
  camera.lookAt(CABIN.eye[0], CABIN.eye[1] - VIEW.drop, CABIN.lookAhead);
  camera.updateMatrixWorld(true);
  const wallAhead = (): number => cast.intersectObjects(walls, false)[0]?.distance ?? Infinity, lined = (): boolean => cast.intersectObject(lining, false).length > 0;
  let hidden = 0, open = 0, enclosed = 0;
  for (let i = 0; i < VIEW.across * VIEW.down; i++) {
    cast.setFromCamera(spot.set((i % VIEW.across + 0.5) / VIEW.across * 2 - 1, (Math.floor(i / VIEW.across) + 0.5) / VIEW.down * 2 - 1), camera);
    const wall = wallAhead();
    if (wall === Infinity) assert.ok(!lined(), `the lining shows through a window at ${spot.toArray()}`);
    if (wall < (cast.intersectObjects(panes, false)[0]?.distance ?? Infinity)) {
      enclosed++;
      for (let away = VIEW.step; away < wall; away += VIEW.step) {
        cast.ray.at(away, at);
        assert.ok(withinHull(at.x, at.y, at.z), `spray could stand at ${at.toArray().map((metres) => metres.toFixed(2)).join(' ')}, ${(wall - away).toFixed(2)} m before the wall`);
      }
    }
    for (const [high, nose, heel] of SEAS) {
      sea.setFromNormalAndCoplanarPoint(level.set(heel, 1, nose).normalize(), at.set(0, high, 0));
      if (!cast.ray.intersectPlane(sea, at)) continue;
      const nearer = at.distanceTo(camera.position) < wall, inside = withinHull(at.x, at.y, at.z);
      if (nearer) assert.equal(inside, wall < Infinity, `${at.toArray().map((metres) => metres.toFixed(2)).join(' ')}, wall at ${wall}`);
      if (nearer && inside) hidden++;
      else if (nearer) open++;
    }
  }
  assert.ok(hidden > 40 && open > 40 && enclosed > 40, `${hidden} hidden, ${open} open, ${enclosed} before a wall`);
  for (let i = 0; i < DASH.rays; i++) {
    at.set(DASH.x, lerp(...DASH.y, i / (DASH.rays - 1)), DASH.z);
    cast.set(camera.position, level.copy(at).sub(camera.position).normalize());
    assert.ok(wallAhead() < Infinity || lined(), `daylight between the panels at ${at.toArray()}`);
  }
});

test('a head that tilts in a steep bank sees the dark ceiling where the roof is too near to be drawn, and never sees it otherwise', async () => {
  const { walls, lining } = await fittedCabin(), cast = new THREE.Raycaster(), spot = new THREE.Vector2(), ahead = new THREE.Vector3();
  cast.layers.enableAll();
  let cut = 0;
  for (const lean of TILT.leans) {
    const camera = new THREE.PerspectiveCamera(TILT.fov, TILT.aspect, RENDER.near, 100);
    camera.position.set(...CABIN.eye);
    camera.lookAt(CABIN.eye[0], CABIN.eye[1], CABIN.lookAhead);
    camera.rotateZ(lean);
    camera.updateMatrixWorld(true);
    camera.getWorldDirection(ahead);
    for (let i = 0; i < TILT.across * TILT.down; i++) {
      cast.setFromCamera(spot.set(i % TILT.across / (TILT.across - 1) * 2 - 1, Math.floor(i / TILT.across) / (TILT.down - 1) * 2 - 1), camera);
      const drawnFrom = RENDER.near / cast.ray.direction.dot(ahead), wall = cast.intersectObjects(walls, false)[0]?.distance ?? Infinity, dark = cast.intersectObject(lining, false)[0]?.distance ?? Infinity;
      if (wall < drawnFrom) {
        cut++;
        assert.ok(dark >= drawnFrom && dark < Infinity, `the sky shows through the roof at ${spot.toArray()}, leaning ${lean}`);
      } else assert.ok(wall < dark || dark === Infinity, `the lining covers a window at ${spot.toArray()}, leaning ${lean}`);
    }
  }
  assert.ok(cut > 0, 'no part of the roof is cut away, the ceiling is no longer needed');
});

test('no part of the cabin reaches under its dark floor', async () => {
  const { walls } = await fittedCabin(), trims = walls.filter(({ material }) => material instanceof THREE.Material && material.name === 'Trim');
  assert.ok(trims.length > 0);
  for (const trim of trims) assert.ok(new THREE.Box3().setFromObject(trim).min.y > LINING.low, trim.name);
});

test('a shader keeps its own drawing and asks the hull once, however often it is told', () => {
  const material = plain();
  drawnOutside(material);
  const { vertexShader, fragmentShader } = material;
  drawnOutside(material);
  assert.ok(material.vertexShader === vertexShader && material.fragmentShader === fragmentShader);
  for (const source of [vertexShader, fragmentShader]) assert.ok(source.match(/void main\(/g)?.length === 1 && source.includes('void drawnAnywhere()') && !/NaN|undefined/.test(source));
  assert.match(fragmentShader, /drawnAnywhere\(\);\n {2}if \(uDry > 0\.5 && withinHull\(vDry\)\) discard;/);
  assert.throws(() => drawnOutside(new THREE.ShaderMaterial({ vertexShader: 'void start(){}', fragmentShader: '' })));
  assert.doesNotThrow(() => drawnOutside(new THREE.MeshBasicMaterial()));
});

test('all the water a craft throws up stays outside, and only while somebody sits in the cabin', () => {
  const { overlays } = createCraftFx(), car = new THREE.Object3D(), shared = new Set(overlays.map(({ material }) => (material instanceof THREE.ShaderMaterial ? material.uniforms['uDry'] : undefined)));
  assert.equal(shared.size, 1);
  const [asked] = shared, from = overlays.map(({ material }) => (material instanceof THREE.ShaderMaterial ? material.uniforms['uDryFrom']?.value : undefined))[0];
  assert.ok(asked && from instanceof THREE.Matrix4 && asked.value === 0);
  car.position.set(30, -7, 12);
  car.rotation.y = 1;
  car.updateMatrixWorld();
  keepDry(car);
  assert.ok(asked.value === 1 && new THREE.Vector3(30, -7, 12).applyMatrix4(from).length() < 1e-6);
  const cabin = new THREE.Object3D();
  cabin.position.y = 0.08;
  keepDry(car, cabin);
  assert.ok(new THREE.Vector3(30, -6.92, 12).applyMatrix4(from).length() < 1e-6, 'it jolts with the cabin');
  keepDry(null);
  assert.equal(asked.value, 0);
});
