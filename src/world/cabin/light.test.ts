import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { skipUnlitDirectLights } from '../../render/direct-lights.ts';
import { smoothstep } from '../../../sim/math.ts';
import { STATION } from '../../../sim/mirage/course.ts';
import { CAR_LAMPS, lampNear } from '../mirage/lamps.ts';
import { cabinDeclare, cabinFragment, CABIN_LIGHT, CabinLight, cabinLights, cabinVertex, passing, streetLamps } from './light.ts';
import { paneThrough } from './openings.ts';
import { glassSky } from './windscreen.ts';

const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const panes = [
  paneThrough('front', [at(-0.57, -0.24, -1.16), at(1.25, -0.24, -1.16), at(1.04, 0.18, -0.44), at(-0.36, 0.18, -0.44)]),
  paneThrough('left', [at(-0.59, -0.2, -1.06), at(-0.59, -0.2, 0.36), at(-0.43, 0.17, 0.43), at(-0.43, 0.15, -0.47)]),
  paneThrough('right', [at(1.27, -0.2, -1.06), at(1.27, -0.2, 0.36), at(1.11, 0.17, 0.43), at(1.11, 0.15, -0.47)]),
];
const wheel = { at: at(0, -0.305, -0.62), axis: at(0, 0.4067, 0.9135) }, { standard } = THREE.ShaderLib;

