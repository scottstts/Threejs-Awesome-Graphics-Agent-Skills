---
name: threejs-shadow-systems
description: Implement stable, scalable directional-shadow systems for Three.js. Use for large procedural worlds, city scenes, terrain, moving cameras, WebGPU/TSL shadow nodes, CSMShadowNode cascades, cached clipmaps, texel stabilization, tight depth-range bias and peter-panning fixes, static versus dynamic update budgets, matte test-plane isolation, and targeted invalidation.
---

# Shadow Systems

Use a single tightly fitted shadow map only when its receiver region is genuinely bounded. For open scenes and large moving views, choose an explicit cascade or cached-clipmap hierarchy with tight depth ranges, world-texel-scaled bias, and motion-aware caster updates.

## Coverage and build workflow

1. Choose the coverage tier: single tightly fitted map (compact bounded scene), built-in `CSMShadowNode` (`3–4` cascades for open worlds), or custom cached clipmaps + long-range/baked terrain shadows (multi-kilometre streamed worlds).
2. Fit shadow-camera near/far tightly to actual casters so normalized depth bias never produces decimetres of peter-panning.
3. Snap cascade/clipmap centers to each level's world-space texel grid and cross-fade adjacent levels cleanly.
4. Start bias at `0`, raise `normalBias` scaled by world texel width to clear grazing acne, and confirm thin-post contacts and small-relief casting (`reliefDepth > texelWidth + bias`).
5. Compare a full refresh with a selective schedule. Invalidate old and new caster bounds in light space, including filter padding. Refresh an affected visible receiver before display.
6. Verify with a matte test plane, grazing stick shadows, slow pans, and near-to-far camera dollies.

Read [references/shadow-cascades-bias-and-updates.md](references/shadow-cascades-bias-and-updates.md) for tier selection, WebGPU `CSMShadowNode` setup, depth-range bias calibration, small-relief casting thresholds, static vs dynamic update policies, and matte test-plane isolation.

Read [references/cached-clipmap-shadows.md](references/cached-clipmap-shadows.md) for custom concentric light-space cached clipmaps, committed-center state, update budgets, and targeted invalidation.

Inspect the coverage of each level while crossing a seam. Freeze the light
and compare the cached result with a full refresh at the same camera pose.
If the boundary moves before the texture updates, sample with the last
committed map transform until the replacement is ready.

## Failure conditions

- projection centers move by fractions of a texel, causing swimming edges;
- shadow-camera depth range is left overly wide, turning small depth bias into peter-panning;
- small architectural or rock relief casts nothing because texel width plus bias exceeds relief depth;
- shader containment does not match the map's committed center;
- moving foliage, characters, or vehicles cast stepped every-N-frame or static proxy shadows;
- coarse levels freeze moving casters indefinitely without invalidation;
- depth texture samples occur in divergent fragment control flow;
- the same normal bias is used across radically different texel sizes;
- level boundaries become visible or shadows clip abruptly at mid-distance under camera motion;
- a fill light casts conflicting shadows alongside the primary sun.

## Test cache ownership

Invalidate on caster pose, skinning, wind, material cutout, light direction,
projection or atlas allocation changes. Include off-camera blockers whose
light-space projections reach visible receivers. Track validity per light,
cascade and view. A reflection camera may expose a previously hidden region.
Render a reference run refreshing everything with camera, sun, animation and
bias fixed. Compare moving and vacated areas separately on the exact frames
a door opens, a caster exits and the view returns. A trailing dark patch
often means the previous bounds were lost. Prioritize a current local map
for moving detail if rebuilding the sun map dominates GPU time.

## Routing boundary

Use `$threejs-rendering-performance` for GPU attribution, memory budgets and first-use stalls, and `$threejs-rendering-audit` for pass-ordering, layer-mask, and shader-hazard audits.

This skill owns light-space directional shadow coverage, cascades, clipmaps, bias, and caster update policies. Use `$threejs-lighting-and-gi` for sun direction coherence, sun-to-sky ratios, irradiance-probe GI, and reflections; `$threejs-screen-space-ambient-occlusion` for view-dependent contact AO (AO never replaces cast shadows); and `$threejs-temporal-stability` for general frame-to-frame motion audits.
