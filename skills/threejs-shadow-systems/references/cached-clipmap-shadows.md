# Cached clipmap shadow system

Use this reference for stable directional shadows across a large procedural scene using committed light-space centers, texel snapping, bounded refresh budgets, cross-level blending, and targeted invalidation.

## Contents

1. Identify the representation correctly
2. Size the clipmap levels
3. Store committed map state
4. Stabilize X/Y by the actual texel footprint
5. Derive the light-space frame once
6. Use a two-class update policy
7. Commit camera and map atomically
8. Cross-fade levels without divergent shadow samples
9. Scale normal bias by texel size
10. Target invalidation spatially
11. Attach and dispose ownership explicitly
12. Adaptation workflow
13. Required diagnostics

## 1. Identify the representation correctly

The system is a set of concentric square shadow maps centered around
the camera in light space.

It is **not** a virtual shadow map:

```text
no page table
no physical page cache
no page-granular caster submission
one ordinary shadow texture per level
```

Every level consumes a sampled shadow texture in the material stage. Check the
target device's sampled-texture limit before increasing level count.

## 2. Size the clipmap levels

Choose the smallest level from the required contact detail and the largest
from visible receiver distance. The following values illustrate one large
outdoor layout. Recalculate the level count and check texture limits and
refresh cost before adopting it.

```text
first half-width       12 m
scale factor           2.5
outer half-width       2000 m
light margin           100 m
shadow near            1 m
shadow far cap         3000 m
guard band             0.15
cross-fade ratio       0.15
dynamic near levels    2
cached update budget   2 per frame
maximum cache age      64 frames
direction epsilon      0.002 radians
```

For outer half-width `maxDistance` at least `firstRadius`, compute the level count.

```text
ceil(log(maxDistance / firstRadius) / log(scaleFactor)) + 1
```

Each half-width is:

```text
min(firstRadius * scaleFactor^level, maxDistance)
```

With a 15% guard band the last map covers only 1,700 m from its center
along each axis before the fade reaches zero. For full shadow weight out
to a required radius R, allow for center drift and choose at least
`(R + maxDrift) / ((1 - guardBand) * (1 - blendRatio))` as outer half-width.

Example tuning limits for this layout

```text
firstRadius >= 1
scaleFactor >= 1.5
guardBand in [0.02, 0.5]
blendRatio in [0.01, 0.9]
dynamicLevels in [0, levelCount]
updateBudget >= 1
maxCacheAge >= 0
```

Per-level map sizes may differ. Missing entries use the directional light's
current shadow-map width.

## 3. Store committed map state

Each level owns:

```ts
type LevelState = {
  halfWidth: number
  centerX: number
  centerY: number
  centerZ: number
  valid: boolean
  forceDirty: boolean
  age: number
}
```

The shader-facing vector stores:

```text
x = committed light-space center X
y = committed light-space center Y
z = sampled half-width = halfWidth * (1 - guardBand)
w = unused
```

Publish the center from the last completed map render. Do not publish the
camera's desired center while a cached level waits for its budget slot.

That distinction prevents the shader containment box from drifting away from
the map content and causing rhythmic boundary flicker.

Before a level renders once, park it at:

```text
center = (1e9, 1e9)
sample half-width = 1e-6
```

An invalid level must never win selection.

## 4. Stabilize X/Y by the actual texel footprint

Per level:

```text
texelWidth =
  (orthographicRight - orthographicLeft)
  / mapWidth

desiredX = round(cameraLightX / texelWidth) * texelWidth
desiredY = round(cameraLightY / texelWidth) * texelWidth
```

This aligns the orthographic projection to a fixed world-space texel grid.

Quantize Z more coarsely:

```text
zQuantum = halfWidth * 0.5
desiredZ = round(cameraLightZ / zQuantum) * zQuantum
```

Z changes depth coverage and update cadence but does not define the projected
texel grid, so a coarser quantum is intentional.

