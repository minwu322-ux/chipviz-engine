export interface RCWire {
  readonly length: number;
  readonly resistancePerUnit: number;
  readonly capacitancePerUnit: number;
  readonly loadCapacitance?: number;
}
export function elmoreDelay(wire: RCWire): number {
  if (
    ![
      wire.length,
      wire.resistancePerUnit,
      wire.capacitancePerUnit,
      wire.loadCapacitance ?? 0,
    ].every(Number.isFinite) ||
    wire.length < 0 ||
    wire.resistancePerUnit < 0 ||
    wire.capacitancePerUnit < 0 ||
    (wire.loadCapacitance ?? 0) < 0
  )
    throw new RangeError('RC parameters must be finite and non-negative');
  const r = wire.length * wire.resistancePerUnit;
  const c = wire.length * wire.capacitancePerUnit;
  return r * (c / 2 + (wire.loadCapacitance ?? 0));
}
export interface IRResult {
  readonly voltage: readonly (readonly number[])[];
  readonly drop: readonly (readonly number[])[];
  readonly iterations: number;
  readonly residual: number;
}
export function solveIRDrop(
  width: number,
  height: number,
  current: readonly (readonly number[])[],
  options: {
    readonly resistance?: number;
    readonly sourceVoltage?: number;
    readonly iterations?: number;
    readonly tolerance?: number;
  } = {},
): IRResult {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    current.length !== height ||
    current.some((row) => row.length !== width || row.some((v) => !Number.isFinite(v) || v < 0))
  )
    throw new RangeError('invalid current grid');
  const resistance = options.resistance ?? 0.08,
    source = options.sourceVoltage ?? 1,
    limit = options.iterations ?? 500,
    tol = options.tolerance ?? 1e-7;
  if (
    !Number.isFinite(resistance) ||
    resistance < 0 ||
    !Number.isFinite(source) ||
    source < 0 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    tol < 0
  )
    throw new RangeError('invalid solver options');
  const v = Array.from({ length: height }, () => Array<number>(width).fill(source));
  let residual = 0,
    done = 0;
  for (; done < limit; done++) {
    residual = 0;
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        if (x === 0 || y === 0 || x === width - 1 || y === height - 1) continue;
        const next = Math.max(
          0,
          (v[y]![x - 1]! +
            v[y]![x + 1]! +
            v[y - 1]![x]! +
            v[y + 1]![x]! -
            resistance * current[y]![x]!) /
            4,
        );
        residual = Math.max(residual, Math.abs(next - v[y]![x]!));
        v[y]![x] = next;
      }
    if (residual <= tol) {
      done++;
      break;
    }
  }
  return {
    voltage: v.map((row) => row.slice()),
    drop: v.map((row) => row.map((a) => source - a)),
    iterations: done,
    residual,
  };
}

export interface RoutePoint {
  readonly x: number;
  readonly y: number;
  readonly layer: number;
}
export interface PlacedMacroLike {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
export interface PlacedCellLike {
  readonly id: string;
  readonly x: number;
  readonly y: number;
}
export interface CriticalPathReport {
  readonly netDelays: readonly number[];
  readonly criticalNetIndex: number;
  readonly worstDelayPs: number;
  readonly totalWirelength: number;
  readonly totalVias: number;
}
export function analyzeCriticalPaths(
  routes: readonly (readonly RoutePoint[] | null)[],
  rPerUnit = 0.45,
  cPerUnit = 0.25,
): CriticalPathReport {
  const netDelays: number[] = [];
  let totalWirelength = 0;
  let totalVias = 0;
  let criticalNetIndex = -1;
  let worstDelayPs = 0;
  routes.forEach((route, idx) => {
    if (!route || route.length < 2) {
      netDelays.push(0);
      return;
    }
    let len = 0;
    let vias = 0;
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1]!;
      const b = route[i]!;
      len += Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
      if (a.layer !== b.layer) vias++;
    }
    totalWirelength += len;
    totalVias += vias;
    const delay =
      elmoreDelay({
        length: len,
        resistancePerUnit: rPerUnit,
        capacitancePerUnit: cPerUnit,
        loadCapacitance: 0.5 + vias * 0.4,
      }) +
      vias * 1.8;
    netDelays.push(delay);
    if (delay > worstDelayPs) {
      worstDelayPs = delay;
      criticalNetIndex = idx;
    }
  });
  return { netDelays, criticalNetIndex, worstDelayPs, totalWirelength, totalVias };
}
export function exportDef(
  designName: string,
  width: number,
  height: number,
  macros: readonly PlacedMacroLike[],
  cells: readonly PlacedCellLike[],
): string {
  const lines = [
    'VERSION 5.8 ;',
    `DESIGN ${designName} ;`,
    'UNITS DISTANCE MICRONS 1000 ;',
    `DIEAREA ( 0 0 ) ( ${Math.round(width)} ${Math.round(height)} ) ;`,
    `COMPONENTS ${macros.length + cells.length} ;`,
  ];
  for (const m of macros) {
    lines.push(
      `  - ${m.id} MACRO_${Math.round(m.width)}x${Math.round(m.height)} + FIXED ( ${Math.round(m.x)} ${Math.round(m.y)} ) N ;`,
    );
  }
  for (const c of cells) {
    lines.push(`  - ${c.id} STDCELL + PLACED ( ${Math.round(c.x)} ${Math.round(c.y)} ) N ;`);
  }
  lines.push('END COMPONENTS', 'END DESIGN');
  return lines.join('\n') + '\n';
}
