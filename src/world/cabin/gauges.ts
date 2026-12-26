import * as THREE from 'three';
import { gearFor } from '../../../sim/car.ts';
import { clamp, damp } from '../../../sim/math.ts';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import type { Craft } from '../../../sim/mirage/craft.ts';
import { buildTrack, locate } from '../../../sim/track.ts';
import { courseBranch, courseOutline } from '../../hud/course-map.ts';
import { stepSpring, UI_SPRINGS, type SpringState } from '../../ui-spring.ts';
import { speedIn, UNITS } from '../../units.ts';
import { COURSE_SCREEN, onScreen, screenMap } from './course-screen.ts';
import { DIAL_FACES, glyphSheet, glyphTexture, GLYPHS, needleAngle } from './dial-face.ts';
import { GAUGE_FACE, gaugeSheet } from './gauge-sheet.ts';
import { glsl, pair, vector } from './glsl.ts';
import type { Dress } from './light.ts';
import type { LampUniforms } from './trim.ts';

export const GAUGES = {
  rpm: { idle: 0.9, most: 8.5 },
  needleRate: 17,
  heat: { cold: 0.38, warm: 0.27, rate: 0.12 },
  kmhPerMetre: 3.6,
  onCourse: 40,
  digits: 3,
  face: { day: 0.05, night: 0.13, colour: [0.94, 0.94, 1.22], rough: 0.72 },
  paper: { tone: [0.62, 0.54, 0.44], down: 0.13, edge: [0.62, 1.08], dark: 0.3 },
  glass: { dome: 0.46, soft: 0.1, least: 0.07, bent: 4, most: 0.16 },
  screen: { day: 0.42, night: 0.3, rough: 0.16, veil: { least: 0.012, most: 0.04, across: [0.62, -0.78], edge: [-0.4, 0.5] } },
  figures: { day: 0.48, night: 0.42, colour: [1, 0.93, 0.8] },
  needle: { day: 0.12, night: 0.5 },
  speed: { at: [0, 0.02], size: [0.215, 0.35] },
  gear: { at: [0, -0.325], size: [0.105, 0.17] },
  unit: { at: [0, 0.315], size: [0.34, 0.085] },
  dot: { radius: 0.036, ring: 0.05, colour: [1, 0.17, 0.05], halo: 0.09 },
  lamps: { from: [0.6, 0.72, 0.83, 0.92], over: 0.035, day: 2.2, night: 0.8 },
} as const;

export interface GaugeState {
  readonly rpm: number;
  readonly speedKmh: number;
  readonly boost: number;
  readonly kind?: Craft['kind'];
}

export const gearGlyph = (gear: number, kind: Craft['kind']): number => (kind === 'car' ? gear + 1 : GLYPHS.digits + GLYPHS.signs.indexOf(kind));

export function speedDigits(speed: number): readonly [number, number, number, number] {
  const whole = clamp(Math.round(speed), 0, 999), text = String(whole);
  return [Number(text[0] ?? 0), Number(text[1] ?? 0), Number(text[2] ?? 0), text.length];
}

export const engineSpeed = (share: number): number => GAUGES.rpm.idle + clamp(share, 0, 1) * (GAUGES.rpm.most - GAUGES.rpm.idle);

export function shiftLamp(lamp: number, rpm: number): number {
  return clamp((rpm - (GAUGES.lamps.from[lamp] ?? 1)) / GAUGES.lamps.over, 0, 1);
}

export interface NeedleAngles {
  main: number;
  boost: number;
  heat: number;
}

const { digitShare, cellShare, labelShare } = glyphSheet(), sign = glsl(GLYPHS.digits - 0.5);

const DECLARE = `
uniform sampler2D uGlyphs;
uniform float uFigures;
uniform vec2 uBacklight;
uniform vec4 uSpeed;
uniform float uUnit;
uniform vec3 uGear;
uniform vec3 uDot;
float glyph(vec2 cell, float digit, vec2 across, vec2 down){
  if (cell.x <= 0.0 || cell.x >= 1.0 || cell.y <= 0.0 || cell.y >= 1.0) return 0.0;
  return textureGrad(uGlyphs, vec2((digit + cell.x) * ${glsl(cellShare)}, cell.y * ${glsl(digitShare)}), across, down).r;
}
float drawnFigure(vec2 off, float digit, vec2 size, vec2 slide, vec2 across, vec2 down){
  vec2 room = size * (digit > ${sign} ? ${glsl(GLYPHS.sign.grows)} : 1.0), scale = vec2(${glsl(cellShare)}, ${glsl(digitShare)});
  return glyph(off / room + 0.5 + slide, digit, across / room * scale, down / room * scale);
}`;

