/**
 * Copyable world-space quality gate for a built Three.js Object3D hierarchy.
 *
 * Audit named parts before material merging, then audit the merged result too.
 * Coplanar detection uses a padded triangle bounds tree, then clips polygons.
 * The plane hash tuning options remain accepted for older callers.
 * Clash detection requires real triangle crossings after a scale-aware shared-
 * volume test. Default tolerances assume metres.
 */
const ANG = 25e-4;
const DIST = 15e-4;
const OVERLAP_A = 2e-4;
const CELL_N = 0.02;
const CELL_D = 0.02;
const CLASH_DEPTH = 0.03;
function qualifiedName(o) {
  const parts = [];
  let cur = o;
  while (cur) {
    if (cur.name) parts.unshift(cur.name);
    cur = cur.parent;
  }
  if (parts.length === 0) return `${o.type}#${o.id}`;
  return parts.join("/");
}
const GEOMETRY_AUDIT_DEFAULTS = Object.freeze({
  angleRadians: ANG,
  planeDistance: DIST,
  overlapArea: OVERLAP_A,
  planeCellNormal: CELL_N,
  planeCellDistance: CELL_D,
  clashDepth: CLASH_DEPTH,
  clashCellSize: 0.4,
  maxCellsPerTriangle: 256,
  minimumClashCrossings: 3,
  normalLengthTolerance: 1e-3,
  maxTriangles: 6e5,
  unit: "metre"
});
const DEFAULT_BOUNDS = null;
function multiplyMatrixElements(a, b, offset = 0) {
  const out = new Float64Array(16);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      out[column * 4 + row] =
        a[row] * b[offset + column * 4] +
        a[4 + row] * b[offset + column * 4 + 1] +
        a[8 + row] * b[offset + column * 4 + 2] +
        a[12 + row] * b[offset + column * 4 + 3];
    }
  }
  return out;
}
// Three.js reverses front-face winding on reflected objects. Classify
// the visible face after the full parent and instance transform.
function reflected(m) {
  return m[0] * (m[5]*m[10] - m[6]*m[9])
       - m[4] * (m[1]*m[10] - m[2]*m[9])
       + m[8] * (m[1]*m[6] - m[2]*m[5]) < 0;
}
function worldTransforms(o, name, instanced) {
  if (!instanced) return [{ name, matrix: o.matrixWorld.elements }];
  const array = o.instanceMatrix?.array;
  const capacity = Math.floor((array?.length ?? 0) / 16);
  const count = Math.min(capacity, Math.max(0, Math.floor(o.count ?? 0)));
  if (!array || count === 0) return [];
  const out = [];
  for (let i = 0; i < count; i++) {
    out.push({
      name: `${name}[${i}]`,
      matrix: multiplyMatrixElements(o.matrixWorld.elements, array, i * 16)
    });
  }
  return out;
}
function collect(root, opts) {
  const minArea = opts.minArea ?? 0;
  const skipped = { meshes: 0, instances: 0, area: 0, bounds: 0 };
  const bounds = opts.bounds === void 0 ? DEFAULT_BOUNDS : opts.bounds;
  const cx = bounds?.centerX ?? 0;
  const cz = bounds?.centerZ ?? 0;
  const r2 = bounds ? bounds.radius * bounds.radius : 0;
  const names = [];
  const defects = [];
  const noMaterial = [];
  const pos = [];
  const nrm = [];
  const dist = [];
  const area = [];
  const box = [];
  const mesh = [];
  const meshBoxes = [];
  let total = 0;
  if (root.updateWorldMatrix) root.updateWorldMatrix(true, true);
  else root.updateMatrixWorld(true);
  const visit = (node) => {
    const flags = node;
    if (flags.isMesh !== true) return;
    const o = node;
    if (!o.visible) return;
    if (o.userData?.auditSkip) { skipped.meshes++; return; }
    const name = qualifiedName(o);
    if (opts.skip?.(o, name) || o.isBatchedMesh) { skipped.meshes++; return; }
    if (flags.isInstancedMesh) {
      skipped.instances += opts.includeInstanced ? Math.max(0, o.count - o.instanceMatrix.count) : o.count;
      if (!opts.includeInstanced) return;
    }
    const geometry = o.geometry;
    const position = geometry.getAttribute("position");
    if (!position) { skipped.meshes++; return; }
    const index = geometry.getIndex();
    const cornerCount = index ? index.count : position.count;
    const triCount = Math.floor(cornerCount / 3);
    const incompleteCorners = cornerCount % 3;
    if (cornerCount === 0) { skipped.meshes++; return; }
    const material = o.material;
    const hasMaterial = Array.isArray(material) ? material.length > 0 && material.some(Boolean) : !!material;
    const normalAttr = geometry.getAttribute("normal");
    for (const entry of worldTransforms(o, name, flags.isInstancedMesh === true)) {
      if (!hasMaterial) noMaterial.push(entry.name);
      const meshIndex = names.length;
      names.push(entry.name);
      const m = entry.matrix;
      const flip = reflected(m);
      let degenerate = 0;
      let nonFinite = 0;
      let badNormals = 0;
      let bx0 = Infinity;
      let by0 = Infinity;
      let bz0 = Infinity;
      let bx1 = -Infinity;
      let by1 = -Infinity;
      let bz1 = -Infinity;
      const wx = new Float64Array(3);
      const wy = new Float64Array(3);
      const wz = new Float64Array(3);
      for (let t = 0; t < triCount; t++) {
        let ok = true;
        for (let c = 0; c < 3; c++) {
          const corner = t * 3 + (flip && c ? 3 - c : c);
          const vi = index ? index.getX(corner) : corner;
          const lx = position.getX(vi);
          const ly = position.getY(vi);
          const lz = position.getZ(vi);
          if (!Number.isFinite(lx) || !Number.isFinite(ly) || !Number.isFinite(lz)) ok = false;
          wx[c] = m[0] * lx + m[4] * ly + m[8] * lz + m[12];
          wy[c] = m[1] * lx + m[5] * ly + m[9] * lz + m[13];
          wz[c] = m[2] * lx + m[6] * ly + m[10] * lz + m[14];
          if (![wx[c], wy[c], wz[c]].every(Number.isFinite)) ok = false;
          if (normalAttr) {
            const nxv = normalAttr.getX(vi);
            const nyv = normalAttr.getY(vi);
            const nzv = normalAttr.getZ(vi);
            const l2 = nxv * nxv + nyv * nyv + nzv * nzv;
            const nl = Math.sqrt(l2);
            if (!Number.isFinite(nl) || nl < 1e-5 || Math.abs(nl - 1) > opts.normalLengthTolerance) badNormals++;
          }
        }
        total++;
        if (!ok) {
          nonFinite++;
          continue;
        }
        const ux = wx[1] - wx[0];
        const uy = wy[1] - wy[0];
        const uz = wz[1] - wz[0];
        const vx = wx[2] - wx[0];
        const vy = wy[2] - wy[0];
        const vz = wz[2] - wz[0];
        let nx = uy * vz - uz * vy;
        let ny = uz * vx - ux * vz;
        let nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz);
        const a = l * 0.5;
        if (a < 1e-9) {
          degenerate++;
          continue;
        }
        const minx = Math.min(wx[0], wx[1], wx[2]);
        const miny = Math.min(wy[0], wy[1], wy[2]);
        const minz = Math.min(wz[0], wz[1], wz[2]);
        const maxx = Math.max(wx[0], wx[1], wx[2]);
        const maxy = Math.max(wy[0], wy[1], wy[2]);
        const maxz = Math.max(wz[0], wz[1], wz[2]);
        if (minx < bx0) bx0 = minx;
        if (miny < by0) by0 = miny;
        if (minz < bz0) bz0 = minz;
        if (maxx > bx1) bx1 = maxx;
        if (maxy > by1) by1 = maxy;
        if (maxz > bz1) bz1 = maxz;
        if (a < minArea) { skipped.area++; continue; }
        if (bounds) {
          // A centroid can lie outside even when the triangle crosses the boundary.
          const dx = Math.max(0, minx - cx, cx - maxx);
          const dz = Math.max(0, minz - cz, cz - maxz);
          if (dx * dx + dz * dz > r2 || maxy < bounds.minY || miny > bounds.maxY) {
            skipped.bounds++;
            continue;
          }
        }
        nx /= l;
        ny /= l;
        nz /= l;
        pos.push(wx[0], wy[0], wz[0], wx[1], wy[1], wz[1], wx[2], wy[2], wz[2]);
        nrm.push(nx, ny, nz);
        dist.push(nx * wx[0] + ny * wy[0] + nz * wz[0]);
        area.push(a);
        box.push(minx, miny, minz, maxx, maxy, maxz);
        mesh.push(meshIndex);
      }
      meshBoxes.push(bx0, by0, bz0, bx1, by1, bz1);
      if (degenerate || nonFinite || badNormals || incompleteCorners) {
        defects.push({ name: entry.name, triangles: triCount, degenerate, nonFinite, badNormals, incompleteCorners });
      }
    }
  };
  if (typeof root.traverseVisible === "function") root.traverseVisible(visit);
  else root.traverse(visit);
  return {
    tris: {
      pos: Float64Array.from(pos),
      nrm: Float64Array.from(nrm),
      dist: Float64Array.from(dist),
      area: Float64Array.from(area),
      box: Float64Array.from(box),
      mesh: Int32Array.from(mesh),
      count: area.length
    },
    names,
    meshBox: Float64Array.from(meshBoxes),
    defects,
    noMaterial,
    skipped,
    total
  };
}
function clipArea(P, Q) {
  let out = P;
  let s = 0;
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3;
    s += Q[i * 2] * Q[j * 2 + 1] - Q[j * 2] * Q[i * 2 + 1];
  }
  const q = s < 0 ? [Q[4], Q[5], Q[2], Q[3], Q[0], Q[1]] : Q;
  for (let i = 0; i < 3; i++) {
    const ax = q[i * 2];
    const ay = q[i * 2 + 1];
    const bx = q[(i + 1) % 3 * 2];
    const by = q[(i + 1) % 3 * 2 + 1];
    const ex = bx - ax;
    const ey = by - ay;
    const inp = out;
    if (inp.length < 6) return 0;
    out = [];
    let px = inp[inp.length - 2];
    let py = inp[inp.length - 1];
    let dprev = ex * (py - ay) - ey * (px - ax);
    for (let k = 0; k < inp.length; k += 2) {
      const cxp = inp[k];
      const cyp = inp[k + 1];
      const dcur = ex * (cyp - ay) - ey * (cxp - ax);
      if (dcur >= 0) {
        if (dprev < 0) {
          const t = dprev / (dprev - dcur);
          out.push(px + (cxp - px) * t, py + (cyp - py) * t);
        }
        out.push(cxp, cyp);
      } else if (dprev >= 0) {
        const t = dprev / (dprev - dcur);
        out.push(px + (cxp - px) * t, py + (cyp - py) * t);
      }
      px = cxp;
      py = cyp;
      dprev = dcur;
    }
  }
  if (out.length < 6) return 0;
  let a = 0;
  for (let i = 0; i < out.length; i += 2) {
    const j = (i + 2) % out.length;
    a += out[i] * out[j + 1] - out[j] * out[i + 1];
  }
  return Math.abs(a) * 0.5;
}
// Each face is stored once. Query each padded box against later face IDs,
// including across median splits. No world-origin dependent plane keys.
function spatialPairs({box, count}, pad, visit) {
  if (!count) return;
  const ids = Array.from({length: count}, (_, i) => i);
  function split(list) {
    const bounds = [Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
    for (const i of list) for (let k=0;k<3;k++) {
      bounds[k] = Math.min(bounds[k], box[i*6+k]);
      bounds[k+3] = Math.max(bounds[k+3], box[i*6+k+3]);
    }
    if (list.length <= 12) return {bounds, list};
    let axis = 0;
    for (let k=1;k<3;k++) if (bounds[k+3]-bounds[k] > bounds[axis+3]-bounds[axis]) axis=k;
    const center = i => box[i*6+axis]+box[i*6+axis+3];
    list.sort((a,b)=>center(a)-center(b));
    const mid = list.length >> 1;
    return {bounds, left:split(list.slice(0,mid)), right:split(list.slice(mid))};
  }
  function query(node, i) {
    const b = node.bounds;
    for (let k=0;k<3;k++) if (box[i*6+k] > b[k+3]+pad || box[i*6+k+3]+pad < b[k]) return;
    if (node.list) {
      for (const j of node.list) if (j>i) visit(i,j);
    } else {
      query(node.left,i);
      query(node.right,i);
    }
  }
  const tree = split(ids);
  for (let i=0;i<count;i++) query(tree,i);
}

function coplanarPass(tris, names, top, opts) {
  const { nrm, box, pos, mesh } = tris;
  const angleCosine = Math.cos(opts.angleRadians);
  const {planeDistance, overlapArea} = opts;
  const hits = /* @__PURE__ */ new Map();
  const opposed = new Map();
  const folds = [];
  let foldCount = 0;
  const A = [0, 0, 0, 0, 0, 0];
  const B = [0, 0, 0, 0, 0, 0];
  const test = (i, j) => {
    if (box[i * 6 + 3] + planeDistance < box[j * 6] || box[j * 6 + 3] + planeDistance < box[i * 6] || box[i * 6 + 4] + planeDistance < box[j * 6 + 1] || box[j * 6 + 4] + planeDistance < box[i * 6 + 1] || box[i * 6 + 5] + planeDistance < box[j * 6 + 2] || box[j * 6 + 5] + planeDistance < box[i * 6 + 2]) {
      return;
    }
    const nix = nrm[i * 3];
    const niy = nrm[i * 3 + 1];
    const niz = nrm[i * 3 + 2];
    const d = nix * nrm[j * 3] + niy * nrm[j * 3 + 1] + niz * nrm[j * 3 + 2];
    if (opts.selfIntersections && mesh[i] === mesh[j] && strictCrossing(tris,i,j,opts.contactEpsilon ?? 6e-6)) {
      foldCount++;
      if (folds.length < top) folds.push({mesh:names[mesh[i]], triangles:[i,j]});
    }
    if (Math.abs(d) + 1e-14 < angleCosine) return;
    // Compare relative coordinates to avoid cancellation at distant origins.
    const delta = k => pos[j*9+k]-pos[i*9+k];
    if (Math.abs(nix*delta(0)+niy*delta(1)+niz*delta(2)) > planeDistance) return;
    let ux;
    let uy;
    let uz;
    if (Math.abs(niz) < 0.9) {
      ux = niy * 1 - niz * 0;
      uy = niz * 0 - nix * 1;
      uz = 0;
    } else {
      ux = 0;
      uy = niz;
      uz = -niy;
    }
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul;
    uy /= ul;
    uz /= ul;
    const vx = niy * uz - niz * uy;
    const vy = niz * ux - nix * uz;
    const vz = nix * uy - niy * ux;
    for (let c = 0; c < 3; c++) {
      const ix = pos[i * 9 + c * 3] - pos[i * 9];
      const iy = pos[i * 9 + c * 3 + 1] - pos[i * 9 + 1];
      const iz = pos[i * 9 + c * 3 + 2] - pos[i * 9 + 2];
      A[c * 2] = ix * ux + iy * uy + iz * uz;
      A[c * 2 + 1] = ix * vx + iy * vy + iz * vz;
      const jx = pos[j * 9 + c * 3] - pos[i * 9];
      const jy = pos[j * 9 + c * 3 + 1] - pos[i * 9 + 1];
      const jz = pos[j * 9 + c * 3 + 2] - pos[i * 9 + 2];
      B[c * 2] = jx * ux + jy * uy + jz * uz;
      B[c * 2 + 1] = jx * vx + jy * vy + jz * vz;
    }
    const ov = clipArea(A, B);
    if (ov <= 1e-14) return;
    const na = names[mesh[i]];
    const nb = names[mesh[j]];
    const key = Math.min(mesh[i],mesh[j]) + ":" + Math.max(mesh[i],mesh[j]);
    if (d < 0) {
      const pair = opposed.get(key) ?? {a:na,b:nb,areaCm2:0,pairs:0};
      pair.areaCm2 += ov * 1e4;
      pair.pairs++;
      opposed.set(key,pair);
      return;
    }
    const cur = hits.get(key);
    if (cur) {
      cur.areaCm2 += ov * 1e4;
      cur.pairs++;
    } else {
      hits.set(key, {
        a: na,
        b: nb,
        areaCm2: ov * 1e4,
        at: [
          Math.round((pos[i * 9] + pos[i * 9 + 3] + pos[i * 9 + 6]) / 3 * 100) / 100,
          Math.round((pos[i * 9 + 1] + pos[i * 9 + 4] + pos[i * 9 + 7]) / 3 * 100) / 100,
          Math.round((pos[i * 9 + 2] + pos[i * 9 + 5] + pos[i * 9 + 8]) / 3 * 100) / 100
        ],
        pairs: 1
      });
    }
  };
  spatialPairs(tris,planeDistance,test);
  const significant = map => [...map.values()].filter(h=>h.areaCm2 >= overlapArea*1e4)
    .sort((a,b)=>b.areaCm2-a.areaCm2);
  const out = significant(hits);
  const seats = significant(opposed);
  const totalCm2 = out.reduce((s,h)=>s+h.areaCm2,0);
  for (const h of out) h.areaCm2 = Math.round(h.areaCm2 * 10) / 10;
  return { hits: out.slice(0,top), count:out.length, totalCm2: Math.round(totalCm2 * 10) / 10,
    backToBack: seats.reduce((s,h)=>s+h.pairs,0), opposed:seats.slice(0,top), opposedCount:seats.length, folds, foldCount };
}

// Intersect both triangles with the line shared by their planes. Endpoints
// touching, coplanar laps and a shared hinge edge are not self-crossings.
function strictCrossing({pos,nrm}, i, j, epsilon) {
  const normal = id => Array.from(nrm.subarray(id*3,id*3+3));
  const point = (id,c) => Array.from(pos.subarray(id*9+3*c,id*9+3*c+3));
  const base = point(i,0);
  const axis = _vCross(normal(i),normal(j));
  const length = _vLen(axis);
  if (length < 1e-12) return false;
  function cut(a,b) {
    const p = [0,1,2].map(c=>point(a,c));
    const n = normal(b), o = point(b,0);
    const d = p.map(v=>_vDot(n,_vSub(v,o)));
    if (Math.min(...d)>=-epsilon || Math.max(...d)<=epsilon) return null;
    const u = p.map(v=>_vDot(axis,_vSub(v,base))/length);
    const hits = [];
    for (let k=0;k<3;k++) {
      const h = (k+1)%3;
      if (d[k]*d[h]<=0 && d[k]!==d[h]) hits.push(u[k]+(u[h]-u[k])*d[k]/(d[k]-d[h]));
    }
    return [Math.min(...hits),Math.max(...hits)];
  }
  const a = cut(i,j), b = a && cut(j,i);
  return !!b && Math.min(a[1],b[1])-Math.max(a[0],b[0]) > epsilon;
}
function segmentHitsTri(ox, oy, oz, dx, dy, dz, p, t) {
  const b = t * 9;
  const e1x = p[b + 3] - p[b];
  const e1y = p[b + 4] - p[b + 1];
  const e1z = p[b + 5] - p[b + 2];
  const e2x = p[b + 6] - p[b];
  const e2y = p[b + 7] - p[b + 1];
  const e2z = p[b + 8] - p[b + 2];
  const hx = dy * e2z - dz * e2y;
  const hy = dz * e2x - dx * e2z;
  const hz = dx * e2y - dy * e2x;
  const a = e1x * hx + e1y * hy + e1z * hz;
  if (a > -1e-12 && a < 1e-12) return false;
  const f = 1 / a;
  const sx = ox - p[b];
  const sy = oy - p[b + 1];
  const sz = oz - p[b + 2];
  const u = f * (sx * hx + sy * hy + sz * hz);
  if (u < 0 || u > 1) return false;
  const qx = sy * e1z - sz * e1y;
  const qy = sz * e1x - sx * e1z;
  const qz = sx * e1y - sy * e1x;
  const v = f * (dx * qx + dy * qy + dz * qz);
  if (v < 0 || u + v > 1) return false;
  const tt = f * (e2x * qx + e2y * qy + e2z * qz);
  return tt > 1e-9 && tt < 1 - 1e-9;
}
function edgesCross(p, a, b) {
  const base = a * 9;
  for (let e = 0; e < 3; e++) {
    const o = base + e * 3;
    const q = base + (e + 1) % 3 * 3;
    if (segmentHitsTri(p[o], p[o + 1], p[o + 2], p[q] - p[o], p[q + 1] - p[o + 1], p[q + 2] - p[o + 2], p, b)) {
      return true;
    }
  }
  return false;
}
function trisCross(tris, i, j) {
  return edgesCross(tris.pos, i, j) || edgesCross(tris.pos, j, i);
}
function clashPass(tris, names, meshBox, opts) {
  const allow = opts.clashAllow ?? [];
  const matchesPrefix = (name, prefix) => name.startsWith(prefix) || name.split("/").some((segment) => segment.startsWith(prefix));
  const allowed = (a, b) => {
    for (const [p, q] of allow) {
      if (matchesPrefix(a, p) && matchesPrefix(b, q) || matchesPrefix(a, q) && matchesPrefix(b, p)) return true;
    }
    return false;
  };
  const byMesh = /* @__PURE__ */ new Map();
  for (let i = 0; i < tris.count; i++) {
    const m = tris.mesh[i];
    const list = byMesh.get(m);
    if (list) list.push(i);
    else byMesh.set(m, [i]);
  }
  const out = [];
  spatialPairs({ box:meshBox, count:names.length }, 0, (a,b) => {
      if (!byMesh.has(a) || !byMesh.has(b)) return;
      const ab = a * 6;
      const bb = b * 6;
      const lo0 = Math.max(meshBox[ab], meshBox[bb]);
      const lo1 = Math.max(meshBox[ab + 1], meshBox[bb + 1]);
      const lo2 = Math.max(meshBox[ab + 2], meshBox[bb + 2]);
      const hi0 = Math.min(meshBox[ab + 3], meshBox[bb + 3]);
      const hi1 = Math.min(meshBox[ab + 4], meshBox[bb + 4]);
      const hi2 = Math.min(meshBox[ab + 5], meshBox[bb + 5]);
      if (hi0 <= lo0 || hi1 <= lo1 || hi2 <= lo2) return;
      if (allowed(names[a], names[b])) return;
      const ta = Math.min(meshBox[ab + 3] - meshBox[ab], meshBox[ab + 4] - meshBox[ab + 1], meshBox[ab + 5] - meshBox[ab + 2]);
      const tb = Math.min(meshBox[bb + 3] - meshBox[bb], meshBox[bb + 4] - meshBox[bb + 1], meshBox[bb + 5] - meshBox[bb + 2]);
      const lim = Math.min(opts.clashDepth, Math.max(4e-3, 0.34 * Math.min(ta, tb)));
      if (Math.min(hi0 - lo0, hi1 - lo1, hi2 - lo2) < lim) return;
      const cell = opts.clashCellSize;
      const maxCells = opts.maxCellsPerTriangle;
      const hash = /* @__PURE__ */ new Map();
      const inShared = (i) => tris.box[i * 6 + 3] >= lo0 && tris.box[i * 6] <= hi0 && tris.box[i * 6 + 4] >= lo1 && tris.box[i * 6 + 1] <= hi1 && tris.box[i * 6 + 5] >= lo2 && tris.box[i * 6 + 2] <= hi2;
      const key = (ix, iy, iz) => `${ix},${iy},${iz}`;
      const candidatesA = [];
      const oversizedA = [];
      let inserted = 0;
      for (const i of byMesh.get(a)) {
        if (!inShared(i)) continue;
        candidatesA.push(i);
        const x0 = Math.floor(Math.max(tris.box[i * 6], lo0) / cell);
        const y0 = Math.floor(Math.max(tris.box[i * 6 + 1], lo1) / cell);
        const z0 = Math.floor(Math.max(tris.box[i * 6 + 2], lo2) / cell);
        const x1 = Math.floor(Math.min(tris.box[i * 6 + 3], hi0) / cell);
        const y1 = Math.floor(Math.min(tris.box[i * 6 + 4], hi1) / cell);
        const z1 = Math.floor(Math.min(tris.box[i * 6 + 5], hi2) / cell);
        if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > maxCells) {
          oversizedA.push(i);
          continue;
        }
        for (let ix = x0; ix <= x1; ix++) {
          for (let iy = y0; iy <= y1; iy++) {
            for (let iz = z0; iz <= z1; iz++) {
              const k = key(ix, iy, iz);
              const l = hash.get(k);
              if (l) l.push(i);
              else hash.set(k, [i]);
              inserted++;
            }
          }
        }
      }
      if (inserted === 0 && oversizedA.length === 0) return;
      let crossings = 0;
      const probed = /* @__PURE__ */ new Set();
      const probe = (i, j) => {
        if (probed.has(i)) return false;
        probed.add(i);
        if (opts.strictContact ? !strictCrossing(tris,i,j,opts.contactEpsilon ?? 6e-6) : !trisCross(tris,i,j)) return false;
        crossings++;
        return crossings >= Math.max(513,opts.minimumClashCrossings);
      };
      outer: for (const j of byMesh.get(b)) {
        if (!inShared(j)) continue;
        const x0 = Math.floor(Math.max(tris.box[j * 6], lo0) / cell);
        const y0 = Math.floor(Math.max(tris.box[j * 6 + 1], lo1) / cell);
        const z0 = Math.floor(Math.max(tris.box[j * 6 + 2], lo2) / cell);
        const x1 = Math.floor(Math.min(tris.box[j * 6 + 3], hi0) / cell);
        const y1 = Math.floor(Math.min(tris.box[j * 6 + 4], hi1) / cell);
        const z1 = Math.floor(Math.min(tris.box[j * 6 + 5], hi2) / cell);
        const cells = (x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1);
        probed.clear();
        if (cells > maxCells) {
          for (const i of candidatesA) if (probe(i, j)) break outer;
          continue;
        }
        for (const i of oversizedA) if (probe(i, j)) break outer;
        for (let ix = x0; ix <= x1; ix++) {
          for (let iy = y0; iy <= y1; iy++) {
            for (let iz = z0; iz <= z1; iz++) {
              const l = hash.get(key(ix, iy, iz));
              if (!l) continue;
              for (const i of l) {
                if (probe(i, j)) break outer;
              }
            }
          }
        }
      }
      if (crossings >= opts.minimumClashCrossings) out.push({ a: names[a], b: names[b], crossings, capped:crossings >= Math.max(513,opts.minimumClashCrossings) });
  });
  return out.sort((p, q) => q.crossings - p.crossings);
}
function auditGeometry(root, opts = {}) {
  const settings = { ...GEOMETRY_AUDIT_DEFAULTS, ...opts };
  for (const key of ["planeDistance", "overlapArea", "planeCellNormal", "planeCellDistance", "clashCellSize", "maxCellsPerTriangle", "normalLengthTolerance"]) {
    if (!Number.isFinite(settings[key]) || settings[key] <= 0) throw new RangeError(`geometry audit option ${key} must be finite and greater than zero`);
  }
  if (!Number.isFinite(settings.angleRadians) || settings.angleRadians < 0 || settings.angleRadians > Math.PI) throw new RangeError("geometry audit option angleRadians must be between zero and pi");
  if (!Number.isFinite(settings.clashDepth) || settings.clashDepth < 0) throw new RangeError("geometry audit option clashDepth must be finite and non-negative");
  // Legacy plane-cell sizes are accepted but no longer constrain the bounds tree.
  if (!Number.isInteger(settings.maxCellsPerTriangle)) throw new RangeError("geometry audit option maxCellsPerTriangle must be a positive integer");
  if (!Number.isInteger(settings.minimumClashCrossings) || settings.minimumClashCrossings < 1) throw new RangeError("geometry audit option minimumClashCrossings must be a positive integer");
  if (!(settings.maxTriangles === Infinity || Number.isInteger(settings.maxTriangles) && settings.maxTriangles >= 0)) throw new RangeError("geometry audit option maxTriangles must be a non-negative integer or Infinity");
  if (settings.top !== undefined && (!Number.isInteger(settings.top) || settings.top < 0)) throw new RangeError("geometry audit option top must be a non-negative integer");
  if (settings.minArea !== undefined && (!Number.isFinite(settings.minArea) || settings.minArea <= 0)) throw new RangeError("geometry audit option minArea must be finite and greater than zero");
  if (settings.clashAllow !== undefined && (!Array.isArray(settings.clashAllow) || settings.clashAllow.some((pair) => !Array.isArray(pair) || pair.length !== 2 || pair.some((prefix) => typeof prefix !== "string" || prefix.length === 0)))) throw new TypeError("geometry audit option clashAllow must contain pairs of non-empty string prefixes");
  if (settings.contactEpsilon !== undefined && !(Number.isFinite(settings.contactEpsilon) && settings.contactEpsilon >= 0)) throw new RangeError("invalid contactEpsilon");
  if (settings.bounds && (![settings.bounds.centerX ?? 0,settings.bounds.centerZ ?? 0,settings.bounds.radius,settings.bounds.minY,settings.bounds.maxY].every(Number.isFinite) || settings.bounds.radius < 0 || settings.bounds.minY > settings.bounds.maxY)) throw new RangeError("invalid bounds");
  const t0 = performance.now();
  const top = settings.top ?? 25;
  const collected = collect(root, settings);
  const tris = collected.tris;
  let truncated = false;
  const cap = settings.maxTriangles;
  if (tris.count > cap) {
    truncated = true;
    tris.count = cap;
  }
  const co = coplanarPass(tris, collected.names, top, settings);
  const clash = settings.clash === false ? [] : clashPass(tris, collected.names, collected.meshBox, settings);
  const counts = {zfight:co.count, defects:collected.defects.length, noMaterial:collected.noMaterial.length,
    clash:clash.length, selfIntersections:co.foldCount};
  const incomplete = truncated || !tris.count || settings.clash === false || Object.values(collected.skipped).some(Boolean);
  return {
    counts,
    status: Object.values(counts).some(Boolean) ? "fail" : incomplete ? "incomplete" : "pass",
    coverage: {skipped:collected.skipped, clash:settings.clash !== false, bounded:!!settings.bounds,
      selfIntersections:!!settings.selfIntersections, cappedCrossings:clash.filter(h=>h.capped).length,
      displayLimited:Object.values(counts).some(n=>n>top) || co.opposedCount>top},
    selfIntersections:co.folds,
    opposed:co.opposed,
    opposedCount:co.opposedCount,
    ms: Math.round(performance.now() - t0),
    meshes: collected.names.length,
    triangles: collected.total,
    compared: tris.count,
    truncated,
    zfight: co.hits,
    zfightTotalCm2: co.totalCm2,
    backToBack: co.backToBack,
    defects: collected.defects.sort((a, b) => b.degenerate + b.nonFinite + b.badNormals + b.incompleteCorners - (a.degenerate + a.nonFinite + a.badNormals + a.incompleteCorners)).slice(0, top),
    noMaterial: collected.noMaterial.slice(0, top),
    clash: clash.slice(0, top)
  };
}
function logAuditReport(report) {
  const head = `GEOMETRY AUDIT  ${report.meshes} meshes / ${report.triangles} tris (${report.compared} compared${report.truncated ? ", TRUNCATED" : ""})  ${report.ms} ms`;
  console.log(head, report.status, report.coverage);
  console.log(
    `  zfight ${report.counts.zfight} pairs / ${report.zfightTotalCm2} cm\xB2   back-to-back ${report.backToBack} (informational)   defects ${report.counts.defects}   nomat ${report.counts.noMaterial}   clash ${report.counts.clash}   self-crossings ${report.counts.selfIntersections}`
  );
  if (report.selfIntersections.length) console.table(report.selfIntersections);
  if (report.zfight.length) console.table(report.zfight);
  if (report.defects.length) console.table(report.defects);
  if (report.clash.length) console.table(report.clash);
  if (report.noMaterial.length) console.log("  no material:", report.noMaterial);
  return report;
}

