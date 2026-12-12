import { Animate, Group, Rect, animate } from "@whosejam/sd-core";
import { beforeEach, expect, it, vi } from "vitest";

import { Window } from "@/animate/window";
import { Root } from "@/interact/root";
import { Status } from "@/interact/status";
import { PathEngine } from "@/node/path/path-engine";
import { FontManager } from "@/node/text/text-engine/opentype";

import { ArrayView, CoordinatePlane, pmake } from "../src/index.js";

beforeEach(() => {
  Root.group = new Group();
  vi.spyOn(Status, "updateFrameStatus").mockImplementation(() => {});
  vi.spyOn(FontManager, "boundingBox").mockImplementation((text) => ({
    width: (typeof text === "string" ? text : text.getText()).length * 10,
    height: 20,
  }));
  vi.spyOn(FontManager, "getTextPathsFromOpenType").mockReturnValue([]);
  vi.spyOn(PathEngine, "toBox").mockImplementation((data) => {
    const points = PathEngine.toOpers(data).filter(
      (operator) => operator[0] === "M" || operator[0] === "L",
    );
    if (!points.length) return { x: 0, y: 0, width: 0, height: 0 };
    const x = points.map((point) => Number(point[1])),
      y = points.map((point) => Number(point[2]));
    return {
      x: Math.min(...x),
      y: Math.min(...y),
      width: Math.max(...x) - Math.min(...x),
      height: Math.max(...y) - Math.min(...y),
    };
  });
  vi.spyOn(PathEngine, "getTotalLength").mockReturnValue(100);
  Animate.startNewFrame();
  Animate.currentTimestamp = 1000;
  Animate.historyActionList = {};
  Window.CURRENT_FRAME = 0;
  Window.MAXIMUM_FRAME = 0;
  Window.ACTION_DELAY = 0;
});
const stage = () => {
  Animate.forceToFinish();
  Animate.startNewFrame();
  Animate.currentTimestamp = 1000;
};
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

