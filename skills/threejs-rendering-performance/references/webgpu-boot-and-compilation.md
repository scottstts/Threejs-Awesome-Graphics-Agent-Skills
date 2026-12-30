# WebGPU boot, shader compilation, and warm-up

Use this reference to cut startup load time without violating zero mid-game
cold loading. In WebGPU Three.js scenes, shader/pipeline compilation and serial
CPU/asset preparation usually dominate cold load time; fix both structurally
before trimming warm-up coverage.

## Contents

- Eliminate shader and pipeline multiplication
- Zero-cold-compile warm-up without throwaway work
- Overlapped boot parallelism and worker scheduling
- Mobile and multi-zone scaling pitfalls
- Offline baking for heavy static fields
- Wall-clock-proportional loading progress
- When to stop (low-ROI traps)
- Diagnostics and failure cases

## Eliminate shader and pipeline multiplication

Three.js WebGPU caches compiled shader programs by exact WGSL string. Baking
per-material constants (`tint`, `scale`, `roughness`, `metalness`, `desat`,
`repeat`) as WGSL literals inside a shared material factory turns `~8` shading
models into hundreds of distinct `30–50 KB` fragment shaders — each compiled
multiple times across main MRT, probe, shadow, and mirror passes.

1. **Parameterize shared factories with packed uniforms:** Pack per-slot scalars
   and tints into `2–3` `vec4` `uniform()` nodes so every material sharing a
   structural topology compiles **one** WGSL program.
2. **Use `NodeMaterialInstance` templates for high-count material families:**
   When dozens of zones or architectural parts share one shading graph with
   different colors, textures, or per-object probes, instantiate lightweight
   template instances (`materialRef` / `NodeUpdateType.OBJECT` bindings) from a
   small pool of base templates keyed strictly by structural shader features
   (e.g., normal-map presence, cutout alpha, sunlit flag, skinning, double-sided).
3. **Prune unused material suites before compilation:** Collect the material
   slots actually referenced by built geometry, foliage, and movers per region
   upfront, and build only referenced slots rather than instantiating every
   material in every zone.
4. **Collapse redundant pass/material variants:**
   - Avoid duplicating entire material graphs for transient states (such as a
     coverage/fade uniform that can live in one shader without `sample_mask`
     duplication where unnecessary).
   - Share one reusable `PMREMGenerator`, shared procedural noise/turbulence
     textures, and mutable-uniform sky/environment materials across capture
     passes.
   - Deduplicate `InstancedMesh` vs. `Mesh` variants where small static
     instanced groups can be flattened into static batches without blowing VRAM.

```js
import { MeshStandardNodeMaterial, Vector4 } from "three/webgpu";
import { uniform } from "three/tsl";

// Anti-pattern: baking tint/roughness/scale as JS literals compiles 1 WGSL shader per slot.
// Fix: pack per-slot parameters into vec4 uniforms so every slot compiles ONE shared WGSL program.
export function createSharedSurfaceMaterial(params) {
  const mat = new MeshStandardNodeMaterial();
  const tintAndRough = uniform(new Vector4(params.r, params.g, params.b, params.roughness));
  const detailParams = uniform(new Vector4(params.scale, params.metalness, params.aoWeight, 0));
  mat.colorNode = baseGrain(detailParams.x).mul(tintAndRough.xyz);
  mat.roughnessNode = tintAndRough.w;
  mat.metalnessNode = detailParams.y;
  return mat;
}
```

## Zero-cold-compile warm-up without throwaway work

Warming up reachable states upfront prevents mid-game stalls, but naive warm-up
loops routinely waste `50–70%` of boot time compiling pipelines the live frame
never uses or immediately evicts:

| Anti-pattern | What actually happens | Zero-loss fix |
| --- | --- | --- |
| Calling `renderer.compileAsync(scene, camera)` against the default canvas target | Compiles single-target canvas pipelines without HDR/MRT velocity or depth attachments; `RenderPipeline` / `scenePass` then recompiles everything synchronously on frame 1 | Configure `scenePass`'s exact `renderTarget`, `_mrt`, and `contextNode` (or warm directly through the real `RenderPipeline`) so every compiled pipeline matches live draws |
| Compiling an auxiliary/mirror pass at `callDepth: 0` with identical attachment formats but a different `contextNode` | Three.js `RenderContexts` returns the same `RenderContext` instance as `scenePass` and **evicts** the just-compiled `scenePass` pipelines, causing synchronous recompiles on warm-up frame 0 | Compile auxiliary/mirror passes with their real distinct attachment configuration or nest them at their live `callDepth` / context without mutating `scenePass`'s cached context |
| Depthless off-screen / RTT / bloom / PMREM targets compiled with `renderer.depth` | `compileAsync` compiles an unused depth-enabled variant, then the real depthless draw recompiles synchronously | Sync `depth` / `stencil` flags to the target's actual `depthBuffer` / `stencilBuffer` during auxiliary precompilation |
| Brute-force warm-up rendering hundreds of poses × 2 frames | Wastes seconds rendering redundant full-resolution frames and repeats identical shader signatures | Derive a verified **minimal covering set** of views exercising every unique `(material, pass, MRT, lighting, shadow, winding, effect)` signature; render `2` frames only on the first pose to exercise both TAA/ping-pong targets and `1` frame per remaining covering pose |
| Per-view `await device.queue.onSubmittedWorkDone()` stalls | Serializes CPU and GPU on every single warm-up shot | Batch warm-up renders and issue a single GPU fence at the end of each batch (keeping per-shot syncs only for explicit capture modes) |
| Parallel 16-way `compileAsync` on software adapters (SwiftShader) | Software WebGPU fallback hits GPU watchdog timeouts under heavy parallel compile load | Inspect adapter info (`isFallbackAdapter` / software vendor) and fall back to paced batched synchronous frames on software adapters while keeping parallel `compileAsync` on hardware GPUs |
| `CompileScheduler` rAF idle gaps during warm-up | Yielding to `requestAnimationFrame` every `8 ms` leaves half of each `16.7 ms` frame idle while loading | Pace compile scheduler yields via `MessageChannel` between `~30 Hz` UI paint ticks, keeping Three's `Animation` loop strictly on native `requestAnimationFrame` |

