import { describe, expect, it } from 'vitest';
import { floorplan } from './floorplan';
import { hasOverlaps, placeCells } from './placement';
import { routeAStar, routeMany } from './router';
import { elmoreDelay, solveIRDrop } from './timingPower';

describe('expanded deterministic invariants', () => {
  it.each(Array.from({ length: 16 }, (_, i) => i))(
    'floorplan seed %i converges with legal non-overlapping macros',
    (seed) => {
      const specs = Array.from({ length: 5 + (seed % 8) }, (_, i) => ({
        id: `m${i}`,
        width: 3 + ((i + seed) % 9),
        height: 2 + ((i * 3 + seed) % 8),
      }));
      const nets = specs.slice(1).map((m, i) => ({ pins: [specs[i]!.id, m.id] }));
      const result = floorplan(specs, nets, 40 + seed * 3, seed);
      expect(result.convergence).toHaveLength(41 + seed * 3);
      expect(
        result.convergence.every(
          (item, i) =>
            item.iteration === i &&
            Number.isFinite(item.temperature) &&
            Number.isFinite(item.cost) &&
            Number.isFinite(item.hpwl),
        ),
      ).toBe(true);
      expect(result.history.every((value, i) => i === 0 || value <= result.history[i - 1]!)).toBe(
        true,
      );
      for (let i = 0; i < result.macros.length; i++)
        for (let j = i + 1; j < result.macros.length; j++) {
          const a = result.macros[i]!,
            b = result.macros[j]!;
          expect(
            Math.min(a.x + a.width, b.x + b.width) <= Math.max(a.x, b.x) ||
              Math.min(a.y + a.height, b.y + b.height) <= Math.max(a.y, b.y),
          ).toBe(true);
        }
    },
  );
  it.each(Array.from({ length: 18 }, (_, i) => i))(
    'row legalization case %i has zero overlap',
    (seed) => {
      const cells = Array.from({ length: 5 + (seed % 10) }, (_, i) => ({
        id: `c${i}`,
        width: 1 + ((i + seed) % 3),
        height: 2,
        x: (i * 7 + seed) % 17,
        y: (i * 5) % 12,
      }));
      const placed = placeCells(cells, {
        width: 26,
        height: 16,
        rowHeight: 2,
        siteWidth: 1,
        iterations: seed % 5,
      });
      expect(hasOverlaps(placed)).toBe(false);
      expect(
        placed.every((c) => c.x >= 0 && c.y >= 0 && c.x + c.width <= 26 && c.y + c.height <= 16),
      ).toBe(true);
    },
  );
  it.each(Array.from({ length: 14 }, (_, i) => i))(
    'multi-layer router case %i returns legal adjacent path and reroutes reachable nets',
    (seed) => {
      const options = {
        width: 8,
        height: 6,
        layers: 3,
        blocked: [
          { x: 3, y: 2, layer: 0 },
          { x: 3, y: 3, layer: 0 },
        ],
        viaCost: 1 + (seed % 3),
      };
      const start = { x: 0, y: seed % 2, layer: 0 },
        goal = { x: 7, y: 5 - (seed % 2), layer: 2 };
      const path = routeAStar(start, goal, options);
      expect(path).not.toBeNull();
      expect(path![0]).toEqual(start);
      expect(path!.at(-1)).toEqual(goal);
      for (let i = 1; i < path!.length; i++) {
        const a = path![i - 1]!,
          b = path![i]!;
        expect(Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.layer - b.layer)).toBe(1);
        expect(options.blocked.some((p) => p.x === b.x && p.y === b.y && p.layer === b.layer)).toBe(
          false,
        );
      }
      const many = routeMany(
        [
          [start, goal],
          [
            { x: 0, y: 5, layer: 0 },
            { x: 7, y: 0, layer: 2 },
          ],
        ],
        options,
        3,
      );
      expect(many.routes.every((route) => route !== null)).toBe(true);
    },
  );
  it.each(Array.from({ length: 12 }, (_, i) => i))(
    'Elmore topology case %i is monotone and finite',
    (index) => {
      const base = elmoreDelay({
        length: 5 + index,
        resistancePerUnit: 1 + index / 4,
        capacitancePerUnit: 0.5 + index / 8,
      });
      expect(
        elmoreDelay({
          length: 6 + index,
          resistancePerUnit: 1 + index / 4,
          capacitancePerUnit: 0.5 + index / 8,
        }),
      ).toBeGreaterThan(base);
      expect(
        elmoreDelay({
          length: 5 + index,
          resistancePerUnit: 1 + index / 4,
          capacitancePerUnit: 0.5 + index / 8,
          loadCapacitance: 1,
        }),
      ).toBeGreaterThan(base);
      expect(Number.isFinite(base)).toBe(true);
    },
  );
  it.each(Array.from({ length: 12 }, (_, i) => i))(
    'Gauss-Seidel IR grid %i converges within bounds',
    (index) => {
      const width = 5 + (index % 4),
        height = 5 + ((index * 3) % 4);
      const current = Array.from({ length: height }, (_, y) =>
        Array.from({ length: width }, (_, x) =>
          x > 0 && y > 0 && x < width - 1 && y < height - 1 ? (x + y + index) / 30 : 0,
        ),
      );
      const result = solveIRDrop(width, height, current, { resistance: 0.03, tolerance: 1e-8 });
      expect(result.residual).toBeLessThanOrEqual(1e-8);
      expect(result.voltage.flat().every((value) => value >= 0 && value <= 1)).toBe(true);
      expect(result.iterations).toBeGreaterThan(0);
    },
  );
});

describe('critical-path timing and DEF export', () => {
  it('identifies the longest / via-heavy route as the critical path', async () => {
    const { analyzeCriticalPaths } = await import('./timingPower');
    const report = analyzeCriticalPaths([
      [
        { x: 0, y: 0, layer: 0 },
        { x: 2, y: 0, layer: 0 },
      ],
      [
        { x: 0, y: 0, layer: 0 },
        { x: 10, y: 0, layer: 0 },
        { x: 10, y: 0, layer: 1 },
        { x: 10, y: 8, layer: 1 },
      ],
    ]);
    expect(report.criticalNetIndex).toBe(1);
    expect(report.totalVias).toBe(1);
    expect(report.worstDelayPs).toBeGreaterThan(report.netDelays[0]!);
  });

  it('exports valid DEF 5.8 layout text with macros and cells', async () => {
    const { exportDef } = await import('./timingPower');
    const def = exportDef(
      'soc_top',
      100,
      80,
      [{ id: 'M0', x: 5, y: 10, width: 20, height: 15 }],
      [{ id: 'C1', x: 30, y: 20 }],
    );
    expect(def).toContain('VERSION 5.8 ;');
    expect(def).toContain('DIEAREA ( 0 0 ) ( 100 80 ) ;');
    expect(def).toContain('COMPONENTS 2 ;');
    expect(def).toContain('- M0 MACRO_20x15 + FIXED ( 5 10 ) N ;');
    expect(def).toContain('- C1 STDCELL + PLACED ( 30 20 ) N ;');
    expect(def).toContain('END DESIGN');
  });
});
