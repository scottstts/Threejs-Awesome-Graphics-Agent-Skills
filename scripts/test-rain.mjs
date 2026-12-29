import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as THREE from "three";
import { createWindowRainMaterial, updateWindowRainMaterial } from "../skills/threejs-temporal-surfaces/examples/refractive-window-rain/window-rain-effect.js";
import { createRainDrops, createSplashSystem, createPuddleMaterial } from "../skills/threejs-precipitation-surfaces/examples/wet-puddle-rain/rain-puddle-system.js";

const shader = await readFile(new URL("../skills/threejs-temporal-surfaces/examples/refractive-window-rain/rain-window.frag", import.meta.url), "utf8");
const pane = createWindowRainMaterial({ background: new THREE.Texture(), fragmentShader: shader });
const uniforms = pane.uniforms;
const frame = { width: 960, height: 540, elapsed: 21603 };
for (const [requested, expected] of [[0, 1], [1, 1], [21.75, 21], [100, 64]]) {
  updateWindowRainMaterial(pane, { ...frame, blurIterations: requested });
  assert.equal(uniforms.u_blur_iterations.value, expected);
  assert.equal(uniforms.u_time.value, 3);
}
updateWindowRainMaterial(pane, { ...frame, debugMode: "drops" });
assert.equal(uniforms.u_blur_iterations.value, 1);
assert.equal(uniforms.u_blur_intensity.value, 0);
updateWindowRainMaterial(pane, { ...frame, debugMode: "no-refraction" });
assert.equal(uniforms.u_normal.value, 0);
updateWindowRainMaterial(pane, { ...frame, debugMode: "raw" });
assert.equal(uniforms.u_post_processing.value, false);
updateWindowRainMaterial(pane, frame);
assert.equal(uniforms.u_post_processing.value, true);
assert.equal(uniforms.u_normal.value, 0.5);
assert.equal(uniforms.u_blur_iterations.value, 16);
assert.equal(uniforms.u_brightness.value, 0.8);
uniforms.u_tex0.value.dispose();
pane.dispose();

const camera = new THREE.PerspectiveCamera();
const rig = new THREE.Group();
rig.position.set(1, 1, 3);
rig.add(camera);
const root = new THREE.Group();
root.position.set(2, 1, -3);
root.scale.set(2, 3, 0.5);
const receivers = new THREE.Group();
root.add(receivers);
const geometry = new THREE.PlaneGeometry();
const before = geometry.attributes.position.array.slice();
const floor = new THREE.Mesh(geometry);
floor.rotation.x = -Math.PI / 2;
const underside = new THREE.Mesh(geometry);
underside.rotation.x = Math.PI / 2;
underside.position.y = 3;
const wall = new THREE.Mesh(geometry);
wall.position.x = 2;
receivers.add(floor, underside, wall);
const rainProgress = { value: 1 };
const road = createPuddleMaterial({ rainProgress });
assert.equal(road.transparent, false);
assert.equal(road.userData.rainUniforms.uRainFactor, rainProgress);
const drops = createRainDrops({ count: 100, rainProgress });
const impacts = await createSplashSystem({
  targetGroup: receivers, count: 200, rainProgress, coverage: p => p.x < 2 ? 0 : 1,
});
for (const system of [drops, impacts]) {
  const { mesh } = system;
  assert.equal(mesh.material.uniforms.uRainProgress, rainProgress);
  system.update({ camera, elapsed: 0 });
  const start = mesh.instanceMatrix.array.slice();
  assert.ok(start.every(Number.isFinite));
  system.update({ camera, delta: 0 });
  assert.deepEqual(mesh.instanceMatrix.array, start);
  system.update({ camera, elapsed: 4.875 });
  const later = mesh.instanceMatrix.array.slice();
  assert.notDeepEqual(later, start);
  system.update({ camera, elapsed: 0 });
  assert.deepEqual(mesh.instanceMatrix.array, start);
  for (let i = 0; i < 39; i++) system.update({ camera, delta: 0.125 });
  assert.deepEqual(mesh.instanceMatrix.array, later);
}
const coverage = impacts.mesh.geometry.getAttribute("aCoverage");
assert.equal(impacts.mesh.count, 200);
assert.ok(coverage.array.includes(0) && coverage.array.includes(1));
for (let i = 0; i < impacts.mesh.count; i++) {
  const offset = i * 16;
  const [x, y, z] = impacts.mesh.instanceMatrix.array.subarray(offset + 12, offset + 15);
  assert.equal(y, 1, "reject downward faces and vertical surfaces");
  assert.ok(x >= 1 && x <= 3 && z >= -3.25 && z <= -2.75);
  assert.equal(coverage.getX(i), Number(x >= 2));
}
assert.deepEqual(geometry.attributes.position.array, before);
floor.visible = false;
impacts.rebuild();
impacts.update({ camera, elapsed: 1 });
assert.equal(impacts.mesh.count, 0);
floor.visible = true;
geometry.setDrawRange(0, 0);
impacts.rebuild();
assert.equal(impacts.samplers.length, 0);
geometry.setDrawRange(0, 6);
impacts.rebuild();
impacts.update({ camera, elapsed: 1 });
assert.equal(impacts.mesh.count, 200);
drops.dispose();
impacts.dispose();
road.dispose();
geometry.dispose();
console.log("Rain controls, dry receivers, world placement, coverage, replay and pause passed.");
