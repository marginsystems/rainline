import * as THREE from 'three';
import { POINT_SCALE } from '../../render/point-size.ts';
import { surfaceMaps, surfaceUrl, tiledTexture } from '../surfaces.ts';
import { meanGlow, STYLE_NAMES, STYLES, styleList } from './facade-styles.ts';
import { finish, type FinishOptions, type MirageUniforms } from './finish.ts';
import { glslList, glslNumber, glslVector, glslVectors } from './glsl.ts';
import { ROOM_GLSL, ROOMS, roomSheet } from './rooms.ts';
import { SHOPS } from './shop-list.ts';

export const FACADE = {
  shopStyle: 10,
  nearTag: 0.4,
  shopBay: 5.2,
  shopHeight: 4.6,
  shopDepth: 7.5,
  shopGlass: { riser: 0.52, head: 3.32, bar: 2.62, edge: 0.42, door: [0.7, 1.75], doorRecess: 1.15, recess: 0.12 },
  roomDepth: { home: 4.4, office: 8 },
  frame: 0.055,
  mullion: 0.03,
  homeGain: 1.75,
  nearShare: 0.85,
  officeGain: 1.25,
  shopGain: 0.82,
  roomMean: 0.3,
  shopMean: 0.16,
  warm: [[1, 0.62, 0.36], [1, 0.78, 0.55], [1, 0.92, 0.79]],
  neutral: [[1, 0.8, 0.58], [1, 0.93, 0.82], [0.86, 0.95, 1]],
  screen: { share: 0.06, tint: [0.42, 0.62, 1], level: 0.5 },
  strong: { share: 0.12, gain: 2.1 },
  lean: 0.62,
  glass: [0.01, 0.012, 0.014],
  glassRough: 0.1,
  mirror: { horizon: [0.105, 0.078, 0.05], sky: [0.01, 0.0125, 0.017], spark: [0.55, 0.42, 0.27], base: 0.09, tilt: 0.035 },
  paint: 1.9,
  calm: 0.72,
  wash: [0.33, 0.27, 0.2],
  shutter: { slat: 0.095, colour: [0.15, 0.155, 0.15] },
} as const;

const VERTEX = {
  declare: 'attribute vec4 aTag;\nvarying vec4 vTag;\nvarying vec2 vFacade;\nvarying vec3 vFace;',
  body: 'vTag = aTag;\nvFacade = uv;\nvFace = normal;',
} as const;

const { shopGlass, mirror, shutter } = FACADE;

const DECLARE = `uniform sampler2D tBrick;
uniform float uPointScale;
varying vec4 vTag;
varying vec2 vFacade;
varying vec3 vFace;
${ROOM_GLSL}
${glslList('BAY', styleList((style) => style.bay))}
${glslList('STOREY', styleList((style) => style.storey))}
${glslList('JAMB', styleList((style) => style.jamb))}
${glslList('SILL', styleList((style) => style.sill))}
${glslList('HEAD', styleList((style) => style.head))}
${glslList('RECESS', styleList((style) => style.recess))}
${glslList('SHARE', styleList((style) => style.share))}
${glslList('PANES', styleList((style) => style.panes))}
${glslList('TRANSOM', styleList((style) => style.transom))}
${glslList('OFFICE', styleList((style) => (style.office ? 1 : 0)))}
${glslList('BRICK', styleList((style) => style.brick))}
${glslList('SPANDREL', styleList((style) => style.spandrel))}
${glslList('MEAN', styleList((style) => meanGlow(style, FACADE.roomMean)))}
${glslVectors('FRAME', STYLE_NAMES.map((name) => STYLES[name].frame))}
${glslVectors('WARM', FACADE.warm)}
${glslVectors('NEUTRAL', FACADE.neutral)}
${glslList('SHOPROOM', SHOPS.map((shop) => shop.room))}
float facadeHash(vec2 p){ return fract(sin(dot(p, vec2(41.31, 289.17))) * 15731.743); }
float inBox(vec2 p, vec2 low, vec2 high, vec2 soft){
  vec2 a = smoothstep(low - soft, low + soft, p) * (1.0 - smoothstep(high - soft, high + soft, p));
  return a.x * a.y;
}
vec3 cityMirror(vec3 ray, vec3 face, vec2 pane, float crisp){
  vec3 leaned = normalize(face + (vec3(facadeHash(pane + 2.7), facadeHash(pane + 8.1), facadeHash(pane + 5.3)) - 0.5) * ${glslNumber(mirror.tilt)});
  vec3 way = reflect(ray, leaned);
  float facing = clamp(dot(-ray, leaned), 0.0, 1.0), grazing = 1.0 - facing, share = ${glslNumber(mirror.base)} + (1.0 - ${glslNumber(mirror.base)}) * grazing * grazing * grazing * grazing;
  vec3 seen = mix(${glslVector(mirror.horizon)}, ${glslVector(mirror.sky)}, smoothstep(-0.02, 0.42, way.y));
  vec2 far = vec2(atan(way.x, way.z) * 34.0, way.y * 46.0), home = floor(far), spot = abs(fract(far) - 0.5);
  float block = step(way.y, 0.05 + 0.42 * facadeHash(vec2(floor(far.x / 5.0), 3.0)));
  seen = mix(seen, seen * 0.45, block);
  seen += ${glslVector(mirror.spark)} * step(0.86, facadeHash(home)) * block * step(-0.02, way.y) * smoothstep(0.42, 0.24, max(spot.x, spot.y)) * crisp;
  return seen * share;
}`;

