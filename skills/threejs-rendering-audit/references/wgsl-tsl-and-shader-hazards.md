# WGSL, TSL, and shader hazards

Use this reference to prevent and diagnose strict WebGPU/TSL shader bugs that
cause black-screen bloom flashes, tilted lighting, ghost occlusion, or silent
shading regressions across Three.js WebGPU builds. Verify exact TSL node names
and Three.js version behavior against the target installation.

## Contents

- WGSL NaN and undefined behavior guards
- Cyclic normalWorld and normal-space bugs
- Three.js WebGPU material and wrapper traps
- Recursive filter and temporal NaN latching
- Diagnostics and failure isolation

## WGSL NaN and undefined behavior guards

In HDR pipelines with a separable Gaussian bloom pyramid, a **single `NaN`
fragment** poisons its entire mip footprint, producing axis-aligned black
rectangles (`max(color + NaN, 0) = 0`) that flash only at specific view angles.
Eliminate every undefined WGSL operation by construction:

| Hazard | Why it fails in WGSL/Metal/DXIL | Safe pattern |
| --- | --- | --- |
| `pow(x, y)` on signed or unclamped `[0, 1]` base | WGSL `pow(x, y)` is undefined (`NaN`) for `x < 0` even when `y = 2`; float32 `dot(N, V)` can overshoot `1.00000012`, making `1 - abs(dot(N, V)) < 0` | Use TSL `pow2()`/`pow3()`/`pow4()` (which compile to pure multiplies) or `d.mul(d)` for integer powers; clamp Fresnel/rim bases with `saturate(...)` before `.oneMinus()` or `.pow(...)` and prefer multiplies + `sqrt()` for fractional `[0, 1]` powers |
| Inverted `smoothstep(hi, lo, x)` or `x.smoothstep(hi, lo)` | Three.js `MathNode` emits raw WGSL `smoothstep(low, high, x)` verbatim; WGSL is undefined behavior whenever `low >= high` | Always pass ascending edges and invert the output: `smoothstep(lo, hi, x).oneMinus()` or `x.smoothstep(lo, hi).oneMinus()` |
| Unguarded `normalize()`, `cross()`, `det`, `asin()` | Zero-length half-vectors (`l + eye`), parallel `cross(ray, up)`, collapsed grid tips (`w = 0`), or thin extruded slab side-walls (`dFdx(uv) == 0`) produce `NaN` | Guard `lengthSq > 1e-12` or divide by `max(len, 1e-6)`; fall back to an orthogonal axis when `abs(dir.y) > 0.9`; clamp `asin`/`acos` inputs to `[-1, 1]`; keep a non-zero vertex width floor (`>= 1e-4`) before computing normals |
| Unnormalized screen-space finite-difference cross product | In depth-derived normal reconstruction, `abs(cross(dpdx, dpdy))` scales with pixel world area (`viewZ^2`); close to a wall it drops below `1e-6`, shrinking `length(normal)` quadratically into a camera-advancing dark curtain | Normalize `dpdx / max(length(dpdx), 1e-12)` and `dpdy / max(length(dpdy), 1e-12)` **before** taking their cross product so magnitude stays `sin(theta)` regardless of distance, FOV, or DPR |
| Nadir explicit-gradient collapse | Computing horizontal screen footprint from `view.xz` collapses to `(0, 0)` when looking straight down, forcing `.grad(0, 0)` onto mip 0 and aliasing | Provide a finite isotropic fallback direction `(1, 0) * footprint` whenever horizontal view length approaches zero |

```js
import { float, max, dot, abs, saturate, smoothstep, pow2, normalize, select, vec3 } from "three/tsl";

// Safe grazing Fresnel & Gaussian falloff (zero negative-base pow)
const nDotV = saturate(abs(dot(normalWorldGeometry, viewDir)));
const oneMinusNV = nDotV.oneMinus(); // exact >= 0 because nDotV <= 1
const grazingPow25 = pow2(oneMinusNV).mul(oneMinusNV.sqrt()); // exact on [0, 1], no WGSL pow()

const signedDelta = t.sub(0.3).div(0.42);
const gaussian = pow2(signedDelta).negate().exp(); // pure multiply; never .pow(2)

// Safe descending ramp (ascending edges + oneMinus)
const fadeOut = smoothstep(0.004, 0.034, filterWidth).oneMinus();

// Safe cross-product basis (never zero-length on vertical rays)
const refUp = select(abs(ray.y).greaterThan(0.9), vec3(1, 0, 0), vec3(0, 1, 0));
const side = normalize(refUp.cross(ray));
```

## Cyclic normalWorld and normal-space bugs

1. **Never read `normalWorld` to build `material.normalNode`:** `normalWorld`
   is the *perturbed* shading normal. Reading it for triplanar blend weights
   (`triW`), world-space masks, or unperturbed `specAA` creates a dependency
   cycle with `material.normalNode`. Always read `normalWorldGeometry` (flipped
   by `faceDirection` on double-sided surfaces) for geometric weights and masks.
2. **Never pass triplanar normal samples into UV tangent-space `normalMap()`:**
   `normalMap()` builds a tangent basis from `dFdx(uv())` / `dFdy(uv())`, which
   disagrees with world-projected triplanar axes and tilts specular highlights.
   Use world-space whiteout blending followed by view-space normal transform
   (`$threejs-procedural-materials`).
