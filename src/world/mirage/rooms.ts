import * as THREE from 'three';
import { fillLater } from '../../render/pictures.ts';
import { toneOf } from '../surface-tones.ts';
import { glslNumber, glslVector } from './glsl.ts';

export const ROOMS = {
  file: 'mirage/city/rooms.webp',
  across: 4,
  pad: 0.012,
  eye: 0.44,
  stand: 0.7,
  lampGain: 1.5,
  calm: 0.55,
  office: [14, 15],
  home: [9, 10, 11, 12, 13],
  shade: { floor: 0.52, ceiling: 1.22 },
  walk: {
    share: 0.42, speed: [1.08, 1.53], pause: [1.8, 5.1], margin: 0.65, behind: [0.33, 0.68], tall: [1.59, 1.86],
    stride: 1.38, bob: 0.025, head: 0.115, round: 0.84, lean: 0.045, shoulder: 0.18, hip: 0.89, swing: 0.23, reach: 0.29, limb: 0.077,
    soft: 0.024, melts: [0.052, 0.145], dark: 0.85, cloth: 0.45,
  },
  lamp: { hung: 0.6, drop: 0.62, stands: 1.35, deep: 0.46, reach: 1.5, least: 0.16, most: 2.7, wide: 0.02, blur: 0.4, glow: 2.4 },
  ceiling: { from: [0.975, 0.998], plain: 0.2, lamp: 1.5, colour: [1, 0.96, 0.88], every: [2.4, 1.9], half: [0.6, 0.16], soft: 0.015, melts: [0.22, 0.85], dimsBehind: 0.4, stretch: 12 },
} as const;

export function roomSheet(): THREE.Texture {
  const texture = new THREE.Texture();
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  fillLater(texture, ROOMS.file, toneOf(ROOMS.file));
  return texture;
}

const TURN = 0.31830989;
const { ceiling: CEILING, shade: SHADE, lamp: LAMP, walk: WALK } = ROOMS;
export const lampCover = CEILING.half.map((half, axis) => half * 2 / (CEILING.every[axis] ?? 1));