const DIAL = `
  vec2 spot = faceAt * 2.0 - 1.0, across = faceAcross * 2.0, down = faceDown * 2.0;
  vec2 size = ${vector(GAUGES.speed.size)}, scale = vec2(${glsl(cellShare)}, ${glsl(digitShare)});
  vec2 speedAt = (spot - ${vector(GAUGES.speed.at)}) / size + vec2(uSpeed.w * 0.5, 0.5);
  float place = floor(speedAt.x), figure = place < 0.5 ? uSpeed.x : place < 1.5 ? uSpeed.y : uSpeed.z;
  float shown = place >= 0.0 && place < uSpeed.w ? glyph(vec2(speedAt.x - place, speedAt.y), figure, across / size * scale, down / size * scale) : 0.0;
  vec2 gearSize = ${vector(GAUGES.gear.size)}, gearOff = spot - ${vector(GAUGES.gear.at)};
  shown += mix(drawnFigure(gearOff, uGear.x, gearSize, vec2(0.0), across, down), drawnFigure(gearOff, uGear.y, gearSize, vec2(0.0), across, down), uGear.z);
  vec2 unitSize = ${vector(GAUGES.unit.size)}, unitAt = (spot - ${vector(GAUGES.unit.at)}) / unitSize + 0.5, unitScale = vec2(${glsl(labelShare)}, ${glsl(1 - digitShare)});
  if (unitAt.x > 0.0 && unitAt.x < 1.0 && unitAt.y > 0.0 && unitAt.y < 1.0) {
    vec2 label = vec2(unitAt.x * unitScale.x, ${glsl(digitShare)} + unitAt.y * unitScale.y);
    shown += 0.7 * mix(textureGrad(uGlyphs, label, across / unitSize * unitScale, down / unitSize * unitScale).r, textureGrad(uGlyphs, label + vec2(unitScale.x, 0.0), across / unitSize * unitScale, down / unitSize * unitScale).r, uUnit);
  }
  totalEmissiveRadiance += ${vector(GAUGES.figures.colour)} * (min(shown, 1.0) * uFigures);`;

const [SCREEN_WIDE, SCREEN_TALL] = COURSE_SCREEN.size;
const GEAR_SIZE = [COURSE_SCREEN.gear.tall * (SCREEN_TALL / SCREEN_WIDE) * (GLYPHS.cell[0] / GLYPHS.cell[1]), COURSE_SCREEN.gear.tall] as const;

const { veil } = GAUGES.screen;

export const SCREEN = `
  vec3 veilWay = reflect(-cabinWay(normalize(vViewPosition)), cabinWay(normal));
  totalEmissiveRadiance += (cabinOutside(veilWay) + uCabinSky[ 2 ]) * mix(${pair([veil.least, veil.most])}, smoothstep(${pair(veil.edge)}, dot(faceAt, ${vector(veil.across)})));
  vec2 size = ${vector(GEAR_SIZE)}, square = vec2(${glsl(SCREEN_WIDE / SCREEN_TALL)}, 1.0), gearOff = faceAt - ${vector(COURSE_SCREEN.gear.at)};
  float shown = drawnFigure(gearOff, uGear.x, size, vec2(0.0, uGear.z * 0.35), faceAcross, faceDown) * (1.0 - uGear.z) + drawnFigure(gearOff, uGear.y, size, vec2(0.0, (uGear.z - 1.0) * 0.35), faceAcross, faceDown) * uGear.z;
  totalEmissiveRadiance += ${vector(GAUGES.figures.colour)} * (min(shown, 1.0) * uFigures);
  float far = length((faceAt - uDot.xy) * square), edge = max(max(length(faceAcross * square), length(faceDown * square)), 0.0001);
  float ring = 1.0 - smoothstep(${glsl(GAUGES.dot.ring)} - edge, ${glsl(GAUGES.dot.ring)} + edge, far), core = 1.0 - smoothstep(${glsl(GAUGES.dot.radius)} - edge, ${glsl(GAUGES.dot.radius)} + edge, far);
  float halo = exp(-far * far / ${glsl(GAUGES.dot.halo ** 2)}) * 0.22;
  totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(uFigures), ring * uDot.z);
  totalEmissiveRadiance = mix(totalEmissiveRadiance, ${vector(GAUGES.dot.colour)} * uFigures, core * uDot.z) + ${vector(GAUGES.dot.colour)} * (halo * uFigures * uDot.z * (1.0 - ring));`;