test('a lamp that no window lets in costs nothing, before and after the shared change to the lights, and a beam costs nothing at all', () => {
  for (const chunk of [THREE.ShaderChunk.lights_fragment_begin, skipUnlitDirectLights(THREE.ShaderChunk.lights_fragment_begin)]) {
    const next = cabinLights(chunk);
    assert.equal(next.match(/directLight\.visible = \( directLight\.color != vec3\( 0\.0 \) \);\s[^#]+directLight\.visible = cabinOpen > /g)?.length, 1);
    assert.equal(next.match(/getDirectionalLightInfo\( directionalLight, directLight \);\s[^#]+directLight\.visible = cabinOpen > /g)?.length, 2);
    assert.match(next, /#define BEAMS 0\n/);
  }
});

test('nothing is declared twice when the loops over the lamps are written out', () => {
  const loops = cabinLights(THREE.ShaderChunk.lights_fragment_begin).split('#pragma unroll_loop_start').slice(1).map((text) => text.split('#pragma unroll_loop_end')[0] ?? '');
  assert.ok(loops.length > 1);
  for (const loop of loops) for (const line of loop.split('\n')) if (/^\s*(float|vec[234]) /.test(line)) assert.fail(line);
});

test('the shaders carry the light of three windows and the glow of the gauges', () => {
  const parts = { panes, declare: cabinDeclare(panes, wheel), chunk: THREE.ShaderChunk.lights_fragment_begin };
  const text = cabinFragment(standard.fragmentShader, parts, { key: 'test', nap: 'vNap', declare: 'varying float vNap;', surface: 'totalEmissiveRadiance += 1.0;', swaps: { '#include <color_fragment>': 'diffuseColor.rgb *= 0.5;' } });
  for (let i = 0; i < panes.length; i++) assert.ok(text.includes(`uCabinSky[${i}]`));
  assert.ok(text.includes('panes.x *= cabinDash('));
  assert.ok(text.includes('varying float vNap;') && text.includes('(vNap)') && text.includes('diffuseColor.rgb *= 0.5;') && !text.includes('#include <color_fragment>'));
  assert.doesNotMatch(text, /NaN|undefined/);
  const hand = cabinVertex(standard.vertexShader, { hand: true, vertex: { declare: '\nvarying float vNap;', place: '\nvNap = 1.0;' } });
  assert.ok(hand.includes('transformed += _open * uOpen + _pull * uPull;') && hand.includes('vNap = 1.0;'));
  assert.ok(hand.indexOf('objectNormal = wristTurned(objectNormal);') < hand.indexOf('transformed = uWrist + wristTurned(transformed - uWrist);') && hand.indexOf('attribute vec4 _light;') < hand.indexOf('vec3 wristTurned(vec3 way)'));
  assert.doesNotMatch(cabinVertex(standard.vertexShader), /uOpen|wristTurned/);
});

test('the way out of the picture into the cabin is worked out once for every point, and a window it cannot see is never asked', () => {
  const parts = { panes, declare: cabinDeclare(panes, wheel), chunk: THREE.ShaderChunk.lights_fragment_begin }, text = cabinFragment(standard.fragmentShader, parts, { key: 'test' }), [, main = ''] = text.split('void main() {');
  const turned = main.indexOf('cabinFromView = uCabinTurn * transpose(mat3(viewMatrix));'), wanted = main.indexOf('cabinWanted = smoothstep(');
  assert.ok(turned > 0 && wanted > 0 && Math.max(turned, wanted) < main.indexOf('cabinWay('));
  assert.ok(parts.declare.includes('return cabinFromView * way;') && !parts.declare.includes('transformDirectionByInverseViewMatrix'));
  assert.ok(parts.declare.includes('cabinPanes(vCabinPlace, way, soft, cabinWanted)') && parts.declare.includes('if (panes.x > 0.0) panes.x *= cabinDash('));
  assert.ok(main.includes('if (uCabinGauge.x > 0.0) cabinFill += uCabinGauge * cabinGlow('));
});

test('a street lamp reaches the front edge of the dash whole and the depth of the cabin only in part', () => {
  const { depth: { least, from }, calm } = CABIN_LIGHT, declare = cabinDeclare(panes, wheel), text = cabinFragment(standard.fragmentShader, { panes, declare, chunk: THREE.ShaderChunk.lights_fragment_begin }, { key: 'test' });
  assert.ok(least > 0.2 && least < 1 && from[0] < from[1] && from[1] <= 1);
  assert.ok(text.includes(`cabinDepth = mix(${least}, 1.0, smoothstep(`) && declare.includes(' * cabinDepth; }') && declare.split('cabinDepth').length === 3);
  assert.ok(calm.share > 0 && calm.share < 1 && calm.day[0] > calm.day[1] && calm.day[1] > calm.day[2] && calm.night[0] < calm.night[1] && calm.night[1] < calm.night[2]);
  assert.ok(text.indexOf('cabinFill = mix(cabinFill, ') < text.indexOf('cabinFill += uCabinGauge * cabinGlow('));
});

test('the light comes in at the front and fades towards the driver, the roof keeps its own', () => {
  const { falls: { ahead, above, windows, bounce, sun } } = CABIN_LIGHT, reach = (y: number, z: number): number => Math.max(smoothstep(...ahead, -z), smoothstep(...above, y)), kept = (y: number, z: number): number => windows + (1 - windows) * reach(y, z);
  const dash = kept(-0.24, -1), glove = kept(-0.25, -0.6), wrist = kept(-0.27, -0.5), elbow = kept(-0.24, -0.38);
  assert.ok(dash === 1 && dash > glove && glove > wrist && wrist > elbow && glove > 0.85, `${dash} ${glove} ${wrist} ${elbow}`);
  assert.ok(Math.log2(dash / elbow) > 1.2 && Math.log2(dash / elbow) < 2, `${Math.log2(dash / elbow)} stops`);
  assert.equal(reach(0.15, -0.3), 1);
  for (const share of [windows, bounce, sun]) assert.ok(share > 0.2 && share < 0.6, 'the dark end keeps its shape');
  for (let z = -0.8; z < -0.2; z += 0.005) assert.ok(Math.abs(kept(-0.25, z) - kept(-0.25, z + 0.005)) < 0.02, `a hand that turns the wheel does not flash at ${z}`);
  const text = cabinFragment(standard.fragmentShader, { panes, declare: cabinDeclare(panes, wheel), chunk: THREE.ShaderChunk.lights_fragment_begin }, { key: 'test' }), order = ['cabinReach = max(', `cabinFill *= mix(${windows}, 1.0, cabinReach);`, `* mix(${bounce}, 1.0, cabinReach) + `, 'cabinFill = mix(cabinFill, '].map((part) => text.indexOf(part));
  assert.ok(order.every((at, i) => at > (order[i - 1] ?? 0)), `${order}`);
  assert.ok(text.includes(`seen *= mix(${sun}, 1.0, cabinReach) * cabinRim(`));
});

test('suede swallows most of the glare that smooth trim gives back', () => {
  const parts = { panes, declare: cabinDeclare(panes, wheel), chunk: THREE.ShaderChunk.lights_fragment_begin }, { sun, sky } = CABIN_LIGHT.felt;
  const soft = cabinFragment(standard.fragmentShader, parts, { key: 'test', nap: 'vNap' }), smooth = cabinFragment(standard.fragmentShader, parts, { key: 'test' });
  const swallow = `reflectedLight.directSpecular *= mix(1.0, ${sun}, vNap);`;
  assert.ok(soft.includes(swallow) && soft.includes(`radiance *= mix(1.0, ${sky}, vNap);`));
  assert.ok(soft.indexOf(swallow) < soft.indexOf('reflectedLight.directSpecular /= '));
  assert.ok(sun < 0.5 && sky < 0.6 && !smooth.includes(', vNap)'));
});

test('a street lamp lights the seats through the window it stands at, and only while it is near', () => {
  const world = new THREE.Scene(), car = new THREE.Group(), holder = new THREE.Group(), lamp = new THREE.PointLight(0xffffff, 900, 0, 2), own = new THREE.PointLight(0xffffff, 900), light = new CabinLight(panes, wheel);
  holder.rotation.y = Math.PI;
  car.add(holder, own);
  world.add(car, lamp);
  lamp.position.set(8, 4, 0);
  world.updateMatrixWorld(true);
  assert.deepEqual(streetLamps(car), [lamp]);
  light.follow(holder, car);
  const [front, left, right] = light.uniforms.uCabinSky.value.map((sky) => sky.x);
  assert.ok((left ?? 0) > 0 && (left ?? 0) > (front ?? 0) && right === 0, `${front} ${left} ${right}`);
  lamp.position.set(300, 4, 0);
  world.updateMatrixWorld(true);
  light.follow(holder, car);
  assert.ok(light.uniforms.uCabinSky.value.every((sky) => sky.length() === 0));
});

test('at night the sky puts a cool light into the windscreen and the street a warm one into the doors, by day neither does', () => {
  const car = new THREE.Group(), holder = new THREE.Group(), light = new CabinLight(panes, wheel);
  car.add(holder);
  light.setNight(1);
  light.follow(holder, car);
  const [front, ...sides] = light.uniforms.uCabinSky.value;
  assert.ok(front && front.x > 0 && front.x < front.y && front.y < front.z && front.z < 0.25, `${front?.toArray()}`);
  for (const { x, y, z } of sides) assert.ok(x > y && y > z && z > 0 && x < 0.15, `${x} ${y} ${z}`);
  light.setNight(0);
  light.follow(holder, car);
  assert.ok(light.uniforms.uCabinSky.value.every((sky) => sky.length() === 0));
});

test('the cool light of the sky stays outside the tunnel and comes back without a step', () => {
  const car = new THREE.Group(), holder = new THREE.Group(), light = new CabinLight(panes, wheel), { tunnel, front } = CABIN_LIGHT.street, middle = (STATION.tunnelFrom + STATION.tunnelTo) / 2;
  car.add(holder);
  light.setNight(1);
  light.follow(holder, car, middle);
  const inside = light.uniforms.uCabinSky.value[0]?.clone() ?? new THREE.Vector3();
  assert.ok(inside.x > inside.y && inside.y > inside.z && Math.abs(inside.y / inside.x - tunnel[1] / tunnel[0]) < 1e-6);
  light.follow(holder, car, 1000);
  assert.ok((light.uniforms.uCabinSky.value[0]?.distanceTo(new THREE.Vector3(...front)) ?? 1) < 1e-9);
  let last: THREE.Vector3 | null = null;
  for (let station = STATION.tunnelTo - 60; station < STATION.tunnelTo + 80; station += 0.5) {
    light.follow(holder, car, station);
    const now = light.uniforms.uCabinSky.value[0]?.clone() ?? inside;
    if (last) assert.ok(last.distanceTo(now) < 0.012, `${last.toArray()} to ${now.toArray()} at ${station}`);
    last = now;
  }
});

test('the lamps of the road pass by the windows on the ground and are left behind in the air', () => {
  const car = new THREE.Group(), holder = new THREE.Group(), light = new CabinLight(panes, wheel), side = (station: number | null, grounded?: number): number => {
    light.follow(holder, car, station, grounded);
    return light.uniforms.uCabinSky.value[1]?.x ?? 0;
  };
  car.add(holder);
  light.setNight(1);
  const still = side(null), stations = Array.from({ length: 40 }, (_, i) => 1400 + i);
  assert.ok(stations.some((station) => Math.abs(side(station) - still) > still * 0.2));
  assert.ok(stations.every((station) => Math.abs(side(station, 0) - still) < 1e-9 && Math.abs(side(station, 0.5) - still) <= Math.abs(side(station) - still)));
});

test('shade is warm by day and cool by night, and so is what the trim mirrors', () => {
  const light = new CabinLight(panes, wheel), { uCabinCalm, uCabinChrome } = light.uniforms, { calm, chrome } = CABIN_LIGHT;
  light.setNight(0);
  assert.deepEqual([uCabinCalm.value.toArray(), uCabinChrome.value.toArray()], [[...calm.day], [...chrome.day]]);
  light.setNight(1);
  assert.deepEqual([uCabinCalm.value.toArray(), uCabinChrome.value.toArray()], [[...calm.night], [...chrome.night]]);
  assert.ok(chrome.night[0] > 1 && chrome.night[0] < chrome.night[1] && chrome.day[1] < chrome.night[1]);
  const text = cabinFragment(standard.fragmentShader, { panes, declare: cabinDeclare(panes, wheel), chunk: THREE.ShaderChunk.lights_fragment_begin }, { key: 'test' });
  assert.ok(text.includes('uCabinCalm * dot(cabinFill, ') && text.includes('radiance.r * uCabinChrome);'));
});

test('the hands take soft light from what they touch and sun from what lies behind them', () => {
  const declare = cabinDeclare(panes, wheel), text = cabinFragment(standard.fragmentShader, { panes, declare, chunk: THREE.ShaderChunk.lights_fragment_begin }, { key: 'test' });
  assert.ok(declare.includes('cabinRim(vCabinPlace, local, ') && declare.includes(' * cabinPastHands(vCabinPlace, local, '));
  assert.ok(text.indexOf('cabinFill *= cabinKept;') > text.indexOf('cabinFill = mix(cabinFill, ') && text.indexOf('cabinFill *= cabinKept;') < text.indexOf('cabinFill += uCabinGauge * cabinGlow('));
  assert.ok(text.includes('cabinKept * cabinSeen(cabinBounce, '));
});

test('a street lamp comes into reach without a jump of the light', () => {
  const world = new THREE.Scene(), car = new THREE.Group(), holder = new THREE.Group(), lamp = new THREE.PointLight(0xffffff, 900, 0, 2), light = new CabinLight(panes, wheel), { reach, least } = CABIN_LIGHT.lamp, step = 0.8;
  holder.rotation.y = Math.PI;
  car.add(holder);
  world.add(car, lamp);
  let last = 0, most = 0;
  for (let away = reach + step; away > least * 4; away -= step) {
    lamp.position.set(away, 0, 0);
    world.updateMatrixWorld(true);
    light.follow(holder, car);
    const now = light.uniforms.uCabinSky.value[1]?.x ?? 0;
    assert.ok(now >= last && (last > 0 || now < 0.001), `${last} to ${now} at ${away} m`);
    last = now;
    most = Math.max(most, now);
  }
  assert.ok(most > 0.1);
});

test('daylight fills the cabin more than the night does and bounces into its deepest shade', () => {
  const light = new CabinLight(panes, wheel), { value } = light.uniforms.uCabinFill;
  const bounced = (night: number, street: readonly number[]): number => glassSky({ night, dusk: 0, shelter: 0 }).reduce((sum, sky, i) => sum + (sky + (street[i] ?? 0)) * value.x * value.y, 0);
  light.setNight(0);
  const fill = value.x, day = bounced(0, []);
  light.setNight(1);
  const night = bounced(1, CABIN_LIGHT.street.front);
  assert.ok(fill > value.x && value.x > 1 && night > 0 && day > night * 2, `${day} by day, ${night} by night`);
  const text = cabinFragment(standard.fragmentShader, { panes, declare: cabinDeclare(panes, wheel), chunk: THREE.ShaderChunk.lights_fragment_begin }, { key: 'test' });
  assert.ok(text.includes('uniform vec2 uCabinFill;') && text.includes('cabinOutside(vec3(0.0, 1.0, 0.0)) * uCabinFill.y') && text.includes('PI * uCabinFill.x'));
});

test('the sun is strong in the cabin by day, a street lamp by night', () => {
  const car = new THREE.Group(), holder = new THREE.Group(), light = new CabinLight(panes, wheel), { value } = light.uniforms.uCabinGain, { gain } = CABIN_LIGHT;
  car.add(holder);
  light.setNight(0);
  light.follow(holder, car, 60);
  assert.deepEqual(value.toArray(), [gain.sun.day, gain.lamp.day]);
  light.setNight(1);
  light.follow(holder, car, 926);
  assert.deepEqual(value.toArray(), [gain.sun.night, gain.lamp.night]);
  assert.ok(gain.sun.day > gain.sun.night && gain.lamp.night > gain.lamp.day);
});

test('the light of the street lamps glides through the cabin, also when the car drives right under them', () => {
  const { gain: { tame } } = CABIN_LIGHT, eye = 1.1, frame = 0.7;
  for (const lateral of [-4, 2, 7]) {
    const lit = (station: number): number => ([0, 1] as const).reduce<number>((sum, which) => {
      const lamp = lampNear(station, which), falls = lamp.power / Math.hypot(lamp.station - station, lamp.lateral - lateral, lamp.y - eye) ** CAR_LAMPS.decay;
      return sum + falls / (1 + tame * falls);
    }, 0);
    const along = Array.from({ length: Math.ceil(52 / frame) }, (_, i) => lit(923 + i * frame)), high = Math.max(...along), low = Math.min(...along);
    along.forEach((now, i) => assert.ok(i === 0 || Math.abs(now - (along[i - 1] ?? now)) < high * 0.05, `${along[i - 1]} to ${now} at ${923 + i * frame}, ${lateral} m from the middle`));
    assert.ok(high / low < 1.6, `${low} to ${high}, ${lateral} m from the middle`);
  }
});

test('the light of the street rises and falls along the way without a step, and not at every window at once', () => {
  const { deep, apart } = CABIN_LIGHT.passing;
  let low = Infinity, high = 0, unlike = 0, last = passing(900, 0);
  for (let station = 900; station < 1200; station += 0.25) {
    const now = passing(station, 0);
    assert.ok(now > 1 - deep - 1e-9 && now < 1 + deep + 1e-9 && Math.abs(now - last) < 0.04, `${last} to ${now} at ${station}`);
    assert.ok(Math.abs(passing(station, 1) - passing(station + apart, 0)) < 1e-9);
    [low, high, unlike, last] = [Math.min(low, now), Math.max(high, now), Math.max(unlike, Math.abs(now - passing(station, 1))), now];
  }
  assert.ok(high - low > deep && unlike > deep / 2);
});

test('the dials light the wheel and the hands on it, not the panel under them', () => {
  const text = cabinFragment(standard.fragmentShader, { panes, declare: cabinDeclare(panes, wheel), chunk: THREE.ShaderChunk.lights_fragment_begin }, { key: 'test' }), { at, below: [dark, lit] } = CABIN_LIGHT.dial;
  assert.ok(text.includes(` * smoothstep(${dark}, ${lit}, vCabinPlace.y) + uCabinGauge.x * `));
  assert.ok(dark < lit && lit > at[1] && lit < -0.2 && dark > -0.6);
});

test('the dashboard, the dials and the screen light what faces them', () => {
  const text = cabinFragment(standard.fragmentShader, { panes, declare: cabinDeclare(panes, wheel), chunk: THREE.ShaderChunk.lights_fragment_begin }, { key: 'test' });
  assert.equal(text.split('cabinGlow(').length, 5);
  assert.ok(text.includes('uniform vec2 uCabinGain;') && text.includes('cabinOpen * uCabinGain.x;') && text.includes('( uCabinGain.y / ( 1.0 + '));
  assert.ok(text.indexOf('radiance.gb = min(') > text.indexOf('radiance = mix(radiance, getIBLRadiance('));
});

test('a shape is moved before it is put into the picture, after the hand has bent', () => {
  const vertex = { declare: '', shape: '\ntransformed.x += 1.0;', place: '\nvCabinPlace.x += 1.0;' };
  for (const hand of [false, true]) {
    const text = cabinVertex(standard.vertexShader, { hand, vertex }), moved = text.indexOf('transformed.x += 1.0;');
    assert.ok(moved > text.indexOf('#include <begin_vertex>') && moved < text.indexOf('#include <project_vertex>') && text.indexOf('vCabinPlace.x += 1.0;') > text.indexOf('#include <project_vertex>'));
    if (hand) assert.ok(moved > text.indexOf('transformed = uWrist + '));
  }
});

test('the gauges glow only at night', () => {
  const light = new CabinLight(panes, wheel);
  light.setNight(0);
  assert.equal(light.uniforms.uCabinGauge.value.length(), 0);
  light.setNight(1);
  assert.ok(light.uniforms.uCabinGauge.value.x > light.uniforms.uCabinGauge.value.z);
});
