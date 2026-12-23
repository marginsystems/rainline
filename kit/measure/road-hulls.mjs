const root = process.argv[2];
const { TRAFFIC_BODIES, trafficHull } = await import(`${root}/sim/mirage/traffic-bodies.ts`);
const { VEHICLE_MODELS } = await import(`${root}/sim/traffic.ts`);
const { HULL_SIDES } = await import(`${root}/sim/world/hulls.ts`);
for (const kind of ['car', 'van', 'truck', 'bus']) VEHICLE_MODELS[kind].forEach(({ width, length }, palette) => {
  const name = TRAFFIC_BODIES.models[kind][palette], { front, rear, halfWidth } = trafficHull({ kind, palette });
  const ok = name in HULL_SIDES && Math.abs(front - rear - length) < 0.05 && halfWidth * 2 < width && halfWidth * 2 > width - 0.45;
  console.log(ok ? 'ok ' : 'BAD', kind, palette, name, `outline ${(front - rear).toFixed(3)} x ${(halfWidth * 2).toFixed(3)}, box ${length} x ${width}`);
});