// ---------------------------------------------------------------- faceting, support-chain, and group-clearance audits
const _vSub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const _vDot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const _vCross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const _vLen = (a) => Math.hypot(a[0], a[1], a[2]);
const _tpMat = (m, x, y, z) => [
  m[0] * x + m[4] * y + m[8] * z + m[12],
  m[1] * x + m[5] * y + m[9] * z + m[13],
  m[2] * x + m[6] * y + m[10] * z + m[14],
];

function _closestOnTri(p, a, b, c) {
  const ab = _vSub(b, a), ac = _vSub(c, a), ap = _vSub(p, a);
  const d1 = _vDot(ab, ap), d2 = _vDot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = _vSub(p, b), d3 = _vDot(ab, bp), d4 = _vDot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return [a[0] + ab[0] * v, a[1] + ab[1] * v, a[2] + ab[2] * v];
  }
  const cp = _vSub(p, c), d5 = _vDot(ab, cp), d6 = _vDot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return [a[0] + ac[0] * w, a[1] + ac[1] * w, a[2] + ac[2] * w];
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return [b[0] + (c[0] - b[0]) * w, b[1] + (c[1] - b[1]) * w, b[2] + (c[2] - b[2]) * w];
  }
  const den = 1 / (va + vb + vc), v = vb * den, w = vc * den;
  return [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w];
}

