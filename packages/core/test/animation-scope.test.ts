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
