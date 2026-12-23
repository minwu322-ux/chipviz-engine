export interface Cell {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  readonly x?: number;
  readonly y?: number;
}
export interface PlacedCell {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  readonly x: number;
  readonly y: number;
}
export interface CellConnection {
  readonly cells: readonly [string, string];
  readonly weight?: number;
}
export interface PlacementOptions {
  readonly width: number;
  readonly height: number;
  readonly rowHeight: number;
  readonly siteWidth?: number;
  readonly iterations?: number;
  readonly connections?: readonly CellConnection[];
}

/** Quadratic spring relaxation followed by deterministic row/site legalization. */
export function placeCells(
  cells: readonly Cell[],
  options: PlacementOptions,
): readonly PlacedCell[] {
  const { width, height, rowHeight } = options;
  const site = options.siteWidth ?? 1;
  const iterations = options.iterations ?? 12;
  if (
    ![width, height, rowHeight, site].every(Number.isFinite) ||
    width <= 0 ||
    height <= 0 ||
    rowHeight <= 0 ||
    site <= 0
  )
    throw new RangeError('placement dimensions must be positive and finite');
  if (!Number.isInteger(iterations) || iterations < 0)
    throw new RangeError('iterations must be a non-negative integer');
  if (
    cells.some(
      (c) =>
        !c.id ||
        !Number.isFinite(c.width) ||
        !Number.isFinite(c.height) ||
        c.width <= 0 ||
        c.height <= 0 ||
        c.width > width ||
        c.height > height,
    )
  )
    throw new RangeError('invalid cell dimensions');
  if (new Set(cells.map((c) => c.id)).size !== cells.length)
    throw new Error('cell ids must be unique');
  const index = new Map(cells.map((cell, i) => [cell.id, i]));
  const links = cells.map(() => [] as { index: number; weight: number }[]);
  for (const connection of options.connections ?? []) {
    const [left, right] = connection.cells;
    const a = index.get(left);
    const b = index.get(right);
    const weight = connection.weight ?? 1;
    if (a === undefined || b === undefined || a === b || !Number.isFinite(weight) || weight <= 0)
      throw new RangeError('connections require distinct known cells and positive finite weights');
    links[a]!.push({ index: b, weight });
    links[b]!.push({ index: a, weight });
  }
  const anchors = cells.map((cell, i) => ({
    x: Math.min(
      width - cell.width / 2,
      Math.max(
        cell.width / 2,
        (cell.x ?? (width * (i + 0.5)) / Math.max(1, cells.length)) + cell.width / 2,
      ),
    ),
    y: Math.min(
      height - cell.height / 2,
      Math.max(cell.height / 2, (cell.y ?? height / 2) + cell.height / 2),
    ),
  }));
  let targets = anchors.map((p) => ({ ...p }));
  for (let step = 0; step < iterations; step++) {
    targets = targets.map((_target, i) => {
      let x = anchors[i]!.x;
      let y = anchors[i]!.y;
      let total = 1;
      for (const link of links[i]!) {
        x += targets[link.index]!.x * link.weight;
        y += targets[link.index]!.y * link.weight;
        total += link.weight;
      }
      return { x: x / total, y: y / total };
    });
  }
  const ordered = cells
    .map((cell, i) => ({ cell, target: targets[i]! }))
    .sort(
      (a, b) =>
        a.target.y - b.target.y || a.target.x - b.target.x || a.cell.id.localeCompare(b.cell.id),
    );
  const result: PlacedCell[] = [];
  const rows = Math.max(1, Math.floor(height / rowHeight));
  for (const { cell, target } of ordered) {
    let bestX = 0;
    let bestY = 0;
    let bestCost = Infinity;
    for (let row = 0; row < rows; row++) {
      const y = row * rowHeight;
      if (y + cell.height > height + 1e-9) continue;
      const lastX = width - cell.width;
      for (let x = 0; x <= lastX + 1e-9; x += site) {
        const xx = Math.min(lastX, Math.round(x / site) * site);
        let overlap = 0;
        for (const placed of result) {
          const dx = Math.min(xx + cell.width, placed.x + placed.width) - Math.max(xx, placed.x);
          const dy = Math.min(y + cell.height, placed.y + placed.height) - Math.max(y, placed.y);
          if (dx > 0 && dy > 0) overlap += dx * dy;
        }
        const distance =
          Math.abs(xx + cell.width / 2 - target.x) + Math.abs(y + cell.height / 2 - target.y);
        const cost = overlap * 1e9 + distance + (row % 2 ? 0.001 : 0);
        if (cost < bestCost) {
          bestCost = cost;
          bestX = xx;
          bestY = y;
        }
      }
    }
    if (!Number.isFinite(bestCost) || bestCost >= 1e9)
      throw new Error(`unable to legalize cell ${cell.id}`);
    result.push({ id: cell.id, width: cell.width, height: cell.height, x: bestX, y: bestY });
  }
  return result;
}

export function hasOverlaps(cells: readonly PlacedCell[]): boolean {
  for (let i = 0; i < cells.length; i++)
    for (let j = i + 1; j < cells.length; j++) {
      const a = cells[i]!;
      const b = cells[j]!;
      if (
        Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x) &&
        Math.min(a.y + a.height, b.y + b.height) > Math.max(a.y, b.y)
      )
        return true;
    }
  return false;
}
