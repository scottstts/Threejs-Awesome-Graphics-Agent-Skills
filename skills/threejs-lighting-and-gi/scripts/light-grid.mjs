// Conservative CPU list for finite point lights and circular spotlights.
// Positions and ranges use metres. Each cell retains every possible light.
export function lightGrid(lights, { origin, step, shape, capacity = Infinity }) {
  const valid = v => v?.length === 3 && v.every(Number.isFinite);
  if (!valid(origin) || !valid(step) || !step.every(x => x > 0) ||
      !valid(shape) || !shape.every(n => Number.isSafeInteger(n) && n > 0) ||
      !(capacity === Infinity || (Number.isSafeInteger(capacity) && capacity >= 0)))
    throw new RangeError("Invalid light grid");
  const cones = lights.map(({ at, range, aim, angle }) => {
    if (!valid(at) || !Number.isFinite(range) || range <= 0)
      throw new RangeError("Use finite local lights only");
    if (aim == null && angle == null) return { at, range };
    if (!valid(aim) || !(angle > 0 && angle <= Math.PI / 2))
      throw new RangeError("Supply a target and cone half-angle in radians");
    const axis = Array.from(aim, (x, i) => x - at[i]);
    const length = Math.hypot(...axis);
    if (!length) throw new RangeError("Zero spotlight direction");
    return { at, range, axis:axis.map(v => v / length), sin:Math.sin(angle), cos:Math.cos(angle) };
  });
  const [nx, ny, nz] = shape;
  const [hx, hy, hz] = Array.from(step, s => s / 2);
  const radius = Math.hypot(hx, hy, hz);
  const offsets = new Uint32Array(nx * ny * nz + 1);
  const indices = [], overflow = [];
  let peak = 0;
  for (let cell = 0; cell < offsets.length - 1; cell++) {
    const x = origin[0] + (cell % nx + 0.5) * step[0];
    const y = origin[1] + (Math.floor(cell / nx) % ny + 0.5) * step[1];
    const z = origin[2] + (Math.floor(cell / (nx * ny)) + 0.5) * step[2];
    for (let id = 0; id < cones.length; id++) {
      const { at, range, axis, sin, cos } = cones[id];
      const dx = x - at[0], dy = y - at[1], dz = z - at[2];
      const gap = Math.hypot(Math.max(0, Math.abs(dx) - hx),
        Math.max(0, Math.abs(dy) - hy), Math.max(0, Math.abs(dz) - hz));
      if (gap > range) continue;
      if (axis) {
        const [u, v, w] = axis;
        const along = dx*u + dy*v + dz*w;
        if (along + hx*Math.abs(u) + hy*Math.abs(v) + hz*Math.abs(w) < 0) continue;
        const radial = Math.hypot(dy*w - dz*v, dz*u - dx*w, dx*v - dy*u);
        // Distance to the cone flank exceeds the cell's bounding sphere.
        if (radial*cos - along*sin > radius) continue;
      }
      indices.push(id);
    }
    const occupancy = indices.length - offsets[cell];
    if (occupancy > capacity) overflow.push(cell);
    peak = Math.max(peak, occupancy);
    offsets[cell + 1] = indices.length;
  }
  return { offsets, indices: Uint32Array.from(indices), peak, overflow };
}

// Fall back to the entry path on Node versions without import.meta.main.
const isMain = typeof process !== "undefined" && process.argv?.[1] &&
  (import.meta.main ??
    decodeURIComponent(new URL(import.meta.url).pathname) ===
      process.argv[1].replace(/\\/g, "/").replace(/^([A-Za-z]:)/, "/$1"));
if (isMain && process.argv[2] === "--self-test") {
  const grid = {origin: [-2,-1,-1], step: [1,1,1], shape: [4,2,2], capacity: 1};
  const cone = {at:[0,0,0], aim:[2,0,0], range:3, angle:0.01};
  const point = {at:[1.5,0,0], range:0.1};
  const {offsets, indices, peak, overflow} = lightGrid([cone, point], grid);
  const ids = i => [...indices.subarray(offsets[i], offsets[i+1])];
  if (ids(0).length) throw new Error("Light behind spotlight");
  for (const i of [3,7,11,15]) {
    if (ids(i).join() !== "0,1") throw new Error("Lost light on a shared corner");
  }
  if (peak !== 2 || overflow.join() !== "3,7,11,15") throw new Error("Incorrect overflow");
  console.log("Local light coverage checks passed");
}
