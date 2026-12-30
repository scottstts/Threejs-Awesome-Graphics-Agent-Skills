// Drop-in WebGPU runtime instrumentation probe and snapshot diff utility.
// Pure ES module compatible with browser dev harnesses, Playwright addInitScript
// (when inlined or imported before renderer.init()), and Node CLI verification.
//
// CLI usage:
//   node webgpu-probe.mjs --self-test
//   node webgpu-probe.mjs --diff <before.json> <after.json> [tolerancePct]

const UNCOMPRESSED_BPP = {
  "r8unorm": 1,
  "r8snorm": 1,
  "r8uint": 1,
  "r8sint": 1,
  "stencil8": 1,
  "r16unorm": 2,
  "r16snorm": 2,
  "r16uint": 2,
  "r16sint": 2,
  "r16float": 2,
  "rg8unorm": 2,
  "rg8snorm": 2,
  "rg8uint": 2,
  "rg8sint": 2,
  "depth16unorm": 2,
  "r32uint": 4,
  "r32sint": 4,
  "r32float": 4,
  "rg16unorm": 4,
  "rg16snorm": 4,
  "rg16uint": 4,
  "rg16sint": 4,
  "rg16float": 4,
  "rgba8unorm": 4,
  "rgba8unorm-srgb": 4,
  "rgba8snorm": 4,
  "rgba8uint": 4,
  "rgba8sint": 4,
  "bgra8unorm": 4,
  "bgra8unorm-srgb": 4,
  "rgb9e5ufloat": 4,
  "rgb10a2uint": 4,
  "rgb10a2unorm": 4,
  "rg11b10ufloat": 4,
  "depth24plus": 4,
  "depth24plus-stencil8": 4,
  "depth32float": 4,
  "depth32float-stencil8": 5,
  "rg32uint": 8,
  "rg32sint": 8,
  "rg32float": 8,
  "rgba16unorm": 8,
  "rgba16snorm": 8,
  "rgba16uint": 8,
  "rgba16sint": 8,
  "rgba16float": 8,
  "rgba32uint": 16,
  "rgba32sint": 16,
  "rgba32float": 16,
};

function blockFormatInfo(format) {
  if (/^bc1-|^bc4-|^etc2-rgb8|^eac-r11/.test(format)) {
    return { bw: 4, bh: 4, bytesPerBlock: 8 };
  }
  if (/^bc[23567]-|^etc2-rgba8|^eac-rg11/.test(format)) {
    return { bw: 4, bh: 4, bytesPerBlock: 16 };
  }
  const astc = /^astc-(\d+)x(\d+)-/.exec(format);
  if (astc) {
    return { bw: Number(astc[1]), bh: Number(astc[2]), bytesPerBlock: 16 };
  }
  return null;
}

function normalizeExtent(size) {
  if (Array.isArray(size)) {
    return {
      width: Math.max(1, Number(size[0] ?? 1)),
      height: Math.max(1, Number(size[1] ?? 1)),
      layers: Math.max(1, Number(size[2] ?? 1)),
    };
  }
  if (size && typeof size === "object") {
    return {
      width: Math.max(1, Number(size.width ?? 1)),
      height: Math.max(1, Number(size.height ?? 1)),
      layers: Math.max(1, Number(size.depthOrArrayLayers ?? 1)),
    };
  }
  return { width: 1, height: 1, layers: 1 };
}

export function estimateTextureBytes(descriptor) {
  if (!descriptor || typeof descriptor !== "object") {
    throw new TypeError("descriptor must be an object");
  }
  const { width, height, layers } = normalizeExtent(descriptor.size);
  const format = String(descriptor.format ?? "");
  const samples = Math.max(1, Number(descriptor.sampleCount ?? 1));
  const mips = Math.max(1, Number(descriptor.mipLevelCount ?? 1));
  const is3d = descriptor.dimension === "3d";

  const bpp = UNCOMPRESSED_BPP[format];
  const block = bpp == null ? blockFormatInfo(format) : null;
  if (bpp == null && !block) {
    return { bytes: 0, knownFormat: false, width, height, layers, samples, mips, format };
  }

  let total = 0;
  for (let level = 0; level < mips; level++) {
    const w = Math.max(1, width >> level);
    const h = Math.max(1, height >> level);
    const d = is3d ? Math.max(1, layers >> level) : layers;
    if (block) {
      const bx = Math.ceil(w / block.bw);
      const by = Math.ceil(h / block.bh);
      total += bx * by * block.bytesPerBlock * d * samples;
    } else {
      total += w * h * bpp * d * samples;
    }
  }
  return { bytes: total, knownFormat: true, width, height, layers, samples, mips, format };
}

