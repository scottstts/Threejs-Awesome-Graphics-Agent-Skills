# Refractive window rain

## Contents

- Droplet field
- Surface normal and refraction
- Blur and presentation
- Controls and diagnostics
- Default parameter contract
- Layer activation contract
- Background fit contract
- Blur budget
- Failure modes

## Droplet field

Build the window coverage from three exact layers: static droplets, a primary
falling layer, and a second falling layer evaluated at `1.85` times the first
layer's scale. Each moving cell uses a hashed horizontal offset, a saw-shaped
lifetime envelope, a stretched drop body, and a thin trail containing smaller
secondary droplets. Combine the layers before deriving the optical normal.

Read
[the complete fragment shader](../examples/refractive-window-rain/rain-window.frag)
for the full field. Preserve its hash functions, layer frequencies,
intensity ramps, time scaling, and trail shaping together; changing only one
usually makes the drops tile or slide visibly.

## Surface normal and refraction

Evaluate the combined coverage at the current coordinate and at two offsets:

```glsl
vec2 e = vec2(.001, 0.) * u_normal;
float cx = Drops(uv + e, t, staticDrops, layer1, layer2).x;
float cy = Drops(uv + e.yx, t, staticDrops, layer1, layer2).x;
vec2 n = vec2(cx - c.x, cy - c.x);
```

Use `n` to offset the background lookup. These coverage differences are a UV
offset. They are neither a unit normal nor a physical refraction angle.

## Blur and presentation

The blur is a stochastic disc around the refracted coordinate. Its angular
start comes from `gl_FragCoord`, while each tap gets a deterministic radial
distance. Keep the loop's compile-time maximum at 64 and break at the runtime
quality uniform. Preserve aspect-fill correction, cool color shift, optional
lightning, vignette, and brightness as separable presentation controls.

## Controls and diagnostics

The `refractive-window-rain` gallery compares final, `drops` (one tap),
`raw` (no cool tint) and `no-refraction` (skip the slope calculation).
Brightness and vignette still apply in all four. Adjust intensity, speed,
zoom and lightning through the material uniforms. Panning modulates the
scale of the drop field. Compare the same elapsed time in each mode.

## Default parameter contract

```text
intensity       0.40
speed           0.25
brightness      0.80
normal strength 0.50
zoom            2.61
blur amount     0.50
blur iterations 16
background fill true
color processing true
lightning       false
```

Gallery brightness is 0.90. The update helper wraps elapsed seconds at
21,600 for precision. That reset can be visible. For uninterrupted playback
carry per-layer phases across a time rebase or reset during a cut.

## Layer activation contract

```glsl
float rainAmount = clamp(u_intensity, 0., 1.);
float t = u_time * .2 * u_speed;
float staticDrops = smoothstep(-.5, 1., rainAmount) * 2. * smoothstep(0., .1, rainAmount);
float layer1 = smoothstep(.25, .75, rainAmount);
float layer2 = smoothstep(.0, .5, rainAmount);
vec2 coverage = Drops(uv, t, staticDrops, layer1, layer2);
```

The moving layer builds a body, a trail and smaller droplets. The refractive
offset uses the combined field's first channel. Zero intensity flattens it
without turning off the separately controlled background blur.

## Background fit contract

Compare screen and texture aspect ratios. Scale only one UV axis around `0.5`
so the background fills the viewport without stretching:

```glsl
if (textureAspect > screenAspect) scaleX = screenAspect / textureAspect;
else scaleY = textureAspect / screenAspect;
UV = vec2(scaleX, scaleY) * (UV - 0.5) + 0.5;
```

Pass drawing-buffer resolution, not CSS size, when device pixel ratio differs
from one because both the procedural coordinate and blur hash use
`gl_FragCoord`.

## Blur budget

Count the centre as tap zero. Clamp the requested total to 1–64. Add
offsets for indices `1 <= m < taps` and divide by `taps`. At one tap the
centre remains refracted. To test, hold time fixed over a constant-color
texture. The pixel value at each location should stay constant as the
budget changes, including at the endpoints.

## Failure modes

- droplets are sampled in texture UV space and stretch with the background;
- refraction uses a second noise field instead of the droplet coverage;
- blur resolution uses CSS pixels while the shader uses device pixels;
- independently randomized blur taps shimmer between identical frames;
- aspect correction stretches the background image;
- window rain is routed as world-space falling particles.