3. **Never add decoded tangent-space normals directly to world `NG`:** A
   decoded tangent normal `(tx, ty, tz)` is centered around `(0, 0, +1)`.
   Adding it raw to `normalWorldGeometry` biases every face toward world `+Z`.
4. **Keep rotated or stretched triplanar normal axes in sync:** When swapping
   or scaling triplanar UV planes (such as vertical wood grain on `P.yx` or
   anisotropic benchtop grain), apply the same UV transform to the normal map
   and transpose the whiteout tangent axes to match.
5. **Gate single-axis heightfield normals on closed solids:** Perturbing a
   hardcoded `+Y` heightfield normal across an entire closed slab corrupts
   vertical sides and undersides. Gate both heightfield evaluation and normal
   perturbation to aligned faces (`NG.y > 0.9`) and fall back to `NG` elsewhere.

## Three.js WebGPU material and wrapper traps

- **Silencing `scene.environment`:** In Three.js WebGPU (`materialEnvIntensity`
  in `three@0.188`), `material.envMapIntensity` is read **only** when
  `material.envMap` is set (`material.envMap ? material.envMapIntensity :
  scene.environmentIntensity`). Setting `material.envMapIntensity = 0` without
  `envMap` is silently ignored and lets `scene.environment` bleed onto water or
  custom-reflected surfaces. Set `material.envNode = vec3(0)` to suppress
  environment sampling cleanly and drop the unused PMREM binding.
- **Transmissive materials and SSAO:** `MeshPhysicalNodeMaterial` with
  `transmission > 0` leaves `material.transparent === false`. If an AO pre-pass
  excludes glass/water by layer while the AO exemption checks only
  `material.transparent || isMeshBasicNodeMaterial`, the transmissive surface
  inherits background opaque SSAO ghosts. Exempt `material.transmission > 0`
  explicitly alongside `transparent` and unlit materials.
- **Coated `MeshPhysicalNodeMaterial` wrappers:** When wrapping a base material
  that writes custom specular IBL into `emissiveNode`, copy
  `emissiveNode` onto the wrapper or reflections vanish. Whenever a wrapper
  overrides `roughnessNode` or `normalNode` (for matte dirt, bare clay, or
  extra micro-bump), recompute specular AA (`specAA`) on the **final** normal,
  re-evaluate custom `envSpec` with that filtered roughness and partial-metal
  `F0 = mix(vec3(0.04), albedo, metal)`, and mask `clearcoatNode` to `0` over
  matte regions.
- **Read-only instance getters (`NodeMaterialInstance` / `QuadMesh`):**
  Shared template instances expose read-only node getters; apply structural
  hooks such as `aoNode` or fullscreen `vertexNode` on the template material
  rather than mutating the instance wrapper.
- **Eager `select()` evaluation:** WGSL `select(falseVal, trueVal, cond)`
  evaluates **both** operands before choosing. Never wrap a heavy texture loop,
  cube-face selection, or raymarch inside `select()` expecting a skip; use
  `If(...)` for genuine branch skipping (keeping implicit-derivative texture
  loads outside non-uniform branches or supplying explicit `.grad()`/`.level()`).
- **Duplicate heightfield raymarches:** Evaluating a parallax/POM helper
  separately in `colorNode`, `normalNode`, and `aoNode` compiles multiple
  independent march loops into WGSL. Materialize the hit result once via
  `.toVar()` / `.toConst()` and verify only one loop exists in the compiled
  shader.

## Recursive filter and temporal NaN latching

Any state updated recursively — exponential moving averages, drag/inertia
filters, velocity histories, or ping-pong accumulation targets — permanently
latches a single-frame `NaN`:

```js
// Uninitialized state on an alternate transition (e.g. jump landing before first step)
// yields undefined / undefined -> NaN, which latches forever in recursive filters:
if (Number.isFinite(targetValue)) {
  state += (targetValue - state) * alpha;
} else {
  state = 0; // recover instead of poisoning persistent state
}
```

- Guard every phase division (`duration > 0`, `step > 0`) on state transitions
  that can be entered before a prior phase initializes fields.
- Validate finite vertex positions, normals, and dynamic atlas uploads in
  stress tests across alternate entry paths (jump before walk, reset mid-action,
  extreme `dt`).

## Diagnostics and failure isolation

1. **Reproduce bloom black flashes deterministically:** Inspect pre-bloom HDR
   color with bloom disabled, or temporarily wrap the post-process HDR tap to
   flag non-finite pixels (`hdr.r.notEqual(hdr.r)` or `isnan` check -> bright
   magenta `(20, 0, 20)`) so the exact offending material and camera angle
   stand out immediately without waiting for bloom mip spread.
2. **Inspect compiled WGSL directly:** Capture compiled shader text via
   `$threejs-rendering-performance`'s `webgpu-probe.mjs` (or a temporary
   `GPUDevice.prototype.createShaderModule` wrapper) and check:
   - zero `pow(` calls on unclamped or signed expressions;
   - zero inverted constant `smoothstep(` bounds;
   - expected loop count (no accidentally duplicated raymarches or shadow loops);
   - no `normalWorld` cycle inside normal construction.
3. **Isolate material-vs-pass defects:** Toggle `envNode`, `aoNode`, and
   `normalNode` one at a time on a failing mesh and compare against an opaque
   matte reference material (`roughness = 0.9`, `metalness = 0`) at the same
   transform.
