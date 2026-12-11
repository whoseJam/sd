import { beforeEach, describe, expect, it, vi } from "vitest";

import { Animate } from "@/animate/animate";
import { animate, animationOptions } from "@/animate/scope";
import { Window } from "@/animate/window";
import { Status } from "@/interact/status";
import { Rect } from "@/node/shape/rect";
import { computed, effect, reactive } from "@/reactive/state";

function freshActionList() {
  const ActionList = Animate.currentActionList
    .constructor as new () => typeof Animate.currentActionList;
  return new ActionList();
}

beforeEach(() => {
  vi.spyOn(Status, "updateFrameStatus").mockImplementation(() => {});
  Animate.currentActionList = freshActionList();
  Animate.historyActionList = {};
  Animate.currentTimestamp = 0;
  Window.CURRENT_FRAME = 0;
  Window.MAXIMUM_FRAME = 0;
  Window.ACTION_DELAY = 0;
  Window.SHOULD_INTERP = true;
});

describe("reactive changes on the SD timeline", () => {
  it("animates from the displayed source and rolls back through the existing action list", () => {
    const state = reactive({ x: 0 });
    const rect = new Rect({ x: 0 });
    const dispose = effect(() => {
      rect.setX(state.x);
    });
    Animate.forceToFinish();
    Animate.currentActionList = freshActionList();
    animate({ duration: 100, easing: (time) => time }, () => {
      state.x = 100;
    });
    const actions = Animate.currentActionList.actionsMap.get(rect).x;
    expect(actions).toHaveLength(1);
    expect(actions[0].source).toBe(0);
    expect(actions[0].target).toBe(100);
    actions[0].tick(0);
    actions[0].tick(50);
    expect(rect.getRootRenderNode().element().getAttribute("x")).toBe("50");
    Animate.forceToFinish();
    expect(rect.getRootRenderNode().element().getAttribute("x")).toBe("100");
    Animate.rollbackFrame();
    Animate.forceToFinish();
    expect(rect.getRootRenderNode().element().getAttribute("x")).toBe("0");
    expect(state.x).toBe(100);
    dispose();
  });

  it("coalesces intermediate reactive writes into one source-to-target action", () => {
    const state = reactive({ value: 0 });
    const doubled = computed(() => state.value * 2);
    const rect = new Rect({ x: 0 });
    const dispose = effect(() => {
      rect.setX(doubled.value);
    });
    Animate.forceToFinish();
    Animate.currentActionList = freshActionList();
    animate({ duration: 200, delay: 30 }, () => {
      rect.setX(5);
      state.value = 10;
      state.value = 20;
    });
    const actions = Animate.currentActionList.actionsMap.get(rect).x;
    expect(actions).toHaveLength(1);
    expect([
      actions[0].source,
      actions[0].target,
      actions[0].l,
      actions[0].r,
    ]).toEqual([0, 40, 30, 230]);
    dispose();
  });

  it("keeps explicit node timing and rejects nested scopes without losing the outer scope", () => {
    const rect = new Rect({ x: 0 });
    animate({ duration: 300 }, () => {
      expect(() => animate({ duration: 100 }, () => {})).toThrow("nested");
      rect.setX(20);
    });
    const actions = Animate.currentActionList.actionsMap.get(rect).x;
    expect(actions).toHaveLength(1);
    expect([actions[0].source, actions[0].target, actions[0].r]).toEqual([
      0, 20, 300,
    ]);
    const other = new Rect({ x: 0 });
    other.startAnimate({ duration: 75 });
    animate({ duration: 500 }, () => {
      other.setX(30);
    });
    expect(Animate.currentActionList.actionsMap.get(other).x[0].r).toBe(75);
    other.endAnimate();
  });

  it("preserves instantaneous setup before interpolation of the same property", () => {
    const rect = new Rect({ x: 0, opacity: 0 });
    Animate.forceToFinish();
    Animate.currentActionList = freshActionList();
    animate({ delay: 20, duration: 100, easing: (time) => time }, () => {
      rect.atStart((node) => node.setX(100));
      rect.setX(200).setOpacity(1);
    });
    const list = Animate.currentActionList;
    expect(list.actionsMap.get(rect).x.map(({ l, r }) => [l, r])).toEqual([
      [20, 20],
      [20, 120],
    ]);
    list.firstTick();
    list.tick(1000);
    list.tick(1020);
    expect(rect.getRootRenderNode().element().getAttribute("x")).toBe("100");
    list.tick(1070);
    expect(rect.getRootRenderNode().element().getAttribute("x")).toBe("150");
    expect(rect.getRootRenderNode().element().getAttribute("opacity")).toBe(
      "0.5",
    );
    list.forceToFinish();
    const reverse = list.rollback();
    reverse.firstTick();
    reverse.tick(2000);
    reverse.tick(2050);
    expect(rect.getRootRenderNode().element().getAttribute("x")).toBe("150");
    reverse.forceToFinish();
    expect(rect.getRootRenderNode().element().getAttribute("x")).toBe("0");
    const replay = list.replay();
    replay.firstTick();
    replay.tick(3000);
    replay.tick(3020);
    expect(rect.getRootRenderNode().element().getAttribute("x")).toBe("100");
  });

  it("restores inherited and local timing after setup, including thrown callbacks", () => {
    const rect = new Rect();
    const easing = (time: number) => time * time;
    animate({ delay: 10, duration: 80 }, () => {
      rect.atStart((node) => node.setX(100));
      expect(rect.duration()).toBe(80);
      rect.setOpacity(0.5);
    });
    expect(rect.duration()).toBe(0);
    animate({ duration: 150 }, () => expect(rect.duration()).toBe(150));
    rect.startAnimate({ delay: 25, duration: 70, easing });
    expect(() =>
      rect.atStart(() => {
        throw new Error("setup error");
      }),
    ).toThrow("setup error");
    expect([rect.delay(), rect.duration(), rect.getTimingFunction()]).toEqual([
      25,
      70,
      easing,
    ]);
    expect(() => rect.atStart(() => Promise.resolve())).toThrow("synchronous");
    expect(rect.duration()).toBe(70);
    rect.endAnimate();
  });

  it("restores scope after errors and rejects asynchronous changes", () => {
    expect(() =>
      animate({ duration: 10 }, () => {
        throw new Error("original error");
      }),
    ).toThrow("original error");
    expect(animationOptions()).toBeUndefined();
    expect(() => animate({}, () => Promise.resolve())).toThrow("synchronous");
    expect(animationOptions()).toBeUndefined();
    expect(() => animate({ duration: -1 }, () => {})).toThrow("non-negative");
  });
});
