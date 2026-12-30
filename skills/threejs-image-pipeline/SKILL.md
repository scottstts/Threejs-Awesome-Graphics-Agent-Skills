---
name: threejs-image-pipeline
description: Build a deliberate final-image pipeline for advanced Three.js scenes. Use for depth, normal, albedo, and history ownership; RenderPipeline pass ordering and outputColorTransform contracts; MSAA versus TAA policy; screen-space guard bands; veil auditing; GTAO or bent normals; bloom; eye adaptation; tone mapping; 3D LUT grading; effect-local render targets; and pass diagnostics.
---

# Image Pipeline

Use this skill only when composing several image-space systems or defining shared buffers. For one effect, load its atomic skill instead.

The pipeline must expose its signals, color spaces, and ordering. Do not install a pile of effects and tune the final frame blindly.

## Signal order

```text
scene pass (choose AA, depth convention and required MRT channels)
  → indirect-only AO (builtinAOContext, sky/water/emissive masked & far-faded)
  → atmosphere / transparency / participating media
  → HDR bloom (veiling glare)
  → exposure + scene-referred contrast
  → single tone map (renderOutput / RenderPipeline transform)
  → display-referred grade (gamut-limited saturation / 3D LUT)
  → subtle lens & sensor traits
  → output conversion
```

Read [references/production-image-pipeline.md](references/production-image-pipeline.md)
for canonical WebGPU `RenderPipeline` and composer pass graphs, `outputColorTransform`
ownership, guard-band and AA contracts, veil auditing, and ownership boundaries.

## Rules

- Tone-map once; keep `RenderPipeline.outputColorTransform` and `renderOutput(...)` unambiguous.
- Keep HDR bloom and scene-referred contrast before tone mapping, and `[0, 1]` display grading after it.
- Select coverage or temporal AA for the backend and motion. Filter material detail independently.
- Size overscan from actual sample reach and test a fallback for unbounded rays.
- Meter exposure from a small luminance target or reference surface anchor, not an unmeasured 8-bit frame.
- Apply AO to indirect light only (`builtinAOContext` or reconstructed indirect), never multiplying final scene color.
- Audit the veil whenever blacks lift: toggle fog, height fog, cloud haze, glare bloom, and grade black lift individually.
- Expose per-layer debug taps (albedo, clay lighting, pre-tonemap, pre-grade, final) before tuning.
- UI rendered in the same target needs an explicit protection strategy.
- Do not load all atomic post skills by default. Route only the effects actually requested.

## Additional views

Give mirrors, portals, minimaps and cameras their own projection, viewport,
visibility set, previous transforms and history identity. Restrict recursion.
Render only when the surface can contribute to the current view. Before
returning, restore target, viewport, scissor, visibility, clipping, exposure
and any pass overrides even on errors. Recheck a moving object through a
door and its reflection in the same frame. Compare raw depth conventions
and jitter before subtracting depth or reprojecting between views.

## Routing boundary

Use `$threejs-rendering-performance` for GPU attribution, memory budgets and first-use stalls, and `$threejs-rendering-audit` for pass-order, context-isolation, and WGSL/TSL correctness audits.

Use this skill when multiple image-space systems must share buffers, ordering,
guard bands, or output ownership. For a single effect go directly to `$threejs-lighting-and-gi`
for illumination, `$threejs-screen-space-ambient-occlusion` for contact
occlusion, `$threejs-bloom` for bright scattering, `$threejs-exposure-color-grading`
for metering and tone, or `$threejs-temporal-stability` for motion artifacts.