Always keep hidden effects, particles, switches, and secondary layers revealed
during warm-up (`visible = true`, `frustumCulled = false`, active pool count
`>= 1`), then restore visibility, reset temporal/TAA history, advance
`nodeFrame`, and verify `runtimeCold === 0` across every reachable pose and
gameplay transition.

```js
// Target-matched precompile + warm-up: match scenePass's real renderTarget, MRT, and contextNode
// so compileAsync builds the exact live pipelines instead of throwaway default-canvas variants.
async function precompileAndWarm(renderer, pipeline, scenePass, scene, camera, coveringPoses) {
  const revealRestore = revealHiddenEffects(scene);
  const prevTarget = renderer.getRenderTarget();
  const prevMRT = renderer.getMRT();
  const prevContext = renderer.contextNode;
  try {
    // Frame 0 initializes RenderPipeline / scenePass targets & MRT attachments once
    applyPose(camera, coveringPoses[0]);
    pipeline.render();

    // Precompile remaining hidden/distant geometry directly against scenePass's live target & MRT
    renderer.setRenderTarget(scenePass.renderTarget);
    renderer.setMRT(scenePass._mrt);
    renderer.contextNode = scenePass.contextNode;
    await renderer.compileAsync(scene, camera);

    // Restore live pipeline state and render minimal covering poses (2 frames once for TAA/ping-pong)
    renderer.setRenderTarget(prevTarget);
    renderer.setMRT(prevMRT);
    renderer.contextNode = prevContext;
    pipeline.render(); // 2nd frame on pose 0 warms TAA/history branches
    for (let i = 1; i < coveringPoses.length; i++) {
      applyPose(camera, coveringPoses[i]);
      pipeline.render();
    }
    await renderer.backend.device.queue.onSubmittedWorkDone(); // single batched fence
  } finally {
    renderer.setRenderTarget(prevTarget);
    renderer.setMRT(prevMRT);
    renderer.contextNode = prevContext;
    revealRestore();
    resetTemporalHistory(pipeline);
  }
}
```

## Overlapped boot parallelism and worker scheduling

Never waterfall independent startup work (`await init -> await fetch -> await decode -> await build -> await compile`). Overlap every independent stage from millisecond zero:

1. **Launch independent work alongside `renderer.init()`:** Start network
   fetches, compressed-texture loader initialization (`KTX2Loader.init()`),
   geometry/meshopt decoder workers, procedural generation workers, and
   precomputed lookup workers immediately at boot entry. Add
   `<link rel="preconnect" href="..." crossorigin>` for external asset origins.
2. **Await only at the consumer boundary:** Let sky setup await only sky tables,
   geometry assembly await only its manifests/meshes, and compilation await
   resolved materials — keeping all promises observed inside one boot error
   chain so any failure aborts startup cleanly.
3. **Stream packed archives progressively into transcoders:** When downloading
   a stored `.pak`/ZIP archive of KTX2 textures, parse completed entries on the
   stream and hand each `ArrayBuffer` straight to transcoder workers while the
   rest of the archive is still downloading.
4. **Prevent worker starvation and single-worker tails:**
   - Schedule multi-worker geometry/bake jobs **longest-processing-time first
     (LPT)** so the heaviest zone or asset starts immediately rather than
     creating a trailing single-core stall.
   - Keep `2` tasks queued per transcoder worker and break large synchronous
     main-thread assembly functions with short `MessageChannel` flushes every
     `~16 ms` so workers never idle waiting on main-thread `onmessage` dispatch.
   - Terminate temporary boot-only worker pools as soon as startup completes.
5. **Pre-decode hidden post-pass LUTs upfront:** Post effects such as SMAA
   ship embedded data-URL LUT textures; decode and upload them during boot
   setup so the first live frame never triggers a late texture creation.

## Mobile and multi-zone scaling pitfalls

