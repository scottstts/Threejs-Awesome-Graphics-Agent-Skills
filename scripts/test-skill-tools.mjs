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
  "rendering-performance/scripts/frame-stats": "frameStats",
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

const { daylight, contactField, lightGrid, frameStats, strokePlan } = browser;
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
console.log("Browser imports and input checks passed for all skill tools.");
