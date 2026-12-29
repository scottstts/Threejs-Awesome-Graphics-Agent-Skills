import * as THREE from "three";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import {
  createPuddleMaterial,
  createRainDrops,
  createSplashSystem,
  loadWetPuddleRainTextures,
  rainPuddleDebugModes,
  wetPuddleRainAssetPaths,
} from "/skills/threejs-precipitation-surfaces/examples/wet-puddle-rain/rain-puddle-system.js";

// The metre-wide display fades into the backdrop. Apply the same coverage
// to airborne splashes at their point of contact.
function coverage({ x, z }) {
  return 1 - THREE.MathUtils.smoothstep(Math.hypot(x, z), 0.35, 0.5);
}

function displayMask(size = 256) {
  const pixels = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const x = (i % size + 0.5) / size - 0.5;
    const z = (Math.floor(i / size) + 0.5) / size - 0.5;
    pixels[i * 4 + 1] = Math.round(255 * coverage({ x, z })); // alphaMap reads green
  }
  const map = new THREE.DataTexture(pixels, size, size);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

async function loadTrashMaterial(resolveAsset) {
  const loader = new THREE.TextureLoader();
  const load = async (name, srgb = false) => {
    const texture = await loader.loadAsync(resolveAsset(`assets/trash/${name}`));
    if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(2, 2);
    return texture;
  };
  const maps = {
    map: await load("shmpulh_4K_Albedo.jpg", true),
    alphaMap: await load("shmpulh_4K_Opacity.jpg"),
    normalMap: await load("shmpulh_4K_Normal.jpg"),
    roughnessMap: await load("shmpulh_4K_Roughness.jpg"),
    aoMap: await load("shmpulh_4K_AO.jpg"),
  };
  const material = new THREE.MeshStandardMaterial({
    ...maps,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    depthWrite: false,
    transparent: true,
    blending: THREE.AdditiveBlending,
  });
  material.userData.maps = maps;
  return material;
}

export default {
  initialTime: 4.85,
  renderer: {
    options: { antialias: false },
    toneMapping: 7,
    exposure: 1.0,
    clearColor: 0x050508,
  },
  camera: {
    fov: 50,
    near: 0.01,
    far: 60,
    position: [0.713725247365501, 0.3394033648663526, 0.32126638003592926],
  },
  controls: {
    target: [0, 0, 0],
    minDistance: 0.25,
    maxDistance: 1.65,
    minPolarAngle: Math.PI * 0.12,
    maxPolarAngle: Math.PI * 0.44,
    screenSpacePanning: false,
    enablePan: true,
  },
  async setup({ renderer, scene, camera, controls, resolveAsset }) {
    controls.maxTargetRadius = 0.25;
    const hdr = await new RGBELoader().loadAsync(
      resolveAsset("assets/cyberpunk.hdr"),
    );
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    scene.environment = hdr;
    scene.environmentIntensity = 1.75;
    scene.background = new THREE.Color(0x00010b);
    const previousFilter = renderer.domElement.style.filter;
    renderer.domElement.style.filter = "contrast(1.2) saturate(1.1) brightness(1.1)";

    const rainProgress = { value: 0 };
    const maps = await loadWetPuddleRainTextures({
      paths: wetPuddleRainAssetPaths.road,
      anisotropy: renderer.capabilities.getMaxAnisotropy(),
    });
    maps.alphaMap = displayMask();
    const puddleMaterial = createPuddleMaterial({ maps, rainProgress });

    const floorGroup = new THREE.Group();
    floorGroup.rotation.x = -Math.PI / 2;
    scene.add(floorGroup);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 1, 1), puddleMaterial);
    floor.geometry.setAttribute("uv1", floor.geometry.attributes.uv);
    floorGroup.add(floor);

    const trashMaterial = await loadTrashMaterial(resolveAsset);
    const trash = new THREE.Mesh(new THREE.CircleGeometry(0.5, 96), trashMaterial);
    trash.rotation.z = THREE.MathUtils.degToRad(30);
    trash.position.z = 0.002;
    trash.renderOrder = 1;
    floorGroup.add(trash);

    floorGroup.updateMatrixWorld(true);

    const drops = createRainDrops({
      count: 1000,
      rainProgress,
    });
    scene.add(drops.mesh);

    const splashTexture = await new THREE.TextureLoader().loadAsync(
      wetPuddleRainAssetPaths.splashFlipbook,
    );
    splashTexture.colorSpace = THREE.SRGBColorSpace;
    const splashes = await createSplashSystem({
      targetGroup: floor,
      coverage,
      texture: splashTexture,
      count: 1000,
      rainProgress,
    });
    scene.add(splashes.mesh);

    const autoReset = renderer.info.autoReset;
    renderer.info.autoReset = false;
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.05, 0.0, 1.0));
    composer.addPass(new OutputPass());

    return {
      setDebugMode(mode) {
        renderer.domElement.style.filter = mode === "final" ? "contrast(1.2) saturate(1.1) brightness(1.1)" : "none";
        const value = rainPuddleDebugModes.get(mode) ?? 0;
        puddleMaterial.userData.rainUniforms.uDebugMode.value = value;
        drops.mesh.visible = mode === "final";
        splashes.mesh.visible = mode === "final" || mode === "splashes";
        floor.visible = mode !== "splashes";
        trash.visible = mode === "final";
        drops.setDebugMode(mode);
        splashes.setDebugMode(mode);
      },
      update({ delta, elapsed }) {
        rainProgress.value = Math.min(1, elapsed / 5);
        puddleMaterial.userData.rainUniforms.uTime.value = elapsed;
        drops.update({ camera, delta, elapsed });
        splashes.update({ camera, delta, elapsed });
      },
      metrics() {
        return {
          rain: rainProgress.value.toFixed(2),
          drops: "1000",
          splashes: "1000",
        };
      },
      resize({ width, height, dpr }) {
        composer.setPixelRatio(dpr);
        composer.setSize(width, height);
      },
      render({ state }) {
        renderer.info.reset();
        if (state.debugMode === "final") composer.render();
        else renderer.render(scene, camera);
      },
      dispose() {
        drops.dispose();
        splashes.dispose();
        for (const pass of composer.passes) pass.dispose?.();
        composer.dispose();
        renderer.info.autoReset = autoReset;
        renderer.domElement.style.filter = previousFilter;
        floor.geometry.dispose();
        puddleMaterial.dispose();
        trash.geometry.dispose();
        trashMaterial.dispose();
        splashTexture.dispose();
        for (const texture of Object.values(maps)) texture.dispose();
        for (const texture of Object.values(trashMaterial.userData.maps)) {
          texture.dispose();
        }
        hdr.dispose();
      },
    };
  },
};
