import {
  Animate,
  Group,
  Line,
  Rect,
  animate,
  color,
  batch,
  signal,
} from "@whosejam/sd-core";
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
  CompositeView,
  Focus,
  LabelView,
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
      node
        .getRootRenderNode()
        .element()
        .querySelector("text")
        ?.getAttribute(key) ??
      (key === "opacity" ? 1 : 0),
  );

describe("shared structural authoring", () => {
  it("keeps composite frame bounds independent of child content and uses shared ownership", () => {
    const frame = new Rect({ width: 80, height: 40 });
    const composite = new CompositeView(frame, Root.group);
    const content = new Rect({ width: 500, height: 300 });
    composite.addContent("content", content);
    expect(composite.group.getLocalBox()).toEqual({
      x: 0,
      y: 0,
      width: 80,
      height: 40,
    });
    const array = new ArrayView();
    expect(() => array.push(content)).toThrow("belongs");
    const cellContent = new Rect({ width: 10, height: 10 });
    array.push(cellContent);
    expect(() => composite.addContent("cell", cellContent)).toThrow("owner");
    expect(() => composite.addContent("cycle", composite.group)).toThrow(
      "ancestor",
    );
    composite.group.setTranslate(20, 30).setScale(2);
    expect(composite.group.getWorldAABB().width).toBe(160);
    expect(composite.group.getLocalBox().width).toBe(80);
    const render = composite.group.getRenderBounds();
    expect(render?.width).toBe(1000);
    stage();
    Window.MATH_MINX = Infinity;
    Window.MATH_MAXX = -Infinity;
    Window.MATH_MINY = Infinity;
    Window.MATH_MAXY = -Infinity;
    Animate.currentActionList.updateWindowSize();
    expect(Window.MATH_MAXX - Window.MATH_MINX).toBeGreaterThanOrEqual(1000);
  });
  it("initializes composite child layout before fading and inherits subsequent source timing", () => {
    const parent = new pmake.Rect(Root.group)
      .x(200)
      .y(100)
      .width(120)
      .height(80);
    const child = new pmake.Rect(Root.group).x(-500).y(-500);
    stage();
    parent
      .startAnimate({ duration: 100, easing: (time) => time })
      .childAs("content", child, (source, target) => {
        target
          .width(source.width() / 2)
          .height(source.height() / 2)
          .center(source.center());
      })
      .endAnimate();
    const list = Animate.currentActionList;
    list.firstTick();
    list.tick(1000);
    list.tick(1050);
    expect(attribute(child.body, "width")).toBe(60);
    expect(attribute(child.body, "height")).toBe(40);
    expect(attribute(child.node, "opacity")).toBeCloseTo(0.5);
    expect(child.center()).toEqual(parent.center());
    expect(parent.width()).toBe(120);
    list.forceToFinish();
    list.rollback().forceToFinish();
    list.replay().forceToFinish();
    expect(child.node.getRootRenderNode().element().parentElement).toBe(
      parent.node.getRootRenderNode().element(),
    );
    stage();
    Animate.currentTimestamp = 1000;
    parent
      .startAnimate({ duration: 100, easing: (time) => time })
      .width(200)
      .endAnimate();
    const resize = Animate.currentActionList;
    resize.firstTick();
    resize.tick(1000);
    resize.tick(1050);
    expect(attribute(child.body, "width")).toBe(80);
    resize.forceToFinish();
    expect(parent.child("content")).toBe(child);
    stage();
    child.remove();
    stage();
    parent.width(300);
    expect(Animate.currentActionList.actionsMap.has(child.body)).toBe(false);
  });
  it("does not re-run content layout for style or opacity changes", () => {
    const parent = new pmake.Rect(Root.group);
    const child = new pmake.Rect(Root.group);
    const layout = vi.fn((source: typeof parent, target: typeof child) =>
      target.center(source.center()),
    );
    parent.childAs(child, layout);
    expect(layout).toHaveBeenCalledTimes(1);
    parent.color(color().BLUE).opacity(0.5);
    expect(layout).toHaveBeenCalledTimes(1);
    expect(parent.stroke()).toBe(color().darkBlue);
    parent.width(60);
    expect(layout).toHaveBeenCalledTimes(2);
  });
  it("owns text constructed inside a shape through the common composite model", () => {
    const parent = new pmake.Rect(Root.group);
    const text = new pmake.Text(parent, "inside");
    parent.childAs("label", text, (source, target) =>
      target.center(source.center()),
    );
    expect(parent.child("label")).toBe(text);
    const circle = new pmake.Circle({
      targetNode: parent,
      cx: 20,
      cy: -20,
      r: 5,
    });
    const array = new ArrayView({ values: [null] });
    expect(() => array.adoptContent(0, text.node)).toThrow("belongs");
    expect(parent.width()).toBe(40);
    stage();
    expect(text.node.getRootRenderNode().element().parentElement).toBe(
      parent.node.getRootRenderNode().element(),
    );
    expect(circle.node.getRootRenderNode().element().parentElement).toBe(
      parent.node.getRootRenderNode().element(),
    );
    parent.opacity(0.5);
    Animate.forceToFinish();
    expect(attribute(parent.node, "opacity")).toBe(0.5);
    expect(attribute(text.node, "opacity")).toBe(1);
  });
  it("maps historical shapes to core primitives and keeps rectangle top and circle center semantics", () => {
    const rectangle = new pmake.Rect(Root.group).x(30).y(60).height(70);
    const circle = new pmake.Circle(Root.group).center(200, 100).height(80);
    expect(rectangle.body).toBeInstanceOf(Rect);
    expect(rectangle.y()).toBe(60);
    expect(rectangle.node.getWorldAABB()).toEqual({
      x: 30,
      y: -130,
      width: 40,
      height: 70,
    });
    expect(circle.center()).toEqual([200, 100]);
    expect(circle.r()).toBe(40);
    stage();
    rectangle
      .startAnimate({ duration: 100, easing: (time) => time })
      .height(120)
      .y(100)
      .endAnimate();
    const list = Animate.currentActionList;
    list.firstTick();
    list.tick(1000);
    list.tick(1050);
    expect(attribute(rectangle.body, "height")).toBe(95);
    const transform = rectangle.node
      .getRootRenderNode()
      .element()
      .getAttribute("transform");
    expect(transform).toContain("135");
    expect(attribute(rectangle.body, "y")).toBe(-55);
    list.forceToFinish();
    list.rollback().forceToFinish();
    list.replay().forceToFinish();
    expect(attribute(rectangle.body, "height")).toBe(120);
  });
  it("preserves numeric duration and absolute interval timing without animating prior setup", () => {
    const rectangle = new pmake.Rect(Root.group);
    stage();
    rectangle.x(100).startAnimate(2000).opacity(0).endAnimate();
    const list = Animate.currentActionList;
    list.firstTick();
    list.tick(1000);
    list.tick(2000);
    expect(attribute(rectangle.node, "opacity")).toBeCloseTo(0.5);
    list.forceToFinish();
    stage();
    Animate.currentTimestamp = 1000;
    rectangle.after(900).startAnimate(100, 500).opacity(1).endAnimate();
    const next = Animate.currentActionList;
    next.firstTick();
    next.tick(1000);
    next.tick(1100);
    next.tick(1300);
    expect(attribute(rectangle.node, "opacity")).toBeCloseTo(0.5);
    expect(() => rectangle.startAnimate(500, 100)).toThrow("interval");
    expect(() => rectangle.startAnimate(Infinity)).toThrow("interval");
  });
  it("advances consecutive historical intervals within a beat and resets their cursor in the next beat", () => {
    const shape = new pmake.Rect(Root.group);
    stage();
    shape
      .startAnimate()
      .opacity(0)
      .endAnimate()
      .startAnimate()
      .opacity(1)
      .endAnimate();
    const list = Animate.currentActionList;
    list.firstTick();
    list.tick(1000);
    list.tick(1300);
    list.tick(1450);
    expect(attribute(shape.node, "opacity")).toBeCloseTo(0.5);
    list.forceToFinish();
    stage();
    Animate.currentTimestamp = 1000;
    shape.startAnimate(100).opacity(0).endAnimate();
    const next = Animate.currentActionList;
    next.firstTick();
    next.tick(1000);
    next.tick(1050);
    expect(attribute(shape.node, "opacity")).toBeCloseTo(0.5);
  });
  it("lets labels inherit source opacity independently of their own opacity and retarget across owners", () => {
    const first = new pmake.Rect(Root.group);
    const second = new pmake.Circle(Root.group).x(200);
    const label = pmake.Label(first, "note").opacity(0.4);
    stage();
    first
      .startAnimate({ duration: 100, easing: (time) => time })
      .opacity(0)
      .endAnimate();
    const list = Animate.currentActionList;
    list.firstTick();
    list.tick(1000);
    list.tick(1050);
    expect(attribute(label.view.group, "opacity")).toBeCloseTo(0.5);
    expect(attribute(label.node, "opacity")).toBeCloseTo(0.4);
    list.forceToFinish();
    stage();
    label.target(second);
    Animate.forceToFinish();
    expect(attribute(label.view.group, "opacity")).toBe(1);
    stage();
    first.opacity(1);
    expect(Animate.currentActionList.actionsMap.has(label.view.group)).toBe(
      false,
    );
  });
  it("accepts later object-form shape construction and mathematical setters", () => {
    const rectangle = new pmake.Rect({
      targetNode: Root.group,
      x: 10,
      y: 20,
      width: 70,
      height: 30,
    });
    rectangle.setY(50).setCenterX(200).setBorderRadius(4).setFill(color().red);
    expect(rectangle.body.getLocalBox()).toEqual({
      x: 165,
      y: 50,
      width: 70,
      height: 30,
    });
    expect(rectangle.body.getRx()).toBe(4);
    rectangle.rotate(30);
    expect(rectangle.node.getAttributes().rotate).toBe(-30);
    rectangle.setRotate(30);
    expect(rectangle.node.getAttributes().rotate).toBe(30);
    const circle = new pmake.Circle({
      targetNode: Root.group,
      cx: 30,
      cy: 40,
      r: 10,
    });
    circle.setCenterY(90).setR(15);
    expect(circle.body.getLocalBox()).toEqual({
      x: 15,
      y: 75,
      width: 30,
      height: 30,
    });
  });
  it("retargets labels, detaches the old source and preserves rewind and replay geometry", () => {
    const first = new pmake.Rect(Root.group).x(10).y(30);
    const second = new pmake.Circle(Root.group).center(200, 80);
    const label = pmake.Label(first, "value", "tc");
    stage();
    const original = {
      x: attribute(label.node, "x"),
      y: attribute(label.node, "y"),
    };
    label
      .startAnimate({ duration: 100, easing: (time) => time })
      .target(second)
      .endAnimate();
    const list = Animate.currentActionList;
    list.firstTick();
    list.tick(1000);
    list.tick(1050);
    const midpoint = attribute(label.node, "x");
    list.forceToFinish();
    const end = {
      x: attribute(label.node, "x"),
      y: attribute(label.node, "y"),
    };
    expect(midpoint).toBeCloseTo((original.x + end.x) / 2);
    list.rollback().forceToFinish();
    expect(attribute(label.node, "x")).toBe(original.x);
    list.replay().forceToFinish();
    expect(attribute(label.node, "x")).toBe(end.x);
    stage();
    first.dx(100);
    expect(Animate.currentActionList.actionsMap.has(label.node)).toBe(false);
    second.dx(60);
    Animate.forceToFinish();
    expect(attribute(label.node, "x")).toBeCloseTo(end.x + 60);
  });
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
      expect(list.actionsMap.get(line.body)[key][0].r).toBe(0);
    }
    list.firstTick();
    list.tick(1000);
    for (const elapsed of [25, 50, 75, 100]) {
      list.tick(1000 + elapsed);
      expect(attribute(line.body, "x1")).toBe(300);
      expect(attribute(line.body, "x2")).toBe(400);
    }
    expect(line.body.duration()).toBe(0);
    list.forceToFinish();
    list.rollback().forceToFinish();
    list.replay().forceToFinish();
    expect(attribute(line.body, "x1")).toBe(300);
  });

  it("restores caller timing after array content initialization", () => {
    const content = new Rect({ width: 20, height: 10 });
    content.startAnimate({ delay: 15, duration: 90, easing: (time) => time });
    new ArrayView({ values: [content] });
    expect([content.delay(), content.duration()]).toEqual([15, 90]);
  });

  it("preserves historical array content handles, empty cells and integer reads", () => {
    const empty = new pmake.Array(Root.group);
    expect(empty.firstElement()).toBeUndefined();
    expect(empty.lastElement()).toBeUndefined();
    const array = new pmake.Array(Root.group).start(-1).resize(3);
    expect(array.length()).toBe(3);
    expect(array.value(-1)).toBeUndefined();
    expect(array.text(-1)).toBe("");
    expect(array.intValue(-1)).toBe(0);
    array.value(-1, 3).value(0, -1.2);
    const content = array.value(-1) as pmake.Text;
    expect(content).toBeInstanceOf(pmake.Text);
    expect(content.text()).toBe("3");
    expect(array.intValue(0)).toBe(-2);
    array.value(0, Infinity);
    expect(array.intValue(0)).toBe(Infinity);
    content.text("9");
    expect(array.intValue(-1)).toBe(9);
    expect(array.view.getValues()[0]).toBe("9");
    const cell = array.element(-1);
    array.insert(-1, "new");
    expect(cell.value()).toBe(content);
    cell.text(12);
    expect(array.intValue(0)).toBe(12);
    array.value(0, null);
    expect(array.value(0)).toBeUndefined();
    expect(array.intValue(0)).toBe(0);
    expect(() => array.intValue(-1)).toThrow("Cannot read integer");
  });

  it("resizes and iterates historical arrays with nonzero indices and real empty cells", () => {
    const array = new pmake.Array(Root.group).start(1).resize(3);
    array.forEachElement((cell, index) => cell.value(index * 2));
    expect([
      array.firstElement().intValue(),
      array.lastElement().intValue(),
    ]).toEqual([2, 6]);
    stage();
    array.startAnimate({ duration: 100 }).resize(1).endAnimate();
    const list = Animate.currentActionList;
    expect(array.length()).toBe(1);
    list.firstTick();
    list.tick(1000);
    list.tick(1050);
    const removed = [...list.actionsMap.values()]
      .flatMap((keys) => keys.opacity ?? [])
      .filter((action) => action.target === 0);
    expect(removed.length).toBeGreaterThanOrEqual(2);
    list.forceToFinish();
    list.rollback().forceToFinish();
    list.replay().forceToFinish();
    expect(array.length()).toBe(1);
    expect(() => array.resize(-1)).toThrow("non-negative");
  });

  it("animates shared cell sizes while preserving the historical screen top", () => {
    const array = new pmake.Array(Root.group).pushArray([1, 2]).x(100).y(20);
    const cell = array.view.getCell(0);
    stage();
    array
      .startAnimate({ duration: 100, easing: (time) => time })
      .width(200)
      .height(60)
      .endAnimate();
    expect([array.width(), array.height(), array.y()]).toEqual([200, 60, 20]);
    const list = Animate.currentActionList;
    list.firstTick();
    list.tick(1000);
    list.tick(1050);
    expect(attribute(cell.box, "width")).toBe(70);
    expect(attribute(cell.box, "height")).toBe(50);
    expect(attribute(cell.box, "y")).toBe(20);
    list.forceToFinish();
    list.rollback().forceToFinish();
    list.replay().forceToFinish();
    expect(attribute(cell.box, "width")).toBe(100);
  });

  it("uses the array parent for numeric focus and keeps top and bottom braces distinct", () => {
    const array = new pmake.Array(Root.group).start(1).pushArray([1, 2, 3]);
    const focus = pmake.Focus(array);
    focus.focus(2, 3);
    expect(focus.node.getParent()).toBe(array.node);
    expect(focus.focusView.box.getLocalBox()).toEqual({
      x: 34,
      y: -46,
      width: 92,
      height: 52,
    });
    const above = pmake.Brace(array, "t").brace(1, 2);
    const below = pmake.Brace(array, "b").brace(1, 2);
    expect(above.braceView.path.getLocalBox().y).toBeGreaterThan(0);
    expect(below.braceView.path.getLocalBox().y).toBeLessThan(-40);
  });

  it("moves text content between fixed cells with intermediate motion and reversible ownership", () => {
    const array = new ArrayView({
      values: [1, 2],
      x: 100,
      y: 40,
      cellWidth: 40,
      gap: 0,
    });
    const first = array.getCell(0),
      second = array.getCell(1);
    const text = first.label!;
    const other = second.label!;
    stage();
    animate({ duration: 100, easing: (time) => time }, () =>
      array.swapContents(0, 1),
    );
    const list = Animate.currentActionList;
    expect(array.getCell(0)).toBe(first);
    expect(array.getCell(1)).toBe(second);
    expect(first.label).toBe(other);
    expect(second.label).toBe(text);
    expect(array.getValues()).toEqual([2, 1]);
    list.firstTick();
    list.tick(1000);
    list.tick(1050);
    expect(text.getRootRenderNode().element().parentElement).toBe(
      Root.group.getRootRenderNode().element(),
    );
    expect(
      text.getRootRenderNode().element().getAttribute("transform"),
    ).toContain("135");
    expect(
      first.group.getRootRenderNode().element().getAttribute("transform"),
    ).toContain("100");
    expect(
      second.group.getRootRenderNode().element().getAttribute("transform"),
    ).toContain("140");
    list.forceToFinish();
    expect(text.getRootRenderNode().element().parentElement).toBe(
      second.group.getRootRenderNode().element(),
    );
    const reverse = list.rollback();
    reverse.firstTick();
    reverse.tick(2000);
    reverse.tick(2050);
    expect(
      text.getRootRenderNode().element().getAttribute("transform"),
    ).toContain("135");
    reverse.forceToFinish();
    expect(text.getRootRenderNode().element().parentElement).toBe(
      first.group.getRootRenderNode().element(),
    );
    expect(array.getValues()).toEqual([2, 1]);
    list.replay().forceToFinish();
    expect(text.getRootRenderNode().element().parentElement).toBe(
      second.group.getRootRenderNode().element(),
    );
  });

  it("transfers content across arrays of different sizes and replaces content without moving cell frames", () => {
    const source = new ArrayView({ values: [7], cellWidth: 40, gap: 0 });
    const target = new ArrayView({
      values: [9],
      x: 200,
      y: 80,
      cellWidth: 80,
      cellHeight: 60,
    });
    const content = source.getCell(0).content!;
    const old = target.getCell(0).content!;
    const sourceCell = source.getCell(0),
      targetCell = target.getCell(0);
    stage();
    animate({ duration: 100, easing: (time) => time }, () =>
      source.transferContentTo(0, target, 0),
    );
    const list = Animate.currentActionList;
    expect(sourceCell.content).toBeUndefined();
    expect(targetCell.content).toBe(content);
    list.firstTick();
    list.tick(1000);
    list.tick(1050);
    expect(
      content.getRootRenderNode().element().getAttribute("transform"),
    ).toContain("125");
    expect(attribute(old, "opacity")).toBeCloseTo(0.5);
    list.forceToFinish();
    list.rollback().forceToFinish();
    list.replay().forceToFinish();
    expect(targetCell.content).toBe(content);
    expect([source.getValues(), target.getValues()]).toEqual([[null], [7]]);
    expect(source.getCell(0)).toBe(sourceCell);
    expect(target.getCell(0)).toBe(targetCell);
  });

  it("keeps content handles alive across historical drop and valueFromExist", () => {
    const array = new pmake.Array(Root.group).pushArray([1, 2]);
    const first = array.value(0)!;
    const second = array.value(1)!;
    stage();
    const left = array.element(0).drop();
    const right = array.element(1).drop();
    array
      .element(0)
      .startAnimate({ duration: 100 })
      .valueFromExist(right)
      .endAnimate();
    array
      .element(1)
      .startAnimate({ duration: 100 })
      .valueFromExist(left)
      .endAnimate();
    expect(array.value(0)).toBe(second);
    expect(array.value(1)).toBe(first);
    expect([array.intValue(0), array.intValue(1)]).toEqual([2, 1]);
    Animate.forceToFinish();
    (array.value(0) as pmake.Text).text(5);
    expect(array.intValue(0)).toBe(5);
    expect(array.view.getValues()).toEqual(["5", 1]);
  });

  it("replaces scalar content identity and rejects invalid transfers before mutation", () => {
    const array = new ArrayView({ values: [1] });
    const previous = array.getCell(0).label!;
    array.setValue(0, 2);
    expect(array.getCell(0).label).not.toBe(previous);
    array.getCell(0).label!.setText("3");
    expect(array.getValues()).toEqual(["3"]);
    const target = new ArrayView({ values: [4] });
    array.group.setScale(2);
    const content = array.getCell(0).content;
    expect(() => array.transferContentTo(0, target, 0)).toThrow(
      "translation-only",
    );
    expect(array.getCell(0).content).toBe(content);
    expect(target.getValues()).toEqual([4]);
    expect(() => array.transferContentTo(0, target, 1)).toThrow("out of range");
  });

  it.each([
    ["tl", 100, 100],
    ["tc", 130, 100],
    ["tr", 160, 100],
    ["lt", 70, 70],
    ["lc", 70, 60],
    ["lb", 70, 50],
    ["bl", 100, 20],
    ["bc", 130, 20],
    ["br", 160, 20],
    ["rt", 190, 70],
    ["rc", 190, 60],
    ["rb", 190, 50],
  ] as const)(
    "places %s labels in mathematical coordinates",
    (location, x, y) => {
      const label = new LabelView({
        targetNode: Root.group,
        getBounds: () => ({ x: 100, y: 50, width: 80, height: 40 }),
        text: "ab",
        location,
      });
      expect(label.node.getLocalBox()).toMatchObject({ x, y });
    },
  );

  it("guards historical cell clicks when browsing old frames", () => {
    const array = new pmake.Array(Root.group).push(1);
    const clicked = vi.fn();
    const cell = array.element(0).onClick(clicked);
    stage();
    cell.cell
      .content!.getRootRenderNode()
      .element()
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(clicked).toHaveBeenCalledTimes(1);
    Window.MAXIMUM_FRAME = 2;
    cell.node
      .getRootRenderNode()
      .element()
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(clicked).toHaveBeenCalledTimes(1);
    Window.CURRENT_FRAME = 2;
    cell.node
      .getRootRenderNode()
      .element()
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(clicked).toHaveBeenCalledTimes(2);
    array.element(0).onClick(null);
    cell.node
      .getRootRenderNode()
      .element()
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(clicked).toHaveBeenCalledTimes(2);
    const replacement = vi.fn();
    cell.onClick(replacement);
    cell.node
      .getRootRenderNode()
      .element()
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(replacement).toHaveBeenCalledTimes(1);
    expect(clicked).toHaveBeenCalledTimes(2);
  });

  it("maps historical pointer directions to their pointing direction rather than their side", () => {
    const array = new pmake.Array(Root.group).push(1);
    const down = pmake.Pointer(array, "", "b").moveTo(0);
    const up = pmake.Pointer(array, "", "t").moveTo(0);
    expect(down.pointer.line.getTargetPoint()[1]).toBe(3);
    expect(up.pointer.line.getTargetPoint()[1]).toBe(-43);
    const focus = pmake.Focus(array).focus(0);
    stage();
    focus
      .startAnimate({ duration: 100, easing: (time) => time })
      .focus(null)
      .endAnimate();
    const list = Animate.currentActionList;
    list.firstTick();
    list.tick(1000);
    list.tick(1050);
    expect(attribute(focus.node, "opacity")).toBeCloseTo(0.5);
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

it("batches array layout with nested freeze, live bounds, fixed new-cell entrance and replay", () => {
  const array = new pmake.Array().push("a").push("b");
  stage();
  const changes = vi.fn();
  array.view.onLayout(changes);
  array.freeze().freeze().insert(0, "x").insert(0, "y").cx(200);
  expect(array.length()).toBe(4);
  expect(array.cx()).toBe(200);
  expect(changes).not.toHaveBeenCalled();
  array.unfreeze();
  expect(changes).not.toHaveBeenCalled();
  array
    .startAnimate({ duration: 100, easing: (time) => time })
    .unfreeze()
    .endAnimate();
  expect(changes).toHaveBeenCalledTimes(1);
  const list = Animate.currentActionList;
  list.firstTick();
  list.tick(1000);
  list.tick(1050);
  const first = array.view.getCell(0).group.getRootRenderNode().element();
  const endpoint = first.getAttribute("transform");
  expect(endpoint).toContain("120");
  list.forceToFinish();
  expect(first.getAttribute("transform")).toBe(endpoint);
  const final = array.view.group.getRootRenderNode().element().outerHTML;
  list.rollback().forceToFinish();
  list.replay().forceToFinish();
  expect(array.view.group.getRootRenderNode().element().outerHTML).toBe(final);
  expect(() => array.unfreeze()).toThrow("No array layout batch");
});

it("keeps cell facade identity and user annotations across repeated lookups and index changes", () => {
  const array = new pmake.Array().push("a").push("b");
  const first = array.element(0);
  const annotated = first as typeof first & { partition?: number };
  annotated.partition = 7;
  array.insert(0, "x");
  expect(array.element(1)).toBe(first);
  expect((array.element(1) as typeof annotated).partition).toBe(7);
  expect(array.indexOf(first)).toBe(1);
  array.erase(1);
  expect(array.indexOf(first)).toBe(-1);
});

it("releases whole cells and sorts them in one batch without replacing frames, contents or facades", () => {
  const array = new pmake.Array().push(3).push(1).push(2).x(100);
  const original = [0, 1, 2].map((index) => array.element(index));
  const contents = original.map((cell) => cell.cell.content);
  stage();
  array.freeze();
  const released = [
    array.dropElement(0),
    array.dropElement(0),
    array.dropElement(0),
  ];
  expect(released.map((cell) => cell.intValue())).toEqual([3, 1, 2]);
  released.sort((left, right) => left.intValue() - right.intValue());
  array.startAnimate({ duration: 100, easing: (time) => time });
  for (const cell of released) array.pushFromExistElement(cell);
  array.unfreeze().endAnimate();
  expect([0, 1, 2].map((index) => array.element(index))).toEqual([
    original[1],
    original[2],
    original[0],
  ]);
  expect(original.map((cell) => cell.cell.content)).toEqual(contents);
  const list = Animate.currentActionList;
  list.firstTick();
  list.tick(1000);
  list.tick(1050);
  expect(attribute(original[0].cell.group, "opacity")).toBe(1);
  const halfway = original[0].cell.group
    .getRootRenderNode()
    .element()
    .getAttribute("transform");
  list.forceToFinish();
  const endpoint = original[0].cell.group
    .getRootRenderNode()
    .element()
    .getAttribute("transform");
  expect(halfway).not.toBe(endpoint);
  list.rollback().forceToFinish();
  list.replay().forceToFinish();
  expect(
    original[0].cell.group
      .getRootRenderNode()
      .element()
      .getAttribute("transform"),
  ).toBe(endpoint);
  expect(() => array.pushFromExistElement(original[0])).toThrow(
    "released whole cell",
  );
});

it("preserves facade identity and routes cell writes to the new owner after whole-cell transfer", () => {
  const first = new pmake.Array().push("a"),
    second = new pmake.Array().x(200);
  const cell = first.element(0);
  first.view.transferTo(0, second.view);
  expect(second.element(0)).toBe(cell);
  cell.text("b");
  expect(second.text(0)).toBe("b");
  expect(first.length()).toBe(0);
  expect(() => second.view.insertCell(0, cell.cell)).toThrow(
    "released whole cell",
  );
});

it("rejects scaled-parent cell release before mutating ownership", () => {
  const array = new ArrayView({ values: [1] });
  const cell = array.getCell(0);
  array.group.setScale(2);
  expect(() => array.takeCell(0)).toThrow("translation-only");
  expect(array.length).toBe(1);
  expect(ArrayView.ownerOf(cell)).toBe(array);
});

it("keeps historical pivot coordinates separate from modern mathematical text setters", () => {
  const shape = new pmake.Rect().x(100).y(100).width(80).height(40);
  shape.transformOrigin("center", "top");
  expect(shape.transformOrigin()).toEqual([140, 100]);
  shape.transformOrigin("50%", "50%");
  expect(shape.transformOrigin()).toEqual([140, 120]);
  const text = new pmake.Text({ text: "abc", x: 10, y: 30 });
  text.setX(20).setY(40);
  expect([text.getX(), text.getY(), text.getWidth(), text.getHeight()]).toEqual(
    [20, 40, 30, 20],
  );
});

it("normalizes scalar text scale and accepts modern line options without flipping their coordinates", () => {
  const text = new pmake.Text({ text: "abc", scale: 0.5 });
  expect(text.node.getScale()).toEqual([0.5, 0.5]);
  const modern = new pmake.Line({ x1: 10, y1: 20, x2: 50, y2: 60 });
  expect(modern.body.getSourcePoint()).toEqual([10, 20]);
  expect(modern.body.getTargetPoint()).toEqual([50, 60]);
  const legacy = new pmake.Line().source(10, 20).target(50, 60);
  expect(legacy.body.getSourcePoint()).toEqual([10, -20]);
  expect(legacy.body.getTargetPoint()).toEqual([50, -60]);
});

it("interpolates resolved composite pivots and restores them through reverse playback", () => {
  const shape = new pmake.Rect().x(100).y(100).width(80).height(40).rotate(30);
  shape.transformOrigin("center", "center");
  stage();
  const element = shape.node.getRootRenderNode().element();
  const initial = element.getAttribute("transform");
  shape
    .startAnimate({ duration: 100, easing: (time) => time })
    .transformOrigin("center", "top")
    .endAnimate();
  const list = Animate.currentActionList;
  list.firstTick();
  list.tick(1000);
  expect(element.getAttribute("transform")).toBe(initial);
  list.tick(1050);
  const midpoint = element.getAttribute("transform");
  list.forceToFinish();
  const final = element.getAttribute("transform");
  expect(midpoint).not.toBe(initial);
  expect(midpoint).not.toBe(final);
  list.rollback().forceToFinish();
  expect(element.getAttribute("transform")).toBe(initial);
  list.replay().forceToFinish();
  expect(element.getAttribute("transform")).toBe(final);
});

it("uses primary line geometry for bounds while named content follows source timing", () => {
  const line = new pmake.Line().source(0, 0).target(100, 0);
  const marker = new pmake.Circle().r(30);
  line.childAs("marker", marker, (parent, child) =>
    child.center(parent.source()),
  );
  expect(line.child("marker")).toBe(marker);
  expect(line.node.getLocalBox()).toMatchObject({ width: 100, height: 0 });
  expect(line.node.getRenderBounds()!.height).toBeGreaterThan(50);
  stage();
  line.startAnimate({ duration: 100 }).source(50, 20).endAnimate();
  const actions = Animate.currentActionList.actionsMap.get(
    marker.node,
  ).translate;
  expect(actions.every((action) => action.r === 100)).toBe(true);
  Animate.forceToFinish();
  expect(marker.center()).toEqual(line.source());
  const endpoint = marker.node
    .getRootRenderNode()
    .element()
    .getAttribute("transform");
  Animate.currentActionList.rollback().forceToFinish();
  Animate.currentActionList.replay().forceToFinish();
  expect(
    marker.node.getRootRenderNode().element().getAttribute("transform"),
  ).toBe(endpoint);
});

it("keeps auxiliary cell content separate from scalar content, follows sort, and releases bindings on erase", () => {
  const array = new pmake.Array().push(3).push(1);
  const cell = array.element(0);
  const scalar = cell.cell.content;
  const connector = new pmake.Line();
  cell.childAs("connector", connector, (parent, child) =>
    child.source(parent.pos("cx", "my")).target(500, 100),
  );
  expect(cell.width()).toBe(40);
  expect(cell.cell.content).toBe(scalar);
  stage();
  array
    .startAnimate({ duration: 100 })
    .sort((left, right) => left.intValue() - right.intValue())
    .endAnimate();
  expect(array.element(1)).toBe(cell);
  expect(array.element(1).child("connector")).toBe(connector);
  expect(connector.source()).toEqual(cell.pos("cx", "my"));
  Animate.forceToFinish();
  array.erase(1);
  expect(cell.child("connector")).toBeUndefined();
  const source = connector.source();
  cell.body.setWidth(100);
  expect(connector.source()).toEqual(source);
});

it("does not change the array order when a sort comparator throws", () => {
  const array = new ArrayView({ values: [3, 2, 1] });
  const original = [0, 1, 2].map((index) => array.getCell(index));
  expect(() =>
    array.sort(() => {
      throw new Error("bad comparator");
    }),
  ).toThrow("bad comparator");
  expect([0, 1, 2].map((index) => array.getCell(index))).toEqual(original);
});

it("keeps facade group insertion at the authoring boundary without changing raw core groups", () => {
  const canvas = pmake.svg();
  expect(pmake.svg()).toBe(canvas);
  const circle = new pmake.Circle();
  const rectangle = new pmake.Rect();
  const native = new Rect({ width: 10, height: 10 });
  canvas.appendChild(rectangle).append(circle).insertBefore(native, circle);
  expect(circle.node.getParent()).toBe(canvas);
  expect(native.getParent()).toBe(canvas);
  stage();
  const elements = [...canvas.getRootRenderNode().element().children];
  expect(elements).toEqual([
    rectangle.node.getRootRenderNode().element(),
    native.getRootRenderNode().element(),
    circle.node.getRootRenderNode().element(),
  ]);
  expect(Object.hasOwn(Root.group, "appendChild")).toBe(false);
});

it("supports historical group subclasses initialized from facade children", () => {
  class TextBox extends pmake.Group {
    constructor() {
      super([new pmake.Rect(), new pmake.Circle()]);
    }
  }
  const group = new TextBox();
  pmake.svg().appendChild(group);
  stage();
  expect(group.getRootRenderNode().element().children).toHaveLength(2);
  expect(group.getRenderBounds()!.width).toBeGreaterThan(0);
});

it("uses an explicit layout box without letting overflowing children resize it", () => {
  const group = new pmake.Group({
    targetNode: Root.group,
    layoutBox: { x: 0, y: -40, width: 40, height: 40 },
  });
  new pmake.Rect(group).width(500).height(300);
  expect(group.box()).toEqual({ x: 0, y: 0, width: 40, height: 40 });
  const aggregate = new pmake.Group({ targetNode: Root.group });
  new pmake.Rect(aggregate).width(500).height(300);
  expect(aggregate.width()).toBe(500);
  expect(() =>
    group.setLayoutBox({ x: 0, y: 0, width: -1, height: 40 }),
  ).toThrow();
});

it("updates a TextBox through shared geometry dependencies and source timing", () => {
  const group = new pmake.Group({
    targetNode: Root.group,
    layoutBox: { x: 0, y: -40, width: 40, height: 40 },
  });
  const rect = new pmake.Rect(group).width(100).height(100);
  const text = new pmake.Text(group).text("Hello");
  group.effect("layout", () => {
    rect.box(group.box());
    text.center(group.center());
  });
  expect(rect.box()).toEqual(group.box());
  expect(text.center()).toEqual(group.center());
  stage();
  group
    .startAnimate({ duration: 100, easing: (time) => time })
    .x(100)
    .y(100)
    .endAnimate();
  expect(text.center()).toEqual(group.center());
  expect(rect.box()).toEqual(group.box());
  const list = Animate.currentActionList;
  list.firstTick();
  list.tick(1000);
  list.tick(1050);
  expect(
    group.getRootRenderNode().element().getAttribute("transform"),
  ).toContain("50");
  list.forceToFinish();
  list.rollback().forceToFinish();
  list.replay().forceToFinish();
  expect(text.center()).toEqual(group.center());
  group.width(80);
  expect(rect.width()).toBe(80);
  expect(text.center()).toEqual(group.center());
  group.remove();
  group.width(120);
  expect(rect.width()).toBe(80);
});

it("recenters changing text and replaces named effects without retaining old dependencies", () => {
  const text = new pmake.Text(Root.group).text("9");
  const source = new pmake.Rect(Root.group).x(300).y(100);
  let calls = 0;
  text.effect("layout", () => {
    calls++;
    text.center(source.center());
  });
  expect(text.center()).toEqual(source.center());
  text.text("11");
  expect(text.center()).toEqual(source.center());
  text.fontSize(40);
  expect(text.center()).toEqual(source.center());
  text.effect("layout", () => text.center([100, 100]));
  const previous = calls;
  source.x(500);
  expect(calls).toBe(previous);
  expect(text.center()).toEqual([100, 100]);
  text.remove();
  source.x(600);
  expect(calls).toBe(previous);
});

it("shares generic reactive state, follows dynamic geometry dependencies, and detects mixed timings", () => {
  const first = new pmake.Rect(Root.group).width(10);
  const second = new pmake.Rect(Root.group).width(20);
  const target = new pmake.Rect(Root.group);
  const selected = signal(true);
  target.effect("position", () =>
    target.x((selected.value ? first : second).width()),
  );
  expect(target.x()).toBe(10);
  selected.value = false;
  expect(target.x()).toBe(20);
  first.width(50);
  expect(target.x()).toBe(20);
  second.width(40);
  expect(target.x()).toBe(40);
  target.effect("position", () => target.x(first.width() + second.width()));
  stage();
  expect(() =>
    batch(() => {
      first.startAnimate(100).width(60).endAnimate();
      second.startAnimate(300).width(70).endAnimate();
    }),
  ).toThrow(/timing|conflict/i);
  target.remove();
});

it("allows explicitly timed derived setters in an outer animation scope", () => {
  const source = signal(0);
  const target = new pmake.Rect(Root.group);
  target.effect("position", () =>
    target.startAnimate(100).x(source.value).endAnimate(),
  );
  stage();
  animate({ duration: 300 }, () => {
    source.value = 50;
  });
  const actions = Animate.currentActionList.actionsMap.get(
    target.node,
  ).translate;
  expect(actions).toHaveLength(1);
  expect(actions[0].r - actions[0].l).toBe(100);
  expect(target.x()).toBe(50);
  target.remove();
});

it("keeps morph glyphs under the text presentation transform and inherits opacity once", () => {
  const text = new pmake.Text(Root.group)
    .text("9")
    .center([300, 200])
    .opacity(0);
  stage();
  text
    .startAnimate({ duration: 100, easing: (time) => time })
    .text("11")
    .opacity(1)
    .dx(100)
    .endAnimate();
  const root = text.node.getRootRenderNode().element();
  const list = Animate.currentActionList;
  list.firstTick();
  list.tick(1000);
  list.tick(1050);
  expect(root.tagName.toLowerCase()).toBe("g");
  const morph = root.querySelector("g");
  expect(morph).not.toBeNull();
  expect(Number(morph?.getAttribute("opacity") ?? 1)).toBe(1);
  expect(root.getAttribute("opacity")).toBe("0.5");
  const midpoint = root.getAttribute("transform");
  expect(midpoint).toContain("345");
  list.forceToFinish();
  const endpoint = root.getAttribute("transform");
  list.rollback().forceToFinish();
  expect(root.getAttribute("opacity")).toBe("0");
  list.replay().forceToFinish();
  expect(root.getAttribute("transform")).toBe(endpoint);
  expect(Number(root.getAttribute("opacity") ?? 1)).toBe(1);
});

it("seeds new cell opacity before an animated insertion instead of coalescing setup into the fade", () => {
  const array = new ArrayView();
  stage();
  animate({ duration: 100, easing: (time) => time }, () => array.push("new"));
  const cell = array.getCell(0);
  const list = Animate.currentActionList;
  list.firstTick();
  list.tick(1000);
  expect(attribute(cell.group, "opacity")).toBe(0);
  list.tick(1050);
  expect(attribute(cell.group, "opacity")).toBeCloseTo(0.5);
  list.forceToFinish();
  expect(attribute(cell.group, "opacity")).toBe(1);
});

it("lets composites declare the same explicit layout viewport as standalone groups", () => {
  const composite = new CompositeView(
    new Rect({ width: 200, height: 100 }),
    Root.group,
  );
  composite.group.setLayoutBox({ x: 10, y: 20, width: 80, height: 40 });
  expect(composite.group.getLocalBox()).toEqual({
    x: 10,
    y: 20,
    width: 80,
    height: 40,
  });
  expect(composite.group.getLayoutBox()).toEqual(composite.group.getLocalBox());
});

it("refreshes aggregate geometry dependencies when a child is removed", () => {
  const group = new pmake.Group({ targetNode: Root.group });
  const first = new pmake.Rect(group).width(40).height(40);
  const overflow = new pmake.Rect(group).width(200).height(40);
  const follower = new pmake.Rect(Root.group);
  follower.effect("position", () => follower.x(group.width()));
  expect(follower.x()).toBe(200);
  overflow.remove();
  expect(follower.x()).toBe(first.width());
  follower.remove();
});
