// Replan from the current signed velocity. Return absolute-time samples,
// including a reversal's turning point. Use metres or radians consistently.
export function strokePlan({ position, velocity = 0, target, acceleration, speedLimit }) {
  if (![position, velocity, target, acceleration, speedLimit].every(Number.isFinite) ||
      acceleration <= 0 || speedLimit <= 0 || Math.abs(velocity) > speedLimit)
    throw new RangeError("Invalid actuator state or limits");
  const sign = Math.sign(target - position) || Math.sign(velocity) || 1;
  const u = sign * velocity;
  const distance = Math.abs(target - position);
  const stopDistance = Math.max(0, u) ** 2 / (2 * acceleration);
  if (distance + 1e-12 < stopDistance) throw new RangeError("Target inside braking distance");
  const peak = Math.min(speedLimit, Math.sqrt(acceleration * distance + u*u / 2));
  const ramp = Math.max(0, (peak - u) / acceleration);
  const coast = Math.max(0, distance - (peak*peak - u*u / 2) / acceleration);
  const brake = ramp + (peak ? coast / peak : 0);
  const duration = brake + peak / acceleration;
  const turn = u < 0 ? -u / acceleration : null;
  function sample(t) {
    if (!Number.isFinite(t) || t < 0) throw new RangeError("Expected elapsed seconds");
    if (t >= duration) return {position:target, velocity:0};
    if (t < ramp) return {
      position:position + sign * t * (u + acceleration*t/2),
      velocity:sign * (u + acceleration*t),
    };
    const remaining = duration - t;
    const speed = t < brake ? peak : remaining * acceleration;
    const left = t < brake ? peak * (brake - t) + peak*peak / (2*acceleration)
      : speed * remaining/2;
    return {position:target - sign*left, velocity:sign*speed};
  }
  return {duration, turn, ramp, brake, sample};
}

// Fall back to the entry path on Node versions without import.meta.main.
const isMain = typeof process !== "undefined" && process.argv?.[1] &&
  (import.meta.main ??
    decodeURIComponent(new URL(import.meta.url).pathname) ===
      process.argv[1].replace(/\\/g, "/").replace(/^([A-Za-z]:)/, "/$1"));
if (isMain && process.argv[2] === "--self-test") {
  const limits = { acceleration:2, speedLimit:1 };
  const full = strokePlan({...limits, position:0, target:2});
  if (full.duration !== 2.5 || full.sample(1).velocity !== 1) throw new Error("Invalid cruise");
  const reverse = strokePlan({...limits, ...full.sample(1), target:0});
  const before = full.sample(1), after = reverse.sample(0);
  if (before.position !== after.position || before.velocity !== after.velocity)
    throw new Error("Discontinuity on reversal");
  if (reverse.turn !== .5 || reverse.sample(reverse.turn).position !== 1 ||
      reverse.sample(10).position !== 0 || reverse.sample(10).velocity !== 0)
    throw new Error("Invalid turning point or stop");
  const short = strokePlan({...limits, position:0, target:0.125});
  if (short.duration !== .5 || short.brake !== short.ramp ||
      strokePlan({...limits, position:1, target:1}).duration !== 0)
    throw new Error("Invalid short stroke");
  console.log("Actuator stroke checks passed");
}
