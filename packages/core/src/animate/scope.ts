import type { AnimationOptions } from "@/animate/timing";

import { normalizeTiming, withAnimationTimings } from "@/animate/timing";
import { batch } from "@/reactive/state";

export { animationOptions } from "@/animate/timing";
export type { AnimationOptions } from "@/animate/timing";

interface PendingAttribute {
  delay: number;
  duration: number;
  source: unknown;
  commit: (source: unknown) => void;
}

interface AnimationScope {
  pending: Map<object, Map<string, PendingAttribute[]>>;
}

let currentScope: AnimationScope | undefined;

export function deferAttribute<T>(
  target: object,
  key: string,
  source: T,
  delay: number,
  duration: number,
  commit: (source: T) => void,
): void {
  if (!currentScope) {
    commit(source);
    return;
  }
  let attributes = currentScope.pending.get(target);
  if (!attributes) {
    attributes = new Map();
    currentScope.pending.set(target, attributes);
  }
  const pending = attributes.get(key) ?? [];
  const previous = pending.at(-1);
  const sameInterval =
    previous?.delay === delay && previous.duration === duration;
  const next: PendingAttribute = {
    delay,
    duration,
    source: sameInterval ? previous.source : source,
    commit: (initial) => commit(initial as T),
  };
  if (sameInterval) pending[pending.length - 1] = next;
  else pending.push(next);
  attributes.set(key, pending);
}

export function animate(options: AnimationOptions, changes: () => void): void {
  if (currentScope)
    throw new Error(
      "animate() scopes cannot be nested; use node.startAnimate() for timing overrides",
    );
  for (const [name, value] of [
    ["duration", options.duration],
    ["delay", options.delay],
  ] as const) {
    if (value !== undefined && (!Number.isFinite(value) || value < 0))
      throw new RangeError(`${name} must be finite and non-negative`);
  }
  const scope: AnimationScope = {
    pending: new Map(),
  };
  currentScope = scope;
  try {
    const result: unknown = withAnimationTimings(
      [normalizeTiming(options)],
      () => batch(changes),
    );
    if (
      result &&
      typeof result === "object" &&
      typeof Reflect.get(result, "then") === "function"
    )
      throw new TypeError(
        "animate() requires synchronous changes; put await pause() between animate calls",
      );
  } finally {
    currentScope = undefined;
    for (const attributes of scope.pending.values()) {
      for (const pending of attributes.values())
        for (const instruction of pending)
          instruction.commit(instruction.source);
    }
  }
}

export function animateDerived(
  options: AnimationOptions,
  changes: () => void,
): void {
  if (!currentScope) return animate(options, changes);
  for (const value of [options.delay, options.duration])
    if (value !== undefined && (!Number.isFinite(value) || value < 0))
      throw new RangeError("Animation timing must be finite and non-negative");
  const result: unknown = withAnimationTimings([normalizeTiming(options)], () =>
    batch(changes),
  );
  if (
    result &&
    typeof result === "object" &&
    typeof Reflect.get(result, "then") === "function"
  )
    throw new TypeError("Animation changes must be synchronous");
}
