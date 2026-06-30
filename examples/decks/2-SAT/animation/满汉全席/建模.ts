import * as sd from "@/sd";

import { Dag } from "../common/dag";

const C = sd.color();
const FOCUS_TINT = "#cfe3f5";
const CONCLUSION_TINT = "#fdecd9";

sd.main(async () => {
  const root = sd.svg();
  const dag = new Dag({
    targetNode: root,
    mathLabel: true,
    fontSize: 15,
    radius: 28,
    nodes: [
      { id: 1, cx: -115, cy: 35, label: "M_a" },
      { id: 2, cx: -115, cy: -105, label: "H_a" },
      { id: 3, cx: 185, cy: 35, label: "M_b" },
      { id: 4, cx: 185, cy: -105, label: "H_b" },
    ],
    edges: [
      [2, 4],
      [3, 1],
    ],
  });

  dag.fadeIn({ stagger: 45 });
  dag.paint(1, FOCUS_TINT, C.blue, {
    delay: 260,
    labelFill: C.darkButtonGrey,
  });
  dag.paint(4, FOCUS_TINT, C.blue, {
    delay: 260,
    labelFill: C.darkButtonGrey,
  });
  await sd.pause();

  dag.paintEdge(2, 4, C.blue, { delay: 0, duration: 360 });
  dag.paintEdge(3, 1, C.blue, { delay: 160, duration: 360 });
  dag.paint(2, FOCUS_TINT, C.blue, {
    delay: 0,
    labelFill: C.darkButtonGrey,
  });
  dag.paint(4, CONCLUSION_TINT, C.darkOrange, {
    delay: 0,
    labelFill: C.darkButtonGrey,
  });
  dag.paint(3, FOCUS_TINT, C.blue, {
    delay: 160,
    labelFill: C.darkButtonGrey,
  });
  dag.paint(1, CONCLUSION_TINT, C.darkOrange, {
    delay: 160,
    labelFill: C.darkButtonGrey,
  });
  await sd.pause();
});
