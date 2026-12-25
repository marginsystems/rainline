import { span } from './facade-light.ts';
import { styleIndex } from './facade-styles.ts';
import { glslNumber as glsl, glslVector as vec } from './glsl.ts';

export const RHYTHM = {
  pairs: 0.46,
  transom: { share: 0.42, at: 0.76 },
  sill: [-0.08, 0.17],
  jamb: [-0.05, 0.06],
  tones: [[1.08, 1, 0.88], [0.8, 0.86, 0.94], [0.98, 0.84, 0.72], [0.7, 0.7, 0.68]],
  belt: { every: [4, 5], high: [0.7, 1.35], pale: [0.34, 0.325, 0.3], dark: [0.055, 0.056, 0.06], dim: 0.42, stone: 1.24, melts: [0.7, 1.8] },
  plant: { share: 0.8, from: 7, among: 9, storeys: 2, slat: 0.44, colour: [0.15, 0.15, 0.152], tone: [0.35, 1.1], melts: [0.2, 0.5], post: 0.09, rails: 3, rail: 0.1, rise: 0.8 },
  group: { share: 0.7, every: [3, 3] },
  heap: { wide: 9, tall: 2.6, over: [0.3, 0.7], share: [0.12, 1.88] },
  thin: { rise: [12, 112], share: [1.55, 0.8], level: [1.25, 0.74], mirror: [1.3, 0.42] },
  sinks: { away: [150, 620], lamps: 0.6, wall: 0.72 },
  whole: { used: 0.8, team: [0.45, 1.1] },
  flight: { dark: 0.5, wide: 0.07, melts: [0.16, 0.4], idle: 0.26, dim: 0.22, half: 0.5, wall: 0.08 },
  hold: { average: 0.45, peak: 0.9 },
  cord: [0.011, 0.012, 0.015],
} as const;

const { pairs, transom, sill, jamb, tones, belt, plant, group, heap, thin, sinks, whole, flight, hold, cord } = RHYTHM, CURTAIN = styleIndex('curtain'), RIBBON = styleIndex('ribbon'), BRICK = styleIndex('brick'), STONE = styleIndex('stone'), GRID = styleIndex('grid');

const part = (value: number): number => value - Math.floor(value);

export const heldGlow = (pattern: number, strength: number, held: number): number => {
  const calmed = pattern * strength / (1 + held * strength * hold.average);
  return calmed / (1 + hold.peak * calmed);
};
export const beltEvery = (seed: number): number => belt.every[0] + Math.floor(part(seed * 33.7) * belt.every[1]);
export const plantFrom = (seed: number): number => plant.from + Math.floor(part(seed * 59.1) * plant.among);

export const TOWER_GLSL = `float towerHold(float strength, float held){ return strength / (1.0 + held * strength * ${glsl(hold.average)}); }
float towerHeap(float across, float storey, float seed){ return mix(${span(heap.share)}, smoothstep(${span(heap.over)}, mirrorNoise(vec2(across / ${glsl(heap.wide)} + seed * 31.0, storey / ${glsl(heap.tall)} + seed * 17.0)))); }
const vec3 TOWERTONES[${tones.length}] = vec3[${tones.length}](${tones.map(vec).join(', ')});`;

export const TOWER_KIND = `bool tower = beside < 0.5 && !shop && !lobby && style != ${styleIndex('party')}, glazed = tower && (style == ${CURTAIN} || style == ${RIBBON});
  float pairs = glazed && fract(seed * 47.9) < ${glsl(pairs)} ? 2.0 : 1.0, shifted = pairs > 1.5 && style == ${CURTAIN} ? BAY[style] : 0.0;`;

