---
name: threejs-procedural-fields
description: Build coherent procedural scalar and vector fields for Three.js materials and geometry. Use for terrain, planets, wear, biomes, clouds, water masks, displacement, roughness, normals, domain warping, and any visual where several channels must derive from shared causes.
---

# Procedural Fields

Do not start by stacking noise. Start by defining the fields the object physically or stylistically needs.

## Field contract

Before shader code, write a field bundle:

```text
coordinates
  → macro form
  → meso structure
  → derived causes
  → material channels
```

Example:

```text
sphereDirection
  → warpedDirection
  → elevation + ridges + craterDepth
  → slope + cavity + latitude + moisture
  → biome + color + roughness + bump
```

## Required workflow

1. Choose coordinates that remain stable under camera and object motion.
2. Lock real or perceptual scale for each frequency band.
3. Create named primary fields. Never hide the whole look in one expression.
4. Derive secondary fields from causes: slope from normals, shore from sea-level distance, wear from exposure, dirt from cavity.
5. Reuse the same fields across color, roughness, normal, displacement, emission, and scattering.
6. Add debug output for every named field.
7. Filter high-frequency fields by derivatives, tessellation density, or camera distance.

Read [references/field-stack-recipes.md](references/field-stack-recipes.md)
before implementation. It records sphere, terrain, water, and
structured-placement field contracts plus common parity defects.

## Non-negotiable rules

- Independent noise per channel produces visual soup. Share structure.
- Domain warp the coordinates, not every result.
- Warp spherical coordinates tangentially, then renormalize.
- Use different frequency bands for silhouette, regions, surface breakup, and micro-normal.
- Do not displace geometry with frequencies the mesh cannot represent.
- Keep categorical masks broad enough to avoid isolated “bubble” regions.
- Parameter names must describe perception: `ridgeWidth`, `coastBlend`, `cavityDarkening`, not `noise3Amount`.

## Agree on the sampling domain

Give fields an explicit owner, units, origin, axis order, wrap, texel centre
and reconstruction filter. At a known world position, compare raw values
before thresholds on the CPU, in the shader and in a false-color view. Sample
both sides of every tile boundary, rotated and mirrored instances, and one
point at high minification. A linear texture lookup blends adjacent events.
Read categorical IDs and event clocks by integer texel index. Interpolate
distances and continuous masks, then threshold them. Keep placement randomness
keyed to the stable cell so a culling or batching change cannot reshuffle it.

## Routing boundary

Use this skill when the shared field model is the task. Use
`$threejs-procedural-materials` when the task is channel assembly and material
response, and `$threejs-procedural-planets` when the deliverable is a complete
planetary body.
