// Optional WebGL regression checks using the gallery's renderer and import map.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { discoverExamples } from "../example-gallery/discovery.mjs";
import { startExampleGallery } from "../example-gallery/server.mjs";

async function checkWindow() {
  const THREE = await import("three");
  const directory = "/skills/threejs-temporal-surfaces/examples/refractive-window-rain/";
  const { createWindowRainMaterial, updateWindowRainMaterial } = await import(directory + "window-rain-effect.js");
  const fragmentShader = await (await fetch(directory + "rain-window.frag")).text();
  const renderer = new THREE.WebGLRenderer();
  const target = new THREE.WebGLRenderTarget(64, 36);
  const bytes = new Uint8Array(64 * 36 * 4);
  const background = new THREE.DataTexture(bytes, 64, 36);
  const material = createWindowRainMaterial({ background, fragmentShader });
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const screen = new THREE.PlaneGeometry(2, 2);
  scene.add(new THREE.Mesh(screen, material));
  renderer.setRenderTarget(target);
  function draw(blurIterations, intensity = 1, normalStrength = 0.5) {
    updateWindowRainMaterial(material, { elapsed: 3, width: 64, height: 36, blurIterations, normalStrength });
    material.uniforms.u_intensity.value = intensity;
    renderer.render(scene, camera);
    const pixels = new Uint8Array(bytes.length);
    renderer.readRenderTargetPixels(target, 0, 0, 64, 36, pixels);
    return pixels;
  }
  function difference(a, b) {
    return a.reduce((max, v, i) => Math.max(max, Math.abs(v - b[i])), 0);
  }
  try {
    bytes.fill(137);
    background.needsUpdate = true;
    const one = draw(1);
    const gain = [2, 16, 64].map(n => difference(draw(n), one));
    for (let i = 0; i < bytes.length; i += 4) bytes[i] = (i / 4) % 2 ? 255 : 0;
    background.needsUpdate = true;
    const flat = draw(1, 1, 0);
    const dry = draw(1, 0);
    const wet = draw(1);
    // Every even texel in the unperturbed red channel is black.
    const disturbed = values => values.filter((x, i) => i % 8 === 0 && x > 0).length;
    return { gain, dry: difference(flat, dry), wet: difference(flat, wet), counts: [flat, dry, wet].map(disturbed) };
  } finally {
    screen.dispose();
    background.dispose();
    material.dispose();
    target.dispose();
    renderer.dispose();
  }
}

const examples = await discoverExamples(process.cwd());
const { server, url } = await startExampleGallery({ host: "127.0.0.1", port: 0 });
let browser;
try {
  browser = await chromium.launch({ headless: true, channel: "chromium" });
  for (const slug of ["refractive-window-rain", "wet-puddle-rain"]) {
    const example = examples.find(e => e.slug === slug);
    const target = new URL(example.entry, url);
    target.searchParams.set("galleryPaused", "1");
    const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", msg => {
      if (msg.type() === "error" && /shader|webgl/i.test(msg.text())) errors.push(msg.text());
    });
    try {
      await page.goto(target.href);
      await page.locator("html[data-example-ready=true]").waitFor();
      const snapshot = async state => {
        await page.evaluate(async state => {
          window.postMessage({ source: "threejs-example-gallery", type: "set-state", state }, location.origin);
          for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
        }, state);
        return page.locator("canvas").screenshot();
      };
      const paused = await snapshot({ paused: true });
      assert.ok(paused.equals(await snapshot({ paused: true })), slug + ": pause drift");
      for (const { value } of example.debugModes) {
        if (value === "final") continue;
        const mode = await snapshot({ debugMode: value });
        assert.ok(!paused.equals(mode), slug + ": inactive " + value);
      }
      assert.ok(paused.equals(await snapshot({ debugMode: "final" })), slug + ": diagnostic leaked");
      assert.ok(!paused.equals(await snapshot({ paused: false })), slug + ": no motion");
      if (slug === "refractive-window-rain") {
        const { gain, dry, wet, counts } = await page.evaluate(checkWindow);
        console.log("Shifted stripes at zero normal strength, dry and wet", counts);
        assert.ok(gain.every(v => v <= 1), "flat-field errors " + gain);
        assert.deepEqual(counts.slice(0, 2), [0, 0]);
        assert.equal(dry, 0);
        assert.ok(wet > 10, "missing refraction");
        console.log("Flat-field maximum errors at 2, 16 and 64 taps", gain);
      }
      assert.deepEqual(errors, []);
      console.log(slug, "pause, debug modes and motion passed");
    } finally {
      await page.close();
    }
  }
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