function packed(attr) {
  if (!attr) return null;
  if (!attr.isInterleavedBufferAttribute && !attr.normalized) return attr.array;
  const data = new Float64Array(attr.count*attr.itemSize);
  for (let i=0;i<attr.count;i++) for (let k=0;k<attr.itemSize;k++) data[i*attr.itemSize+k]=attr.getComponent(i,k);
  return data;
}
function _collectObjectEntries(root, opts = {}) {
  const entries = [];
  const skipped = { meshes: 0, instances: 0 };
  if (root.updateWorldMatrix) root.updateWorldMatrix(true,true);
  else root.updateMatrixWorld?.(true);
  const visit = (o) => {
    if (!o.visible) return;
    if (o.isMesh === true) {
      const start = entries.length;
      const name = qualifiedName(o);
      if (!o.isBatchedMesh && !o.userData?.auditSkip && !opts.skip?.(o, name) && (!o.isInstancedMesh || opts.includeInstanced)) {
        const g = o.geometry;
        const pos = g?.getAttribute?.("position");
        if (pos && pos.count > 0) {
          const idx = g.getIndex?.() ? g.getIndex().array : null;
          const nrm = packed(g.getAttribute("normal"));
          const part = packed(g.getAttribute("part"));
          const positions = packed(pos);
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          const flatShading = mats.some((mat) => !!mat?.flatShading);
          const group = o.userData?.auditGroup || "solid";
          const ground = !!o.userData?.ground;
          const faceted = !!o.userData?.faceted || group === "faceted";
          const instanced = o.isInstancedMesh === true && opts.includeInstanced !== false;
          for (const wt of worldTransforms(o, name, instanced)) {
            entries.push({
              name: wt.name,
              position: positions,
              index: idx,
              normal: nrm,
              part,
              partNames: o.parent?.userData?.parts,
              matrix: wt.matrix,
              group,
              ground,
              faceted,
              flatShading,
            });
          }
        }
      }
      const added = entries.length - start;
      if (o.isInstancedMesh) skipped.instances += Math.max(0, o.count - added);
      else if (!added) skipped.meshes++;
    }
    if (o.children) for (const child of o.children) visit(child);
  };
  visit(root);
  return { entries, skipped };
}

