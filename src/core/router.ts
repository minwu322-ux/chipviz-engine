export interface Point {
  readonly x: number;
  readonly y: number;
  readonly layer: number;
}
export interface RouteOptions {
  readonly width: number;
  readonly height: number;
  readonly layers: number;
  readonly blocked?: readonly Point[];
  readonly congestion?: ReadonlyMap<string, number>;
  readonly viaCost?: number;
  readonly congestionWeight?: number;
}
const key = (point: Point): string => `${point.x},${point.y},${point.layer}`;
function validate(options: RouteOptions): void {
  if (
    ![options.width, options.height, options.layers].every(Number.isInteger) ||
    options.width <= 0 ||
    options.height <= 0 ||
    options.layers <= 0
  )
    throw new RangeError('grid dimensions must be positive integers');
  if (options.viaCost !== undefined && (!Number.isFinite(options.viaCost) || options.viaCost < 0))
    throw new RangeError('via cost must be finite and non-negative');
  if (
    options.congestionWeight !== undefined &&
    (!Number.isFinite(options.congestionWeight) || options.congestionWeight < 0)
  )
    throw new RangeError('congestion weight must be finite and non-negative');
  if (
    options.congestion &&
    [...options.congestion.values()].some((value) => !Number.isFinite(value) || value < 0)
  )
    throw new RangeError('congestion must be finite and non-negative');
}

/** Multi-layer A* over four planar steps and adjacent-layer via transitions. */
export function routeAStar(
  start: Point,
  goal: Point,
  options: RouteOptions,
): readonly Point[] | null {
  validate(options);
  const { width, height, layers } = options;
  const valid = (point: Point): boolean =>
    Number.isInteger(point.x) &&
    Number.isInteger(point.y) &&
    Number.isInteger(point.layer) &&
    point.x >= 0 &&
    point.y >= 0 &&
    point.x < width &&
    point.y < height &&
    point.layer >= 0 &&
    point.layer < layers;
  if (!valid(start) || !valid(goal)) throw new RangeError('route endpoint outside grid');
  const blocked = new Set((options.blocked ?? []).map(key));
  const startKey = key(start);
  const goalKey = key(goal);
  blocked.delete(startKey);
  blocked.delete(goalKey);
  const viaCost = options.viaCost ?? 3;
  const congestionWeight = options.congestionWeight ?? 1;
  const heuristic = (point: Point): number =>
    Math.abs(point.x - goal.x) +
    Math.abs(point.y - goal.y) +
    Math.abs(point.layer - goal.layer) * viaCost;
  const open: Point[] = [start];
  const cameFrom = new Map<string, string>();
  const costs = new Map<string, number>([[startKey, 0]]);
  const estimates = new Map<string, number>([[startKey, heuristic(start)]]);
  const closed = new Set<string>();
  while (open.length > 0) {
    let bestIndex = 0;
    for (let i = 1; i < open.length; i++)
      if (
        (estimates.get(key(open[i]!)) ?? Infinity) <
        (estimates.get(key(open[bestIndex]!)) ?? Infinity)
      )
        bestIndex = i;
    const current = open.splice(bestIndex, 1)[0]!;
    const currentKey = key(current);
    if (currentKey === goalKey) {
      const path: Point[] = [current];
      let cursor = currentKey;
      while (cameFrom.has(cursor)) {
        cursor = cameFrom.get(cursor)!;
        const [x, y, layer] = cursor.split(',').map(Number);
        path.push({ x: x!, y: y!, layer: layer! });
      }
      return path.reverse();
    }
    closed.add(currentKey);
    const neighbors: Point[] = [
      { ...current, x: current.x + 1 },
      { ...current, x: current.x - 1 },
      { ...current, y: current.y + 1 },
      { ...current, y: current.y - 1 },
      { ...current, layer: current.layer + 1 },
      { ...current, layer: current.layer - 1 },
    ];
    for (const next of neighbors) {
      const nextKey = key(next);
      if (!valid(next) || blocked.has(nextKey) || closed.has(nextKey)) continue;
      const isVia = next.layer !== current.layer;
      const stepCost =
        (isVia ? viaCost : 1) + congestionWeight * (options.congestion?.get(nextKey) ?? 0);
      const candidateCost = costs.get(currentKey)! + stepCost;
      if (candidateCost < (costs.get(nextKey) ?? Infinity)) {
        cameFrom.set(nextKey, currentKey);
        costs.set(nextKey, candidateCost);
        estimates.set(nextKey, candidateCost + heuristic(next));
        if (!open.some((point) => key(point) === nextKey)) open.push(next);
      }
    }
  }
  return null;
}

/** Routes nets in sequence, then rips up and re-routes with negotiated congestion penalties. */
export function routeMany(
  nets: readonly (readonly [Point, Point])[],
  options: RouteOptions,
  iterations = 4,
): {
  readonly routes: readonly (readonly Point[] | null)[];
  readonly congestion: ReadonlyMap<string, number>;
} {
  validate(options);
  if (!Number.isInteger(iterations) || iterations < 1)
    throw new RangeError('routing iterations must be a positive integer');
  const baseline = new Map(options.congestion);
  let routes: (readonly Point[] | null)[] = nets.map(() => null);
  let occupancy = new Map(baseline);
  const adjust = (path: readonly Point[] | null, amount: number): void => {
    if (!path) return;
    for (const point of path) {
      const pointKey = key(point);
      const next = (occupancy.get(pointKey) ?? 0) + amount;
      if (next <= 0) occupancy.delete(pointKey);
      else occupancy.set(pointKey, next);
    }
  };
  for (let round = 0; round < iterations; round++) {
    const order = nets
      .map((_, i) => i)
      .sort((a, b) => (routes[b]?.length ?? 0) - (routes[a]?.length ?? 0) || a - b);
    let changed = false;
    for (const index of order) {
      const previous = routes[index]!;
      adjust(previous, -1);
      const [start, goal] = nets[index]!;
      const next = routeAStar(start, goal, { ...options, congestion: occupancy });
      routes[index] = next;
      adjust(next, 1);
      if (previous?.map(key).join('|') !== next?.map(key).join('|')) changed = true;
    }
    if (!changed && round > 0) break;
  }
  return { routes, congestion: occupancy };
}
