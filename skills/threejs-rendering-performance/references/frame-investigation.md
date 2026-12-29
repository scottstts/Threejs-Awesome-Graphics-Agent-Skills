# Frame investigation

## Contents

- Comparable runs
- Isolate work on the GPU
- Verify textures at a draw
- Warm the reachable states
- Allocate and recover
- Diagnostics and failure cases

## Comparable runs

Write a trace manifest for each run. Include the backend, adapter class,
actual attachment sizes and sample counts, build mode, camera route, seed,
fixed simulation step and capture mode. Keep cold navigation separate from
the warmed loop. Alternate baseline and variant to expose thermal drift.

```js
import { frameStats, pixelBudget } from "../scripts/frame-stats.mjs";
const view = pixelBudget(cssWidth, cssHeight, devicePixelRatio, maxPixels);
const stats = frameStats(frames, 1000 / targetHz);
// frames contain { frame, frameMs, cpuMs?, gpuMs? } in chronological order.
```

Record frame intervals at presentation callbacks, CPU sections with a
monotonic timer and GPU ranges with a supported timing facility. Associate
delayed results with their submitted frame. Read them asynchronously.
Keep missing timestamps null. A wait for queue completion measures backlog
as well as the submitted frame and can serialize the workload. Keep waits
out of ordinary timing. Overlap between CPU and GPU makes summing their
durations misleading. Report counts alongside nearest-rank percentiles.
On a short trace the 99th percentile can equal the maximum.

## Isolate work on the GPU

First list active passes and their real dimensions, attachments, resolves,
draws and dispatches. Distinguish the primary camera, shadow views, mirrors,
portal views, probes and post. Reset counters once per presented frame and
sample after every render that belongs to it. Account for nested renders.

1. Repeat the same input sequence without capture readback or debug overlays.
2. In an isolated harness, match pass and pipeline labels plus attachment
   count. Count actual matching draws including indexed and indirect forms.
3. For an isolated estimate, keep attachment sizes, clears, pipeline setup,
   inputs and submission order stable while omitting matching draws.
   A zero match invalidates the run. Restore the harness in a finally block.
4. Compare with disabling the whole pass. Removing a draw can change depth
   rejection, dependent buffers, subsequent shading and even later work.
   Attribute the difference to the tested intervention. Check with device
   timing or a second intervention before naming a bottleneck.

Hold geometry fixed and vary physical pixel count. A large response suggests
fill, bandwidth or screen kernels. Hold pixels fixed and vary the number of
submissions using equivalent geometry. Watch CPU time and GPU time separately.
For batching, preserve material state, visibility region, motion ownership,
shadow eligibility and diagnostic IDs. Compare partial visibility and seams.

## Verify textures at a draw

A successful download only proves bytes arrived. Trace a texture label through
decoded size, format, mip count, view creation, bind group slot, actual
fragment sampling instruction and a live draw. Resolve bind group changes at
draw time. Binding alone cannot prove a branch contributed. Toggle a known
sentinel on the material and compare the affected pixels. Check the near and
far variants and the reflected view. Isolate these diagnostics from timing.

## Warm the reachable states

Record start and completion times for CPU preparation, uploads, sync and async
pipeline creation, compilation waits and first presented frame. These spans
can nest. Time a first visit with empty caches separately. Prime the actual
material, target formats, sample count, depth state and lighting variants.
A shader compiled for the main camera may still stall the first mirror.

Exercise hidden rooms, first interactions, water, shadows and the first camera
cut in a bounded loading path. Keep a paint opportunity for feedback. Restore
visibility, camera, time, uniforms and simulation state. Clear temporal history
before revealing the live view. Compare the next traversal for new pipelines,
shaders or texture allocations. Prioritize common transitions when preload
cost exceeds the startup budget.

## Allocate and recover

For square pixels the starting DPR is the smaller of requested DPR and
`sqrt(pixelBudget / (cssWidth * cssHeight))`. Size internal attachments from
physical dimensions once. Estimate each target as width × height × bytes per
pixel × samples × layers. Count depth, resolves, each mip, histories and both
sides of ping-pong pairs. Include overscan and alternate cameras. Treat this
as an estimate of image storage, excluding driver alignment and transient
reuse. A full chain on a square 2D image adds roughly one third.

Coalesce resize events. Skip collapsed views or ensure every downsample
level stays at least one pixel and all reciprocals are finite. Recreate
size-dependent resources together, reset projection and invalidate histories.
Test small windows, extreme aspect ratios, repeated mount and teardown,
unavailable adapters, initialization failure and device loss during load.
Cancel outstanding work and dispose each owner once. Expose a clear retry
or supported fallback, including when a stale async result arrives later.

## Diagnostics and failure cases

- Stable median with a first-entry spike suggests compilation or upload.
  Compare pass labels from the loading route with the first slow frame.
- Fast CPU and slow presentation can mean GPU saturation or pacing. Inspect
  hardware timings and refresh cadence before optimizing traversal.
- A disappearing mirror that saves nothing may still render offscreen.
  Gate before allocating, drawing or copying. Recheck through other cameras.
- A fast result with lower visible detail needs a paired crop, an error
  estimate and a motion sweep through the switch. Publish the trade-off.
