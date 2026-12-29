/**
 * Build one mesh per named part for quality gates, then merge by material slot
 * only after those gates pass. Part identity is intentionally retained in the
 * audit hierarchy. Set retainParts for dense per-vertex IDs in the draw meshes.
 */
import { Group, Mesh } from "three";
import { buildGroup, cleanMesh, toGeometry } from "./procedural-mesh.js";

function normalizePart(part, index) {
  if (!part?.meshData) throw new TypeError(`assembly part ${index} needs meshData`);
  if (!Array.isArray(part.meshData.verts) || !Array.isArray(part.meshData.faces)) throw new TypeError(`assembly part ${index} meshData needs verts and faces arrays`);
  if (!part.name) throw new TypeError(`assembly part ${index} needs a stable name`);
  if (!part.slot) throw new TypeError(`assembly part ${part.name} needs a material slot`);
  return part;
}

function preparedMeshData(part, clean) {
  const source = part.meshData;
  const meshData = typeof source.clone === "function" ? source.clone() : {
    ...source,
    verts: source.verts.map((vertex) => [...vertex]),
    faces: source.faces.map((face) => [...face]),
    uvs: source.uvs ? source.uvs.map((face) => face ? face.map((uv) => [...uv]) : null) : null,
    colors: source.colors ? source.colors.map((color) => [...color]) : null,
    shading: source.shading ? { ...source.shading } : { mode: "flat" },
    faceMat: source.faceMat ? [...source.faceMat] : null,
    provenance: null
  };
  return clean ? cleanMesh(meshData) : meshData;
}

export function buildNamedAuditGroup(parts, materials, options = {}) {
  const group = new Group();
  group.name = options.name ?? "geometry-audit-parts";
  const clean = options.clean !== false;
  const normalized = parts.map(normalizePart);
  const names = new Set();
  for (const part of normalized) {
    if (names.has(part.name)) throw new Error(`duplicate assembly part name "${part.name}"`);
    names.add(part.name);
  }
  normalized.forEach((part) => {
    const material = materials[part.slot];
    if (!material) throw new Error(`no material bound for slot "${part.slot}"`);
    const geometry = toGeometry(preparedMeshData(part, clean), options.uvScale ?? 1);
    const mesh = new Mesh(geometry, material);
    mesh.name = part.name;
    mesh.castShadow = part.castShadow ?? options.castShadow ?? true;
    mesh.receiveShadow = part.receiveShadow ?? options.receiveShadow ?? true;
    mesh.userData.geometryPart = {
      slot: part.slot,
      contract: part.contract ?? null,
    };
    group.add(mesh);
  });
  return group;
}

export function buildMergedAssembly(parts, materials, options = {}) {
  const slots = Object.create(null);
  const names = new Set(), partIds = options.retainParts ? new Map() : null;
  const records = [];
  for (const part of parts.map(normalizePart)) {
    if (names.has(part.name)) throw new Error(`duplicate assembly part name "${part.name}"`);
    names.add(part.name);
    const mesh = preparedMeshData(part, options.clean !== false);
    if (partIds) {
      partIds.set(mesh,records.length);
      records.push({name:part.name,slot:part.slot,contract:part.contract ?? null});
    }
    (slots[part.slot] ??= []).push(mesh);
  }
  const group = buildGroup(slots, materials, { ...options, partIds, clean: false });
  if (partIds) group.userData.parts = records;
  return group;
}

// Sample the actual pose evaluator. Restore even if a measurement throws.
export function auditMotion({poses, apply, inspect, restore}) {
  if (typeof restore !== "function" || !poses?.length) throw new TypeError("provide poses and restore");
  const samples = [];
  try {
    for (const pose of poses) {
      apply(pose);
      const report = inspect(pose);
      if (!["pass","fail","incomplete"].includes(report?.status)) throw new TypeError("inspect must return an audit status");
      samples.push({pose,report});
    }
  } finally { restore(); }
  return {sampled:true, samples, failures:samples.filter(s=>s.report.status === "fail"),
    incomplete:samples.filter(s=>s.report.status === "incomplete")};
}

export function disposeHierarchy(root, disposeMaterials = false) {
  const geometries = new Set();
  const materials = new Set();
  root.traverse((node) => {
    if (!node.isMesh) return;
    if (node.geometry) geometries.add(node.geometry);
    if (!disposeMaterials) return;
    const list = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of list) if (material) materials.add(material);
  });
  for (const geometry of geometries) geometry.dispose?.();
  for (const material of materials) material.dispose?.();
}
