# Zero-loss runtime optimization

Use this reference to eliminate per-frame GPU, CPU, IPC, and VRAM waste in
Three.js WebGPU scenes while keeping rendered pixels and simulation behavior
equivalent. Every pattern below targets wasted work rather than quality cuts.

## Contents

- Uniform arrays, bind groups, and partial buffer uploads
- Batching, instancing, and draw-call reduction
- Zero-loss TSL shader compaction and pass hygiene
- Off-screen, shadow, and idle work gating
- CPU hot paths and Worker/WASM boundaries
- Releasing dead VRAM and CPU backing stores
- Diagnostics and failure cases

## Uniform arrays, bind groups, and partial buffer uploads

1. **Always scope shared `uniformArray(...)` explicitly:** In Three.js WebGPU
   (verified in r187), an unscoped `uniformArray(...)` defaults to `objectGroup`
   (`NodeUpdateType.OBJECT`), causing the renderer to allocate per-object
   uniform buffers and re-upload the entire array on **every draw call**
   (hundreds to thousands of `queue.writeBuffer` calls and multi-MB/frame PCIe
   traffic).
   - Bind global shared arrays to a dedicated `sharedUniformGroup` with
     `NodeUpdateType.RENDER` (or `NodeUpdateType.NONE` for truly static boot
     tables):
     - Beware placing shared arrays in `renderGroup` when materials also sample
       `screenCoordinate` (`ScreenNode`), which can assign unique per-material
       uniform IDs inside `renderGroup` and break `getSharedBindGroup()`.
     - Beware `frameGroup` (`NodeUpdateType.FRAME`) when driving a manual
       `requestAnimationFrame` loop instead of `renderer.setAnimationLoop(...)`:
       in Three.js WebGPU, `nodeFrame.update()` (`frameId++`) is invoked inside
       `setAnimationLoop`, so `frameGroup` uniforms freeze under a custom rAF
       loop unless you use `NodeUpdateType.RENDER` or advance `nodeFrame`
       explicitly.
   - Respect WebGPU baseline limits: keep active bind groups within `<= 4`
     (including `render`, shared group, `object`, and any `ArrayCamera` group)
     and pack related constant tables into a single `uniformArray` to stay
     within `<= 12` uniform buffers per shader stage.

```js
import { uniformArray, sharedUniformGroup, NodeUpdateType } from "three/tsl";

// One dedicated shared group collapses per-draw uploads into one per-render upload
export const sharedArraysGroup = sharedUniformGroup("sharedArrays", 0, NodeUpdateType.RENDER);

export const lightEntriesUniform = uniformArray(lightEntries, "vec4")
  .setGroup(sharedArraysGroup);
```

2. **Use tight `addUpdateRange` and skip empty uploads:** For dynamic
   `InstancedMesh`, particle, decal, and track buffers:
   - Compact active entries densely (or track dirty start/end spans) and call
     `attr.clearUpdateRanges(); attr.addUpdateRange(offset, count * itemSize);`
     instead of uploading full-capacity buffers every frame.
   - When `activeCount === 0`, set `mesh.visible = false` (keeping `>= 1`
     degenerate instance only during boot warm-up) and **clear
     `buffer.needsUpdate = false`** so zero-count frames do not issue empty
     writes.
   - When an instanced LOD slot hides (`visible = false`), retain its dirty
     high-water count until it next becomes visible so transforms written while
     hidden are not dropped.

## Batching, instancing, and draw-call reduction

Match the batching primitive to triangle density and culling needs — never
apply one container blindly across an entire scene:

| Workload | Best representation | Trade-off / pitfall to verify |
| --- | --- | --- |
| Many static opaque meshes per room/chunk sharing a material | Merge static opaque meshes + small static `InstancedMesh`es per material slot | Keep dynamic/animated parts excluded; leave rooms needing per-object sightline or portal culling unmerged |
| Many low-triangle meshes across varied geometries (`<= ~25%` of scene tris) | `BatchedMesh` per material with prefix band ordering (`near / mirror / view / all`) | Cuts main-thread CPU draw submission `4–6×`, but Three.js `BatchedMesh` reads per-instance transforms via vertex texture fetches (`textureLoad`) |
| High-triangle hero/architectural materials (`~75%` of scene tris) | Hardware `InstancedMesh` (with per-pass prefix culling & shared `instanceMatrix`/`instanceColor` across paired parts like trunk + canopy) | Avoids the `BatchedMesh` vertex-texture bandwidth regression on dense geometry (hybrid batching combines both wins) |
| Articulated multi-part rigid characters/robots (`30–80` rigid parts) | Collapse into `~4–6` per-slot `SkinnedMesh`es sharing one rigid bone `Skeleton` (`DetachedBindMode`) + `1` merged shadow-caster `SkinnedMesh` | Drops per-actor shadow draws from `60+` to `1` per shadow tile while preserving per-part local UVs/normals via un-skinned varyings |

