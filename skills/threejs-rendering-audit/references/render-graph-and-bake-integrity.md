# Render-graph, coordinate, and bake integrity

Use this reference to audit pass ordering, nested cameras and render targets,
transform propagation, mirrored-space UV/geometry contracts, and offline-baked
lighting/AO/geometry assets in Three.js WebGPU projects.

## Contents

- Pass ordering and visibility invariants
- Nested passes, reflectors, and probe cameras
- Transform propagation and matrix-dirty traps
- Scene-graph, lighting clearance, and enclosure checks
- Coordinate, UV, material-slot, and moiré hygiene
- Offline bake and asset-pack integrity
- Diagnostics and failure isolation

## Pass ordering and visibility invariants

- **Shadows before main-camera mesh culling:** Any per-frame frustum, portal,
  or sub-rect mesh culler that sets `mesh.visible = false` must run **after**
  all directional clipmap, cascade, and local live-shadow updates — or restore
  culled visibility before shadow passes and re-apply afterward. If main-camera
  culling hides a caster before a cached shadow map refreshes, that caster is
  baked missing and pops into view only on a later hysteresis step. As a
  belt-and-suspenders guard, cached shadow renderers should force every listed
  caster `visible = true` during depth rendering and restore prior state inside
  `try/finally`.
- **Single-frame shadow/cull ordering check:**

```js
// Correct frame order: restore -> update shadows -> apply camera culling -> render
meshCuller.restoreAll();
localShadows.update(renderer, visibleZones, movers);
sunShadows.update(renderer, camera);
meshCuller.apply(views, visibility, camera);
pipeline.render();
```

- **Portal culling vs. shared walls and cross-zone containment:** When a room
  system assigns each shared bulkhead slab to only one adjacent zone, culling
  the owning neighbor opens void holes behind open-backed furniture and cladding
  seams, and lets per-zone procedural plants grow through un-owned walls. Either
  give every non-owning face a thin closed backing liner in its own zone or
  include neighboring boundary solids during both growth and probe/shadow bakes.
- **Keep `camera.updateWorldMatrix(true, false)` current** before frustum or
  visibility culling and keep planar mirror `projectionMatrix` un-obliqued
  during frustum culling (applying oblique near-plane clipping only inside the
  mirror render call).

## Nested passes, reflectors, and probe cameras

1. **Isolate `renderer.contextNode` inside nested renders:** A planar mirror or
   sub-view running inside `scenePass` inherits `scenePass.contextNode` (such as
   main-camera SSAO or screen-space contact shadows). Without swapping
   `renderer.contextNode` to a plain base context inside `try/finally`, the
   nested pass stamps main-camera screen-space AO onto reflections and triggers
   duplicate uncompiled pipeline variants.
2. **Preserve `_reversedDepth` and `coordinateSystem` on cloned virtual
   cameras:** `camera.clone()` resets `_reversedDepth = false` (and fresh
   cameras start with default `coordinateSystem`). In Three.js WebGPU, if
   either `reversedDepthBuffer && !cam._reversedDepth` or
   `cam.coordinateSystem !== renderer.coordinateSystem`, render 1 sets
   `projectionMatrixNeedsUpdate = true` and calls `cam.updateProjectionMatrix()`,
   silently wiping any custom oblique/portal projection matrix for that frame.
   Copy both flags before writing the custom projection matrix:

```js
// Required before writing any custom oblique/portal projectionMatrix on a cloned camera
const mirrorCam = mainCam.clone();
mirrorCam._reversedDepth = renderer.reversedDepthBuffer;
mirrorCam.coordinateSystem = renderer.coordinateSystem;
mirrorCam.projectionMatrix.copy(obliqueProjection);
```

3. **Always audit layer masks on secondary cameras:** `new THREE.CubeCamera()`
   and custom shadow `PerspectiveCamera` instances default to **layer 0 only**.
   If plants, glass, sky, or characters live on non-zero layers, reflections and
   shadows silently omit them while still paying full copy/render cost. Set
   explicit `.layers` masks on every probe, mirror, and shadow camera and verify
   them against the scene's layer table.
4. **Restore every mutated renderer/scene flag in `try/finally`:** Guard
   `renderTarget`, `mrt`, `contextNode`, `autoClear`, `clearColor`,
   `material.visible`, `mesh.visible`, and substituted materials with
   `try/finally` so an error or early return cannot corrupt subsequent frames.
