import { beforeEach, describe, expect, it, vi } from "vitest";

import { Animate } from "@/animate/animate";
import { animate } from "@/animate/scope";
import { Window } from "@/animate/window";
import { Status } from "@/interact/status";
import { Line } from "@/node/path/line";
import { Rect } from "@/node/shape/rect";
import {
  batch,
  computed,
  effect,
  reactive,
  signal,
  untracked,
} from "@/reactive/state";

const linear = (time: number) => time;
const attribute = (node: Rect | Line, key: string) =>
  Number(
    node.getRootRenderNode().element().getAttribute(key) ??
      (key === "opacity" ? 1 : 0),
  );

beforeEach(() => {
  vi.spyOn(Status, "updateFrameStatus").mockImplementation(() => {});
  Animate.startNewFrame();
  Animate.currentTimestamp = 1000;
  Window.ACTION_DELAY = 0;
  Window.SHOULD_INTERP = true;
});

function stage(): void {
  Animate.forceToFinish();
  Animate.startNewFrame();
}

describe("explicit animation boundaries", () => {
  it("places outside assignments immediately and only interpolates assignments between start and end", () => {
    const rect = new Rect({ opacity: 0 });
    stage();
    rect.setX(100).setY(50);
    rect
      .startAnimate({ duration: 100, easing: linear })
      .setOpacity(1)
      .endAnimate();
    rect.setWidth(80);
    const list = Animate.currentActionList;
    for (const key of ["x", "y", "width"])
      expect(list.actionsMap.get(rect)[key][0].r).toBe(0);
    list.firstTick();
    list.tick(1000);
    for (const elapsed of [25, 50, 75, 100]) {
      list.tick(1000 + elapsed);
      expect(attribute(rect, "x")).toBe(100);
      expect(attribute(rect, "width")).toBe(80);
      expect(attribute(rect, "opacity")).toBeCloseTo(elapsed / 100);
    }
  });

  it("carries source timing through listeners without leaking it to unrelated or later assignments", () => {
    const source = new Rect();
    const follower = new Rect();
    const last = new Rect();
    const unrelated = new Rect();
    source.onAttributeChanged("x", (value: number) =>
      follower.setX(value + 10),
    );
    follower.onAttributeChanged("x", (value: number) => last.setX(value + 10));
    source.setX(0);
    stage();
    source
      .startAnimate({ delay: 20, duration: 100, easing: linear })
      .setX(100)
      .endAnimate();
    unrelated.setX(200);
    source.setY(50);
    const list = Animate.currentActionList;
    for (const node of [source, follower, last]) {
      const action = list.actionsMap.get(node).x[0];
      expect([action.l, action.r, action.timingFunction]).toEqual([
        20,
        120,
        linear,
      ]);
    }
    expect(list.actionsMap.get(source).y[0].r).toBe(0);
    expect(list.actionsMap.get(unrelated).x[0].r).toBe(0);
    list.firstTick();
    list.tick(1000);
    list.tick(1020);
    list.tick(1070);
    expect([
      attribute(source, "x"),
      attribute(follower, "x"),
      attribute(last, "x"),
    ]).toEqual([50, 60, 70]);
    list.forceToFinish();
    list.rollback().forceToFinish();
    list.replay().forceToFinish();
    expect(attribute(last, "x")).toBe(120);
  });

  it("lets an explicitly timed output override listener timing and restores context after errors", () => {
    const source = new Rect();
    const output = new Rect();
    source.onAttributeChanged("x", (value: number) => output.setX(value));
    output.startAnimate({ duration: 40 });
    source.startAnimate({ duration: 100 }).setX(100).endAnimate();
    expect(Animate.currentActionList.actionsMap.get(output).x[0].r).toBe(40);
    source.onAttributeChanged("y", () => {
      throw new Error("listener failed");
    });
    expect(() => source.startAnimate().setY(100)).toThrow("listener failed");
    const unrelated = new Rect();
    unrelated.setX(300);
    expect(Animate.currentActionList.actionsMap.get(unrelated).x[0].r).toBe(0);
  });

  it("restores inherited timing and easing after sub-animations, with or without a local override", () => {
    const rect = new Rect();
    const line = new Line({ x1: 10, y1: 10, x2: 100, y2: 10 });
    stage();
    animate({ duration: 100, easing: linear }, () => {
      rect.appear();
      line.pointStoT();
    });
    rect.setX(200);
    line.setX1(20);
    expect(rect.duration()).toBe(0);
    expect(line.duration()).toBe(0);
    expect(Animate.currentActionList.actionsMap.get(rect).x[0].r).toBe(0);
    expect(Animate.currentActionList.actionsMap.get(line).x1[0].r).toBe(0);
    stage();
    rect.startAnimate({ delay: 30, duration: 200, easing: linear });
    rect.startSubAnimate().subAnimate(0, 0.5).setX(300).endSubAnimate();
    expect([rect.delay(), rect.duration(), rect.getTimingFunction()]).toEqual([
      30,
      200,
      linear,
    ]);
    rect.endAnimate();
  });

  it("retains a source listener's timing across an outer reactive batch and computed diamonds", () => {
    const source = new Rect();
    const state = reactive({ x: 0 });
    const doubled = computed(() => state.x * 2);
    const tripled = computed(() => state.x * 3);
    const output = new Rect();
    const dispose = effect(() => {
      output.setX(doubled.value + tripled.value);
    });
    source.onAttributeChanged("x", (value: number) => {
      state.x = value;
    });
    stage();
    batch(() =>
      source
        .startAnimate({ delay: 20, duration: 100, easing: linear })
        .setX(10)
        .endAnimate(),
    );
    const list = Animate.currentActionList;
    const action = list.actionsMap.get(output).x[0];
    expect([action.source, action.target, action.l, action.r]).toEqual([
      0, 50, 20, 120,
    ]);
    list.firstTick();
    list.tick(1000);
    list.tick(1020);
    list.tick(1070);
    expect(attribute(output, "x")).toBe(25);
    stage();
    state.x = 20;
    expect(Animate.currentActionList.actionsMap.get(output).x[0].r).toBe(0);
    dispose();
  });

  it("retains each effect's own timing when different animate scopes settle in one batch", () => {
    const left = signal(0);
    const right = signal(0);
    const first = new Rect();
    const second = new Rect();
    const stopFirst = effect(() => {
      first.setX(left.value);
    });
    const stopSecond = effect(() => {
      second.setX(right.value);
    });
    stage();
    batch(() => {
      animate({ duration: 100 }, () => {
        left.value = 10;
      });
      animate({ duration: 300 }, () => {
        right.value = 30;
      });
    });
    expect(Animate.currentActionList.actionsMap.get(first).x[0].r).toBe(100);
    expect(Animate.currentActionList.actionsMap.get(second).x[0].r).toBe(300);
    stopFirst();
    stopSecond();
  });

  it("rejects ambiguous reactive output timing but accepts an explicit output interval", () => {
    const left = signal(0);
    const right = signal(0);
    const output = new Rect();
    const dispose = effect(() => {
      output.setX(left.value + right.value);
    });
    stage();
    expect(() =>
      batch(() => {
        animate({ duration: 100 }, () => {
          left.value = 10;
        });
        animate({ duration: 300 }, () => {
          right.value = 30;
        });
      }),
    ).toThrow("timing conflict");
    expect(Animate.currentActionList.actionsMap.has(output)).toBe(false);
    expect(output.x).toBe(0);
    output.startAnimate({ duration: 200 });
    batch(() => {
      animate({ duration: 100 }, () => {
        left.value = 20;
      });
      animate({ duration: 300 }, () => {
        right.value = 60;
      });
    });
    expect(Animate.currentActionList.actionsMap.get(output).x[0].r).toBe(200);
    dispose();
  });

  it("does not let cached computed, peek or untracked reads add timing dependencies", () => {
    const source = signal(0);
    const ignored = signal(0);
    const derived = computed(() => source.value * 2);
    expect(derived.value).toBe(0);
    const output = new Rect();
    const dispose = effect(() => {
      output.setX(
        derived.value + ignored.peek() + untracked(() => ignored.value),
      );
    });
    stage();
    batch(() => {
      animate({ duration: 100 }, () => {
        source.value = 10;
      });
      animate({ duration: 300 }, () => {
        ignored.value = 30;
      });
    });
    expect(Animate.currentActionList.actionsMap.get(output).x[0].r).toBe(100);
    dispose();
  });
  it("uses current dynamic computed dependencies when choosing timing", () => {
    const state = reactive({ useLeft: true, left: 0, right: 0 });
    const value = computed(() => (state.useLeft ? state.left : state.right));
    const output = new Rect();
    const dispose = effect(() => {
      output.setX(value.value);
    });
    stage();
    batch(() => {
      animate({ duration: 100 }, () => {
        state.left = 10;
      });
      animate({ duration: 300 }, () => {
        state.useLeft = false;
        state.right = 30;
      });
    });
    expect(Animate.currentActionList.actionsMap.get(output).x[0].r).toBe(300);
    dispose();
  });

  it("rejects mixed timings on one signal and preserves timing through subscriptions", () => {
    const state = signal(0);
    const output = new Rect();
    const derived = computed(() => state.value * 2);
    const dispose = derived.subscribe((value) => {
      output.setX(value);
    });
    stage();
    batch(() =>
      animate({ duration: 100 }, () => {
        state.value = 10;
      }),
    );
    expect(Animate.currentActionList.actionsMap.get(output).x[0].r).toBe(100);
    stage();
    expect(() =>
      batch(() => {
        animate({ duration: 100 }, () => {
          state.value = 20;
        });
        animate({ duration: 300 }, () => {
          state.value = 30;
        });
      }),
    ).toThrow("timing conflict");
    dispose();
  });

  it("implements draw-in as ordinary dash assignments without animating endpoints or leaking timing", () => {
    const line = new Line({ x1: 100, y1: 50, x2: 200, y2: 50 });
    stage();
    line.setStrokeDashArray([0, 100]);
    line
      .startAnimate({ duration: 100, easing: linear })
      .setStrokeDashArray([100, 0])
      .endAnimate();
    line.setOpacity(0.5);
    const list = Animate.currentActionList;
    list.firstTick();
    list.tick(1000);
    list.tick(1050);
    expect(
      line.getRootRenderNode().element().getAttribute("stroke-dasharray"),
    ).toBe("50 50");
    expect([attribute(line, "x1"), attribute(line, "x2")]).toEqual([100, 200]);
    expect(attribute(line, "opacity")).toBe(0.5);
  });
});
