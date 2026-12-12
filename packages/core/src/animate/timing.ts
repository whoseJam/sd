import type { SDEasingFunction } from "@/math/easing-function";

import { EasingFunction } from "@/math/easing-function";

export interface AnimationOptions {
  duration?: number;
  delay?: number;
  easing?: SDEasingFunction;
}

export interface AnimationTiming {
  delay: number;
  duration: number;
  easing: (time: number) => number;
}

type TimingSource =
  | readonly AnimationTiming[]
  | (() => readonly AnimationTiming[]);
let currentTimings: TimingSource | undefined;

export function normalizeTiming(options?: AnimationOptions): AnimationTiming {
  return {
    delay: options?.delay ?? 0,
    duration: options ? (options.duration ?? 300) : 0,
    easing: EasingFunction.toEasingFunction(options?.easing),
  };
}

export function sameTiming(
  left: AnimationTiming,
  right: AnimationTiming,
): boolean {
  return (
    left.delay === right.delay &&
    left.duration === right.duration &&
    (left.duration === 0 || left.easing === right.easing)
  );
}

export function captureTimings(): readonly AnimationTiming[] {
  return (
    (typeof currentTimings === "function"
      ? currentTimings()
      : currentTimings) ?? [normalizeTiming()]
  );
}

export function animationOptions(): AnimationTiming | undefined {
  if (!currentTimings) return undefined;
  const timings = captureTimings();
  if (timings.length > 1)
    throw new Error(
      "Reactive animation timing conflict; split the batch or explicitly set the output node's timing",
    );
  return timings[0];
}

export function withAnimationTimings<T>(
  timings: TimingSource,
  changes: () => T,
): T {
  const previous = currentTimings;
  currentTimings = timings;
  try {
    return changes();
  } finally {
    currentTimings = previous;
  }
}
