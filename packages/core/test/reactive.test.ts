import { describe, expect, it } from "vitest";

import { batch, computed, effect, reactive, untracked } from "@/reactive/state";

describe("explicit reactive state", () => {
  it("tracks dynamic dependencies and disposes effects", () => {
    const state = reactive({ left: 1, right: 2, useLeft: true });
    const seen: number[] = [];
    const dispose = effect(() => {
      seen.push(state.useLeft ? state.left : state.right);
    });
    state.right = 3;
    state.useLeft = false;
    state.left = 4;
    state.right = 5;
    dispose();
    state.right = 6;
    expect(seen).toEqual([1, 3, 5]);
  });

  it("settles computed diamonds once at the batch boundary", () => {
    const state = reactive({ value: 1 });
    const doubled = computed(() => state.value * 2);
    const tripled = computed(() => state.value * 3);
    const seen: number[] = [];
    const dispose = effect(() => {
      seen.push(doubled.value + tripled.value);
    });
    batch(() => {
      state.value = 2;
      state.value = 3;
    });
    expect(seen).toEqual([5, 15]);
    dispose();
  });

  it("tracks array growth, index replacement, truncation and deletion", () => {
    const state = reactive({ values: [1, 2, 3] });
    const seen: Array<[number, number | undefined, number]> = [];
    const dispose = effect(() => {
      seen.push([
        state.values.length,
        state.values[2],
        Object.keys(state.values).length,
      ]);
    });
    state.values.push(4);
    state.values[2] = 9;
    state.values.length = 1;
    delete state.values[0];
    expect(seen).toEqual([
      [3, 3, 3],
      [4, 3, 4],
      [4, 9, 4],
      [1, undefined, 1],
      [1, undefined, 0],
    ]);
    dispose();
  });

  it("preserves nested identity and leaves scene nodes and built-ins alone", () => {
    const child = { value: 1 };
    const date = new Date(0);
    const state = reactive({ child, date });
    expect(state.child).toBe(state.child);
    expect(reactive(state)).toBe(state);
    expect(reactive(child)).toBe(state.child);
    expect(state.date).toBe(date);
    expect(() => reactive(date)).toThrow("plain object or array");
  });

  it("supports untracked reads and suppresses unchanged assignments", () => {
    const state = reactive({ value: 1, ignored: 2 });
    const seen: number[] = [];
    const dispose = effect(() => {
      seen.push(state.value + untracked(() => state.ignored));
    });
    state.value = 1;
    state.ignored = 3;
    state.value = 2;
    expect(seen).toEqual([3, 5]);
    dispose();
  });

  it("tracks accessors through their receiver without exposing intermediate setter writes", () => {
    const state = reactive({
      value: 1,
      get doubled() {
        return this.value * 2;
      },
      set doubled(value: number) {
        this.value = value / 2;
      },
    });
    const seen: number[] = [];
    const dispose = effect(() => {
      seen.push(state.doubled);
    });
    state.doubled = 6;
    expect(seen).toEqual([2, 6]);
    dispose();
  });

  it("cleans up subscriptions on rerun and disposal", () => {
    const state = reactive({ value: 0 });
    let cleanups = 0;
    const dispose = effect(() => {
      state.value;
      return () => {
        cleanups++;
      };
    });
    state.value++;
    expect(cleanups).toBe(1);
    dispose();
    state.value++;
    expect(cleanups).toBe(2);
  });
});
