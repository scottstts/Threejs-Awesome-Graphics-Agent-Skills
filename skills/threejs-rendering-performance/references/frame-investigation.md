# Frame investigation

Use this reference to design comparable WebGPU traces, isolate GPU versus CPU
and IPC bottlenecks, pace in-flight GPU work honestly, account for TBDR versus
discrete IMR hardware cliffs, verify live texture draws, size targets, and
test recovery paths.

## Contents

- Comparable runs and contention-proof verification
- Drop-in WebGPU runtime probe
- GPU frame pacing and honest FPS metering
- Isolate work on the GPU
- TBDR versus discrete IMR architecture cliffs
- Verify textures at a draw
- Allocate and recover
- Diagnostics and failure cases

## Comparable runs and contention-proof verification

Write a trace manifest for each run. Include the backend, `adapter.info`
(catching silent fallback to SwiftShader/WARP software adapters immediately),
actual attachment sizes and sample counts, build mode, camera route, seed,
fixed simulation step, and capture mode. Keep cold navigation separate from
the warmed loop.

- **Handle busy hosts honestly:** When sibling browser sessions, builds, or
  background jobs share the CPU/GPU, separate baseline-vs-candidate timings
  can swing `2–5×`. Alternate baseline and variant within the **same session**
  (taking minimum-of-N warmed draws for microbenchmarks) or rely on
  hardware-invariant counters (`shaders.count`, `pipelines.runtimeCold`,
  `avgWriteBufferCalls`, `avgWriteBufferBytes`, `avgRenderPasses`,
  `totalVramBytes`, draw counts) until the host is quiet.
- **Iterate with targeted checks, sign off once:** Avoid running slow full-map
  or multi-hundred-bookmark capture suites after every edit. Verify each change
  with its targeted unit/digest/view check while iterating, then run the full
  cold-compile and multi-view visual diff sweep once at sign-off.
- **Zero-loss proof hierarchy:** Prefer exact SHA-256 buffer digests for
  geometry/field/cloth/bake refactors, exact WGSL/shader-count diffs for TSL
  compaction, and paired pixel diffs at matched camera/time/seed for GPU pass
  changes.

```js
import { frameStats, pixelBudget } from "../scripts/frame-stats.mjs";
import { installWebgpuProbe, diffSnapshots } from "../scripts/webgpu-probe.mjs";

const probe = installWebgpuProbe(globalThis); // install BEFORE renderer.init()
const view = pixelBudget(cssWidth, cssHeight, devicePixelRatio, maxPixels);
const stats = frameStats(frames, 1000 / targetHz);
const delta = diffSnapshots(baselineSnapshot, candidateSnapshot);
```

Record frame intervals at presentation callbacks, CPU sections with a
monotonic timer, and GPU ranges with a supported timestamp facility. Associate
delayed results with their submitted frame and read them asynchronously. Keep
missing timestamps `null`. Waiting for queue completion inside an ordinary
frame measures backlog as well as the submitted frame and serializes CPU/GPU
overlap; keep explicit drains strictly inside isolated benchmark harnesses.
Report sample counts alongside nearest-rank percentiles — on a short trace,
`p99` can equal the maximum.

## Drop-in WebGPU runtime probe

Do not guess where pipelines, `writeBuffer` calls, pass copies, or VRAM go.
Install [webgpu-probe.mjs](../scripts/webgpu-probe.mjs) before
`renderer.init()` (directly in a dev entry or via Playwright
`page.addInitScript` after bundling/loading it) to hook `GPUDevice`,
`GPUQueue`, `GPUCommandEncoder`, `GPUTexture`, and `GPUBuffer` cleanly:

