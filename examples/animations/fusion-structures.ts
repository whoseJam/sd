import * as sd from "@whosejam/sd";

const C = sd.color();
const E = sd.easing();

sd.main(async () => {
  const state = sd.reactive({ root: 1, nodeX: 220, highlighted: false });
  const array = new sd.ArrayView({ values: [1, 2, 3, 4], x: -250, y: 200 });
  const tree = new sd.TreeView({
    root: 1,
    x: -250,
    y: -120,
    width: 210,
    height: 200,
    nodes: [1, 2, 3, 4, 5, 6].map((id) => ({ id })),
    edges: [
      { source: 1, target: 2 },
      { source: 1, target: 3 },
      { source: 2, target: 4 },
      { source: 2, target: 5 },
      { source: 5, target: 6 },
    ],
  });
  const graph = new sd.GraphView({
    x: 90,
    y: -120,
    width: 180,
    height: 180,
    nodes: [{ id: "a" }, { id: "b" }, { id: "c" }],
    edges: [
      { source: "a", target: "b" },
      { source: "b", target: "c" },
      { source: "c", target: "a" },
    ],
  });
  const stopTree = sd.effect(() => {
    tree.reroot(state.root);
  });
  const stopGraph = sd.effect(() => {
    graph.moveNode("b", state.nodeX, 90);
  });
  const stopHighlight = sd.effect(() => {
    array.getCell(0).box.setFill(state.highlighted ? C.lightSkyBlue : C.white);
  });
  await sd.pause();
  sd.animate({ duration: 800, easing: E.easeInOut }, () => {
    array.swap(0, 3);
  });
  await sd.pause();
  sd.animate({ duration: 800, easing: E.easeInOut }, () => {
    state.root = 6;
    state.nodeX = 80;
    state.highlighted = true;
  });
  await sd.pause();
  sd.animate({ duration: 600, easing: E.easeOut }, () => {
    array.insert(1, 8);
    tree.addChild(3, { id: 7 });
    graph.addNode({ id: "d" }).addEdge("b", "d");
  });
  await sd.pause();
  sd.animate({ duration: 600, easing: E.easeInOut }, () => {
    array.erase(1);
    tree.removeLeaf(7);
    graph.removeNode("d");
  });
  await sd.pause();
  stopTree();
  stopGraph();
  stopHighlight();
});