function auditFaceting(root, { maxDeg = 50, minDeg = 1, minEdges = 6, includeInstanced = false, skip } = {}) {
  const { entries, skipped } = _collectObjectEntries(root, { includeInstanced, skip });
  const hits = [];
  const cosSameN = Math.cos((0.5 * Math.PI) / 180);
  let meshesChecked = 0;
  for (const m of entries) {
    if (m.faceted || (!m.flatShading && (!m.normal || m.normal.length !== m.position.length))) {
      skipped.meshes++;
      continue;
    }
    meshesChecked++;
    if (m.flatShading) {
      hits.push({
        mesh: m.name,
        facetEdges: null,
        hint: "material.flatShading is enabled: every face renders flat regardless of normals",
      });
      continue;
    }
    const P = m.position, N = m.normal;
    const countVerts = P.length / 3;
    const I = m.index || Array.from({ length: countVerts }, (_, i) => i);
    const wid = new Map();
    const weld = (i) => {
      const k =
        (m.part ? `${m.part[i]}#` : "") +
        `${Math.round(P[i * 3] * 1e4)},${Math.round(P[i * 3 + 1] * 1e4)},${Math.round(P[i * 3 + 2] * 1e4)}`;
      if (!wid.has(k)) wid.set(k, wid.size);
      return wid.get(k);
    };
    const edges = new Map();
    const faceN = [];
    for (let t = 0; t + 2 < I.length; t += 3) {
      const v = [I[t], I[t + 1], I[t + 2]];
      const p = v.map((i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
      const n = _vCross(_vSub(p[1], p[0]), _vSub(p[2], p[0]));
      const l = _vLen(n);
      if (l < 1e-12) {
        faceN.push(null);
        continue;
      }
      faceN.push([n[0] / l, n[1] / l, n[2] / l]);
      for (let e = 0; e < 3; e++) {
        const a = v[e], b = v[(e + 1) % 3], wa = weld(a), wb = weld(b);
        const k = wa < wb ? `${wa}:${wb}` : `${wb}:${wa}`;
        if (!edges.has(k)) edges.set(k, []);
        edges.get(k).push({ t: t / 3, a, b, wa });
      }
    }
    const sameN = (i, j) =>
      i === j ||
      N[i * 3] * N[j * 3] + N[i * 3 + 1] * N[j * 3 + 1] + N[i * 3 + 2] * N[j * 3 + 2] > cosSameN;
    let facetEdges = 0;
    let edgeLength = 0;
    let at = null;
    for (const list of edges.values()) {
      if (list.length !== 2) continue;
      const [e1, e2] = list;
      const f1 = faceN[e1.t], f2 = faceN[e2.t];
      if (!f1 || !f2) continue;
      const deg = (Math.acos(Math.max(-1, Math.min(1, _vDot(f1, f2)))) * 180) / Math.PI;
      if (deg < minDeg || deg > maxDeg) continue;
      const a2 = e2.wa === e1.wa ? e2.a : e2.b;
      const b2 = e2.wa === e1.wa ? e2.b : e2.a;
      if (sameN(e1.a, a2) && sameN(e1.b, b2)) continue;
      facetEdges++;
      const pa = [P[e1.a * 3], P[e1.a * 3 + 1], P[e1.a * 3 + 2]];
      const pb = [P[e1.b * 3], P[e1.b * 3 + 1], P[e1.b * 3 + 2]];
      edgeLength += _vLen(_vSub(pa, pb));
      if (!at) at = [+(pa[0] + pb[0]) / 2, +(pa[1] + pb[1]) / 2, +(pa[2] + pb[2]) / 2].map((x) => +x.toFixed(3));
    }
    const shared = m.index ? new Set(I).size < I.length : false;
    if (facetEdges >= minEdges) {
      hits.push({
        mesh: m.name,
        facetEdges,
        facetEdgeLength: +edgeLength.toFixed(2),
        at,
        sharedVertices: shared,
        hint: shared
          ? "crease angle below facet angle (360/sides), or smoothing split by construction"
          : "unshared vertices or split corner normals below facet angle",
      });
    }
  }
  hits.sort((a, b) => (b.facetEdges ?? 1e9) - (a.facetEdges ?? 1e9));
  return { hits, summary: { skipped, meshesChecked, meshesWithFacets: hits.length } };
}

function _prepareComponents(entries) {
  const tris = [];
  const comps = [];
  entries.forEach((m, mi) => {
    const P = m.position;
    const nv = P.length / 3;
    const I = m.index || Array.from({ length: nv }, (_, i) => i);
    const W = new Array(nv);
    for (let i = 0; i < nv; i++) W[i] = _tpMat(m.matrix, P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    const wid = new Map();
    const weld = W.map((p, i) => {
      const k = (m.part ? `${m.part[i]}#` : "") + `${Math.round(p[0] * 1e4)},${Math.round(p[1] * 1e4)},${Math.round(p[2] * 1e4)}`;
      if (!wid.has(k)) wid.set(k, wid.size);
      return wid.get(k);
    });
    const parent = Array.from({ length: wid.size }, (_, i) => i);
    const find = (x) => {
      while (parent[x] !== x) x = parent[x] = parent[parent[x]];
      return x;
    };
    for (let t = 0; t + 2 < I.length; t += 3) {
      const a = find(weld[I[t]]), b = find(weld[I[t + 1]]), c = find(weld[I[t + 2]]);
      parent[a] = b;
      parent[find(c)] = b;
    }
    const compOf = new Map();
    const flip = reflected(m.matrix);
    for (let t = 0; t + 2 < I.length; t += 3) {
      const ia = I[t], ib = I[t + (flip ? 2 : 1)], ic = I[t + (flip ? 1 : 2)];
      const a = W[ia], b = W[ib], c = W[ic];
      const nRaw = _vCross(_vSub(b, a), _vSub(c, a));
      const A2 = _vLen(nRaw);
      if (A2 < 1e-12) continue;
      const rootId = find(weld[I[t]]);
      if (!compOf.has(rootId)) {
        const id = comps.length;
        compOf.set(rootId, id);
        const partId = m.part?.[ia];
        const partName = m.partNames?.[partId]?.name;
        comps.push({ id, mesh: mi, name: m.name, partName, partId, group: m.group, ground: m.ground, tris: [] });
      }
      const comp = compOf.get(rootId);
      const tri = { a, b, c, comp, w: [weld[ia], weld[ib], weld[ic]] };
      tris.push(tri);
      comps[comp].tris.push(tri);
    }
  });
  for (const c of comps) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity], verts = [];
    for (const t of c.tris) {
      for (const p of [t.a, t.b, t.c]) {
        for (let k = 0; k < 3; k++) {
          if (p[k] < min[k]) min[k] = p[k];
          if (p[k] > max[k]) max[k] = p[k];
        }
        verts.push(p);
      }
    }
    c.min = min;
    c.max = max;
    c.verts = verts;
  }
  return { tris, comps };
}

function _buildTriGrid(tris, cell) {
  const g = new Map(), large = [];
  const k = (i, j, l) => `${i},${j},${l}`;
  tris.forEach((t, ti) => {
    const lo = [0, 1, 2].map((d) => Math.floor(Math.min(t.a[d], t.b[d], t.c[d]) / cell));
    const hi = [0, 1, 2].map((d) => Math.floor(Math.max(t.a[d], t.b[d], t.c[d]) / cell));
    // A broad terrain tile can cover millions of fine cells.
    if (hi.reduce((n, v, k) => n * (v - lo[k] + 1), 1) > 4096) {
      large.push(ti);
      return;
    }
    for (let i = lo[0]; i <= hi[0]; i++) {
      for (let j = lo[1]; j <= hi[1]; j++) {
        for (let l = lo[2]; l <= hi[2]; l++) {
          const kk = k(i, j, l);
          if (!g.has(kk)) g.set(kk, []);
          g.get(kk).push(ti);
        }
      }
    }
  });
  return {
    near(p, r) {
      const s = new Set(large);
      const lo = p.map((v) => Math.floor((v - r) / cell));
      const hi = p.map((v) => Math.floor((v + r) / cell));
      for (let i = lo[0]; i <= hi[0]; i++) {
        for (let j = lo[1]; j <= hi[1]; j++) {
          for (let l = lo[2]; l <= hi[2]; l++) {
            for (const ti of g.get(k(i, j, l)) || []) s.add(ti);
          }
        }
      }
      return s;
    },
  };
}

function _isClosedComponent(c) {
  const E = new Map();
  for (const t of c.tris) {
    for (const [x, y] of [[t.w[0], t.w[1]], [t.w[1], t.w[2]], [t.w[2], t.w[0]]]) {
      const k = `${x}>${y}`;
      E.set(k, (E.get(k) || 0) + 1);
    }
  }
  for (const [k, n] of E) {
    if (n > 1) return false;
    const [x, y] = k.split(">");
    if ((E.get(`${y}>${x}`) || 0) === 0) return false;
  }
  return c.tris.length >= 4;
}

function _sampleCompPoints(c, step, cap) {
  if (c._samples && c._step === step) return c._samples;
  // Sample a virtual stream so fine spacing never allocates millions of
  // discarded points before applying the caller's cap.
  const ranges = [];
  let size=0;
  for (const tri of c.tris) {
    const {a,b,c}=tri;
    for (const [p,q] of [[a,b],[b,c],[c,a]]) {
      const n=Math.max(1,Math.ceil(_vLen(_vSub(p,q))/step));
      ranges.push({p,q,start:size,n});
      size+=n;
    }
    const center=a.map((v,k)=>(v+b[k]+c[k])/3);
    ranges.push({p:center,q:center,start:size++,n:1});
  }
  if (!Number.isSafeInteger(size)) throw new RangeError("sampling step too small");
  const count=Math.min(size,cap);
  let index=0;
  c._samples=Array.from({length:count},(_,i)=>{
    const at=Math.floor(i*size/count);
    while (ranges[index+1]?.start<=at) index++;
    const {p,q,start,n}=ranges[index];
    return p.map((v,k)=>v+(q[k]-v)*(at-start)/n);
  });
  c._capped=size>cap;
  c._step = step;
  return c._samples;
}

// Build only for components queried as solids. The same tree serves parity
// and closest-surface queries, even for long, thin or oblique components.
function triangleTree(faces) {
  const min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity];
  for (const {a,b,c} of faces) for (let k=0;k<3;k++) {
    min[k]=Math.min(min[k],a[k],b[k],c[k]);
    max[k]=Math.max(max[k],a[k],b[k],c[k]);
  }
  if (faces.length<=12) return {min,max,faces};
  let axis=0;
  for (let k=1;k<3;k++) if (max[k]-min[k]>max[axis]-min[axis]) axis=k;
  const center=t=>t.a[axis]+t.b[axis]+t.c[axis];
  const sorted=faces.slice().sort((a,b)=>center(a)-center(b)), mid=faces.length>>1;
  return {min,max,left:triangleTree(sorted.slice(0,mid)),right:triangleTree(sorted.slice(mid))};
}
const directions = [[1,.43828193,-.1172879],[-.3021781,.36997,1],[.617441,1,-.3243891]];
function _pointInSolid(p,c) {
  const tree = c.tree ??= triangleTree(c.tris);
  return directions.every(dir=>{
    function crossings(node) {
      let near=0, far=Infinity;
      for (let i=0;i<3;i++) {
        const x=(node.min[i]-p[i])/dir[i], y=(node.max[i]-p[i])/dir[i];
        near=Math.max(near,Math.min(x,y));
        far=Math.min(far,Math.max(x,y));
        if (near>far) return 0;
      }
      if (!node.faces) return crossings(node.left)+crossings(node.right);
      let count=0;
      for (const {a,b,c} of node.faces) {
        const e1=_vSub(b,a), e2=_vSub(c,a), h=_vCross(dir,e2), det=_vDot(e1,h);
        if (Math.abs(det)<1e-14) continue;
        const s=_vSub(p,a), u=_vDot(s,h)/det;
        if (u<0 || u>1) continue;
        const q=_vCross(s,e1), v=_vDot(dir,q)/det;
        if (v>=0 && u+v<=1 && _vDot(e2,q)/det>0) count++;
      }
      return count;
    }
    return crossings(tree)%2===1;
  });
}
function _nearestSurfaceDist(p,c) {
  let best=Infinity;
  function visit(node) {
    for (let i=0;i<3;i++) if (p[i]+best<=node.min[i] || p[i]-best>=node.max[i]) return;
    if (!node.faces) { visit(node.left); visit(node.right); return; }
    for (const t of node.faces) best=Math.min(best,_vLen(_vSub(p,_closestOnTri(p,t.a,t.b,t.c))));
  }
  visit(c.tree ??= triangleTree(c.tris));
  return best;
}

