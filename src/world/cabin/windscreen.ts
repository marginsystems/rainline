import * as THREE from 'three';
import { clamp, damp, smoothstep } from '../../../sim/math.ts';
import { dropFlow, DROPS, DROPS_GLSL, dropTravel, soaked, WATER_GLSL, windAt, windGlides } from './drops.ts';
import { glsl, pair, vector } from './glsl.ts';
import { SHADOW_ASIDE, type CabinUniforms } from './light.ts';
import { OPENINGS, openingsGlsl, type Pane } from './openings.ts';
import { WIPERS, Wipers } from './wipers.ts';

export const GLASS = {
  front: { wide: [1.81, 1.4], tall: 1.1 },
  side: { wide: [1.42, 1.0], tall: 0.37 },
  band: { solid: 0.005, dots: 0.023, pitch: 0.0019, size: 0.46, blend: [0.06, 0.15], black: 0.0025 },
  sensor: { half: 0.032, tall: 0.105, slant: 0.14 },
  shade: { from: 0.125, to: 0.03, most: 0.4 },
  clear: 0.035,
  dust: { least: 0.3, near: 0.0038, core: 0.034, wide: 5, tight: 46 },
  lamp: { near: 0.0005, core: 0.0075, wide: 9, tight: 110 },
  dash: { height: -0.236, near: [0.75, 1.25], far: 1.4, half: 0.86, colour: [0.085, 0.082, 0.084], seam: 0.862, slot: 1.255, gain: 1 },
  solid: 0.3,
  sun: [0, 0.6],
  salt: { cell: 0.0065, share: 0.1, size: [0.0003, 0.001], wiped: 0.05, still: 0.003, near: 0.02, core: 0.13, wide: 3, tight: 30, sky: 0.01 },
  calm: { at: [-0.34, 0.72], size: [0.5, 0.32], least: 0.3, from: 0.45, to: 1.35 },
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

const { blade: BLADE, arm: ARM, joint: JOINT, rise: RISE, sheen: SHEEN, push: PUSH, reach: [LOW, HIGH], sweep: SWEEP, moving: MOVING } = WIPERS;

const WIPER_GLSL = `struct Wiper { float inside; float since; float blade; float sheen; float push; float across; float key; };
Wiper wiperAt(vec2 at, vec2 pivot, float turn){
  vec2 from = at - pivot;
  float far = length(from), lean = uWiper.x * ${glsl(SWEEP)}, past = far - ${glsl(BLADE.middle)}, aside = (${glsl(BLADE.bow)} * past - ${glsl(BLADE.lean)}) * past;
  float place = (atan(max(from.y, -1.0), from.x * turn) - aside / max(far, ${glsl(LOW)})) / ${glsl(SWEEP)};
  float inside = smoothstep(${glsl(LOW)} - 0.004, ${glsl(LOW)} + 0.004, far) * (1.0 - smoothstep(${glsl(HIGH)} - 0.004, ${glsl(HIGH)} + 0.004, far)) * step(0.0, place) * (1.0 - smoothstep(0.985, 1.0, place));
  float up = acos(clamp(1.0 - 2.0 * place, -1.0, 1.0)) * ${glsl(MOVING / 2 / Math.PI)}, down = ${glsl(MOVING)} - up;
  float since = uWiper.z >= down ? uWiper.z - down : uWiper.z >= up ? uWiper.z - up : uWiper.z + 1.0 - down;
  if (uWiper.z <= 0.0) return Wiper(inside, since * ${glsl(WIPERS.seconds)}, 0.0, 0.0, 0.0, 0.0, 0.0);
  vec2 along = vec2(cos(lean) * turn, sin(lean));
  vec2 over = vec2(-along.y, along.x) * turn;
  float reach = dot(from, along), off = dot(from, over), gap = off - aside, print = max(fwidth(off), 0.0001);
  float lift = dot(vec2(${glsl(RISE.aside[0])} + ${glsl(RISE.aside[1])} * at.y, ${glsl(RISE.up[0])} + ${glsl(RISE.up[1])} * at.y), over) * smoothstep(0.0, ${glsl(RISE.from)}, uWiper.x);
  float soft = 0.5 * (uWiper.y * far * ${glsl(SWEEP * WIPERS.shutter)} + print), ends = smoothstep(0.0, ${glsl(BLADE.end)}, reach - ${glsl(LOW)}) * smoothstep(0.0, ${glsl(BLADE.end)}, ${glsl(HIGH)} - reach);
  float shape = smoothstep(0.0, ${glsl(BLADE.taper[0])}, reach - ${glsl(LOW)}) * smoothstep(0.0, ${glsl(BLADE.taper[1])}, ${glsl(HIGH)} - reach);
  float thick = max(mix(${glsl(BLADE.tip)}, ${glsl(BLADE.thick)}, shape), 0.5 * print), tall = lift * mix(${pair(BLADE.tall)}, shape);
  float stretch = clamp(reach / ${glsl(ARM.reach)}, 0.0, 1.0), stem = max(mix(${pair(ARM.thick)}, stretch), 0.5 * print), bar = off - lift * mix(${pair(ARM.tall)}, stretch), side = lift * ${glsl(ARM.body)};
  float body = gap - clamp(gap, min(tall, 0.0), max(tall, 0.0));
  bar -= clamp(bar, min(side, 0.0), max(side, 0.0));
  float rubber = (1.0 - smoothstep(thick - soft, thick + soft, abs(body))) * ends;
  float rod = (1.0 - smoothstep(stem - soft, stem + soft, abs(bar))) * step(0.0, reach) * (1.0 - smoothstep(${glsl(ARM.reach)}, ${glsl(ARM.reach + BLADE.end)}, reach));
  float joint = (1.0 - smoothstep(${glsl(JOINT.thick)} - soft, ${glsl(JOINT.thick)} + soft, abs(body))) * (1.0 - smoothstep(${glsl(JOINT.long - JOINT.soft)}, ${glsl(JOINT.long + JOINT.soft)}, abs(reach - ${glsl(BLADE.middle)})));
  float onRod = bar / stem - ${glsl(SHEEN.arm[0])}, onBlade = (gap - tall) / thick - ${glsl(SHEEN.blade[0])};
  float sheen = max(rod * exp(-onRod * onRod * ${glsl(SHEEN.arm[1])}), ${glsl(SHEEN.blade[2])} * rubber * exp(-onBlade * onBlade * ${glsl(SHEEN.blade[1])}));
  float key = glassNoise(vec2(reach * ${glsl(PUSH.turns)} - uWiper.z * ${glsl(PUSH.flow)}, pivot.x * 31.0 + 7.0)), bead = ${glsl(PUSH.thick)} * mix(${glsl(1 - PUSH.uneven)}, ${glsl(1 + PUSH.uneven)}, key), thin = max(bead, 0.6 * print);
  float across = (gap * (uWiper.z < ${glsl(MOVING / 2)} ? 1.0 : -1.0) - thick - soft * 0.5 - thin * 0.7) / thin, blur = min(print / thin, 0.9);
  float push = (1.0 - smoothstep(1.0 - blur, 1.0 + blur, abs(across))) * (bead / thin) * ends * smoothstep(${pair(PUSH.pace)}, uWiper.y);
  return Wiper(inside, since * ${glsl(WIPERS.seconds)}, max(max(rubber, rod), joint), sheen, push, across, key);
}`;

const pane = (side: boolean): typeof GLASS.side | typeof GLASS.front => side ? GLASS.side : GLASS.front;

const { band } = GLASS;

const { salt } = GLASS;

const SALT_GLSL = `
float saltAt(vec2 at, float fine){
  vec2 grid = at / ${glsl(salt.cell)}, home = floor(grid);
  float key = glassHash(home + 11.0), size = mix(${pair(salt.size)}, glassHash(home + 23.0) * glassHash(home + 41.0));
  float far = length((fract(grid) - 0.5 - 0.6 * (vec2(glassHash(home + 5.0), glassHash(home + 7.0)) - 0.5)) * ${glsl(salt.cell)});
  float wide = max(size, fine);
  return step(key, ${glsl(salt.share)}) * (1.0 - smoothstep(wide - fine * 0.7, wide + fine * 0.7, far)) * min(1.0, size / wide);
}`;

const DOTS = `
  vec2 grid = at / ${glsl(band.pitch)};
  float print = max(fwidth(grid.y), 0.0001), size = ${glsl(band.size)} * (1.0 - smoothstep(${glsl(band.solid)}, ${glsl(band.dots)}, edge));
  grid.x += 0.5 * mod(floor(grid.y), 2.0);
  black = max(black, mix(1.0 - smoothstep(size - print * 0.6, size + print * 0.6, length(fract(grid) - 0.5)), min(PI * size * size, 1.0), smoothstep(${pair(band.blend)}, print)) * smoothstep(0.0, 0.08, size));`;

function surface(side: boolean, dotted: boolean): string {
  const { wide, tall } = pane(side), { calm, sensor } = GLASS;
  return `
varying vec2 vGlass;
uniform vec4 uGlassRain;
uniform vec3 uWiper;
float glassHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float glassNoise(vec2 p){
  vec2 home = floor(p), part = fract(p), ease = part * part * (3.0 - 2.0 * part);
  return mix(mix(glassHash(home), glassHash(home + vec2(1.0, 0.0)), ease.x), mix(glassHash(home + vec2(0.0, 1.0)), glassHash(home + vec2(1.0, 1.0)), ease.x), ease.y);
}
${WATER_GLSL}
${WIPER_GLSL}
Water waterAt(vec2 at, float wiped, float since){
  float density = uGlassRain.x * mix(1.0, min(since * ${glsl(WIPERS.refill)}, ${glsl(WIPERS.most)}), wiped), fine = 0.5 * (fwidth(at.x) + fwidth(at.y));
  ${side ? `Water water = wetAt(at.yx, 0.0, vec2(1.0, 0.0), density, fine);
  water.at = water.at.yx;` : `density *= mix(${glsl(calm.least)}, 1.0, smoothstep(${glsl(calm.from)}, ${glsl(calm.to)}, length((at - ${vector(calm.at)}) / ${vector(calm.size)})));
  Water water = wetAt(at, ${glsl(DROPS.wind.spread)}, vec2(0.0, 1.0), density, fine);`}
  return water;
}
float blackAt(vec2 at){
  float high = ${glsl(tall)} - at.y, edge = min(min(at.y, high), (0.5 - abs(vGlass.x - 0.5)) * mix(${pair(wide)}, vGlass.y));
  ${side ? '' : `float housing = max(abs(at.x) - ${glsl(sensor.half)} - (high - ${glsl(sensor.tall)}) * ${glsl(-sensor.slant)}, high - ${glsl(sensor.tall)});
  edge = min(edge, max(housing, -${glsl(band.solid)}) + ${glsl(band.solid)});`}
  float soft = max(fwidth(edge), 0.0001), black = 1.0 - smoothstep(${glsl(band.solid)} - soft, ${glsl(band.solid)} + soft, edge);${dotted ? DOTS : ''}
  return black;
}`;
}

function opening(side: boolean): string {
  const { wide, tall } = pane(side);
  return `
void main(){
  vec2 at = vec2((vGlass.x - 0.5) * mix(${pair(wide)}, vGlass.y), vGlass.y * ${glsl(tall)});
  float black = blackAt(at);
  ${side ? 'float wiped = 0.0, since = 0.0, blade = 0.0, push = 0.0;' : `Wiper leftArc = ${PIVOTS[0]}, rightArc = ${PIVOTS[1]};
  float wiped = max(leftArc.inside, rightArc.inside), since = leftArc.inside > rightArc.inside ? leftArc.since : rightArc.since, blade = max(leftArc.blade, rightArc.blade), push = max(leftArc.push, rightArc.push) * (1.0 - blade);`}`;
}

export const printFragment = (side: boolean): string => `
#include <common>
${surface(side, false)}${opening(side)}
  float solid = max(max(black, blade), push);
  if (uGlassRain.x > 0.0) {
    Water water = waterAt(at, wiped, since);
    solid = max(solid, water.solid * (1.0 - water.streak));
  }
  if (solid < ${glsl(GLASS.solid)}) discard;
  gl_FragColor = vec4(0.0);
}`;

function fragment(panes: readonly Pane[], side: boolean): string {
  const { tall } = pane(side), { shade, dust, lamp, dash } = GLASS, { shine } = DROPS;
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
${surface(side, true)}${DROPS_GLSL}${SALT_GLSL}${opening(side)}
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
  float arcs = ${side ? '0.0' : `glassNoise(vec2(length(at - vec2(${glsl(WIPERS.pivots[0])}, ${glsl(WIPERS.low)})) * 230.0, 3.0)) * leftArc.inside + glassNoise(vec2(length(at - vec2(${glsl(WIPERS.pivots[1])}, ${glsl(WIPERS.low)})) * 230.0, 9.0)) * rightArc.inside`};
  float film = ${glsl(dust.least)} + 0.42 * glassNoise(at * vec2(7.0, 11.0)) + 0.24 * glassNoise(at * vec2(31.0, 23.0) + 5.0) + 0.3 * arcs * (1.0 - smoothstep(0.35, 0.9, fwidth(at.y) * 230.0)) + 0.35 * (1.0 - wiped) * smoothstep(0.2, 0.9, glassNoise(at * 4.0 + 17.0));
  film *= mix(1.0, ${glsl(WIPERS.clears.film)}, wiped * (1.0 - min(since * ${glsl(WIPERS.clears.rate)}, ${glsl(WIPERS.clears.share)})) * min(uGlassRain.x, 1.0));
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
  if (uGlassDry > 0.0) {
    float fine = max(0.5 * (fwidth(at.x) + fwidth(at.y)), 0.00001);
    float left = 1.0 - wiped * (1.0 - min(since * ${glsl(WIPERS.clears.rate)}, ${glsl(WIPERS.clears.share)}) * ${glsl(salt.wiped)});
    added += saltAt(at, fine) * left * uGlassDry * (sunlight * (${glsl(salt.still)} + ${glsl(salt.near)} * pow(max(sunward, 0.0), ${glsl(salt.wide)}) + ${glsl(salt.core)} * pow(max(sunward, 0.0), ${glsl(salt.tight)})) + uGlassSky * ${glsl(salt.sky)});
  }
  vec3 bounce = reflect(way, face);
  float fall = smoothstep(0.02, 0.12, -bounce.y);
  if (fall > 0.0) {
    vec3 dash = vPlace + bounce * ((${glsl(dash.height)} - vPlace.y) / min(bounce.y, -0.02));
    float deep = -dash.z, on = smoothstep(${glsl(dash.near[0])}, ${glsl(dash.near[1])}, deep) * (1.0 - smoothstep(${glsl(dash.far - 0.12)}, ${glsl(dash.far)}, deep)) * (1.0 - smoothstep(${glsl(dash.half - 0.08)}, ${glsl(dash.half)}, abs(dash.x - ${glsl(OPENINGS.middle)})));
    float seam = 1.0 - smoothstep(0.004, 0.011, abs(deep - ${glsl(dash.seam)})), slot = 1.0 - smoothstep(0.014, 0.022, abs(deep - ${glsl(dash.slot)}));
    float lit = cabinPanes(dash, sunWay, ${glsl(OPENINGS.soft.sun)}, vec3(1.0, 0.0, 0.0)).x * max(sunWay.y, 0.0) * RECIPROCAL_PI, mirrored = 0.04 + 0.96 * pow(max(1.0 - abs(dot(way, face)), 0.0), 5.0);
    added += (${vector(dash.colour)} * (1.0 - 0.8 * slot) * (0.85 + 0.3 * glassNoise(dash.xz * 60.0)) + 0.09 * seam) * (sunlight * lit + uGlassSky * 0.5) * (on * fall * mirrored * ${glsl(dash.gain)});
  }
  float wet = 0.0;
  if (uGlassRain.x > 0.0) {
    Water water = waterAt(at, wiped, since);
    if (water.solid > 0.0) {
      vec4 light = dropLight(water, way, glow * ${glsl(shine.glow)} + uGlassSky * ${glsl(shine.sky)});
      added += water.solid * light.rgb;
      wet = water.solid * light.a;
    }
  }
  vec3 metal = vec3(0.0);${side ? '' : `
  if (push > 0.0) {
    Wiper pushing = leftArc;
    if (rightArc.push > leftArc.push) pushing = rightArc;
    vec4 light = dropLight(Water(vec2(pushing.across * 0.6, 0.35), ${glsl(PUSH.up)}, min(abs(pushing.across), 1.0), push, pushing.key, 0.5, 1.0), way, glow * ${glsl(shine.glow)} + uGlassSky * ${glsl(shine.sky)});
    added = mix(added, light.rgb * ${glsl(PUSH.bright)}, push);
    wet = mix(wet, light.a, push);
  }
  if (blade > 0.0) metal = max(leftArc.sheen, rightArc.sheen) * (uGlassSky * ${glsl(SHEEN.sky)} + glow * ${glsl(SHEEN.glow)} + ${vector(shine.street.map((part) => part * SHEEN.street))} * uGlassRain.w);`}
  float hidden = max(black, blade), cover = 1.0 - (1.0 - hidden) * (1.0 - tint) * ${glsl(1 - GLASS.clear)} * (1.0 - wet);
  gl_FragColor = vec4(added * (1.0 - hidden) + ${glsl(band.black)} * hidden * (1.0 + 4.0 * uGlassSky) + metal * (1.0 - black), cover);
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
    uGlassWind: { value: 0 },
    uGlassDry: { value: 0 },
    uWiper: { value: new THREE.Vector3() },
  };
  private wind: number | null = null;
  private dried: number | null = null;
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
    const { uGlassSky, uGlassRain, uGlassWind, uGlassDry, uWiper } = this.uniforms, rain = clamp(weather.rain, 0, 1);
    const sunny = smoothstep(GLASS.sun[0], GLASS.sun[1], 1 - clamp(weather.night, 0, 1));
    this.dried = this.dried === null ? sunny : damp(this.dried, sunny, 1 / DROPS.sunned.seconds, dt);
    const night = clamp(weather.night, 0, 1) * (1 - this.dried);
    uGlassDry.value = this.dried;
    uGlassSky.value.set(...glassSky({ ...weather, night }));
    uGlassRain.value.x = soaked(rain);
    uGlassRain.value.y = dropFlow(uGlassRain.value.y, weather.speedKmh, dt);
    uGlassRain.value.z = dropTravel(uGlassRain.value.z, weather.speedKmh, dt);
    uGlassRain.value.w = night;
    this.wind = this.wind === null ? windAt(weather.speedKmh) : windGlides(this.wind, weather.speedKmh, dt);
    uGlassWind.value = this.wind;
    this.wipers.step(rain, dt);
    uWiper.value.set(this.wipers.share, this.wipers.pace, this.wipers.phase);
  }
}
