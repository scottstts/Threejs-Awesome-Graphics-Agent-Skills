# Voxel fire and smoke

Use a bounded fluid grid when a plume must follow a moving emitter, split
around a solid or leave smoke in its wake. For a distant flame, test an
animated emissive field first. For fire spreading across a deforming sheet,
use `$threejs-procedural-materials`.

## Contents

- Set the volume and time step
- Schedule the fields
- Inject from a moving mesh
- Keep the flow outside solids
- Composite fire and smoke
- Diagnostics

## Set the volume and time step

Fit a box around the reachable plume, including the wake. Work in a fixed,
rigid local frame measured in metres. Convert world velocity and gravity
into that frame before applying forces. For box size L and target cell width
h, start with ceil(L / h) cells per axis and use the actual spacings L / N
in the solver. A coarser velocity grid saves work if the smallest visible
obstacle still spans several cells. Keep density and temperature on a finer
grid when the silhouette needs it.

Advance an accumulator with the caller's elapsed seconds times playback
speed. Consume fixed steps, sampling emitter and collider transforms at each
step. Keep fractional time. Bound catch-up work and report discarded time if
a stall exceeds the budget. Clear accumulated time and motion history on a
seek or reset. With a paused clock, repeated renders must leave the fields
unchanged.

## Schedule the fields

Allocate paired 3D textures for velocity, pressure and dye. Dye can carry
density, temperature, age and tint mass. Keep divergence, optional vorticity,
signed distance, wall normals and wall velocity on the physics grid. Guard
rounded-up dispatches against out-of-range invocations. Release the fields
and emitter buffers when the effect is destroyed.

For each fixed step, run these passes in order.

1. Bake collider distance, normal and surface velocity for the current pose.
2. Advect velocity into the other buffer. Add buoyancy, smoke weight and
   any emitter momentum before projection. Add curl or vorticity confinement
   only after the bulk rise and wake look right.
3. Enforce wall velocities, compute divergence and solve for pressure. Swap
   the read and write bindings after each Jacobi iteration. Subtract the
   gradient of the **last written** field, then enforce the wall constraint
   again. Compare divergence before and after projection.
4. Advect dye with projected velocity. Apply cooling and density decay
   independently. Combine the advected values with this step's emissions
   and swap the dye buffers once.

For a cell centre at normalized coordinates uvw, backtrace with
`previousUVW = uvw - dt * velocityLocal / L`, dividing componentwise.
Use seconds and metres per second. Sample both grids at the same normalized
point. For a decay rate k per second, multiply by `exp(-k * dt)`.

## Inject from a moving mesh

Sample triangles in proportion to surface area. Keep stable barycentric
samples as the mesh moves. Normalize contributions to preserve the intended
emission per second when tessellation or sample count changes. Sweep between
poses if a sample can cross several voxels in one step.

Bin contributions by destination voxel and have one invocation per voxel
combine the bin with its advected dye. A scatter of ordinary texture stores
can lose overlapping contributions. For a small number of emitters, a
per-voxel gather over nearby emitters can avoid the binning pass. Scale rates
by dt, mix age toward zero by the fresh mass fraction and reset age in
empty cells. Moving the injection point alone transfers no momentum.

## Keep the flow outside solids

Use negative signed distance inside solids. At each cell keep the normal
and velocity of the collider that supplied the minimum distance. For a rigid
body, evaluate wall velocity in the same frame as the flow.

```text
wall = linearVelocity + cross(angularVelocity, point - centre)
relative = fluidVelocity - wall
fluidVelocity -= min(dot(relative, outwardNormal), 0) * outwardNormal
```

This removes inward motion at contact. Add tangential drag separately.
Use wall-normal flux at blocked faces when computing divergence and omit
blocked neighbours from the pressure stencil for a no-flux boundary in the
wall frame. Weight open neighbours by inverse squared cell spacing along
each axis. Handle a fully enclosed cell without dividing by zero.

Mask solid destinations and test the backtrace segment against the distance
field. Stop on the fluid side of the first crossing. Testing only the two
endpoints can let dye jump through a thin wall. Refine the grid if the wall
does not survive voxelization.

## Composite fire and smoke

Intersect the view ray with the box and stop at the nearer of its exit and
the reconstructed opaque hit, measured along the same ray. Clamp the start
to the camera when inside. Jitter the first sample within a step. Keep the
temperature palette in linear HDR and inspect the hot core without bloom.

For extinction s per metre, radiance added per metre j and step length ds
in metres, integrate a constant segment front to back. Start with radiance
C = 0 and transmittance T = 1.

```text
a = exp(-s * ds)
C += T * j * (1 - a) / s
T *= a
```

Use the limiting contribution `T * j * ds` near zero extinction. Include
scattered light in j for lit smoke. Composite `C + T * sceneColor` before
tone mapping. Pure additive blending leaves bright scenery visible through
dense smoke.

## Diagnostics

Freeze one simulation step. Expose slices of density, temperature, velocity,
signed distance and divergence alongside the composite with bloom disabled.
Record the grid dimensions, step count, discarded time and raymarch spacing.

- **Patchy flame base** — Inspect injected mass with advection off. Compare
  two triangulations and overlap two emitters. Look for lost writes or
  density proportional to vertex count.
- **Unstable flow** — Compare odd and even pressure iteration counts.
  Check the final binding and residual divergence near walls before adding
  turbulence.
- **Leaking or detached wake** — Inspect a slice through distance, surface
  velocity and dye at the same instant. Compare a static obstacle with one
  moving a cell per step.
- **Changing brightness or speed** — Double the march steps at a frozen
  pose, then compare density, temperature and velocity after equal simulated
  time at two display rates. Check integration length and clock ownership
  independently.
