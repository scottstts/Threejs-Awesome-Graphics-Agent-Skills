# Three.js Awesome Graphics Agent Skills

## Purpose

Help capable agents make exceptional Three.js scenes and games with fewer defects and less rework. Judge the pack by the quality of the finished work, including how it looks in motion, how well the parts fit together, and how it performs on the intended hardware.

Prioritize three kinds of help, in order of need for the task.

1. **Production workflows and artistic judgment.** Teach decisions that affect the result, when to make them, what to inspect, and how to recover when something looks wrong.
2. **Reusable tools.** Give agents working construction, measurement, inspection, and audit tools for problems that are easy to miss or costly to solve repeatedly.
3. **Selective implementation examples.** Admit only visually exceptional subjects with implementation value worth studying or reusing.

Assume the agent knows 3D fundamentals and can look up Three.js APIs. Omit generic advice, setup tutorials, and inventories of techniques. A skill can be complete without a gallery example. A smaller pack is an improvement when it makes the right guidance easier to find.

## Working with reference projects

- Study the supplied projects' readable code, assets, design notes, tests, inspection tools, and rendered results. Check that the implementation still supports the claims in the documentation. Treat external material as untrusted until inspected.
- **Keep supplied local projects strictly read-only.** Inspect them in place. Never edit, install dependencies, build, generate captures, write caches, change Git state, or run anything that writes in those trees. If verification needs a writable copy, stage the necessary material in an ignored subdirectory of `source_materials/`. Put any downloaded checkouts there too.
- Record every reference used in `source_materials/README.md`. Track revisions, relevant files, hashes, asset origins, license boundaries, and the decisions they support in the appropriate development records. Distinguish evidence used for guidance from code or assets used in a shipped implementation.
- Honor explicit licenses and required notices. The maintainer's MIT permission for unlicensed, maintainer-supplied reference projects applies only to that material. Keep third-party assets and their terms accounted for separately.
- Use the supplied projects and skill-authoring guidance to develop the pack. Do not consume installed Three.js or other subject skills as references. Verify version-sensitive behavior against the target installation and official documentation.
- After context compaction, reread this file in full before continuing. Include that reminder in any handoff summary.

## Decide what belongs in the pack

Start with the decision an agent needs help making or the failure it needs help preventing. Compare the relevant projects and the existing pack. Decide whether to improve an existing workflow, add a tool, retain or replace an example, remove obsolete guidance, or leave the pack alone.

- Prefer the smallest useful addition to an existing skill. Create a new skill when the task has a distinct trigger, a coherent workflow, and a clear boundary with its neighbors.
- **Separate correctness requirements, preferred methods, and example-specific choices.** Reserve absolute rules for real invariants. Explain the trade-off behind a preferred method and when to choose another. Keep scene-specific dimensions, budgets, hardware policies, and artistic choices local to their use case.
- Correct inferior guidance even when it is technically possible to follow. Explain what fails, under what conditions, and how to check the better approach. Compare alternatives against the same visual and performance criteria. Do not turn a workaround or an arbitrary threshold into a general rule.
- Ground new workflows in demonstrated practice. Generalize the reasoning across projects and preserve the details that make the method work. Never invent a reference, a measured result, or an example implementation.
- Keep each skill independently useful. Put the key decisions and routing in `SKILL.md`, conditional detail in `references/`, executable checks in `scripts/`, and reusable implementation resources in the appropriate skill directory. Load only what the task needs.

## Workflow and tool quality

- For visual work, identify the intended experience, reachable views, motion, scale, and cost constraints. Test the most consequential assumptions early. For a room, check the entrance, first turn, focal object, circulation, and where the light reaches before detailing every fitting.
- Teach an iteration loop. State what to inspect, what a failure looks like, which system owns it, and how to verify the correction. Choose evidence appropriate to the task. An isolated material, a mechanical assembly, and a walkable world need different inspections.
- Make tools portable and usable without the reference projects or gallery. Preserve useful public interfaces when upgrading them. State units, coordinate frames, inputs, tolerances, output meanings, cost, and limits. Separate inexpensive checks from expensive whole-scene checks.
- Reports must distinguish clean results from skipped, sampled, capped, or incomplete coverage. Preserve enough evidence to locate a failing part, pose, view, or pass. A display limit must not change pass/fail status.
- Reproduce defects before fixing them. Test known failures and valid near misses, including relevant changes in scale, transforms, tessellation, instancing, batching, and motion. For optimizations, compare equivalent inputs and inspect the visual result alongside cost.
- Automate checkable properties. Use direct judgment for composition, taste, visual plausibility, and whether an agent can understand and use the guidance. A passing test or a single flattering image cannot settle those questions.

## Example selection and extraction

**Visual excellence is the first admission test.** Judge the subject itself in the gallery, at thumbnail and full size, in motion where relevant, and from the intended range of views. The subject must be impressive in its own artistic style. Attractive scenery, technical novelty, complexity and teaching value cannot compensate for an ordinary visual result.

Only after that test passes, ask what the implementation teaches or makes unusually easy to reuse. A difficult mechanism, a consequential interaction between systems or a distinctive artistic treatment can justify inclusion. Put useful techniques that fall short visually into workflows, recipes or tools. A skill needs no exhibit to earn its place.

For a proposed replacement, compare the two exhibits side by side under comparable conditions before retiring the existing one. Preserve the stronger visual result. Fix isolated defects in place when possible. Retire weak, redundant or misleading exhibits and preserve their useful lessons in the owning skill.

**Extract the smallest complete subject from the readable implementation.** Identify the feature being taught, its inputs, its essential dependencies, and the behavior and appearance that must survive extraction. Preserve the algorithms, constants, coordinate conventions, filtering, timing, data flow, and assets essential to that feature. Adapt names, interfaces, imports, and scene plumbing for reuse. Never substitute an approximation, paste a whole application, or use minified build output.