function _overlapComponentPairs(comps, pad, fn) {
  const order = [...comps].sort((a, b) => a.min[0] - b.min[0]);
  for (let i = 0; i < order.length; i++) {
    const A = order[i];
    for (let j = i + 1; j < order.length && order[j].min[0] <= A.max[0] + pad; j++) {
      const B = order[j];
      if (A.min[1] - pad <= B.max[1] && B.min[1] - pad <= A.max[1] && A.min[2] - pad <= B.max[2] && B.min[2] - pad <= A.max[2]) {
        fn(A, B);
      }
    }
  }
}

function auditSupport(root, { contactTol = 0.02, groundHeight = null, groundTol = 0.02, includeInstanced = false, skip } = {}) {
  const { entries, skipped } = _collectObjectEntries(root, { includeInstanced, skip });
  const { tris, comps } = _prepareComponents(entries);
  if (![contactTol,groundTol].every(v=>Number.isFinite(v)&&v>=0)) throw new RangeError("invalid support tolerance");
  const grid = _buildTriGrid(tris, Math.max(contactTol * 20, 0.25));
  const grounded = new Array(comps.length).fill(false);
  const adj = comps.map(() => new Set());
  for (const c of comps) {
    if (c.ground) {
      grounded[c.id] = true;
      continue;
    }
    if (groundHeight) {
      for (const v of c.verts) {
        if (v[1] <= groundHeight(v[0], v[2]) + groundTol) {
          grounded[c.id] = true;
          break;
        }
      }
    }
    const step = Math.max(1, Math.floor(c.verts.length / 4000));
    for (let i = 0; i < c.verts.length; i += step) {
      const v = c.verts[i];
      for (const ti of grid.near(v, contactTol)) {
        const t = tris[ti];
        if (t.comp === c.id || adj[c.id].has(t.comp)) continue;
        if (_vLen(_vSub(v, _closestOnTri(v, t.a, t.b, t.c))) <= contactTol) {
          adj[c.id].add(t.comp);
          adj[t.comp].add(c.id);
        }
      }
    }
  }
  const closed = comps.map((c) => _isClosedComponent(c));
  _overlapComponentPairs(comps, contactTol, (A, B) => {
    if (adj[A.id].has(B.id)) return;
    const inB = closed[B.id] && _sampleCompPoints(A, 0.05, 3000).some((v) => B.min.every((m, k) => v[k] >= m && v[k] <= B.max[k]) && _pointInSolid(v, B));
    const inA = !inB && closed[A.id] && _sampleCompPoints(B, 0.05, 3000).some((v) => A.min.every((m, k) => v[k] >= m && v[k] <= A.max[k]) && _pointInSolid(v, A));
    if (inB || inA) {
      adj[A.id].add(B.id);
      adj[B.id].add(A.id);
    }
  });
  const q = comps.filter((c) => grounded[c.id]).map((c) => c.id);
  const reach = new Set(q);
  while (q.length) {
    const x = q.pop();
    for (const y of adj[x]) {
      if (!reach.has(y)) {
        reach.add(y);
        q.push(y);
      }
    }
  }
  const hits = comps
    .filter((c) => !reach.has(c.id))
    .map((c) => ({
      mesh: c.name,
      group: c.group,
      at: c.min.map((v, k) => +((v + c.max[k]) / 2).toFixed(3)),
      size: c.max.map((v, k) => +(v - c.min[k]).toFixed(3)),
      lowestY: +c.min[1].toFixed(3),
    }));
  return { hits, summary: { skipped, sampled:true, components: comps.length, unsupported: hits.length } };
}

