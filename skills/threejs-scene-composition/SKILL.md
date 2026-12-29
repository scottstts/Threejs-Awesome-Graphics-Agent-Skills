---
name: threejs-scene-composition
description: Compose readable Three.js spaces and sequences of views. Use for walkable rooms, entrance and first-turn framing, focal hierarchy, daylight reach, circulation, negative space, environmental storytelling, set dressing or layouts that only work from a showcase camera.
---

# Scene Composition

Start at the viewer's actual arrival pose with the intended lens, eye height,
movement limits and output aspect. Decide what they should notice, where they
can go, and what the next view reveals. Give a deliberate withholding of
information a payoff on the route.

## Plan, build and revisit

1. Mark the threshold, first natural turn, destination and return. For a fixed
   shot use the frame edges and planned camera travel. Block major volumes,
   openings, the focal silhouette, negative space and one scale cue.
2. Save those camera poses. In small grayscale frames check the dominant
   shape, separation from door jambs, competing high contrasts and the
   direction suggested by the empty space. Move a mass or change its backing
   before adding clutter. Test the narrowest supported aspect.
3. Put light into the blockout. Map where direct light actually lands, decide
   what remains in shadow and check silhouettes against that pattern. Repeat
   with the proposed furnishings and the door in its useful states.
4. Walk the route with production collision and eye constraints. Recheck
   headroom, swing envelopes and the ability to back out. Budget detail for
   screen area, duration, proximity and narrative importance.
5. Give repeated pieces a fabrication family and a reason to vary. Finish
   focal surfaces, touch points and exposed backs. Recheck both the reveal
   and the reverse view after adding dressing, light and reflections.

Read [walkable layout](references/walkable-layout.md) for field-of-view
math, thin openings, passage tests and failure diagnosis. Use
[direct sunlight queries](scripts/daylight.mjs) to test receiver samples
against indexed or unindexed world-space caster triangles before shading.

## Routing boundary

Use `$threejs-reference-reading` to identify what a supplied image depicts,
`$threejs-camera-direction` for lens and rig math, `$threejs-procedural-architecture`
for wall and joint construction, and `$threejs-lighting-and-gi` for the
light transport. Use `$threejs-visual-validation` to compare finished views.
This skill owns spatial placement and the sequence in which it is seen.
