---
name: threejs-rendering-audit
description: Audit Three.js WebGPU and TSL codebases for strict rendering bugs, shader undefined behavior, pass-ordering defects, bake integrity, and runtime resource hygiene without altering intended design. Use for pre-ship or post-commit rendering audits, WGSL NaN and bloom black-flash hunting, cyclic normalWorld and tangent-space normal bugs, layer-mask and nested-pass leaks, shadow-before-culling order bugs, mirrored-space UV and geometry defects, offline-bake validation, and async abort, resize, and disposal leaks.
---

# Rendering Audit

Audit an existing Three.js WebGPU/TSL implementation to catch strict defects
that pass casual screenshot review or surface only under camera motion, edge
aspect ratios, scene reloads, or post-processing. Preserve the intended visual
design and behavior; fix only provable bugs, undefined behavior, silent fallbacks,
and resource leaks.

## Audit rules

- **Strict-bug boundary:** Distinguish genuine defects (shader `NaN`, broken
  normal frames, missing layer masks, stale matrices, pass-order pop-in, memory
  leaks, silent fallback paths) from aesthetic or architectural taste. Correcting
  a broken render may visibly change the broken pixels, but never redesign
  working visuals or relax intended guarantees under the guise of a bug fix.
- **Reproduce or prove mechanically before patching:** Run the static scanner,
  inspect generated WGSL or live pass state, or construct a minimal failing
  test before changing code. Keep every fix verified by a targeted regression
  check.
- **Distinguish coverage from cleanliness:** Report which files, views, passes,
  or offline bakes were actually inspected versus skipped. A clean lint or unit
  test pass does not prove shader, layer, or GPU-lifecycle correctness.

## Audit sequence

1. **Run the static WebGPU/TSL hazard scan** with
   `node scripts/audit-webgpu-tsl.mjs --defects-only <src-dir>` (and a full run
   for advisories, or import
   [scripts/audit-webgpu-tsl.mjs](scripts/audit-webgpu-tsl.mjs)) to locate
   high-confidence WGSL/TSL traps before manual inspection.
2. **Audit shaders and material graphs** against
   [WGSL, TSL, and shader hazards](references/wgsl-tsl-and-shader-hazards.md):
   guard `pow()`, `smoothstep()`, `normalize()`, `cross()`, and denominators
   against `NaN`; break `normalWorld` cycles; verify world-vs-tangent normal
   transforms, `envNode` silence, transmissive SSAO exemptions, coated-wrapper
   `envSpec`/`specAA` parity, and recursive filter `NaN` latching.
3. **Audit pass order, nested views, geometry contracts, and offline bakes**
   against [render-graph and bake integrity](references/render-graph-and-bake-integrity.md):
   verify shadow updates run before main-camera mesh culling, check `CubeCamera`
   and shadow-camera layer masks, isolate nested planar/probe `contextNode`,
   `_reversedDepth`, and `coordinateSystem` state inside `try/finally`, check
   non-root `overrideMaterial` misuse, single-sided enclosures, lamp-bulb
   clearances, mirrored-space UVs, and offline bake signatures.
4. **Audit runtime lifecycle and delivery hygiene** against
   [runtime lifecycle and hygiene](references/runtime-lifecycle-and-hygiene.md):
   verify iterative scene teardown, `AbortSignal` checks across `await` and
   workers, idempotent `dispose()` and refcounts, rejected-promise cache
   eviction, resize/visibility recovery, `0×0` viewport guards, `byteOffset`
   alignment, and clean production asset boundaries.
5. **Confirm fixes without collateral regressions:** Re-run static checks,
   targeted visual or GPU pass verification (`$threejs-visual-validation`), and
   zero-cold-pipeline checks (`$threejs-rendering-performance`).

## Failure conditions

- a single fragment `NaN` survives into HDR bloom and produces black screen
  rectangles during camera turns;
- a material reads `normalWorld` inside its own `normalNode` or adds decoded
  tangent normals directly to world geometry normals;
- a shadow or reflection pass inherits stale culling, missing layer masks,
  main-camera `contextNode`, or wiped `_reversedDepth`;
- `worldToLocal()` on a child inside a moving group clears parent dirty state
  before static siblings update;
- an offline light, AO, or cloth bake silently falls back to neutral values
  after a geometry change or includes moving objects;
- aborted startup, resize during load, scene reload, or repeated disposal leaks
  workers, listeners, GPU targets, or whole scene heaps.

## Routing boundary

Use `$threejs-rendering-performance` for loading speed, shader compilation
deduplication, `writeBuffer` overhead, batching, GPU pass timing, and free-win
optimization sweeps.

Use `$threejs-visual-validation` for fixed-view visual contracts, clay and
per-layer image attribution, `measure.py` metrics, flicker sweeps, and seed
comparisons.

Use the owning domain skill to redesign a rendering algorithm once a defect is
attributed: `$threejs-procedural-materials`, `$threejs-procedural-geometry`,
`$threejs-shadow-systems`, `$threejs-screen-space-ambient-occlusion`,
`$threejs-lighting-and-gi`, `$threejs-image-pipeline`, or
`$threejs-temporal-stability`.