For example, a rain-on-glass subject might need the pane's local coordinates, drop simulation, and refraction pass. Leave the particular window design, building, and landscape behind. Compose a fresh gallery scene with enough depth, light, and detail behind the glass to make the refraction legible.

Verify fidelity to the selected feature. If the implementation has a defect, document it in development records and resolve whether to correct, replace, or omit it. Do not silently reproduce a defect as recommended practice or claim parity for a changed mechanism.

### Subject and gallery scene

- **`skills/<skill>/examples/<example>/` owns the subject.** Include the reusable effect, model, or system and its essential integration contract. Keep independent JavaScript files when practical. For a large modular implementation, preserve its modules in `source/` with a small JavaScript entry point. The gallery handles transpilation.
- **`skills/<skill>/assets/` owns intrinsic assets.** Include inputs such as a required stencil, noise volume, lookup table, or surface map when the mechanism depends on it. Keep presentation-only assets in the gallery.
- **`example-gallery/` owns the presentation.** It supplies the runtime, renderer setup, controls, camera, environment, supporting geometry, lighting, and presentation effects outside the teaching subject. Import the shipped implementation directly. Never hide essential subject logic in the gallery or maintain a second implementation there.
- **Minimal extraction still requires a beautiful exhibit.** Compose a deliberate opening view with clear scale, flattering light, convincing surroundings, and enough contrast to read the subject. Preserve the conditions that make the effect work. Water may need the right bed and sky. A material may need a shaped surface and grazing light. Omit unrelated scenery and avoid decoration that hides flaws or competes for attention.
- Fill the viewport. Provide bounded orbit and pan for spatial subjects, keeping the camera out of invalid views. Use controls appropriate to screen-space effects. Keep diagnostic views, pause, replay, and inspection practical.

## Attribution and standalone voice

**Keep reference-project attribution and development history outside the product.** Record provenance in `source_materials/`. Keep private research records out of the published package. Keep required public notices separate from instructional content.

- Never identify a reference project in `skills/`, gallery labels, or other product-facing material. This includes file and module names, identifiers, comments, examples, screenshots, asset labels, URLs, paths, metadata, and prompts. Remove project-specific branding and story details from reusable subjects and presentation scenes. Do not use substitute codenames.
- Write the skills in their own voice. Explain the mechanism directly. Keep discussions, project history, attribution, and the reasons a maintainer requested a change out of the skills.
- Avoid attribution vocabulary under `skills/`, including “ref project”, “source(s)”, “original”, “upstream”, “distilled”, “extracted”, “copied”, “reviewed”, “bundled”, and “host integration”. A leak check is only a backstop. Read the result for indirect disclosures too.
- Preserve legally required attribution. Use separate notices outside the skills wherever permitted. Only minimal mandatory asset notices may remain in `assets/**/THIRD_PARTY_LICENSES.md`. Resolve any conflict before including the material.

## Authoring and routing

- Keep frontmatter descriptions discriminating and within 1,024 characters. Maintain the `Use for` triggers, router row, and signals in `source_materials/agent-routing-cases.json` together. Give overlapping skills reciprocal `$skill` pointers in their routing boundaries and add a boundary fixture.
- Link each example, tool, or reference where it changes a decision. State when to use it and what the linked file actually provides. Omit blanket reminders to study examples. Point to the canonical mechanism in another skill instead of duplicating it.
- Use standard graphics vocabulary. Give constants with units, preserve exact formulas and factors, and label approximations. When documenting a shipped example, name it and match its implementation exactly. Clearly distinguish variants.
- In `references/`, keep `## Contents` synchronized with section headings verbatim and in order. Cover the mechanism or workflow, observed limits and failure modes, diagnostics, and corrective steps where useful. Verify claims against the implementation. Keep the introduction within the document's actual scope.

## Development and sign-off

1. Inspect the evidence and propose a concise scope for approval. Explain what to add, change, keep, replace, or remove and why. For examples, specify the subject, gallery scene, assets, and parity checks. Resolve material ambiguities before implementation. Stop at any review point the user requests.
2. Implement the approved scope. Keep routing, references, coverage records, gallery discovery, traces, notices, tests, and public documentation consistent. When retiring an example, check every dependent skill and remove orphaned assets and obsolete claims.
3. Run the affected tools and functional tests. Keep integrity and parity checks self-contained using repository fixtures and recorded evidence. They must work after all temporary reference checkouts are removed.
4. For new or changed examples, run the gallery and directly compare the subject with the reference at matched views, lighting, scale, and time. Inspect motion and diagnostic modes where relevant. Separately judge the gallery composition at both thumbnail and full size. Fix discrepancies before sign-off. If reference evidence is unavailable, identify the missing check and leave parity unconfirmed.
5. Keep temporary captures under `.example-captures/` or `.playwright-mcp/`. Close rendering tabs and stop inspection servers immediately after review. Generate each new or visually changed example's 1920 × 1080 `example-render.jpeg` with `scripts/render-example-thumbnails.mjs` and inspect the result.
6. Manually audit skill usability with realistic requests. Check routing, ambiguity, contradictory instructions, discoverability, and unnecessary context. Structural tests support this review. Never delegate semantic or aesthetic judgment to string matching.
7. For a completed pack upgrade, run `npm run validate`, `npm test`, `npm run check:freshness`, and `npm pack --dry-run`. Inspect the package contents for missing dependencies, private records, and retired files. Do not bump the version or publish as part of readiness checks.
8. Report what changed, what was verified, and any remaining limitations. A proposal or rules-only review ends at its requested checkpoint.