const FRAGMENT = `vec3 wallGrain = texture2D(map, vMapUv).rgb, wallCalm = texture2D(map, vMapUv, 7.0).rgb;
diffuseColor.rgb *= mix(vec3(1.0), wallCalm / max(wallGrain, vec3(0.05)), ${glslNumber(FACADE.calm)});
if (abs(vFace.y) < 0.5 && vFacade.y >= vTag.w) {
  float seed = vTag.x;
  bool shop = vTag.y > ${glslNumber(FACADE.shopStyle - 0.5)};
  int style = shop ? 0 : int(vTag.y + 0.5);
  vec3 face = normalize(vFace), along = vec3(face.z, 0.0, -face.x), ray = normalize(vMirage - cameraPosition);
  vec3 way = vec3(-dot(ray, along), ray.y, max(-dot(ray, face), 0.02));
  vec2 size = shop ? vec2(${glslNumber(FACADE.shopBay)}, ${glslNumber(FACADE.shopHeight)}) : vec2(BAY[style], STOREY[style]);
  vec2 grid = vFacade / size, cell = floor(grid), inside = fract(grid), at = inside * size;
  vec2 soft = max(fwidth(vFacade) * 0.75 * uPointScale, vec2(0.0004));
  float footprint = max(soft.x, soft.y) * 1.4, crisp = 1.0 - smoothstep(0.3, 0.95, max(soft.x / size.x, soft.y / size.y) * 1.33);
  vec2 low = shop ? vec2(${glslNumber(shopGlass.edge)}, ${glslNumber(shopGlass.riser)}) : vec2(JAMB[style], SILL[style]) * size;
  vec2 high = shop ? vec2(size.x - ${glslNumber(shopGlass.edge)}, ${glslNumber(shopGlass.head)}) : vec2(1.0 - JAMB[style], HEAD[style]) * size;
  float recess = shop ? ${glslNumber(shopGlass.recess)} : RECESS[style], door = 0.0, shut = 0.0, blank = 0.0;
  if (shop) {
    shut = step(fract(seed * 13.7), 0.13);
    float turned = step(0.5, fract(seed * 5.3)), doorLow = mix(${glslNumber(shopGlass.door[0])}, size.x - ${glslNumber(shopGlass.door[1])}, turned), doorHigh = doorLow + ${glslNumber(shopGlass.door[1] - shopGlass.door[0])};
    door = step(doorLow, at.x) * step(at.x, doorHigh) * (1.0 - shut);
    if (door > 0.5) { low = vec2(doorLow, 0.0); high.x = doorHigh; recess = ${glslNumber(shopGlass.doorRecess)}; }
    else if (shut < 0.5) { if (turned > 0.5) high.x = doorLow - 0.14; else low.x = doorHigh + 0.14; }
    if (shut > 0.5) low.y = 0.0;
  }
  if (!shop && style == 6) blank = step(0.36, facadeHash(vec2(cell.x, seed * 77.0)));
  float open = inBox(at, low, high, soft) * (1.0 - blank);
  vec2 deep = at + way.xy / way.z * recess;
  float clear = inBox(deep, low, high, soft * (1.0 + recess)) * open;
  float reveal = open - clear;
  vec2 pane = clamp((deep - low) / max(high - low, vec2(0.01)), 0.0, 1.0), wide = high - low, edge = min(pane, 1.0 - pane) * wide;
  float frameWide = ${glslNumber(FACADE.frame)};
  float bars = 1.0 - smoothstep(frameWide - soft.x, frameWide + soft.x, min(edge.x, edge.y));
  float count = shop ? (door > 0.5 ? 1.0 : 2.0) : PANES[style], split = (0.5 - abs(fract(pane.x * count) - 0.5)) * wide.x / count;
  bars = max(bars, 1.0 - smoothstep(${glslNumber(FACADE.mullion)} - soft.x, ${glslNumber(FACADE.mullion)} + soft.x, split));
  float transom = shop ? (${glslNumber(shopGlass.bar)} - low.y) / wide.y : TRANSOM[style];
  if (transom > 0.0) bars = max(bars, 1.0 - smoothstep(${glslNumber(FACADE.mullion)} - soft.y, ${glslNumber(FACADE.mullion)} + soft.y, abs(pane.y - transom) * wide.y));

  float brick = shop ? 0.0 : BRICK[style] * step(0.2, BRICK[style] + fract(seed * 3.1) - 0.5);
  if (brick > 0.5) diffuseColor.rgb = mix(texture2D(tBrick, vFacade / 2.4).rgb * vec3(1.0, 0.82, 0.72), diffuseColor.rgb, 0.12);
  float streak = texture2D(map, vec2(vFacade.x * 0.31 + seed, vFacade.y * 0.021)).g, cloud = texture2D(map, vFacade * 0.043 + seed).g;
  diffuseColor.rgb *= 0.62 + 0.5 * cloud;
  diffuseColor.rgb *= mix(1.0, 0.58, smoothstep(0.42, 0.7, streak) * (1.0 - smoothstep(low.y - 1.5, low.y, at.y) * 0.4));
  float panel = shop ? 0.0 : SPANDREL[style] * inBox(at, vec2(low.x, 0.0), vec2(high.x, size.y), soft) * (1.0 - open);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.032, 0.034) * (0.7 + 0.6 * facadeHash(cell + 1.9)), panel * crisp);

  float lit = 0.0, level = 1.0, office = shop ? 0.0 : OFFICE[style], blind = 0.0, tile = 0.0, cellWho = facadeHash(cell + seed * 53.0);
  vec3 tint = NEUTRAL[1], roomSize = vec3(size, ${glslNumber(FACADE.roomDepth.home)}), from = vec3(deep, 0.0), cloth = vec3(0.0);
  if (shop) {
    int which = int(vTag.y - ${glslNumber(FACADE.shopStyle - 0.5)});
    lit = 1.0 - shut;
    tile = SHOPROOM[which];
    tint = mix(WARM[2], NEUTRAL[1], fract(seed * 7.9));
    level = 0.75 + 0.5 * fract(seed * 11.3);
    roomSize = vec3(size.x, 3.5, ${glslNumber(FACADE.shopDepth)});
  } else if (office > 0.5) {
    float run = 3.0 + floor(facadeHash(vec2(cell.y, seed * 31.0)) * 6.0), team = floor((cell.x + floor(seed * 9.0)) / run), teamWho = facadeHash(vec2(team, cell.y) + seed * 91.0);
    lit = max(step(teamWho, SHARE[style] * 0.94), step(0.965, facadeHash(vec2(cell.y, seed * 17.0)))) * step(cellWho, 0.93);
    float effort = facadeHash(vec2(team, cell.y) * 3.1 + 7.0);
    level = (0.26 + 1.35 * effort * effort) * (0.8 + 0.4 * facadeHash(cell * 5.9 + 2.0)) * mix(1.0, ${glslNumber(FACADE.strong.gain)}, step(1.0 - ${glslNumber(FACADE.strong.share)}, facadeHash(vec2(team, cell.y) + 29.0)));
    tint = NEUTRAL[int((facadeHash(vec2(team, cell.y) + 4.0) < ${glslNumber(FACADE.lean)} ? fract(seed * 23.1) : facadeHash(vec2(team, cell.y) + 13.0)) * 2.99)];
    float joined = size.x < 2.0 ? 3.0 : 2.0;
    roomSize = vec3(size.x * joined, size.y, ${glslNumber(FACADE.roomDepth.office)});
    from.x += mod(cell.x, joined) * size.x;
    tile = ${glslNumber(ROOMS.office[0])} + step(0.35, teamWho / max(SHARE[style], 0.01));
    blind = step(0.55, facadeHash(cell * 3.7 + seed)) * step(1.0 - 0.75 * facadeHash(cell + 19.0), pane.y);
    cloth = tint * 0.3;
  } else {
    float family = floor(cell.x / 2.0), familyWho = facadeHash(vec2(family, cell.y) + seed * 47.0), draw = facadeHash(cell * 3.7 + seed);
    lit = step(familyWho, SHARE[style] * 1.25 * (1.0 + ${glslNumber(FACADE.nearShare)} * step(${glslNumber(FACADE.nearTag / 2)}, vTag.z))) * step(cellWho, 0.8);
    float dim = facadeHash(cell * 2.3 + 7.0);
    level = 0.2 + 1.6 * dim * dim * dim;
    tint = WARM[int(facadeHash(cell * 1.7 + seed * 17.0) * 2.99)];
    if (facadeHash(cell + 37.0) < ${glslNumber(FACADE.screen.share)}) { tint = ${glslVector(FACADE.screen.tint)}; level = ${glslNumber(FACADE.screen.level)}; }
    tile = ${glslNumber(ROOMS.home[0])} + floor(facadeHash(cell + 3.1) * ${glslNumber(ROOMS.home.length - 0.01)});
    float hang = draw < 0.32 ? 1.0 : draw < 0.72 ? step(0.5 - 0.3 * facadeHash(cell + 11.0), abs(pane.x - 0.5)) : 0.0;
    blind = max(hang, step(0.86, draw) * step(1.0 - 0.8 * facadeHash(cell + 19.0), pane.y));
    cloth = tint * (0.2 + 0.05 * sin(pane.x * wide.x * 41.0 + sin(pane.x * 9.0) * 3.0)) * (0.7 + 0.6 * pane.y);
  }
  vec3 room = vec3(0.0);
  if (lit > 0.5 && clear > 0.0) room = roomSeen(from, way, roomSize, tile, step(0.5, facadeHash(cell + 23.0)), footprint / max(way.z, 0.12));
  float gain = shop ? ${glslNumber(FACADE.shopGain)} : mix(${glslNumber(FACADE.homeGain)}, ${glslNumber(FACADE.officeGain)}, office);
  vec3 glow = mix(room * tint, cloth, blind) * lit * level * gain;

  float glass = clear * (1.0 - bars) * crisp;
  if (shut > 0.5) {
    float slat = fract(at.y / ${glslNumber(shutter.slat)}), clean = 1.0 - smoothstep(0.012, 0.05, footprint);
    diffuseColor.rgb = mix(diffuseColor.rgb, ${glslVector(shutter.colour)} * (0.75 + 0.5 * cloud) * mix(1.0, 0.55 + 0.6 * slat, clean) * (0.7 + 0.3 * smoothstep(0.0, 0.8, at.y)), clear);
    roughnessFactor = mix(roughnessFactor, 0.55, clear);
    normal = normalize(normal + (viewMatrix * vec4(0.0, (slat - 0.5) * 0.8 * clear * clean, 0.0, 0.0)).xyz);
    glass = 0.0;
  }
  if (shop && at.y < ${glslNumber(shopGlass.riser)} && door < 0.5) diffuseColor.rgb *= 0.42;
  diffuseColor.rgb *= 1.0 - 0.45 * reveal * crisp * (deep.y > high.y ? 1.5 : deep.y < low.y ? 0.2 : 1.0);
  float framed = clear * bars * crisp * (1.0 - shut);
  diffuseColor.rgb = mix(diffuseColor.rgb, shop ? vec3(0.045, 0.04, 0.036) : FRAME[style], framed);
  diffuseColor.rgb = mix(diffuseColor.rgb, ${glslVector(FACADE.glass)} + (1.0 - lit) * blind * 0.05, glass);
  float shiny = max(glass, panel * crisp * 0.8);
  roughnessFactor = mix(roughnessFactor, ${glslNumber(FACADE.glassRough)}, shiny);
  normal = normalize(mix(normal, nonPerturbedNormal, shiny));
  vec3 mean = (office > 0.5 ? NEUTRAL[0] : WARM[1]) * (shop ? ${glslNumber(FACADE.shopMean)} * (1.0 - shut) : MEAN[style] * 0.62);
  totalEmissiveRadiance += mix(mean, glow * glass + tint * reveal * lit * level * 0.05, crisp);
  totalEmissiveRadiance += cityMirror(ray, face, cell + seed * 9.0, crisp) * shiny * (1.0 - lit * 0.55 * (1.0 - blind));
  totalEmissiveRadiance += diffuseColor.rgb * ${glslVector(FACADE.wash)} * step(${glslNumber(FACADE.nearTag / 2)}, vTag.z) * exp(-max(vMirage.y - 2.0, 0.0) * 0.13) * (1.0 - uBaked);
}`;

export function facadeMaterial(shared: MirageUniforms, key: string, options: FinishOptions): THREE.MeshStandardMaterial {
  const maps = surfaceMaps('concrete', 1 / 4);
  return finish(new THREE.MeshStandardMaterial({ map: maps.map, normalMap: maps.normalMap, normalScale: new THREE.Vector2(0.5, 0.5), color: new THREE.Color().setScalar(FACADE.paint), vertexColors: true, roughness: 0.86 }), shared, key, {
    ...options, uniforms: { ...options.uniforms, uPointScale: POINT_SCALE, tRooms: { value: roomSheet() }, tBrick: { value: tiledTexture(surfaceUrl('brick', 'diff'), true, 1, 1) } }, declare: DECLARE, fragment: FRAGMENT, vertex: VERTEX,
  });
}
