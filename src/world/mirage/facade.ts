import * as THREE from 'three';
import { POINT_SCALE } from '../../render/point-size.ts';
import { surfaceMaps, surfaceUrl, tiledTexture } from '../surfaces.ts';
import { FIRE_END, FIRE_START, fireOnWall } from './facade-fire.ts';
import { FACADE_HOURS, FACADE_LIGHT, facadeLit, MIRROR_GLSL, span } from './facade-light.ts';
import { glassShare, meanGlow, meanLevel, STYLE_NAMES, STYLES, styleIndex, styleList, type FacadeStyle, type LampLevels } from './facade-styles.ts';
import { FLIGHT_SHADE, RHYTHM, TOWER_FLIGHT, TOWER_GLSL, TOWER_KIND, TOWER_PLAN, TOWER_SINKS, TOWER_SKIN, WHOLE_LEVEL } from './facade-rhythm.ts';
import { finish, type FinishOptions, type MirageUniforms } from './finish.ts';
import { glslList, glslNumber as glsl, glslVector as vec, glslVectors } from './glsl.ts';
import { ROOM_GLSL, ROOMS, roomSheet } from './rooms.ts';
import { SHOPS, type ShopNight } from './shop-list.ts';
import { calmScan, cloudy, gableWear, streaked, WEATHERING } from './weathering.ts';

export const LANES = 64;

export const FACADE = {
  shopStyle: 10,
  nearTag: 0.4,
  plainTag: -1,
  shopBay: 5.2,
  shopHeight: 4.6,
  shopDepth: 7.5,
  shopGlass: { riser: 0.52, head: 3.32, bar: 2.62, edge: 0.42, door: [0.7, 1.75], doorRecess: 1.15, doorDark: [0.5, 0.84], doorGlow: [0.16, 0.62], recess: 0.12 },
  shopGain: 0.72,
  shopMean: 0.11,
  reveal: { shop: 0.13, room: 0.05 },
  trade: { shut: 0.13, kinds: { open: 1, display: 0, shutter: -1 } satisfies Readonly<Record<ShopNight, number>>, dim: [0.33, 0.47], full: [0.95, 1.25], show: [0.34, 0.5] },
  people: { deep: 2.2, every: 1.25, share: 0.42, stray: 0.6, tall: [1.56, 1.82], head: 0.115, half: 0.21, round: 0.13, neck: 0.29, soft: 0.02, dark: 0.1 },
  stock: { deep: 0.75, wide: 0.62, every: 0.55, low: 0.1, high: 1.15, soft: 0.05, wares: [[0.62, 0.3, 0.17], [0.28, 0.36, 0.33], [0.86, 0.76, 0.6]], tone: [0.3, 1], foot: 0.4, round: 0.55 },
  spots: { deep: 1.5, high: 2.98, every: 1.15, tight: 60, gain: 4.2, far: 0.6, bright: [0.2, 0.2, 0.1] },
  shopEvening: 0.42,
  roomDepth: { home: 4.4, office: 8 },
  frame: 0.055,
  mullion: 0.03,
  crisp: [0.25, 0.82],
  office: { from: -4.3, span: 4.4, curve: 2, gain: 3.1, room: 0.32, busy: [0.05, 2.6], runs: [0.35, 0.9], own: [0.5, 1], lean: 0.42, used: 0.93 },
  home: { from: -4.3, span: 4.6, curve: 2, gain: 3, room: 0.3, taken: 1, used: 0.86 },
  held: { shop: 3.4, near: 2.6, far: 0.95, melted: 0.9, thick: 0.72 },
  near: { more: 1.5, gain: 2.3, tint: [1, 0.82, 0.55], office: 0.6 },
  mood: { house: [0.6, 1.4], stack: [0.4, 1.6], storeys: [4, 5], most: 1.9 },
  whole: { share: 0.08, from: -4.1, span: 3.1, curve: 1 },
  stair: { share: 0.62, among: 4, office: 0.15, home: 0.13, tint: [1, 0.82, 0.55], wall: [0.5, 0.36, 0.55] },
  tints: [[1, 0.44, 0.16], [1, 0.56, 0.26], [1, 0.69, 0.41], [1, 0.83, 0.63]],
  plaster: [[1.2, 0.98, 0.64], [1.26, 0.84, 0.62], [1.22, 0.89, 0.78], [1.14, 1.05, 0.84], [1.24, 1.05, 0.68], [1.02, 0.98, 0.92]],
  warm: [[1, 0.5, 0.2], [1, 0.61, 0.3], [1, 0.75, 0.47]],
  kitchen: { share: 0.13, tint: [1, 0.86, 0.68], level: 0.42, lean: [0.95, 0.6, 0.55] },
  screen: { share: 0.09, tint: [0.56, 0.74, 1], level: 0.12, sways: [0.72, 0.28], pace: [1.7, 0.97] },
  drape: { closed: 0.2, sheer: 0.4, parted: 0.68, blinds: 0.84, veil: 0.6, middle: [0.36, 0.28], open: [0.13, 0.27], dim: 0.085, halo: 0.36, wide: 1.1, at: 0.36, fold: 0.045, melts: [0.02, 0.06] },
  breeze: { sweep: 0.056, pace: [1.25, 2.24], ripple: 2.6, melts: [0.022, 0.055] },
  stands: [0.24, 0.52],
  blind: { share: 0.58, longest: 0.8, cloth: 0.2 },
  clutter: { low: 0.07, high: 0.3, every: 0.62, dark: 0.3 },
  lone: { share: 0.17, deep: 2.3, high: 1.15, wide: 1.7, gain: 0.5, fill: 0.035 },
  flood: { tag: 0.48, colour: [0.62, 0.5, 0.36], wide: 0.42, opens: 0.17, fall: 5.6, base: 0.5, melted: 0.55 },
  partyOpen: 0.36,
  glassRough: 0.1,
  paint: 1.9,
  wash: [0.33, 0.27, 0.2],
  shutter: { slat: 0.095, colour: [0.15, 0.155, 0.15] },
  foot: {
    below: 4.9, plinth: 2.7, glass: [0.22, 3.7], edge: 0.26, recess: 0.5, bay: 4.7, bar: 2.7, brow: [4, 4.42], brows: [0.42, 1.16], storeys: 3, unknown: 90, footing: 8.2, rooted: [4, 48], swap: 0.35, used: 0.78, gain: 0.95, mean: 0.15, course: 0.68,
    stone: [0.31, 0.262, 0.2], light: [0.62, 0.42, 0.22], reach: 1.5,
  },
} as const;

