# Three.js Awesome Graphics Agent Skills

[![GitHub stars](https://img.shields.io/github/stars/scottstts/Threejs-Awesome-Graphics-Agent-Skills?style=flat&logo=github)](https://github.com/scottstts/Threejs-Awesome-Graphics-Agent-Skills/stargazers)
[![npm version](https://img.shields.io/npm/v/threejs-awesome-graphics-agent-skills?style=flat)](https://www.npmjs.com/package/threejs-awesome-graphics-agent-skills)
[![npm downloads](https://img.shields.io/npm/dm/threejs-awesome-graphics-agent-skills?style=flat)](https://www.npmjs.com/package/threejs-awesome-graphics-agent-skills)

![Example Library](assets/example_gallery.jpeg)
***The example gallery lets you inspect each subject up close and in motion.***

This skill pack helps agents build exceptional Three.js scenes and games. It covers the whole 3D workflow, from reading a reference and composing the first view to modeling, lighting, materials, animation, and rendering.

Frontier models are already good at 3D. The hard part is getting the details to work together. A room can look great from one camera and feel cramped at the entrance. A chair can look grounded while one foot floats above the floor.

The skills give agents a process for catching those problems early, tools to measure what’s hard to see, and a library of examples worth studying or adapting. They assume the agent knows 3D fundamentals and can look up the Three.js API.

![One example: spectral ocean](assets/photoreal_ocean.jpeg)
***The spectral ocean example shows how waves, reflections, and foam work together across viewing distances.***

## Operating model

Use the router to find the smallest useful set of skills. Follow the workflow
for the task. Bring in a tool when a decision can be measured, such as a
mesh contact, a camera solve, sunlight on a receiver or a frame-time spike.
Study a focused implementation when its code or visual result adds something
the instructions alone cannot convey.

For a walkable interior, check [sunlight on the focal area](skills/threejs-scene-composition/scripts/daylight.mjs)
and [local light coverage](skills/threejs-lighting-and-gi/scripts/light-grid.mjs).
For an assembly, check [geometry and contact](skills/threejs-procedural-geometry/references/geometry-quality-gates.md),
[actuator reversals](skills/threejs-procedural-animation/scripts/stroke-plan.mjs)
and [ground relief](skills/threejs-terrain-and-landscapes/scripts/contact-field.mjs).
Compare [frame times](skills/threejs-rendering-performance/scripts/frame-stats.mjs)
and [WebGPU runtime probe](skills/threejs-rendering-performance/scripts/webgpu-probe.mjs)
snapshots over the same route before and after each change, and run the
[WebGPU/TSL hygiene audit](skills/threejs-rendering-audit/scripts/audit-webgpu-tsl.mjs)
before sign-off.

The gallery stages each subject independently. Its lighting, supporting
scenery and controls make the mechanism legible while the reusable code
stays with the owning skill.

## Skills

| Skill | Expertise |
| --- | --- |
| `threejs-scene-composition` | Entrance and first-turn staging, focal hierarchy, daylight queries and circulation checks. |
| `threejs-rendering-audit` | Pre-ship WebGPU/TSL bug sweeps: WGSL `NaN` and bloom-flash guards, normal/material traps, pass-order and layer-mask contracts, offline-bake integrity, runtime lifecycle hygiene, and static scanning. |
| `threejs-rendering-performance` | Free-win WebGPU loading and FPS optimization: drop-in WebGPU runtime profiling, GPU pass attribution, frame pacing, shader deduplication, zero-cold-compile warm-up, `uniformArray`/`writeBuffer` hygiene, hybrid batching, TSL compaction, mobile/multi-zone scaling, and VRAM cleanup. |
| `threejs-skill-router` | Decompose a visual target into the smallest relevant expert systems. |
| `threejs-reference-reading` | Decode visual references into physical identities, construction methods, light evidence, style-decides-method rules, misreading prevention, and open design. |
| `threejs-camera-direction` | Pinhole camera solving and real-world scale cues, authored lenses and shots, chase/side/orbit rigs, body-relative frames, handoffs, pointer look, floating origins. |
| `threejs-procedural-animation` | Analytic timelines, gravity turns, staging, rotating-frame docking, springs, quaternion alignment, debris motion. |
| `threejs-procedural-fields` | Shared scalar/vector fields, frequency bands, domain warping, causal masks, procedural normals. |
| `threejs-procedural-materials` | Simulated paper burning, luminescent jellyfish tissue and appendages, articulated luminescent butterfly scales and wing illumination; physical PBR albedo/metal/roughness ranges, scan measurement, TSL triplanar whiteout normals, derived maps for basecolor-only models; hybrid texture-backed PBR soil/moss with procedural displacement and masks, atlas filtering, specular AA, planetary materials, terrain wetness, deformable granular sand with mass-coupled grain shading, simulated tearable denim with implicit yarn mechanics and frayed fibres, lava/emissive surfaces, raytraced diamond/gem refraction, physics-based diffraction grating, dispersive glass transmission, softbody jelly materials with refractive caustics, per-instance dissolve. |
| `threejs-parallax-occlusion-mapping` | TSL height marching, clipped flat and curved silhouettes, inflated relief shells, self-shadowing, relief-aware shadow depth. |
| `threejs-procedural-geometry` | Polygon modeling, loft/revolve/sweep/solidify/bevel, smooth-shading crease rules, pixel-footprint detail sizing, crafted assemblies, semantic joins, faceting/support/clearance/coplanar mesh and scene defect audits. |
| `threejs-procedural-vegetation` | Growth hierarchies, multi-species botanical archetypes, surface-following ivy, stylized and GPU-computed grass, culled procedural flower field, area-conserving structural LOD, branch-ring geometry, foliage normals, solid-clearance pruning, rooted wind. |
| `threejs-procedural-architecture` | Massing and façade grammars, full-thickness walls with through-openings, curved-wall trims, classical orders, arches/vaults/domes, junctions, carved versus applied relief, composed ornament (rinceau scrolls, acanthus, cartouches, coffers, height-field carving), exposed-edge analysis, modules, material-slot compilation. |
| `threejs-terrain-and-landscapes` | Non-orbital terrain, geological rock and cliffs, height-matched displacement, dunes, slope-driven snow, terraces and foundations, near-to-horizon distance layers, backlit and front-lit far mountain ranges. |
| `threejs-procedural-planets` | Spherical terrain, ridges, craters, biomes, procedural normals, altitude filtering. |
| `threejs-spectral-ocean` | Validated FFT synthesis, 3-cause horizon-barcode immunity, slope-integrated sky and planar mirror reflections, Cox–Munk roughness hand-off, finite-volume ocean beach waves with wet sand and impact spray, breaking-wave volumetric life cycles, hybrid FFT/Gerstner water, stylized above/below optics, submerged Snell windows, total internal reflection, aquatic perspective, caustic god rays, spectral cascades, choppy derivatives, Jacobian foam, ocean shading. |
| `threejs-water-optics` | Luminescent shallow-water river flow, foam and RGB caustics; photoreal shallow-water FFT optics, dispersive caustics and diffraction glare; shared analytic waves/normals, bounded pool heightfields, guard-band refraction, shadowed caustics, fountains, object ripples, refraction, absorption, reflection. |
| `threejs-precipitation-surfaces` | Falling snow and rain coupled to accumulation, snow caps, wet asphalt, ripple normals, splash flipbooks, scheduled impacts, and shared weather envelopes. |
| `threejs-atmosphere-aerial-perspective` | Shared Rayleigh/Mie atmosphere, built sky and sun aureole, shell/post handoff, depth-based scattering, veil auditing, world-space participating media (god rays, mist, fog banks). |
| `threejs-volumetric-clouds` | Weather-shaped density, bounded raymarching, spherical-shell march planning, cloud lighting, amortisation safeguards, history, cloud shadows. |
| `threejs-raymarched-space-effects` | Curved-ray and null-geodesic integration, black holes, accretion disks, traversable wormhole throats with transported observer frames, footprint-filtered lensed celestial spheres and star fields, bounded quality. |
| `threejs-procedural-vfx` | Finite-footprint raymarched aurora curtains, uniform emissive-volume integration, filmic lens flare, WebGPU voxel fire and smoke, coupled fluid fields, mesh emitters, SDF collisions, reentry shells/wakes, sparks, dissolving debris, dense pools, HDR hierarchy. |
| `threejs-temporal-surfaces` | Persistent frost history, refractive window rain, normalized blur and wind-driven beads on moving panes. |
| `threejs-temporal-stability` | Whole-renderer frame-to-frame stability, MSAA and specular AA vs TAA, stochastic and amortised pass contracts, full-quality still paths, measured guard bands, update-rate parity, motion bisection. |
| `threejs-lighting-and-gi` | Single-sun alignment, physical clear-sky sun-to-sky ratios, sun-stripped HDRI fill, practical and emissive illumination, character lighting, GPU-baked irradiance probe grids (`LightProbeGrid`), planar and cube-probe reflections. |
| `threejs-shadow-systems` | Stable cascades (`CSMShadowNode`) and cached clipmap shadows with tight depth-range bias, static vs dynamic update budgets, matte test-plane isolation, and invalidation. |
| `threejs-screen-space-ambient-occlusion` | Native WebGPU/TSL `GTAONode` + `builtinAOContext` indirect-only AO, horizon-barcode masking and far fade, horizon sampling, bent normals, bilateral reconstruction. |
| `threejs-bloom` | HDR extraction, veiling glare calibration, multi-scale filtering, selective contribution, off-screen pop and sprite-depth safeguards, exposure coupling. |
| `threejs-exposure-color-grading` | `AgX`/`ACES`/`Neutral` tone mapping, `RenderPipeline.outputColorTransform` ownership, scene-referred contrast, TSL gamut-limited class-aware saturation, encoded luminance metering, asymmetric adaptation, 3D LUT, subtle lens and sensor traits. |
| `threejs-image-pipeline` | Shared render-signal ownership, modern `RenderPipeline` ordering, guard bands, and veil auditing across multiple image-space systems. |
| `threejs-visual-validation` | Fixed-view diagnostics, per-layer isolation and gap attribution, quantitative region/local-contrast/glow/barcode metrics, sub-pixel flicker sweeps, single-sided clay checks, seed sweeps, cost-by-redesign and GPU evidence. |

## Install

```sh
# global installation
npx threejs-awesome-graphics-agent-skills@latest install --agent codex
npx threejs-awesome-graphics-agent-skills@latest install --agent claude-code
npx threejs-awesome-graphics-agent-skills@latest install --agent cursor

# Project installation
npx threejs-awesome-graphics-agent-skills@latest install --agent github-copilot --scope project

# Any custom-built agent
npx threejs-awesome-graphics-agent-skills@latest install --agent custom --path designated-agent-skills-dir

# Force a reinstall of the exact currently installed version
npx threejs-awesome-graphics-agent-skills@latest install --agent antigravity --force

# To uninstall it
npx threejs-awesome-graphics-agent-skills uninstall --agent codex
```

Supported targets:

| Target | User scope | Project scope |
| --- | --- | --- |
| `universal` | `~/.agents/skills` | `.agents/skills` |
| `grok` | `~/.grok/skills` | `.grok/skills` |
| `codex` | `~/.codex/skills` | `.codex/skills` |
| `claude-code` | `~/.claude/skills` | `.claude/skills` |
| `cursor` | `~/.cursor/skills` | `.cursor/skills` |
| `github-copilot` | `~/.copilot/skills` | `.github/skills` |
| `antigravity` | `~/.gemini/config/skills` | `.agents/skills` |
| `devin` | `~/.config/devin/skills` | `.devin/skills` |
| `hermes-agent` | `~/.hermes/skills` | `.hermes/skills` |
| `openclaw` | `~/.openclaw/skills` | `skills` |
| `muse-code` | `~/.config/muse/skills` | `.agents/skills` |
| `opencode` | `~/.config/opencode/skills` | `.opencode/skills` |
| `pi` | `~/.pi/agent/skills` | `.pi/skills` |
| `deepseek-harness` | `~/.dsh/skills` | `.dsh/skills` |
| `custom` | exact `--path` | exact `--path` |

## Development

```sh
npm run validate
npm test
npm run check:freshness
npm pack --dry-run
```

Generate deterministic captures and a contact sheet:

```sh
npm run capture:examples
```

Inspect every included graphics example from one development surface:

```sh
npm run dev
```

The overview uses the saved previews. Select a subject to inspect its live
scene. Run `npm run test:rain:gpu` for the optional WebGL regressions.
See the gallery contract in
[`example-gallery/README.md`](example-gallery/README.md).
