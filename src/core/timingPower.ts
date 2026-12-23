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
