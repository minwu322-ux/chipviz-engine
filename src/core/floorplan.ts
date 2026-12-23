export interface Macro {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  readonly x: number;
  readonly y: number;
}
export interface MacroSpec {
  readonly id: string;
  readonly width: number;
  readonly height: number;
}
export interface Net {
  readonly pins: readonly string[];
}
export interface FloorplanResult {
  readonly macros: readonly Macro[];
  readonly width: number;
  readonly height: number;
  readonly area: number;
  readonly hpwl: number;
  readonly cost: number;
  readonly history: readonly number[];
  readonly convergence: readonly {
    readonly iteration: number;
    readonly temperature: number;
    readonly cost: number;
    readonly hpwl: number;
  }[];
}
type Leaf = { kind: 'leaf'; id: string; rotated: boolean };
type Cut = { kind: 'cut'; orientation: 'vertical' | 'horizontal'; first: Slice; second: Slice };
type Slice = Leaf | Cut;
interface Layout {
  readonly macros: readonly Macro[];
  readonly width: number;
  readonly height: number;
}
interface Metrics {
  readonly area: number;
  readonly hpwl: number;
  readonly cost: number;
}
const hash = (s: string): number =>
  [...s].reduce((a, c) => Math.imul(a ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);

function cloneTree(node: Slice): Slice {
  return node.kind === 'leaf'
    ? { ...node }
    : {
        kind: 'cut',
        orientation: node.orientation,
        first: cloneTree(node.first),
        second: cloneTree(node.second),
      };
}
function buildTree(ids: readonly string[], random: () => number): Slice {
  if (ids.length === 1) return { kind: 'leaf', id: ids[0]!, rotated: false };
  const middle = Math.ceil(ids.length / 2);
  return {
    kind: 'cut',
    orientation: random() < 0.5 ? 'vertical' : 'horizontal',
    first: buildTree(ids.slice(0, middle), random),
    second: buildTree(ids.slice(middle), random),
  };
}
function leaves(node: Slice, out: Leaf[] = []): Leaf[] {
  if (node.kind === 'leaf') out.push(node);
  else {
    leaves(node.first, out);
    leaves(node.second, out);
  }
  return out;
}
function cuts(node: Slice, out: Cut[] = []): Cut[] {
  if (node.kind === 'cut') {
    out.push(node);
    cuts(node.first, out);
    cuts(node.second, out);
  }
  return out;
}
function pack(node: Slice, specs: ReadonlyMap<string, MacroSpec>, x = 0, y = 0): Layout {
  if (node.kind === 'leaf') {
    const spec = specs.get(node.id)!;
    const width = node.rotated ? spec.height : spec.width;
    const height = node.rotated ? spec.width : spec.height;
    return { macros: [{ id: node.id, width, height, x, y }], width, height };
  }
  const first = pack(node.first, specs, x, y);
  const second =
    node.orientation === 'vertical'
      ? pack(node.second, specs, x + first.width, y)
      : pack(node.second, specs, x, y + first.height);
  if (node.orientation === 'vertical')
    return {
      macros: [...first.macros, ...second.macros],
      width: first.width + second.width,
      height: Math.max(first.height, second.height),
    };
  return {
    macros: [...first.macros, ...second.macros],
    width: Math.max(first.width, second.width),
    height: first.height + second.height,
  };
}
function measure(layout: Layout, nets: readonly Net[]): Metrics {
  let hpwl = 0;
  const byId = new Map(layout.macros.map((m) => [m.id, m]));
  for (const net of nets) {
    const pins = net.pins.map((id) => byId.get(id)).filter((m): m is Macro => m !== undefined);
    if (pins.length > 1) {
      const xs = pins.map((m) => m.x + m.width / 2);
      const ys = pins.map((m) => m.y + m.height / 2);
      hpwl += Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys);
    }
  }
  const area = layout.width * layout.height;
  return { area, hpwl, cost: area + 0.18 * hpwl };
}