const VERTEX = {
  declare: 'attribute vec4 aTag;\nattribute vec3 aSeat;\nvarying vec4 vTag;\nvarying vec3 vSeat;\nvarying vec2 vFacade;\nvarying vec3 vFace;',
  body: 'vTag = aTag;\nvSeat = aSeat;\nvFacade = uv;\nvFace = normal;',
} as const;

const { shopGlass, shutter, office: OFFICE, home: HOME, blind: BLIND, clutter: CLUTTER, lone: LONE, foot: FOOT, mood: MOOD, whole: WHOLE, stair: STAIR, kitchen: KITCHEN, screen: SCREEN, drape: DRAPE, breeze: BREEZE, stock: STOCK, spots: SPOTS, flood: FLOOD, trade: TRADE, held: HELD, near: NEAR, people: PEOPLE } = FACADE, { coat, street, mirror, lamps: LAMPS } = FACADE_LIGHT;
const WEAR = WEATHERING.wall;
export const FACADE_LIT = facadeLit(`step(${glsl(FACADE.nearTag / 2)}, vTag.z)`, 'vSeat');
const openPart = (style: FacadeStyle): number => (style === STYLES.party ? FACADE.partyOpen : 1);
export const busyFloors = OFFICE.busy[0] + (OFFICE.busy[1] - OFFICE.busy[0]) * (1 - (OFFICE.runs[0] + OFFICE.runs[1]) / 2);
const wholeTeam = (RHYTHM.whole.team[0] + RHYTHM.whole.team[1]) / 2;
const roomMean = (style: FacadeStyle): number => openPart(style) * (style.office ? OFFICE.room * OFFICE.gain * ((1 - WHOLE.share) * OFFICE.used * busyFloors * meanLevel(OFFICE) + WHOLE.share * RHYTHM.whole.used * wholeTeam * meanLevel(WHOLE) / style.share) : HOME.room * HOME.gain * HOME.used * HOME.taken * meanLevel(HOME));
const levelOf = ({ from, span: wide, curve }: LampLevels, effort: string): string => `exp2(${glsl(from)} + ${glsl(wide)} * ${Array.from({ length: curve }, () => effort).join(' * ')})`;

const DECLARE = `uniform sampler2D tBrick;
uniform float uPointScale;
varying vec4 vTag;
varying vec3 vSeat;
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
${glslList('GLAZED', styleList((style) => glassShare(style) * openPart(style)))}
${glslList('MEAN', styleList((style) => meanGlow(style, roomMean(style))))}
${glslVectors('FRAME', STYLE_NAMES.map((name) => STYLES[name].frame))}
${glslVectors('WARM', FACADE.warm)}
${glslVectors('TINTS', FACADE.tints)}
${glslVectors('PLASTER', FACADE.plaster)}
${glslList('SHOPROOM', SHOPS.map((shop) => shop.room))}
${glslList('SHOPTRADE', SHOPS.map((shop) => TRADE.kinds[shop.night]))}
${MIRROR_GLSL}
${TOWER_GLSL}
float inBox(vec2 p, vec2 low, vec2 high, vec2 soft){
  vec2 a = smoothstep(low - soft, low + soft, p) * (1.0 - smoothstep(high - soft, high + soft, p));
  return a.x * a.y;
}`;

