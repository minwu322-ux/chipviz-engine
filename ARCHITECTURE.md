# Architecture and invariants

## Boundaries

`src/core` exports pure computational functions with explicit inputs and deterministic results. `src/web` owns React state and SVG rendering only. `main.tsx` is the browser composition root. No core module accesses browser globals, filesystem, network, or UI state.

## Models

- **Floorplanning:** Macro coordinates use continuous non-negative die coordinates. A seeded LCG drives deterministic simulated annealing; candidates include translation and rotation. Cost combines bounding-box area, weighted net HPWL, and overlap penalty. `history` tracks the best cost found, so it is non-increasing. Net pins refer to macro IDs.
- **Placement:** Cells are assigned in deterministic input-coordinate order to a row/site grid. A candidate is accepted only when it has no positive-area overlap with already placed cells and fits the die. Impossible placements throw rather than returning an illegal result. `hasOverlaps` treats edge contact as legal.
- **Routing:** A* uses four planar neighbors and adjacent-layer via neighbors. Blockages are layer-specific; endpoints are permitted even when present in the blockage set. Congestion contributes a non-negative step penalty. `routeMany` routes in input order and accumulates occupancy for subsequent nets; it is a lightweight negotiated-congestion foundation, not a full iterative rip-up engine.
- **Timing and power:** The Elmore approximation models a uniform distributed RC line and endpoint load. The IR solver fixes the outer grid boundary to source voltage and uses Gauss–Seidel updates with non-negative local current loads. The grid is a simplified resistive mesh.

## Verification

Vitest checks reproducibility, malformed inputs, legal placement, route adjacency/obstacles, delay monotonicity, and bounded IR-drop. `npm run typecheck`, `npm test`, and `npm run build` are the CI gates. Synthetic preset dimensions are generated locally; no external benchmark data is included.
