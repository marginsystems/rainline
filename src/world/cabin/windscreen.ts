import * as THREE from 'three';
import { clamp } from '../../../sim/math.ts';
import { BEADS_GLSL, DROPS, DROPS_GLSL, dropTravel } from './drops.ts';
import { glsl, pair, vector } from './glsl.ts';
import { SHADOW_ASIDE, type CabinUniforms } from './light.ts';
import { OPENINGS, openingsGlsl, type Pane } from './openings.ts';
import { WIPERS, Wipers } from './wipers.ts';

export const GLASS = {
  front: { wide: [1.81, 1.4], tall: 1.1 },
  side: { wide: [1.42, 1.0], tall: 0.37 },
  band: { solid: 0.005, dots: 0.023, pitch: 0.0019, size: 0.46, black: 0.0025 },
  sensor: { half: 0.032, tall: 0.105, slant: 0.14 },
  shade: { from: 0.125, to: 0.03, most: 0.4 },
  clear: 0.035,
  dust: { least: 0.3, near: 0.0038, core: 0.034, wide: 5, tight: 46 },
  lamp: { near: 0.0005, core: 0.0075, wide: 9, tight: 110 },
  dash: { height: -0.236, near: 0.8, far: 1.4, half: 0.86, colour: [0.085, 0.082, 0.084], seam: 0.862, slot: 1.255, gain: 2.6 },
  solid: 0.3,
  run: { cell: 0.043, length: 0.52, share: 0.42, slim: [0.014, 0.068], sway: { wave: 12, wide: 0.2 }, up: 0.0034, down: -0.07, wrap: 1000, turns: 50, pace: { least: 0.55, step: 0.05, steps: 19 } },
  sky: { day: [0.5, 0.6, 0.74], dusk: [0.5, 0.33, 0.24], night: [0.022, 0.024, 0.034], shelter: 0.88 },
} as const;

export interface Weather {
  readonly rain: number;
  readonly night: number;
  readonly dusk: number;
  readonly shelter: number;
  readonly speedKmh: number;
}

const VERTEX = `
attribute vec3 aPlace;
uniform mat4 uCabinFrom;
varying vec3 vPlace;
varying vec3 vFace;
varying vec3 vEye;
varying vec2 vGlass;
varying vec3 vViewPosition;
#include <common>
#include <shadowmap_pars_vertex>
void main(){
  vGlass = uv;
  vPlace = aPlace;
  vFace = normal;
  vEye = (uCabinFrom * vec4(cameraPosition, 1.0)).xyz;
  vec3 objectNormal = normal;
  #include <defaultnormal_vertex>
  vec3 transformed = aPlace;
  #include <project_vertex>
  vViewPosition = -mvPosition.xyz;
  #include <worldpos_vertex>
  #include <shadowmap_vertex>
  ${SHADOW_ASIDE}
}`;

const PRINT_VERTEX = `
attribute vec3 aPlace;
varying vec2 vGlass;
void main(){
  vGlass = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(aPlace, 1.0);
}`;

const PIVOTS = WIPERS.pivots.map((x, i) => `wiperAt(at, vec2(${glsl(x)}, ${glsl(WIPERS.low)}), ${glsl(i === 0 ? -1 : 1)})`);

const pane = (side: boolean): typeof GLASS.side | typeof GLASS.front => side ? GLASS.side : GLASS.front;

