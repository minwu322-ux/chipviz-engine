import { describe, expect, it } from 'vitest';
import { floorplan } from './floorplan';
import { hasOverlaps, placeCells } from './placement';
import { routeAStar, routeMany } from './router';
import { elmoreDelay, solveIRDrop } from './timingPower';

describe('floorplanning', () => {
  it('is deterministic, finite and reports monotonically best history', () => {
    const args = [
      [
        { id: 'a', width: 4, height: 3 },
        { id: 'b', width: 3, height: 5 },
      ],
      [{ pins: ['a', 'b'] }],
      100,
      42,
    ] as const;
    const a = floorplan(...args),
      b = floorplan(...args);
    expect(a).toEqual(b);
    expect(a.area).toBeGreaterThan(0);
    expect(a.history.every((v, i) => i === 0 || v <= a.history[i - 1]!)).toBe(true);
  });
  it('handles empty and rejects invalid input', () => {
    expect(floorplan([]).area).toBe(0);
    expect(() => floorplan([{ id: 'x', width: 0, height: 1 }])).toThrow();
    expect(() =>
      floorplan([
        { id: 'x', width: 1, height: 1 },
        { id: 'x', width: 1, height: 1 },
      ]),
    ).toThrow();
  });
});
describe('placement', () => {
  it('legalizes non-overlapping cells within bounds', () => {
    const p = placeCells(
      Array.from({ length: 8 }, (_, i) => ({ id: `c${i}`, width: 2, height: 2, x: i, y: i })),
      { width: 12, height: 8, rowHeight: 2, siteWidth: 1 },
    );
    expect(hasOverlaps(p)).toBe(false);
    expect(p.every((c) => c.x >= 0 && c.y >= 0 && c.x + c.width <= 12 && c.y + c.height <= 8)).toBe(
      true,
    );
  });
  it('rejects unplaceable cells', () => {
    expect(() =>
      placeCells(
        [
          { id: 'x', width: 4, height: 4 },
          { id: 'y', width: 4, height: 4 },
        ],
        { width: 4, height: 4, rowHeight: 4 },
      ),
    ).toThrow();
  });
});
describe('routing', () => {
  it('finds valid path around obstacles and handles blocked endpoint', () => {
    const blocked = [
      { x: 1, y: 0, layer: 0 },
      { x: 1, y: 1, layer: 0 },
    ];
    const p = routeAStar(
      { x: 0, y: 0, layer: 0 },
      { x: 2, y: 0, layer: 0 },
      { width: 3, height: 2, layers: 2, blocked },
    );
    expect(p).not.toBeNull();
    for (let i = 1; i < p!.length; i++) {
      const a = p![i - 1]!,
        b = p![i]!;
      expect(Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.layer - b.layer)).toBe(1);
      expect(blocked.some((q) => q.x === b.x && q.y === b.y && q.layer === b.layer)).toBe(false);
    }
  });
  it('returns null and updates congestion for routed nets', () => {
    expect(
      routeAStar(
        { x: 0, y: 0, layer: 0 },
        { x: 2, y: 0, layer: 0 },
        { width: 3, height: 1, layers: 1, blocked: [{ x: 1, y: 0, layer: 0 }] },
      ),
    ).toBeNull();
    const r = routeMany(
      [
        [
          { x: 0, y: 0, layer: 0 },
          { x: 2, y: 0, layer: 0 },
        ],
      ],
      { width: 3, height: 1, layers: 1 },
    );
    expect(r.routes[0]).not.toBeNull();
    expect(r.congestion.size).toBeGreaterThan(0);
  });
});
describe('timing and power', () => {
  it('Elmore delay increases with wire length and load', () => {
    const base = elmoreDelay({ length: 10, resistancePerUnit: 2, capacitancePerUnit: 1 });
    expect(
      elmoreDelay({ length: 20, resistancePerUnit: 2, capacitancePerUnit: 1 }),
    ).toBeGreaterThan(base);
    expect(
      elmoreDelay({ length: 10, resistancePerUnit: 2, capacitancePerUnit: 1, loadCapacitance: 3 }),
    ).toBeGreaterThan(base);
    expect(elmoreDelay({ length: 0, resistancePerUnit: 4, capacitancePerUnit: 3 })).toBe(0);
  });
  it('solves bounded IR-drop map with fixed source boundaries', () => {
    const currents = Array.from({ length: 5 }, () => Array(5).fill(0));
    currents[2]![2] = 1;
    const r = solveIRDrop(5, 5, currents, { sourceVoltage: 1, resistance: 0.1 });
    expect(r.drop[0]!.every((x) => x === 0)).toBe(true);
    expect(r.drop[2]![2]).toBeGreaterThan(0);
    expect(r.voltage.flat().every((x) => x >= 0 && x <= 1)).toBe(true);
    expect(() => solveIRDrop(2, 2, [[0], [0]])).toThrow();
  });
});
