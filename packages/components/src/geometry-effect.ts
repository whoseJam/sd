import type { Signal } from "@whosejam/sd-core";

import { SDNode, effect, signal, untracked } from "@whosejam/sd-core";

type Field = { read: () => number; value: Signal<number> };
let reads: Set<GeometryReads> | undefined;

export function untrackedGeometry<T>(callback: () => T): T {
  const previous = reads;
  reads = undefined;
  try {
    return untracked(callback);
  } finally {
    reads = previous;
  }
}

export class GeometryReads {
  private fields = new Map<string, Field>();
  private references = 0;
  private stop?: () => void;
  read(key: string, calculate: () => number): number {
    if (!reads) return calculate();
    let field = this.fields.get(key);
    if (!field) {
      const initial = untracked(calculate);
      if (!Number.isFinite(initial))
        throw new RangeError(`Reactive geometry ${key} must be finite`);
      field = { read: calculate, value: signal(initial) };
      this.fields.set(key, field);
    }
    reads.add(this);
    return field.value.value;
  }
  retain(): void {
    if (this.references++ === 0) {
      this.stop = SDNode.observeAuthoring(() => this.refresh());
      try {
        this.refresh();
      } catch (error) {
        this.stop();
        this.stop = undefined;
        this.references--;
        throw error;
      }
    }
  }
  release(): void {
    if (--this.references === 0) {
      this.stop?.();
      this.stop = undefined;
    }
  }
  private refresh(): void {
    const previous = reads;
    reads = undefined;
    try {
      untracked(() => {
        for (const field of this.fields.values()) {
          const value = field.read(),
            old = field.value.peek();
          if (!Number.isFinite(value))
            throw new RangeError("Reactive geometry must be finite");
          // Translated AABBs can differ by a few ulps without changing size.
          if (
            Math.abs(value - old) >
            1e-10 * Math.max(1, Math.abs(value), Math.abs(old))
          )
            field.value.value = value;
        }
      });
    } finally {
      reads = previous;
    }
  }
}

export function geometryEffect(callback: () => void): () => void {
  let subscribed = new Set<GeometryReads>();
  let stop: () => void;
  try {
    stop = effect(() => {
      const previous = reads;
      const current = new Set<GeometryReads>();
      reads = current;
      try {
        callback();
      } finally {
        reads = previous;
      }
      for (const source of current)
        if (!subscribed.has(source)) source.retain();
      for (const source of subscribed)
        if (!current.has(source)) source.release();
      subscribed = current;
    });
  } catch (error) {
    for (const source of subscribed) source.release();
    throw error;
  }
  return () => {
    stop();
    for (const source of subscribed) source.release();
    subscribed.clear();
  };
}
