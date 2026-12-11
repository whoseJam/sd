import type { ReadonlySignal, SignalOptions } from "@preact/signals-core";

import {
  Signal,
  batch as signalBatch,
  computed as signalComputed,
  effect as signalEffect,
  untracked as signalUntracked,
} from "@preact/signals-core";

import type { AnimationTiming } from "@/animate/timing";

import {
  captureTimings,
  sameTiming,
  withAnimationTimings,
} from "@/animate/timing";

interface Dependency {
  version: number;
  timings: readonly AnimationTiming[];
  epoch?: object;
}

type Reads = Map<Dependency, number>;
let reads: Reads | undefined;
let batchEpoch: object | undefined;

function distinctTimings(
  timings: readonly AnimationTiming[],
): AnimationTiming[] {
  return timings.filter(
    (timing, index) =>
      !timings.slice(0, index).some((other) => sameTiming(timing, other)),
  );
}

function collect<T>(dependencies: Reads, callback: () => T): T {
  const previous = reads;
  reads = dependencies;
  try {
    return callback();
  } finally {
    reads = previous;
  }
}

export function untracked<T>(callback: () => T): T {
  const previous = reads;
  reads = undefined;
  try {
    return signalUntracked(callback);
  } finally {
    reads = previous;
  }
}

export function batch<T>(callback: () => T): T {
  const previous = batchEpoch;
  batchEpoch ??= {};
  try {
    return signalBatch(callback);
  } finally {
    batchEpoch = previous;
  }
}

class TimedSignal<T> extends Signal<T> {
  private dependency: Dependency = { version: 0, timings: [] };

  override get value(): T {
    const value = super.value;
    reads?.set(this.dependency, this.dependency.version);
    return value;
  }

  override set value(value: T) {
    if (Object.is(this.peek(), value)) return;
    const dependency = this.dependency;
    dependency.timings = distinctTimings([
      ...(batchEpoch && dependency.epoch === batchEpoch
        ? dependency.timings
        : []),
      ...captureTimings(),
    ]);
    dependency.version++;
    dependency.epoch = batchEpoch;
    super.value = value;
  }

  override peek(): T {
    return untracked(() => super.value);
  }

  override subscribe(callback: (value: T) => void): () => void {
    return effect(() => {
      const value = this.value;
      untracked(() => callback(value));
    });
  }
}

export function signal<T>(value: T, options?: SignalOptions<T>): Signal<T>;
export function signal<T = undefined>(): Signal<T | undefined>;
export function signal<T>(
  value?: T,
  options?: SignalOptions<T>,
): Signal<T | undefined> {
  return new TimedSignal(value, options);
}

export function computed<T>(
  callback: () => T,
  options?: SignalOptions<T>,
): ReadonlySignal<T> {
  let dependencies: Reads = new Map();
  const result = signalComputed(() => {
    dependencies = new Map();
    return collect(dependencies, callback);
  }, options);
  const wrapped = new Proxy(result, {
    get(target, key, receiver) {
      if (key === "value") {
        const value = target.value;
        for (const [dependency, version] of dependencies)
          reads?.set(dependency, version);
        return value;
      }
      if (key === "peek") return peek;
      if (key === "subscribe") return subscribe;
      return Reflect.get(target, key, receiver);
    },
  });
  const peek = () => untracked(() => wrapped.value);
  const subscribe = (callback: (value: T) => void) =>
    effect(() => {
      const value = wrapped.value;
      untracked(() => callback(value));
    });
  return wrapped;
}

export const effect: typeof signalEffect = (callback, options) => {
  let dependencies: Reads | undefined;
  return signalEffect(function () {
    const previous = dependencies;
    const current: Reads = new Map();
    dependencies = current;
    const inherited = captureTimings();
    const resolveTiming = () => {
      const timings = distinctTimings(
        [...current]
          .filter(
            ([dependency, version]) =>
              previous &&
              (previous.has(dependency)
                ? previous.get(dependency) !== version
                : batchEpoch && dependency.epoch === batchEpoch),
          )
          .flatMap(([dependency]) => [...dependency.timings]),
      );
      return timings.length ? timings : inherited;
    };
    const cleanup = withAnimationTimings(resolveTiming, () =>
      collect(current, () => callback.call(this)),
    );
    return typeof cleanup === "function" ? () => untracked(cleanup) : undefined;
  }, options);
};
