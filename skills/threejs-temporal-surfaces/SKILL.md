---
name: threejs-temporal-surfaces
description: Build persistent screen effects and analytic wet glass in Three.js. Use for refractive window rain, touch-history frost and thaw, ping-pong accumulation, reduced-resolution blur, two-scale refraction, pane-local rain and wet-window droplets that stay attached through camera motion.
---

# Temporal Surfaces

Choose a frame first. A lens overlay follows the screen. A window in a
moving vehicle needs a pattern anchored in the glass. Use history when
a wipe, deposit or collision changes what remains at a location.

## Pipeline

```text
persistent surface: input -> ping-pong state -> blur -> structure -> refraction
lens overlay: drawing-buffer coordinates + time -> droplet slope -> background lookup
moving pane: pane metres + wind + time -> filtered bead and run coverage -> glazing
```

Read [references/ping-pong-accumulation.md](references/ping-pong-accumulation.md)
for an exact frost pass graph, pointer-history channels, blur and refraction
coupling, and implementation defects that must be corrected.

Read the
[touch-history frost implementation](examples/touch-history-frost/frost-surface-effect.js) for the
previous/deposit/next state transition, reduced blur, static structures,
frost-mask composition, and two-scale refraction.

For a view through rain, pair the [refractive window rain material](examples/refractive-window-rain/window-rain-effect.js)
with its [field and tap budget](references/refractive-window-rain.md). Check
unblurred refraction before increasing blur. For glass seen from changing
angles, use [pane coordinates and filtering](references/pane-rain.md) for
wind-loaded beads, wandering tails and straight-alpha glazing.

## History checks

- Keep the history independent of scene color so a camera cut cannot imprint scenery on the pane.
- Preserve separate visible-mask and tilt-response channels.
- Use half-float for this history path unless a measured lower format is equivalent.
- Convert per-frame history decay to frame-rate-independent decay.
- Run the two-pass scene blur at reduced resolution.
- Pre-render static procedural textures once.
- Define and test resize/reset behavior for both history targets and static targets.
- Do not route world footprints, object-UV paint, or simulation-plane wetness here; distinguish pane optics from ground wetness.

## Routing boundary

Use `$threejs-temporal-stability` for general frame-to-frame antialiasing, guard bands, amortised pass contracts, and motion bisection across the whole renderer. Use `$threejs-procedural-vfx` for world- or object-space residue and particles. Use `$threejs-precipitation-surfaces` for world-space rain, puddles, snow, and weather-surface coupling. Use `$threejs-procedural-materials` when a body must transmit its surroundings through its own volume rather than through a screen-aligned pane. This skill owns pane-local wet-glass optics and screen-space persistent history.
