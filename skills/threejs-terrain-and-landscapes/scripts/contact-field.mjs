// Static Y-up solids in world metres. Slice against the local, unperturbed
// support plane, then stamp at half-texel spacing, including across tile edges.
export function contactField(solids, {
  origin = [0, 0], size = 512, span = 16, cut = 0.00025,
  level = () => 0,
} = {}) {
  const scale = size / span;
  if (!Number.isSafeInteger(size) || size <= 0 || !Number.isFinite(scale) || scale <= 0 ||
      !Number.isFinite(cut) || cut <= 0 || origin.length !== 2 || !origin.every(Number.isFinite))
    throw new RangeError("Invalid contact field dimensions, origin or cut");
  const data = new Uint8Array(2 * size * size).fill(255);
  const stats = { triangles: 0, segments: 0, stamps: 0 };
  const shade = new Uint8Array(1024);
  const distance = new Uint8Array(1024);
  for (let k = 0; k < shade.length; k++) {
    const radius = Math.sqrt(k / 64);
    shade[k] = 255 - 162 * Math.exp(-radius / 1.37);
    distance[k] = Math.min(255, radius * 102);
  }

  function stamp(u, v) {
    stats.stamps++;
    const left = Math.max(0, Math.floor(u) - 3);
    const top = Math.max(0, Math.floor(v) - 3);
    const right = Math.min(size - 1, Math.floor(u) + 4);
    const bottom = Math.min(size - 1, Math.floor(v) + 4);
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const bin = Math.floor(((u - x) ** 2 + (v - y) ** 2) * 64);
        if (bin >= shade.length) continue;
        const i = 2 * (y * size + x);
        data[i] = Math.min(data[i], shade[bin]);
        data[i + 1] = Math.min(data[i + 1], distance[bin]);
      }
    }
  }

  function segment([x, z], [endX, endZ]) {
    const u = (x - origin[0]) * scale - 0.5;
    const v = (z - origin[1]) * scale - 0.5;
    const dx = (endX - x) * scale, dz = (endZ - z) * scale;
    const steps = Math.max(1, Math.ceil(2 * Math.hypot(dx, dz)));
    if (!Number.isSafeInteger(steps)) throw new RangeError("Invalid contact segment");
    // Clip the loop, keeping step phase identical on neighbouring tiles.
    let first = 0, last = steps;
    for (const [start, delta] of [[u, dx], [v, dz]]) {
      if (!delta) {
        if (start < -4 || start > size + 3) return;
        continue;
      }
      const a = (-4 - start) / delta, b = (size + 3 - start) / delta;
      first = Math.max(first, Math.floor(Math.min(a, b) * steps));
      last = Math.min(last, Math.ceil(Math.max(a, b) * steps));
    }
    for (let i = first; i <= last; i++) stamp(u + dx * (i / steps), v + dz * (i / steps));
  }

  function crossing(a, b) {
    const t = a[1] / (a[1] - b[1]);
    return [a[0] + t * (b[0] - a[0]), a[2] + t * (b[2] - a[2])];
  }
  for (const { position, index } of solids) {
    const count = index?.length ?? position.length / 3;
    if (position.length % 3 || count % 3) throw new RangeError("Incomplete triangles");
    const vertex = i => {
      const id = index ? index[i] : i;
      if (!Number.isInteger(id) || id < 0 || 3 * id + 2 >= position.length)
        throw new RangeError("Invalid triangle index");
      const x = position[3 * id], z = position[3 * id + 2];
      const h = position[3 * id + 1] - level(x, z) - cut;
      if (![x, h, z].every(Number.isFinite)) throw new RangeError("Non-finite contact vertex");
      return [x, h, z];
    };
    for (let i = 0; i < count; i += 3) {
      stats.triangles++;
      let a = vertex(i), b = vertex(i + 1), c = vertex(i + 2);
      const side = a[1] < 0;
      if (side === (b[1] < 0) && side === (c[1] < 0)) continue;
      if (side === (b[1] < 0)) [a, c] = [c, a];
      else if (side === (c[1] < 0)) [a, b] = [b, a];
      stats.segments++;
      segment(crossing(a, b), crossing(a, c));
    }
  }
  return { data, size, span, origin, stats };
}

// Fall back to the entry path on Node versions without import.meta.main.
const isMain = typeof process !== "undefined" && process.argv?.[1] &&
  (import.meta.main ??
    decodeURIComponent(new URL(import.meta.url).pathname) ===
      process.argv[1].replace(/\\/g, "/").replace(/^([A-Za-z]:)/, "/$1"));
if (isMain && process.argv[2] === "--self-test") {
  const side = {position: [0.5,0,0, 0.5,1,0, 0.5,1,1, 0.5,0,1], index: [0,1,2, 0,2,3]};
  const top = {position: [0,1,0, 1,1,0, 1,1,1]};
  const tile = {size: 32, span: 0.5};
  const left = contactField([side, top], tile);
  const right = contactField([side], {...tile, origin: [0.5, 0]});
  if (left.stats.segments !== 2 || left.data[0] !== 255) throw new Error("Overhang marked paving");
  for (let row = 0; row < 32; row++) {
    const i = row * 64;
    if (left.data[i + 63] !== right.data[i + 1] || left.data[i + 63] >= 102)
      throw new Error("Discontinuous relief at tile seam");
  }
  const raised = contactField([side], {...tile, level: () => 1.25});
  const slope = contactField([side], {...tile, level: (x, z) => z / 2});
  if (raised.stats.segments !== 0 || slope.stats.segments !== 2) throw new Error("Incorrect cut");
  console.log("Ground contact field checks passed");
}
