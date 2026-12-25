import { glslNumber } from '../world/mirage/glsl.ts';
import { OWN_CAR, OWN_FIRE } from './pixel-motion.ts';

export const RIM = { reach: 2, spread: 0.85, inward: 1.5, own: [0.55, 0.85], oneWay: 0.35 } as const;

const ACROSS = RIM.reach * 2 + 1, FIRE_BELOW = (OWN_CAR + OWN_FIRE) / 2;

export const RIM_GLSL = `struct Rim { float share; float depth; vec3 car; };
bool carAt(ivec2 at){ float mark = texelFetch(uMotion, at, 0).x; return mark < 0.0 && mark > ${glslNumber(FIRE_BELOW)}; }
float brightness(vec3 light){ return dot(light, vec3(0.2126, 0.7152, 0.0722)); }
Rim rimAt(vec2 uv, vec3 colour, bool inside, float depth){
  Rim rim = Rim(inside ? 1.0 : 0.0, depth, colour);
  vec2 exact = uv * uScreenSize - 0.5;
  ivec2 last = ivec2(uScreenSize) - 1, spot = clamp(ivec2(floor(exact + 0.5)), ivec2(0), last);
  bool mixed = false;
  for(int i = 0; i < 4; i++) mixed = mixed || carAt(clamp(spot + (ivec2(i % 2, i / 2) * 2 - 1) * ${RIM.reach}, ivec2(0), last)) != inside;
  if(!mixed) return rim;
  vec4 front = vec4(0.0);
  vec2 inward = vec2(0.0);
  float back = 0.0, nearest = ${glslNumber(ACROSS * ACROSS)};
  for(int i = 0; i < ${ACROSS * ACROSS}; i++){
    ivec2 aside = ivec2(i % ${ACROSS}, i / ${ACROSS}) - ${RIM.reach}, at = clamp(spot + aside, ivec2(0), last);
    vec2 away = vec2(spot + aside) - exact;
    float apart = dot(away, away), weight = exp(-apart * ${glslNumber(0.5 / (RIM.spread * RIM.spread))});
    float mark = texelFetch(uMotion, at, 0).x;
    if(mark < ${glslNumber(FIRE_BELOW)}) continue;
    if(mark < 0.0){
      front += vec4(lensTexel(at), 1.0) * weight;
      inward += away * weight;
    } else {
      back += weight;
      inward -= away * weight;
      if(inside && apart < nearest) rim.depth = texelFetch(uHeatDepth, at, 0).x;
      nearest = min(nearest, apart);
    }
  }
  if(front.a <= 0.0 || back <= 0.0) return rim;
  rim.share = front.a / (front.a + back);
  float way = length(inward) / (front.a + back);
  ivec2 deeper = clamp(ivec2(floor(exact + inward / max(length(inward), 0.0001) * ${glslNumber(RIM.inward)} + 0.5)), ivec2(0), last);
  vec3 clean = way > ${glslNumber(RIM.oneWay)} && carAt(deeper) ? lensTexel(deeper) : front.rgb / front.a;
  rim.car = mix(clean, colour, inside ? smoothstep(${RIM.own.map(glslNumber).join(', ')}, rim.share) : 0.0);
  return rim;
}
vec3 overRim(Rim rim, vec3 colour, vec3 blurred, bool inside, float streaks){
  if(rim.share <= 0.0) return blurred;
  float front = rim.share / (1.0 + brightness(rim.car)), back = (1.0 - rim.share) / (1.0 + brightness(blurred));
  return mix(inside ? colour : blurred, (rim.car * front + blurred * back) / (front + back), streaks);
}`;