Do not snap by a fraction of total level extent. At coarse levels that produces
tens-of-meters jumps.

## 5. Derive the light-space frame once

Each frame:

```text
lightDirection = normalize(targetWorldPosition - lightWorldPosition)
lightOrientation = lookAt(origin, lightDirection, worldUp)
worldToLight = inverse(lightOrientation)
cameraLight = worldToLight * cameraWorld
```

Use a stable alternate up axis when the light approaches the world up axis.
Keep the committed basis for both sampling and snapping until the direction
change triggers a coherent refresh.

```text
dot(currentDirection, lastCommittedDirection)
  < cos(directionEpsilon)
```

A direction change gives the frame enough budget to refresh all levels.

This gates a continuously moving sun into occasional coherent refreshes. If
the art direction requires per-frame sun motion, reduce levels or accept the
cost rather than allowing mismatched cached directions.

## 6. Use a two-class update policy

A level is dirty when:

```text
it is in the dynamic near set
or it has never rendered
or forceDirty is set
or snapped X/Y/Z changed
or cache age expired
or light direction changed
```

Policy:

```text
dynamic near levels:
  render every frame
  do not consume cached update budget

ordinary cached levels:
  render only while budget remains

explicitly invalidated levels:
  bypass the cached budget
```

In this schedule, `forceDirty` bypasses the ordinary update budget. Track
forced refreshes separately. A large invalidation can cost a full refresh.

On first update or light-direction change:

```text
budget = levelCount
```

Otherwise:

```text
budget = updateBudget
```

Measure age from the last successful render. A full refresh resets all
ages together. To spread the next refreshes, stagger the first deadlines
within the maximum age, then schedule from each actual completion.
Prioritize levels about to expose invalid texels. If the budget cannot
cover a deadline, force a refresh or fall back to a valid coarser map.

## 7. Commit camera and map atomically

Prepare the snapped transform without changing the state used for sampling.
In light space, with the camera looking down negative Z, place the light at

```text
(centerX, centerY, centerZ + halfWidth + lightMargin)
```

Transform that position back to world space, aim along the committed light
direction, and update the light and target matrices. Render the map before
publishing its new center, matrices and validity. Clear the dirty flag and
reset age only on success. If an in-place render fails, mark the level
invalid until a complete refresh.

The level's orthographic depth range is:

```text
near = configuredNear
far = max(
  near + 1,
  min(configuredFarCap, lightMargin + 2 * halfWidth)
)
```

Check both caster and receiver bounds in light space. With a 2,000 m
half-width and 100 m margin, the full depth span would reach 4,100 m.
A 3,000 m cap clips the far portion. Fit the depth range to the actual
bounds or increase the cap before relying on full coverage.

For manual scheduling, keep idle clones in this state.

```text
autoUpdate = false
needsUpdate = false
```

The clipmap owner drives updates manually. Allowing Three.js to update the
clone independently can render from a transform different from the one later
sampled.

## 8. Cross-fade levels without divergent shadow samples

Transform `shadowPositionWorld` to the shared light-space XY plane.

For each level:

```text
distance = max(
  abs(lightX - levelCenterX),
  abs(lightY - levelCenterY)
)

fade =
  1 - smoothstep(
    sampledHalfWidth * (1 - blendRatio),
    sampledHalfWidth,
    distance
  )

weight = fade * remaining
remaining *= 1 - fade
```

Accumulate from finest to coarsest. Leftover weight resolves to unshadowed,
creating a smooth fade outside the outer level.

Critical GPU contract:

```text
sample every level's depth-comparison texture unconditionally
multiply the result by its weight afterward
```

Do not put comparison sampling behind a per-pixel conditional. Doing so can
produce view-dependent flicker and undefined derivatives.

Evaluate the shadow filter, then select `1` outside the level's projected
XYZ range. This keeps the comparison sample in
uniform control flow while preventing out-of-bounds projection from shadowing.

