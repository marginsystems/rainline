export interface AdaptiveMesh {
  readonly places: Uint32Array;
  readonly triangles: Uint32Array;
}

type Point = readonly [number, number];

export function adaptiveMesh(heights: Float32Array, size: number, tolerance: (i: number) => number, wanted: (a: number, b: number, c: number) => boolean): AdaptiveMesh {
  const span = size - 1, errors = new Float32Array(size * size), at = (i: number): number => heights[i] ?? 0;
  const halves = span * span * 2 - 2, parents = halves - span * span;
  const corner = (order: number): [number, number, number, number] => {
    let id = order + 2, ax = 0, ay = 0, bx = 0, by = 0, cx = 0, cy = 0;
    if (id & 1) bx = by = cx = span;
    else ax = ay = cy = span;
    while ((id >>= 1) > 1) {
      const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
      if (id & 1) {
        bx = ax; by = ay; ax = cx; ay = cy;
      } else {
        ax = bx; ay = by; bx = cx; by = cy;
      }
      cx = mx; cy = my;
    }
    return [ax, ay, bx, by];
  };
  for (let order = halves - 1; order >= 0; order--) {
    const [ax, ay, bx, by] = corner(order), mx = (ax + bx) >> 1, my = (ay + by) >> 1, cx = mx + my - ay, cy = my + ax - mx, middle = my * size + mx;
    const error = Math.abs((at(ay * size + ax) + at(by * size + bx)) / 2 - at(middle)) / tolerance(middle);
    let worst = Math.max(errors[middle] ?? 0, error);
    if (order < parents) worst = Math.max(worst, errors[((ay + cy) >> 1) * size + ((ax + cx) >> 1)] ?? 0, errors[((by + cy) >> 1) * size + ((bx + cx) >> 1)] ?? 0);
    errors[middle] = worst;
  }
  const slots = new Int32Array(size * size).fill(-1), places: number[] = [], triangles: number[] = [];
  const slot = (i: number): number => {
    let found = slots[i] ?? -1;
    if (found < 0) {
      found = places.length;
      slots[i] = found;
      places.push(i);
    }
    return found;
  };
  const split = (a: Point, b: Point, c: Point): void => {
    const mx = (a[0] + b[0]) >> 1, my = (a[1] + b[1]) >> 1;
    if (Math.abs(a[0] - c[0]) + Math.abs(a[1] - c[1]) > 1 && (errors[my * size + mx] ?? 0) > 1) {
      split(c, a, [mx, my]);
      split(b, c, [mx, my]);
      return;
    }
    const ia = a[1] * size + a[0], ib = b[1] * size + b[0], ic = c[1] * size + c[0];
    if (wanted(ia, ib, ic)) triangles.push(slot(ia), slot(ib), slot(ic));
  };
  split([0, 0], [span, span], [span, 0]);
  split([span, span], [0, 0], [0, span]);
  return { places: Uint32Array.from(places), triangles: Uint32Array.from(triangles) };
}
