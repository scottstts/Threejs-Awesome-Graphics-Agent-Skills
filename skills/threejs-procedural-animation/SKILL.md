---
name: threejs-procedural-animation
description: Build advanced procedural animation in Three.js. Use for planted gait, foot contacts, articulated mechanisms, launch kinematics, gravity turns, staging, spin docking, target-frame decomposition, spring-follow motion, rotating-frame alignment, peeling debris, analytic transform timelines, frame-rate-independent response, and quaternion control.
---

# Procedural Animation

Animate semantic state, not unrelated transform curves. Define phases,
coordinate frames, velocities, and ownership before writing per-frame updates.

## Build order

1. Define the timeline phases and event boundaries.
2. Choose the frame for each motion: world, subject local, orbital radial,
   docking axis, or camera shot.
3. Derive target position/orientation from that frame.
4. Use analytic kinematics for authored travel and springs for responsive
   convergence.
5. Preserve world transforms when detaching children from a hierarchy.
6. Separate translation, alignment, spin, and secondary debris state.
7. Sample authored motion at elapsed time. Substep simulation within a bounded
   catch-up budget. Decide how to handle a long pause and reset state on replay.

Read [references/procedural-motion-and-docking-systems.md](references/procedural-motion-and-docking-systems.md)
for the launch, staging, docking, debris, spring, quaternion, and
frame-rate-independent response implementations.

## Non-negotiable rules

- Use elapsed seconds and `deltaSeconds`; do not make motion frame-count based.
- Derive orientation from direction/frame, then apply roll or spin as a
  separate quaternion.
- Decompose docking error into axial and radial components.
- Switch from spring convergence to an exact terminal pose at the end of a
  sequence.
- When reparenting an animated object, capture world position, quaternion, and
  scale before removal.
- Use seeded randomness when motion must be reproducible.
- Keep visual shake in a bounded envelope and separate it from trajectory.

## Contact-driven locomotion and mechanisms

For a gait, label stance, lift, swing and touchdown for each limb. Fit the
skeleton to the subject's proportions before attaching skin, fur or costume.
Cache a planted contact in the support frame. Advance the body above it and
solve the limb back to the contact. At release, predict the next landing from
travel and yaw over the remaining swing. Limit reach by changing stride,
support timing or body height before stretching a bone.

Compare side, overhead and dressed views over the same phase window. Measure
stance drift relative to the moving floor, toe clearance, joint limits and
left/right spacing. Start a turn at several phases in both directions. Test a
reversal and an abrupt stop with input updates slower than rendering. Inspect
phase wrap and reset. A smooth root can hide a lateral foot snap.

For a speed-limited actuator use [strokePlan](scripts/stroke-plan.mjs).
Pass position, signed velocity, target, positive acceleration and speedLimit
in consistent metres or radians and seconds. Sample by elapsed seconds
since the command. On reversal plan again from the current sample. Check
the turning point at `turn` when present, the end of acceleration at
`ramp`, brake onset at `brake` and the endpoint at `duration` against
travel and clearance limits. The plan assumes instantaneous changes in
acceleration. A soft stop targets `x + v * abs(v) / (2 * acceleration)`.
A closer target ahead requires more braking authority or an overshoot.

For an extending ramp, derive every sleeve and piston endpoint from one
hinge transform and stroke. At rest, sample the entire toe across its width
against the terrain. Bracket contact by opposite signs of the minimum gap
and bisect only on a monotone interval. Reject a solution whose deck passes
through an intervening crest. Recompute rod lengths from their actual pins
and audit intermediate poses, retraction, obstacles and failed deployment.

## Routing boundary

Use `$threejs-camera-direction` for shot composition and camera handoffs.
Use `$threejs-procedural-vfx` when the deliverable is primarily plasma, sparks,
or effect pooling rather than object transform motion.
