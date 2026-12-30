import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { runInNewContext } from "node:vm";
import { build } from "esbuild";

// Copyable modules must work both as CLI checks and as browser imports.
const tools = {
  "camera-direction/scripts/camera-solve": "solveCamera",
  "lighting-and-gi/scripts/sun-sky": "report",
  "lighting-and-gi/scripts/light-grid": "lightGrid",
  "procedural-animation/scripts/stroke-plan": "strokePlan",
  "rendering-audit/scripts/audit-webgpu-tsl": "auditSourceFiles",
  "rendering-performance/scripts/frame-stats": "frameStats",
  "rendering-performance/scripts/webgpu-probe": "installWebgpuProbe",
  "scene-composition/scripts/daylight": "daylight",
  "spectral-ocean/scripts/ocean-spectrum-check": "evaluate",
  "terrain-and-landscapes/scripts/contact-field": "contactField",
  "volumetric-clouds/scripts/march-plan": "plan",
};
const browser = {};
for (const [module, name] of Object.entries(tools)) {
  const path = `skills/threejs-${module}.mjs`;
  execFileSync(process.execPath, [path, "--self-test"], { stdio: "inherit" });
  const result = await build({
    entryPoints: [path],
    bundle: true,
    write: false,
    platform: "browser",
    format: "iife",
    globalName: "tool",
    define: { "import.meta.url": JSON.stringify("https://example.test/" + path), "import.meta.main": "false" },
  });
  const context = { URL };
  runInNewContext(result.outputFiles[0].text, context, { filename: path });
  assert.equal(typeof context.tool[name], "function", path);
  Object.assign(browser, context.tool);
}

const {
  daylight,
  contactField,
  lightGrid,
  frameStats,
  strokePlan,
  auditSourceFiles,
  installWebgpuProbe,
  estimateTextureBytes,
  diffSnapshots,
  bootStageWeights,
} = browser;
const roof = { position: [0,1,0, 1,1,0, 0,1,1] };
const up = [0,1,0];
const lit = daylight([roof], up);
assert.equal(lit([.2,0,.2]), false);
assert.throws(() => lit([NaN,0,0]), /receiver/);
for (const id of [-1, 1/3, 3]) {
  const bad = { ...roof, index: [0,id,2] };
  assert.throws(() => daylight([bad], up), /index/);
  assert.throws(() => contactField([bad], { size: 8 }), /index/);
}
const grid = { origin: [0,0,0], step: [1,1,1], shape: [1,1,1] };
const cone = { at: [0,0,0], aim: [2,0,0], angle: .01, range: 3 };
assert.throws(() => lightGrid([{ ...cone, range: 0 }], grid), /finite/);
assert.throws(() => lightGrid([{ ...cone, aim: cone.at }], grid), /direction/);
assert.throws(() => frameStats([{ frameMs: NaN }]), /frameMs/);
assert.throws(() => strokePlan({
  acceleration: 2, speedLimit: 1, position: 1, velocity: 1, target: 1.1,
}), /braking distance/);
const auditRes = auditSourceFiles([
  { path: "bad.ts", text: "const x = smoothstep(1.0, 0.0, t);" },
]);
assert.equal(auditRes.status, "fail");
assert.equal(auditRes.findings[0].id, "wgsl-inverted-smoothstep");
assert.equal(auditSourceFiles([null]).status, "incomplete");
const mockEnv = {};
const probe = installWebgpuProbe(mockEnv);
assert.equal(probe.snapshot().coverage.status, "partial");
probe.restore();
assert.equal(
  estimateTextureBytes({ size: [1024, 1024], format: "rgba16float" }).bytes,
  1024 * 1024 * 8,
);
assert.equal(
  diffSnapshots({ pipelines: { runtimeCold: 0 } }, { pipelines: { runtimeCold: 1 } }).status,
  "regressed",
);
assert.equal(
  diffSnapshots({ bootMs: 10000 }, { bootMs: 5000 }).status,
  "pass",
);
assert.equal(
  bootStageWeights([{ name: "a", ms: 200 }, { name: "b", ms: 800 }]).stages[1].weightPct,
  80,
);
console.log("Browser imports and input checks passed for all skill tools.");
