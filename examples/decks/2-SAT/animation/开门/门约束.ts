import * as sd from "@/sd";

import { Dag } from "../common/dag";

const svg = sd.svg();
const C = sd.color();

const FOCUS_TINT = "#cfe3f5" as sd.SDColor;

const NODE_FC = 1;
const NODE_TC = 2;
const NODE_FD = 3;
const NODE_TD = 4;

const dag = new Dag({
  targetNode: svg,
  mathLabel: true,
  fontSize: 13,
  radius: 24,
  nodes: [
    { id: NODE_FC, cx: -115, cy: 45, label: "F_C" },
    { id: NODE_TC, cx: -115, cy: -45, label: "T_C" },
    { id: NODE_FD, cx: 115, cy: 45, label: "F_D" },
    { id: NODE_TD, cx: 115, cy: -45, label: "T_D" },
  ],
  edges: [
    [NODE_FC, NODE_TD],
    [NODE_FD, NODE_TC],
  ],
});

function focusNode(id: number, delay = 0) {
  dag.paint(id, FOCUS_TINT, C.blue, { delay, labelFill: C.blue });
}

function focusEdge(from: number, to: number, delay = 0) {
  dag.paintEdge(from, to, C.blue, { delay, duration: 320 });
}

sd.main(async () => {
  dag.fadeIn({ stagger: 36 });
  await sd.pause();

  focusNode(NODE_FC);
  focusNode(NODE_TD, 80);
  focusEdge(NODE_FC, NODE_TD, 120);
  await sd.pause();

  focusNode(NODE_FD);
  focusNode(NODE_TC, 80);
  focusEdge(NODE_FD, NODE_TC, 120);
  await sd.pause();
});
