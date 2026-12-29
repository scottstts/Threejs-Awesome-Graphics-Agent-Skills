---
name: threejs-procedural-vfx
description: Author production real-time VFX in Three.js. Use for causal surface impacts, filmic HDR lens-flare compositors, highlight-derived ghosts, field-angle pupil deformation, localized glare and bloom, raymarched aurora curtains, finite-footprint emissive slabs, uniform volume integration, equirectangular radiance probes, WebGPU voxel fire and smoke, coupled volumetric fluid fields, mesh-surface emitters, signed-distance fire collisions, ship-conforming reentry plasma, generated capsule wakes, instanced analytic sparks, timed dissolving debris, dense-swap effect pools, additive holographic projections, Fresnel rim shells, scanline banding, glitch displacement, swept shape-to-shape handovers, and explicit scene-relative HDR emission hierarchy.
---

# Procedural VFX

Build effects from an event envelope, motion field, geometry representation, and shading response. Avoid independent particle emitters that happen to share a color.

## Effect graph

```text
subject/event state
  → effect-specific geometry, voxel fields, or instance attributes
  → flow-facing masks or analytic age
  → material response
  → pool/lifetime ownership
  → HDR and bloom contribution
```

Read [references/procedural-vfx-system.md](references/procedural-vfx-system.md)
for ship-conforming reentry shells, capsule wakes, dense instanced
spark/debris pools, holographic projection shells, HDR hierarchy, and
implementation limits.

Read [Voxel fire and smoke](references/voxel-fire-and-smoke.md) when a plume
must react to a moving emitter or obstacle. It covers fixed simulation steps,
mesh injection, pressure projection, moving boundaries and depth-aware HDR
composition.

Read [references/volumetric-aurora-curtains.md](references/volumetric-aurora-curtains.md)
for finite emissive-slab bounds, warped curtain density, uniform ray steps,
gentle start jitter, matching screen/probe materials, exact constants, limits,
and failure diagnostics.

Read [references/filmic-lens-flare.md](references/filmic-lens-flare.md) for HDR
emitter extraction, optical-axis invariants, field-angle pupil deformation,
finite ghost families, spectral rings, localized bloom, film response, exact
constants, limits, and failure diagnostics.

Read the
[raymarched aurora implementation](examples/raymarched-aurora-curtains/aurora-curtains.js)
for the reusable emitting field, perspective-ray material, four-sample
equirectangular radiance material, shared uniforms, and calibrated curtain
preset without sky, terrain, weather, lighting, or renderer setup.

Read the
[filmic lens-flare implementation](examples/filmic-lens-flare/filmic-lens-flare.js)
for top-origin HDR sun detection, panorama-ray reconstruction, stable source
projection, finite radial ghost families, field-deformed pupil shapes, spectral
ring and star response, localized bloom, and the complete filmic composite.

## Rules

- Every layer must have a role in silhouette, motion, illumination, or residue.
- Give velocity, dye, pressure, vorticity, and collisions explicit texture
  ownership and one fixed compute schedule.
- For low-angle aurora, use a finite shallow emitting footprint, uniform ray
  steps, gentle start jitter, and step-length-weighted accumulation. Do not add
  extinction or an elevation gate after the footprint already removes the long
  limb path.
- Keep aurora emission separable from sky, stars, atmosphere, terrain lighting,
  weather, and grading; expose the same radiance through perspective and
  equirectangular materials.
- For fluid advection, express velocity in the volume frame and divide by the
  physical size along each axis. Project with the most recent pressure field.
- Use normalized lifetime curves instead of scattered time constants.
- Derive secondary motion from the same flow or event direction.
- Keep bloom as a response to HDR emission, not as the effect's only shape.
- Derive lens ghosts from an HDR emitter, keep every synthetic centre on one
  optical axis, and deform pupil footprints from object-space field angle rather
  than screen radius.
- Keep the lens-flare family finite; do not extend calibrated terminal haze into
  an arbitrary bead chain or place diffraction stars at ghost centres.
- Pool instances and trails; do not allocate per burst.
- Filter every periodic band by pixel footprint, and fade it to the band's own
  mean rather than to zero.
- Measure rim incidence in a frame built from an inverse-transpose normal matrix.
- Give a multi-shape transition one shared normalised range and complementary
  discards, never per-shape ranges or overlapping coverage.
- Expose spawn, simulation, overdraw, and luminance debug views.
- Include a non-bloom baseline that remains legible.

## Make impacts follow the hit

Resolve the first surface along the swept path. Preserve hit time, position,
outward normal, incident velocity, receiver ID and material. Use the same
event for scorch, impulse, sparks, illumination and residue. Attach persistent
marks in the receiver frame. Stop at an occluder and test grazing edges.

For normalized travel d and unit normal n, project t = d − n dot(d,n).
Its length measures grazing incidence. A shallow hit sends debris along t,
a normal hit spreads radially. When t nearly vanishes, cross n with an axis
away from parallel and normalize before forming the second tangent. Accumulate
fractional emissions across frames. Reset the remainder and any path history
on cuts or replay. Compare wall, ground, glancing and missed hits with a
fixed seed at two frame rates.

## Routing boundary

Use `$threejs-procedural-materials` and `simulated-paper-burning` when flames
must be coupled to a burning sheet's mechanics, char fracture and soot.

Use `$threejs-temporal-surfaces` only for the screen-space
frost/touch-history pipeline. Use `$threejs-precipitation-surfaces` for
falling rain or snow, splash flipbooks, and weather events that alter ground
materials. Use `$threejs-volumetric-clouds` for atmospheric weather layers and
planet-scale cloud volumes. Use `$threejs-atmosphere-aerial-perspective` for
molecular/aerosol sky scattering and surface-segment aerial perspective. Keep
standalone filmic HDR lens-flare compositors, emissive aurora curtain volumes,
bounded interactive fire and smoke, subject-space plasma, generated wakes,
sparks, pooled debris, and additive projection shells in this skill. Keep lens
flare in `$threejs-atmosphere-aerial-perspective` when it remains one stage in a
shared sky-scattering and aerial-perspective composition.
