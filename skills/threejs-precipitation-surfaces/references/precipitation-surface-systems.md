# Precipitation Surface Systems

Share weather progress across particles, surface materials and impact
residue. For close shots, also synchronize individual events. Choose this
level of detail by whether the eye can follow a drop to contact.

## Contents

- Weather state contract
- Wrapped precipitation volume
- Snow accumulation contract
- Object snow capping
- Wet puddle contract
- Rain streaks and splashes
- Scheduled impacts
- Debug outputs
- Boundaries and failure modes

## Weather state contract

Use a small shared state object for weather systems. The state is passed by
reference into both particles and surfaces.

```js
const weather = {
  uTime: { value: 0 },
  uWind: { value: new THREE.Vector3(1.2, 0, 0.5) },
  uProgress: { value: 0 },
};

function updateWeather(delta, target) {
  weather.uTime.value += delta;
  weather.uProgress.value = THREE.MathUtils.damp(
    weather.uProgress.value,
    target,
    0.9,
    delta,
  );
}
```

Do not give rain particles one clock and puddle ripples another. Do not sample
wind in screen space for particles and world space for surfaces. The wind vector
is horizontal and is interpreted as world units per second for moving
precipitation, while scalar progress controls wetness or coverage.

## Wrapped precipitation volume

A camera-centered volume avoids finite emitter edges. Each instance stores a
normalized spawn point and a random seed. The vertex shader turns that into a
world position and wraps all axes with `mod`.

```glsl
vec3 origin = uCameraPos - vec3(vol.x * 0.5, vol.y * 0.4, vol.z * 0.5);
float speed = uSpeed * (0.6 + 0.7 * aRand);
vec3 base = aSeed * vol;
vec3 disp = vec3(uWind.x, -speed, uWind.z) * uTime + sway;
vec3 pos = mod(base + disp - origin, vol) + origin;
```

For snow, use soft round camera-facing billboards with opacity around `0.9`,
flake radius around `0.07`, speed around `3.2`, and a horizontal sway near
`0.5`. For rain, use narrow vertical or uneven-capsule billboards and a faster
fall speed, commonly around `5` world units per second in an inspection-scale
scene.

## Snow accumulation contract

Ground snow needs one height function. The same function displaces vertices and
feeds finite-difference normals.

```glsl
float snowMaskAt(vec2 worldXZ) {
  vec2 p = worldXZ * uSnowScale + uSnowSeed;
  float n = fbm(p) * 0.5 + 0.5;
  float threshold = 1.0 - uSnowCoverage;
  return smoothstep(threshold - uSnowEdge, threshold + uSnowEdge, n);
}

float snowHeightAt(vec2 worldXZ) {
  float mask = snowMaskAt(worldXZ);
  float drift = fbm(worldXZ * uSnowBumpScale) * 0.5 + 0.5;
  float h = mask * (1.0 - 0.4 * uSnowBumpStrength +
                    0.4 * uSnowBumpStrength * drift);
  vec2 edge = smoothstep(10.0, 8.0, abs(worldXZ));
  return uSnowDepth * h * edge.x * edge.y;
}

vec3 groundSurfaceNormal(vec2 worldXZ) {
  float e = 0.08;
  float h0 = snowHeightAt(worldXZ);
  float hx = snowHeightAt(worldXZ + vec2(e, 0.0));
  float hz = snowHeightAt(worldXZ + vec2(0.0, e));
  vec2 grad = vec2(hx - h0, hz - h0) / e;
  return normalize(vec3(-grad.x, 1.0, -grad.y));
}
```

The snow material response should override albedo toward a cool white, push
roughness to roughly `0.82`, and add sparse sparkle only inside the snow mask.
The sparkle is a material response, not a separate particle layer.

## Object snow capping

Object snow must be model-locked. Compute a world-to-model matrix for the host
object and sample coverage in that coordinate space so moving or rotating the
object does not slide the snow pattern.

```glsl
float snowAccumAt(vec3 worldNormal, vec2 modelXZ) {
  float up = clamp(worldNormal.y, 0.0, 1.0);
  float top = smoothstep(uSnowFlatThreshold, 1.0, up);
  return top * snowCoverageMask(modelXZ);
}
```

Typical controls are `uSnowFlatThreshold = 0.35`, `uSnowThickness = 0.06`,
`uSnowCoverage = 0.7`, and `uSnowEdge = 0.15`. Displace along the object normal
but convert from world units to local units using the mapped normal length.