function auditGroupClearance(root, { seat = 0.01, between = null, sampleStep = 0.05, maxPointsPerComp = 6000, includeInstanced = false, skip } = {}) {
  if (!(sampleStep>0 && Number.isFinite(sampleStep) && Number.isInteger(maxPointsPerComp) && maxPointsPerComp>0 && Number.isFinite(seat) && seat>=0)) throw new RangeError("invalid clearance sampling");
  const { entries, skipped } = _collectObjectEntries(root, { includeInstanced, skip });
  const { comps } = _prepareComponents(entries);
  const closed = comps.map((c) => _isClosedComponent(c));
  const rawHits = [];
  const test = (A, B) => {
    if (!closed[B.id]) return;
    if (between && !(A.group === between[0] && B.group === between[1])) return;
    let depth = 0, worst = null, inside = 0;
    for (const v of _sampleCompPoints(A, sampleStep, maxPointsPerComp)) {
      if (!B.min.every((m, k) => v[k] >= m && v[k] <= B.max[k])) continue;
      if (!_pointInSolid(v, B)) continue;
      inside++;
      const d = _nearestSurfaceDist(v, B);
      if (d > depth) {
        depth = d;
        worst = v;
      }
    }
    if (depth > seat) {
      rawHits.push({
        meshes: [A.name, B.name],
        ids: [A.id, B.id],
        groups: [A.group, B.group],
        depth: +depth.toFixed(4),
        insidePoints: inside,
        at: worst.map((x) => +x.toFixed(3)),
      });
    }
  };
  _overlapComponentPairs(comps, 0, (A, B) => {
    test(A, B);
    test(B, A);
  });
  const best = new Map();
  for (const h of rawHits) {
    const k = `${Math.min(...h.ids)}:${Math.max(...h.ids)}`;
    if (!best.has(k) || best.get(k).depth < h.depth) best.set(k, h);
  }
  const hits = [...best.values()].map(({ ids, ...h }) => h).sort((a, b) => b.depth - a.depth);
  return { hits, summary: { skipped, sampled:true, capped:comps.filter(c=>c._capped).length, open:closed.filter(v=>!v).length, pairs: hits.length, worstDepth: hits[0]?.depth || 0 } };
}

