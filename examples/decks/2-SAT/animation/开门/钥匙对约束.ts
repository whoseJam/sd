import * as sd from "@/sd";

import { Dag } from "../common/dag";

const svg = sd.svg();
const C = sd.color();

const FOCUS_TINT = "#cfe3f5" as sd.SDColor;

const NODE_TA = 1;
const NODE_FA = 2;
const NODE_TB = 3;
const NODE_FB = 4;

const dag = new Dag({
  targetNode: svg,
  mathLabel: true,
  fontSize: 13,
  radius: 24,
  nodes: [
    { id: NODE_TA, cx: -115, cy: 45, label: "T_A" },
    { id: NODE_FA, cx: -115, cy: -45, label: "F_A" },
    { id: NODE_TB, cx: 115, cy: 45, label: "T_B" },
    { id: NODE_FB, cx: 115, cy: -45, label: "F_B" },
  ],
  edges: [
    [NODE_TA, NODE_FB],
    [NODE_TB, NODE_FA],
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

  focusNode(NODE_TA);
  focusNode(NODE_FB, 80);
  focusEdge(NODE_TA, NODE_FB, 120);
  await sd.pause();

  focusNode(NODE_TB);
  focusNode(NODE_FA, 80);
  focusEdge(NODE_TB, NODE_FA, 120);
  await sd.pause();
});