```js
import { installWebgpuProbe } from "../scripts/webgpu-probe.mjs";

const probe = installWebgpuProbe(globalThis, { topN: 10 });
// 1. Run boot, asset prep, compileAsync, and warm-up...
probe.markPhase("playing");
probe.resetWindow();

// 2. Bracket N live frames (or pass { frames: N } to snapshot()):
for (let i = 0; i < 60; i++) {
  probe.beginFrame();
  renderOneFrame();
  probe.endFrame();
}
const snap = probe.snapshot();
// Inspect:
// - snap.pipelines.runtimeCold & runtimeColdDetails (exact label + attachment formats!)
// - snap.shaders.count / duplicateCount / largest (shader explosion & bloated WGSL)
// - snap.frame.topWriteBuffers (exact byteLength x calls/frame exposing unscoped uniformArray)
// - snap.frame.avgCopyTextureToTexture (mid-pass MSAA depth / transmission splits)
// - snap.memory.topTextures & topBuffers (dead post-bake depth targets & UBO leaks)
// - snap.coverage (explicitly reports wrapped prototypes and any unknown formats)
probe.restore();
```

Save baseline and candidate snapshots as JSON and compare them cleanly with
`node scripts/webgpu-probe.mjs --diff before.json after.json`. Only
`pipelines.runtimeCold > 0` (violating zero cold compiles) and relative
regressions above tolerance fail — there are no arbitrary fixed scene budgets.

## GPU frame pacing and honest FPS metering

- **Cap in-flight GPU frames (`<= 2`):** When a scene is GPU-bound, calling
  `render()` on every `requestAnimationFrame` can queue `4–5` frames ahead in
  the driver, inflating input-to-photon latency (`120–165 ms`) even while the
  main thread appears fast. Track submissions with
  `device.queue.onSubmittedWorkDone()` and skip submitting a new frame while
  `inFlight >= 2` (or await completion before advancing the next live frame),
  cutting input latency by `65–75%` with zero visual change.
- **Skip zero-elapsed high-refresh callbacks:** On `120 Hz` displays where a
  fixed-cadence simulation advances `elapsed === 0` and no resize or camera
  input occurred, skip redundant `renderer.render()` and overlay DOM updates on
  the intermediate callback.
- **Measure unclamped wall-clock time for FPS counters:** Never compute an
  on-screen FPS readout from the simulation's clamped `dt` (e.g., `Math.min(dt, 0.05)`),
  which silently caps reported lag at `20 FPS` and hides severe stalls. Use
  unclamped `performance.now()` deltas, reset cleanly on `start()` / resume,
  and discard the initial `dt === 0` tick so the opening window never spikes.

```js
export class GpuFramePacer {
  constructor(device, maxInFlight = 2) {
    this.device = device;
    this.maxInFlight = maxInFlight;
    this.inFlight = 0;
  }
  canSubmit() {
    return this.inFlight < this.maxInFlight;
  }
  trackSubmitted() {
    this.inFlight++;
    this.device.queue.onSubmittedWorkDone().finally(() => {
      this.inFlight = Math.max(0, this.inFlight - 1);
    });
  }
}
```

## Isolate work on the GPU

First list active passes and their real dimensions, attachments, resolves,
draws, `writeBuffer` calls, and dispatches. Distinguish the primary camera,
shadow views, mirrors, portal views, probes, and post. Reset counters once per
presented frame and sample after every render that belongs to it.

1. Repeat the same input sequence without capture readback or debug overlays.
2. In an isolated harness, match pass and pipeline labels plus attachment
   count. Count actual matching draws including indexed and indirect forms.
3. For an isolated estimate, keep attachment sizes, clears, pipeline setup,
   inputs, and submission order stable while omitting matching draws. A zero
   match invalidates the run. Restore the harness in a `finally` block.
4. Compare with disabling the whole pass. Removing a draw can change depth
   rejection, dependent buffers, subsequent shading, and later work. Attribute
   the difference to the tested intervention and confirm with device timing or
   a second ablation before naming a bottleneck.

