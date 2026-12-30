// Static WebGPU/TSL rendering defect and hygiene scanner.
// Exported functions work in both Node and browser environments.
// CLI usage: node audit-webgpu-tsl.mjs [--self-test | --json | --defects-only] <path...>

const SOURCE_EXTENSIONS = new Set([".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx"]);
const IGNORED_DIRS = new Set([
  "node_modules",
  "dist",
  "build",
  ".git",
  ".next",
  "coverage",
  ".example-captures",
  ".playwright-mcp",
]);

function stripCommentsPreserveLines(source) {
  let out = "";
  let i = 0;
  const n = source.length;
  let state = "code"; // code | single | double | template | line | block
  while (i < n) {
    const ch = source[i];
    const next = i + 1 < n ? source[i + 1] : "";
    if (state === "code") {
      if (ch === "/" && next === "/") {
        state = "line";
        out += "  ";
        i += 2;
      } else if (ch === "/" && next === "*") {
        state = "block";
        out += "  ";
        i += 2;
      } else if (ch === "'") {
        state = "single";
        out += ch;
        i += 1;
      } else if (ch === "\"") {
        state = "double";
        out += ch;
        i += 1;
      } else if (ch === "`") {
        state = "template";
        out += ch;
        i += 1;
      } else {
        out += ch;
        i += 1;
      }
    } else if (state === "line") {
      if (ch === "\n") {
        state = "code";
        out += "\n";
      } else {
        out += " ";
      }
      i += 1;
    } else if (state === "block") {
      if (ch === "*" && next === "/") {
        state = "code";
        out += "  ";
        i += 2;
      } else {
        out += ch === "\n" ? "\n" : " ";
        i += 1;
      }
    } else if (state === "single") {
      if (ch === "\\" && i + 1 < n) {
        out += source[i + 1] === "\n" ? " \n" : "  ";
        i += 2;
      } else if (ch === "'") {
        state = "code";
        out += ch;
        i += 1;
      } else {
        out += ch === "\n" ? "\n" : " ";
        i += 1;
      }
    } else if (state === "double") {
      if (ch === "\\" && i + 1 < n) {
        out += source[i + 1] === "\n" ? " \n" : "  ";
        i += 2;
      } else if (ch === "\"") {
        state = "code";
        out += ch;
        i += 1;
      } else {
        out += ch === "\n" ? "\n" : " ";
        i += 1;
      }
    } else if (state === "template") {
      if (ch === "\\" && i + 1 < n) {
        out += source[i + 1] === "\n" ? " \n" : "  ";
        i += 2;
      } else if (ch === "`") {
        state = "code";
        out += ch;
        i += 1;
      } else {
        out += ch === "\n" ? "\n" : " ";
        i += 1;
      }
    }
  }
  return out;
}

function lineNumberAt(text, index) {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

function extractParenExpr(text, openIndex) {
  let depth = 0;
  for (let i = openIndex; i < text.length; i++) {
    const ch = text[i];
    if (ch === "(") depth++;
    else if (ch === ")") {
      depth--;
      if (depth === 0) return { inner: text.slice(openIndex + 1, i), end: i };
    }
  }
  return null;
}

function splitTopLevelArgs(inner) {
  const args = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") depth--;
    else if (ch === "," && depth === 0) {
      args.push(inner.slice(start, i).trim());
      start = i + 1;
    }
  }
  const tail = inner.slice(start).trim();
  if (tail.length > 0) args.push(tail);
  return args;
}

function parseNumericLiteral(expr) {
  const cleaned = expr.replace(/\bfloat\s*\(\s*([^()]+)\s*\)/g, "$1").trim();
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(cleaned)) return null;
  const val = Number(cleaned);
  return Number.isFinite(val) ? val : null;
}