function surface(side: boolean): string {
  const { wide, tall } = pane(side), { band, run, sensor } = GLASS, { trail, sizes: [small, large] } = DROPS;
  return `
varying vec2 vGlass;
uniform vec4 uGlassRain;
uniform vec3 uWiper;
float glassHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float glassNoise(vec2 p){
  vec2 home = floor(p), part = fract(p), ease = part * part * (3.0 - 2.0 * part);
  return mix(mix(glassHash(home), glassHash(home + vec2(1.0, 0.0)), ease.x), mix(glassHash(home + vec2(0.0, 1.0)), glassHash(home + vec2(1.0, 1.0)), ease.x), ease.y);
}
${BEADS_GLSL}
vec3 runs(vec2 at, float seed, float density, float flow){
  float column = at.x / ${glsl(run.cell)} + seed, home = floor(column), along = at.y / ${glsl(run.length)} - flow * (${glsl(run.pace.least)} + ${glsl(run.pace.step)} * floor(glassHash(vec2(home, seed)) * ${glsl(run.pace.steps)})) + glassHash(vec2(home, seed + 5.0)) * 7.0;
  float turn = mod(floor(along), ${glsl(run.turns)}), part = fract(along), shown = step(glassHash(vec2(home, turn + seed)), density * ${glsl(run.share)});
  float body = smoothstep(0.35, 0.9, part) * (1.0 - smoothstep(0.92, 0.945, part)), slim = mix(${pair(run.slim)}, body * body);
  float aside = fract(column) - 0.5 - (glassNoise(vec2(at.y * ${glsl(run.sway.wave)}, home)) - 0.5) * ${glsl(run.sway.wide)}, print = max(fwidth(column), 0.0001);
  return vec3(aside / slim, (part - 0.9) * 9.0, (1.0 - smoothstep(slim - print * 0.5, slim + print, abs(aside))) * body * shown);
}
vec3 wiperAt(vec2 at, vec2 pivot, float turn){
  vec2 from = at - pivot;
  float far = length(from), share = atan(max(from.y, -1.0), from.x * turn) / ${glsl(WIPERS.sweep)}, print = max(fwidth(far), 0.0001);
  float inside = smoothstep(${glsl(WIPERS.reach[0])} - 0.004, ${glsl(WIPERS.reach[0])} + 0.004, far) * (1.0 - smoothstep(${glsl(WIPERS.reach[1])} - 0.004, ${glsl(WIPERS.reach[1])} + 0.004, far)) * step(0.0, share) * (1.0 - smoothstep(0.985, 1.0, share));
  float gap = abs(share - uWiper.x) * ${glsl(WIPERS.sweep)} * far, wide = ${glsl(WIPERS.blade)} + uWiper.y * far * ${glsl(WIPERS.shutter * WIPERS.sweep)};
  float reached = smoothstep(0.02, 0.03, far) * (1.0 - smoothstep(${glsl(WIPERS.reach[1])}, ${glsl(WIPERS.reach[1] + 0.006)}, far));
  float blade = (1.0 - smoothstep(wide * 0.6, wide + print, gap)) * min(1.0, ${glsl(WIPERS.blade * 1.5)} / wide) * reached;
  float up = acos(clamp(1.0 - 2.0 * share, -1.0, 1.0)) * ${glsl(WIPERS.moving / 2 / Math.PI)}, down = ${glsl(WIPERS.moving)} - up;
  float since = uWiper.z >= down ? uWiper.z - down : uWiper.z >= up ? uWiper.z - up : uWiper.z + 1.0 - down;
  return vec3(inside, blade, since * ${glsl(WIPERS.seconds)});
}
vec4 waterAt(vec2 at, float wiped, float since, out float streak){
  float density = uGlassRain.x * mix(1.0, min(since * ${glsl(WIPERS.refill)}, ${glsl(WIPERS.most)}), wiped);
  vec4 drop = bead(at, ${vector(small.cell)}, ${glsl(small.seed)}, density * ${glsl(small.share)}), big = bead(at, ${vector(large.cell)}, ${glsl(large.seed)}, density * ${glsl(large.share)});
  vec3 run = runs(${side ? 'vec2(at.y, at.x)' : 'at'}, 3.0, density, uGlassRain.y);
  drop = big.z > drop.z ? big : drop;
  streak = run.z > drop.z ? 1.0 - smoothstep(${pair([trail.from, trail.to])}, run.y) : 0.0;
  return run.z > drop.z ? vec4(run, 0.5) : drop;
}
float blackAt(vec2 at){
  float high = ${glsl(tall)} - at.y, edge = min(min(at.y, high), (0.5 - abs(vGlass.x - 0.5)) * mix(${pair(wide)}, vGlass.y));
  ${side ? '' : `float housing = max(abs(at.x) - ${glsl(sensor.half)} - (high - ${glsl(sensor.tall)}) * ${glsl(-sensor.slant)}, high - ${glsl(sensor.tall)});
  edge = min(edge, max(housing, -${glsl(band.solid)}) + ${glsl(band.solid)});`}
  float soft = max(fwidth(edge), 0.0001);
  vec2 grid = at / ${glsl(band.pitch)};
  grid.x += 0.5 * mod(floor(grid.y), 2.0);
  float print = max(fwidth(grid.y), 0.0001), size = ${glsl(band.size)} * (1.0 - smoothstep(${glsl(band.solid)}, ${glsl(band.dots)}, edge));
  float dots = mix(1.0 - smoothstep(size - print * 0.6, size + print * 0.6, length(fract(grid) - 0.5)), min(PI * size * size, 1.0), smoothstep(0.3, 0.75, print)) * smoothstep(0.0, 0.08, size);
  return max(1.0 - smoothstep(${glsl(band.solid)} - soft, ${glsl(band.solid)} + soft, edge), dots);
}`;
}

