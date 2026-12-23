# ChipViz Engine

![CI](https://github.com/minwu322-ux/chipviz-engine/actions/workflows/ci.yml/badge.svg)
![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)

![Preview](docs/preview.png)

Interactive browser-based **VLSI physical design studio** implementing slicing-tree simulated-annealing floorplanning, row legalization placement, multi-layer A* maze routing with congestion negotiation, Gauss鈥揝eidel IR-drop analysis, Elmore critical-path timing, and DEF 5.8 export.

## Features

- **Floorplanning (`floorplan.ts`)**: Slicing-tree simulated annealing across 5 benchmark presets (`tiny`, `medium`, `large`, `ai-tensor-soc`, `low-power-mcu`) with live convergence sparkline (cost, HPWL, temperature).
- **Placement (`placement.ts`)**: Standard-cell legalization with overlap checking.
- **Multi-Layer A* Router (`router.ts`)**: 3-layer Manhattan routing (`Metal1` cyan, `Metal2` amber, `Metal3` violet) with vias, congestion heat map, and tunable **Congestion Weight** slider.
- **Timing & Power (`timingPower.ts`)**: Gauss鈥揝eidel IR-drop grid solver, Elmore delay critical-path analyzer (`analyzeCriticalPaths`, accounting for via resistance/capacitance) with toggleable crimson **Critical Path** overlay and live hovered-net inspector pill.
- **DEF 5.8 Export**: One-click `Export DEF` generates downloadable `DIEAREA` + `COMPONENTS` layout files.
- **Die Canvas Controls**: Toggleable layers, mouse wheel / button zoom (`鈭抈 / `100%` / `+`), dark/light theme.

## Quickstart

```bash
npm install
npm run dev       # Launch physical design studio
npm test          # Vitest suite (82 tests)
npm run build     # TypeScript check + zero-warning production build
```

## Scope & Honest Boundaries

- Compact browser-scale physical design engine for visualization and algorithmic study 鈥?not a replacement for industrial sign-off place-and-route suites.