it("projects and inverts a non-square shifted viewport, including outside values", () => {
  const plane = new CoordinatePlane({
    x: 20,
    y: 30,
    width: 200,
    height: 120,
  }).setViewBox(-2, -3, 10, 6);
  expect(plane.project(3, 0)).toEqual([120, 90]);
  expect(plane.unproject(120, 90)).toEqual([3, 0]);
  expect(plane.unproject(...plane.project(-10, 20))).toEqual([-10, 20]);
  expect(() => plane.setViewBox(0, 0, 0, 1)).toThrow("positive");
  expect(plane.getViewBox()).toEqual([-2, -3, 10, 6]);
});
it("clips vertical, horizontal and outward rays and validates direction before mutation", () => {
  const plane = new CoordinatePlane({ width: 100, height: 100 }).setViewBox(
    0,
    0,
    10,
    10,
  );
  const vertical = plane.addLine([5, -5], [0, 1], true);
  expect(vertical.getD()).toBe("M 50 0 L 50 100");
  const horizontal = plane.addLine([5, 5], [1, 0]);
  expect(horizontal.getD()).toBe("M 0 50 L 100 50");
  plane.setLine(vertical, { position: [12, 5], direction: [1, 0] });
  expect(vertical.getD()).toBe("");
  expect(() => plane.setLine(horizontal, { direction: [0, 0] })).toThrow(
    "nonzero",
  );
  expect(plane.getLine(horizontal).direction).toEqual([1, 0]);
});
it("moves clipped ray endpoints through the timeline and reproduces the endpoint after rewind", () => {
  const plane = new CoordinatePlane({ width: 100, height: 100 }).setViewBox(
    0,
    0,
    10,
    10,
  );
  const ray = plane.addLine([5, 5], [1, 0], true);
  stage();
  animate({ duration: 100, easing: (time) => time }, () =>
    plane.setLine(ray, { direction: [0, 1] }),
  );
  const list = Animate.currentActionList;
  list.firstTick();
  list.tick(1000);
  list.tick(1050);
  expect(ray.getRootRenderNode().element().getAttribute("d")).toContain("75");
  list.forceToFinish();
  const end = ray.getRootRenderNode().element().getAttribute("d");
  list.rollback().forceToFinish();
  expect(
    PathEngine.toOpers(ray.getRootRenderNode().element().getAttribute("d")!),
  ).toEqual([
    ["M", 50, -50],
    ["L", 100, -50],
  ]);
  list.replay().forceToFinish();
  expect(ray.getRootRenderNode().element().getAttribute("d")).toBe(end);
});
it("places new projected nodes before fade-in, keeps ownership, and moves them with their viewport", () => {
  const plane = new CoordinatePlane({ width: 100, height: 100 }).setViewBox(
    0,
    0,
    10,
    10,
  );
  stage();
  let point: ReturnType<CoordinatePlane["addPoint"]>;
  animate({ duration: 100, easing: (time) => time }, () => {
    point = plane.addPoint(8, 6, 4);
  });
  const list = Animate.currentActionList;
  list.firstTick();
  list.tick(1000);
  list.tick(1050);
  expect(attribute(point!, "cx")).toBe(80);
  expect(attribute(point!, "cy")).toBe(-60);
  expect(attribute(point!, "opacity")).toBeCloseTo(0.5);
  expect(() =>
    new ArrayView({ values: [null] }).adoptContent(0, point!),
  ).toThrow("belongs");
  list.forceToFinish();
  stage();
  animate({ duration: 100, easing: (time) => time }, () =>
    plane.setViewBox(0, 0, 20, 10),
  );
  const move = Animate.currentActionList;
  move.firstTick();
  move.tick(1000);
  move.tick(1050);
  expect(attribute(point!, "cx")).toBe(60);
  move.forceToFinish();
  move.rollback().forceToFinish();
  expect(attribute(point!, "cx")).toBe(80);
  expect(plane.getViewBox()).toEqual([0, 0, 20, 10]);
});
it("changes tick domains and projections together, reusing tick DOM on range changes", () => {
  const plane = new CoordinatePlane({ width: 100, height: 100 }).setViewBox(
    0,
    0,
    10,
    10,
  );
  plane.xAxis.setTicksVisible(true).setLabelsVisible(true);
  const tick = plane.xAxis.getTick(2)!;
  stage();
  animate({ duration: 100, easing: (time) => time }, () =>
    plane.xAxis.setTicks([0, 20, 2]),
  );
  const list = Animate.currentActionList;
  list.firstTick();
  list.tick(1000);
  list.tick(1050);
  expect(plane.project(10, 0)[0]).toBe(50);
  expect(plane.xAxis.getTick(2)).toBe(tick);
  expect(attribute(tick, "x1")).toBe(15);
  list.forceToFinish();
  list.rollback().forceToFinish();
  expect(attribute(tick, "x1")).toBe(20);
  list.replay().forceToFinish();
  expect(attribute(tick, "x1")).toBe(10);
});
it("permits large data domains with hidden or sparse ticks and rejects dense visible ticks before mutation", () => {
  const plane = new CoordinatePlane().setViewBox(0, 0, 1e9, 10);
  expect(plane.project(1e9, 0)[0]).toBe(300);
  expect(() => plane.xAxis.setTicksVisible(true)).toThrow("coarser step");
  plane.xAxis.setTicks([0, 1e9, 1e8]).setTicksVisible(true);
  const before = plane.getViewBox();
  expect(() => plane.xAxis.setTicks([0, 2e9, 1])).toThrow("coarser step");
  expect(plane.getViewBox()).toEqual(before);
  plane.xAxis.setTicks([0, 2e9, 2e8]);
  expect(plane.project(2e9, 0)[0]).toBe(300);
});
it("retains validated curve data on errors and supports a finite gap at a pole", () => {
  const plane = new CoordinatePlane().setViewBox(-1, -5, 2, 10);
  const curve = plane.plot("reciprocal", (x) => 1 / x);
  expect(curve.getD()).not.toMatch(/NaN|Infinity/);
  expect(() => plane.setCurveFunction("reciprocal", () => NaN)).toThrow(
    "finite",
  );
  expect(plane.getCurveFunction("reciprocal")(2)).toBe(0.5);
  plane
    .setCurveFunction("reciprocal", (x) => x * x)
    .setCurveSamples("reciprocal", 50);
  expect(plane.getCurveSamples("reciprocal")).toBe(50);
});
it("keeps smooth curves connected for stroke drawing and separates discontinuous branches", () => {
  const plane = new CoordinatePlane().setViewBox(-1, -5, 2, 10);
  expect(
    plane
      .plot("smooth", (x) => x * x)
      .getD()
      .match(/M/g),
  ).toHaveLength(1);
  expect(
    plane
      .plot("gap", (x) => 1 / x)
      .getD()
      .match(/M/g),
  ).toHaveLength(2);
});
it("refreshes closed-over curve data and uses the existing directional path erasure", () => {
  const coord = new pmake.Coord(Root.group).viewBox(0, 0, 10, 10);
  let offset = 1;
  const curve = coord.draw("mutable", (x) => x + offset);
  const before = curve.node.getD();
  offset = 2;
  curve.triggerRule();
  expect(curve.node.getD()).not.toBe(before);
  const line = new pmake.Line(Root.group).source([0, 0]).target([100, 0]);
  stage();
  line
    .startAnimate({ duration: 100, easing: (time) => time })
    .fadeStoT()
    .endAnimate();
  const list = Animate.currentActionList;
  list.firstTick();
  list.tick(1000);
  list.tick(1050);
  expect(
    line.body.getRootRenderNode().element().getAttribute("stroke-dasharray"),
  ).toBe("50 100");
  expect(attribute(line.body, "stroke-dashoffset")).toBe(-50);
  list.forceToFinish();
  list.rollback().forceToFinish();
  list.replay().forceToFinish();
  expect(attribute(line.body, "stroke-dashoffset")).toBe(-100);
});
it("releases curve ownership before transfer and detaches removed historical curve handles", () => {
  const plane = new CoordinatePlane();
  const curve = plane.plot("owned", (x) => x);
  const array = new ArrayView({ values: [null] });
  expect(() => array.adoptContent(0, curve)).toThrow("belongs");
  plane.releaseCurve("owned");
  array.adoptContent(0, curve);
  const data = curve.getD();
  plane.setViewBox(0, 0, 20, 20);
  expect(curve.getD()).toBe(data);
  const coord = new pmake.Coord(Root.group);
  const handle = coord.draw("remove", (x) => x * x);
  handle.remove();
  expect(() => coord.plane.getCurveFunction("remove")).toThrow("Unknown");
});
it("updates coordinate annotations with their source geometry", () => {
  const coord = new pmake.Coord(Root.group).width(100);
  const label = pmake.Label(coord, "axis", "tc");
  stage();
  const before = attribute(label.node, "x");
  coord.width(200);
  Animate.forceToFinish();
  expect(attribute(label.node, "x") - before).toBe(50);
});
it("projects and repositions content through the coordinate frame's affine transform", () => {
  const coord = new pmake.Coord(Root.group)
    .viewBox(0, 0, 10, 10)
    .width(100)
    .height(100);
  coord.node.setScale(2).setRotate(90);
  const point = coord.drawCircle(5, 5, 3);
  const global = coord.global(5, 5);
  expect(global[0]).toBeCloseTo(100);
  expect(global[1]).toBeCloseTo(-100);
  expect(point.cx()).toBeCloseTo(global[0]);
  expect(point.cy()).toBeCloseTo(global[1]);
  expect(coord.local(global)[0]).toBeCloseTo(5);
  expect(coord.local(global)[1]).toBeCloseTo(5);
  coord.axis("x").ticks(20);
  expect(point.cx()).toBeCloseTo(100);
  expect(point.cy()).toBeCloseTo(-50);
  const rectangle = coord.drawRect(2, 3, 2, 2);
  const center = coord.global(3, 4);
  expect(rectangle.cx()).toBeCloseTo(center[0]);
  expect(rectangle.cy()).toBeCloseTo(center[1]);
});
it("uses independently bound authoring defaults and converts logical and screen coordinates once", () => {
  const first = pmake.withDefaults({
    coordinate: {
      width: 100,
      height: 100,
      viewBox: [0, 0, 5, 5],
      axisCrossing: "zero",
      ticks: false,
      labels: false,
    },
  });
  const second = pmake.withDefaults({
    coordinate: {
      width: 300,
      height: 300,
      viewBox: [0, 0, 10, 10],
      axisCrossing: "edges",
      ticks: true,
      labels: true,
    },
  });
  const small = new first.Coord(Root.group),
    large = new second.Coord(Root.group);
  expect(small.width()).toBe(100);
  expect(large.width()).toBe(300);
  expect(small.global(5, 5)[0]).toBe(100);
  expect(small.global(5, 5)[1]).toBeCloseTo(0);
  expect(large.globalAt(5, 5)).toEqual([150, 150]);
  large.axis("x").ticks(5);
  expect(large.globalX(5)).toBe(300);
  expect(large.coordAt(large.global(2, 3))).toEqual([2, 3]);
});
it("routes historical curve updates and projected shape relocation through the common model", () => {
  const coord = new pmake.Coord(Root.group)
    .viewBox(0, 0, 10, 10)
    .width(100)
    .height(100);
  const circle = coord.drawCircle(2, 3, 5),
    box = coord.drawRect(2, 3, 2, 2),
    curve = coord.draw("curve", (x) => x);
  expect(circle.center()).toEqual([20, 70]);
  expect([box.x(), box.y(), box.width(), box.height()]).toEqual([
    20, 50, 20, 20,
  ]);
  coord.circleX(circle, 5).rectX(box, 5);
  expect(circle.center()).toEqual([50, 70]);
  expect(box.x()).toBe(50);
  expect(box.width()).toBe(20);
  coord.function(curve, (x) => x * x);
  expect(curve.globalY(2)).toBe(60);
  circle.remove();
  expect(() => coord.plane.getPointPosition(circle.node)).toThrow("Unknown");
  stage();
  coord.width(200);
  expect(Animate.currentActionList.actionsMap.has(circle.node)).toBe(false);
  const orphan = new Rect();
  expect(() => coord.plane.setPointPosition(orphan, [1, 2])).toThrow("Unknown");
});