function hashSource(text) {
  // Dual 32-bit FNV-1a hash for fast, zero-dependency WGSL deduplication checks.
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= (c + i) & 0xffff;
    h2 = Math.imul(h2, 0x01000193);
  }
  return `${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}_${text.length}`;
}

function computeWriteBufferBytes(data, dataOffset = 0, size) {
  if (!data) return 0;
  if (ArrayBuffer.isView(data)) {
    const elemBytes = data.BYTES_PER_ELEMENT || 1;
    const availElems = Math.max(0, Math.floor(data.byteLength / elemBytes) - (dataOffset || 0));
    const count = size == null ? availElems : Math.min(availElems, size);
    return Math.max(0, count * elemBytes);
  }
  if (data instanceof ArrayBuffer || (typeof SharedArrayBuffer !== "undefined" && data instanceof SharedArrayBuffer)) {
    const avail = Math.max(0, data.byteLength - (dataOffset || 0));
    return Math.max(0, size == null ? avail : Math.min(avail, size));
  }
  if (typeof data.byteLength === "number") {
    const avail = Math.max(0, data.byteLength - (dataOffset || 0));
    return Math.max(0, size == null ? avail : Math.min(avail, size));
  }
  return 0;
}

const utf8Encoder = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;

function utf8ByteLength(text) {
  return utf8Encoder ? utf8Encoder.encode(text).byteLength : text.length;
}

function summarizePipelineDescriptor(kind, phase, desc, shaderLabels) {
  const targets = Array.isArray(desc?.fragment?.targets)
    ? desc.fragment.targets.map((t) => (t && t.format ? t.format : "null"))
    : [];
  const fallbackLabel =
    (desc?.fragment?.module && shaderLabels?.get(desc.fragment.module)) ||
    (desc?.vertex?.module && shaderLabels?.get(desc.vertex.module)) ||
    (desc?.compute?.module && shaderLabels?.get(desc.compute.module)) ||
    "<unlabeled>";
  return {
    kind,
    phase,
    label: desc?.label || fallbackLabel,
    colorFormats: targets,
    depthFormat: desc?.depthStencil?.format ?? null,
    sampleCount: desc?.multisample?.count ?? 1,
  };
}

function isFiniteNonNeg(n) {
  return typeof n === "number" && Number.isFinite(n) && n >= 0;
}

export function bootStageWeights(stages) {
  if (!Array.isArray(stages) || stages.length === 0) {
    throw new RangeError("Provide a non-empty array of { name, ms } boot stages");
  }
  let totalMs = 0;
  const cleaned = stages.map((s, i) => {
    if (!s || typeof s.name !== "string" || !s.name.trim() || !isFiniteNonNeg(s.ms)) {
      throw new RangeError(`Invalid boot stage at index ${i}`);
    }
    totalMs += s.ms;
    return { name: s.name, ms: s.ms };
  });
  if (totalMs <= 0) throw new RangeError("Total boot stage duration must be positive");
  let cumulative = 0;
  return {
    totalMs,
    stages: cleaned.map((s) => {
      const share = s.ms / totalMs;
      const startPct = Number((cumulative * 100).toFixed(2));
      cumulative += share;
      const endPct = Number((cumulative * 100).toFixed(2));
      return {
        name: s.name,
        ms: s.ms,
        weightPct: Number((share * 100).toFixed(2)),
        startPct,
        endPct,
      };
    }),
  };
}

