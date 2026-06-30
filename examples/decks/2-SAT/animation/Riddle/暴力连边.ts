import * as sd from "@/sd";

import { Dag } from "../common/dag";

const svg = sd.svg();
const C = sd.color();

// STYLE.md §1 palette.
const FOCUS_STROKE = C.blue;
const FOCUS_TINT = "#cfe3f5";
const NEUTRAL = C.darkButtonGrey;

// Geometry constants.
const N = 6;
const COL_X = 140;
const ROW_GAP = 40;
const TOP_Y = ((N - 1) * ROW_GAP) / 2;
const NODE_R = 18;

// Pedagogical trace: pick one T_i to fan-out in the highlight pause so the
// "N-1 edges per node, O(n^2) total" claim from ppt.html slide 38 reads.
const TRACE_I = 3;

// Two columns: T_i (left) for "is key point", F_i (right) for "is not".
// All T_i -> F_j for j != i is the O(n^2) brute-force edge set this animation
// is meant to scream-show.
const T = (i: number) => i;
const F = (i: number) => i + N;

const rowY = (i: number) => TOP_Y - (i - 1) * ROW_GAP;

type Node = { id: number; cx: number; cy: number; label: string };
const nodes: Node[] = [];
for (let i = 1; i <= N; i++) {
  nodes.push({ id: T(i), cx: -COL_X, cy: rowY(i), label: `T_${i}` });
  nodes.push({ id: F(i), cx: COL_X, cy: rowY(i), label: `F_${i}` });
}

// Brute: every T_i forbids every F_j for j != i.
const edges: Array<[number, number]> = [];
for (let i = 1; i <= N; i++) {
  for (let j = 1; j <= N; j++) {
    if (i !== j) edges.push([T(i), F(j)]);
  }
}

const dag = new Dag({
  targetNode: svg,
  nodes,
  edges,
  radius: NODE_R,
  mathLabel: true,
  fontSize: 12,
});

sd.main(async () => {
  // p1: fade in the full bipartite explosion. The dense edge cloud IS the point.
  dag.fadeIn({ delay: 0, stagger: 10 });
  await sd.pause();

  // p2: highlight one T_i's fan-out. N-1 outgoing edges to every F_{j!=i}
  // make the "per-node fan-out" tangible. Driven by the algorithm's actual
  // edge set, not hand-listed cell coords.
  dag.paint(T(TRACE_I), FOCUS_TINT, FOCUS_STROKE, { labelFill: NEUTRAL });
  for (let j = 1; j <= N; j++) {
    if (j === TRACE_I) continue;
    dag.paintEdge(T(TRACE_I), F(j), FOCUS_STROKE);
    dag.paint(F(j), FOCUS_TINT, FOCUS_STROKE, { labelFill: NEUTRAL });
  }
  await sd.pause();
});
