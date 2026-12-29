// Direction points toward the sun. Positions are packed world XYZ in metres.
// Precompute once per static caster set and direction. Bias is along the ray.
export function daylight(casters, direction, { cell = .2, bias = .004 } = {}) {
  const validPoint = p => p?.length === 3 && p.every(Number.isFinite);
  const length = validPoint(direction) ? Math.hypot(...direction) : 0;
  if (!Number.isFinite(length) || !length || !Number.isFinite(cell) || cell <= 0 ||
      !Number.isFinite(bias) || bias < 0) throw new RangeError("Invalid direction, cell or bias");

  // U and V span the beam. Depth W increases toward the sun.
  const W = Array.from(direction, x => x / length);
  const h = Math.hypot(W[0], W[2]);
  const U = h ? [W[2] / h, 0, -W[0] / h] : [1, 0, 0];
  const V = [W[1] * U[2], W[2] * U[0] - W[0] * U[2], -W[1] * U[0]];
  const dot = (p, axis) => p[0] * axis[0] + p[1] * axis[1] + p[2] * axis[2];
  const toSun = p => [dot(p, U), dot(p, V), dot(p, W)];
  const tris = [], cells = new Map(), large = [];
  for (const { position, index } of casters) {
    const count = index?.length ?? position.length / 3;
    if (position.length % 3 || count % 3) throw new RangeError("Incomplete triangles");
    const corner = i => {
      const id = index == null ? i : index[i];
      if (!Number.isInteger(id) || id < 0 || id >= position.length / 3)
        throw new RangeError("Invalid caster index");
      const p = [position[3 * id], position[3 * id + 1], position[3 * id + 2]];
      if (!validPoint(p)) throw new RangeError("Invalid caster coordinates");
      return toSun(p);
    };
    for (let t = 0; t < count; t += 3) {
      const a = corner(t), b = corner(t + 1), c = corner(t + 2);
      const i0 = Math.floor(Math.min(a[0], b[0], c[0]) / cell);
      const i1 = Math.floor(Math.max(a[0], b[0], c[0]) / cell);
      const j0 = Math.floor(Math.min(a[1], b[1], c[1]) / cell);
      const j1 = Math.floor(Math.max(a[1], b[1], c[1]) / cell);
      const tid = tris.length / 9;
      tris.push(...a, ...b, ...c);
      // Avoid both unbounded storage and counters beyond integer precision.
      if (![i0,i1,j0,j1].every(Number.isSafeInteger) || (i1-i0+1)*(j1-j0+1) > 4096) {
        large.push(tid);
        continue;
      }
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const key = `${i},${j}`;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(tid);
      }
    }
  }

  return p => {
    if (!validPoint(p)) throw new RangeError("Invalid receiver");
    const [u,v,w] = toSun(p);
    const key = `${Math.floor(u / cell)},${Math.floor(v / cell)}`;
    for (const candidates of [large, cells.get(key) ?? []]) for (const tid of candidates) {
      const q = tid * 9, ax = tris[q], ay = tris[q + 1], az = tris[q + 2];
      const bx = tris[q + 3] - ax, by = tris[q + 4] - ay;
      const cx = tris[q + 6] - ax, cy = tris[q + 7] - ay;
      const d = bx * cy - cx * by;
      if (Math.abs(d) < 1e-14) continue;
      const l1 = ((u - ax) * cy - cx * (v - ay)) / d;
      const l2 = (bx * (v - ay) - (u - ax) * by) / d;
      if (l1 < 0 || l2 < 0 || l1 + l2 > 1) continue;
      if (az + (tris[q + 5] - az) * l1 + (tris[q + 8] - az) * l2 > w + bias) return false;
    }
    return true;
  };
}

// Fall back to the entry path on Node versions without import.meta.main.
const isMain = typeof process !== "undefined" && process.argv?.[1] &&
  (import.meta.main ??
    decodeURIComponent(new URL(import.meta.url).pathname) ===
      process.argv[1].replace(/\\/g, "/").replace(/^([A-Za-z]:)/, "/$1"));
if (isMain && process.argv[2] === "--self-test") {
  const roof={position:[0,1,0, 1,1,0, 0,1,1]};
  const test=daylight([roof],[0,2,0]);
  if (test([.2,0,.2]) || !test([.8,0,.8]) || !test([.2,1,.2]))
    throw new Error("Overhang coverage or bias failed");
  if (daylight([{...roof,index:[2,1,0]}],[1,1,0])([-.8,0,.2]))
    throw new Error("Oblique indexed caster leaked");
  if (daylight([roof], [0,1,0], {cell:.00001})([.2,0,.2]))
    throw new Error("Large caster leaked");
  console.log("Daylight checks passed");
}