- **Avoid mid-frame `_indirectTexture` overwrite stalls:** Do not mutate a
  `BatchedMesh` indirect/ordering texture between two submits referencing the
  same batch in one frame; doing so triggers a GPU read-after-write hazard
  stall. Use static multi-band prefix slices (`setDrawRange` / count offsets)
  instead.

## Zero-loss TSL shader compaction and pass hygiene

- **Materialize reused TSL subgraphs with `.toConst()` / `.toVar()`:** Without
  explicit SSA binding, referencing a composite TSL expression in multiple
  downstream nodes emits duplicate WGSL arithmetic and texture fetches.
- **Guard zero-weight branches coherently:** Wrap disabled lights
  (`intensity <= 0`), zero-weight environment blends (`If(weight.greaterThan(0))`),
  unused height/distance bands, empty shadow levels, and off-limb sky/atmosphere
  layers inside `If(...)`. Avoid `select()` around heavy loops or texture
  clusters (WGSL evaluates both operands of `select()`).
- **Preserve exact mipmaps inside non-uniform branches:** Compute
  `const dx = dFdx(uv); const dy = dFdy(uv);` before the branch and sample via
  `.grad(dx, dy)` (`textureSampleGrad`) — or `.level(0)` for unfiltered
  lookup tables — so WGSL uniformity rules and mip selection stay exact.
  *Measured caveat:* always benchmark triplanar axis-skipping with
  `textureSampleGrad` on target GPUs; on organic curved meshes, dynamic branch
  divergence plus explicit-gradient overhead can run slower than unconditional
  implicit-LOD sampling, whereas flat axis-aligned architecture wins cleanly.
- **Roll repetitive structures into WGSL `Loop`s:** Replacing `30–50` unrolled
  primitive tests or `3×3×3` cellular noise taps with a compact TSL `Loop` +
  `uniformArray` cuts shader code size, compile time, and VGPR register
  pressure; add a trig-free static noise variant when inputs do not animate.
- **Use hardware depth-comparison shadow sampling:** Replace manual `2×2`
  bilinear `textureLoad` PCF (`48–66` loads/lamp) with `Depth16Unorm` (same
  `2 B/texel` footprint as `R16F`) + hardware `textureSampleCompareLevel`
  (cutting texture ops `4×`), paired with deferred uniform reads and full-umbra
  early-out.
- **Strip lighting and shading from depth/normal prepasses:** Disable scene
  lighting (`Lighting.enabled = false`) on opaque depth/normal prepasses and
  bypass heavy fragment shaders (such as water or sky) while preserving vertex
  displacement and depth writes.
- **Move overdraw-heavy volumetric FX to half resolution:** Render stacked
  soft fire/smoke billboards and volumetric raymarches into a `0.5×`
  single-sample premultiplied `HalfFloatType` target right after the `0.5×`
  depth prepass, use circumscribed octagons instead of quads (`-17%` corner
  fragments), `Discard()` outside radius or behind opaque depth *before* 3D
  texture fetches, and composite in one fullscreen pass.

## Off-screen, shadow, and idle work gating

- **Static + live shadow splitting:** Bake static architecture into a high-res
  map once (`autoUpdate = false`) and cast a tight texel-snapped live map only
  for moving actors/props (often cutting per-frame shadow triangles by `80–90%`).
  Disable `castShadow` on completely enclosed micro-props (e.g., objects inside
  an opaque container rim) and guard idle shadow invalidation so stationary
  actors, doors, or machinery do not rebuild static tiles every frame.
- **Frustum-cull every live shadow caster class (and per cube face):** Apply
  the same camera-frustum intersection test to dynamic foliage/plants as to
  moving actors — never leave plants on sphere-distance-only culling. For
  point-light shadow cubes, test each caster against each face's own frustum
  rather than the 6-face union.
- **Pack multi-zone shadow atlases to square-ish aspect ratios:** When a shared
  live shadow pool allocates its target to `maxZoneWidth × maxZoneHeight`,
  combining one wide strip (`3392×512`) with one tall strip (`1536×2048`)
  allocates `3392×2048` (`> 2×` wasted VRAM). Choose near-square tile packing
  widths per zone so shared pool footprints stay compact.
- **Dirty-tile shadow restoration & batched blits:** When restoring static
  tiles into a live shadow atlas for moving casters, copy only dirty tile
  rectangles in a single batched multi-quad depth blit rather than copying the
  full atlas or submitting one render pass per tile.
