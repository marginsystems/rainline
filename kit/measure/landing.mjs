const root = process.argv[2];
const plan = await import(`${root}/src/world/mirage/launch-plan.ts`);
for (const speed of [26, 36, 50, 62, 68]) {
  let state = null, first = null, down = null, worst = 0, before = null;
  for (let station = 540; station < 1800; station += speed / 60) {
    state = plan.stepLaunch(state, { dt: 1 / 60, lap: 2, station, speed });
    const pose = plan.poseAt(state);
    if (!pose.booster) continue;
    first ??= { station, height: pose.height };
    if (before !== null) worst = Math.max(worst, Math.abs(pose.height - before));
    before = pose.height;
    if (!down && pose.height === 0) down = station;
  }
  console.log(speed, 'm/s in at', first?.station.toFixed(0), first?.height.toFixed(0), 'm, down at', down?.toFixed(0), 'largest step', worst.toFixed(2));
}
