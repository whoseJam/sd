import { beforeEach, describe, expect, it, vi } from "vitest";

import { Animate } from "@/animate/animate";
import { animate } from "@/animate/scope";
import { Window } from "@/animate/window";
import { Status } from "@/interact/status";
import { Group } from "@/node/other/group";
import { Rect } from "@/node/shape/rect";

beforeEach(() => {
  vi.spyOn(Status, "updateFrameStatus").mockImplementation(() => {});
  Animate.startNewFrame();
  Animate.historyActionList = {};
  Animate.currentTimestamp = 1000;
  Window.CURRENT_FRAME = 0;
  Window.MAXIMUM_FRAME = 0;
  Window.ACTION_DELAY = 0;
  Window.SHOULD_INTERP = true;
});

function scene(opacity = 1) {
  const parent = new Group();
  const first = new Rect({ targetNode: parent });
  const node = new Rect({ targetNode: parent, opacity });
  const last = new Rect({ targetNode: parent });
  Animate.forceToFinish();
  Animate.startNewFrame();
  return {
    parent,
    first,
    node,
    last,
    element: node.getRootRenderNode().element(),
  };
}
const opacityOf = (element: Element) =>
  Number(element.getAttribute("opacity") ?? 1);

describe("exit lifecycle", () => {
  it("retains the node during the full delayed fade and only detaches at opacity zero", () => {
    const { node, element } = scene();
    animate({ delay: 20, duration: 100, easing: (time) => time }, () =>
      node.exit(),
    );
    const list = Animate.currentActionList;
    list.firstTick();
    list.tick(1000);
    for (const [elapsed, opacity] of [
      [10, 1],
      [20, 1],
      [45, 0.75],
      [70, 0.5],
      [95, 0.25],
    ] as const) {
      list.tick(1000 + elapsed);
      expect(opacityOf(element)).toBeCloseTo(opacity);
      expect(element.parentElement).not.toBeNull();
    }
    list.tick(1120);
    expect(opacityOf(element)).toBe(0);
    expect(element.parentElement).toBeNull();
    expect(list.finished()).toBe(true);
  });

  it("restores and fades the same node on rollback, preserving its sibling slot and replay", () => {
    const { parent, first, node, last, element } = scene(0.6);
    animate({ duration: 100, easing: (time) => time }, () => node.exit());
    const forward = Animate.currentActionList;
    forward.firstTick();
    forward.tick(1000);
    forward.tick(1050);
    expect(opacityOf(element)).toBeCloseTo(0.3);
    forward.tick(1100);
    expect(element.parentElement).toBeNull();
    const reverse = forward.rollback();
    reverse.firstTick();
    reverse.tick(2000);
    expect(element.parentElement).toBe(parent.getRootRenderNode().element());
    expect(opacityOf(element)).toBe(0);
    expect([...element.parentElement.children]).toEqual([
      first.getRootRenderNode().element(),
      element,
      last.getRootRenderNode().element(),
    ]);
    reverse.tick(2050);
    expect(opacityOf(element)).toBeCloseTo(0.3);
    reverse.tick(2100);
    expect(opacityOf(element)).toBeCloseTo(0.6);
    const replay = forward.replay();
    replay.firstTick();
    replay.tick(3000);
    replay.tick(3050);
    expect(opacityOf(element)).toBeCloseTo(0.3);
    expect(element.parentElement).not.toBeNull();
    replay.tick(3100);
    expect(element.parentElement).toBeNull();
  });

  it("records a custom exit hook once and replays its visual actions without rerunning the callback", () => {
    const { node, element } = scene();
    const callback = vi.fn((exiting: Rect) => exiting.setOpacity(0).setX(20));
    node.onExit(callback);
    animate({ duration: 100, easing: (time) => time }, () => node.exit());
    const forward = Animate.currentActionList;
    forward.firstTick();
    forward.tick(1000);
    forward.tick(1050);
    expect(opacityOf(element)).toBeCloseTo(0.5);
    expect(element.getAttribute("x")).toBe("10");
    expect(element.parentElement).not.toBeNull();
    forward.tick(1100);
    const reverse = forward.rollback();
    reverse.forceToFinish();
    const replay = forward.replay();
    replay.forceToFinish();
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it("keeps plain remove structural and supports clearing a custom exit hook", () => {
    const { node, element } = scene();
    node.onExit(() => node.setOpacity(0.8));
    node.onExit(null);
    node
      .startAnimate({ duration: 100, easing: (time) => time })
      .exit()
      .endAnimate();
    const list = Animate.currentActionList;
    list.firstTick();
    list.tick(1000);
    list.tick(1050);
    expect(opacityOf(element)).toBeCloseTo(0.5);
    const other = scene();
    animate({ duration: 100 }, () => other.node.remove());
    const structural = Animate.currentActionList;
    structural.firstTick();
    structural.tick(1000);
    structural.tick(1050);
    expect(opacityOf(other.element)).toBe(1);
    expect(other.element.parentElement).not.toBeNull();
    structural.tick(1100);
    expect(other.element.parentElement).toBeNull();
  });
});