## Wet puddle contract

Separate slow wetting from individual disturbances. Modulate coverage by
exposure and surface relief, blend wet and dry roughness, then perturb the
normal only where the film is present. Use actual contact coordinates in
surface metres. For a finite basin distinguish the stone response, submerged
bottom and water surface. Inspect occlusion from roofs and bordering trim.

In `wet-puddle-rain`, use local XY on a metre-wide plane rotated to face
up. Roughness blends toward `clamp(1 - mask, 0, .1)` over progress 0–0.75.
The mask itself multiplies the shaped noise by a 0.75–1 smoothstep. The
3 × 3 ripple neighbourhood uses local XY × 40, a hashed centre in each
cell and phase `fract(.9 * seconds + hash)`. Project the two slope components
onto the view-space surface once. The gallery fades the display edge and
shares that coverage with splashes. A reusable road needs no radial fade.

## Rain streaks and splashes

The example's drops fall 2 m at 2.5 m/s. Streak and splash alpha ramp
over progress 0–0.5. Pass the same elapsed seconds to both systems, even
on pause or seek. Keep both meshes under an identity world transform.
Splashes sample visible static triangles by world area after filtering
geometric normals against world up. Pass exposed receivers only. Rebuild
after changing transforms or visibility. Use `accept(mesh)` for exclusions
and `coverage(worldPoint)` for fractional acceptance. The last 30% of each
splash cycle plays a 4 × 5 flipbook, clamped to tile 19. The gallery
`splashes` view hides the road and boosts splash opacity tenfold. The ripple field,
streaks and splash points have independent phases.

## Scheduled impacts

For individually legible contacts, one table can drive both bead flight
and surface response. Each RGBA texel holds x, z, rate and phase. A zero
rate disables a cell. The instance attribute repeats the same rate and phase.
Use unfiltered integer reads so neighboring clocks never mix. For example,
use a 112 × 14 table with jittered positions, rates of `0.713 + 0.428 * rand()`
cycles per second, and a uniform phase in [0,1). Leave dry strips empty.
Apply the same density threshold to the same seed in both passes. In this
calibration, water is 1 over water and 0 over stone.

```text
p = fract(timeSeconds * speed * rate + phase)
rise = (1 - (1 - p)^2) * (4.46 + 0.231 * water)
age = 1 - p
band = distanceMetres - 0.254 * age
wave = sin(253 * band) * exp(-1381 * band²)
```

This treatment runs backwards. A ring contracts to its point as p approaches
one, then the bead rises on wrap. The ring disappears between 0.064 and
0.094 m from the event, and between ages 0.182 and 0.442. Its slope fades
as the pixel footprint grows. Multiply the wave by the two fade factors,
then by `1 - smoothstep(.85, 3.54, 253 * length(fwidth(surfaceMetres)))`.
Multiply by the radial offset divided by `max(distanceMetres, .002)` to
obtain a bounded slope direction. Keep the jittered centre far enough from each
cell edge for this single-texel lookup. To play forward, evaluate the entire
event at reversed time. Changing the airborne velocity alone breaks contact.

For irregular ground, resolve the first exposed hit along the weather
direction, retain receiver ID, local coordinates and normal, and reject
occluded surfaces. A normal test alone admits sheltered floors. Where
impacts need a flipbook, align the first visible frame to that same hit.
Keep the event fixed as the camera moves.

## Debug outputs

Expose at least:

- `final`: complete weather and surface response;
- `mask`: snow or puddle coverage only;
- `normals`: accumulated snow normal or ripple normal;
- `particles`: precipitation density and fall volume;
- `progress`: shared rain or snow envelope.

Diagnostics should report active instance count, coverage, and whether the
surface response is reading the same time/wind uniforms as particles.

## Boundaries and failure modes

Use a water-volume skill when the system needs refraction through a bounded
water body, caustics, or Beer-Lambert thickness. Use a general VFX skill for
non-weather particles. Use a screen-space temporal-surface skill for touch
history, not for world-space wetness.

Known failure modes:

- snow silhouettes rise but normals stay flat;
- object snow uses world coordinates and slides under animation;
- puddle masks are independent of roughness and normal changes;
- splashes sample all triangles and appear under objects;
- rain progress affects particles but not the material, or the reverse.