export function installWebgpuProbe(env = globalThis, options = {}) {
  if (!env || typeof env !== "object") {
    throw new TypeError("env must be an object");
  }
  if (env.__webgpuProbe && typeof env.__webgpuProbe.restore === "function") {
    return env.__webgpuProbe;
  }

  const maxDetails = Math.max(1, Number(options.maxDetails ?? 50));
  const topN = Math.max(1, Number(options.topN ?? 12));

  let phase = "boot";
  const patches = [];
  const wrappedPrototypes = [];
  const missingPrototypes = [];
  const unknownFormats = new Set();

  // Pipeline counters
  const pipelines = {
    bootRenderSync: 0,
    bootRenderAsync: 0,
    bootComputeSync: 0,
    bootComputeAsync: 0,
    runtimeCold: 0,
    runtimeColdDetails: [],
  };

  // Shader module telemetry
  const shaderHashes = new Set();
  const shaderLabels = new WeakMap();
  const shaders = {
    count: 0,
    totalBytes: 0,
    duplicateCount: 0,
    entries: [],
  };

  // Live GPU memory tracking
  const liveTextures = new Map();
  const liveBuffers = new Map();
  let liveTextureBytes = 0;
  let liveBufferBytes = 0;

  // Frame / window telemetry
  let completedFrames = 0;
  let inFrame = false;
  let windowCounters = createWindowCounters();

  function createWindowCounters() {
    return {
      writeBufferCalls: 0,
      writeBufferBytes: 0,
      writeBufferByKey: new Map(),
      renderPasses: 0,
      renderPassSummary: { withDepth: 0, withResolve: 0, colorAttachments: 0 },
      copyTextureToTexture: 0,
      submits: 0,
      commandBuffers: 0,
    };
  }

  function patchMethod(protoName, proto, methodName, wrap) {
    if (!proto || typeof proto[methodName] !== "function") return false;
    const orig = proto[methodName];
    const wrapped = wrap(orig);
    proto[methodName] = wrapped;
    patches.push({ proto, methodName, orig, wrapped });
    return true;
  }

  function recordPipeline(kind, desc) {
    if (phase === "boot") {
      if (kind === "renderSync") pipelines.bootRenderSync++;
      else if (kind === "renderAsync") pipelines.bootRenderAsync++;
      else if (kind === "computeSync") pipelines.bootComputeSync++;
      else if (kind === "computeAsync") pipelines.bootComputeAsync++;
    } else {
      pipelines.runtimeCold++;
      if (pipelines.runtimeColdDetails.length < maxDetails) {
        pipelines.runtimeColdDetails.push(summarizePipelineDescriptor(kind, phase, desc, shaderLabels));
      }
    }
  }

  // Patch GPUDevice.prototype
  const deviceProto = env.GPUDevice?.prototype;
  if (deviceProto) {
    wrappedPrototypes.push("GPUDevice");
    patchMethod("GPUDevice", deviceProto, "createRenderPipeline", (orig) => function (desc) {
      recordPipeline("renderSync", desc);
      return orig.call(this, desc);
    });
    patchMethod("GPUDevice", deviceProto, "createRenderPipelineAsync", (orig) => function (desc) {
      recordPipeline("renderAsync", desc);
      return orig.call(this, desc);
    });
    patchMethod("GPUDevice", deviceProto, "createComputePipeline", (orig) => function (desc) {
      recordPipeline("computeSync", desc);
      return orig.call(this, desc);
    });
    patchMethod("GPUDevice", deviceProto, "createComputePipelineAsync", (orig) => function (desc) {
      recordPipeline("computeAsync", desc);
      return orig.call(this, desc);
    });
    patchMethod("GPUDevice", deviceProto, "createShaderModule", (orig) => function (desc) {
      const code = typeof desc?.code === "string" ? desc.code : "";
      const bytes = utf8ByteLength(code);
      const label = desc?.label || "<unlabeled>";
      shaders.count++;
      shaders.totalBytes += bytes;
      const hash = hashSource(code);
      if (shaderHashes.has(hash)) shaders.duplicateCount++;
      else shaderHashes.add(hash);
      shaders.entries.push({ label, bytes });
      const mod = orig.call(this, desc);
      if (mod && typeof mod === "object" && desc?.label) {
        shaderLabels.set(mod, desc.label);
      }
      return mod;
    });
    patchMethod("GPUDevice", deviceProto, "createTexture", (orig) => function (desc) {
      const tex = orig.call(this, desc);
      if (tex && typeof tex === "object") {
        const info = estimateTextureBytes(desc || {});
        if (!info.knownFormat && info.format) unknownFormats.add(info.format);
        liveTextures.set(tex, {
          label: desc?.label || "<unlabeled>",
          width: info.width,
          height: info.height,
          layers: info.layers,
          format: info.format,
          samples: info.samples,
          mipLevelCount: info.mips,
          bytes: info.bytes,
        });
        liveTextureBytes += info.bytes;
      }
      return tex;
    });
    patchMethod("GPUDevice", deviceProto, "createBuffer", (orig) => function (desc) {
      const buf = orig.call(this, desc);
      if (buf && typeof buf === "object") {
        const bytes = Math.max(0, Number(desc?.size ?? 0));
        liveBuffers.set(buf, {
          label: desc?.label || "<unlabeled>",
          bytes,
          usage: desc?.usage ?? 0,
        });
        liveBufferBytes += bytes;
      }
      return buf;
    });
  } else {
    missingPrototypes.push("GPUDevice");
  }

  // Patch GPUTexture.prototype.destroy
  const texProto = env.GPUTexture?.prototype;
  if (texProto) {
    wrappedPrototypes.push("GPUTexture");
    patchMethod("GPUTexture", texProto, "destroy", (orig) => function () {
      const rec = liveTextures.get(this);
      if (rec) {
        liveTextureBytes = Math.max(0, liveTextureBytes - rec.bytes);
        liveTextures.delete(this);
      }
      return orig.call(this);
    });
  } else {
    missingPrototypes.push("GPUTexture");
  }

  // Patch GPUBuffer.prototype.destroy
  const bufProto = env.GPUBuffer?.prototype;
  if (bufProto) {
    wrappedPrototypes.push("GPUBuffer");
    patchMethod("GPUBuffer", bufProto, "destroy", (orig) => function () {
      const rec = liveBuffers.get(this);
      if (rec) {
        liveBufferBytes = Math.max(0, liveBufferBytes - rec.bytes);
        liveBuffers.delete(this);
      }
      return orig.call(this);
    });
  } else {
    missingPrototypes.push("GPUBuffer");
  }

  // Patch GPUQueue.prototype
  const queueProto = env.GPUQueue?.prototype;
  if (queueProto) {
    wrappedPrototypes.push("GPUQueue");
    patchMethod("GPUQueue", queueProto, "writeBuffer", (orig) => function (buffer, bufferOffset, data, dataOffset, size) {
      const bytes = computeWriteBufferBytes(data, dataOffset, size);
      windowCounters.writeBufferCalls++;
      windowCounters.writeBufferBytes += bytes;
      const meta = liveBuffers.get(buffer);
      const label = meta?.label || buffer?.label || "<unlabeled>";
      const bufBytes = meta?.bytes ?? buffer?.size ?? 0;
      const key = `${label}|${bufBytes}|${bytes}`;
      let agg = windowCounters.writeBufferByKey.get(key);
      if (!agg) {
        agg = { label, bufferBytes: bufBytes, writeBytes: bytes, calls: 0, totalBytes: 0 };
        windowCounters.writeBufferByKey.set(key, agg);
      }
      agg.calls++;
      agg.totalBytes += bytes;
      return orig.call(this, buffer, bufferOffset, data, dataOffset, size);
    });
    patchMethod("GPUQueue", queueProto, "submit", (orig) => function (commandBuffers) {
      windowCounters.submits++;
      windowCounters.commandBuffers += Array.isArray(commandBuffers) ? commandBuffers.length : 0;
      return orig.call(this, commandBuffers);
    });
  } else {
    missingPrototypes.push("GPUQueue");
  }

  // Patch GPUCommandEncoder.prototype
  const encoderProto = env.GPUCommandEncoder?.prototype;
  if (encoderProto) {
    wrappedPrototypes.push("GPUCommandEncoder");
    patchMethod("GPUCommandEncoder", encoderProto, "beginRenderPass", (orig) => function (desc) {
      windowCounters.renderPasses++;
      const colors = Array.isArray(desc?.colorAttachments) ? desc.colorAttachments : [];
      windowCounters.renderPassSummary.colorAttachments += colors.length;
      if (colors.some((a) => a && a.resolveTarget != null)) {
        windowCounters.renderPassSummary.withResolve++;
      }
      if (desc?.depthStencilAttachment != null) {
        windowCounters.renderPassSummary.withDepth++;
      }
      return orig.call(this, desc);
    });
    patchMethod("GPUCommandEncoder", encoderProto, "copyTextureToTexture", (orig) => function (src, dst, copySize) {
      windowCounters.copyTextureToTexture++;
      return orig.call(this, src, dst, copySize);
    });
  } else {
    missingPrototypes.push("GPUCommandEncoder");
  }

  const controller = {
    markPhase(nextPhase) {
      if (typeof nextPhase !== "string" || !nextPhase.trim()) {
        throw new TypeError("phase must be a non-empty string");
      }
      phase = nextPhase;
      return phase;
    },
    beginFrame() {
      inFrame = true;
    },
    endFrame() {
      if (inFrame) {
        completedFrames++;
        inFrame = false;
      }
    },
    resetWindow() {
      completedFrames = 0;
      inFrame = false;
      windowCounters = createWindowCounters();
    },
    snapshot(opts = {}) {
      const explicitFrames = opts.frames != null ? Number(opts.frames) : null;
      const denom = explicitFrames != null && explicitFrames > 0
        ? explicitFrames
        : (completedFrames > 0 ? completedFrames : 1);
      const framed = explicitFrames != null ? explicitFrames > 0 : completedFrames > 0;
      const round2 = (v) => Number((v / denom).toFixed(2));

      const topWriteBuffers = [...windowCounters.writeBufferByKey.values()]
        .sort((a, b) => b.totalBytes - a.totalBytes || b.calls - a.calls)
        .slice(0, topN)
        .map((e) => ({
          label: e.label,
          bufferBytes: e.bufferBytes,
          writeBytes: e.writeBytes,
          callsPerFrame: round2(e.calls),
          bytesPerFrame: round2(e.totalBytes),
        }));

      const topTextures = [...liveTextures.values()]
        .sort((a, b) => b.bytes - a.bytes)
        .slice(0, topN);

      const topBuffers = [...liveBuffers.values()]
        .sort((a, b) => b.bytes - a.bytes)
        .slice(0, topN);

      const largestShaders = [...shaders.entries]
        .sort((a, b) => b.bytes - a.bytes)
        .slice(0, topN);

      const bootTotal = pipelines.bootRenderSync + pipelines.bootRenderAsync +
        pipelines.bootComputeSync + pipelines.bootComputeAsync;

      return {
        phase,
        pipelines: {
          bootRenderSync: pipelines.bootRenderSync,
          bootRenderAsync: pipelines.bootRenderAsync,
          bootComputeSync: pipelines.bootComputeSync,
          bootComputeAsync: pipelines.bootComputeAsync,
          bootTotal,
          runtimeCold: pipelines.runtimeCold,
          runtimeColdDetails: [...pipelines.runtimeColdDetails],
          runtimeColdDetailsCapped: pipelines.runtimeCold > pipelines.runtimeColdDetails.length,
        },
        shaders: {
          count: shaders.count,
          totalBytes: shaders.totalBytes,
          uniqueCount: shaderHashes.size,
          duplicateCount: shaders.duplicateCount,
          largest: largestShaders,
        },
        frame: {
          sampledFrames: framed ? denom : 0,
          framingMode: framed ? "per-frame" : "unframed-window-total",
          avgWriteBufferCalls: round2(windowCounters.writeBufferCalls),
          avgWriteBufferBytes: round2(windowCounters.writeBufferBytes),
          avgRenderPasses: round2(windowCounters.renderPasses),
          avgCopyTextureToTexture: round2(windowCounters.copyTextureToTexture),
          avgSubmits: round2(windowCounters.submits),
          avgCommandBuffers: round2(windowCounters.commandBuffers),
          passSummary: {
            withDepthPerFrame: round2(windowCounters.renderPassSummary.withDepth),
            withResolvePerFrame: round2(windowCounters.renderPassSummary.withResolve),
            colorAttachmentsPerFrame: round2(windowCounters.renderPassSummary.colorAttachments),
          },
          topWriteBuffers,
        },
        memory: {
          liveTextures: liveTextures.size,
          texturesBytes: liveTextureBytes,
          liveBuffers: liveBuffers.size,
          buffersBytes: liveBufferBytes,
          totalVramBytes: liveTextureBytes + liveBufferBytes,
          topTextures,
          topBuffers,
        },
        coverage: {
          status: missingPrototypes.length === 0 && unknownFormats.size === 0 ? "complete" : "partial",
          wrappedPrototypes: [...wrappedPrototypes],
          missingPrototypes: [...missingPrototypes],
          unknownFormats: [...unknownFormats],
          displayLimit: topN,
        },
      };
    },
    restore() {
      for (let i = patches.length - 1; i >= 0; i--) {
        const { proto, methodName, orig, wrapped } = patches[i];
        if (proto[methodName] === wrapped) {
          proto[methodName] = orig;
        }
      }
      patches.length = 0;
      if (env.__webgpuProbe === controller) {
        delete env.__webgpuProbe;
      }
    },
  };

  env.__webgpuProbe = controller;
  return controller;
}