When WebGPU explicit-mip comparison (`textureSampleCompareLevel`) is available,
you can evaluate a **live camera-centered radial cross-fade** (`fadeOuter + step <= 0.96 * halfWidth`)
strictly inside each committed texel-snapped box: only pixels inside the
transition ring sample the secondary level, so background recentering produces
zero visible cascade snap. During fast camera flights (such as room-to-exterior
transitions), pause local clipmap recentering while a static whole-scene base
layer covers the hull so flight frames do not stall on per-frame `4096²`
re-renders.

## 9. Scale normal bias by texel size

Record the directional light’s bias values before cloning.

Per level:

```text
texelScale = levelTexelWidth / finestTexelWidth
shadow.bias = baseBias
shadow.normalBias = baseNormalBias * texelScale
```

This starting point holds normalized depth bias constant. Recheck its world-space effect if the depth span changes between levels.

Inspect acne and peter-panning separately per level. A single normal bias
across 12 m and 2000 m levels is not coherent.

## 10. Target invalidation spatially

`invalidate()` with no bounds sets `forceDirty` on every level.

With a world-space bounding sphere:

1. transform its center to light space;
2. for each level compute:

```text
reach = halfWidth + sphereRadius + filterPaddingWorld
```

3. Invalidate when both projected X and Y distances from the committed center
   are at most `reach`. Check the old and new bounds for moved casters and
   the last visible bounds for removed casters.

Use this for:

- streamed terrain arrival;
- regenerated buildings;
- moving hero casters;
- vegetation chunks whose deformed silhouettes matter.

Observed limitation: the test is a conservative square intersection in XY. It
does not test Z or the exact projected sphere-square distance. This is cheap
and safe but may refresh extra levels.

## 11. Attach and dispose ownership explicitly

The node attaches through:

```text
light.shadow.shadowNode = clipmapNode
```

Detaching removes that property only if it still points to the node.

Disposal must:

- detach from the directional light;
- dispose every level shadow node;
- dispose every cloned shadow;
- remove level lights and targets from their parent;
- invoke base disposal.

Cached shadow maps are persistent GPU resources. Treat missing disposal as a
real leak.

## 12. Adaptation workflow

1. Verify target Three.js WebGPU/TSL shadow-node APIs.
2. Start with two or three equal-resolution levels and no caching.
3. add X/Y texel snapping;
4. add guard-band selection and cross-fade;
5. verify unconditional comparison sampling;
6. separate dynamic and cached level updates;
7. publish committed centers only;
8. add cache-age staggering;
9. add targeted invalidation;
10. tune per-level map sizes and normal bias.

Do not add caching before stable selection and committed-state tracking work.
Caching makes a spatial mismatch persist longer.

## 13. Required diagnostics

Expose:

```text
level count and texture count
rendered half-width and sampled half-width
map size and world texel width per level
desired versus committed X/Y/Z
selected level and cross-fade weights
remaining unshadowed weight
dynamic/cached classification
dirty reason bits
valid/forceDirty/age
budget before and after updates
direction delta versus epsilon
base and scaled normal bias
shadow-map preview per level
invalidation sphere in light space
level render count and GPU time
```

Failure diagnosis:

```text
shadows crawl under slow camera motion:
  X/Y center is not snapped to the level's texel width

level boundaries flicker every other frame:
  desired center was published while the cached map retained its old center

shadows disappear by view angle:
  comparison samplers were evaluated in divergent control flow

coarse moving casters freeze:
  max age and targeted invalidation are both absent

all levels spike together:
  cache ages were not staggered

important streamed geometry remains unshadowed:
  explicit invalidation was incorrectly blocked by the coarse update budget

coarse levels show acne:
  normal bias was not scaled by world texel width

memory grows after scene replacement:
  cloned shadows, level nodes, lights, or targets were not disposed
```