const { paper, glass } = GAUGES;

export const GLASS = `
  vec2 rimAt = (onMain ? faceAt : fract(vMapUv * vec2(4.0, 2.0))) * 2.0 - 1.0;
  float recess = mix(1.0, ${glsl(paper.dark)}, smoothstep(${pair(paper.edge)}, length(rimAt - vec2(0.0, ${glsl(paper.down)}))));
  diffuseColor.rgb *= ${vector(paper.tone)} * recess;
  vec3 glassEye = cabinWay(normalize(vViewPosition)), glassOut = cabinWay(normal);
  vec3 glassTurned = normalize(glassOut + (vec3(rimAt.x, 0.0, 0.0) - cross(glassOut, vec3(1.0, 0.0, 0.0)) * rimAt.y) * ${glsl(glass.dome)}), glassWay = reflect(-glassEye, glassTurned);
  vec3 glassOpen = cabinPanes(vCabinPlace, glassWay, ${glsl(glass.soft)}, vec3(1.0));
  if (glassOpen.x > 0.0) glassOpen.x *= cabinDash(vCabinPlace, glassWay, ${glsl(glass.soft)});
  vec3 shine = cabinOutside(glassWay) * min(glassOpen.x + glassOpen.y + glassOpen.z, 1.0) + uCabinSky[ 0 ] * glassOpen.x + uCabinSky[ 1 ] * glassOpen.y + uCabinSky[ 2 ] * glassOpen.z;
  shine *= ${glsl(glass.least)} + ${glsl(1 - glass.least)} * pow(max(1.0 - max(dot(glassEye, glassTurned), 0.0), 0.0), ${glsl(glass.bent)});
  totalEmissiveRadiance += shine / (1.0 + max3(shine) / ${glsl(glass.most)});`;

const SURFACE = `
if (!onScreen) {${GLASS}
}
totalEmissiveRadiance += diffuseColor.rgb * (onScreen ? vec3(uBacklight.y) : ${vector(GAUGES.face.colour)} * uBacklight.x);
if (onMain) {${DIAL}
}
if (onScreen) {${SCREEN}
}`;

export const NO_GEAR = `
if (onScreen && all(lessThan(abs(faceAt - ${vector([COURSE_SCREEN.gear.at[0], COURSE_SCREEN.label.gear])}), ${vector(COURSE_SCREEN.label.room)}))) diffuseColor.rgb = mix(diffuseColor.rgb, ${vector(new THREE.Color(COURSE_SCREEN.back[0]).toArray())}, mix(step(${sign}, uGear.x), step(${sign}, uGear.y), uGear.z));`;

const SWAPS = {
  '#include <map_fragment>': `${GAUGE_FACE}${NO_GEAR}`,
  '#include <roughnessmap_fragment>': `float roughnessFactor = onScreen ? ${glsl(GAUGES.screen.rough)} : ${glsl(GAUGES.face.rough)};`,
} as const;

