import { Animate, animate, Group } from "@whosejam/sd-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Window } from "@/animate/window";
import { Root } from "@/interact/root";
import { Status } from "@/interact/status";
import { FontManager } from "@/node/text/text-engine/opentype";

import { ArrayView, GraphView, TreeView } from "../src/index.js";

beforeEach(() => {
  Root.group = new Group();
  vi.spyOn(Status, "updateFrameStatus").mockImplementation(() => {});
  vi.spyOn(FontManager, "boundingBox").mockImplementation((text) => ({
    width: (typeof text === "string" ? text : text.getText()).length * 10,
    height: 20,
  }));
  Animate.startNewFrame();
  Window.CURRENT_FRAME = 0;
  Window.MAXIMUM_FRAME = 0;
  Window.ACTION_DELAY = 0;
  Animate.historyActionList = {};
});

describe("structural views", () => {
  it("fades an erased cell through intermediate opacity before detaching it", () => {
    const array = new ArrayView({ values: [1, 2] });
    const cell = array.getCell(0).group.getRootRenderNode().element();
    Animate.forceToFinish();
    Animate.startNewFrame();
    Animate.currentTimestamp = 1000;
    animate({ delay: 20, duration: 100, easing: (time) => time }, () =>
      array.erase(0),
    );
    const list = Animate.currentActionList;
    list.firstTick();
    list.tick(1000);
    list.tick(1020);
    list.tick(1070);
    expect(cell.parentElement).not.toBeNull();
    expect(Number(cell.getAttribute("opacity") ?? 1)).toBeCloseTo(0.5);
    list.tick(1120);
    expect(cell.parentElement).toBeNull();
  });

  it("fades a removed graph node, its label and its incident edge together", () => {
    const graph = new GraphView({
      nodes: [{ id: 1 }, { id: 2 }, { id: 3 }],
      edges: [
        { source: 1, target: 2 },
        { source: 2, target: 3 },
      ],
    });
    const node = graph.getNode(2);
    const elements = [
      node.body,
      node.label,
      graph.getEdge(1, 2),
      graph.getEdge(2, 3),
    ].map((item) => item.getRootRenderNode().element());
    Animate.forceToFinish();
    Animate.startNewFrame();
    Animate.currentTimestamp = 1000;
    animate({ duration: 100, easing: (time) => time }, () =>
      graph.removeNode(2),
    );
    const list = Animate.currentActionList;
    list.firstTick();
    list.tick(1000);
    list.tick(1050);
    for (const element of elements) {
      expect(element.parentElement).not.toBeNull();
      expect(Number(element.getAttribute("opacity") ?? 1)).toBeCloseTo(0.5);
    }
    list.tick(1100);
    for (const element of elements) expect(element.parentElement).toBeNull();
  });

  it("fades an individually removed edge and a removed tree leaf", () => {
    const graph = new GraphView({
      nodes: [{ id: 1 }, { id: 2 }],
      edges: [{ source: 1, target: 2 }],
    });
    const tree = new TreeView({
      root: 1,
      nodes: [{ id: 1 }, { id: 2 }],
      edges: [{ source: 1, target: 2 }],
    });
    const elements = [
      graph.getEdge(1, 2),
      tree.getEdge(1, 2),
      tree.getNode(2).body,
      tree.getNode(2).label,
    ].map((node) => node.getRootRenderNode().element());
    Animate.forceToFinish();
    Animate.startNewFrame();
    Animate.currentTimestamp = 1000;
    animate({ duration: 100, easing: (time) => time }, () => {
      graph.removeEdge(1, 2);
      tree.removeLeaf(2);
    });
    const list = Animate.currentActionList;
    list.firstTick();
    list.tick(1000);
    list.tick(1050);
    for (const element of elements) {
      expect(element.parentElement).not.toBeNull();
      expect(Number(element.getAttribute("opacity") ?? 1)).toBeCloseTo(0.5);
    }
    list.tick(1100);
    for (const element of elements) expect(element.parentElement).toBeNull();
  });

  it.each(["array", "graph", "tree"] as const)(
    "fades the entire %s view through its root exit hook",
    (kind) => {
      const view =
        kind === "array"
          ? new ArrayView({ values: [1, 2] })
          : kind === "graph"
            ? new GraphView({ nodes: [{ id: 1 }] })
            : new TreeView({ root: 1, nodes: [{ id: 1 }] });
      const element = view.group.getRootRenderNode().element();
      const callback = vi.fn((group: Group) => group.setOpacity(0));
      view.group.onExit(callback);
      Animate.forceToFinish();
      Animate.startNewFrame();
      Animate.currentTimestamp = 1000;
      animate({ duration: 100, easing: (time) => time }, () => view.remove());
      const list = Animate.currentActionList;
      list.firstTick();
      list.tick(1000);
      list.tick(1050);
      expect(element.parentElement).not.toBeNull();
      expect(Number(element.getAttribute("opacity") ?? 1)).toBeCloseTo(0.5);
      expect(callback).toHaveBeenCalledTimes(1);
      list.tick(1100);
      expect(element.parentElement).toBeNull();
    },
  );
  it("swaps stable array cells instead of replacing their values", () => {
    const array = new ArrayView({ values: [1, 2, 3] });
    expect(array.group.getParent()).toBe(Root.group);
    const first = array.getCell(0);
    const last = array.getCell(2);
    Animate.forceToFinish();
    Animate.startNewFrame();
    animate({ duration: 200 }, () => array.swap(0, 2));
    expect(array.getCell(2)).toBe(first);
    expect(array.getCell(0)).toBe(last);
    expect(array.getValues()).toEqual([3, 2, 1]);
    expect(
      Animate.currentActionList.actionsMap.get(first.group).translate[0].r,
    ).toBe(200);
  });

  it("validates mutations before changing the array", () => {
    const array = new ArrayView({ values: [1] });
    expect(() => array.swap(0, 3)).toThrow("out of range");
    expect(array.getValues()).toEqual([1]);
    array.insert(1, 2).setValue(0, 3).erase(1);
    expect(array.getValues()).toEqual([3]);
    expect(() => array.erase(4)).toThrow("out of range");
  });

  it("moves graph labels and incident edge endpoints on the same timeline", () => {
    const graph = new GraphView({
      nodes: [{ id: 1 }, { id: 2 }],
      edges: [{ source: 1, target: 2 }],
    });
    Animate.forceToFinish();
    Animate.startNewFrame();
    animate({ duration: 250 }, () => graph.moveNode(1, 50, 75));
    const node = graph.getNode(1);
    const line = graph.getEdge(1, 2);
    expect(node.body.getCx()).toBe(50);
    expect(line.getX1()).toBe(50);
    expect(line.getY1()).toBe(75);
    expect(Animate.currentActionList.actionsMap.get(node.body).cx[0].r).toBe(
      250,
    );
    expect(Animate.currentActionList.actionsMap.get(line).x1[0].r).toBe(250);
    expect(() => graph.addEdge(1, 9)).toThrow("Unknown");
    expect(graph.getEdges()).toHaveLength(1);
  });

  it("reroots an undirected tree without replacing node or edge objects", () => {
    const tree = new TreeView({
      root: 1,
      nodes: [{ id: 1 }, { id: 2 }, { id: 3 }],
      edges: [
        { source: 1, target: 2 },
        { source: 2, target: 3 },
      ],
    });
    const node = tree.getNode(1);
    const line = tree.getEdge(1, 2);
    expect(tree.getNode(1).body.getCy()).toBeGreaterThan(
      tree.getNode(3).body.getCy(),
    );
    tree.reroot(3);
    expect(tree.getRoot()).toBe(3);
    expect(tree.getNode(3).body.getCy()).toBeGreaterThan(
      tree.getNode(1).body.getCy(),
    );
    expect(tree.getNode(1)).toBe(node);
    expect(tree.getEdge(1, 2)).toBe(line);
    expect(tree.getEdge(2, 1)).toBe(line);
    tree.addChild(2, { id: 4 }).removeLeaf(4);
    expect(tree.getNodeIds()).toEqual([1, 2, 3]);
    expect(() => tree.removeLeaf(2)).toThrow("non-root leaf");
    expect(() => tree.reroot(9)).toThrow("root");
    expect(tree.getRoot()).toBe(3);
  });

  it("rejects malformed trees and colliding IDs before creating a scene", () => {
    expect(
      () =>
        new TreeView({
          root: 1,
          nodes: [{ id: 1 }, { id: 2 }, { id: 3 }],
          edges: [
            { source: 1, target: 2 },
            { source: 2, target: 1 },
          ],
        }),
    ).toThrow("connected and acyclic");
    expect(() => new GraphView({ nodes: [{ id: 1 }, { id: "1" }] })).toThrow(
      "unique",
    );
  });

  it("keeps positioned component bounds in the same math coordinates as their primitives", () => {
    const array = new ArrayView({ values: [1, 2], x: 100, y: 200 });
    expect(array.group.getWorldAABB()).toMatchObject({
      x: 100,
      y: 200,
      height: 40,
    });
    const graph = new GraphView({
      nodes: [{ id: 1 }, { id: 2 }],
      x: 50,
      y: -100,
    });
    graph.moveNode(1, 20, 30);
    expect([
      graph.getNode(1).body.getCx(),
      graph.getNode(1).body.getCy(),
    ]).toEqual([70, -70]);
    expect(() => new ArrayView({ x: Infinity })).toThrow();
    expect(() => new GraphView({ nodes: [], y: NaN })).toThrow();
  });
});
