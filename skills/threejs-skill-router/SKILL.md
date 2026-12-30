---
name: threejs-skill-router
description: Route ambitious Three.js graphics work to the smallest expert skill set. Use for new visual experiences, graphics rewrites, reference matching, or requests spanning geometry, materials, atmosphere, shadows, temporal effects, and final image treatment.
---

# Three.js Visual Skill Router

Treat the model's Three.js knowledge and official documentation as prerequisites. Load only the expertise that changes the visual result.

Start from the decision blocking progress. For a known defect, load its
owner directly. For broad work, revisit the route after the first blockout,
motion test or measured bottleneck. Load a tool or example only for the
specific mechanism it supplies.

## Route by the visual system being authored

| Required result | Load |
| --- | --- |
| walkable rooms, entrance and first-turn framing, focal hierarchy, daylight reach, circulation, negative space, environmental storytelling, set dressing | `$threejs-scene-composition` |
| pre-ship or post-commit rendering codebase audits, WGSL NaN and bloom black-flash hunting, cyclic normalWorld and tangent-space normal bugs, layer-mask and nested-pass leaks, shadow-before-culling order bugs, mirrored-space UV and material-slot defects, offline-bake signature validation, async abort, resize, and disposal leaks | `$threejs-rendering-audit` |
| free-win loading and FPS optimization, GPU pass timing, GPU frame pacing, CPU submission stalls, shader and pipeline compilation deduplication, zero-cold-compile warm-up, first-use hitches, uniformArray and writeBuffer storms, hybrid batching, TSL shader compaction, worker boot parallelism, texture binding, pixel budgets, DPR, VRAM and backing-store release, device loss | `$threejs-rendering-performance` |
| decoding a visual reference into physical element identities, construction methods, light evidence, style-decides-method rules, misreading prevention, open design for silent or off-frame areas | `$threejs-reference-reading` |
| pinhole camera solving from image cues (FOV, pitch, roll, eye height, back-projected landmarks, real-world scale cues), level true-shaped layout, shot composition, chase/side/orbit rigs, camera handoffs, projection ownership, pointer look, floating origins | `$threejs-camera-direction` |
| planted gait, foot contacts, articulated mechanisms, launch and docking timelines, procedural transform phases, springs, staging, rotating-frame alignment, debris motion | `$threejs-procedural-animation` |
| reusable scalar/vector fields, domain warping, causal masks, procedural normals | `$threejs-procedural-fields` |
| simulated paper burning with coupled sheet combustion and pyro fluids, luminescent jellyfish with simulated appendages and layered tissue optics, luminescent butterflies with articulated scale glints and finite wing emitters, physical PBR albedo/metal/roughness ranges, scan measurement, TSL triplanar whiteout normals, multi-scale tiling breakup, derived shader maps for basecolor-only models, atlas-filtered blocks, planetary surfaces, hybrid texture-backed PBR soil/moss with procedural displacement and masks, ground and model moss accumulation, terrain wetness, deformable granular sand with mass-coupled grain shading, simulated tearable denim with implicit yarn mechanics and frayed fibres, woven cloth with GPU XPBD and yarn microstructure, simulated fur with interactive grooming and strand shading, lava/emissive surfaces, reflective wave-optical diffraction gratings, thin-film soap bubbles with Airy interference, raytraced diamond/gem refraction, dispersive glass transmission with internal reflection and volume absorption, deforming softbody jelly materials with XPBD mechanics and refractive caustics, authored frame PBR, specular AA | `$threejs-procedural-materials` |
| height-field ray marching, silhouette-aware POM, curved relief shells, relief self-shadowing | `$threejs-parallax-occlusion-mapping` |
| well-crafted and complete hard-surface object assemblies, procedural vehicles and humanoid robots, parameter-curve section tracks, tilted shell and spine lofts, pillow panels, exact polygon cuts, UV-owned apertures, spanwise airfoil lofts, sculpted rails/frames, branch rings, fin lofts, profile extrusion, inset, revolve, sweep, solidify, bevels and fillets, smooth-shading crease rules, pixel-footprint detail sizing, supplied-model placement/grounding, shell thickness, direct-topology apertures, semantic mesh writers, material slots and groups, primitive-built forms, coplanar flicker, faceting audit, support-chain audit, loose/non-manifold geometry, detached parts, interpenetration, support, clearance and swept-envelope defects | `$threejs-procedural-geometry` |
| trees, multi-species botanical archetypes, surface-following ivy, painted vines, stylized grass, GPU-computed grass, GPU-culled virtual flower fields, area-conserving structural LOD, distance-tiered plant geometry, roots, solid-clearance pruning, foliage, physical rooted wind deformation | `$threejs-procedural-vegetation` |
| buildings, façade grammars, full-thickness walls with through-openings, curved-wall trims, classical orders, recessed portals, pier-buttresses, spandrel roses, arches, vaults, domes, architectural junctions, carved versus applied relief, composed ornament (rinceau scrolls, acanthus, cartouches, coffers, height-field carving), profiles, ornaments, dual-LOD instanced architectural kits, modular mesh writers | `$threejs-procedural-architecture` |
| non-orbital terrain, geological rock and cliffs, height-matched rock displacement, scree and talus, sand dunes, slope-driven snow, terraces and foundations, eliminating ground voids and wall-foot rings, near-to-horizon distance layers, backlit and front-lit far mountain ranges | `$threejs-terrain-and-landscapes` |
| planets, spherical terrain, craters, biome fields, coastlines, spherical detail | `$threejs-procedural-planets` |
| sky scattering, built sky and sun aureole, planetary shells, depth-based aerial perspective, veil auditing, world-space participating media (shadowed god rays, mist banks, smoke) | `$threejs-atmosphere-aerial-perspective` |
| weather-driven raymarched clouds, spherical-shell march planning, amortisation safeguards, and cloud shadows | `$threejs-volumetric-clouds` |
| FFT oceans, 3-cause horizon-barcode elimination, slope-integrated sky and planar mirror reflections, Cox-Munk roughness hand-off, coastal breaker transitions, breaking-wave volumetric life cycles, finite-volume shallow-water beach waves, signed-distance coastlines, shallow-water swash chains, wet sand, rock-impact spray, stylized above/below ocean optics, submerged Snell windows, total internal reflection, forward-refracted structures, pixel-footprint spectral LOD, aquatic perspective, caustic god rays, spectral cascades, choppy derivatives, Jacobian whitecaps | `$threejs-spectral-ocean` |
| luminescent shallow-water rivers with coupled flow, bioluminescent excitation, advected foam and RGB caustics, photoreal shallow water with gravity-capillary FFT waves, dispersive caustics and diffraction glare, authored analytic waves, bounded heightfield pools, guard-band refraction, shadowed caustics, fountains, object ripples, differential-area caustics, ray-traced pool volume optics, shared normals, heuristic refraction, fallback absorption, crest foam | `$threejs-water-optics` |
| falling snow, snow accumulation, model snow caps, scheduled rain impacts, wet asphalt puddles, procedural ripple normals, splash flipbooks, rain streaks, shared weather envelopes, surface wetness | `$threejs-precipitation-surfaces` |
| curved-ray black holes, accretion disks, wormholes and throat transits, null-geodesic integration, lensed celestial spheres and star fields | `$threejs-raymarched-space-effects` |
| filmic HDR lens-flare compositors, highlight-derived radial ghosts, field-angle pupil deformation, spectral pupil rings, localized glare and bloom, raymarched aurora curtains, finite-footprint emissive slabs, uniform volume integration, equirectangular radiance probes, WebGPU voxel fire and smoke, volumetric fluid fields, mesh-surface emitters, SDF fire collisions, causal surface impacts, ship-conforming reentry shells/wakes, particles, trails, plasma, shockwaves, sparks, dissolving debris, dense pools, holographic projections, Fresnel rim shells, scanline banding, HDR hierarchy | `$threejs-procedural-vfx` |
| accumulated screen frost, touch clearing, refractive window rain, wet-window rain, pane-local droplets, frost refraction and blur | `$threejs-temporal-surfaces` |
| general frame-to-frame temporal stability, MSAA and specular AA versus TAA smear, stochastic and amortised pass contracts, full-quality still paths, screen-space guard bands, update-rate parity, eliminating camera-following artifacts and wrap seams, motion bisection | `$threejs-temporal-stability` |
| single-sun alignment, physical clear-sky sun-to-sky ratios, sun-stripped HDRI fill, flat/overcast lighting diagnosis, practical and emissive fixtures lighting surroundings, character lighting, GPU-baked irradiance probe grids (LightProbeGrid GI), planar and cube-probe reflections | `$threejs-lighting-and-gi` |
| stable large-world shadows, CSMShadowNode cascades, cached clipmaps, tight depth-range bias and peter-panning fixes, static versus dynamic caster update budgets, matte test-plane isolation | `$threejs-shadow-systems` |
| GTAO, native WebGPU/TSL builtinAOContext indirect-only AO, horizon-barcode masking and far fade, bent normals, bilateral reconstruction | `$threejs-screen-space-ambient-occlusion` |
| HDR bloom, veiling glare calibration, selective emission contribution, off-screen pop prevention, sprite depth ownership | `$threejs-bloom` |
| AgX, ACES, and Neutral tone-mapper selection, RenderPipeline outputColorTransform ownership, scene-referred contrast, TSL gamut-limited class-aware saturation, eye adaptation, LUT grading, subtle photographic lens and sensor traits, output color | `$threejs-exposure-color-grading` |
| shared depth/normal/velocity ownership, RenderPipeline multi-pass ordering, guard-band coordination, veil auditing | `$threejs-image-pipeline` |
| fixed-view diagnostics, per-layer isolation and gap attribution, quantitative region/local-contrast/glow/horizon-barcode measurements, 0.3 px flicker sweeps, single-sided clay checks, seed sweeps, temporal and cost-by-redesign budget evidence | `$threejs-visual-validation` |