export const ROOM_GLSL = `uniform sampler2D tRooms;
float roomShadow(vec2 from, vec3 way, float width, float footprint, float who, float seconds){
  if (who >= ${glslNumber(WALK.share)}) return 0.0;
  float depth = mix(${WALK.behind.map(glslNumber).join(', ')}, fract(who * 47.0));
  vec2 at = from + way.xy / max(way.z, 0.02) * depth;
  if (at.x < 0.0 || at.x > width || at.y < 0.0 || at.y > ${glslNumber(WALK.tall[1] + (WALK.melts[1] + WALK.soft) / WALK.round)}) return 0.0;
  float speed = mix(${WALK.speed.map(glslNumber).join(', ')}, fract(who * 13.0)), margin = ${glslNumber(WALK.margin)};
  float crossing = (width + 2.0 * margin) / speed, duration = crossing + mix(${WALK.pause.map(glslNumber).join(', ')}, fract(who * 29.0));
  float phase = fract(seconds / (duration * 2.0) + who * 73.0) * 2.0, elapsed = fract(phase) * duration;
  if (elapsed >= crossing) return 0.0;
  float walked = elapsed * speed, x = mix(at.x, width - at.x, step(1.0, phase)) + margin - walked;
  if (abs(x) > margin) return 0.0;
  float stepWave = abs(sin(walked * ${glslNumber(2 * Math.PI / WALK.stride)})), height = mix(${WALK.tall.map(glslNumber).join(', ')}, fract(who * 37.0)) - ${glslNumber(WALK.bob)} * stepWave * stepWave;
  float hip = ${glslNumber(WALK.hip)}, shoulder = height - ${glslNumber(WALK.shoulder + WALK.head * 2)}, nearest = clamp(at.y, hip, shoulder);
  float head = length(vec2(x - ${glslNumber(WALK.lean)}, (at.y - height) * ${glslNumber(WALK.round)} + ${glslNumber(WALK.head)})) - ${glslNumber(WALK.head)};
  float torso = length(vec2(x, at.y - nearest)) - ${glslNumber(WALK.shoulder)};
  float legs = length(vec2(abs(x) - stepWave * ${glslNumber(WALK.reach)} * max(1.0 - at.y / hip, 0.0), max(at.y - hip, 0.0)));
  float arms = length(vec2(abs(x) - stepWave * ${glslNumber(WALK.swing)} * (1.0 - smoothstep(hip, shoulder, at.y)), at.y - nearest));
  float limbs = min(legs, arms) - ${glslNumber(WALK.limb)};
  float edge = footprint + ${glslNumber(WALK.soft)}, shade = 1.0 - smoothstep(-edge, edge, min(head, min(torso, limbs)));
  return ${glslNumber(WALK.dark)} * shade * smoothstep(0.0, edge, min(at.y, min(at.x, width - at.x))) * (1.0 - smoothstep(${WALK.melts.map(glslNumber).join(', ')}, footprint));
}
vec3 officeCeiling(vec2 spot, float behind, vec2 footprint){
  vec2 every = ${glslVector(CEILING.every)}, tube = ${glslVector(CEILING.half)}, away = abs(fract(spot / every) - 0.5) * every, blur = footprint + ${glslNumber(CEILING.soft)};
  vec2 lamp = mix(1.0 - smoothstep(tube - blur, tube + blur, away), ${glslVector(lampCover)}, smoothstep(vec2(${glslNumber(CEILING.melts[0])}), vec2(${glslNumber(CEILING.melts[1])}), blur / every));
  return ${glslVector(CEILING.colour)} * (${glslNumber(CEILING.plain)} + ${glslNumber(CEILING.lamp)} * lamp.x * lamp.y) * (1.0 - ${glslNumber(CEILING.dimsBehind)} * behind);
}
float roomReach(float edge, float way){ return edge / (abs(way) < 0.0001 ? 0.0001 : way); }
vec2 homeLamp(vec3 from, vec3 way, float hit, vec3 spot, vec3 size, vec2 stand, float footprint){
  vec3 lamp = vec3(size.x * stand.x, stand.y < ${glslNumber(LAMP.hung)} ? size.y - ${glslNumber(LAMP.drop)} : ${glslNumber(LAMP.stands)}, size.z * ${glslNumber(LAMP.deep)}), lies = spot - lamp, off = lamp - from;
  vec3 miss = off - way * clamp(dot(off, way), 0.0, hit);
  float wide = ${glslNumber(LAMP.wide)} + footprint * footprint * ${glslNumber(LAMP.blur)};
  return vec2(mix(${glslNumber(LAMP.least)}, ${glslNumber(LAMP.most)}, ${glslNumber(LAMP.reach)} / (${glslNumber(LAMP.reach)} + dot(lies, lies))), exp(-dot(miss, miss) / wide) * ${glslNumber(LAMP.wide)} / wide);
}
vec3 roomSeen(vec3 from, vec3 way, vec3 size, float tile, float mirrored, float footprint, vec2 stand){
  vec3 reach = vec3(roomReach(step(0.0, way.x) * size.x - from.x, way.x), roomReach(step(0.0, way.y) * size.y - from.y, way.y), size.z / max(way.z, 0.02));
  float hit = max(min(min(reach.x, reach.y), reach.z), 0.0);
  vec3 spot = from + way * hit;
  vec3 toward = normalize(spot - vec3(size.x * 0.5, size.y * ${glslNumber(ROOMS.eye)}, -${glslNumber(ROOMS.stand)}));
  vec2 dome = vec2(atan(toward.x, max(toward.z, 0.001)), asin(clamp(toward.y, -1.0, 1.0))) * ${glslNumber(TURN)} + 0.5;
  dome.x = mix(dome.x, 1.0 - dome.x, mirrored);
  dome = clamp(dome, ${glslNumber(ROOMS.pad)}, ${glslNumber(1 - ROOMS.pad)});
  vec2 place = vec2((mod(tile, ${glslNumber(ROOMS.across)}) + dome.x) / ${glslNumber(ROOMS.across)}, 1.0 - (floor(tile / ${glslNumber(ROOMS.across)}) + 1.0 - dome.y) / ${glslNumber(ROOMS.across)});
  float level = clamp(log2(max(footprint * float(textureSize(tRooms, 0).x) / ${glslNumber(ROOMS.across)} / max(size.x + size.z, 1.0), 1.0)), 0.0, 5.0);
  vec3 seen = textureLod(tRooms, place, level).rgb;
  float bright = dot(seen, vec3(0.2126, 0.7152, 0.0722));
  seen = mix(seen, vec3(1.0, 0.9, 0.76) * bright, ${glslNumber(ROOMS.calm)});
  float high = clamp(spot.y / size.y, 0.0, 1.0);
  seen *= (1.0 + ${glslNumber(ROOMS.lampGain)} * bright * bright) * mix(${glslNumber(SHADE.floor)}, ${glslNumber(SHADE.ceiling)}, high);
  if (tile < ${glslNumber(ROOMS.home[0] - 0.5)}) return seen;
  if (tile < ${glslNumber(ROOMS.office[0] - 0.5)}) {
    vec2 lamp = homeLamp(from, way, hit, spot, size, stand, footprint);
    return seen * lamp.x + ${glslNumber(LAMP.glow)} * lamp.y;
  }
  return mix(seen, officeCeiling(spot.xz, spot.z / size.z, footprint * vec2(1.0, clamp(way.z / max(way.y, 0.05), 1.0, ${glslNumber(CEILING.stretch)}))), smoothstep(${CEILING.from.map(glslNumber).join(', ')}, high));
}`;
