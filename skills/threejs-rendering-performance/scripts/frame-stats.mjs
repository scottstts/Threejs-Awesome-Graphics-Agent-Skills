// One row per presented frame. Missing stage times stay missing.
export function frameStats(rows, budgetMs = 1000 / 60) {
  if (!Array.isArray(rows) || !rows.length || !Number.isFinite(budgetMs) || budgetMs <= 0)
    throw new RangeError("provide frames and a positive millisecond budget");
  function stage(key) {
    const values = [];
    rows.forEach((row, i) => {
      const ms = row[key];
      if (ms == null) return;
      if (!Number.isFinite(ms) || ms < 0) throw new RangeError(key + " at frame " + i);
      values.push({frame:row.frame ?? i, ms});
    });
    values.sort((a,b)=>a.ms-b.ms);
    const count = values.length;
    const quantile = p => values[Math.ceil(p * count) - 1]?.ms ?? null;
    return {count, missing:rows.length-count, p50:quantile(.5), p95:quantile(.95),
      p99:quantile(.99), worst:values.at(-1) ?? null,
      overBudget:count ? values.filter(v=>v.ms>budgetMs).length : null};
  }
  return {budgetMs, frame:stage("frameMs"), cpu:stage("cpuMs"), gpu:stage("gpuMs")};
}

export function pixelBudget(width,height,ratio,maxPixels) {
  if (![width,height,ratio,maxPixels].every(n=>Number.isFinite(n)&&n>0) || maxPixels<1)
    throw new RangeError("invalid view or budget");
  const scale=Math.min(ratio,Math.sqrt(maxPixels/(width*height)));
  const w=Math.min(Math.floor(maxPixels),Math.max(1,Math.floor(width*scale)));
  const h=Math.min(Math.floor(maxPixels/w),Math.max(1,Math.floor(height*scale)));
  return {width:w,height:h,pixels:w*h};
}

// Fall back to the entry path on Node versions without import.meta.main.
const isMain = typeof process !== "undefined" && process.argv?.[1] &&
  (import.meta.main ??
    decodeURIComponent(new URL(import.meta.url).pathname) ===
      process.argv[1].replace(/\\/g, "/").replace(/^([A-Za-z]:)/, "/$1"));
if (isMain && process.argv[2] === "--self-test") {
  const times=frameStats([{frameMs:12,cpuMs:3},{frame:8,frameMs:42,gpuMs:15},{frameMs:10}]);
  if (times.frame.p50 !== 12 || times.frame.worst.frame !== 8 || times.frame.overBudget !== 1)
    throw new Error("Incorrect timing statistics");
  if (times.gpu.missing !== 2 || frameStats([{}]).gpu.p95 !== null)
    throw new Error("Missing GPU coverage");
  const view = pixelBudget(1920,1080,2,2073600);
  if (view.width !== 1920 || view.height !== 1080 || view.pixels !== 2073600 ||
      pixelBudget(1,9000,2,100).pixels !== 100) throw new Error("Incorrect pixel budget");
  console.log("Frame statistics checks passed");
}