## Execution order

1. Establish intent, constraints, reachable views and hardware. Decode supplied images with `$threejs-reference-reading` where needed.
2. Stage the view sequence with `$threejs-scene-composition` and solve the lens with `$threejs-camera-direction`. Block scale, silhouettes, motion envelopes and light access together.
3. Prove the highest-risk feature early. That may be a load-bearing contact, material response under a grazing light, an animated joint or an expensive nested view. Use the owning skill and a small representative build.
4. Refine the geometry, material, lighting and motion together. Inspect single-sided clay and the lit view. Revisit framing after changes to mass or illumination.
5. Establish image and history ownership before dependent passes. Audit shaders, pass order, offline bakes, and lifecycle cleanup with `$threejs-rendering-audit`, measure cold and warm cost with `$threejs-rendering-performance`, check motion with `$threejs-temporal-stability`, and verify the complete route with `$threejs-visual-validation`.

## Routing constraints

- Do not load a skill for API setup alone. Inspect the installed Three.js version and use official docs.
- Do not route “make it beautiful” directly to post-processing. Find the missing authored system and fix every gap at its owning layer.
- Preserve intentional stylization in geometry, motion, light and image treatment. Check structural coherence in the views the user can reach.
- If a feature exceeds budget, isolate the cost first. Test baking, projected-size detail tiers or stable reuse on the same route with a full-quality comparison.
- Prefer one strong, inspectable visual rule over several independent noise layers.
- When adapting a supplied reference, preserve the mechanism that creates its character. Do not reduce it to a generic effect category.
- Keep object-space, world-space, and screen-space systems separate unless the composition explicitly requires coupling.
- If no retained skill matches, state that the pack lacks expert coverage for that system. Do not stretch the nearest skill to cover it.

## Acceptance gate

Use evidence proportionate to the request. Reproduce the failing input, inspect
the owning system and recheck the finished result. For a full scene, include
motion, reachable views, a useful layer isolation and representative cost.
For a focused repair, test the failure and the nearest valid case.
