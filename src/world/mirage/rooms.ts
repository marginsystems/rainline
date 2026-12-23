import * as THREE from 'three';
import { fillLater } from '../../render/pictures.ts';
import { toneOf } from '../surface-tones.ts';
import { glslNumber } from './glsl.ts';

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

export const ROOM_GLSL = `uniform sampler2D tRooms;
float roomReach(float edge, float way){ return edge / (abs(way) < 0.0001 ? 0.0001 : way); }
vec3 roomSeen(vec3 from, vec3 way, vec3 size, float tile, float mirrored, float footprint){
  vec3 reach = vec3(roomReach(step(0.0, way.x) * size.x - from.x, way.x), roomReach(step(0.0, way.y) * size.y - from.y, way.y), size.z / max(way.z, 0.02));
  float hit = max(min(min(reach.x, reach.y), reach.z), 0.0);
  vec3 toward = normalize(from + way * hit - vec3(size.x * 0.5, size.y * ${glslNumber(ROOMS.eye)}, -${glslNumber(ROOMS.stand)}));
  vec2 dome = vec2(atan(toward.x, max(toward.z, 0.001)), asin(clamp(toward.y, -1.0, 1.0))) * ${glslNumber(TURN)} + 0.5;
  dome.x = mix(dome.x, 1.0 - dome.x, mirrored);
  dome = clamp(dome, ${glslNumber(ROOMS.pad)}, ${glslNumber(1 - ROOMS.pad)});
  vec2 place = vec2((mod(tile, ${glslNumber(ROOMS.across)}) + dome.x) / ${glslNumber(ROOMS.across)}, 1.0 - (floor(tile / ${glslNumber(ROOMS.across)}) + 1.0 - dome.y) / ${glslNumber(ROOMS.across)});
  float level = clamp(log2(max(footprint * float(textureSize(tRooms, 0).x) / ${glslNumber(ROOMS.across)} / max(size.x + size.z, 1.0), 1.0)), 0.0, 5.0);
  vec3 seen = textureLod(tRooms, place, level).rgb;
  float bright = dot(seen, vec3(0.2126, 0.7152, 0.0722));
  seen = mix(seen, vec3(1.0, 0.9, 0.76) * bright, ${glslNumber(ROOMS.calm)});
  return seen * (1.0 + ${glslNumber(ROOMS.lampGain)} * bright * bright);
}`;