- **Per-cell / screen-tile light culling:** Prune static interior light grids
  conservatively by deck/room planes and coarse static shadow-atlas max-depth
  readbacks at boot (`-50–65%` fragment light-loop work, pixel-identical), or
  run a `16×16` screen-tile compute depth-bounds light culler after the depth
  prepass for dense overlapping lamp counts.
- **Gate planar reflections, mirrors, and probes strictly by visibility:**
  Skip planar water/mirror passes when the reflecting plane is out of frustum,
  occluded by sightlines/walls, or in exterior/far-room views; unify multiple
  periodic outdoor cube probes into one round-robin refresh queue instead of
  refreshing several probes on the same frame.
- **Sort opaque rooms front-to-back** (by portal BFS depth) and skip exterior
  shells when no visible interior zone exposes a window or opening.

## CPU hot paths and Worker/WASM boundaries

- **Eliminate JS `Map`/string hashing, linear scans, and object churn in
  builders and loops:** Replace string-keyed vertex/voxel `Map`s (`"${x},${y},${z}"`),
  `Map<number, number[]>` cloth self-collision buckets, `O(N)` rest-height scans
  that bypass an existing spatial grid, and per-element
  `Vector3`/`Color`/`Matrix4`/closure allocations with flat typed-array
  open-addressed hash tables, CSR adjacency indices, direct typed-array reads,
  and module-level scratch vectors/matrices.
- **Gate idle tickers and DOM writes:** Early-out of physics, animation, and
  transform rebuilds when actors or machines are idle/off; fast-path boundary
  blend weights (`a === 0 || a === 1`) to skip redundant `slerp`s; guard HUD
  DOM attribute/style mutations with dirty checks and `contain: layout style`.
- **Use a Worker + single-buffer boundary for heavy CPU simulation:** When
  large physics or destruction systems still tax the main thread (`> 2–3 ms`),
  move the entire simulation state into a dedicated Web Worker (and optionally
  a freestanding WASM SIMD128 kernel inside that worker). Never cross JS<->WASM
  or Worker boundaries per entity; step the entire active population in one
  call and transfer one compact `ArrayBuffer` of dirty transforms per frame
  straight into GPU uploads, backed by a lightweight synchronous main-thread
  proxy for camera/aim raycasts.

## Releasing dead VRAM and CPU backing stores

Audit every GPU target and CPU buffer after boot completes:

1. **Drop unused post-bake depth and color attachments:**
   - If a baked shadow atlas is later updated only via `depthTest: false`
     min-blended overlays, bake tiles through a small temporary depth-enabled
     tile target, copy into a `depthBuffer: false` atlas, and dispose the
     temporary target in `finally` (saving hundreds of MB of dead `depth32float`
     VRAM and per-frame load/store bandwidth).
   - For depth-only custom shadow arrays/clipmaps, allocate `count: 0`
     color attachments so Three.js does not allocate an unused `RGBA8` color
     buffer alongside `depth32float`.
2. **Release pinned 2D canvases, bitmaps, and raw asset slabs:**
   - Once a **static immutable** `CanvasTexture` finishes initial GPU upload
     and mip generation (`tex.onUpdate`), set `canvas.width = canvas.height = 0`
     to free its CPU/Skia backing store (`8192²` canvas = `256 MB`). Apply this
     strictly to immutable textures whose `needsUpdate` will never be flipped
     `true` again (and regenerate or handle them if supporting full GPU
     device-loss recovery).
   - Call `renderer.initTexture(tex)` eagerly on decoded image textures (both
     procedural textures and imported `.glb`/`.gltf` textures) and immediately
     `bitmap.close()` CPU `ImageBitmap`s.
   - Slice compact typed arrays out of large downloaded `.bin` buffers so the
     multi-megabyte raw download buffer can be garbage-collected immediately.
   - Drop temporary BVH heap nodes and cloth/baking scratch buffers after
     compiling flat typed-array runtime indices.

## Diagnostics and failure cases

- **Zero-loss verification gate:** After every optimization pass, run a paired
  pixel diff across reference views (`mean diff < ~0.05/255` for deterministic
  static scenes, or bit-exact SHA-256 digests for geometry/textures/fields),
  verify `runtimeCold === 0`, and check before/after metrics via
  [webgpu-probe.mjs](../scripts/webgpu-probe.mjs).
- **Optimizing CPU while GPU-bound (or vice versa):** A `BatchedMesh` rewrite
  that cuts main-thread CPU `5×` while adding `+16 ms` GPU time is a net
  regression; always read CPU submit time and GPU execution time side by side
  on the same hardware.
- **Forgetting warm-up on idle-hidden pools:** Setting `visible = false` when
  `activeCount === 0` must still expose `>= 1` instance during boot warm-up,
  otherwise the first live emission compiles a cold pipeline mid-game.