/** Deterministic slicing-tree simulated annealing with legal, non-overlapping cuts. */
export function floorplan(
  specs: readonly MacroSpec[],
  nets: readonly Net[] = [],
  iterations = 1200,
  seed = 1,
): FloorplanResult {
  if (!Number.isInteger(iterations) || iterations < 0)
    throw new RangeError('iterations must be a non-negative integer');
  if (
    specs.some(
      (m) =>
        !m.id ||
        !Number.isFinite(m.width) ||
        !Number.isFinite(m.height) ||
        m.width <= 0 ||
        m.height <= 0,
    )
  )
    throw new RangeError('macros require ids and positive finite dimensions');
  if (new Set(specs.map((m) => m.id)).size !== specs.length)
    throw new Error('macro ids must be unique');
  const ids = new Set(specs.map((m) => m.id));
  if (nets.some((n) => n.pins.some((p) => !ids.has(p))))
    throw new Error('net references unknown macro');
  if (specs.length === 0)
    return {
      macros: [],
      width: 0,
      height: 0,
      area: 0,
      hpwl: 0,
      cost: 0,
      history: [0],
      convergence: [{ iteration: 0, temperature: 0, cost: 0, hpwl: 0 }],
    };
  const byId = new Map(specs.map((m) => [m.id, m]));
  let state = seed >>> 0 || 1;
  const random = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  let currentTree = buildTree(
    specs.map((m) => m.id),
    random,
  );
  let currentLayout = pack(currentTree, byId);
  let current = measure(currentLayout, nets);
  let bestLayout = currentLayout;
  let best = current;
  const history = [best.cost];
  const convergence = [
    {
      iteration: 0,
      temperature: Math.max(0.01, Math.sqrt(Math.max(1, current.cost)) * 0.12),
      cost: best.cost,
      hpwl: best.hpwl,
    },
  ];
  for (let step = 0; step < iterations; step++) {
    const candidate = cloneTree(currentTree);
    const candidateLeaves = leaves(candidate);
    const candidateCuts = cuts(candidate);
    const move = random();
    if (move < 0.42 && candidateLeaves.length > 0) {
      const leaf = candidateLeaves[Math.floor(random() * candidateLeaves.length)]!;
      leaf.rotated = !leaf.rotated;
    } else if (move < 0.77 && candidateLeaves.length > 1) {
      const first = Math.floor(random() * candidateLeaves.length);
      let second = Math.floor(random() * (candidateLeaves.length - 1));
      if (second >= first) second++;
      const temp = candidateLeaves[first]!.id;
      candidateLeaves[first]!.id = candidateLeaves[second]!.id;
      candidateLeaves[second]!.id = temp;
    } else if (candidateCuts.length > 0) {
      const cut = candidateCuts[Math.floor(random() * candidateCuts.length)]!;
      cut.orientation = cut.orientation === 'vertical' ? 'horizontal' : 'vertical';
    }
    const candidateLayout = pack(candidate, byId);
    const next = measure(candidateLayout, nets);
    const temperature = Math.max(
      0.01,
      Math.sqrt(Math.max(1, current.cost)) * 0.12 * (1 - step / Math.max(1, iterations)),
    );
    if (next.cost < current.cost || random() < Math.exp((current.cost - next.cost) / temperature)) {
      currentTree = candidate;
      currentLayout = candidateLayout;
      current = next;
    }
    if (current.cost < best.cost) {
      bestLayout = currentLayout;
      best = current;
    }
    history.push(best.cost);
    convergence.push({ iteration: step + 1, temperature, cost: best.cost, hpwl: best.hpwl });
  }
  return {
    macros: bestLayout.macros,
    width: bestLayout.width,
    height: bestLayout.height,
    area: best.area,
    hpwl: best.hpwl,
    cost: best.cost,
    history,
    convergence,
  };
}

export type PresetName = 'tiny' | 'medium' | 'large' | 'ai-tensor-soc' | 'low-power-mcu';
export function presetFloorplan(name: PresetName, iterations = 600): FloorplanResult {
  const count =
    name === 'tiny'
      ? 6
      : name === 'medium'
        ? 16
        : name === 'large'
          ? 36
          : name === 'ai-tensor-soc'
            ? 224
            : 72;
  const specs = Array.from({ length: count }, (_, i) => {
    const macro = name === 'ai-tensor-soc' && i < 16;
    const peripheral = name === 'low-power-mcu' && i < 20;
    return {
      id: macro ? `SRAM${i}` : peripheral ? `PERIPH${i}` : `M${i}`,
      width: macro
        ? 48 + (hash(`w${i}`) % 32)
        : peripheral
          ? 20 + (hash(`w${i}`) % 16)
          : 18 + (hash(`w${i}`) % 24),
      height: macro
        ? 44 + (hash(`h${i}`) % 28)
        : peripheral
          ? 18 + (hash(`h${i}`) % 12)
          : 14 + (hash(`h${i}`) % 27),
    };
  });
  const ids = specs.map((spec) => spec.id);
  const nets = Array.from({ length: count * 2 }, (_, i) => ({
    pins: [ids[i % count]!, ids[(i * 7 + 3) % count]!],
  }));
  return floorplan(specs, nets, iterations, hash(name));
}