function findImportRanges(clean) {
  const ranges = [];
  // Zero-width lookbehind preserves trailing newlines between consecutive ASI imports.
  const importRe = /(?<=^|[\n;])[ \t]*import\b[\s\S]*?(?:from\s*["'`][^"'`]*["'`]\s*;?|;|\n(?=[ \t]*(?:import|export|const|let|var|function|class|type|interface)\b))/g;
  for (const m of clean.matchAll(importRe)) {
    ranges.push([m.index, m.index + m[0].length]);
  }
  return ranges;
}

function insideRange(index, ranges) {
  for (const [start, end] of ranges) {
    if (index >= start && index < end) return true;
  }
  return false;
}

function extractRhsExpression(clean, eqEnd) {
  let depth = 0;
  for (let i = eqEnd; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") depth = Math.max(0, depth - 1);
    else if (depth === 0 && (ch === ";" || ch === "\n")) {
      // Continue across chained lines starting with `.` or binary continuations
      const rest = clean.slice(i + 1);
      if (ch === "\n" && /^[ \t]*\./.test(rest)) continue;
      return clean.slice(eqEnd, i);
    }
  }
  return clean.slice(eqEnd);
}

const NON_CAMERA_CLONE_RE = /\b(?:box|vec|v\d*|min|max|pos|dir|ray|color|col|mat|quat|limit|area|nearest|clip|frustum|bounds|origin|center|centre|target|offset|normal|plane|size|scale|mesh|geo|geom|geometry|material|texture|tex|lut|data|arr|list|state|node|curve|path)\b/i;

export function auditSourceText(source, filePath = "<memory>", options = {}) {
  if (typeof source !== "string") throw new TypeError("source must be a string");
  const clean = stripCommentsPreserveLines(source);
  const importRanges = findImportRanges(clean);
  const checkCubeLayers = options.checkCubeLayers !== false;
  const findings = [];
  const add = (id, severity, index, message) => {
    findings.push({
      id,
      severity, // "defect" | "advisory"
      file: filePath,
      line: lineNumberAt(clean, index),
      message,
    });
  };

  // 1. Inverted literal smoothstep(edge0, edge1, x) OR x.smoothstep(edge0, edge1) where edge0 >= edge1
  const smoothFnRe = /(?<![.\w])smoothstep\s*\(/g;
  for (const m of clean.matchAll(smoothFnRe)) {
    const before = clean.slice(Math.max(0, m.index - 16), m.index);
    if (/\bfunction\s+$/.test(before)) continue;
    const open = m.index + m[0].length - 1;
    const parsed = extractParenExpr(clean, open);
    if (!parsed) continue;
    const args = splitTopLevelArgs(parsed.inner);
    if (args.length >= 2) {
      const a = parseNumericLiteral(args[0]);
      const b = parseNumericLiteral(args[1]);
      if (a !== null && b !== null && a >= b) {
        add(
          "wgsl-inverted-smoothstep",
          "defect",
          m.index,
          `smoothstep(${a}, ${b}, ...) has edge0 >= edge1 (WGSL undefined behavior); use ascending edges + .oneMinus()`,
        );
      }
    }
  }
  const smoothMethodRe = /\.smoothstep\s*\(/g;
  for (const m of clean.matchAll(smoothMethodRe)) {
    const open = m.index + m[0].length - 1;
    const parsed = extractParenExpr(clean, open);
    if (!parsed) continue;
    const args = splitTopLevelArgs(parsed.inner);
    if (args.length === 2) {
      const a = parseNumericLiteral(args[0]);
      const b = parseNumericLiteral(args[1]);
      if (a !== null && b !== null && a >= b) {
        add(
          "wgsl-inverted-smoothstep",
          "defect",
          m.index,
          `.smoothstep(${a}, ${b}) has edge0 >= edge1 (WGSL undefined behavior); use ascending edges + .oneMinus()`,
        );
      }
    }
  }

  // 2. Cyclic normalWorld feeding material.normalNode or triplanar/normal builders
  //    (Reading normalWorld in colorNode/emissiveNode/outputNode is valid and NOT flagged.)
  const normalNodeAssignRe = /\.normalNode\s*=(?!=)/g;
  const cyclicLines = new Set();
  for (const m of clean.matchAll(normalNodeAssignRe)) {
    const rhsStart = m.index + m[0].length;
    const rhs = extractRhsExpression(clean, rhsStart);
    const hit = /\bnormalWorld\b/.exec(rhs);
    if (hit) {
      const idx = rhsStart + hit.index;
      const ln = lineNumberAt(clean, idx);
      if (!cyclicLines.has(ln)) {
        cyclicLines.add(ln);
        add(
          "tsl-cyclic-normal-world",
          "defect",
          idx,
          "Assigns .normalNode from perturbed normalWorld (dependency cycle); use normalWorldGeometry for geometric weights and normal frames",
        );
      }
    }
  }
  const triNormalRe = /\b(?:triW|triWeights|triNormal|triplanarNormal|triplanarWeights|normalMap)\s*\(/g;
  for (const m of clean.matchAll(triNormalRe)) {
    if (insideRange(m.index, importRanges)) continue;
    const open = m.index + m[0].length - 1;
    const parsed = extractParenExpr(clean, open);
    if (!parsed) continue;
    const hit = /\bnormalWorld\b/.exec(parsed.inner);
    if (hit) {
      const idx = open + 1 + hit.index;
      const ln = lineNumberAt(clean, idx);
      if (!cyclicLines.has(ln)) {
        cyclicLines.add(ln);
        add(
          "tsl-cyclic-normal-world",
          "defect",
          idx,
          "Passes perturbed normalWorld into a normal/triplanar helper; use normalWorldGeometry to avoid a normalNode cycle",
        );
      }
    }
  }

  // 3. Unscoped uniformArray(...) without .setGroup(...) (defaults to objectGroup -> per-draw upload)
  const uaRe = /\buniformArray\s*\(/g;
  for (const m of clean.matchAll(uaRe)) {
    if (insideRange(m.index, importRanges)) continue;
    const open = m.index + m[0].length - 1;
    const parsed = extractParenExpr(clean, open);
    if (!parsed) continue;
    const tail = clean.slice(parsed.end + 1, parsed.end + 180);
    const stmtEnd = tail.search(/[;\n]/);
    const chain = stmtEnd === -1 ? tail : tail.slice(0, stmtEnd);
    const lineStart = clean.lastIndexOf("\n", m.index) + 1;
    const assignMatch = clean.slice(lineStart, m.index).match(/(?:(?:const|let|var)\s+|this\.)([A-Za-z_$][\w$]*)\s*=\s*$/);
    const hasChainedGroup = /\.setGroup\s*\(/.test(chain);
    const hasLaterGroup = assignMatch
      ? new RegExp(`(?:this\\.)?\\b${assignMatch[1]}\\s*\\.setGroup\\s*\\(`).test(
          clean.slice(parsed.end + 1, parsed.end + 500),
        )
      : false;
    if (!hasChainedGroup && !hasLaterGroup) {
      add(
        "webgpu-unscoped-uniform-array",
        "defect",
        m.index,
        "uniformArray() has no .setGroup(...); defaults to objectGroup and re-uploads on every draw call that uses it (bind to a sharedUniformGroup for multi-mesh shaders)",
      );
    }
  }

  // 4. envMapIntensity = 0 without envMap/envNode (Three.js r188 materialEnvIntensity falls back to scene.environmentIntensity)
  const envZeroRe = /\benvMapIntensity\s*[:=]\s*0(?:\.0+)?(?![\d.])/g;
  for (const m of clean.matchAll(envZeroRe)) {
    const windowText = clean.slice(Math.max(0, m.index - 240), Math.min(clean.length, m.index + 320));
    if (!/\benvNode\b/.test(windowText) && !/\benvMap\s*[:=]/.test(windowText)) {
      add(
        "webgpu-envmap-intensity-zero",
        "defect",
        m.index,
        "envMapIntensity = 0 without envMap is ignored by materialEnvIntensity (falls back to scene.environmentIntensity); set envNode = vec3(0)",
      );
    }
  }

  // 5. Cloned camera given custom projectionMatrix without syncing _reversedDepth and coordinateSystem
  const camCloneRe = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*([A-Za-z_$][\w$.]*?)\.clone\s*\(\s*\)/g;
  for (const m of clean.matchAll(camCloneRe)) {
    const varName = m[1];
    const receiver = m[2];
    if (NON_CAMERA_CLONE_RE.test(receiver) && !/cam/i.test(receiver)) continue;
    const windowText = clean.slice(m.index, Math.min(clean.length, m.index + 800));
    const mutatesProj = new RegExp(
      `\\b${varName}\\.projectionMatrix\\s*(?:\\.\\s*(?:copy|set|fromArray|multiply|premultiply)|\\.elements\\s*\\[|=)`,
    ).test(windowText);
    if (!mutatesProj) continue;
    const syncsReversed = new RegExp(`\\b${varName}\\._reversedDepth\\b`).test(windowText);
    const syncsCoord = new RegExp(`\\b${varName}\\.coordinateSystem\\b`).test(windowText);
    if (!syncsReversed || !syncsCoord) {
      add(
        "cloned-camera-projection-reset",
        "defect",
        m.index,
        `Cloned camera '${varName}' writes a custom projectionMatrix without syncing both _reversedDepth and coordinateSystem (render 1 calls updateProjectionMatrix() and wipes it)`,
      );
    }
  }

  // 6. AO/prepass transparent exemption omitting transmission > 0
  const aoTransparentRe = /\bmaterial\.transparent\b/g;
  const aoContextRe = /\b(?:ao|ssao|gtao|prepass|builtinAOContext|aoNode)\b|[a-z](?:AO|SSAO|GTAO|Prepass|PrePass)\b/;
  for (const m of clean.matchAll(aoTransparentRe)) {
    const windowText = clean.slice(Math.max(0, m.index - 200), Math.min(clean.length, m.index + 240));
    if (aoContextRe.test(windowText) && !/\btransmission\b/.test(windowText)) {
      add(
        "ssao-transmission-omission",
        "defect",
        m.index,
        "AO check inspects material.transparent without checking material.transmission > 0 (transmissive physical materials have transparent === false)",
      );
    }
  }

  // 7. Advisory: CubeCamera without explicit .layers (suppressed in multi-file runs if project uses layer 0 only)
  if (checkCubeLayers) {
    const cubeCamRe = /\bnew\s+(?:THREE\.)?CubeCamera\s*\(/g;
    for (const m of clean.matchAll(cubeCamRe)) {
      const windowText = clean.slice(m.index, Math.min(clean.length, m.index + 500));
      if (!/\.layers\b/.test(windowText)) {
        add(
          "cubecamera-default-layers",
          "advisory",
          m.index,
          "CubeCamera defaults to layer 0 only; configure .layers explicitly when reflected content (plants, glass, sky) lives on non-zero layers",
        );
      }
    }
  }

  // 8. Advisory: TSL/WGSL pow() / .pow() potentially receiving negative or unclamped dot/sub base
  const powCallRe = /(?<![.\w])pow\s*\(/g;
  for (const m of clean.matchAll(powCallRe)) {
    const before = clean.slice(Math.max(0, m.index - 16), m.index);
    if (/\bfunction\s+$/.test(before)) continue;
    const open = m.index + m[0].length - 1;
    const parsed = extractParenExpr(clean, open);
    if (!parsed) continue;
    const args = splitTopLevelArgs(parsed.inner);
    if (args.length < 2) continue;
    const base = args[0];
    const looksGuarded = /\b(?:saturate|clamp|max|abs|smoothstep)\s*\(/.test(base) ||
      /\.(?:saturate|clamp|max|abs)\s*\(/.test(base) ||
      parseNumericLiteral(base) !== null;
    if (!looksGuarded && /\b(?:sub|dot|oneMinus)\b|-/.test(base)) {
      add(
        "wgsl-pow-unguarded-base",
        "advisory",
        m.index,
        "pow() base involves subtraction/dot without visible saturate/clamp/max guard (WGSL returns NaN for negative bases; prefer pow2/pow3/pow4 or saturate())",
      );
    }
  }
  const dotPowRe = /\.pow\s*\(/g;
  for (const m of clean.matchAll(dotPowRe)) {
    const rawPrefix = clean.slice(Math.max(0, m.index - 140), m.index);
    const stmtBreak = Math.max(rawPrefix.lastIndexOf(";"), rawPrefix.lastIndexOf("="));
    const prefix = stmtBreak === -1 ? rawPrefix : rawPrefix.slice(stmtBreak + 1);
    if (/\bMath\s*$/.test(prefix)) continue;
    // Allow .saturate()/.clamp()/.max() directly before .pow() or directly before .oneMinus().pow()
    const hasGuard = /(?:saturate|clamp|max)\s*\([^()]*\)(?:\s*\.\s*oneMinus\s*\(\s*\))?\s*$/.test(prefix) ||
      /\.(?:saturate|clamp|max)\s*\([^()]*\)(?:\s*\.\s*oneMinus\s*\(\s*\))?\s*$/.test(prefix);
    if (!hasGuard && /\b(?:sub|oneMinus|dot)\s*\(/.test(prefix)) {
      add(
        "wgsl-pow-unguarded-base",
        "advisory",
        m.index,
        ".pow() chained after sub/oneMinus/dot without saturate/clamp guard (WGSL returns NaN for negative bases, including float32 dot overshoot)",
      );
    }
  }

  // 9. Advisory: worldToLocal() inside runtime modules (can clear parent matrixWorldNeedsUpdate)
  const wtlRe = /\.worldToLocal\s*\(/g;
  for (const m of clean.matchAll(wtlRe)) {
    add(
      "world-to-local-dirty-flag",
      "advisory",
      m.index,
      "worldToLocal() clears parent matrixWorldNeedsUpdate without updating static siblings (matrixAutoUpdate = false); prefer a preallocated inverse Matrix4",
    );
  }

  return findings;
}

const NON_ZERO_LAYER_RE = /\.layers\s*\.\s*(?:set|enable|toggle)\s*\(\s*(?!0\s*\))/;

export function auditSourceFiles(entries) {
  if (!Array.isArray(entries)) throw new TypeError("entries must be an array");
  const validEntries = [];
  let skipped = 0;
  let usesNonZeroLayers = false;

  for (const entry of entries) {
    if (!entry || typeof entry.path !== "string" || typeof entry.text !== "string") {
      skipped++;
      continue;
    }
    validEntries.push(entry);
    if (!usesNonZeroLayers && NON_ZERO_LAYER_RE.test(entry.text)) {
      usesNonZeroLayers = true;
    }
  }

  const findings = [];
  for (const entry of validEntries) {
    findings.push(...auditSourceText(entry.text, entry.path, { checkCubeLayers: usesNonZeroLayers }));
  }

  const defects = findings.filter((f) => f.severity === "defect");
  const advisories = findings.filter((f) => f.severity === "advisory");
  const status = validEntries.length === 0
    ? "incomplete"
    : (defects.length === 0 ? "pass" : "fail");
  return {
    status,
    coverage: { scanned: validEntries.length, skipped, usesNonZeroLayers },
    counts: { defects: defects.length, advisories: advisories.length, total: findings.length },
    findings,
  };
}

// Fall back to the entry path on Node versions without import.meta.main.
const isMain = typeof process !== "undefined" && process.argv?.[1] &&
  (import.meta.main ??
    decodeURIComponent(new URL(import.meta.url).pathname) ===
      process.argv[1].replace(/\\/g, "/").replace(/^([A-Za-z]:)/, "/$1"));

if (isMain) {
  const args = process.argv.slice(2);
  if (args[0] === "--self-test") {
    // Planted defects must trigger exact rule IDs
    const badSamples = [
      ["wgsl-inverted-smoothstep", "const k = smoothstep(0.034, 0.004, fw);"],
      ["wgsl-inverted-smoothstep", "const k = fw.smoothstep(0.9, 0.2);"],
      ["tsl-cyclic-normal-world", "import { normalWorld } from 'three/tsl'\nmat.normalNode = triNormal(normalWorld);"],
      ["tsl-cyclic-normal-world", "const w = triW(normalWorld);"],
      ["tsl-cyclic-normal-world", "const w = triWeights(normalWorld);"],
      ["webgpu-unscoped-uniform-array", "const lights = uniformArray(entries, 'vec4');"],
      ["webgpu-envmap-intensity-zero", "const mat = new MeshStandardNodeMaterial({ envMapIntensity: 0 });"],
      ["cloned-camera-projection-reset", "const virt = camera.clone(); virt.projectionMatrix.copy(oblique);"],
      ["cloned-camera-projection-reset", "const virt = camera.clone(); virt._reversedDepth = true; virt.projectionMatrix.copy(oblique);"],
      ["ssao-transmission-omission", "const skipAO = material.transparent === true;"],
      ["wgsl-pow-unguarded-base", "const rim = pow(float(1).sub(dot(N, V)), float(2.5));"],
      ["wgsl-pow-unguarded-base", "const g = nV.oneMinus().pow(2.7);"],
      ["world-to-local-dirty-flag", "const p = child.worldToLocal(tmp);"],
    ];
    for (const [expectedId, code] of badSamples) {
      const hits = auditSourceText(code, "planted.ts");
      if (!hits.some((h) => h.id === expectedId)) {
        throw new Error(`Planted defect missed: ${expectedId}`);
      }
    }

    // Multi-file project-aware CubeCamera layer check
    const singleLayer = auditSourceFiles([
      { path: "probe.ts", text: "const cam = new THREE.CubeCamera(0.1, 500, rt); cam.update(r, s);" },
    ]);
    if (singleLayer.counts.total !== 0) {
      throw new Error("CubeCamera default layers should not trigger in a layer-0-only project");
    }
    const multiLayer = auditSourceFiles([
      { path: "layers.ts", text: "plants.layers.set(2);" },
      { path: "probe.ts", text: "const cam = new THREE.CubeCamera(0.1, 500, rt); cam.update(r, s);" },
    ]);
    if (!multiLayer.findings.some((f) => f.id === "cubecamera-default-layers")) {
      throw new Error("CubeCamera default layers missed in a multi-layer project");
    }

    // Valid near-misses must produce zero false positives
    const cleanSample = `
      import { BackSide } from 'three/webgpu'
      import {
        normalWorld,
        normalWorldGeometry,
        uniformArray,
        smoothstep,
        saturate,
        vec3,
        float,
        pow,
        pow2,
        renderGroup,
      } from "three/tsl"
      const ramp = smoothstep(0.004, 0.034, fw).oneMinus();
      const ramp2 = fw.smoothstep(0.2, 0.9).oneMinus();
      const mat = new MeshStandardNodeMaterial({ envMapIntensity: 0 });
      mat.envNode = vec3(0);
      mat.normalNode = triNormal(normalWorldGeometry);
      // Reading normalWorld in colorNode/emissiveNode/outputNode is completely valid:
      const limb = normalWorld.dot(viewDir).saturate();
      mat.emissiveNode = vec3(1).mul(limb);
      const fresnel = limb.saturate().oneMinus().pow(5);
      const entries = uniformArray(arr, "vec4").setGroup(renderGroup);
      const cam = new THREE.CubeCamera(0.1, 500, rt);
      cam.layers.enableAll();
      const virt = camera.clone();
      virt._reversedDepth = renderer.reversedDepthBuffer;
      virt.coordinateSystem = renderer.coordinateSystem;
      virt.projectionMatrix.copy(oblique);
      // Non-camera Box3 clone near camera.projectionMatrix read must NOT trigger:
      const tiny = limit.clone();
      clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      // Root-scene overrideMaterial is valid in Three.js WebGPU:
      scene.overrideMaterial = depthMat;
      const skipAO = material.transparent || material.transmission > 0;
      const rim = pow(saturate(float(1).sub(dot(N, V))), float(2.5));
      const sq = nV.oneMinus().saturate().pow(2.0);
      const sq2 = pow2(a.sub(b));
      const cpuPow = Math.pow(a - b, 2);
      const smoothPow = pow(smoothstep(0.03, 0.3, a - b), float(0.7));
      // smoothstep(1.0, 0.0, x) inside a comment must be ignored
      const msg = "smoothstep(1.0, 0.0, x)";
    `;
    const cleanReport = auditSourceFiles([{ path: "clean.ts", text: cleanSample }]);
    if (cleanReport.status !== "pass" || cleanReport.counts.total !== 0) {
      throw new Error(`Valid near-miss produced findings: ${JSON.stringify(cleanReport.findings)}`);
    }
    const skipReport = auditSourceFiles([{ path: "clean.ts", text: cleanSample }, null]);
    if (skipReport.coverage.scanned !== 1 || skipReport.coverage.skipped !== 1) {
      throw new Error("Coverage counters did not distinguish skipped entries");
    }
    const emptyReport = auditSourceFiles([null]);
    if (emptyReport.status !== "incomplete") {
      throw new Error("Expected incomplete status when zero files were scanned");
    }
    console.log("WebGPU/TSL hygiene audit checks passed");
  } else {
    const jsonOut = args.includes("--json");
    const defectsOnly = args.includes("--defects-only");
    const targets = args.filter((a) => !a.startsWith("-"));
    if (targets.length === 0) {
      console.error("Usage: node audit-webgpu-tsl.mjs [--self-test | --json | --defects-only] <path...>");
      process.exitCode = 2;
    } else {
      (async () => {
        const fsMod = "node:fs/promises";
        const pathMod = "node:path";
        const fs = await import(fsMod);
        const path = await import(pathMod);
        const entries = [];
        let skipped = 0;

        async function walk(target) {
          let info;
          try {
            info = await fs.stat(target);
          } catch {
            skipped++;
            return;
          }
          if (info.isDirectory()) {
            const base = path.basename(target);
            if (IGNORED_DIRS.has(base)) return;
            for (const item of await fs.readdir(target, { withFileTypes: true })) {
              await walk(path.join(target, item.name));
            }
          } else if (info.isFile()) {
            if (!SOURCE_EXTENSIONS.has(path.extname(target).toLowerCase())) {
              skipped++;
              return;
            }
            const text = await fs.readFile(target, "utf8");
            entries.push({ path: target, text });
          }
        }

        for (const target of targets) await walk(target);
        const report = auditSourceFiles(entries);
        report.coverage.skipped += skipped;
        const visible = defectsOnly
          ? report.findings.filter((f) => f.severity === "defect")
          : report.findings;

        if (jsonOut) {
          console.log(JSON.stringify({ ...report, findings: visible, filtered: defectsOnly }, null, 2));
        } else {
          console.log(
            `Status: ${report.status} | scanned=${report.coverage.scanned} skipped=${report.coverage.skipped} ` +
            `| defects=${report.counts.defects} advisories=${report.counts.advisories}` +
            (defectsOnly ? " (showing defects only)" : ""),
          );
          for (const f of visible) {
            console.log(`[${f.severity}] ${f.file}:${f.line} (${f.id}) ${f.message}`);
          }
        }
        if (report.status === "fail" || report.status === "incomplete") process.exitCode = 1;
      })().catch((err) => {
        console.error(err);
        process.exitCode = 1;
      });
    }
  }
}
