import React, { useMemo, useState } from 'react';
import { Activity, Cpu, Layers3, Moon, Sun, Zap } from 'lucide-react';
import { presetFloorplan, type PresetName } from '../core/floorplan';
import { placeCells } from '../core/placement';
import { routeMany, type Point } from '../core/router';
import { analyzeCriticalPaths, exportDef, solveIRDrop } from '../core/timingPower';

const layers = [
  'Macros',
  'Cells',
  'Metal1',
  'Metal2',
  'Metal3',
  'Vias',
  'Congestion',
  'IR-Drop',
] as const;
type Layer = (typeof layers)[number];
const gridWidth = 32;
const gridHeight = 24;

function routeSegments(route: readonly Point[], layer: number): readonly (readonly Point[])[] {
  const output: Point[][] = [];
  let segment: Point[] = [];
  for (const point of route) {
    if (point.layer === layer) segment.push(point);
    else if (segment.length > 1) {
      output.push(segment);
      segment = [];
    } else segment = [];
  }
  if (segment.length > 1) output.push(segment);
  return output;
}

export function App(): React.JSX.Element {
  const [preset, setPreset] = useState<PresetName>('medium');
  const [step, setStep] = useState(500);
  const [active, setActive] = useState<Set<Layer>>(new Set(layers));
  const [light, setLight] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [hoveredNet, setHoveredNet] = useState<number | null>(null);
  const [congestionWeight, setCongestionWeight] = useState<number>(1.8);
  const [showCritical, setShowCritical] = useState<boolean>(true);
  const [exportStatus, setExportStatus] = useState<string>('');
  const result = useMemo(() => presetFloorplan(preset, step), [preset, step]);
  const cells = useMemo(
    () =>
      placeCells(
        Array.from({ length: 45 }, (_, i) => ({
          id: `C${i}`,
          width: 2 + (i % 3),
          height: 2,
          x: (i * 17) % Math.max(1, result.width),
          y: (i * 11) % Math.max(1, result.height),
        })),
        { width: result.width, height: result.height, rowHeight: 3, siteWidth: 1, iterations: 8 },
      ),
    [result.width, result.height],
  );
  const routing = useMemo(() => {
    const macros = result.macros;
    const nets = macros.slice(0, Math.min(12, macros.length - 1)).map((macro, i) => {
      const other = macros[i + 1]!;
      const point = (x: number, y: number): Point => ({
        x: Math.max(0, Math.min(gridWidth - 1, Math.round((x / result.width) * (gridWidth - 1)))),
        y: Math.max(
          0,
          Math.min(gridHeight - 1, Math.round((y / result.height) * (gridHeight - 1))),
        ),
        layer: 0,
      });
      return [
        point(macro.x + macro.width / 2, macro.y + macro.height / 2),
        point(other.x + other.width / 2, other.y + other.height / 2),
      ] as const;
    });
    return routeMany(
      nets,
      { width: gridWidth, height: gridHeight, layers: 3, viaCost: 2.5, congestionWeight },
      3,
    );
  }, [result, congestionWeight]);
  const timing = useMemo(() => analyzeCriticalPaths(routing.routes), [routing.routes]);
  const handleExportDef = (): void => {
    const defText = exportDef(`chipviz_${preset}`, result.width, result.height, result.macros, cells);
    const blob = new Blob([defText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chipviz-${preset}.def`;
    a.click();
    URL.revokeObjectURL(url);
    setExportStatus(`Exported ${result.macros.length + cells.length} components`);
  };
  const ir = useMemo(() => {
    const gw = 12;
    const gh = 10;
    const grid = Array.from({ length: gh }, () => Array<number>(gw).fill(0.02));
    const maxW = Math.max(1, result.width);
    const maxH = Math.max(1, result.height);
    for (const m of result.macros) {
      const cx = Math.min(gw - 1, Math.max(0, Math.floor(((m.x + m.width / 2) / maxW) * gw)));
      const cy = Math.min(gh - 1, Math.max(0, Math.floor(((m.y + m.height / 2) / maxH) * gh)));
      const density = Math.min(0.45, 0.08 + (m.width * m.height) / Math.max(1, result.area) * 1.4);
      grid[cy]![cx] = Math.min(0.6, grid[cy]![cx]! + density);
    }
    return solveIRDrop(gw, gh, grid);
  }, [result]);
  const toggle = (layer: Layer): void =>
    setActive((previous) => {
      const next = new Set(previous);
      if (next.has(layer)) next.delete(layer);
      else next.add(layer);
      return next;
    });
  const scale = Math.min(620 / Math.max(1, result.width), 405 / Math.max(1, result.height));
  const toCanvas = (point: Point): string =>
    `${(point.x * result.width * scale) / (gridWidth - 1)},${(point.y * result.height * scale) / (gridHeight - 1)}`;
  const maxDrop = Math.max(...ir.drop.flat());
  const congestion = [...routing.congestion.entries()]
    .map(([key, count]) => ({ point: key.split(',').map(Number), count }))
    .filter((item) => item.count > 1);

  return (
    <main className="studio" data-theme={light ? 'light' : 'dark'}>
      <header className="top">
        <div className="brand">
          <div className="brand-icon">
            <Cpu size={21} />
          </div>
          <div>
            <b>
              CHIPVIZ<span> / ENGINE</span>
            </b>
            <small>PHYSICAL DESIGN STUDIO</small>
          </div>
        </div>
        <div className="top-right">
          <span className="status">
            <i /> ENGINE READY
          </span>
          <button
            className="icon-button"
            onClick={() => setLight(!light)}
            aria-label="Toggle color theme"
          >
            {light ? <Moon size={17} /> : <Sun size={17} />}
          </button>
        </div>
      </header>
      <div className="workspace">
        <aside className="sidebar">
          <section>
            <div className="eyebrow">DESIGN INPUT</div>
            <label className="field-label" htmlFor="preset">
              Benchmark preset
            </label>
            <select
              id="preset"
              value={preset}
              onChange={(event) => setPreset(event.target.value as typeof preset)}
            >
              <option value="tiny">Tiny · 6 macros</option>
              <option value="medium">Medium · 16 macros</option>
              <option value="large">Large · 36 macros</option>
              <option value="ai-tensor-soc">AI Tensor SoC · SRAM macros / 224 blocks</option>
              <option value="low-power-mcu">Low-Power MCU · peripheral ring / 72 blocks</option>
            </select>
            <div className="runline">
              <span className="live-dot" /> Simulated annealing
            </div>
            <label className="field-label slider-label" htmlFor="iterations">
              <span>Iterations</span>
              <span className="tabular-nums">{step.toLocaleString()}</span>
            </label>
            <input
              id="iterations"
              type="range"
              min="0"
              max="1800"
              step="25"
              value={step}
              onChange={(event) => setStep(Number(event.target.value))}
            />
            <button
              className="primary"
              onClick={() => setStep((value) => (value >= 1800 ? 0 : value + 200))}
            >
              <Activity size={16} /> Advance optimization
            </button>
            <label className="field-label slider-label" htmlFor="cong-weight">
              <span>Congestion weight</span>
              <span className="tabular-nums">{congestionWeight.toFixed(1)}</span>
            </label>
            <input
              id="cong-weight"
              type="range"
              min="0.5"
              max="4.0"
              step="0.1"
              value={congestionWeight}
              onChange={(event) => setCongestionWeight(Number(event.target.value))}
            />
            <button className="layer" onClick={() => setShowCritical((v) => !v)}>
              <span className="swatch" style={{ background: '#fb7185' }} />
              Critical Path
              <span className={`check ${showCritical ? 'checked' : ''}`}>
                {showCritical ? '✓' : ''}
              </span>
            </button>
            <button className="layer" onClick={handleExportDef}>
              Export DEF
            </button>
            {exportStatus && <div className="eyebrow" style={{ marginTop: 4 }}>{exportStatus}</div>}
          </section>
          <section>
            <div className="eyebrow">CANVAS LAYERS</div>
            <div className="layer-list">
              {layers.map((layer, i) => (
                <button
                  key={layer}
                  className="layer"
                  aria-pressed={active.has(layer)}
                  onClick={() => toggle(layer)}
                >
                  <span className={`swatch swatch-${i}`} />
                  {layer}
                  <span className={`check ${active.has(layer) ? 'checked' : ''}`}>
                    {active.has(layer) ? '✓' : ''}
                  </span>
                </button>
              ))}
            </div>
          </section>
          <section className="sidebar-foot">
            <div className="eyebrow">FLOW HEALTH</div>
            <div className="health">
              <span>Routing failures</span>
              <b className={routing.routes.some((route) => route === null) ? 'warning' : 'good'}>
                {routing.routes.filter((route) => route === null).length}
              </b>
            </div>
            <div className="health">
              <span>Congested bins</span>
              <b className="warning">{congestion.length}</b>
            </div>
            <div className="health">
              <span>IR-drop max</span>
              <b className="good">{maxDrop.toFixed(3)} V</b>
            </div>
          </section>
        </aside>
        <section className="main">
          <div className="page-title">
            <div>
              <div className="eyebrow">
                PHYSICAL IMPLEMENTATION <span className="slash">/</span> FLOORPLAN
              </div>
              <h1>Die overview</h1>
            </div>
            <div className="chip-tag">
              <span /> {preset.toUpperCase()} BENCHMARK
            </div>
          </div>
          <div className="metrics">
            <Metric
              label="CORE AREA"
              value={`${Math.round(result.area).toLocaleString()} µm²`}
              trend="SA estimate"
            />
            <Metric label="TOTAL HPWL" value={`${result.hpwl.toFixed(1)} µm`} trend="wirelength" />
            <Metric
              label="MACROS"
              value={String(result.macros.length).padStart(2, '0')}
              trend="slicing-tree blocks"
            />
            <Metric label="IR DROP MAX" value={`${maxDrop.toFixed(3)} V`} trend="grid estimate" />
            <Metric
              label="WORST ELMORE"
              value={`${timing.worstDelayPs.toFixed(1)} ps`}
              trend={`${timing.totalVias} vias`}
            />
          </div>
          <div className="canvas-card">
            <div className="canvas-head">
              <div>
                <b>Die canvas</b>
                <span className="canvas-sub">
                  Top view · {result.width.toFixed(0)} × {result.height.toFixed(0)} µm
                </span>
              </div>
              <div className="canvas-legend">
                <span>
                  <i className="legend-macro" />
                  Macro
                </span>
                <span>
                  <i className="legend-cell" />
                  Cell
                </span>
                <span>
                  <i className="legend-wire" style={{ background: '#38bdf8' }} />
                  M1
                </span>
                <span>
                  <i className="legend-wire" style={{ background: '#f59e0b' }} />
                  M2
                </span>
                <span>
                  <i className="legend-wire" style={{ background: '#a78bfa' }} />
                  M3
                </span>
              </div>
            </div>
            <div
              className="canvas-wrap"
              onWheel={(event) =>
                setZoom((value) =>
                  Math.max(0.6, Math.min(2, value + (event.deltaY < 0 ? 0.08 : -0.08))),
                )
              }
            >
              <div className="canvas-controls">
                <button
                  className="icon-button"
                  aria-label="Zoom out"
                  onClick={() => setZoom((value) => Math.max(0.6, value - 0.1))}
                >
                  −
                </button>
                <button
                  className="icon-button"
                  aria-label="Zoom in"
                  onClick={() => setZoom((value) => Math.min(2, value + 0.1))}
                >
                  +
                </button>
                <button
                  className="icon-button"
                  aria-label="Reset zoom"
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                >
                  {Math.round(zoom * 100)}%
                </button>
              </div>
              <svg
                className="die"
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  touchAction: 'none',
                  cursor: 'grab',
                }}
                onPointerMove={(event) => {
                  if (event.buttons === 1)
                    setPan((value) => ({
                      x: value.x + event.movementX,
                      y: value.y + event.movementY,
                    }));
                }}
                viewBox="-10 -10 640 425"
                role="img"
                aria-label="Interactive floorplan with macros, legalized standard cells, routing layers, congestion and IR-drop"
              >
                <defs>
                  <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
                    <path d="M 20 0 L 0 0 0 20" fill="none" stroke="var(--grid)" strokeWidth=".7" />
                  </pattern>
                  <linearGradient id="macroFill" x1="0" x2="1" y1="0" y2="1">
                    <stop stopColor="#17494a" />
                    <stop offset="1" stopColor="#18323e" />
                  </linearGradient>
                </defs>
                <rect
                  x="0"
                  y="0"
                  width={result.width * scale}
                  height={result.height * scale}
                  fill="url(#grid)"
                  stroke="var(--border)"
                />
                {active.has('IR-Drop') &&
                  ir.drop.map((row, y) =>
                    row.map(
                      (value, x) =>
                        value > 0 && (
                          <rect
                            key={`ir${x}-${y}`}
                            x={(x * result.width * scale) / 12}
                            y={(y * result.height * scale) / 10}
                            width={(result.width * scale) / 12 + 1}
                            height={(result.height * scale) / 10 + 1}
                            fill={`rgba(244,63,94,${Math.min(0.25, value * 2)})`}
                          />
                        ),
                    ),
                  )}
                {active.has('Congestion') &&
                  congestion.map(({ point, count }, i) => (
                    <rect
                      key={`congestion${i}`}
                      x={(point[0]! * result.width * scale) / (gridWidth - 1) - 3}
                      y={(point[1]! * result.height * scale) / (gridHeight - 1) - 3}
                      width="7"
                      height="7"
                      rx="2"
                      fill="#f0a83e"
                      opacity={Math.min(0.85, 0.28 + count * 0.13)}
                    />
                  ))}
                {[0, 1, 2].map(
                  (layer) =>
                    active.has(`Metal${layer + 1}` as Layer) &&
                    routing.routes.flatMap((route, routeIndex) =>
                      route
                        ? routeSegments(route, layer).map((segment, segmentIndex) => (
                            <polyline
                              key={`metal${layer}-${routeIndex}-${segmentIndex}`}
                              points={segment.map(toCanvas).join(' ')}
                              fill="none"
                              stroke={
                                showCritical && routeIndex === timing.criticalNetIndex
                                  ? '#fb7185'
                                  : hoveredNet === null || hoveredNet === routeIndex
                                    ? (['#38bdf8', '#f59e0b', '#a78bfa'][layer] ?? '#45c4cc')
                                    : '#64748b'
                              }
                              strokeOpacity={
                                showCritical && routeIndex === timing.criticalNetIndex
                                  ? '1'
                                  : hoveredNet === null || hoveredNet === routeIndex
                                    ? '.88'
                                    : '.18'
                              }
                              strokeWidth={
                                showCritical && routeIndex === timing.criticalNetIndex
                                  ? 3.2
                                  : hoveredNet === routeIndex
                                    ? 2.8
                                    : layer === 0
                                      ? 1.2
                                      : 1.6
                              }
                              strokeLinejoin="round"
                              strokeLinecap="round"
                              onMouseEnter={() => setHoveredNet(routeIndex)}
                              onMouseLeave={() => setHoveredNet(null)}
                            />
                          ))
                        : [],
                    ),
                )}
                {active.has('Vias') &&
                  routing.routes.flatMap((route, routeIndex) =>
                    route
                      ? route
                          .slice(1)
                          .flatMap((point, i) =>
                            point.layer !== route[i]!.layer ? (
                              <circle
                                key={`via${routeIndex}-${i}`}
                                cx={Number(toCanvas(point).split(',')[0])}
                                cy={Number(toCanvas(point).split(',')[1])}
                                r="2.5"
                                fill="#e2e8f0"
                                stroke="#15202c"
                                strokeWidth="1"
                              />
                            ) : (
                              []
                            ),
                          )
                      : [],
                  )}
                {active.has('Cells') &&
                  cells.map((cell) => (
                    <rect
                      key={cell.id}
                      x={cell.x * scale}
                      y={cell.y * scale}
                      width={cell.width * scale}
                      height={cell.height * scale}
                      fill="#4d9d8b"
                      opacity=".72"
                    >
                      <title>{cell.id} · legalized standard cell</title>
                    </rect>
                  ))}
                {active.has('Macros') &&
                  result.macros.map((macro, i) => (
                    <g key={macro.id}>
                      <title>
                        {macro.id} · {macro.width.toFixed(1)} × {macro.height.toFixed(1)} µm
                      </title>
                      <rect
                        x={macro.x * scale}
                        y={macro.y * scale}
                        width={macro.width * scale}
                        height={macro.height * scale}
                        rx="2"
                        fill="url(#macroFill)"
                        stroke={i % 4 === 0 ? '#39d5bd' : '#38787a'}
                        strokeWidth="1.2"
                      />
                      <text
                        x={(macro.x + macro.width / 2) * scale}
                        y={(macro.y + macro.height / 2) * scale}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill="#c1e9e2"
                        fontSize="9"
                        fontFamily="monospace"
                      >
                        {macro.id}
                      </text>
                    </g>
                  ))}
              </svg>
            </div>
            <div className="iteration">
              <span>
                {hoveredNet !== null
                  ? `NET #${hoveredNet} · ${(timing.netDelays[hoveredNet] ?? 0).toFixed(2)} ps`
                  : timing.criticalNetIndex >= 0
                    ? `CRITICAL NET #${timing.criticalNetIndex} · ${timing.worstDelayPs.toFixed(1)} ps`
                    : 'SA PROGRESS'}
              </span>
              <input
                aria-label="SA iteration"
                type="range"
                min="0"
                max={Math.max(1, result.history.length - 1)}
                value={Math.min(step, result.history.length - 1)}
                onChange={(event) => setStep(Number(event.target.value))}
              />
              <span className="tabular-nums">
                {Math.min(step, result.history.length - 1)} / {result.history.length - 1}
              </span>
            </div>
          </div>
          <div className="bottom-grid">
            <div className="info-card">
              <div className="card-heading">
                <span>ANNEALING CONVERGENCE</span>
                <span className="mini-status">● BEST COST TRACKED</span>
              </div>
              <svg
                className="spark"
                viewBox="0 0 500 75"
                preserveAspectRatio="none"
                role="img"
                aria-label="SA cost, HPWL, and temperature convergence chart"
              >
                <path
                  d={sparkPath(result.convergence.map((item) => item.cost))}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="2"
                />
                <path
                  d={sparkPath(result.convergence.map((item) => item.hpwl))}
                  fill="none"
                  stroke="#4ba8df"
                  strokeWidth="1.5"
                />
                <path
                  d={sparkPath(result.convergence.map((item) => item.temperature))}
                  fill="none"
                  stroke="#e7a943"
                  strokeWidth="1.5"
                />
                <path d="M0 73 H500" stroke="var(--border)" strokeDasharray="3 5" />
              </svg>
              <div className="chart-labels">
                <span>START</span>
                <span>
                  BEST COST <b className="tabular-nums">{result.cost.toFixed(0)}</b>
                </span>
                <span>ITERATION {step}</span>
              </div>
            </div>
            <div className="info-card">
              <div className="card-heading">DESIGN SNAPSHOT</div>
              <div className="snapshot">
                <div>
                  <Layers3 size={16} />
                  <span>Floorplan blocks</span>
                  <b className="tabular-nums">{result.macros.length}</b>
                </div>
                <div>
                  <Zap size={16} />
                  <span>Legalized cells</span>
                  <b className="tabular-nums">{cells.length}</b>
                </div>
                <div>
                  <Activity size={16} />
                  <span>Routed nets</span>
                  <b className="tabular-nums">{routing.routes.filter(Boolean).length}</b>
                </div>
              </div>
            </div>
          </div>
          <footer>
            CHIPVIZ ENGINE <span>•</span> EDUCATIONAL PHYSICAL DESIGN SIMULATION{' '}
            <span className="footer-right">DETERMINISTIC · LOCAL ONLY</span>
          </footer>
        </section>
      </div>
    </main>
  );
}
function sparkPath(values: readonly number[]): string {
  const maximum = Math.max(...values, 1);
  const minimum = Math.min(...values, 0);
  const span = Math.max(1e-9, maximum - minimum);
  return values
    .map(
      (value, index) =>
        `${index ? 'L' : 'M'} ${values.length < 2 ? 250 : (index / (values.length - 1)) * 500} ${70 - ((value - minimum) / span) * 62}`,
    )
    .join(' ');
}
function Metric({
  label,
  value,
  trend,
}: {
  label: string;
  value: string;
  trend: string;
}): React.JSX.Element {
  return (
    <div className="metric">
      <span>{label}</span>
      <b className="tabular-nums">{value}</b>
      <small>{trend}</small>
    </div>
  );
}