function opening(side: boolean): string {
  const { wide, tall } = pane(side);
  return `
void main(){
  vec2 at = vec2((vGlass.x - 0.5) * mix(${pair(wide)}, vGlass.y), vGlass.y * ${glsl(tall)});
  float black = blackAt(at);
  ${side ? 'vec3 leftArc = vec3(0.0), rightArc = vec3(0.0);' : `vec3 leftArc = ${PIVOTS[0]}, rightArc = ${PIVOTS[1]};`}
  float wiped = max(leftArc.x, rightArc.x), since = leftArc.x > rightArc.x ? leftArc.z : rightArc.z, blade = max(leftArc.y, rightArc.y) * step(0.0001, uWiper.z);`;
}

export const printFragment = (side: boolean): string => `
#include <common>
${surface(side)}${opening(side)}
  float solid = max(black, blade), streak = 0.0;
  if (uGlassRain.x > 0.0) solid = max(solid, waterAt(at, wiped, since, streak).z * (1.0 - streak));
  if (solid < ${glsl(GLASS.solid)}) discard;
  gl_FragColor = vec4(0.0);
}`;

function fragment(panes: readonly Pane[], side: boolean): string {
  const { tall } = pane(side), { band, shade, dust, lamp, dash } = GLASS, { glint } = DROPS;
  return `
#include <common>
#include <bsdfs>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
varying vec3 vPlace;
varying vec3 vFace;
varying vec3 vEye;
varying vec3 vViewPosition;
uniform mat3 uCabinTurn;
uniform vec3 uGlassSky;
${openingsGlsl(panes, { at: new THREE.Vector3(0, 0, 0), axis: new THREE.Vector3(0, 0, 1) })}
${surface(side)}${DROPS_GLSL}${opening(side)}
  vec3 way = normalize(vPlace - vEye), face = normalize(vFace);
  float high = ${glsl(tall)} - at.y;
  float tint = ${side ? '0.0' : `(1.0 - smoothstep(${glsl(shade.to)}, ${glsl(shade.from)}, high)) * ${glsl(shade.most)}`};
  vec3 sunWay = vec3(0.0, 1.0, 0.0), sunlight = vec3(0.0), added = vec3(0.0), glow = vec3(0.0);
  #if NUM_DIR_LIGHTS > 0
    sunWay = uCabinTurn * transformDirectionByInverseViewMatrix(directionalLights[ 0 ].direction, viewMatrix);
    sunlight = directionalLights[ 0 ].color;
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
      DirectionalLightShadow sunShadow = directionalLightShadows[ 0 ];
      sunlight *= receiveShadow ? getShadow( directionalShadowMap[ 0 ], sunShadow.shadowMapSize, sunShadow.shadowIntensity, sunShadow.shadowBias, sunShadow.shadowRadius, vDirectionalShadowCoord[ 0 ] ) : 1.0;
    #endif
  #endif
  float arcs = ${side ? '0.0' : `glassNoise(vec2(length(at - vec2(${glsl(WIPERS.pivots[0])}, ${glsl(WIPERS.low)})) * 230.0, 3.0)) * leftArc.x + glassNoise(vec2(length(at - vec2(${glsl(WIPERS.pivots[1])}, ${glsl(WIPERS.low)})) * 230.0, 9.0)) * rightArc.x`};
  float film = ${glsl(dust.least)} + 0.42 * glassNoise(at * vec2(7.0, 11.0)) + 0.24 * glassNoise(at * vec2(31.0, 23.0) + 5.0) + 0.3 * arcs * (1.0 - smoothstep(0.35, 0.9, fwidth(at.y) * 230.0)) + 0.35 * (1.0 - wiped) * smoothstep(0.2, 0.9, glassNoise(at * 4.0 + 17.0));
  float sunward = max(dot(way, sunWay), 0.0);
  added += sunlight * film * (${glsl(dust.near)} * pow(max(sunward, 0.0), ${glsl(dust.wide)}) + ${glsl(dust.core)} * pow(max(sunward, 0.0), ${glsl(dust.tight)}));
  #if NUM_POINT_LIGHTS > 0
    PointLight lamp;
    IncidentLight beam;
    float lampward = 0.0;
    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
      lamp = pointLights[ i ];
      getPointLightInfo( lamp, -vViewPosition, beam );
      lampward = max(dot(uCabinTurn * transformDirectionByInverseViewMatrix(beam.direction, viewMatrix), way), 0.0);
      added += beam.color * film * (${glsl(lamp.near)} * pow(max(lampward, 0.0), ${glsl(lamp.wide)}) + ${glsl(lamp.core)} * pow(max(lampward, 0.0), ${glsl(lamp.tight)}));
      glow += beam.color;
    }
    #pragma unroll_loop_end
  #endif
  vec3 bounce = reflect(way, face);
  float fall = smoothstep(0.02, 0.12, -bounce.y);
  if (fall > 0.0) {
    vec3 dash = vPlace + bounce * ((${glsl(dash.height)} - vPlace.y) / min(bounce.y, -0.02));
    float deep = -dash.z, on = smoothstep(${glsl(dash.near - 0.05)}, ${glsl(dash.near + 0.02)}, deep) * (1.0 - smoothstep(${glsl(dash.far - 0.12)}, ${glsl(dash.far)}, deep)) * (1.0 - smoothstep(${glsl(dash.half - 0.08)}, ${glsl(dash.half)}, abs(dash.x - ${glsl(OPENINGS.middle)})));
    float seam = 1.0 - smoothstep(0.004, 0.011, abs(deep - ${glsl(dash.seam)})), slot = 1.0 - smoothstep(0.014, 0.022, abs(deep - ${glsl(dash.slot)}));
    float lit = cabinPanes(dash, sunWay, ${glsl(OPENINGS.soft.sun)}).x * max(sunWay.y, 0.0) * RECIPROCAL_PI, mirrored = 0.04 + 0.96 * pow(max(1.0 - abs(dot(way, face)), 0.0), 5.0);
    added += (${vector(dash.colour)} * (1.0 - 0.8 * slot) * (0.85 + 0.3 * glassNoise(dash.xz * 60.0)) + 0.09 * seam) * (sunlight * lit + uGlassSky * 0.5) * (on * fall * mirrored * ${glsl(dash.gain)});
  }
  float wet = 0.0;
  if (uGlassRain.x > 0.0) {
    float streak;
    vec4 drop = waterAt(at, wiped, since, streak);
    float fine = fwidth(drop.y);
    if (drop.z > 0.0) {
      vec4 light = dropLight(drop, fine, streak, way, glow * ${glsl(glint.glow)} + uGlassSky * ${glsl(glint.sky)});
      added += drop.z * light.rgb;
      wet = drop.z * light.a;
    }
  }
  float hidden = max(black, blade), cover = 1.0 - (1.0 - hidden) * (1.0 - tint) * ${glsl(1 - GLASS.clear)} * (1.0 - wet);
  gl_FragColor = vec4(added * (1.0 - hidden) + ${glsl(band.black)} * hidden * (1.0 + 4.0 * uGlassSky), cover);
}`;
}

