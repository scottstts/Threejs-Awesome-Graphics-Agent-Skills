# Sculpted profiles and semantic mesh emission

Use this reference for reusable profile sweeps, rail skins and caps, oriented branch rings, semantic mesh writers, material slots, and geometry-level diagnostics.

## Contents

- Sculpted frame profile
- Rail mesh emission
- Semantic dimensions and material fit
- Tree ring emission
- Semantic mesh writer
- Selection and LOD
- Observed limitations
- Diagnostics


## Sculpted frame profile

For a shaped frame, use a normalized rail coordinate `t` to evaluate named profile lobes.

```text
crown:
  0.355 * scale * sin(pi*t)^0.56

inner bead:
  0.105 * scale * exp(-((t - 0.085) / 0.033)^2)

outer bead:
  0.092 * scale * exp(-((t - 0.905) / 0.038)^2)

inner groove:
  -0.115 * scale * exp(-((t - 0.205) / 0.043)^2)

outer groove:
  -0.102 * scale * exp(-((t - 0.735) / 0.052)^2)

shoulder:
  0.045 * scale * exp(-((t - 0.42) / 0.15)^2)

cove:
  -0.035 * scale * exp(-((t - 0.61) / 0.095)^2)
```

`scale = railWidth / 0.75`. The inner and outer ends are blended to controlled
terminal depths, preventing a crown shape from meeting the artwork or wall
with an accidental vertical edge.

For a close view, try 92 samples across the profile. Reduce them until
the narrow grooves or their grazing highlights begin to shift, then refine
the affected intervals. Keep the end samples identical on adjoining rails.

## Rail mesh emission

Each of four orientations has its own coordinate mapping. The profile travels
across the rail width while `s` travels along the frame side. For a straight
rail with a constant profile, connect two end rings. Add length segments
where bending, displacement or changing relief needs them.

For every profile sample and length sample, emit:

```text
top vertex at profile depth
bottom vertex at fixed backing depth
UV = (s, t)
```

Then emit:

```text
top skin
bottom skin
inner wall
outer wall
two end caps
```

For a quad with a at (s,t), b along +s, c along +t and d opposite a,
choose the order for each skin from its intended outward direction.

```text
if dot(cross(b - a, c - a), outward) > 0
    (a,b,c), (b,d,c)
else
    (a,c,b), (b,c,d)
```

Check for degenerate faces first. Test edge orientation across every seam
and positive signed volume per closed rail. Split shading vertices at sharp
edges before computing vertex normals. At a miter, interpolate the length
endpoints from inner to outer corners with the same t on both rails.

## Semantic dimensions and material fit

The frame dimensions are derived:

```text
innerWidth = postWidth
innerHeight = innerWidth / embedAspectRatio
railWidthX = (outerWidth - innerWidth) / 2
railWidthY = (outerHeight - innerHeight) / 2
profileRailWidth = min(railWidthX, railWidthY)
art card Z = rail offset + profileDepth(innerRimT)
```

This keeps artwork, mat, frame profile, and backing coupled. Avoid tuning their
Z positions independently.

Inspect the profile in clay, then in the intended finish under grazing
light. Check that the beads catch distinct highlights with bloom disabled.
Use the same rail cross-section to compare varnished wood and metal.

## Tree ring emission

The `structured-ash-growth` example under `$threejs-procedural-vegetation`
emits branches as oriented rings. Every branch section owns:

```text
center
orientation
radius
longitudinal fraction
branch level
```

Ring vertices use branch-local radial angle and an explicit seam. Bark UV
length follows branch length and circumference instead of normalizing every
branch to identical density.

Child branches are generated from the growth hierarchy before geometry is
batched. This separation makes it possible to lower radial segments by level
without changing topology ownership.

Leaf cards use canopy-oriented normals rather than only card-plane normals,
showing that generated shading attributes can intentionally differ from
geometric face normals.

## Semantic mesh writer

For a building, let `$threejs-procedural-architecture` determine which
module owns each exposed interval. Batch the resolved geometry by material
slot within a visibility region. Use the [assembly helpers](../assets/geometry-quality-kit/assembly.js)
with `retainParts: true` to trace a failing draw range back to a named part
after merging.

```text
module plan
  -> transformed semantic vertices
  -> triangles tagged with material slot
  -> grouped BufferGeometry
```

The writer also keeps module transforms and real dimensions outside raw buffer
code. This allows façade, roof, cornice, and ornament generators to share
emission without sharing design logic.

## Selection and LOD

Use:

```text
custom profile mesh
  when silhouette and grazing response define identity

oriented rings
  when hierarchy and taper define identity

semantic mesh writer
  when many varied modules must batch by material

instancing
  only when topology is identical and variation is attribute/transform based
```

Derive LOD from the generator:

- reduce profile samples while retaining crown and groove extrema;
- reduce branch radial segments by branch level;
- replace ornaments with relief only after silhouette contribution is small;
- preserve UV density and material slots across levels.

## Observed limitations

- Check every rail in single-sided clay. Mirroring a profile across a corner reverses winding. Test signed volume on each closed rail and split normals at intentional creases.
  If hard backing edges become visible, duplicate vertices by smoothing group.
- For repeated frames, cache geometry by dimension set and simplify the profile
  at smaller projected sizes.
- The four rails are separate meshes; a larger gallery may need material-based
  merging after transforms are fixed.
- Global `computeVertexNormals()` cannot infer semantic hard edges.
- Generic mesh decimation may erase the narrow beads and grooves that create
  the frame’s material response.

## Diagnostics

Expose:

```text
profile curve with named lobe contributions
profile sample indices
rail orientation and top/bottom skins
face winding and normal direction
UV checker
frame/art/backing depth relationship
tree branch rings and seams
material groups from the mesh writer
triangle, vertex, group, and draw counts
LOD overlay at the design camera
```