export function diffSnapshots(before, after, regressionTolerancePct = 5) {
  if (!before || !after || typeof before !== "object" || typeof after !== "object") {
    throw new TypeError("before and after snapshots must be objects");
  }
  if (!isFiniteNonNeg(regressionTolerancePct)) {
    throw new RangeError("regressionTolerancePct must be non-negative");
  }

  const metrics = [
    ["bootMs", (s) => s.bootMs],
    ["frame.p50Ms", (s) => s.frame?.p50Ms],
    ["frame.p95Ms", (s) => s.frame?.p95Ms],
    ["frame.p99Ms", (s) => s.frame?.p99Ms],
    ["pipelines.bootTotal", (s) => s.pipelines?.bootTotal],
    ["pipelines.bootRenderSync", (s) => s.pipelines?.bootRenderSync],
    ["pipelines.runtimeCold", (s) => s.pipelines?.runtimeCold],
    ["shaders.count", (s) => s.shaders?.count],
    ["shaders.totalBytes", (s) => s.shaders?.totalBytes],
    ["shaders.duplicateCount", (s) => s.shaders?.duplicateCount],
    ["frame.avgWriteBufferCalls", (s) => s.frame?.avgWriteBufferCalls],
    ["frame.avgWriteBufferBytes", (s) => s.frame?.avgWriteBufferBytes],
    ["frame.avgRenderPasses", (s) => s.frame?.avgRenderPasses],
    ["frame.avgCopyTextureToTexture", (s) => s.frame?.avgCopyTextureToTexture],
    ["frame.avgSubmits", (s) => s.frame?.avgSubmits],
    ["memory.texturesBytes", (s) => s.memory?.texturesBytes],
    ["memory.buffersBytes", (s) => s.memory?.buffersBytes],
    ["memory.totalVramBytes", (s) => s.memory?.totalVramBytes],
  ];

  const rows = [];
  const regressions = [];
  for (const [metric, getter] of metrics) {
    const b = getter(before);
    const a = getter(after);
    if (b == null || a == null) continue;
    if (!isFiniteNonNeg(b) || !isFiniteNonNeg(a)) {
      throw new RangeError(`Invalid metric value for ${metric}`);
    }
    const delta = a - b;
    const deltaPct = b === 0 ? (a === 0 ? 0 : Infinity) : Number(((delta / b) * 100).toFixed(2));
    rows.push({ metric, before: b, after: a, delta: Number(delta.toFixed(3)), deltaPct });
    if (metric === "pipelines.runtimeCold" && a > 0) {
      regressions.push({ metric, before: b, after: a, deltaPct, reason: "non-zero-cold-compile" });
    } else if (delta > 0 && deltaPct > regressionTolerancePct) {
      regressions.push({ metric, before: b, after: a, deltaPct, reason: "exceeded-tolerance" });
    }
  }

  return {
    status: regressions.length === 0 ? "pass" : "regressed",
    comparedMetrics: rows.length,
    rows,
    regressions,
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
    // Self-contained mock WebGPU prototype surface verifying every hook and restore().
    class MockTexture {
      destroy() {}
    }
    class MockBuffer {
      constructor(size, label) {
        this.size = size;
        this.label = label;
      }
      destroy() {}
    }
    class MockCommandEncoder {
      beginRenderPass() {
        return {};
      }
      copyTextureToTexture() {}
    }
    class MockQueue {
      writeBuffer() {}
      submit() {}
    }
    class MockDevice {
      createRenderPipeline() { return {}; }
      createRenderPipelineAsync() { return Promise.resolve({}); }
      createComputePipeline() { return {}; }
      createComputePipelineAsync() { return Promise.resolve({}); }
      createShaderModule() { return {}; }
      createTexture() { return new MockTexture(); }
      createBuffer(desc) { return new MockBuffer(desc.size, desc.label); }
    }

    const mockEnv = {
      GPUDevice: MockDevice,
      GPUTexture: MockTexture,
      GPUBuffer: MockBuffer,
      GPUQueue: MockQueue,
      GPUCommandEncoder: MockCommandEncoder,
    };

    const probe = installWebgpuProbe(mockEnv, { topN: 5 });
    const device = new MockDevice();
    const queue = new MockQueue();
    const enc = new MockCommandEncoder();

    // Boot activity: shaders (including duplicate), pipelines, textures, buffers
    const litMod = device.createShaderModule({ label: "lit_frag", code: "fn main() -> @location(0) vec4f { return vec4f(1.0); }" });
    device.createShaderModule({ label: "lit_frag_dup", code: "fn main() -> @location(0) vec4f { return vec4f(1.0); }" });
    device.createRenderPipelineAsync({ label: "main_mrt", fragment: { targets: [{ format: "rgba16float" }] }, depthStencil: { format: "depth32float" }, multisample: { count: 4 } });
    device.createRenderPipeline({ label: "shadow_sync", depthStencil: { format: "depth16unorm" } });
    const shadowTex = device.createTexture({ label: "shadow_atlas", size: [2048, 2048, 4], format: "depth32float", mipLevelCount: 1 });
    const tempTex = device.createTexture({ label: "temp_bake", size: [1024, 1024, 1], format: "rgba16float", sampleCount: 4 });
    tempTex.destroy();
    const uniformBuf = device.createBuffer({ label: "lights_ubo", size: 1408, usage: 64 });

    // Switch to live gameplay and simulate 2 frames + 1 late pipeline
    probe.markPhase("playing");
    probe.resetWindow();
    const payload = new Float32Array(352); // 1408 bytes
    for (let f = 0; f < 2; f++) {
      probe.beginFrame();
      for (let d = 0; d < 10; d++) queue.writeBuffer(uniformBuf, 0, payload);
      enc.beginRenderPass({ colorAttachments: [{ resolveTarget: {} }], depthStencilAttachment: {} });
      enc.copyTextureToTexture({}, {}, {});
      queue.submit([{}]);
      probe.endFrame();
    }
    device.createRenderPipeline({ label: "", fragment: { module: litMod, targets: [{ format: "rgba16float" }] }, depthStencil: { format: "depth32float" } });

    const snap = probe.snapshot();
    if (snap.coverage.status !== "complete") throw new Error("Expected complete coverage");
    if (snap.shaders.count !== 2 || snap.shaders.duplicateCount !== 1) throw new Error("Shader duplicate detection failed");
    if (snap.pipelines.bootTotal !== 2 || snap.pipelines.runtimeCold !== 1) throw new Error("Boot vs runtimeCold pipeline split failed");
    if (snap.pipelines.runtimeColdDetails[0].label !== "lit_frag") throw new Error("Late pipeline fallback shader label missing");
    if (snap.frame.sampledFrames !== 2 || snap.frame.avgWriteBufferCalls !== 10 || snap.frame.avgWriteBufferBytes !== 14080) {
      throw new Error(`Unexpected frame writeBuffer stats: ${JSON.stringify(snap.frame)}`);
    }
    if (snap.frame.avgCopyTextureToTexture !== 1 || snap.frame.avgRenderPasses !== 1) {
      throw new Error("Unexpected render pass / copy counters");
    }
    const expectedShadowBytes = 2048 * 2048 * 4 * 4; // 67,108,864 B
    if (snap.memory.liveTextures !== 1 || snap.memory.texturesBytes !== expectedShadowBytes) {
      throw new Error(`Unexpected live texture VRAM: ${snap.memory.texturesBytes} !== ${expectedShadowBytes}`);
    }
    if (snap.memory.buffersBytes !== 1408) throw new Error("Unexpected live buffer bytes");

    // Verify compressed format estimator (ASTC 4x4 & BC7)
    const bc7 = estimateTextureBytes({ size: [1024, 1024], format: "bc7-rgba-unorm", mipLevelCount: 2 });
    if (!bc7.knownFormat || bc7.bytes !== (256 * 256 * 16 + 128 * 128 * 16)) {
      throw new Error(`BC7 byte estimate mismatch: ${JSON.stringify(bc7)}`);
    }
    const astc = estimateTextureBytes({ size: [512, 512], format: "astc-4x4-unorm" });
    if (!astc.knownFormat || astc.bytes !== 128 * 128 * 16) {
      throw new Error(`ASTC byte estimate mismatch: ${JSON.stringify(astc)}`);
    }

    // Verify diffSnapshots catches late runtimeCold even when other metrics improve
    const cleanAfter = {
      ...snap,
      pipelines: { ...snap.pipelines, runtimeCold: 0 },
      frame: { ...snap.frame, avgWriteBufferCalls: 1, avgWriteBufferBytes: 1408 },
    };
    const improve = diffSnapshots(snap, cleanAfter);
    if (improve.status !== "pass" || improve.regressions.length !== 0) {
      throw new Error(`Expected improvement diff to pass: ${JSON.stringify(improve)}`);
    }
    const regressed = diffSnapshots(cleanAfter, snap);
    if (regressed.status !== "regressed" || !regressed.regressions.some((r) => r.metric === "pipelines.runtimeCold")) {
      throw new Error("Expected diffSnapshots to flag runtimeCold regression");
    }

    // Verify bootStageWeights sums to 100%
    const weights = bootStageWeights([{ name: "prepare", ms: 2500 }, { name: "compile", ms: 7500 }]);
    if (weights.stages[1].weightPct !== 75 || weights.stages[1].endPct !== 100) {
      throw new Error("bootStageWeights mismatch");
    }

    // Verify restore() cleanly unpatches prototypes
    shadowTex.destroy();
    uniformBuf.destroy();
    probe.restore();
    if (mockEnv.__webgpuProbe !== undefined) throw new Error("restore() did not clear env.__webgpuProbe");
    console.log("WebGPU runtime probe checks passed");
  } else if (args[0] === "--diff" && args[1] && args[2]) {
    (async () => {
      const fsMod = "node:fs/promises";
      const fs = await import(fsMod);
      const before = JSON.parse(await fs.readFile(args[1], "utf8"));
      const after = JSON.parse(await fs.readFile(args[2], "utf8"));
      const tol = args[3] != null ? Number(args[3]) : 5;
      const report = diffSnapshots(before, after, tol);
      console.log(JSON.stringify(report, null, 2));
      if (report.status === "regressed") process.exitCode = 1;
    })().catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
  } else {
    console.error("Usage: node webgpu-probe.mjs --self-test | --diff <before.json> <after.json> [tolerancePct]");
    process.exitCode = 2;
  }
}