export function glassSky({ night, dusk, shelter }: Pick<Weather, 'night' | 'dusk' | 'shelter'>): readonly [number, number, number] {
  const { sky } = GLASS, at = (i: 0 | 1 | 2): number => (sky.day[i] + (sky.dusk[i] - sky.day[i]) * dusk) * (1 - night) * (1 - shelter * sky.shelter) + sky.night[i] * night;
  return [at(0), at(1), at(2)];
}

export const glassFragment = fragment;

export class Windscreen {
  readonly wipers = new Wipers();
  private readonly uniforms = {
    uGlassSky: { value: new THREE.Vector3() },
    uGlassRain: { value: new THREE.Vector4() },
    uWiper: { value: new THREE.Vector3() },
  };
  private readonly panes: readonly Pane[];
  private readonly shared: Pick<CabinUniforms, 'uCabinFrom' | 'uCabinTurn'>;

  constructor(panes: readonly Pane[], { uCabinFrom, uCabinTurn }: CabinUniforms) {
    this.panes = panes;
    this.shared = { uCabinFrom, uCabinTurn };
  }

  fit(mesh: THREE.Mesh, side: boolean): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
    const { geometry } = mesh, position = geometry.getAttribute('position');
    geometry.setAttribute('aPlace', position);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(position.count * 3), 3));
    mesh.material = new THREE.ShaderMaterial({
      name: side ? 'cabin side glass' : 'cabin windscreen',
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...this.shared, ...this.uniforms },
      vertexShader: VERTEX,
      fragmentShader: fragment(this.panes, side),
      lights: true,
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
    });
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    const print = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      name: side ? 'cabin side glass print' : 'cabin windscreen print',
      uniforms: { ...this.uniforms },
      vertexShader: PRINT_VERTEX,
      fragmentShader: printFragment(side),
      transparent: true,
      colorWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
    }));
    mesh.add(print);
    return print;
  }

  update(weather: Weather, dt: number): void {
    const { uGlassSky, uGlassRain, uWiper } = this.uniforms, { run } = GLASS, rain = clamp(weather.rain, 0, 1);
    uGlassSky.value.set(...glassSky(weather));
    uGlassRain.value.x = rain;
    uGlassRain.value.y = (uGlassRain.value.y + (run.down + weather.speedKmh * run.up) * dt) % run.wrap;
    uGlassRain.value.z = dropTravel(uGlassRain.value.z, weather.speedKmh, dt);
    uGlassRain.value.w = clamp(weather.night, 0, 1);
    this.wipers.step(rain, dt);
    uWiper.value.set(this.wipers.share, this.wipers.pace, this.wipers.phase);
  }
}
