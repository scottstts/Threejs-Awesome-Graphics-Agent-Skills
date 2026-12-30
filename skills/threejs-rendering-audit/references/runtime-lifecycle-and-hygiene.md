# Runtime lifecycle and resource hygiene

Use this reference to audit startup, abort handling, scene transitions,
resize/visibility recovery, worker teardown, and disposal paths in Three.js
WebGPU applications so long sessions, fast retries, and failures never leak GPU
memory, JS heaps, or stuck input/render states.

## Contents

- Iterative scene transitions and heap release
- Async abort, worker, and promise-cache hygiene
- Viewport resize, visibility, and pointer-lock recovery
- Idempotent disposal and shared resource refcounts
- Diagnostics and failure tests

## Iterative scene transitions and heap release

When an application transitions between worlds, levels, or full renderer
rebuilds, **never** recurse from `runWorld()` into `runWorld()` via `await`:

```js
// Leak: recursive transition pins every prior world's scene, textures, and closures
// async function start(worldId) { const next = await runWorld(worldId); return start(next); }

// Clean: iterative loop drops the previous scope before allocating the next world
export async function runSession(initialWorld, lifetimeSignal) {
  let nextWorld = initialWorld;
  while (nextWorld && !lifetimeSignal.aborted) {
    const visit = new AbortController();
    const onLifetimeAbort = () => visit.abort(lifetimeSignal.reason);
    lifetimeSignal.addEventListener("abort", onLifetimeAbort, {
      once: true,
      signal: visit.signal,
    });
    try {
      nextWorld = await runWorld(nextWorld, visit.signal);
    } finally {
      visit.abort(); // removes abort listeners and cancels visit-scoped work
    }
  }
}
```

- Scope per-visit abort listeners with `{ once: true, signal: visit.signal }` so
  repeated transitions cannot accumulate listeners on a long-lived controller.
- Dispose the outgoing world's render targets, geometries, materials, textures,
  and workers **before** allocating the incoming world's GPU resources so peak
  VRAM does not double across transitions.

## Async abort, worker, and promise-cache hygiene

1. **Check `signal.aborted` before work and after every `await`:** Fatal GPU
   device loss or user cancellation can fire while a boot step awaits a fetch,
   worker message, shader compile, or paint frame. Call
   `signal.throwIfAborted()` immediately after every `await` so a cancelled
   boot cannot drop the loading overlay over a failed renderer or spawn late
   workers.
2. **Terminate workers on abort, error, and `onmessageerror`:** Propagate
   `AbortSignal` to every geometry, texture-transcoding, or simulation worker
   pool. Always attach both `onerror` and `onmessageerror` handlers, remove
   abort listeners when a job settles, and terminate temporary boot-only worker
   pools as soon as startup completes.
3. **Never poison caches with rejected promises:** When memoizing fetched pack
   entries, textures, or decoded assets in a `Map<key, Promise>`, evict the key
   in `.catch()` so transient network errors do not fail all subsequent retries
   permanently:

```js
export function loadCached(cache, key, loader) {
  let pending = cache.get(key);
  if (!pending) {
    pending = Promise.resolve().then(loader).catch((err) => {
      if (cache.get(key) === pending) cache.delete(key);
      throw err;
    });
    cache.set(key, pending);
  }
  return pending;
}
```

4. **Keep parallel boot promises observed inside one error chain:** When
   overlapping independent fetches or worker jobs during startup, attach error
   handling (or `Promise.all` / `Promise.allSettled` inside the boot sequence)
   so an early failure in a background task cannot surface as an unhandled
   rejection or leave boot hanging.

## Viewport resize, visibility, and pointer-lock recovery

- **Cancel queued resize `requestAnimationFrame` callbacks:** Any coalesced
  `ResizeObserver` / `window.resize` helper must store its pending rAF handle,
  cancel it on teardown, and guard the callback against `disposed` / `failed`
  state so a late resize never touches a destroyed renderer or pipeline.
- **Capture resizes occurring during boot:** Record the initial viewport width,
  height, and DPR returned by GPU initialization, and compare against current
  dimensions once boot finishes — queueing an immediate resize if the window
  resized or moved displays under the loading screen.
- **Guard transient `0×0` viewports:** Collapsed tabs, split-pane drags, or
  hidden iframes can report `0` CSS width/height. Skip rendering collapsed
  views or clamp every attachment dimension and reciprocal divisor with
  `Math.max(1, ...)` so `aspect`, mip chains, and projection matrices never
  divide by zero.
- **Reset pipeline and temporal state on resize:** Recreate size-dependent
  render targets together, call `pipeline.reset()` (or equivalent) when
  attachments change, and clear temporal/TAA histories so stale resolution
  buffers never smear across the first post-resize frame.
- **Clean `visibilitychange` and pointer-lock state:** Remove
  `visibilitychange`, `blur`, and `pointerlockchange` listeners in both
  `dispose()` and `fail()`. When `blur` or `visibilitychange` pauses a session
  while a pointer-lock transition (`unlocking` / `locking`) is pending, reset
  the transition flag so returning to the tab cannot permanently wedge input
  re-entry.

## Idempotent disposal and shared resource refcounts

- **Guard every `dispose()` handle against double disposal:** Shared resource
  pools (such as a shared KTX2 transcoder pool or ref-counted shared geometry
  between two scene instances) must track a per-handle `closed` boolean before
  decrementing `pool.users`; otherwise calling `dispose()` twice tears down a
  resource still owned by active consumers.
- **Clear module-level singletons on dispose:** Reset any module-scoped active
  node reference (such as an active sun shadow node or shared uniform binding
  fallback) inside `dispose()` so remounting in tests or hot reloads cannot
  hold references to a dead `WebGPURenderer` device.
- **Free temporary GPU targets inside `finally`:** One-off boot bake targets
  (tile shadow targets, reduction buffers, PMREM scratch quads) must be
  disposed immediately after readback/copy inside `finally` rather than waiting
  for full app teardown.

## Diagnostics and failure tests

Exercise every lifecycle edge path deterministically before sign-off:

```text
abort mid-boot               abort at fetch, worker, compile, and warmup; verify 0 leaked workers/listeners
double dispose               call dispose() twice on handles and pools; verify refcounts stay >= 0 and no throw
repeated scene reload        cycle worlds 3+ times; confirm GPU buffer/texture counts and JS heap return to baseline
resize during boot & 0x0     resize while loading and collapse to 0x0; verify finite camera matrices and clean recovery
blur during pointer lock     trigger blur/visibilitychange mid-lock; verify clean resume without stuck flags
transient asset failure      reject a cached fetch once, then succeed; verify cache does not replay stale rejection
```