5. **Know the three `overrideMaterial` rules in Three.js WebGPU:**
   - **Root scene only:** Three.js reads `overrideMaterial` strictly from the
     **root** `Scene` passed to `renderer.render(rootScene, camera)`. Setting
     `childScene.overrideMaterial = skyMat` on a nested `Scene` added under a
     parent `skyScene` is silently ignored, letting live lit/emissive interior
     meshes leak into sky-only probe bakes.
   - **`allowOverride === false` bypasses it:** Any material with
     `allowOverride = false` keeps its own shader.
   - **Transparency inheritance:** WebGPU `overrideMaterial` copies
     `material.transparent || material.transmission > 0 || material.transmissionNode || material.backdropNode`
     onto itself per object. When a sky-only or matte-occluder bake must treat
     interior meshes uniformly (or when only a subtree should be overridden),
     swap each mesh's `material` explicitly and restore inside `try/finally`.
6. **Re-dirty frozen static shadow maps after isolated bakes:** `LightProbeGrid`
   baking hides non-active zones/actors and resets `sun.shadow.needsUpdate = false`
   on the last isolated zone. Always re-bake the full static sun shadow map with
   all intended static layers visible once isolated probe baking finishes.

## Transform propagation and matrix-dirty traps

- **`worldToLocal()` on a child inside a moving parent with static siblings:**
  Calling `child.worldToLocal(v)` invokes `updateWorldMatrix(true, false)` up
  the ancestor chain, which updates the parent's `matrixWorld` and clears
  `parent.matrixWorldNeedsUpdate = false` — without updating sibling static
  meshes that use `matrixAutoUpdate = false`. On the next render, those siblings
  never receive the parent's new world transform. Use a preallocated inverse
  matrix (`parentInv.copy(parent.matrixWorld).invert()`) instead of calling
  `worldToLocal()` on children of moving containers.
- **Keep bounding-sphere margins intact:** Avoid calling
  `geometry.computeBoundingSphere()` during late registration passes if an
  earlier pass inflated the sphere to cover vertex-shader wind sway or morph
  displacement.
- **Dirty-range loss on temporarily hidden `InstancedMesh` slots:** When a LOD
  band sets `mesh.visible = false` (`count === 0`), do not clear pending
  instance-matrix/color upload ranges until the slot actually flushes while
  visible; track a per-slot high-water dirty count so returning meshes upload
  their latest transforms.

## Scene-graph, lighting clearance, and enclosure checks

Lint and typecheck never catch spatial rendering defects that turn whole rooms
invisible or cast giant shadow blobs. Audit these scene-graph invariants
programmatically across every room or level:

- **Single-sided enclosures viewed from inside:** Glass barrel vaults, domes,
  skylight shells, and interior hulls built with outward-only normals and
  `FrontSide` materials become 100% invisible from inside (or inverted from
  outside). Give architectural shells real thickness or verify both interior
  and exterior sightlines against face winding (`DoubleSide` only for thin
  membranes where single-sided volume is genuinely inappropriate).
- **Shadow-casting bulb clearance solids:** Register every shadow-casting lamp
  head and bulb keep-out zone in the scene's obstacle/solid list before running
  procedural plant growth or prop placement. A single swaying leaf or cable
  passing `2–10 cm` in front of a shadow-casting bulb magnifies `20–40×` onto
  walls or beds and saturates PCSS penumbra into a huge, slowly drifting dark
  blob across the room.
- **Enclosed micro-prop shadow waste:** Audit `castShadow = true` on small
  instanced clutter sitting completely inside opaque bowls, drawers, or sealed
  housings; they emit zero visible shadow while multiplying shadow-pass draws.
- **Consistent caster frustum culling:** When live shadow passes split casters
  into movers and dynamic foliage/plants, apply the exact same camera-frustum
  intersection (and per-cube-face frustum for point lights) to every caster
  class rather than distance-only checks on foliage.

## Coordinate, UV, material-slot, and moiré hygiene

