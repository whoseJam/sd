import { Animate, Group, Line, Rect, animate, color } from "@whosejam/sd-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Window } from "@/animate/window";
import { Root } from "@/interact/root";
import { Status } from "@/interact/status";
import { PathEngine } from "@/node/path/path-engine";
import { FontManager } from "@/node/text/text-engine/opentype";

import { ArrowHead } from "../src/arrow-head.js";
import {
  ArrayView,
  ArrayPointer,
  ArrayBrace,
  CoordinatePlane,
  Focus,
  pmake,
} from "../src/index.js";

beforeEach(() => {
  Root.group = new Group();
  vi.spyOn(Status, "updateFrameStatus").mockImplementation(() => {});
  vi.spyOn(FontManager, "boundingBox").mockImplementation((text) => ({
    width: (typeof text === "string" ? text : text.getText()).length * 10,
    height: 20,
  }));
  vi.spyOn(FontManager, "getTextPathsFromOpenType").mockReturnValue([]);
  vi.spyOn(PathEngine, "toBox").mockImplementation((path) => {
    const points = PathEngine.toOpers(path).filter(
      (operator) => operator[0] === "M" || operator[0] === "L",
    );
    const x = points.map((point) => point[1] as number);
    const y = points.map((point) => point[2] as number);
    return points.length
      ? {
          x: Math.min(...x),
          y: Math.min(...y),
          width: Math.max(...x) - Math.min(...x),
          height: Math.max(...y) - Math.min(...y),
        }
      : { x: 0, y: 0, width: 0, height: 0 };
  });
  Animate.startNewFrame();
  Animate.currentTimestamp = 1000;
  Animate.historyActionList = {};
  Window.CURRENT_FRAME = 0;
  Window.MAXIMUM_FRAME = 0;
  Window.ACTION_DELAY = 0;
});
function stage(): void {
  Animate.forceToFinish();
  Animate.startNewFrame();
}
const attribute = (
  node: { getRootRenderNode(): { element(): Element } },
  key: string,
) =>
  Number(
    node.getRootRenderNode().element().getAttribute(key) ??
      (key === "opacity" ? 1 : 0),
  );

