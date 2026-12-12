import { beforeEach, expect, it, vi } from "vitest";

import { Animate } from "@/animate/animate";
import { animate } from "@/animate/scope";
import { Status } from "@/interact/status";
import { Button } from "@/node/control/button";
import { Group } from "@/node/other/group";
import { Rect } from "@/node/shape/rect";

beforeEach(() => {
  vi.spyOn(Status, "updateFrameStatus").mockImplementation(() => {});
  Animate.startNewFrame();
  Animate.currentTimestamp = 1000;
});
it("keeps HTML controls in the same mathematical coordinate frame during translation and resize", () => {
  const button = new Button({ x: 20, y: 30, width: 80, height: 20 });
  Animate.forceToFinish();
  Animate.startNewFrame();
  expect(button.getRootRenderNode().element().getAttribute("y")).toBe("-50");
  animate({ duration: 100, easing: (time) => time }, () =>
    button.setY(50).setTranslate(10, 40).setHeight(40),
  );
  const list = Animate.currentActionList;
  list.firstTick();
  list.tick(1000);
  list.tick(1050);
  expect(
    button.getRootRenderNode().element().getAttribute("transform"),
  ).toContain("5, -20");
  expect(button.getRootRenderNode().element().getAttribute("y")).toBe("-70");
  list.forceToFinish();
  list.rollback().forceToFinish();
  expect(button.getRootRenderNode().element().getAttribute("y")).toBe("-50");
});
it("renders mathematical translation consistently with world bounds through forward and reverse playback", () => {
  const parent = new Group();
  const rect = new Rect({ targetNode: parent, width: 20, height: 10 });
  parent.setTranslate(10, 20);
  Animate.forceToFinish();
  Animate.startNewFrame();
  expect(
    parent.getRootRenderNode().element().getAttribute("transform"),
  ).toContain("10, -20");
  expect(rect.getWorldAABB()).toMatchObject({
    x: 10,
    y: 20,
    width: 20,
    height: 10,
  });
  animate({ duration: 100, easing: (time) => time }, () =>
    parent.setTranslate(30, 60),
  );
  const list = Animate.currentActionList;
  list.firstTick();
  list.tick(1000);
  list.tick(1050);
  expect(
    parent.getRootRenderNode().element().getAttribute("transform"),
  ).toContain("20, -40");
  list.forceToFinish();
  list.rollback().forceToFinish();
  expect(
    parent.getRootRenderNode().element().getAttribute("transform"),
  ).toContain("10, -20");
});
it("mounts a new element at the start of a delayed fade, removes it on reverse and retains reparenting until its endpoint", () => {
  const parent = new Group();
  const other = new Group();
  Animate.forceToFinish();
  Animate.startNewFrame();
  let rect: Rect | undefined;
  animate({ delay: 20, duration: 100, easing: (time) => time }, () => {
    rect = new Rect({ targetNode: parent, opacity: 0 });
    rect.setOpacity(1);
  });
  const list = Animate.currentActionList;
  list.firstTick();
  list.tick(1000);
  list.tick(1010);
  expect(rect!.getRootRenderNode().element().parentElement).toBeNull();
  list.tick(1020);
  list.tick(1070);
  expect(rect!.getRootRenderNode().element().parentElement).toBe(
    parent.getRootRenderNode().element(),
  );
  expect(
    Number(rect!.getRootRenderNode().element().getAttribute("opacity")),
  ).toBeCloseTo(0.5);
  list.forceToFinish();
  list.rollback().forceToFinish();
  expect(rect!.getRootRenderNode().element().parentElement).toBeNull();
  list.replay().forceToFinish();
  Animate.startNewFrame();
  animate({ duration: 100, easing: (time) => time }, () =>
    other.appendChild(rect!),
  );
  const transfer = Animate.currentActionList;
  transfer.firstTick();
  transfer.tick(1000);
  transfer.tick(1050);
  expect(rect!.getRootRenderNode().element().parentElement).toBe(
    parent.getRootRenderNode().element(),
  );
  transfer.tick(1100);
  expect(rect!.getRootRenderNode().element().parentElement).toBe(
    other.getRootRenderNode().element(),
  );
});
