# Rain on moving glass

## Contents

- Coordinate and optical contract
- Beads and tracks
- Diagnostics and limits

## Coordinate and optical contract

For rain attached to physical glass, use the undeformed position in the
pane's frame, in metres. The eye can move without advecting the water.
For axis-aligned glass choose XZ when the absolute local geometric normal's
Y component exceeds 0.71, ZY when X exceeds 0.71, otherwise XY. For curved
glazing supply a continuous metric parameterization. Include object scale.
Do not use the already perturbed reflection normal to choose axes.

A starting calibration for fine glass rain follows. Use seconds, velocities
in metres per second, unit wetness and a consistent incident side. Take the
footprint before fragment branches. Flip the incidence sign once for the
outside face if using a face-forward normal.

```glsl
float footprint = length(fwidth(plane));
float wet = smoothstep(.22, .96, wetness) * (1. - smoothstep(.003, .011, footprint));
vec2 flow = windDirection.xz * windSpeed - paneVelocity.xz;
float incoming = dot(flow, worldNormal.xz) * (1. - 2. * outside);
float load = wet * (.57 + .43 * smoothstep(-9., 9., incoming));
float aa = clamp(.44 * footprint, .00019, .0032);
```

Evaluate bead edges over a band of half-width `aa` in metres. If storing
transmittance, weight the background by that value. Convert it once to
`alpha = 1 - transmittance` for straight-alpha blending. Keep depth testing
and disable depth writes for this transparent layer.

## Beads and tracks

Use a repeatable noise table with nearest sampling at the cell centres.
For one fine pattern, sample film variation at `plane * vec2(8.7, 4.1)`,
then use `floor(39 * plane + 1.37 * film.xy)` for pinned cell identity.
A per-cell seed drives growth and drainage. In seconds use
`age = fract(time * (.067 + .12 * seed.b) + 6.11 * seed.r + film.g)`
and a radius of `(1.55 + 3.2 * seed.b²) * (.79 + .34 * age)` mm.
Fade in after the reset and admit cells according to load and film.
Give the larger runs an independent grid of 11.13 lanes per metre. A wandering lane
shares its lateral displacement between the tip and tapering trail.
Horizontal glass suppresses runs. Relative wind dotted with the world normal
modulates exposure. The footprint is the length of the pane coordinate
derivative width. Wet contrast attenuates from 3 to 11 mm per pixel.

The dark rim and inverted bright horizon approximate the view in a bead.
There is no scene-color refraction or water transport here. For a resolved
optical lens, derive a filtered slope and sample a separate background
buffer with a bounded edge fallback. For wiped or merging droplets, carry
state in pane coordinates, reproject the pointer and define a reset.

## Diagnostics and limits

- Orbit while paused. If features swim, check the transform into pane space.
- Compare dry, leeward and loaded states. Reversing wind should change load
  without moving the pinned grid. Inspect the mask before the glass tint.
- Zoom out slowly. If thin tails crawl, inspect footprint in metres and the
  chosen plane. Nonuniform mesh scale must be accounted for explicitly.
- Compare over black and white. An opaque dry pane or missing dark bead edge
  suggests inverted coverage or a double premultiplication failure.