// Horizontal bearing patches against upward-facing support triangles.
// Positions and tolerances in world metres. Restrict each role to the
// actual mating surfaces. Overlapping receiver skins double count area.
function auditBearings(root, {feet, supports, tolerance=.0001, minimumFraction=.95,
                              flatness=.000005, ...options}={}) {
  if (typeof feet!=="function" || typeof supports!=="function" ||
      ![tolerance,flatness,minimumFraction].every(v=>Number.isFinite(v)&&v>=0) || minimumFraction>1)
    throw new TypeError("select feet and supports and use valid tolerances");
  const {entries,skipped}=_collectObjectEntries(root,options);
  const {comps}=_prepareComponents(entries);
  const cross=(a,b,p)=>(b[0]-a[0])*(p[2]-a[2])-(b[2]-a[2])*(p[0]-a[0]);
  const area=poly=>{
    let sum=0;
    for (let i=2;i<poly.length;i++) sum+=cross(poly[0],poly[i-1],poly[i]);
    return Math.abs(sum)*.5;
  };
  function clip(poly,depth) {
    const out=[];
    let a=poly.at(-1);
    for (const b of poly) {
      const da=depth(a), db=depth(b);
      if ((da<0)!==(db<0)) out.push(a.map((x,k)=>x+(b[k]-x)*da/(da-db)));
      if (db>=0) out.push(b);
      a=b;
    }
    return out;
  }
  const tops=[], patches=[];
  for (const comp of comps) {
    const groups=new Map(), byVertex=new Map();
    for (const t of comp.tris) {
      const face=[t.a,t.b,t.c];
      const s=cross(...face);
      if (s < -1e-12 && supports(comp.name,face)) tops.push({face,name:comp.name,id:comp.id,s});
      if (s<=1e-12 || !feet(comp.name,face)) continue;
      const ys=face.map(p=>p[1]);
      if (Math.max(...ys)-Math.min(...ys)>flatness) continue;
      const joined=new Set(t.w.map(v=>byVertex.get(v)).filter(Boolean));
      const key=joined.values().next().value ?? {faces:[],vertices:new Set()};
      for (const other of joined) if (other!==key) {
        key.faces.push(...other.faces);
        for (const v of other.vertices) {key.vertices.add(v);byVertex.set(v,key);}
        groups.delete(other);
      }
      key.faces.push(face);
      for (const v of t.w) {key.vertices.add(v);byVertex.set(v,key);}
      groups.set(key,key.faces);
    }
    for (const faces of groups.values()) patches.push({comp,faces});
  }
  const bearings=patches.map(({comp,faces})=>{
    let total=0,contact=0,penetration=0,nearestGap=Infinity;
    const receivers=new Set();
    for (const foot of faces) {
      total+=area(foot);
      for (const {face,name,id,s} of tops) {
        if (comp.id===id) continue;
        const [a,b,c]=face;
        let poly=foot;
        for (let i=0;i<3 && poly.length;i++) poly=clip(poly,p=>-cross(face[i],face[(i+1)%3],p));
        if (area(poly)<1e-14) continue;
        const gap=p=>p[1]-a[1]-((b[1]-a[1])*cross(c,a,p)+(c[1]-a[1])*cross(a,b,p))/s;
        const depth=poly.map(gap);
        if (Math.min(...depth)>tolerance) nearestGap=Math.min(nearestGap,...depth);
        if (Math.min(...depth)<-tolerance) penetration+=area(clip(poly,p=>-tolerance-gap(p)));
        const touching=area(clip(clip(poly,p=>gap(p)+tolerance),p=>tolerance-gap(p)));
        if (touching>0) {contact+=touching;receivers.add(name);}
      }
    }
    return {mesh:comp.name,partId:comp.partId,partName:comp.partName,at:faces[0][0],area:total,contact,penetration,
      nearestGap:Number.isFinite(nearestGap)?nearestGap:null,supports:[...receivers],
      ok:contact>=minimumFraction*total && contact<=total*(1+1e-6) && penetration<=1e-12};
  });
  const hits=bearings.filter(b=>!b.ok);
  const incomplete = !bearings.length || skipped.meshes > 0 || skipped.instances > 0;
  return {bearings,hits,skipped,status:hits.length?"fail":incomplete?"incomplete":"pass"};
}

export {
  auditBearings,
  GEOMETRY_AUDIT_DEFAULTS,
  auditFaceting,
  auditGeometry,
  auditGroupClearance,
  auditSupport,
  logAuditReport
};