describe("shared structural authoring", () => {
  it("preserves single ownership of graphical content and rejects ancestry cycles before mutation", () => {
    const content = new Rect({ width: 20, height: 20 });
    const source = new ArrayView({ values: [content] });
    const target = new ArrayView();
    expect(() => target.push(content)).toThrow("transferTo");
    expect(source.getCell(0).content).toBe(content);
    expect(target.length).toBe(0);
    const anchored = new Rect({ targetNode: Root.group });
    expect(() => target.push(anchored)).toThrow("unowned");
    expect(anchored.getParent()).toBe(Root.group);
    expect(() => source.push(source.group)).toThrow("ancestor");
    expect(source.length).toBe(1);
  });
  it("indexes from a configurable start while preserving cell identity and authoring data on rollback", () => {
    const array = new ArrayView({ values: [1, 2, 3], startIndex: 1 });
    const first = array.getCell(1);
    stage();
    animate({ duration: 100, easing: (time) => time }, () => array.swap(1, 3));
    const list = Animate.currentActionList;
    list.firstTick();
    list.tick(1000);
    list.tick(1050);
    expect(
      first.group.getRootRenderNode().element().getAttribute("transform"),
    ).toContain("56");
    list.forceToFinish();
    list.rollback().forceToFinish();
    expect(array.getValues()).toEqual([3, 2, 1]);
    expect(array.getCell(3)).toBe(first);
    expect(() => array.getCell(0)).toThrow("out of range");
  });
  it("transfers the existing graphical cell and DOM between arrays and restores its original parent on rollback", () => {
    const content = new Rect({ width: 20, height: 10 });
    const source = new ArrayView({ values: [content], x: 0, y: 0 });
    const target = new ArrayView({
      values: ["B"],
      x: 200,
      y: 80,
      cellWidth: 80,
      cellHeight: 60,
    });
    const cell = source.getCell(0);
    const element = cell.group.getRootRenderNode().element();
    stage();
    animate({ duration: 100, easing: (time) => time }, () =>
      source.transferTo(0, target),
    );
    const list = Animate.currentActionList;
    list.firstTick();
    list.tick(1000);
    list.tick(1050);
    expect(target.getCell(1)).toBe(cell);
    expect(cell.content).toBe(content);
    expect(source.length).toBe(0);
    expect(attribute(cell.box, "width")).toBeCloseTo(64);
    expect(element.parentElement).toBe(
      source.group.getRootRenderNode().element(),
    );
    list.forceToFinish();
    expect(element.parentElement).toBe(
      target.group.getRootRenderNode().element(),
    );
    list.rollback().forceToFinish();
    expect(element.parentElement).toBe(
      source.group.getRootRenderNode().element(),
    );
    expect(
      content
        .getRootRenderNode()
        .element()
        .isSameNode(cell.content.getRootRenderNode().element()),
    ).toBe(true);
  });
  it("distinguishes pointers to positions from pointers to stable cells and animates both with array layout", () => {
    const array = new ArrayView({ values: [1, 2], startIndex: 1, gap: 0 });
    const cell = array.getCell(1);
    const positional = new ArrayPointer(array).setTarget(1);
    const identity = new ArrayPointer(array).setTarget(cell);
    stage();
    animate({ duration: 100, easing: (time) => time }, () => {
      array.swap(1, 2);
      array.setPosition(100, 40);
    });
    const list = Animate.currentActionList;
    list.firstTick();
    list.tick(1000);
    list.tick(1050);
    expect(attribute(positional.line, "x2")).toBeCloseTo(74);
    expect(attribute(identity.line, "x2")).toBeCloseTo(98);
    list.forceToFinish();
    expect(identity.line.getTargetPoint()).toEqual([172, 84]);
    list.rollback().forceToFinish();
    expect(attribute(identity.line, "x2")).toBeCloseTo(24);
  });
  it("places hidden annotations before fading, reverses and replays without flying in", () => {
    const array = new ArrayView({ values: [1, 2], x: 200, y: 100 });
    const pointer = new ArrayPointer(array, { label: "i" });
    const brace = new ArrayBrace(array, { label: "prefix" });
    const focus = new Focus();
    const target = new Rect({ x: 200, y: 100, width: 80, height: 40 });
    stage();
    animate({ delay: 20, duration: 100, easing: (time) => time }, () => {
      pointer.setTarget(0);
      brace.setRange(0, 1);
      focus.setTarget(target);
    });
    const list = Animate.currentActionList;
    const geometry = [
      pointer.line,
      pointer.arrow.path,
      pointer.label,
      brace.path,
      brace.label,
      focus.box,
    ];
    for (const node of geometry) {
      for (const actions of Object.values(list.actionsMap.get(node)))
        for (const action of actions)
          expect([action.l, action.r]).toEqual([20, 20]);
    }
    const groups = [pointer.group, brace.group, focus.group];
    const pose = () =>
      geometry.map((node) => {
        const element = node.getRootRenderNode().element();
        return ["x1", "y1", "x2", "y2", "d", "x", "y", "width", "height"].map(
          (key) => element.getAttribute(key),
        );
      });
    list.firstTick();
    list.tick(1000);
    list.tick(1020);
    const placed = pose();
    expect(attribute(pointer.line, "x2")).toBe(224);
    for (const elapsed of [25, 50, 75, 99, 100]) {
      list.tick(1020 + elapsed);
      expect(pose()).toEqual(placed);
      for (const group of groups)
        expect(attribute(group, "opacity")).toBeCloseTo(elapsed / 100);
    }
    const reverse = list.rollback();
    reverse.firstTick();
    reverse.tick(2000);
    for (const elapsed of [25, 50, 75, 99]) {
      reverse.tick(2000 + elapsed);
      expect(pose()).toEqual(placed);
      for (const group of groups)
        expect(attribute(group, "opacity")).toBeCloseTo(1 - elapsed / 100);
    }
    reverse.forceToFinish();
    for (const group of groups) expect(attribute(group, "opacity")).toBe(0);
    const replay = list.replay();
    replay.firstTick();
    replay.tick(3000);
    replay.tick(3020);
    replay.tick(3070);
    expect(pose()).toEqual(placed);
    for (const group of groups)
      expect(attribute(group, "opacity")).toBeCloseTo(0.5);
  });
  it("places a hidden pointer at its new target on reveal while visible moves still interpolate", () => {
    const array = new ArrayView({ values: [1, 2, 3] });
    const pointer = new ArrayPointer(array).setTarget(0);
    stage();
    animate({ duration: 100, easing: (time) => time }, () =>
      pointer.setTarget(1),
    );
    let list = Animate.currentActionList;
    list.firstTick();
    list.tick(1000);
    list.tick(1050);
    expect(attribute(pointer.line, "x2")).toBe(52);
    stage();
    pointer.setTarget(null);
    stage();
    Animate.currentTimestamp = 2000;
    animate({ duration: 100, easing: (time) => time }, () =>
      pointer.setTarget(2),
    );
    list = Animate.currentActionList;
    list.firstTick();
    list.tick(2000);
    const expected = pointer.line.getTargetPoint()[0];
    expect(attribute(pointer.line, "x2")).toBe(expected);
    list.tick(2050);
    expect(attribute(pointer.line, "x2")).toBe(expected);
    expect(attribute(pointer.group, "opacity")).toBeCloseTo(0.5);
  });
  it("follows a brace range and releases annotation subscriptions when removed", () => {
    const array = new ArrayView({ values: [1, 2, 3] });
    const brace = new ArrayBrace(array).setRange(0, 1).setLabel("prefix");
    const pointer = new ArrayPointer(array).setTarget(0);
    stage();
    pointer.remove();
    brace.remove();
    Animate.forceToFinish();
    stage();
    array.setPosition(100, 50);
    expect(Animate.currentActionList.actionsMap.has(pointer.line)).toBe(false);
    expect(Animate.currentActionList.actionsMap.has(brace.path)).toBe(false);
  });
  it("validates transfer destinations before changing either array", () => {
    const first = new ArrayView({ values: [1], startIndex: 1 });
    const second = new ArrayView({ values: [2], startIndex: 1 });
    expect(() => first.transferTo(1, second, 0)).toThrow("out of range");
    expect(first.getValues()).toEqual([1]);
    expect(second.getValues()).toEqual([2]);
  });
  it("supports stable pointers at negative indices and hides them when their cell is removed", () => {
    const array = new ArrayView({ values: [1, 2], startIndex: -1 });
    const cell = array.getCell(-1);
    const pointer = new ArrayPointer(array).setTarget(cell);
    expect(pointer.group.getOpacity()).toBe(1);
    array.erase(-1);
    expect(array.indexOf(cell)).toBeUndefined();
    expect(pointer.group.getOpacity()).toBe(0);
  });
  it("disables historical edit controls while browsing recorded history and restores them at the latest frame", () => {
    const click = vi.fn();
    const button = new pmake.Button(Root.group).onClick(click);
    Animate.forceToFinish();
    const element = button.node
      .getRootRenderNode()
      .element()
      .querySelector("button")!;
    element.click();
    expect(click).toHaveBeenCalledTimes(1);
    Window.MAXIMUM_FRAME = 2;
    Window.notifyPlaybackChange();
    expect(element.disabled).toBe(true);
    element.click();
    expect(click).toHaveBeenCalledTimes(1);
    Window.CURRENT_FRAME = 2;
    Window.notifyPlaybackChange();
    expect(element.disabled).toBe(false);
    element.click();
    expect(click).toHaveBeenCalledTimes(2);
    button.remove();
  });
  it("replaces custom content through exit and restores it on reverse playback", () => {
    const content = new Rect({ width: 10, height: 10 });
    const array = new ArrayView({ values: [content] });
    stage();
    animate({ duration: 100, easing: (time) => time }, () =>
      array.setValue(0, "new"),
    );
    const list = Animate.currentActionList;
    list.firstTick();
    list.tick(1000);
    list.tick(1050);
    expect(attribute(content, "opacity")).toBeCloseTo(0.5);
    expect(attribute(array.getCell(0).label, "opacity")).toBeCloseTo(0.5);
    list.forceToFinish();
    expect(content.getRootRenderNode().element().parentElement).toBeNull();
    list.rollback().forceToFinish();
    expect(attribute(content, "opacity")).toBe(1);
  });
  it("projects mathematical coordinates, clips plotted segments and animates geometry on the shared timeline", () => {
    const plane = new CoordinatePlane({
      x: 20,
      y: 30,
      width: 200,
      height: 100,
    }).setViewBox(-5, -5, 10, 10);
    expect(plane.project(0, 0)).toEqual([120, 80]);
    const curve = plane.plot("quadratic", (x) => x * x);
    const box = curve.getLocalBox();
    expect(box.y).toBeGreaterThanOrEqual(30);
    expect(box.y + box.height).toBeLessThanOrEqual(130.00001);
    stage();
    animate({ duration: 100, easing: (time) => time }, () =>
      plane.setPosition(120, 30),
    );
    const list = Animate.currentActionList;
    list.firstTick();
    list.tick(1000);
    list.tick(1050);
    expect(attribute(plane.vertical, "x1")).toBeCloseTo(170);
    list.forceToFinish();
    list.rollback().forceToFinish();
    expect(attribute(plane.vertical, "x1")).toBeCloseTo(120);
  });
  it("moves a focus box between real primitives with intermediate geometry and reverse playback", () => {
    const target = new Rect({ x: 100, y: 50, width: 80, height: 30 });
    const focus = new Focus(5);
    focus.setTarget(new Rect({ x: 0, y: 0, width: 20, height: 10 }));
    stage();
    animate({ duration: 100, easing: (time) => time }, () =>
      focus.setTarget(target),
    );
    const list = Animate.currentActionList;
    list.firstTick();
    list.tick(1000);
    list.tick(1050);
    expect(attribute(focus.box, "x")).toBeCloseTo(45);
    expect(attribute(focus.box, "y")).toBeCloseTo(-50);
    expect(focus.box.getRootRenderNode().element().getAttribute("width")).toBe(
      "60",
    );
    list.forceToFinish();
    expect(attribute(focus.box, "y")).toBe(-85);
    list.rollback().forceToFinish();
    expect(attribute(focus.box, "x")).toBe(-5);
    expect(attribute(focus.box, "y")).toBe(-15);
    list.replay().forceToFinish();
    expect(attribute(focus.box, "y")).toBe(-85);
  });
  it("keeps a primitive arrowhead attached during explicitly timed line motion", () => {
    const line = new Line({ x1: 20, y1: 10, x2: 20, y2: 40 });
    const arrow = new ArrowHead(line);
    stage();
    line
      .startAnimate({ delay: 20, duration: 100, easing: (time) => time })
      .setX1(120)
      .setX2(120)
      .endAnimate();
    const list = Animate.currentActionList;
    const actions = list.actionsMap.get(arrow.path).d;
    expect(actions.map(({ l, r }) => [l, r])).toEqual([[20, 120]]);
    list.firstTick();
    list.tick(1000);
    list.tick(1020);
    for (const elapsed of [25, 50, 75, 100]) {
      list.tick(1020 + elapsed);
      const head = arrow.path.getRootRenderNode().element().getAttribute("d")!;
      const tip = head.match(/^M\s*([-\d.]+)[,\s]+([-\d.]+)/)!;
      expect(Number(tip[1])).toBeCloseTo(attribute(line, "x2"));
      expect(Number(tip[2])).toBeCloseTo(attribute(line, "y2"));
    }
    stage();
    line.setX1(220).setX2(220);
    expect(Animate.currentActionList.actionsMap.get(arrow.path).d[0].r).toBe(0);
  });

  it("does not leak drawing timing into later historical line placement", () => {
    const line = new pmake.Line(Root.group).opacity(0);
    stage();
    const draw = (x: number) => {
      line
        .opacity(1)
        .source(x, 50)
        .target(x + 100, 50);
      line
        .startAnimate({ duration: 100, easing: (time) => time })
        .pointStoT()
        .endAnimate()
        .arrow();
    };
    draw(100);
    stage();
    line.startAnimate({ duration: 100 }).opacity(0).arrow(null).endAnimate();
    stage();
    draw(300);
    const list = Animate.currentActionList;
    for (const key of ["x1", "y1", "x2", "y2"]) {
      expect(list.actionsMap.get(line.node)[key][0].r).toBe(0);
    }
    list.firstTick();
    list.tick(1000);
    for (const elapsed of [25, 50, 75, 100]) {
      list.tick(1000 + elapsed);
      expect(attribute(line.node, "x1")).toBe(300);
      expect(attribute(line.node, "x2")).toBe(400);
    }
    expect(line.node.duration()).toBe(0);
    list.forceToFinish();
    list.rollback().forceToFinish();
    list.replay().forceToFinish();
    expect(attribute(line.node, "x1")).toBe(300);
  });

  it("restores caller timing after array content initialization", () => {
    const content = new Rect({ width: 20, height: 10 });
    content.startAnimate({ delay: 15, duration: 90, easing: (time) => time });
    new ArrayView({ values: [content] });
    expect([content.delay(), content.duration()]).toEqual([15, 90]);
  });

  it("routes the historical array facade into the same component and translates screen coordinates once", () => {
    const array = new pmake.Array(Root.group).pushArray("AB").start(1).y(80);
    expect(array.view).toBeInstanceOf(ArrayView);
    expect(array.y()).toBe(80);
    expect(array.view.getBounds().y).toBe(-120);
    stage();
    array
      .startAnimate({ duration: 100, easing: (time) => time })
      .dx(40)
      .color(1, color().red)
      .endAnimate();
    const list = Animate.currentActionList;
    list.firstTick();
    list.tick(1000);
    list.tick(1050);
    expect(
      array.view
        .getCell(1)
        .group.getRootRenderNode()
        .element()
        .getAttribute("transform"),
    ).toContain("20");
    expect(list.actionsMap.has(array.view.getCell(1).box)).toBe(true);
  });
});
