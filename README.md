# ChipViz-Engine

A browser based physical design teaching studio with deterministic simulated annealing floorplanning, standard cell row legalization, multi layer A* routing, Elmore delay estimates, and Gauss Seidel IR drop analysis. The presets are synthetic ISPD inspired workloads, not official benchmark files or production signoff results.

## Quickstart

- Node.js 22 and npm
- `npm install --no-audit --no-fund`
- `npm run dev` and open the local Vite address
- `npm run typecheck`, `npm test`, and `npm run build`

Choose Tiny, Medium, Large, AI Tensor SoC, or Low Power MCU in the studio. The larger presets model SRAM macro banks and a peripheral rich MCU workload. Use the layer switches, route hover, zoom controls or mouse wheel, and theme button to inspect the die canvas.

## Physical design flow

```mermaid
flowchart LR
  RTL[RTL and constraints] --> SYN[Synthesis abstraction]
  SYN --> FP[Macro floorplanning\nSimulated annealing]
  FP --> PLC[Standard cell placement\nRow and site legalization]
  PLC --> RT[Multi layer A* routing\nRip up and reroute]
  RT --> STA[Elmore delay estimate]
  RT --> IR[Gauss Seidel IR drop]
  STA --> VIEW[Interactive die canvas]
  IR --> VIEW
  FP --> VIEW
  PLC --> VIEW
```

## Architecture

```text
src/core/       deterministic, Node testable engines
  floorplan.ts  macro packing, annealing, HPWL, cost and temperature history
  placement.ts  row/site legalization and overlap checks
  router.ts     multi layer A*, negotiated congestion routing
  timingPower.ts Elmore estimate and iterative IR drop solver
src/web/        React visualization and studio presentation
src/main.tsx    browser entry point
```

The core contains no DOM or network dependencies. See [ARCHITECTURE.md](ARCHITECTURE.md) for modeling assumptions. These algorithms are educational abstractions and do not replace commercial place and route, extraction, or signoff tools.