Multi-room or open-world builds often stay fast on desktop (8+ cores, fast
Metal/DXIL cache, wide RAM) while quietly regressing mobile boot time and
memory by `3–5×` as new zones are added. Enforce these structural rules across
every newly added asset or room:

- **Paint procedural atlases directly at target scale:** Never rasterize
  complex canvas/procedural atlases at desktop `2048×1024` inside a worker and
  downsample afterward for mobile; pass `screenAtlasScale` into the painter and
  worker directly so pixel work drops `4×`.
- **Route imported `.glb`/`.gltf` textures through the same cap and release
  path:** External prop models frequently bypass procedural texture caps,
  mobile downsampling, eager `renderer.initTexture(tex)`, and `bitmap.close()`.
  Run one shared post-load texture hygiene pass across every scene and prop
  loader.
- **Instantiate only referenced material slots per zone:** Constructing a full
  `150+` material library per room multiplies JS `NodeMaterial` and PMREM node
  allocations by `N` zones (`3,000+` dead materials). Build or look up material
  slots lazily from the set actually present in each zone's meshes.
- **Never duplicate heavy procedural work across workers:** Do not run the same
  cloth drape, SDF field, or mesh builder once inside a zone geometry worker
  and a second time inside a texture/atlas worker; compute once and pass the
  compact result.
- **Size worker prefab/mesh caches above per-zone unique counts:** An LRU cache
  cap (e.g., `2000` entries) smaller than a single detailed zone's unique
  instanced prefabs thrashes continuously during worker builds.
- **Attach visibility/water/transmission gates *before* warm-up:** Running
  exterior warm-up views before attaching interior water/transmission gates
  triggers full-screen transmission copies and mip generation on every warm-up
  frame.

## Offline baking for heavy static fields

When runtime boot spends seconds baking static contact shadows, 3D clearance
volumes, static shadow atlases, per-vertex Macro AO + bent normals, multi-bounce
irradiance probe grids, or static cloth drapes:

- Move the bake into a deterministic offline CLI tool writing a versioned,
  compressed binary pack (e.g., split-byte delta + `deflate-raw` chunks, or
  flat typed-array binary with a header layout hash and per-mesh vertex counts).
- Validate the signature on load (`$threejs-rendering-audit`) so geometry edits
  never silently mismatch the bake.
- Keep offline baking strictly for static geometry; exclude dynamic/animated
  objects cleanly and verify the runtime still compiles zero late pipelines.

## Wall-clock-proportional loading progress

A progress bar that allocates equal slices to unequal stages races through
early steps and appears frozen on shader compilation or texture decoding.

- Measure real first-time wall-clock durations for each stage (including cold
  network transfer and cold shader compile) and derive proportional stage
  weights with `bootStageWeights()` in
  [webgpu-probe.mjs](../scripts/webgpu-probe.mjs).
- Drive progress from fine-grained milestones: streamed archive bytes,
  per-texture decode completions, per-worker geometry completions, per-pipeline
  `compileAsync` callbacks, and per-pose warm-up ticks, inserting explicit
  paint yields before opaque GPU fences so the UI visibly advances.

## When to stop (low-ROI traps)

Free-win optimization hits sharp diminishing returns once structural waste is
removed. Stop and report remaining costs honestly when the next change crosses
into high risk for minimal gain:

- **Do not optimize underneath an immovable parallel floor:** If KTX2
  transcoding finishes inside a `1.6 s` parallel CPU scene-assembly window,
  adding IndexedDB/OPFS caching for transcoded textures adds cache-invalidation
  bugs for near-zero wall-clock speedup.
- **Do not flatten genuinely distinct structural pipelines at high VRAM cost:**
  Once constant-baked duplicate shaders and throwaway compiles are gone, the
  remaining pipelines come from real structural combinations (MRT counts,
  `Mesh` vs. `InstancedMesh`, shadow flags, flipped winding). Further cuts
  usually require invasive render-graph rewrites or VRAM-heavy flattening.
- **Do not move tightly coupled scene-graph assembly into workers for sub-second
  gains** if rooms wire up closures, lights, and reactive hooks directly.
- **Do not trade away zero-cold-compile guarantees** (e.g., deferring required
  shaders or visible assets into gameplay) just to shave a second off boot.

## Diagnostics and failure cases

- **Cold-profile vs. warm-browser cache illusion:** Browser disk caches hide
  native Metal/DXIL compile time on reload, while JS TSL `NodeBuilder` graph
  construction and WASM texture transcoding still run from scratch every load.
  Profile both empty-cache cold boot and repeat-visit warm boot separately.
- **Zero-match warm-up check:** Always log both `bootAsync`, `bootSync`, and
  `runtimeCold` pipeline counts; a fast boot with `runtimeCold > 0` failed the
  no-cold-loading contract.
- **Browser `hardwareConcurrency` clamps:** Some browsers clamp
  `navigator.hardwareConcurrency` (e.g., to `4`); cap boot worker pools cleanly
  (`Math.min(maxPool, Math.max(2, cores))`) so pools do not oversubscribe cores.