export const TOWER_PLAN = `float belt = 0.0, plant = 0.0, opened = 1.0, climbs = smoothstep(${span(thin.rise)}, vMirage.y - sunk), thins = tower ? mix(${span(thin.share)}, smoothstep(${span(thin.rise)}, cell.y * size.y)) : 1.0;
  if (tower) {
    float lift = OFFICE[style] * mix(${span(sill)}, fract(seed * 71.3)), narrow = glazed ? 0.0 : mix(${span(jamb)}, fract(seed * 81.1)), every = (${glsl(belt.every[0])} + floor(fract(seed * 33.7) * ${glsl(belt.every[1])})) * size.y, beltHigh = mix(${span(belt.high)}, fract(seed * 91.7));
    low += vec2(narrow, lift) * size;
    high.x -= narrow * size.x;
    opened = 1.0 - lift / max(HEAD[style] - SILL[style], 0.1);
    float beltAt = mod(vFacade.y + floor(seed * 11.0) * size.y + every * 0.5, every) - every * 0.5;
    belt = smoothstep(-soft.y, soft.y, beltAt) * (1.0 - smoothstep(beltHigh - soft.y, beltHigh + soft.y, beltAt)) * (1.0 - smoothstep(${span(belt.melts)}, soft.y / beltHigh));
    float plantLow = (${glsl(plant.from)} + floor(fract(seed * 59.1) * ${glsl(plant.among)})) * size.y;
    plant = (glazed || style == ${GRID} ? 1.0 : 0.0) * step(fract(seed * 29.7), ${glsl(plant.share)}) * smoothstep(plantLow - soft.y, plantLow + soft.y, vFacade.y) * (1.0 - smoothstep(plantLow + ${glsl(plant.storeys)} * size.y - soft.y, plantLow + ${glsl(plant.storeys)} * size.y + soft.y, vFacade.y));
    if ((style == ${BRICK} || style == ${STONE}) && fract(seed * 63.9) < ${glsl(group.share)}) {
      float grouped = ${glsl(group.every[0])} + floor(fract(seed * 27.1) * ${glsl(group.every[1])});
      blank = step(mod(floor(cell.x * 0.5) + floor(seed * 5.0), grouped), 0.5);
      opened *= 1.0 - 1.0 / grouped;
    }
  }
  float solid = max(belt, plant);`;

export const TOWER_SKIN = `if (tower) {
    diffuseColor.rgb *= glazed ? vec3(1.0) : TOWERTONES[int(fract(seed * 53.3) * ${glsl(tones.length - 0.01)})];
    diffuseColor.rgb = mix(diffuseColor.rgb, glazed ? mix(${vec(belt.dark)}, ${vec(belt.pale)}, step(${glsl(belt.dim)}, fract(seed * 13.3))) * (0.7 + 0.6 * cloud) : diffuseColor.rgb * ${glsl(belt.stone)}, belt);
    float slat = fract(vFacade.y / ${glsl(plant.slat)}), slatted = 1.0 - smoothstep(${span(plant.melts)}, soft.y / ${glsl(plant.slat)}), post = 1.0 - smoothstep(${glsl(plant.post)} - soft.x, ${glsl(plant.post)} + soft.x, (0.5 - abs(inside.x - 0.5)) * size.x), third = size.y / ${glsl(plant.rails)}, rail = 1.0 - smoothstep(${glsl(plant.rail)} - soft.y, ${glsl(plant.rail)} + soft.y, (0.5 - abs(fract(vFacade.y / third) - 0.5)) * third);
    diffuseColor.rgb = mix(diffuseColor.rgb, ${vec(plant.colour)} * mix(${glsl((plant.tone[0] + plant.tone[1]) / 2)}, mix(${span(plant.tone)}, slat), slatted) * (1.0 + ${glsl(plant.rise)} * max(post, rail) * crisp), plant);
    diffuseColor.rgb *= mix(1.0, ${glsl(sinks.wall)}, sinks);
  }`;

export const TOWER_SINKS = `float sinks = tower ? smoothstep(${span(sinks.away)}, distance(vMirage.xz, cameraPosition.xz)) * nightfall : 0.0;`;

export const TOWER_FLIGHT = `float flight = abs(pane.y - mix(pane.x, 1.0 - pane.x, step(0.5, fract(cell.y * 0.5)))), flights = 1.0 - smoothstep(${span(flight.melts)}, footprint), landingLamp = mix(${glsl(flight.dim)}, 1.0, step(${glsl(flight.idle)}, facadeHash(vec2(cell.y, seed * 67.0))));`;

export const FLIGHT_SHADE = `landingLamp * mix(1.0, mix(${glsl(flight.dark)}, 1.0, smoothstep(${glsl(flight.wide)}, ${glsl(flight.wide)} * 2.0 + soft.y / wide.y, flight)), flights) * mix(1.0, ${glsl(flight.wall)}, smoothstep(${glsl(flight.half)} - soft.x, ${glsl(flight.half)} + soft.x, abs(pane.x - 0.5) * wide.x))`;

export const WHOLE_LEVEL = `mix(${span(whole.team)}, facadeHash(vec2(team, cell.y) + 57.0))`;