export class Gauges {
  readonly angles: NeedleAngles = { main: needleAngle(GAUGES.rpm.idle, DIAL_FACES.main.most), boost: needleAngle(0, 1), heat: needleAngle(GAUGES.heat.cold, 1) };
  gear = 0;
  private glyph = 1;
  private readonly track = buildTrack(MIRAGE_COAST);
  private readonly map = screenMap(courseOutline(this.track.samples), courseBranch(this.track).outline);
  private readonly fade: SpringState = { x: 1, v: 0 };
  private readonly unit: SpringState = { x: UNITS.current === 'mph' ? 0 : 1, v: 0 };
  private readonly dotShown: SpringState = { x: 0, v: 0 };
  private hint: number | null = null;
  private heat: number = GAUGES.heat.cold;
  readonly sheet = gaugeSheet(this.map);
  readonly glyphs = glyphTexture();
  readonly material = new THREE.MeshStandardMaterial({ name: 'Gauges', map: this.sheet, fog: false });
  readonly lamps: LampUniforms = { uLamps: { value: new THREE.Vector4() }, uGlow: { value: new THREE.Vector2() } };
  private readonly uniforms = {
    uGlyphs: { value: this.glyphs },
    uSpeed: { value: new THREE.Vector4(0, 0, 0, 1) },
    uUnit: { value: 0 },
    uGear: { value: new THREE.Vector3(1, 1, 1) },
    uDot: { value: new THREE.Vector3() },
    uFigures: { value: 0 },
    uBacklight: { value: new THREE.Vector2() },
  };
  readonly dress: Dress = { key: 'gauges', declare: DECLARE, swaps: SWAPS, surface: SURFACE, uniforms: this.uniforms };

  update({ rpm, speedKmh, boost, kind = 'car' }: GaugeState, dt: number): boolean {
    const { uSpeed, uUnit, uGear } = this.uniforms, { angles } = this, gear = gearFor(speedKmh / GAUGES.kmhPerMetre, this.gear), glyph = gearGlyph(gear, kind), shifted = gear !== this.gear;
    angles.main = damp(angles.main, needleAngle(engineSpeed(rpm), DIAL_FACES.main.most), GAUGES.needleRate, dt);
    angles.boost = damp(angles.boost, needleAngle(boost, 1), GAUGES.needleRate, dt);
    this.heat = damp(this.heat, GAUGES.heat.cold + GAUGES.heat.warm * clamp(rpm, 0, 1), GAUGES.heat.rate, dt);
    angles.heat = needleAngle(this.heat, 1);
    this.gear = gear;
    if (glyph !== this.glyph) {
      uGear.value.set(this.glyph, glyph, 0);
      this.glyph = glyph;
      this.fade.x = this.fade.v = 0;
    }
    stepSpring(this.fade, 1, UI_SPRINGS.snappy, dt);
    uGear.value.z = clamp(this.fade.x, 0, 1);
    stepSpring(this.unit, UNITS.current === 'mph' ? 0 : 1, UI_SPRINGS.snappy, dt);
    uUnit.value = clamp(this.unit.x, 0, 1);
    uSpeed.value.set(...speedDigits(speedIn(UNITS.current, speedKmh)));
    this.lamps.uLamps.value.set(shiftLamp(0, rpm), shiftLamp(1, rpm), shiftLamp(2, rpm), shiftLamp(3, rpm));
    return shifted;
  }

  follow(x: number, z: number, dt: number, known: number | null = null): number | null {
    const station = known ?? this.near(x, z), { uDot } = this.uniforms;
    stepSpring(this.dotShown, station === null ? 0 : 1, UI_SPRINGS.smooth, dt);
    if (station !== null) {
      const spot = onScreen(this.map, { x, z });
      uDot.value.set(spot.x, spot.y, 0);
    }
    uDot.value.z = clamp(this.dotShown.x, 0, 1);
    return station;
  }

  private near(x: number, z: number): number | null {
    const { onCourse } = GAUGES;
    let found = locate(this.track, x, z, this.hint);
    if (Math.abs(found.lateral) > onCourse) found = locate(this.track, x, z, null);
    const here = Math.abs(found.lateral) <= onCourse;
    this.hint = here ? found.index : null;
    return here ? found.progress : null;
  }

  setNight(night: number): void {
    const at = ({ day, night: dark }: { readonly day: number; readonly night: number }): number => day + (dark - day) * night;
    this.uniforms.uBacklight.value.set(at(GAUGES.face), at(GAUGES.screen));
    this.uniforms.uFigures.value = at(GAUGES.figures);
    this.lamps.uGlow.value.set(at(GAUGES.lamps), at(GAUGES.needle));
  }
}