Hold geometry fixed and vary physical pixel count: a large response indicates
fill, bandwidth, or screen-space kernels. Hold pixels fixed and vary draw
submissions using equivalent geometry: watch CPU submission time and GPU
execution time separately.

## TBDR versus discrete IMR architecture cliffs

A scene that runs smoothly on unified-memory tile-based deferred renderers
(TBDR, such as Apple Silicon) can stall or fail on discrete Immediate Mode
Renderers (IMR, such as desktop D3D12/Vulkan GPUs) for five structural reasons:

| Mechanism | TBDR / unified memory | Discrete IMR / PCIe / WDDM |
| --- | --- | --- |
| `queue.writeBuffer` churn | In-RAM copy, low IPC penalty | Double-buffered through IPC shared memory into staging heaps + PCIe DMA copies and state transitions per submit |
| Large VRAM footprint (`> 2–3 GB`) | Absorbed by unified RAM | Exceeding per-process local VRAM triggers OS paging across PCIe to shared RAM, collapsing FPS |
| Opaque overdraw without depth pre-pass | Hardware Hidden Surface Removal (HSR) skips occluded fragments | Arbitrary-order draws execute full `40–100 KB` fragment shaders on occluded pixels unless sorted front-to-back or depth-prepassed |
| Giant WGSL shader counts | Fast native shader compile + aggressive library cache | WGSL -> HLSL -> DXC/DXIL compilation takes much longer on cold start; multi-second boot dispatches risk triggering the `2 s` OS GPU watchdog (TDR) |
| Mid-pass MSAA depth copy + large target reload | Untouched tiles skip store/load | Breaks Hi-Z fast-depth, forces full MSAA resolve/decompression, and reloads full attachment bandwidth |

Also surface `adapter.info` in diagnostics so silent fallback to an integrated
GPU or software adapter (SwiftShader / WARP) is caught immediately.

## Verify textures at a draw

A successful download only proves bytes arrived. Trace a texture label through
decoded size, format, mip count, view creation, bind group slot, actual
fragment sampling instruction, and a live draw. Resolve bind group changes at
draw time. Binding alone cannot prove a branch contributed. Toggle a known
sentinel on the material and compare the affected pixels across near, far, and
reflected views. Isolate these diagnostics from timing runs.

## Allocate and recover

For square pixels, size DPR as `min(requestedDPR, sqrt(pixelBudget / (cssWidth * cssHeight)))`.
Size internal attachments from physical dimensions once. Estimate each target
as `width * height * bytesPerPixel * samples * layers`. Count depth, resolves,
each mip (`+33%` on a full 2D chain), histories, and both sides of ping-pong
pairs, plus overscan and alternate cameras. Treat this as a lower-bound image
storage estimate excluding driver alignment and transient reuse.

Coalesce resize events. Skip collapsed views or clamp every downsample level to
at least `1 px` and every reciprocal divisor finite. Recreate size-dependent
resources together, reset projection, and invalidate temporal histories. Test
small windows, extreme aspect ratios, repeated mount and teardown, unavailable
adapters, initialization failure, and device loss during load.

## Diagnostics and failure cases

- **Stable median with a first-entry spike:** Late pipeline compilation or
  first-use texture upload. Compare pass/pipeline labels recorded during
  loading against the first slow live frame.
- **Fast CPU, slow presentation, high latency:** GPU saturation plus unpaced
  frame queuing. Add `GpuFramePacer` (`<= 2` in flight) and measure drained
  per-pass GPU spans before optimizing JS traversal.
- **High FPS readout while motion feels sluggish:** FPS counter reads clamped
  `dt` or measures un-paced submission rate rather than presentation intervals.
- **Disappearing mirror/water pass that saves nothing:** Off-screen pass still
  renders while hidden. Gate before allocating, drawing, or copying, and
  recheck through secondary cameras.
- **Fast variant with lower visual detail:** Not a free win; publish a paired
  crop, pixel error metric, and motion sweep through the transition before
  accepting it.
