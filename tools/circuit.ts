import { buildTrack, MIDNIGHT_LOOP } from '../sim/track.ts';
import { planSkyline } from '../src/world/skyline.ts';
import { planCircuitBuildings } from '../src/world/circuit-buildings.ts';
import { circuitLighting } from '../src/world/scenery.ts';
import { VOLUME } from '../src/world/circuit-light.ts';

const track = buildTrack(MIDNIGHT_LOOP);
const skyline = planSkyline(track);
const plans = skyline.streetBlocks.map(block => planCircuitBuildings([block]));
const towers = [...skyline.boxes, ...plans.flatMap(plan => plan.upper)];
const { structure, tubes, lampHeads } = circuitLighting(track);
const street = [...structure.slice(lampHeads.length * 2), ...tubes.slice(lampHeads.length)].map(({ sample, lateral, y, scale, colour }) => ({
  x: sample.x + sample.nx * lateral, z: sample.z + sample.nz * lateral, y,
  yaw: Math.atan2(sample.tx, sample.tz), size: scale, colour,
}));
console.log(JSON.stringify({ towers, plans, street, track, volume: VOLUME }));
