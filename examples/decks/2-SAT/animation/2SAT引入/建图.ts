import * as sd from "@/sd";

import { Dag } from "../common/dag";

const colors = sd.color();

sd.main(async () => {
  const graph = new Dag({
    targetNode: sd.svg(),
    mathLabel: true,
    radius: 32,
    fontSize: 13,
    nodes: [
      { id: 1, cx: -180, cy: 75, label: "x_i=A" },
      { id: 2, cx: -180, cy: -75, label: "x_i=B" },
      { id: 3, cx: 180, cy: 75, label: "x_j=A" },
      { id: 4, cx: 180, cy: -75, label: "x_j=B" },
    ],
    edges: [[1, 4]],
  });

  for (const id of [1, 2, 3, 4]) {
    graph.fadeNode(id, 1, { delay: (id - 1) * 55 });
  }

  await sd.pause();

  graph.paint(1, "#cfe3f5", colors.blue, {
    duration: 320,
    labelFill: colors.darkButtonGrey,
  });
  graph.fadeEdge(1, 4, 1, { delay: 260 });
  graph.paint(4, "#cfe3f5", colors.blue, {
    delay: 520,
    duration: 320,
    labelFill: colors.darkButtonGrey,
  });
  graph.paintEdge(1, 4, colors.blue, { delay: 520, duration: 320 });

  await sd.pause();
});