const FRAGMENT = `${FIRE_START}
diffuseColor.rgb *= ${calmScan(WEAR.calm)};
if (abs(vFace.y) < 0.5 && vTag.z > ${glsl(FACADE.plainTag / 2)}) {
  float seed = vTag.x, beside = step(${glsl(FACADE.nearTag / 2)}, vTag.z);
  bool shop = vTag.y > ${glsl(FACADE.shopStyle - 0.5)};
  int which = shop ? int(vTag.y - ${glsl(FACADE.shopStyle - 0.5)}) : 0;
  int style = shop ? 0 : int(vTag.y + 0.5);
  float sunk = vMirage.y - cameraPosition.y + dot(vViewPosition, viewMatrix[1].xyz), ground = ${glsl(FOOT.unknown)};
  if (beside < 0.5 && !shop) {
    if (vTag.w > 0.5) ground = vFacade.y - vTag.w;
    else if (vTag.w < -0.5) ground = vFacade.y - ${glsl(FOOT.footing)};
    else if (style == ${styleIndex('curtain')} || style == ${styleIndex('ribbon')}) ground = vFacade.y + STOREY[style] * ${glsl(FOOT.storeys)};
  }
  float above = ground > ${glsl(FOOT.unknown - 1)} ? ground : ground - sunk, foot = above + ${glsl(FOOT.below)};
  float rooted = smoothstep(${span(FOOT.rooted)}, sunk), walled = smoothstep(0.0, ${glsl(FOOT.swap)}, rooted), hall = smoothstep(${glsl(FOOT.swap)}, 1.0, rooted);
  vec3 face = normalize(vFace), along = vec3(face.z, 0.0, -face.x), ray = normalize(vMirage - vec3(0.0, sunk, 0.0) - cameraPosition);
  vec3 way = vec3(-dot(ray, along), ray.y, max(-dot(ray, face), 0.02));
  vec2 soft = max(fwidth(vFacade) * 0.75 * uPointScale, vec2(0.0004));
  float zone = smoothstep(-soft.y, soft.y, foot + ${glsl(FOOT.plinth)}) * (1.0 - smoothstep(-soft.y, soft.y, foot - ${glsl(FOOT.below)})), band = zone * rooted;
  bool lobby = hall > 0.0 && foot > 0.0 && foot < ${glsl(FOOT.brow[0])} && style != ${styleIndex('party')} && !shop;
  ${TOWER_KIND}
  float bays = lobby ? max(1.0, floor(${glsl(FOOT.bay)} / BAY[style] + 0.5)) : pairs;
  vec2 size = shop ? vec2(${glsl(FACADE.shopBay)}, ${glsl(FACADE.shopHeight)}) : vec2(BAY[style] * bays, lobby ? ${glsl(FOOT.below)} : STOREY[style]);
  vec2 grid = vec2(vFacade.x + shifted, lobby ? foot : vFacade.y) / size, cell = floor(grid), inside = fract(grid), at = inside * size;
  float footprint = max(soft.x, soft.y) * 1.4, crisp = 1.0 - smoothstep(${span(FACADE.crisp)}, max(soft.x / size.x, soft.y / size.y) * 1.33);
  float windowed = shop ? 1.0 : (1.0 - zone * walled) * max(1.0 - walled, smoothstep(-2.0 * soft.y, 0.0, vFacade.y - vTag.w));
  vec2 low = vec2(JAMB[style], SILL[style]) * size, high = vec2(1.0 - JAMB[style], HEAD[style]) * size;
  float recess = RECESS[style], door = 0.0, shut = 0.0, blank = 0.0;
  if (lobby) {
    cell.y = 97.0;
    low = vec2(${glsl(FOOT.edge)}, ${glsl(FOOT.glass[0])});
    high = vec2(size.x - ${glsl(FOOT.edge)}, ${glsl(FOOT.glass[1])});
    recess = ${glsl(FOOT.recess)};
  }
  if (shop) {
    low = vec2(${glsl(shopGlass.edge)}, ${glsl(shopGlass.riser)});
    high = vec2(size.x - ${glsl(shopGlass.edge)}, ${glsl(shopGlass.head)});
    recess = ${glsl(shopGlass.recess)};
    shut = max(step(fract(seed * 13.7), ${glsl(TRADE.shut)}), step(SHOPTRADE[which], -0.5));
    float turned = step(0.5, fract(seed * 5.3)), doorLow = mix(${glsl(shopGlass.door[0])}, size.x - ${glsl(shopGlass.door[1])}, turned), doorHigh = doorLow + ${glsl(shopGlass.door[1] - shopGlass.door[0])};
    door = step(doorLow, at.x) * step(at.x, doorHigh) * (1.0 - shut);
    if (door > 0.5) { low = vec2(doorLow, 0.0); high.x = doorHigh; recess = ${glsl(shopGlass.doorRecess)}; }
    else if (shut < 0.5) { if (turned > 0.5) high.x = doorLow - 0.14; else low.x = doorHigh + 0.14; }
    if (shut > 0.5) low.y = 0.0;
  }
  if (!shop && style == ${styleIndex('party')}) blank = step(${glsl(FACADE.partyOpen)}, facadeHash(vec2(cell.x, seed * 77.0)));
  ${TOWER_PLAN}
  ${TOWER_SINKS}
  float open = inBox(at, low, high, soft) * (1.0 - blank) * (1.0 - solid) * (lobby ? zone * hall : windowed);
  vec2 deep = at + way.xy / way.z * recess;
  float clear = inBox(deep, low, high, soft * (1.0 + recess)) * open;
  float reveal = open - clear;
  vec2 pane = clamp((deep - low) / max(high - low, vec2(0.01)), 0.0, 1.0), wide = high - low, edge = min(pane, 1.0 - pane) * wide;
  float frameWide = ${glsl(FACADE.frame)};
  float bars = 1.0 - smoothstep(frameWide - soft.x, frameWide + soft.x, min(edge.x, edge.y));
  float count = shop ? (door > 0.5 ? 1.0 : 2.0) : lobby ? 3.0 : PANES[style], split = (0.5 - abs(fract(pane.x * count) - 0.5)) * wide.x / count;
  bars = max(bars, 1.0 - smoothstep(${glsl(FACADE.mullion)} - soft.x, ${glsl(FACADE.mullion)} + soft.x, split));
  float transom = shop ? (${glsl(shopGlass.bar)} - low.y) / wide.y : lobby ? (${glsl(FOOT.bar)} - low.y) / wide.y : glazed ? ${glsl(RHYTHM.transom.at)} * step(fract(seed * 29.3), ${glsl(RHYTHM.transom.share)}) : TRANSOM[style];
  if (transom > 0.0) bars = max(bars, 1.0 - smoothstep(${glsl(FACADE.mullion)} - soft.y, ${glsl(FACADE.mullion)} + soft.y, abs(pane.y - transom) * wide.y));

  float brick = shop ? 0.0 : BRICK[style] * step(0.2, BRICK[style] + fract(seed * 3.1) - 0.5);
  if (brick > 0.5) diffuseColor.rgb = mix(texture2D(tBrick, vFacade / 2.4).rgb * vec3(1.0, 0.82, 0.72), diffuseColor.rgb, 0.12);
  else if (beside > 0.5 && !shop && style != ${styleIndex('party')} && style != ${styleIndex('deco')}) diffuseColor.rgb *= PLASTER[int(fract(seed * 61.7) * ${glsl(FACADE.plaster.length - 0.01)})];
  float streak = texture2D(map, vFacade * ${vec(WEAR.streak.repeat)} + seed * vec2(1.0, 3.7)).g, cloud = texture2D(map, vFacade * 0.043 + seed).g;
  diffuseColor.rgb *= ${cloudy(WEAR.cloud, 'cloud')} * mix(1.0, ${streaked(WEAR.streak, 'streak')}, 1.0 - smoothstep(low.y - 1.5, low.y, at.y) * 0.4);
  if (style == ${styleIndex('party')} && !shop) diffuseColor.rgb *= ${gableWear('vFacade', 'seed', 'mirrorNoise', 'cloud')};
  float course = abs(fract(foot / ${glsl(FOOT.course)}) - 0.5) * ${glsl(FOOT.course)}, joint = (1.0 - smoothstep(0.012, 0.012 + soft.y, course)) * (1.0 - smoothstep(0.03, 0.12, soft.y));
  float brow = smoothstep(-soft.y, soft.y, foot - ${glsl(FOOT.brow[1])}), under = (1.0 - brow) * smoothstep(${span(FOOT.brow)}, foot);
  diffuseColor.rgb = mix(diffuseColor.rgb, ${vec(FOOT.stone)} * (0.55 + 0.75 * cloud) * (1.0 - 0.4 * joint) * mix(1.0 - ${glsl(FOOT.brows[0])} * under, ${glsl(FOOT.brows[1])}, brow), band * 0.92);
  ${TOWER_SKIN}
  float panel = shop || lobby ? 0.0 : SPANDREL[style] * inBox(at, vec2(low.x, 0.0), vec2(high.x, size.y), soft) * (1.0 - open) * (1.0 - solid) * windowed;

  float stack = floor((cell.y + floor(seed * 23.0)) / (${glsl(MOOD.storeys[0])} + floor(fract(seed * 43.1) * ${glsl(MOOD.storeys[1])}))), mood = mix(${span(MOOD.house)}, fract(seed * 37.7)) * mix(${span(MOOD.stack)}, facadeHash(vec2(stack, seed * 57.0))) * mix(1.0, ${glsl(NEAR.more)}, beside);
  float landing = step(mod(floor(vFacade.x / (BAY[style] * ${glsl(LANES)})) + floor(seed * 7.0), 2.0), 0.5) * step(abs(mod(cell.x, ${glsl(LANES)} / pairs) - 1.0 - floor(fract(seed * 83.3) * ${glsl(STAIR.among)})), 0.5) * step(fract(seed * 19.9), ${glsl(STAIR.share)}) * (shop || lobby ? 0.0 : 1.0 - beside);
  float lit = 0.0, level = 1.0, busyShop = shop ? step(0.5, SHOPTRADE[which]) : 1.0, trade = mix(${glsl(TRADE.dim[1])}, 1.0, busyShop), office = shop || lobby ? 0.0 : OFFICE[style], blind = 0.0, tile = 0.0, cellWho = facadeHash(cell + seed * 53.0), hue = facadeHash(cell * 1.7 + seed * 17.0), wakes = 0.0;
  vec2 roomCell = cell;
  float building = floor(seed * 512.0 + 0.5);
  vec3 tint = TINTS[1], roomSize = vec3(size, ${glsl(FACADE.roomDepth.home)}), from = vec3(deep, 0.0), cloth = vec3(0.0);
  if (shop) {
    lit = 1.0 - shut;
    tile = SHOPROOM[which];
    tint = mix(mix(WARM[0], WARM[1], smoothstep(0.0, 0.4, fract(seed * 7.9))), TINTS[2], smoothstep(0.55, 1.0, fract(seed * 7.9)));
    roomSize = vec3(size.x, 3.5, ${glsl(FACADE.shopDepth)});
  } else if (lobby) {
    lit = step(facadeHash(vec2(cell.x, seed * 61.0)), ${glsl(FOOT.used)});
    level = 0.5 + 0.9 * facadeHash(vec2(cell.x, seed * 23.0));
    tint = mix(WARM[2], TINTS[1], fract(seed * 7.9));
    tile = ${glsl(ROOMS.office[0])} + step(0.5, fract(seed * 3.3));
    roomSize = vec3(size.x, 4.1, ${glsl(FACADE.shopDepth)});
  } else if (office > 0.5) {
    float floorWho = facadeHash(vec2(cell.y, seed * 31.0)), busy = mix(${span(OFFICE.busy)}, smoothstep(${span(OFFICE.runs)}, facadeHash(vec2(cell.y, seed * 17.0))));
    float run = 3.0 + floor(floorWho * 6.0), team = floor((cell.x + floor(seed * 9.0)) / run), teamWho = facadeHash(vec2(team, cell.y) + seed * 91.0), effort = facadeHash(vec2(team, cell.y) * 3.1 + 7.0);
    float whole = step(facadeHash(vec2(cell.y, seed * 5.3 + 1.0)), ${glsl(WHOLE.share)}) * (1.0 - landing), strength = facadeHash(vec2(cell.y, seed * 29.3 + 3.0)), gathers = tower ? thins * towerHeap(((team + 0.5) * run - floor(seed * 9.0)) * size.x, cell.y + 0.5, seed) : 1.0;
    wakes = floorWho;
    lit = max(step(teamWho, SHARE[style] * busy * mood * gathers) * step(cellWho, ${glsl(OFFICE.used)}), max(whole * step(cellWho, ${glsl(RHYTHM.whole.used)}), landing));
    level = ${levelOf(OFFICE, 'effort')} * (${glsl(OFFICE.own[0])} + ${glsl(OFFICE.own[1])} * facadeHash(cell * 5.9 + 2.0));
    level = mix(mix(level, ${levelOf(WHOLE, 'strength')} * ${WHOLE_LEVEL}, whole), ${glsl(STAIR.office)}, landing);
    tint = TINTS[int((facadeHash(vec2(team, cell.y) + 4.0) < ${glsl(OFFICE.lean)} ? fract(seed * 23.1) : facadeHash(vec2(team, cell.y) + 13.0)) * 3.99)];
    tint = mix(tint, TINTS[1 + int(fract(seed * 67.1) * 2.99)], whole) * mix(vec3(1.0), ${vec(NEAR.tint)}, beside * ${glsl(NEAR.office)});
    float joined = size.x < 2.0 ? 3.0 : 2.0;
    roomSize = vec3(size.x * joined, size.y, ${glsl(FACADE.roomDepth.office)});
    from.x += mod(cell.x, joined) * size.x;
    roomCell.x = floor(cell.x / joined);
    tile = ${glsl(ROOMS.office[0])} + step(0.35, facadeHash(vec2(team, cell.y) + 41.0));
    float drop = 1.0 - ${glsl(BLIND.longest)} * facadeHash((fract(seed * 71.7) < 0.5 ? vec2(team, cell.y) : cell) + 19.0), hem = soft.y / wide.y + 0.006;
    blind = step(1.0 - ${glsl(BLIND.share)}, facadeHash(cell * 3.7 + seed)) * smoothstep(drop - hem, drop + hem, pane.y) * (1.0 - whole);
    cloth = tint * ${glsl(BLIND.cloth)} * (0.75 + 0.5 * pane.y);
  } else {
    float family = floor(cell.x / 2.0), familyWho = facadeHash(vec2(family, cell.y) + seed * 47.0), draw = facadeHash(cell * 3.7 + seed), dim = facadeHash(cell * 2.3 + 7.0);
    lit = max(step(familyWho, SHARE[style] * ${glsl(HOME.taken)} * mood * (tower ? thins * towerHeap((family + 0.5) * 2.0 * size.x, cell.y + 0.5, seed) : 1.0)) * step(cellWho, ${glsl(HOME.used)}), landing);
    wakes = facadeHash(vec2(family, cell.y) + seed * 73.0);
    level = ${levelOf(HOME, 'dim')};
    if (hue < ${glsl(KITCHEN.share)}) level = max(level, ${glsl(KITCHEN.level)});
    tint = hue < ${glsl(KITCHEN.share)} ? ${vec(KITCHEN.tint)} : mix(WARM[0], WARM[2], clamp(dim * ${glsl(KITCHEN.lean[0])} + (hue - ${glsl(KITCHEN.lean[1])}) * ${glsl(KITCHEN.lean[2])}, 0.0, 1.0));
    tint *= mix(vec3(1.0), ${vec(NEAR.tint)}, beside);
    if (facadeHash(cell + 37.0) < ${glsl(SCREEN.share)}) { tint = ${vec(SCREEN.tint)}; level = ${glsl(SCREEN.level)} * (${glsl(SCREEN.sways[0])} + ${glsl(SCREEN.sways[1])} * sin(uTime * ${glsl(SCREEN.pace[0])} + dim * 40.0) * sin(uTime * ${glsl(SCREEN.pace[1])} + draw * 40.0)); }
    tile = ${glsl(ROOMS.home[0])} + floor(facadeHash(cell + 3.1) * ${glsl(ROOMS.home.length - 0.01)});
    float fabric = pane.x;
    if (lit > 0.5 && landing < 0.5 && clear > 0.0 && nightfall > 0.0 && draw >= ${glsl(DRAPE.sheer)} && draw < ${glsl(DRAPE.parted)}) {
      float grain = facadeHash(cell + building * 0.125), fall = 1.0 - pane.y;
      float sway = sin(uTime * mix(${span(BREEZE.pace)}, grain) + grain * 41.0 - fall * ${glsl(BREEZE.ripple)});
      fabric += nightfall * ${glsl(BREEZE.sweep)} * fall * fall * sway * (1.0 - smoothstep(${span(BREEZE.melts)}, footprint / max(wide.x, 0.01)));
    }
    float side = soft.x / wide.x + 0.012, hang = draw < ${glsl(DRAPE.closed)} ? 1.0 : draw < ${glsl(DRAPE.sheer)} ? ${glsl(DRAPE.veil)} : draw < ${glsl(DRAPE.parted)} ? smoothstep(-side, side, abs(fabric - ${glsl(DRAPE.middle[0])} - ${glsl(DRAPE.middle[1])} * facadeHash(cell + 31.0)) - ${glsl(DRAPE.open[0])} - ${glsl(DRAPE.open[1])} * facadeHash(cell + 11.0)) : 0.0, drop = 1.0 - ${glsl(BLIND.longest)} * facadeHash(cell + 19.0), hem = soft.y / wide.y + 0.006;
    blind = max(hang, step(${glsl(DRAPE.blinds)}, draw) * smoothstep(drop - hem, drop + hem, pane.y));
    vec2 shade = (pane - vec2(0.2 + 0.6 * fract(hue * 7.0), ${glsl(DRAPE.at)})) * wide;
    float halo = exp(-dot(shade, shade) * ${glsl(DRAPE.wide)}), folds = sin(fabric * wide.x * 41.0 + sin(fabric * 9.0) * 3.0) * (1.0 - smoothstep(${span(DRAPE.melts)}, footprint));
    cloth = tint * (${glsl(DRAPE.dim)} + ${glsl(DRAPE.halo)} * halo + ${glsl(DRAPE.fold)} * folds * (0.4 + halo));
    level = mix(level, ${glsl(STAIR.home)}, landing);
  }
  tint = mix(tint, ${vec(STAIR.tint)}, landing);
  ${TOWER_FLIGHT}
  cloth = mix(cloth, tint * (${glsl(STAIR.wall[0])} - ${glsl(STAIR.wall[1])} * abs(pane.y - ${glsl(STAIR.wall[2])})) * ${FLIGHT_SHADE}, landing);
  blind = max(blind, landing);
  vec3 room = vec3(0.0);
  if (lit > 0.5 && clear > 0.0) {
    room = roomSeen(from, way, roomSize, tile, step(0.5, facadeHash(cell + 23.0)), footprint / max(way.z, 0.12), vec2(${glsl(FACADE.stands[0])} + ${glsl(FACADE.stands[1])} * fract(hue * 7.0), fract(cellWho * 7.0)));
    if (!shop && !lobby && landing < 0.5 && nightfall > 0.0 && footprint < ${glsl(ROOMS.walk.melts[1])}) {
      float who = facadeHash(roomCell * vec2(1.0, 1.67) + building * 0.125);
      float shade = nightfall * roomShadow(from.xy, way, roomSize.x, footprint, who, uTime);
      room *= 1.0 - shade;
      cloth *= 1.0 - shade * (1.0 - office) * ${glsl(ROOMS.walk.cloth)};
    }
  }
  float stuff = mix(${glsl(CLUTTER.low)}, ${glsl(CLUTTER.high)}, mirrorNoise(vec2(deep.x / ${glsl(CLUTTER.every)} + seed * 71.0, cell.y))), ledge = soft.y / wide.y + 0.02;
  room *= mix(${glsl(CLUTTER.dark)}, 1.0, max(smoothstep(stuff - ledge, stuff + ledge, pane.y), shop || lobby ? 1.0 : 0.0));
  if (shop && clear > 0.0) {
    vec2 shelf = deep + way.xy / way.z * ${glsl(STOCK.deep)}, bulb = deep + way.xy / way.z * ${glsl(SPOTS.deep)};
    float place = floor(shelf.x / ${glsl(STOCK.every)}), middle = abs(fract(shelf.x / ${glsl(STOCK.every)}) - 0.5) * ${glsl(STOCK.every)}, tall = ${glsl(shopGlass.riser + STOCK.low)} + ${glsl(STOCK.high)} * facadeHash(vec2(place, seed * 91.0)) * step(0.3, facadeHash(vec2(place, seed * 29.0)));
    float goods = (1.0 - smoothstep(-${glsl(STOCK.soft)} - soft.y, soft.y, shelf.y - tall)) * (1.0 - smoothstep(${glsl(STOCK.every * STOCK.wide / 2)}, ${glsl(STOCK.every * STOCK.wide / 2)} + ${glsl(STOCK.soft)} + soft.x, middle));
    float kind = facadeHash(vec2(place, seed * 63.0)), across = middle / ${glsl(STOCK.every * STOCK.wide / 2)};
    vec3 ware = kind < 0.5 ? mix(${vec(STOCK.wares[0])}, ${vec(STOCK.wares[2])}, kind * 2.0) : mix(${vec(STOCK.wares[1])}, ${vec(STOCK.wares[2])}, kind * 2.0 - 1.0);
    ware *= mix(${span(STOCK.tone)}, facadeHash(vec2(place, seed * 17.0))) * mix(${glsl(STOCK.foot)}, 1.0, clamp(shelf.y / max(tall, 0.3), 0.0, 1.0)) * (1.0 - ${glsl(STOCK.round)} * across * across);
    room *= (${glsl(SPOTS.far)} + dot(room, ${vec(SPOTS.bright)})) * mix(mix(${span(TRADE.dim)}, fract(seed * 5.9)), mix(${span(TRADE.full)}, fract(seed * 5.9)), busyShop);
    vec2 crowd = deep + way.xy / way.z * ${glsl(PEOPLE.deep)};
    float spotOf = floor(crowd.x / ${glsl(PEOPLE.every)}), who = facadeHash(vec2(spotOf, seed * 37.0)), upTo = mix(${span(PEOPLE.tall)}, fract(who * 71.0)), hems = soft.x + ${glsl(PEOPLE.soft)}, aside = abs((fract(crowd.x / ${glsl(PEOPLE.every)}) - 0.5) * ${glsl(PEOPLE.every)} - (fract(who * 131.0) - 0.5) * ${glsl(PEOPLE.stray)});
    float head = 1.0 - smoothstep(-hems, hems, length(vec2(aside, (crowd.y - upTo + ${glsl(PEOPLE.head)}) * 0.82)) - ${glsl(PEOPLE.head)}), trunk = 1.0 - smoothstep(-hems, hems, length(max(vec2(aside - ${glsl(Number((PEOPLE.half - PEOPLE.round).toFixed(3)))}, crowd.y - upTo + ${glsl(Number((PEOPLE.neck + PEOPLE.round).toFixed(3)))}), vec2(0.0))) - ${glsl(PEOPLE.round)});
    room *= mix(1.0, ${glsl(PEOPLE.dark)}, max(head, trunk) * step(who, ${glsl(PEOPLE.share)}) * busyShop);
    room = mix(room, ware * mix(${span(TRADE.show)}, busyShop), goods * (1.0 - door));
    bulb = vec2((fract(bulb.x / ${glsl(SPOTS.every)}) - 0.5) * ${glsl(SPOTS.every)}, bulb.y - ${glsl(SPOTS.high)});
    room += ${glsl(SPOTS.gain)} * exp(-dot(bulb, bulb) * ${glsl(SPOTS.tight)}) * (1.0 - smoothstep(0.04, 0.14, footprint));
  }
  float gain = shop ? ${glsl(FACADE.shopGain)} : lobby ? ${glsl(FOOT.gain)} : mix(${glsl(HOME.gain)}, ${glsl(OFFICE.gain)}, office) * mix(1.0, ${glsl(NEAR.gain)}, beside);
  float power = lit * level * gain;
  vec3 glow = mix(room * tint, cloth, blind) * (shop ? power : towerHold(power, mix(${glsl(HELD.far)}, ${glsl(HELD.near)}, beside)));
  vec2 lamp = deep + way.xy / way.z * ${glsl(LONE.deep)} - vec2(size.x * (0.25 + 0.5 * hue), ${glsl(LONE.high)});
  glow += WARM[1] * (exp(-dot(lamp, lamp) * ${glsl(LONE.wide)}) * ${glsl(LONE.gain)} + ${glsl(LONE.fill)}) * (1.0 - lit) * (1.0 - blind) * step(1.0 - ${glsl(LONE.share)}, cellWho) * (shop ? 0.0 : 1.0);
  glow = glow / (1.0 + (shop ? ${glsl(HELD.shop)} : ${glsl(RHYTHM.hold.peak)}) * max(glow.r, max(glow.g, glow.b))) + (tower ? ${vec(RHYTHM.cord)} * blind * (1.0 - lit) : vec3(0.0));

  float seen = clear * (1.0 - bars) * (1.0 - shut);
  if (shut > 0.5) {
    float slat = fract(at.y / ${glsl(shutter.slat)}), clean = 1.0 - smoothstep(0.012, 0.05, footprint);
    diffuseColor.rgb = mix(diffuseColor.rgb, ${vec(shutter.colour)} * (0.75 + 0.5 * cloud) * mix(1.0, 0.55 + 0.6 * slat, clean) * (0.7 + 0.3 * smoothstep(0.0, 0.8, at.y)), clear);
    roughnessFactor = mix(roughnessFactor, 0.55, clear);
    normal = normalize(normal + (viewMatrix * vec4(0.0, (slat - 0.5) * 0.8 * clear * clean, 0.0, 0.0)).xyz);
  }
  if (shop && at.y < ${glsl(shopGlass.riser)} && door < 0.5) diffuseColor.rgb *= 0.42;
  diffuseColor.rgb *= 1.0 - 0.45 * reveal * crisp * (deep.y > high.y ? 1.5 : deep.y < low.y ? 0.2 : 1.0);
  float porch = door > 0.5 ? clamp(min(roomReach((way.x > 0.0 ? high.x : low.x) - at.x, way.x), roomReach((way.y > 0.0 ? high.y : low.y) - at.y, way.y)) * way.z / recess, 0.0, 1.0) : 1.0;
  if (door > 0.5) diffuseColor.rgb *= 1.0 - mix(${span(shopGlass.doorDark)}, porch) * reveal * crisp;
  float framed = clear * bars * crisp * (1.0 - shut);
  diffuseColor.rgb = mix(diffuseColor.rgb, shop || lobby ? vec3(0.045, 0.04, 0.036) : FRAME[style], framed);
  float melted = shop ? 0.4 * (1.0 - shut) : lobby ? 0.5 * hall : GLAZED[style] * windowed * (1.0 - solid) * mix(opened, 1.0, SPANDREL[style]), plate = panel * ${glsl(coat.spandrel)};
  facadeGlass = clamp(mix(melted, max(seen, panel), crisp), 0.0, 1.0);
  vec3 mirrored = shop || lobby ? ${vec(coat.shop)} : office > 0.5 ? mix(${vec(coat.cool)}, ${vec(coat.warm)}, step(0.64, fract(seed * 19.7))) : ${vec(coat.home)};
  float own = mix(1.0, (${glsl(1 - coat.vary / 2)} + ${glsl(coat.vary)} * facadeHash(cell * 1.3 + 5.0)) * (1.0 - (panel - plate) * (1.0 - seen)), crisp);
  mirrored *= own;
  diffuseColor.rgb = mix(diffuseColor.rgb, mirrored, facadeGlass);
  metalnessFactor = mix(metalnessFactor, 1.0, facadeGlass);
  roughnessFactor = mix(roughnessFactor, ${glsl(FACADE.glassRough)}, facadeGlass);
  vec3 leaned = normalize(face + paneLean(cell + seed * 9.0, vec2(fract(pane.x * count), pane.y), along) * crisp);
  normal = normalize(mix(normal, normalize((viewMatrix * vec4(leaned, 0.0)).xyz), facadeGlass));
  if (nightfall < 1.0) facadeSky = eveningRun(reflect(ray, leaned));

  vec3 streetLight = ${vec(street.colour)} * exp(-max(vMirage.y - sunk - ${glsl(street.level)}, 0.0) / ${glsl(street.fade)}) * (0.62 + 0.76 * mirrorNoise(vec2(vFacade.x * 0.085 + seed * 37.0, 2.0))) * nightfall * (shop ? 0.0 : 1.0 - beside);
  float begins = mix(${glsl(LAMPS.from)}, ${glsl(LAMPS.until - LAMPS.takes)}, mix(wakes, clamp(vFacade.y / ${glsl(LAMPS.tall)}, 0.0, 1.0), ${glsl(LAMPS.climb)} * (1.0 - beside))), awake = mix(${glsl(LAMPS.evening)}, 1.0, smoothstep(begins, begins + ${glsl(LAMPS.takes)}, uTurn));
  float lamps = mix(mix(lampsOn, awake, crisp), mix(${glsl(FACADE.shopEvening)}, 1.0, lampsOn), shop ? 1.0 : lobby ? hall : 0.0);
  vec3 mean = shop ? WARM[1] * ${glsl(FACADE.shopMean)} * trade * (1.0 - shut) : lobby ? WARM[2] * ${glsl(FOOT.mean)} * hall : (office > 0.5 ? TINTS[2] : WARM[1]) * MEAN[style] * mix(${glsl(HELD.thick)}, ${glsl(HELD.melted)}, beside) * min(mood, ${glsl(MOOD.most)}) * windowed * opened * (1.0 - solid) * (tower ? thins * towerHeap(vFacade.x, vFacade.y / size.y, seed) : 1.0);
  float fades = tower ? mix(${span(RHYTHM.thin.level)}, climbs) * mix(1.0, ${glsl(RHYTHM.sinks.lamps)}, sinks) : 1.0;
  totalEmissiveRadiance += mix(mean, glow * seen + tint * reveal * lit * level * trade * (door > 0.5 ? mix(${span(shopGlass.doorGlow)}, porch * porch) : 1.0) * (shop ? ${glsl(FACADE.reveal.shop)} : ${glsl(FACADE.reveal.room)}), crisp) * lamps * fades;
  totalEmissiveRadiance += ${vec(FACADE_LIGHT.blind)} * blind * seen * crisp * (1.0 - nightfall) * (1.0 - uTurn);
  totalEmissiveRadiance += cityMirror(ray, leaned, streetLight, mix(${glsl(mirror.pane)}, ${glsl(mirror.glass)}, office), crisp) * own * own * facadeGlass * nightfall * (tower ? mix(${span(RHYTHM.thin.mirror)}, climbs) * mix(1.0, ${glsl(RHYTHM.sinks.wall)}, sinks) : 1.0);
  totalEmissiveRadiance += diffuseColor.rgb * (1.0 - facadeGlass) * (streetLight + ${vec(FOOT.light)} * band * exp(-abs(foot - ${glsl(FOOT.glass[1])}) / ${glsl(FOOT.reach)}) * lamps);
  if (!shop && vTag.z > ${glsl((FACADE.flood.tag + FACADE.nearTag) / 2)} && style != ${styleIndex('party')}) {
    float climbs = max(vFacade.y, 0.0), beam = ${glsl(FLOOD.wide)} + ${glsl(FLOOD.opens)} * climbs, apart = (0.5 - abs(inside.x - 0.5)) * size.x;
    totalEmissiveRadiance += diffuseColor.rgb * (1.0 - facadeGlass) * ${vec(FLOOD.colour)} * mix(${glsl(FLOOD.melted)}, exp(-apart * apart / (beam * beam)), crisp) * (1.0 - exp(-climbs / ${glsl(FLOOD.base)})) * exp(-climbs / ${glsl(FLOOD.fall)}) * nightfall;
  }
  totalEmissiveRadiance += diffuseColor.rgb * ${vec(FACADE.wash)} * beside * exp(-max(vMirage.y - 2.0, 0.0) * 0.13) * (1.0 - uBaked);
  ${fireOnWall(`mix(${glsl(mirror.pane)}, ${glsl(mirror.glass)}, office)`)}
}
${FIRE_END}`;

export function facadeMaterial(shared: MirageUniforms, key: string, options: FinishOptions): THREE.MeshStandardMaterial {
  const maps = surfaceMaps('concrete', 1 / 4);
  return finish(new THREE.MeshStandardMaterial({ map: maps.map, normalMap: maps.normalMap, normalScale: new THREE.Vector2(0.5, 0.5), color: new THREE.Color().setScalar(FACADE.paint), vertexColors: true, roughness: 0.86 }), shared, key, {
    ...options, uniforms: { ...options.uniforms, uPointScale: POINT_SCALE, tRooms: { value: roomSheet() }, tBrick: { value: tiledTexture(surfaceUrl('brick', 'diff'), true, 1, 1) } }, declare: DECLARE, carry: FACADE_HOURS, fragment: FRAGMENT, vertex: VERTEX,
    ...(options.baked === true ? { lit: FACADE_LIT } : {}),
  });
}
