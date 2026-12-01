// electron/intelligence/memory/HindsightRetainQueue.ts
//
// Spec Phase 16 — async retain queue. retain() must NEVER block the live answer path
// (rule #4) and must NOT retain every partial STT chunk synchronously (rule #5). This
// queue buffers retain items and drains them on a background microtask with a bounded
// concurrency of 1 (ordered, gentle) — so the live path just enqueues and moves on.
//
// Pure orchestration; the actual retain work is the injected worker. Never throws into
// the caller.

import type { RetainItem } from './MemoryProvider';

export class HindsightRetainQueue {
  private q: { item: RetainItem; signal?: AbortSignal }[] = [];
  private drainPromise?: Promise<void>;
  private readonly maxQueue: number;

  constructor(private worker: (item: RetainItem, signal?: AbortSignal) => Promise<void>, maxQueue = 500) {
    this.maxQueue = maxQueue;
  }

  /** Enqueue an item and kick the drain on a microtask. Returns immediately. */
  enqueue(item: RetainItem, signal?: AbortSignal): void {
    try {
      if (signal?.aborted) return;
      if (this.q.length >= this.maxQueue) this.q.shift(); // drop oldest under pressure
      this.q.push({ item: { ...item, scope: { ...item.scope }, metadata: item.metadata ? { ...item.metadata } : undefined, timestamp: item.timestamp ?? Date.now() }, signal });
      // Schedule drain without blocking — microtask, not awaited.
      void this.drain();
    } catch { /* never throw */ }
  }

  /** Drain the queue, one item at a time. Safe to call repeatedly. */
  drain(): Promise<void> {
    if (this.drainPromise) return this.drainPromise;
    this.drainPromise = Promise.resolve().then(async () => {
      while (this.q.length > 0) {
        const { item, signal } = this.q.shift()!;
        if (signal?.aborted) continue;
        try { await this.worker(item, signal); } catch { /* a failed item never stops the queue */ }
      }
    }).finally(() => { this.drainPromise = undefined; });
    return this.drainPromise;
  }

  get depth(): number { return this.q.length; }
}
