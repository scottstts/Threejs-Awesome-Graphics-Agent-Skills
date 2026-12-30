---
name: threejs-rendering-performance
description: Measure and improve Three.js WebGPU rendering performance without degrading visuals or behavior. Use for free-win loading and FPS optimization sweeps, GPU pass timing, GPU frame pacing, shader and pipeline compilation deduplication, zero-cold-compile warm-up, uniformArray and writeBuffer storms, hybrid InstancedMesh versus BatchedMesh batching, TSL shader compaction, worker boot parallelism, VRAM and backing-store release, DPR pixel budgets, device loss, and visibility-dependent refresh.
---

# Rendering Performance

Decide which experience is slow. Cold start, first entry into a new view,
steady camera motion, and a long session require separate traces. Preserve a
reproducible high-quality baseline and a representative stress route.

## Free-win contract

- **Zero visual or behavioral degradation by default:** Treat free wins —
  eliminating duplicate compiles, redundant uploads, invisible passes, dead
  attachments, CPU allocation churn, and unparallelized boot stalls — as the
  first optimization tier. Separate any quality-reducing shortcut (resolution,
  LOD, shadow/AO/reflection cuts) as an explicit opt-in trade-off.
- **Preserve zero mid-game cold compiles:** Never speed up boot by deferring
  shader compilation, pipeline creation, or required texture decoding into live
  gameplay unless a world boundary explicitly owns a loading transition.
- **Prove equivalence alongside speedup:** Pair every optimization with
  matched-route timings, zero-late-pipeline checks, and pixel-diff, digest, or
  invariant equivalence checks.

## Investigation and optimization workflow

1. **Instrument and measure on fixed routes before editing:** Install
   [webgpu-probe.mjs](scripts/webgpu-probe.mjs) before `renderer.init()` (in
   dev or Playwright) and collect [frame-stats.mjs](scripts/frame-stats.mjs)
   timings. Record device, `adapter.info`, physical target extents, active
   passes, view, time, seed, and cadence. Keep cold boot separate from warmed
   loops, and alternate baseline vs. candidate inside one session whenever the
   host GPU/CPU is busy.
2. **Triage highest-ROI waste first:**
   - **Boot latency:** shader/pipeline multiplication (baked WGSL literals,
     unused per-zone materials, mismatched `compileAsync` / `RenderContext`
     evictions) -> serial init/fetch/worker waterfalls & worker starvation ->
     multi-second runtime bakes (cloth/light/AO) -> redundant `N×2` warm-up
     frames or full-res mobile asset/atlas waste.
   - **Runtime FPS, latency, & VRAM:** unscoped `uniformArray` (`objectGroup`)
     `writeBuffer` storms -> un-gated mirrors/probes and un-culled live shadow
     casters -> unpaced GPU queuing (`> 2` frames in flight) and mid-pass MSAA
     depth copies -> duplicate fragment loops/raymarches and wrong batching
     primitive -> dead post-bake `depth32float` attachments and pinned 2D
     canvases.
3. **Know when to stop:** Check the parallel floor and remaining budget before
   major refactors. Do not add complex client-side transcoding caches when a
   parallel CPU assembly stage already sets the wall-clock floor, and do not
   chase sub-millisecond JS savings while GPU-bound.
4. **Verify efficiently without collateral regressions:** Run targeted unit,
   digest, pass, and view checks while iterating; run the full cold-compile
   (`runtimeCold === 0`), VRAM, and paired visual-diff verification once at
   sign-off.

## References and tools

- Read [frame investigation](references/frame-investigation.md) for drop-in
  WebGPU instrumentation, contention-proof A/B timing, GPU frame pacing,
  honest FPS metering, TBDR vs. discrete IMR cliffs, texture verification,
  memory sizing, and failure tests.
- Read [WebGPU boot and compilation](references/webgpu-boot-and-compilation.md)
  for zero-cold-compile warm-up contracts, shader/pipeline deduplication,
  overlapped worker boot scheduling, mobile/multi-zone scaling pitfalls,
  offline bake triggers, proportional loading progress, and low-ROI traps.
- Read [zero-loss runtime optimization](references/zero-loss-runtime-optimization.md)
  for `uniformArray`/`writeBuffer` hygiene, hybrid `BatchedMesh` vs.
  `InstancedMesh` batching, TSL shader compaction, off-screen/shadow/idle
  gating, CPU hot-path hygiene, and VRAM/backing-store cleanup.
- Use [frame statistics](scripts/frame-stats.mjs) to compute per-stage coverage,
  `p50`/`p95`/`p99`, worst frames, budget misses, and DPR pixel budgets.
- Use [WebGPU runtime probe](scripts/webgpu-probe.mjs) to hook `GPUDevice`,
  `GPUQueue`, and `GPUCommandEncoder` live for boot vs. `runtimeCold`
  pipelines, WGSL shader duplication/size, top per-frame `writeBuffer`
  offenders, render-pass/copy counts, exact live VRAM top-N textures/buffers,
  before/after diffs, and proportional boot progress weights.

## Routing boundary

Use `$threejs-rendering-audit` for strict correctness bugs, WGSL `NaN` hazards,
pass-ordering or layer-mask defects, offline-bake mismatches, and async/disposal
lifecycle leaks.

Use `$threejs-image-pipeline` for render graph ownership,
`$threejs-temporal-stability` for motion artifacts,
`$threejs-shadow-systems` for spatial shadow invalidation,
`$threejs-lighting-and-gi` for reflection representations, and
`$threejs-visual-validation` to decide whether visual quality survived.
