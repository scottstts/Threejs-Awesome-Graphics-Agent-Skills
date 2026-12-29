---
name: threejs-rendering-performance
description: Measure and improve Three.js rendering performance. Use for GPU pass timing, CPU submission stalls, shader compilation, warm-up, first-use hitches, texture residency and binding, excessive draws, pixel budgets, DPR, render target memory, device loss, expensive reflections and visibility-dependent refresh.
---

# Rendering Performance

Decide which experience is slow. Cold start, first entry into a new view,
steady camera motion and a long session require separate traces. Preserve
a reproducible high-quality baseline and a representative stress route.

## Investigation

1. Record device, backend, power mode if known, physical target extents,
   active passes, view, time, seed and output cadence. Keep the route and
   workload fixed. Log frame intervals and long gaps individually.
2. Separate simulation, traversal, pipeline creation, CPU command encoding,
   GPU execution and presentation. A timer around render measures CPU work
   and possible stalls. Use valid GPU timestamps for device intervals when
   available. Label missing data explicitly.
3. Isolate a suspect pass with a matched run. Confirm it actually ran, which
   resources it read, how many draws and pixels it processed and which other
   passes change when it is disabled. Change one variable at a time.
4. Remove invisible work, reuse stable results with explicit invalidation,
   or reduce representation cost where the projected error is bounded.
   Match the solution to the bottleneck. Reducing DPR rarely fixes compilation.
5. Repeat cold and warm routes, camera cuts, rapid resize and recovery. Compare
   frame-time tails, image differences and motion in the affected regions.

Read [frame investigation](references/frame-investigation.md) for controlled
pass isolation, texture evidence, warm-up, memory and failure tests.
Use [frame statistics](scripts/frame-stats.mjs) to report per-stage sample
coverage, p50, p95, p99, worst frames and budget misses in milliseconds.

## Routing boundary

Use `$threejs-image-pipeline` for render graph ownership,
`$threejs-temporal-stability` for motion artifacts,
`$threejs-shadow-systems` for spatial shadow invalidation,
`$threejs-lighting-and-gi` for reflection representations and
`$threejs-visual-validation` to decide whether quality survived.
