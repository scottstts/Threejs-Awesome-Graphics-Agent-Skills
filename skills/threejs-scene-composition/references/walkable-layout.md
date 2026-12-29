# Walkable layout

## Contents

- Sightlines at human scale
- Daylight before surface detail
- Openings and travel
- Dressing by evidence
- Diagnostics and failure recovery

## Sightlines at human scale

Stand just outside the clear opening, then one step inside. Record the
straight-ahead view and the first turn toward the long axis. In a long room
entered from the side these often have entirely different end walls. A prop
on the entrance wall may be invisible until the return. Put a clue needed
for navigation where it can be seen before the decision.

For a level symmetric pinhole camera and a vertical object parallel to the
image plane, use positive forward depth z, eye height e, vertical field of
view v in radians and frame height H in pixels.

```text
lowest visible height = e - z * tan(v / 2)
visible half-width    = z * tan(v / 2) * aspect
projected height px   = H * objectHeight / (2 * z * tan(v / 2))
```

With a 1.6 m eye and 60° vertical field a 0.4 m object first enters the
bottom edge near 2.08 m. Raise the identifying feature or move the piece
farther away. For pitch, off-axis projection or clipping, use actual view and
projection matrices. Check visibility with a depth-tested part-ID image.
Count pixels and mark occlusion by competing shapes. A projected bounding
box can cover most of a frame while the object itself is hidden.

## Daylight before surface detail

Use the same sun direction and shadow eligibility as the render. Include
the exterior shell, roof overhangs, frames and reveals. Sample a grid over
the floor, work surface and focal face. Reject back-facing samples for
direct illumination. Run once with the architecture, then with furniture.
Compare which receiver samples changed. A window in frame can still leave
the desired reading surface completely dark.

```js
import { daylight } from "../scripts/daylight.mjs";
const shellLit = daylight(shell, towardSun);
const finalLit = daylight([...shell, ...fittings], towardSun);
const lost = points.filter(p => shellLit(p) && !finalLit(p));
```

Each caster has flat world `position` triples and optional `index`.
Expand instance transforms first. The tool indexes projected triangles in
0.2 m cells and interpolates depth at the query. The 4 mm default bias is
along the direction to the sun. Reduce it to test thin trim. Change the
cell size for memory versus candidate count. Triangles spanning more than 4,096 cells are tested directly at each
query to bound memory. Limit the caster set conservatively or tile very large worlds.
This is binary geometric access. It ignores filtered shadows, alpha tests,
translucency and bounce. Verify the actual light-only render as well.

## Openings and travel

Keep structural, clear and current door extents distinct. Subtract jambs
and trim from the rough opening. A leaf sliding left exposes the right
edge. For clear interval [lo, hi], fraction f in [0,1] and gap anchor a
(-1 left, 0 centre, +1 right), compute the live aperture on the width axis.

```text
half = (hi - lo) / 2
centre = (hi + lo) / 2 + a * half * (1 - f)
gap = [centre - half * f, centre + half * f]
```

Use it for spill and visibility. Reduce it by body radius at both edges for
passage and reject closed or negative width. Use actual swept solids for
hinged doors. At a stair, sample the entire head cylinder before the eye
reaches the first riser. Include rail returns, handles and the underside of
landings. A thin point ray can pass where a body cannot. Verify connected
walkable regions with the production step height, slope and collision rules,
then replay a continuous route in both directions. Check floor support at
thresholds and turns, including partial door states and raised platforms.

## Dressing by evidence

Assign a use to a surface. Place the tools needed for it, the residue of
their use and an unobstructed way to reach them. Repeat dimensions, edge
treatments, fixings and material transitions. Reserve asymmetry for places
where use or repair would create it. Keep a quiet area behind moving hands,
key silhouette breaks and the next exit. Check the same arrangement at
thumbnail scale before investing in text, scratches or hardware.

## Diagnostics and failure recovery

- If the intended focal object is legible only in a free camera, compare
  the threshold mask, eye height and first occluder. Reposition it before
  widening a lens fixed by navigation.
- If a focal highlight vanishes after dressing, compare the two sun maps.
  Move the blocker, revise the opening or motivate a practical.
- If the eye follows an incidental lamp, compare clipped area and local
  contrast in the small grayscale view. Grade only after placement works.
- If a path passes on plan yet fails in motion, overlay the swept body,
  head clearance, step support and live door gap at the first failing pose.
- Inspect an evening state, a moving view through the doorway and a reverse
  approach. A one-way reveal may be intentional. A one-way blockage needs
  an explicit gameplay reason.