| Defect class | Typical root cause | Audit check |
| --- | --- | --- |
| Mirrored text, dials, or asymmetric decals | Room or wing built with negative-scale / `mirrorZ` without flipping horizontal UVs (`u = mirrored ? 1 - u : u`) or framing in a proper right-handed basis | Test every printed quad's world-space `(dP/du × dP/dv) · normal` handedness and upright V axis in unit tests |
| Radially squashed tilted fittings | Constructing `[X, Y, Z]` basis matrices with unnormalized `X = cross(ref, Y)` | Verify every manual basis matrix has unit-length orthogonal columns and determinant `+1` |
| Material-slot leaks in procedural builders | A sub-helper calls `writer.use(otherSlot)` inside a loop and does not restore the outer slot | Set the material slot before each emitted part inside loops; assert every vertex of a multi-region print-atlas slot lies inside a declared atlas rect |
| Backwards UV closing wedge on variant meshes | Cylindrical `closeU: true` interpolates `u` backwards across the seam on shaders using `floor(uv.x)` / `fract(uv.x)` | Duplicate the seam column with matching normals (`closeU: false`) and inset `u` to `[k + 0.001, k + 0.999]` |
| Atlas mip bleeding at region edges | Sampling `level(lod + k)` without clamping to `[lo + halfTexel, hi - halfTexel]`, unpainted transparent-black canvas gutters, or mismatched painter/layout padding | Fill canvas background with matching ground tone, sync padding constants, and clamp region UV lookups |
| Inverted bevel normals & thin z-fights | `bevel >= 0.5 * minFaceWidth` folds the inset past itself; sheets thinner than depth tolerance (`~1.6 mm` in architectural interiors) fight supporting faces | Enforce `bevel < 0.5 * minFaceWidth` and run clipped coplanar / signed-volume topology audits (`$threejs-procedural-geometry`) |
| Geometric and material moiré | Prime-period tile counts in power-of-2 mipmaps, periodic `i % 2`/`i % 4` brightness stripes, unfolded sloped roof ribs whose world AABB exceeds a flat LOD threshold, or un-LOD'd distant staircases | Band-limit periodic normal/AO/albedo maps by pixel footprint toward coarse mip averages, use aperiodic per-element variation, fold sloped ribs along their oriented bed, and morph distant steps smoothly to area-weighted ramps |
| World-vs-local coordinate mix-ups | World-space masks comparing ship/world `positionWorld` against room-local coordinates, or turning/moving parts using world-space triplanar projection (swimming) | Use `positionLocal` / UVs on moving parts; convert local mask anchors cleanly through room origin and mirror sign |

## Offline bake and asset-pack integrity

When moving expensive lightmaps, shadow atlases, 3D clearance volumes, Macro
AO/bent normals, or cloth drapes offline into binary `.bin` / `.pak` assets:

1. **Exclude every movable or animated caster from static bakes:** Doors,
   curtains, sliding drawers, rotating exhibits, swaying plants, and dynamic
   actors baked into static light/AO leave ghost shadows when they move. Keep
   one shared exclusion list between the runtime static partition and the
   offline baker.
2. **Resolve named targets inside their owning scope:** Avoid broad
   `root.getObjectByName(...)` queries when a scene contains mirrored, pooled,
   or instanced copies; query the exact owning room/sub-tree and assert non-empty
   BVH / caster counts so a silent miss cannot bake an all-white map.
3. **Validate deterministic signatures on load:** Record a layout hash, packet
   manifest, and exact per-mesh vertex counts in the binary header. Fail loudly
   (or report explicitly in diagnostics) on mismatch — never let edited geometry
   silently fall back to neutral `1.0` AO across half a scene.
4. **Prevent vertex-AO striping artifacts:** When subdividing flat walls/floors
   for per-vertex Macro AO, use quad-preserving subdivision (not staggered 45°
   chevron splits), split tiled/cladding fields around abutting partitions so
   buried zero-AO vertices do not bleed dark stripes across visible spans, and
   triangulate concave densified polygons by stripping collinear runs before
   ear-clipping so near-collinear ears do not leave non-manifold pinholes.
5. **Respect `ArrayBuffer.byteOffset` and production bundle boundaries:** When
   constructing typed-array views over sliced `Uint8Array` payloads from a pack,
   slice only if `byteOffset % elemBytes !== 0` and pass explicit `byteOffset`
   and element lengths. Keep large externally hosted `.pak`/`.bin` files, dev
   notice files, and dev-only URL query flags out of production `dist/` outputs.

## Diagnostics and failure isolation

- **Pass-order & shadow audit:** Walk across a portal boundary or fly from an
  interior room to an exterior view while comparing the live cached shadow map
  against a forced full-caster refresh on the same frame.
- **Layer-mask parity check:** Render each `CubeCamera`, mirror, and shadow
  camera with a sentinel material on non-zero layers (`plants`, `sky`, `glass`)
  to confirm intended layers appear and excluded layers (`fx`, self) do not.
- **Offline bake coverage report:** Log `matchedMeshes / totalStaticMeshes`,
  `matchedVertices`, and any packets falling back to neutral values on boot;
  treat unexpected fallbacks as test failures.
- **Print-atlas & orientation test:** Assert programmatically in unit tests
  that 100% of vertices on atlas slots lie inside declared region rects and
  that readable quads have outward right-handed front-face UVs.
